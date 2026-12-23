/**
 * A result too big for one answer (a long file from GitHub, long command
 * output) is saved by Claude Code beside its conversations, which nobody on the
 * team may open (issue 867). So a member who asks for its own saved result gets
 * a copy in its own temporary folder, and is told where. The conversations stay
 * shut: only `<its project>/<its own session>/tool-results/<file>` is copied.
 */
import { createHash } from 'node:crypto';
import { closeSync, constants as fsc, fstatSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, sep } from 'node:path';
import { claudeProjectsRoot, inClaudeProjects, projectDirs } from './transcript';

/** The most the app copies: a repo file or a command's output, never a dump. */
export const SAVED_RESULT_MAX = 20 * 1024 * 1024;

const FOLDER = 'tool-results';
const fold = (s: string): string => (process.platform === 'linux' ? s : s.toLowerCase());

/** The saved result a path names, when it is this member's own, else null. */
export function ownSavedResult(path: string, cwds: string[], ownsSession: (id: string) => boolean): string | null {
  if (!inClaudeProjects(path)) return null;
  for (const dir of cwds.flatMap((c) => projectDirs(c))) {
    const rel = relative(fold(dir), fold(path));
    const parts = rel.split(sep);
    if (parts.length !== 3 || parts[0] === '..' || parts[1] !== FOLDER || !parts[2]) continue;
    // The id as written on disk, not folded.
    const id = path.split(sep).at(-3) ?? '';
    if (ownsSession(id)) return path;
  }
  return null;
}

/** The saved result a shell command names in full, or null. */
export function savedResultIn(command: unknown): string | null {
  if (typeof command !== 'string') return null;
  const at = command.indexOf(claudeProjectsRoot());
  if (at < 0) return null;
  const m = /^(.+?[\\/]tool-results[\\/][\w.-]+)/.exec(command.slice(at).split('\n')[0]);
  return m && !m[1].includes('..') ? m[1] : null;
}

/** Copy one into the member's own temporary folder. The name comes from the
 *  file's place and time, so asking again gives the same copy. Null when it is
 *  not a plain file, too big, or cannot be copied. */
export function copySavedResult(file: string, tmp: string): string | null {
  let fd = -1;
  try {
    const st = lstatSync(file);
    if (!st.isFile() || st.nlink !== 1 || st.size > SAVED_RESULT_MAX) return null;
    fd = openSync(file, fsc.O_RDONLY | (fsc.O_NOFOLLOW ?? 0));
    const now = fstatSync(fd);
    if (!now.isFile() || now.ino !== st.ino || now.size > SAVED_RESULT_MAX) return null;
    const key = createHash('sha256').update(`${file}\0${now.size}\0${now.mtimeMs}`).digest('hex').slice(0, 12);
    const ext = extname(basename(file)).replace(/[^.\w]/g, '') || '.txt';
    const out = join(tmp, `saved-result-${key}${ext}`);
    // Never over what is there: the member writes this folder, so a link left
    // under this name is not followed.
    try { writeFileSync(out, readFileSync(fd), { mode: 0o600, flag: 'wx' }); } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || !lstatSync(out).isFile()) return null;
    }
    return out;
  } catch { return null; } finally {
    if (fd >= 0) try { closeSync(fd); } catch { /* closed */ }
  }
}

export const savedResultNote = (copy: string): string =>
  `Large results are saved where the team's conversations are kept, so you can't open them there. Your copy is at ${copy}. Open that one, a part at a time (Read with offset and limit) or with a search.`;
