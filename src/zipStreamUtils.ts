import yauzl from "yauzl";
import { createHash } from "crypto";
import { Buffer } from "buffer";
import { ZipEntryMeta } from "./types";

/**
 * Open read stream for an already-indexed entry.
 * zip must be the same yauzl.ZipFile that created the Entry.
 */
export function openIndexedEntryReadStream(zip: yauzl.ZipFile, meta: ZipEntryMeta): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(meta.entry, (err, stream) => {
      if (err || !stream) return reject(err || new Error("No stream"));
      resolve(stream);
    });
  });
}

export function computeHashOfIndexedEntry(zip: yauzl.ZipFile, meta: ZipEntryMeta): Promise<string> {
  return new Promise(async (resolve, reject) => {
    try {
      const stream = await openIndexedEntryReadStream(zip, meta);
      const hash = createHash("sha256");
      stream.on("data", (chunk: Buffer) => hash.update(chunk));
      stream.on("end", () => resolve(hash.digest("hex")));
      stream.on("error", (e) => reject(e));
    } catch (e) {
      reject(e);
    }
  });
}

export function readIndexedEntryToBuffer(zip: yauzl.ZipFile, meta: ZipEntryMeta): Promise<Buffer> {
  return new Promise(async (resolve, reject) => {
    try {
      const stream = await openIndexedEntryReadStream(zip, meta);
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", (e) => reject(e));
    } catch (e) {
      reject(e);
    }
  });
}
