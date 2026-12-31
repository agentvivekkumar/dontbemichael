/**
 * Which files a member made itself just now (owner, 2026-12-31): it may clear
 * those out without a card (docs/designs/plain-member-asks.md, "Files it just
 * made"). Nick cleared 17 failed test results it had made minutes before, and
 * the owner was asked as if they were anyone's documents.
 *
 * The proof is time: the folder and everything in it came to be while one of
 * this member's own commands or saves ran, and nothing was changed since by
 * anyone else. What can't be shown that way still asks. Kept in memory: after
 * a restart nothing is known, so everything asks.
 */
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { ATTACHMENTS_FOLDER, TEAMMATE_FILES_FOLDER } from './attachmentSave';

/** How long what a member made counts as just made. */
export const MADE_KEEP_MS = 2 * 60 * 60_000;
/** More than this in the folder is not looked through: it asks. */
export const MADE_MAX_ENTRIES = 2000;
/** Longest a command runs, so one that never reported its end stops counting. */
const OPEN_MAX_MS = 15 * 60_000;
/** Words that bring a file in from elsewhere: it may be the only copy. */
const MOVES = /(^|[^A-Za-z])(mv|ln|rsync|ditto|ren|mi|link|symlink)([^A-Za-z]|$)|rename|move/i;

/** The app puts files there, from the owner or a teammate. */
const appPuts = (name: string): boolean => [TEAMMATE_FILES_FOLDER, ATTACHMENTS_FOLDER].some((f) => f.toLowerCase() === name.toLowerCase());

interface Span { agentId: string; text: string; from: number; to: number | null }

export class MadeFiles {
  private spans: Span[] = [];
  private readonly open = new Map<string, Span>();
  constructor(private readonly now: () => number = Date.now) {}

  /** A command or save the app let through is about to run. */
  started(agentId: string, useId: string | undefined, text: unknown): void {
    if (!useId) return;
    const at = this.now();
    this.spans = this.spans.filter((s) => (s.to ?? s.from) > at - MADE_KEEP_MS);
    for (const [id, s] of this.open) if (s.from < at - OPEN_MAX_MS) this.open.delete(id);
    const span: Span = { agentId, text: typeof text === 'string' ? text : '', from: at, to: null };
    this.spans.push(span);
    this.open.set(useId, span);
  }

  ended(useId: string | undefined): void {
    const s = useId ? this.open.get(useId) : undefined;
    if (!s) return;
    s.to = this.now();
    this.open.delete(useId!);
  }

  /** The member's own finished span at that moment, when no one else's was running. */
  private during(agentId: string, ms: number): Span | null {
    const at = this.now();
    let mine: Span | null = null;
    for (const s of this.spans) {
      const to = s.to ?? Math.min(at, s.from + OPEN_MAX_MS);
      // Our clock drops the part of a millisecond that the file system keeps.
      if (ms < s.from || ms >= to + 1) continue;
      if (s.agentId !== agentId) return null;
      if (s.to !== null) mine = s;
    }
    return mine;
  }

  /** Whether the member made this folder and everything in it just now, itself. */
  madeAll(agentId: string, folder: string, command: string): boolean {
    try {
      if (realpathSync(folder).split(sep).some(appPuts)) return false;
      if (MOVES.test(command)) return false;
      const top = lstatSync(folder);
      if (!top.isDirectory()) return false;
      const born = this.during(agentId, top.birthtimeMs);
      if (!born || !born.text.includes(basename(folder))) return false;
      if (this.spans.some((s) => s.agentId === agentId && s.from >= born.from && MOVES.test(s.text))) return false;
      let left = MADE_MAX_ENTRIES;
      const whole = (dir: string): boolean => readdirSync(dir).every((name) => {
        if (--left < 0 || appPuts(name)) return false;
        const p = join(dir, name);
        const s = lstatSync(p);
        if (!this.during(agentId, s.birthtimeMs)) return false;
        if (s.isDirectory()) return whole(p);
        return s.isFile() && !!this.during(agentId, s.mtimeMs);
      });
      return whole(folder);
    } catch { return false; }
  }
}
