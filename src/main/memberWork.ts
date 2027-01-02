/**
 * Keeps the list of work each member handles (shared/memberWork.ts). The quick
 * check runs in the background when a member's job text is new or changed,
 * one member at a time, and never holds anything up: until it has answered,
 * and whenever it fails, the last list stands, or the member's department.
 *
 * The list lives in the app's private folder: an agent that could write it
 * could take over another job's questions.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { privateRoot } from '../shared/agentPrivatePaths';
import { isFoundationJob, type FoundationJob } from '../shared/foundations';
import { jobText, readWork, workOf, workPrompt, type JobSource } from '../shared/memberWork';
import { hiddenFailLog, hiddenFailReason } from '../shared/failureReport';
import { writeFileAtomic } from './atomicFile';
import { runHiddenModel } from './hiddenModel';
import { quickCheckOptions, type QuickCheckDeps } from './standingCheck';

export const WORK_FILE = 'member-work.json';
/** The owner may still be typing the job. */
const SETTLE_MS = 20_000;
const RETRY_MS = 60 * 60_000;
const TRIES = 3;

interface Kept { key: string; work: FoundationJob[] }

export interface MemberWorkDeps {
  /** The office's data folder; null while no office is open. */
  home: () => string | null;
  /** The members whose work counts: never Michael, Research or the assistant. */
  members: () => JobSource[];
  /** Reads one job; null when it couldn't. */
  check: (text: string) => Promise<FoundationJob[] | null>;
  /** A member's list changed. */
  changed?: () => void;
  now?: () => number;
  settleMs?: number;
}

const keyOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 24);

export class MemberWork {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private again = false;
  /** Checks that failed, by member and job text. */
  private readonly failed = new Map<string, { tries: number; at: number }>();
  private cache: { path: string; kept: Record<string, Kept> } | null = null;
  constructor(private readonly deps: MemberWorkDeps) {}
  private now(): number { return (this.deps.now ?? Date.now)(); }

  private path(): string | null {
    const home = this.deps.home();
    return home ? join(privateRoot(home), WORK_FILE) : null;
  }
  /** Only this class writes the file, so it is read once for each office. */
  private kept(): Record<string, Kept> {
    const path = this.path();
    if (!path) return {};
    if (this.cache?.path === path) return this.cache.kept;
    const kept: Record<string, Kept> = Object.create(null);
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, Partial<Kept> | null>;
      for (const [id, v] of Object.entries(raw ?? {})) {
        if (v && typeof v.key === 'string' && Array.isArray(v.work)) kept[id] = { key: v.key, work: v.work.filter(isFoundationJob) };
      }
    } catch { /* none yet, or unreadable: every job is read again */ }
    this.cache = { path, kept };
    return kept;
  }
  private save(path: string, kept: Record<string, Kept>): void {
    this.cache = { path, kept };
    mkdirSync(dirname(path), { recursive: true });
    writeFileAtomic(path, JSON.stringify(kept, null, 1));
  }

  /** What this member works on, now. */
  of(member: JobSource): FoundationJob[] { return workOf(member, this.kept()[member.id]?.work); }

  /** A job may have changed: look once things are quiet. */
  poke(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.catchUp(); }, this.deps.settleMs ?? SETTLE_MS);
    this.timer.unref?.();
  }

  /** Reads every job whose text is new, one at a time. */
  async catchUp(): Promise<void> {
    if (this.running) { this.again = true; return; }
    this.running = true;
    try {
      do {
        this.again = false;
        const path = this.path();
        if (!path) return;
        for (const m of this.deps.members()) {
          const text = jobText(m);
          const key = keyOf(text);
          if (!text || this.kept()[m.id]?.key === key) continue;
          const mark = `${path} ${m.id} ${key}`;
          const f = this.failed.get(mark);
          if (f && (f.tries >= TRIES || this.now() - f.at < RETRY_MS)) continue;
          const work = await this.deps.check(text).catch(() => null);
          // The owner may have switched business, changed the job again or
          // removed the member while it was read.
          if (this.path() !== path) return;
          const still = this.deps.members().find((x) => x.id === m.id);
          if (!still || keyOf(jobText(still)) !== key) { this.again ||= !!still; continue; }
          if (!work) { this.failed.set(mark, { tries: (f?.tries ?? 0) + 1, at: this.now() }); continue; }
          this.failed.delete(mark);
          const before = this.of(still).join();
          this.save(path, { ...this.kept(), [m.id]: { key, work } });
          if (this.of(still).join() !== before) this.deps.changed?.();
        }
      } while (this.again);
    } catch (e) {
      console.error('[work] reading jobs', e);
    } finally { this.running = false; }
  }

  /** A later hire under this id starts with nothing left over. */
  dropMember(id: string): void {
    const path = this.path();
    const kept = this.kept();
    if (!path || !kept[id]) return;
    const next = { ...kept };
    delete next[id];
    this.save(path, next);
  }
}

/** The quick check itself: no tools, no thinking, a minute at most. */
export function workCheck(deps: QuickCheckDeps): MemberWorkDeps['check'] {
  return async (text) => {
    const r = await runHiddenModel(workPrompt(text, randomBytes(6).toString('hex')), { ...quickCheckOptions(deps), answerReady: (a) => readWork(a) !== null });
    const work = r.ok ? readWork(r.text) : null;
    if (!work) deps.log?.({ kind: 'work-check-unread', reason: r.ok ? 'unreadable' : hiddenFailReason(r), ...hiddenFailLog(r) });
    return work;
  };
}
