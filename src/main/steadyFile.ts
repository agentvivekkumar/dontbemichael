/**
 * Reading a file for a person who is not the owner, after its place was
 * checked. An agent can swap a folder on the way for a link between the check
 * and the open, so the open file must still be the one at the checked place,
 * and only what was read from it is used (outside read of 0.7.8, 2026-12-31).
 */
import { randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, mkdirSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { privateRoot } from '../shared/agentPrivatePaths';
import { openNoFollow, openedInPlace } from './noFollow';

/** The bytes at `path`, a real path that was checked. Null when they can't be
 *  had from there, or are more than `max`. */
export function readInPlace(path: string, max: number): Buffer | null {
  let fd: number | null = null;
  try {
    fd = openNoFollow(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const s = fstatSync(fd);
    if (!s.isFile() || s.size > max || !openedInPlace(fd, path)) return null;
    const bytes = Buffer.alloc(s.size);
    let at = 0;
    while (at < bytes.length) { const n = readSync(fd, bytes, at, bytes.length - at, at); if (!n) break; at += n; }
    return bytes.subarray(0, at);
  } catch { return null; } finally { if (fd !== null) closeSync(fd); }
}

/** Has `read` work on a copy no agent can open, gone right after: a reader that
 *  takes a path would open the file by its name again. */
export async function readCopy<T>(home: string, path: string, max: number, read: (copy: string) => Promise<T>): Promise<T | null> {
  const bytes = readInPlace(path, max);
  return bytes && readBytes(home, path, bytes, read);
}

/** The same for bytes already read. `name` gives the copy its ending. */
export async function readBytes<T>(home: string, name: string, bytes: Buffer, read: (copy: string) => Promise<T>): Promise<T> {
  const dir = join(privateRoot(home), 'reading', randomBytes(12).toString('hex'));
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const copy = join(dir, `file${extname(name)}`);
    writeFileSync(copy, bytes, { mode: 0o600, flag: 'wx' });
    return await read(copy);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Copies a run that was stopped halfway left behind. */
export function dropCopies(home: string): void { rmSync(join(privateRoot(home), 'reading'), { recursive: true, force: true }); }
