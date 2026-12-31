/**
 * A public file Research downloaded, carried by the app to the one who asked
 * for it (docs/designs/research-agent-privacy.md "Files from Research", owner
 * 2026-12-31). Research's folders stay closed to everyone: the app reads the
 * file inside Research's desk, never through a link, and copies it into the
 * asker's From teammates folder. A folder, such as a code project, keeps its
 * shape.
 *
 * Everything here came from the internet, so:
 *  - only documents, pictures, data and text pass, judged by their contents;
 *    programs, archives, web pages and scripts that open by themselves do not;
 *  - code goes only to a member whose commands are walled off from the
 *    internet (`code`);
 *  - a file an AI agent obeys because of its name (CLAUDE.md and the like, and
 *    everything hidden, which is where agent and tool settings live) never
 *    passes: Claude Code reads one by itself from any folder it works in;
 *  - nothing is rewritten. Text that reads like it steers an agent is
 *    reported (`flagged`), as for an email attachment: Michael is told.
 */
import { closeSync, constants, lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, sep } from 'node:path';
import { attachmentKind } from '../shared/attachmentKind';
import { flagInstructionLike } from '../shared/untrustedText';
import { TEAMMATE_FILES_FOLDER, attachmentsDir, markAllFromOutside, saveAttachmentFile } from './attachmentSave';
import { openNoFollow, openedInPlace } from './noFollow';
import { readOwnBytes } from './researchNotes';

/** At most this many files in one answer, and this much in all. */
export const RESEARCH_FILES_MAX = 300;
export const RESEARCH_FILES_BYTES = 25 * 1024 * 1024;
/** Paths one answer may name; a project is one. */
const PATHS_MAX = 20;
/** Entries looked at in a folder before it is too big to take. */
const LOOKED_MAX = 5000;
const DEPTH_MAX = 12;
const COPIES_MAX = 50;
/** Text looked through for words that steer an agent, as for an attachment. */
const SCREEN_CHARS = 2_000_000;

const PICTURES_AND_DOCS = new Set(['pdf', 'docx', 'xlsx', 'pptx', 'png', 'jpg', 'jpeg', 'gif', 'webp']);
const DATA = new Set(['txt', 'md', 'markdown', 'rst', 'csv', 'tsv', 'json', 'jsonl', 'ndjson', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'log', 'bib', 'tex', 'srt', 'vtt', 'ics', 'geojson']);
const CODE = new Set(['py', 'pyi', 'ipynb', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'css', 'scss', 'sql', 'r', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'php', 'lua', 'proto', 'graphql', 'lock', 'in', 'typed', 'mk']);
/** Data by its ending, but a tool runs what it says (an install script, a build). */
const RUNS = new Set(['package.json', 'composer.json', 'deno.json', 'pyproject.toml', 'cargo.toml', 'setup.cfg', 'tox.ini', 'tasks.json', 'launch.json', 'docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml']);
/** Read by an AI agent as its instructions, wherever they lie. */
const OBEYED = new Set(['claude.md', 'claude.local.md', 'agents.md', 'agents.override.md', 'agent.md', 'gemini.md', 'crush.md', 'crush.local.md', 'opencode.md', 'skill.md', 'copilot-instructions.md', 'opencode.json', 'crush.json']);
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

export const REFUSED_PATH = 'A file goes as its full path, or several as a list of full paths (at most 20).';
export const REFUSED_PLACE = 'Only a plain file or folder inside the Research working folder can go, never a link.';
export const REFUSED_KIND = 'That is not a kind of file the office takes in. Documents, pictures, data and text are; programs, archives, web pages, hidden files and files that instruct AI agents are not.';
export const REFUSED_CODE = 'Code goes only to a team member whose commands are walled off from the internet, and this one\'s are not. Documents, pictures and data can go.';
export const REFUSED_MANY = `That is more than ${RESEARCH_FILES_MAX} files. Send only the ones that are needed.`;
export const REFUSED_BIG = 'That is more than 25 MB. Send only what is needed.';
export const REFUSED_SAVE = 'The app could not save it in the team member\'s folder.';

class Refused extends Error {}

