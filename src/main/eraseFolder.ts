/**
 * Deletes a file or folder whole. On Windows the app's own Node (24, since
 * Electron 45) stops at a file marked read only, and git marks every file of
 * its history that way, so a reset left the office's history behind. There the
 * marks come off first and it is tried once more. Links are never followed.
 */
import { chmodSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** Retried for up to about half a second (100, 200, 300 ms): a file a stopping
 *  process still holds open (Windows) or is closing gets the time to let go,
 *  without freezing the window for long. */
const HOW = { recursive: true, force: true, maxRetries: 3, retryDelay: 100 } as const;

function makeWritable(path: string): void {
  try {
    const at = lstatSync(path);
    if (at.isSymbolicLink()) return;
    chmodSync(path, at.isDirectory() ? 0o700 : 0o600);
    if (at.isDirectory()) for (const name of readdirSync(path)) makeWritable(join(path, name));
  } catch { /* the delete says what is left */ }
}

export function eraseFolder(path: string, platform: NodeJS.Platform = process.platform): void {
  try { rmSync(path, HOW); return; } catch (e) { if (platform !== 'win32') throw e; }
  makeWritable(path);
  rmSync(path, HOW);
}
