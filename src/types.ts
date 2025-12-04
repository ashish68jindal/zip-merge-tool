import * as yauzl from "yauzl";

export interface ZipEntryMeta {
  fileName: string;
  compressedSize: number;
  uncompressedSize: number;
  compressionMethod: number;
  entry: yauzl.Entry;
}
