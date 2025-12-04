import { listZipFiles } from "./listZipFiles";
import { openIndexedEntryReadStream, computeHashOfIndexedEntry, readIndexedEntryToBuffer } from "./zipStreamUtils";
import yazl from "yazl";
import fs from "fs";
import { isBufferProbablyBinary } from "./mergeText";

/**
 * Streaming process:
 * 1. read list of names for both zips
 * 2. iterate union in sorted order
 * 3. for each file: decide case (added, removed, both)
 * 4. if both: compute hashes streaming (cheap), if different then read both fully to compute textual diff/merge
 * 5. write directly to diffZip (only added/modified from B) and mergedZip (B wins, or conflict for text)
 *
 * NOTE: we open the zip entry read stream each time we need it, we do not cache contents.
 */

export async function processZips(zipAPath: string, zipBPath: string, outMerged: string): Promise<void> {
  const { zip: zipA, entries: entriesA, close: closeA } = await listZipFiles(zipAPath);
  const { zip: zipB, entries: entriesB, close: closeB } = await listZipFiles(zipBPath);

  const namesA = Array.from(entriesA.keys());
  const namesB = Array.from(entriesB.keys());
  const all = Array.from(new Set([...namesA, ...namesB])).sort();


  const mergedZip = new yazl.ZipFile();

  // pipe outputs
  const mergedOut = fs.createWriteStream(outMerged);

  // Promises to wait on close
  const mergedClose = new Promise<void>((res) => mergedZip.outputStream.pipe(mergedOut).on("close", () => res()));

  try {
    // Process sequentially
    for (const filename of all) {
      console.log(`Processing file: ${filename}`, namesA, namesB, all);
      const metaA = entriesA.get(filename);
      const metaB = entriesB.get(filename);

      const inA = !!metaA;
      const inB = !!metaB;

      console.log(`In A: ${inA}, In B: ${inB}`, metaA, metaB);

      // removed only in A -> skip in merged and no entry in diff.zip
      if (inA && !inB) {
        console.log(`Removed (skip in merged): ${filename}`);
        continue;
      }

      // added only in B -> copy B stream to both diff.zip and merged.zip
      if (!inA && inB) {
        console.log(`Added (copy from B): ${filename}`);
        // open read stream and add to both zip outputs
        await addEntryFromZipToYazl(zipB, metaB!, mergedZip, filename);
        continue;
      }

      // exists in both -> check equality via streaming hash first
      if (inA && inB) {
        const [hashA, hashB] = await Promise.all([
          computeHashOfIndexedEntry(zipA, metaA!),
          computeHashOfIndexedEntry(zipB, metaB!)
        ]);

        if (hashA === hashB) {
          // identical -> copy B to merged.zip (we prefer B) but not include in diff.zip
          console.log(`Unchanged: ${filename}`);
          await addEntryFromZipToYazl(zipB, metaB!, mergedZip, filename);

          continue;
        }

        // different -> need to decide text vs binary
        console.log(`Modified: ${filename} (hash differs)`);

        const [bufA, bufB] = await Promise.all([
          readIndexedEntryToBuffer(zipA, metaA!),
          readIndexedEntryToBuffer(zipB, metaB!)
        ]);

        const isBinary = isBufferProbablyBinary(bufA) || isBufferProbablyBinary(bufB);

        if (isBinary) {
          // binary: cannot produce textual conflict -> take B for merged, include B in diff
          console.log(`Binary file changed (taking B): ${filename}`);
          mergedZip.addBuffer(bufB, filename);
          continue;
        }

        // Both are text -> produce diff + conflict markers
        const textB = bufB.toString("utf8");

        mergedZip.addBuffer(Buffer.from(textB, "utf8"), filename);
        continue;
      }
    }

    // Finish zips
    mergedZip.end();

    // Wait for streams to finish writing
    await Promise.all([mergedClose]);
    console.log(`Wrote: ${outMerged}`);
    await closeA();
    await closeB();
  } catch (e) {
    closeA();
    closeB();
    throw e;
  }
}

// helper: open entry stream and add to yazl; keep zip open until stream ends
function addEntryFromZipToYazl(zip: any, meta: any, targetZip: yazl.ZipFile, fileName: string): Promise<void> {
  return new Promise(async (resolve, reject) => {
    try {
      console.log(`Adding entry to yazl: ${fileName} from zip: ${zip}`);
      // const { zip, stream } = await openEntryReadStream(zipPath, entryName);
      const stream = await openIndexedEntryReadStream(zip, meta);
      // add the readable stream to yazl
      targetZip.addReadStream(stream as any, fileName);

      // when the entry stream ends, close the underlying zip and resolve
      stream.on("end", () => resolve());
      stream.on("error", (e) => reject(e));
    } catch (e) {
      reject(e);
    }
  });
}
