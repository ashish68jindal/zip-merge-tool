import * as yauzl from "yauzl";
import { ZipEntryMeta } from "./types";

/**
 * Build ZIP entry index with lazyEntries:false.
 * DO NOT call readEntry(). Yauzl auto-emits entry events.
 */
export async function listZipFiles(zipPath: string): Promise<{
  zip: yauzl.ZipFile;
  entries: Map<string, ZipEntryMeta>;
  close: () => void;
}> {
  return new Promise((resolve, reject) => {

    yauzl.open(zipPath, { lazyEntries: false, autoClose: false }, (err, zip) => {
      if (err || !zip) return reject(err);

      const entries = new Map<string, ZipEntryMeta>();

      // Yauzl will automatically emit ALL entries
      zip.on("entry", (entry) => {
        if (entry.fileName.endsWith("/")) {
          // directory → ignore
          return;
        }


        entries.set(entry.fileName, {
          fileName: entry.fileName,
          compressedSize: entry.compressedSize,
          uncompressedSize: entry.uncompressedSize,
          compressionMethod: entry.compressionMethod,
          entry,
        });
      });

      zip.on("end", () => {
        // zip is still OPEN (not auto-closed)
        resolve({
          zip,
          entries,
          close: () => {
            try { zip.close(); } catch { }
          }
        });
      });

      zip.on("error", (e) => {
        try { zip.close(); } catch { }
        reject(e);
      });
    });
  });
}