/** A name that is safe on every system and in a message. */
const plainName = (n: string): boolean =>
  n.length <= 120 && /^[\p{L}\p{N}_(][\p{L}\p{M}\p{N} _.,()+@=~'&[\]-]*$/u.test(n) && !/[. ]$/.test(n) && !RESERVED.test(n);
/** A name as a disk that ignores letter case reads it: there a long s is an s
 *  too, so lower case alone would miss AGENTS.md written with one. */
const folded = (n: string): string => n.normalize('NFKC').toUpperCase().toLowerCase();
/** The path goes into the message, so a name that reads as an order is out. */
const mayPass = (n: string): boolean => plainName(n) && !OBEYED.has(folded(n)) && !flagInstructionLike(n.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/[_.-]+/g, ' ')).length;
const endingOf = (n: string): string => extname(n).slice(1).toLowerCase();

function isText(b: Buffer): boolean {
  if (b.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return true; } catch { return false; }
}

/** The name this file is saved under, or why it does not pass. `alone`: a
 *  picture or document whose name lacks its ending gets it; inside a project
 *  a name is never changed. */
function judged(name: string, bytes: Buffer, code: boolean, alone: boolean): { name: string } | { no: string } {
  const ending = endingOf(name);
  const kind = attachmentKind(bytes, name);
  if (kind && !kind.text) {
    const same = ending === kind.ending || (kind.ending === 'jpg' && ending === 'jpeg');
    if (same) return { name };
    return alone && !DATA.has(ending) && !CODE.has(ending) ? { name: `${ending ? name.slice(0, -ending.length - 1) : name}.${kind.ending}` } : { no: REFUSED_KIND };
  }
  if (PICTURES_AND_DOCS.has(ending)) return { no: REFUSED_KIND };
  // An empty file holds nothing, and code projects need some of theirs.
  if (RUNS.has(folded(name)) && !code) return { no: REFUSED_CODE };
  if (DATA.has(ending)) return kind || !bytes.length ? { name } : { no: REFUSED_KIND };
  if ((CODE.has(ending) && isText(bytes)) || (!ending && (kind || !bytes.length))) return code ? { name } : { no: REFUSED_CODE };
  return { no: REFUSED_KIND };
}

interface Taken { rel: string[]; bytes: Buffer }
interface Item { name: string; folder: boolean; files: Taken[] }

/** One thing an answer named that did not go, and why. The name is Research's
 *  own and is told only to Research. */
export interface NotSent { name: string; why: string }

/** Everything an answer names, read and judged. One of several that can't go
 *  is left out and the rest go (seen live, 2026-12-31: an icon held back two
 *  good pictures). Throws Refused when nothing can, or it is all too much. */
function take(desk: string, file: unknown, code: boolean): { items: Item[]; leftOut: number; refused: NotSent[] } {
  const paths = typeof file === 'string' ? [file] : Array.isArray(file) ? file as unknown[] : [];
  if (!paths.length || paths.length > PATHS_MAX || !paths.every((p): p is string => typeof p === 'string' && isAbsolute(p) && p.length <= 4096 && !p.includes('\0'))) throw new Refused(REFUSED_PATH);
  let root: string;
  try { root = realpathSync(desk); } catch { throw new Refused(REFUSED_PLACE); }
  let left = RESEARCH_FILES_BYTES;
  let count = 0;
  let looked = 0;
  let leftOut = 0;
  const read = (p: string): Buffer | null => {
    const got = readOwnBytes(root, p, left);
    if (got === 'big') throw new Refused(REFUSED_BIG);
    if (got) {
      left -= got.length;
      if (++count > RESEARCH_FILES_MAX) throw new Refused(REFUSED_MANY);
    }
    return got;
  };
  const walk = (dir: string, rel: string[], into: Taken[]): void => {
    if (rel.length > DEPTH_MAX) { leftOut++; return; }
    // Swapped for a link since it was listed: not looked into.
    if (!isPlainDir(dir)) throw new Refused(REFUSED_PLACE);
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (++looked > LOOKED_MAX) throw new Refused(REFUSED_MANY);
      if (!mayPass(e.name)) { leftOut++; continue; }
      const p = join(dir, e.name);
      if (e.isDirectory()) { walk(p, [...rel, e.name], into); continue; }
      const ending = endingOf(e.name);
      // Judged by its name first, so a big file that can't go is never read.
      const known = !ending || PICTURES_AND_DOCS.has(ending) || DATA.has(ending) || CODE.has(ending);
      const bytes = e.isFile() && known ? read(p) : null;
      if (!bytes || 'no' in judged(e.name, bytes, code, false)) { leftOut++; continue; }
      into.push({ rel: [...rel, e.name], bytes });
    }
  };
  const one = (p: string): Item => {
    let real: string;
    let folder: boolean;
    try {
      const st = lstatSync(p);
      if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) throw new Refused(REFUSED_PLACE);
      folder = st.isDirectory();
      real = realpathSync(p);
    } catch (e) { throw e instanceof Refused ? e : new Refused(REFUSED_PLACE); }
    if (!real.startsWith(root + sep)) throw new Refused(REFUSED_PLACE);
    const name = basename(real);
    if (folder) {
      const files: Taken[] = [];
      try { walk(real, [], files); } catch (e) { throw e instanceof Refused ? e : new Refused(REFUSED_PLACE); }
      if (!files.length) throw new Refused(REFUSED_KIND);
      return { name: mayPass(name) ? name : 'project', folder, files };
    }
    if (!mayPass(name)) throw new Refused(REFUSED_KIND);
    const bytes = read(real);
    if (!bytes) throw new Refused(REFUSED_PLACE);
    const j = judged(name, bytes, code, true);
    if ('no' in j) throw new Refused(j.no);
    return { name: j.name, folder, files: [{ rel: [j.name], bytes }] };
  };
  const items: Item[] = [];
  const refused: NotSent[] = [];
  for (const p of paths) {
    try { items.push(one(p)); } catch (e) {
      if (!(e instanceof Refused) || paths.length === 1 || e.message === REFUSED_BIG || e.message === REFUSED_MANY) throw e;
      refused.push({ name: basename(p).slice(0, 120), why: e.message });
    }
  }
  if (!items.length) throw new Refused(refused[0].why);
  return { items, leftOut: leftOut + refused.length, refused };
}

