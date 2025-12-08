// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import * as diffErrorUtils from "./diff-error-handling";
import * as env from "./environment";
import * as fs from "fs";
import * as hashUtils from "./hash-utils";
import * as path from "path";
import * as q from "q";
import * as security from "./security";
import * as semver from "semver";
import * as storageTypes from "./storage";
import * as stream from "stream";
import * as streamifier from "streamifier";
import * as superagent from "superagent";
import * as yazl from "yazl";
import * as yauzl from "yauzl";
import PackageManifest = hashUtils.PackageManifest;
import Promise = q.Promise;
import request = require("superagent");

interface IArchiveDiff {
  deletedFiles: string[];
  newOrUpdatedEntries: Map<string, string>; // K = name, V = hash
}

interface DiffBlobInfo {
  packageHash: string;
  blobInfo: storageTypes.BlobInfo;
}

export class PackageDiffer {
  private static MANIFEST_FILE_NAME: string = "hotcodepush.json";
  private static WORK_DIRECTORY_PATH: string = env.getTempDirectory();
  private static IS_WORK_DIRECTORY_CREATED: boolean = false;

  private _storage: storageTypes.Storage;
  private _maxPackagesToDiff: number;

  constructor(storage: storageTypes.Storage, maxPackagesToDiff?: number) {
    this._maxPackagesToDiff = maxPackagesToDiff || 1;
    this._storage = storage;
  }


  public static generateDiffArchive(oldManifest: PackageManifest, newManifest: PackageManifest, newArchiveFilePath: string): Promise<any> {
    return Promise<any>(
      (resolve: (value?: any) => void, reject: (reason: any) => void, notify: (progress: any) => void): any => {
        console.log("Generating diff archive...", oldManifest, newManifest, newArchiveFilePath);
        if (!oldManifest || !newManifest) {
          resolve(null);
          return;
        }

        const diff: IArchiveDiff = PackageDiffer.generateDiff(oldManifest.toMap(), newManifest.toMap());

        console.log("Diff generated:", diff);

        if (diff.deletedFiles.length === 0 && diff.newOrUpdatedEntries.size === 0) {
          resolve(null);
          return;
        }

        PackageDiffer.ensureWorkDirectoryExists();

        const diffFilePath = path.join(PackageDiffer.WORK_DIRECTORY_PATH, "diff_" + PackageDiffer.randomString(20) + ".zip");
        const writeStream: stream.Writable = fs.createWriteStream(diffFilePath);
        const diffFile = new yazl.ZipFile();

        diffFile.outputStream.pipe(writeStream).on("close", (): void => {
          resolve(diffFilePath);
        });

        const json: string = JSON.stringify({ deletedFiles: diff.deletedFiles });
        const readStream: stream.Readable = streamifier.createReadStream(json);
        diffFile.addReadStream(readStream, PackageDiffer.MANIFEST_FILE_NAME);

        if (diff.newOrUpdatedEntries.size > 0) {
          yauzl.open(newArchiveFilePath, (error?: any, zipFile?: any): void => {
            if (error) {
              reject(error);
              return;
            }

            zipFile
              .on("error", (error: any): void => {
                reject(error);
              })
              .on("entry", (entry: any): void => {
                if (
                  !PackageDiffer.isEntryInMap(entry.fileName, /*hash*/ null, diff.newOrUpdatedEntries, /*requireContentMatch*/ false)
                ) {
                  return;
                } else if (/\/$/.test(entry.fileName)) {
                  // this is a directory
                  diffFile.addEmptyDirectory(entry.fileName);
                  return;
                }

                let readStreamCounter = 0; // Counter to track the number of read streams
                let readStreamError: any = null; // Error flag for read streams

                zipFile.openReadStream(entry, (error?: any, readStream?: any): void => {
                  if (error) {
                    reject(error);
                    return;
                  }

                  readStreamCounter++;

                  readStream
                    .on("error", (error: any): void => {
                      readStreamError = error;
                      reject(error);
                    })
                    .on("end", (): void => {
                      readStreamCounter--;
                      if (readStreamCounter === 0 && !readStreamError) {
                        // All read streams have completed successfully
                        resolve();
                      }
                    });

                  diffFile.addReadStream(readStream, entry.fileName);
                });

                zipFile.on("close", (): void => {
                  if (readStreamCounter === 0) {
                    // All read streams have completed, no need to wait
                    if (readStreamError) {
                      reject(readStreamError);
                    } else {
                      diffFile.end();
                      resolve();
                    }
                  }
                });
              });
          });
        } else {
          diffFile.end();
        }
      }
    );
  }








  private static generateDiff(oldFileHashes: Map<string, string>, newFileHashes: Map<string, string>): IArchiveDiff {
    const diff: IArchiveDiff = { deletedFiles: [], newOrUpdatedEntries: new Map<string, string>() };

    newFileHashes.forEach((hash: string, name: string): void => {
      if (!PackageDiffer.isEntryInMap(name, hash, oldFileHashes, /*requireContentMatch*/ true)) {
        diff.newOrUpdatedEntries.set(name, hash);
      }
    });

    oldFileHashes.forEach((hash: string, name: string): void => {
      if (!PackageDiffer.isEntryInMap(name, hash, newFileHashes, /*requireContentMatch*/ false)) {
        diff.deletedFiles.push(name);
      }
    });

    return diff;
  }


  private static ensureWorkDirectoryExists(): void {
    if (!PackageDiffer.IS_WORK_DIRECTORY_CREATED) {
      if (!fs.existsSync(PackageDiffer.WORK_DIRECTORY_PATH)) {
        fs.mkdirSync(PackageDiffer.WORK_DIRECTORY_PATH);
      }

      // Memoize this check to avoid unnecessary file system access.
      PackageDiffer.IS_WORK_DIRECTORY_CREATED = true;
    }
  }

  private static isEntryInMap(name: string, hash: any, map: Map<string, string>, requireContentMatch?: boolean): boolean {
    const hashInMap: string | undefined = map.get(name);
    return requireContentMatch ? hashInMap === hash : !!hashInMap;
  }

  private static randomString(length: number): string {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let str = "";
    for (let i = 0; i < length; i++) {
      str += chars[Math.floor(Math.random() * chars.length)];
    }

    return str;
  }
}
