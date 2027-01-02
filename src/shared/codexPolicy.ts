/**
 * One member's walls on Codex: the office's folder rules (folderAccess.ts)
 * turned into a Codex permission profile, which the operating system enforces.
 *
 * Nothing is open unless it is named here. Codex gives the most specific
 * folder the last word and lets a block beat a grant of the same folder, so a
 * private folder inside a shared one stays shut and a member's own folder
 * inside Michael's stays open.
 */
import { isAbsolute, relative, resolve } from 'node:path';

export type CodexAccess = 'read' | 'write' | 'deny';

export interface CodexWalls {
  /** Folders the member's commands may write, its own working folder first. */
  write: string[];
  /** Folders and files they may read. */
  read: string[];
  /** Never read or written, even inside a folder that is open. */
  deny: string[];
  /** Never written, even inside a folder that may be. Still read there. */
  keep: string[];
}

export interface CodexProfile {
  filesystem: Record<string, CodexAccess>;
  network: { enabled: false };
}

/** What every command needs to run at all: the system's own programs. */
const SYSTEM = ':minimal';

const RANK: Record<CodexAccess, number> = { read: 0, write: 1, deny: 2 };

/** Codex reads these as patterns, so a folder with one in its name can't be
 *  named exactly. */
const PATTERN = /[*?[\]{}]/;

export class CodexWallError extends Error {}

export function codexProfile(walls: CodexWalls, caseInsensitive: boolean): CodexProfile {
  const key = (p: string) => (caseInsensitive ? p.toLowerCase() : p);
  const rules = new Map<string, { path: string; access: CodexAccess }>();
  const clean = (p: string): string => {
    if (!p || !isAbsolute(p)) throw new CodexWallError(`not a full path: ${p}`);
    const full = resolve(p);
    if (PATTERN.test(full)) throw new CodexWallError(`a folder name Codex would read as a pattern: ${full}`);
    return full;
  };
  const add = (p: string, access: CodexAccess): void => {
    const path = clean(p);
    const had = rules.get(key(path));
    if (!had || RANK[access] > RANK[had.access]) rules.set(key(path), { path, access });
  };
  /** What the closest rule at or above a folder says; undefined is shut. */
  const at = (path: string): CodexAccess | undefined => {
    let best: { path: string; access: CodexAccess } | undefined;
    for (const r of rules.values()) {
      const rel = relative(key(r.path), key(path));
      const inside = rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
      if (inside && (!best || r.path.length > best.path.length)) best = r;
    }
    return best?.access;
  };

  if (!walls.write.length) throw new CodexWallError('a member needs a folder of its own');
  // With nothing blocked by name, Codex runs a command it was let out for with
  // no wall at all, and offers to run a refused one again that way. One block
  // is enough to rule both out (Codex 0.180.0, tools/orchestrator.rs).
  if (!walls.deny.length) throw new CodexWallError('a member needs at least one blocked folder');
  for (const p of walls.read) add(p, 'read');
  for (const p of walls.write) add(p, 'write');
  // A grant of a whole disk or an empty root would open everything.
  for (const r of rules.values()) {
    if (resolve(r.path, '..') === r.path) throw new CodexWallError(`a whole disk can't be opened: ${r.path}`);
  }
  for (const p of walls.deny) add(p, 'deny');
  // Shortest first, so each is judged with the rules above it in place. One
  // that is shut already needs no rule, and a rule would open it for reading.
  for (const p of [...walls.keep].map(clean).sort((a, b) => a.length - b.length)) {
    if (at(p) !== 'write') continue;
    rules.set(key(p), { path: p, access: 'read' });
  }

  const filesystem: Record<string, CodexAccess> = { [SYSTEM]: 'read' };
  for (const { path, access } of [...rules.values()].sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))) {
    filesystem[path] = access;
  }
  return { filesystem, network: { enabled: false } };
}

/** A member's id as a profile name: Codex keeps names starting with ':' for
 *  its own. */
export function codexProfileName(agentId: string): string {
  return `member-${agentId.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

/** The office's folder rules (folderAccess.ts) as Codex walls. Claude's start
 *  from everything open but what is closed; these start from nothing open, so
 *  what every member may read is named too (`reads`). Where the rules both open
 *  and close one folder, it is closed. */
export function codexWalls(o: {
  cwd: string;
  /** Folders it may write besides (hive.agentWritableDirs, its scratch folder). */
  writable: string[];
  policy?: { sandbox: { denyWrite: string[]; denyRead: string[]; allowRead: string[] } };
  reads: string[];
  /** Closed to every member on Codex: the app's own Codex folder. */
  closed: string[];
}): CodexWalls {
  const list = (...l: string[][]) => Array.from(new Set(l.flat().filter(Boolean)));
  const s = o.policy?.sandbox;
  return {
    write: list([o.cwd], o.writable),
    read: list(s?.allowRead ?? [], o.reads),
    deny: list(s?.denyRead ?? [], o.closed),
    keep: list(s?.denyWrite ?? [])
  };
}