/** True while `dir` is a real folder at that very path. */
const isPlainDir = (dir: string): boolean => {
  try { return lstatSync(dir).isDirectory() && realpathSync(dir) === dir; } catch { return false; }
};

/** A project saved as a new folder. Never into one that is already there: the
 *  member may have worked in an earlier copy. */
function saveFolder(base: string, item: Item, saved: string[], made: string[]): string {
  let top = '';
  for (let n = 1; n <= COPIES_MAX && !top; n++) {
    const dir = join(base, `${item.name}${n === 1 ? '' : ` (${n})`}`);
    try { mkdirSync(dir); top = dir; made.push(dir); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
  if (!top) throw new Refused(REFUSED_SAVE);
  for (const f of item.files) {
    let dir = top;
    for (const part of f.rel.slice(0, -1)) {
      // The member's shell can swap a folder for a link at any moment.
      if (!isPlainDir(dir)) throw new Refused(REFUSED_SAVE);
      dir = join(dir, part);
      try { mkdirSync(dir); made.push(dir); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
    }
    if (!isPlainDir(dir)) throw new Refused(REFUSED_SAVE);
    const path = join(dir, f.rel[f.rel.length - 1]);
    const fd = openNoFollow(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try {
      if (!openedInPlace(fd, path)) throw new Refused(REFUSED_SAVE);
      saved.push(path);
      writeFileSync(fd, f.bytes);
    } finally { closeSync(fd); }
  }
  return top;
}

/** Takes back what this call saved when the rest can't be: the one who asked
 *  is told that nothing came. Only files and folders it made, never by a link. */
function takeBack(files: readonly string[], dirs: readonly string[]): void {
  for (const p of files) try { if (isPlainDir(dirname(p))) unlinkSync(p); } catch { /* moved or gone */ }
  for (const d of [...dirs].reverse()) try { if (isPlainDir(d)) rmdirSync(d); } catch { /* something else is in it */ }
}

export type ResearchFilesResult =
  | { error: string }
  /** `documents`: saved PDF and Office files, whose text still has to be read
   *  and looked through (that takes a reader of its own). */
  | { error?: undefined; paths: string[]; leftOut: number; refused: NotSent[]; flagged: boolean; documents: string[] };

export function handOverResearchFiles(
  input: { desk: string; folder: string; file: unknown; code: boolean },
  mark: (paths: readonly string[]) => void = markAllFromOutside
): ResearchFilesResult {
  const saved: string[] = [];
  /** Of those, the ones that were not there before, and the folders. */
  const fresh: string[] = [];
  const made: string[] = [];
  try {
    const { items, leftOut, refused } = take(input.desk, input.file, input.code);
    let chars = SCREEN_CHARS;
    let flagged = false;
    for (const f of items.flatMap((i) => i.files)) {
      if (flagged || chars <= 0) break;
      if (PICTURES_AND_DOCS.has(endingOf(f.rel[f.rel.length - 1]))) continue;
      const text = f.bytes.toString('utf8').slice(0, chars);
      chars -= text.length;
      flagged = flagInstructionLike(text).length > 0;
    }
    const base = attachmentsDir(input.folder, TEAMMATE_FILES_FOLDER);
    const paths = items.map((i) => {
      if (i.folder) return saveFolder(base, i, fresh, made);
      const ending = extname(i.name).slice(1);
      const path = saveAttachmentFile({ folder: input.folder, name: i.name, ending, bytes: i.files[0].bytes, subfolder: TEAMMATE_FILES_FOLDER }, (p) => { fresh.push(p); });
      saved.push(path);
      return path;
    });
    return { paths, leftOut, refused, flagged, documents: [...new Set([...saved, ...fresh])].filter((p) => ['pdf', 'docx', 'xlsx', 'pptx'].includes(endingOf(p))) };
  } catch (e) {
    takeBack(fresh, made);
    fresh.length = 0;
    if (e instanceof Refused) return { error: e.message };
    console.error('[research] file for a teammate:', (e as NodeJS.ErrnoException)?.code ?? (e as Error)?.name);
    return { error: REFUSED_SAVE };
  } finally {
    mark([...new Set([...saved, ...fresh])]);
  }
}
