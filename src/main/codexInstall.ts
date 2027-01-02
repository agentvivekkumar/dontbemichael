/**
 * The app's own copy of Codex: one pinned release, fetched from the public
 * package registry, checked against the sum kept here, and unpacked into a
 * folder of its own. No Node and no password needed, and the owner's own Codex
 * is never touched or used: the walls and questions were tested on this one.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const CODEX_VERSION = '0.180.0';

interface Build { sum: string; folder: string }
/** The registry's own sha512 of each archive, read 2027-01-01. */
const BUILDS: Readonly<Record<string, Build>> = {
  'win32-x64': { folder: 'x86_64-pc-windows-msvc', sum: 'd2lvL89PG2IqUOoF66EeGOUP9swhXcXDrjcEUqf0oEwa6jUWbGGpi6pnZWugr4UsqsHNcPgMlA5JnHINRH6g0Q==' },
  'win32-arm64': { folder: 'aarch64-pc-windows-msvc', sum: 'Xgm/yL/aXoyP3AGMPKCGf7n0MK6svAjEr9KZCjodbGnhESTLEpxgw13Qotc4swycbqmRVLOTMvArq/jrVOFbcw==' },
  'darwin-x64': { folder: 'x86_64-apple-darwin', sum: 'ActayWiZ1sOVQCZkZEMFzRB5eEYi8Baiesav+QLZSkwjH8ZTPMRVVM/9mRkHRXv0LYdsjYrEr8okKSPNiqmHCA==' },
  'darwin-arm64': { folder: 'aarch64-apple-darwin', sum: '19IG8fNGmwNPqdkP9EusfDJKCP1iexr+WqpgUMSBD5fSstK25p4G+g4w43G1Mlu286PI+nFEDWyA1bjVSTxAJA==' },
  'linux-x64': { folder: 'x86_64-unknown-linux-musl', sum: 'J4NDVus5omTCK+onN+a8KFUcXmP2ddc3FB/FPikrGQfIU5eJyMZ/5gu5bvp49+9pbbvx2YwO6VDMqmT+arcyQg==' },
  'linux-arm64': { folder: 'aarch64-unknown-linux-musl', sum: '8biBqj5XLrjfB1PKB5/WlZjKUGhQ8koRBVi5CIRwg97ZXlcd039vizJ3gOfr/3z/0sUaI+9Rx8GVEtS+fsQ5sA==' }
};

/** The archives are under 300 MB; more than this is not one. */
const MAX_BYTES = 600 * 1024 * 1024;

export function codexArchiveUrl(key: string): string {
  return `https://registry.npmjs.org/@openai/codex/-/codex-${CODEX_VERSION}-${key}.tgz`;
}

export type CodexInstallFault = 'unsupported' | 'download' | 'changed' | 'unpack';
export class CodexInstallError extends Error {
  constructor(readonly fault: CodexInstallFault, detail: string) { super(detail); }
}

export interface CodexInstallOptions {
  /** The app's folder for engines. */
  root: string;
  platform?: string;
  arch?: string;
  /** Electron's net.fetch in the app, which follows the system proxy. */
  fetch?: (url: string) => Promise<Response>;
  unpack?: (archive: string, into: string) => Promise<void>;
  builds?: Readonly<Record<string, Build>>;
  /** Bytes so far, and of how many when the server says. */
  onProgress?: (done: number, total: number | null) => void;
}

const keyOf = (o: CodexInstallOptions): string => `${o.platform ?? process.platform}-${o.arch ?? process.arch}`;
const homeOf = (o: CodexInstallOptions): string => join(o.root, `codex-${CODEX_VERSION}-${keyOf(o)}`);

function programIn(dir: string, o: CodexInstallOptions): string | null {
  const b = (o.builds ?? BUILDS)[keyOf(o)];
  if (!b) return null;
  return join(dir, 'package', 'vendor', b.folder, 'bin', (o.platform ?? process.platform) === 'win32' ? 'codex.exe' : 'codex');
}

/** The pinned Codex, or null when it is not installed. */
export function installedCodex(o: CodexInstallOptions): string | null {
  const p = programIn(homeOf(o), o);
  return p && existsSync(p) ? p : null;
}

function unpackTar(archive: string, into: string): Promise<void> {
  // Windows has tar.exe since 2018, and its own copy by full path is never
  // another program of that name from the PATH.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar';
  return new Promise((ok, no) => execFile(tar, ['-xzf', archive, '-C', into], { windowsHide: true, timeout: 5 * 60_000 }, (e) => (e ? no(e) : ok())));
}

const running = new Map<string, Promise<string>>();

/** Installs it unless it is there. Asked twice at once, it runs once. */
export function installCodex(o: CodexInstallOptions): Promise<string> {
  const home = homeOf(o);
  const now = running.get(home);
  if (now) return now;
  const p = install(o, home).finally(() => running.delete(home));
  running.set(home, p);
  return p;
}

async function install(o: CodexInstallOptions, home: string): Promise<string> {
  const have = installedCodex(o);
  if (have) return have;
  const key = keyOf(o), build = (o.builds ?? BUILDS)[key];
  if (!build) throw new CodexInstallError('unsupported', `no Codex for ${key}`);
  mkdirSync(o.root, { recursive: true });
  // Left by an install that was cut short.
  for (const n of readdirSync(o.root)) if (/^codex-.*\.part$/.test(n)) rmSync(join(o.root, n), { recursive: true, force: true });
  const part = `${home}.part`;
  const archive = join(part, 'codex.tgz');
  mkdirSync(part);
  try {
    await download(o, codexArchiveUrl(key), archive);
    // Read back from the disk: what is unpacked is what was checked.
    const hash = createHash('sha512');
    await pipeline(createReadStream(archive), hash);
    const got = hash.digest(), want = Buffer.from(build.sum, 'base64');
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new CodexInstallError('changed', 'the download is not the Codex that was tested');
    try { await (o.unpack ?? unpackTar)(archive, part); } catch (e) { throw new CodexInstallError('unpack', e instanceof Error ? e.message : String(e)); }
    const program = programIn(part, o);
    if (!program || !existsSync(program)) throw new CodexInstallError('unpack', 'the archive holds no Codex');
    rmSync(archive, { force: true });
    rmSync(home, { recursive: true, force: true });
    // Only a whole install ever has this name.
    renameSync(part, home);
  } catch (e) {
    rmSync(part, { recursive: true, force: true });
    throw e instanceof CodexInstallError ? e : new CodexInstallError('unpack', e instanceof Error ? e.message : String(e));
  }
  const done = installedCodex(o);
  if (!done) throw new CodexInstallError('unpack', 'the archive holds no Codex');
  return done;
}

async function download(o: CodexInstallOptions, url: string, to: string): Promise<void> {
  try {
    const res = await (o.fetch ?? fetch)(url);
    if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
    const total = Number(res.headers.get('content-length')) || null;
    let done = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, next) {
        done += chunk.length;
        if (done > MAX_BYTES) { next(new Error('the download is far too big')); return; }
        o.onProgress?.(done, total);
        next(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), count, createWriteStream(to));
  } catch (e) {
    throw new CodexInstallError('download', e instanceof Error ? e.message : String(e));
  }
}
