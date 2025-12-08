// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

export function getTempDirectory(): string | any {
  return process.env.TEMP || process.env.TMPDIR;
}
