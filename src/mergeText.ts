import { Buffer } from "buffer";

/**
 * Simple heuristic to detect binary buffers:
 * - if contains a null byte -> binary
 * - otherwise treat as text
 */
export function isBufferProbablyBinary(buf: Buffer): boolean {
  for (let i = 0; i < Math.min(buf.length, 1024); i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}


