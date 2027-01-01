import fs from 'node:fs';
import path from 'node:path';

export class SourceError extends Error {}

/** Reads scanned files only, proving each time that the path still lies where it was scanned. */
export class SafeReader {
  root: string;
  /** `root` must already be canonical (fs.realpathSync.native). */
  constructor(root: string) { this.root = root; }

  read(relative: string, maxBytes: number): { data: Buffer; truncated: boolean; totalBytes: number } {
    const parts = relative.split('/');
    if (/[\\:\0]/.test(relative) || parts.some((p) => p === '' || p === '.' || p === '..')) throw new SourceError('unsafe path');
    const full = path.join(this.root, ...parts);
    let fd: number | undefined;
    try {
      // A link or junction anywhere in the path makes the canonical path differ.
      const real = fs.realpathSync.native(full);
      if (path.relative(this.root, real).split(path.sep).join('/') !== relative) throw new SourceError('path leaves the scanned folder');
      fd = fs.openSync(full, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
      const opened = fs.fstatSync(fd, { bigint: true });
      const named = fs.lstatSync(real, { bigint: true });
      if (!opened.isFile() || !named.isFile() || opened.ino !== named.ino || opened.dev !== named.dev) throw new SourceError('not the scanned file');
      const totalBytes = Number(opened.size);
      const buffer = Buffer.alloc(Math.min(totalBytes, maxBytes));
      let filled = 0;
      while (filled < buffer.length) {
        const n = fs.readSync(fd, buffer, filled, buffer.length - filled, filled);
        if (n === 0) break;
        filled += n;
      }
      return { data: buffer.subarray(0, filled), truncated: totalBytes > maxBytes, totalBytes };
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('the file is no longer readable');
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  }
}

/** Decodes UTF-8, dropping a character cut in half by the size cap. */
export function decodeText(data: Buffer, truncated: boolean): string | null {
  if (data.subarray(0, 8000).includes(0)) return null;
  return new TextDecoder('utf-8').decode(data, { stream: truncated });
}
