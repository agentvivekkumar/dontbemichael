/**
 * The closed business reminder (docs/designs/idle-business-reminder.md).
 *
 * One business is open at a time; the others are closed and nothing runs in
 * them. While a business is open the app saves what waits in it (its Needs you
 * number, and when its follow ups and its schedules come due); once it is
 * closed those saved values are all the reminder reads (D10). A closed business
 * changes nothing while closed, so only time moves its counts.
 *
 *   open business ── needsYou report, board, schedules ──▶ ClosedWaits (saved)
 *   closed business ── ClosedWaits + now ──▶ whatWaits ──▶ row line, button mark
 *                                             reminderPlan ──▶ one notice per 4 h
 *
 * No agent, hive message or prompt ever hears about another business. No
 * electron or node imports: tests load this with plain node.
 */
import { isNextAt, waitingChecks, type GuardCard, type WaitingClock } from './cardGuards';
import { armPlan, type ScheduledMission } from './missions';

/** A business closed this long is due a reminder (owner D5, 2026-12-13). */
export const REMIND_AFTER_MS = 4 * 60 * 60 * 1000;
/** A due business is reminded again this often while it stays closed (D8). */
export const REMIND_EVERY_MS = 4 * 60 * 60 * 1000;

/** What the app saved for a business while it was open. Times in ms. */
export interface ClosedWaits {
  v: 1;
  /** When this was saved. */
  savedAt: number;
  /** The owner items on Needs you then, without reports or items about a
   *  running office (engine setup, a stop, silent members, app updates). */
  needsYou: number;
  /** When an owner item hidden then comes back on its own (a Not now ending,
   *  a list's shelf life ending): each passed time is one more (EOV1). */
  needsYouReturns: number[];
  /** When each follow up comes due: To do cards' next step times and Waiting
   *  cards' check back times. */
  followUpDue: number[];
  /** When each schedule would run: the save time for one already missed. */
  catchUpDue: number[];
}

/** What waits in a closed business now. */
export interface Waits {
  needsYou: number;
  followUps: number;
  catchUps: number;
}

const MAX_TIMES = 500;
const times = (v: unknown): number[] | null =>
  Array.isArray(v) && v.length <= MAX_TIMES && v.every((t) => typeof t === 'number' && Number.isFinite(t)) ? v as number[] : null;
const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : null;

/** A saved file's content, or null when it is not one (unreadable, older, hand edited). */
export function parseClosedWaits(raw: unknown): ClosedWaits | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const needsYou = count(r.needsYou);
  const needsYouReturns = times(r.needsYouReturns);
  const followUpDue = times(r.followUpDue);
  const catchUpDue = times(r.catchUpDue);
  if (r.v !== 1 || typeof r.savedAt !== 'number' || !Number.isFinite(r.savedAt)
    || needsYou === null || !needsYouReturns || !followUpDue || !catchUpDue) return null;
  return { v: 1, savedAt: r.savedAt, needsYou, needsYouReturns, followUpDue, catchUpDue };
}

/** What waits in a closed business at `now`, from what was saved while it was
 *  open; null when nothing sound was saved (the reminder shows the time only). */
export function whatWaits(saved: unknown, now: number): Waits | null {
  const w = parseClosedWaits(saved);
  if (!w) return null;
  const passed = (list: number[]): number => list.filter((t) => t <= now).length;
  return { needsYou: w.needsYou + passed(w.needsYouReturns), followUps: passed(w.followUpDue), catchUps: passed(w.catchUpDue) };
}

/** The office's own upkeep, never a job to catch up: the keep alive and
 *  compaction runs, and the built in standup. */
export function isUpkeep(m: Pick<ScheduledMission, 'id' | 'kind'>, standupId: string): boolean {
  return m.kind === 'heartbeat' || m.kind === 'compact' || m.kind === 'kpis' || m.id === standupId;
}

/** When the open board's follow ups come due: each To do card's next step time
 *  and each Waiting card's check back time, by the hive's own clocks (cards in
 *  triage are left out by the caller, through ownerLedger). Clocks are read, never written. */
export function followUpTimes(tasks: unknown[], clocks: Record<string, WaitingClock> | undefined, now: number): number[] {
  const cards = tasks.filter((t): t is GuardCard => !!t && typeof t === 'object' && typeof (t as GuardCard).id === 'string');
  const out: number[] = [];
  for (const t of cards) if (t.status === 'todo' && isNextAt(t.nextAt)) out.push(Date.parse(t.nextAt));
  const { waiting } = waitingChecks(cards, clocks ?? {}, now);
  for (const c of Object.values(waiting)) {
    const at = Date.parse(c.checkAt);
    if (Number.isFinite(at)) out.push(at);
  }
  return out.sort((a, b) => a - b).slice(0, MAX_TIMES);
}

/** When each of the business's own jobs would run if it opened at `now` or
 *  later: `now` for one already missed (the scheduler fires it at once on
 *  opening, EOV3), else its next slot. Upkeep and switched off jobs are left out. */
export function catchUpTimes(missions: ScheduledMission[], now: number, standupId: string): number[] {
  const out: number[] = [];
  for (const m of missions) {
    if (!m || !m.enabled || isUpkeep(m, standupId)) continue;
    const plan = armPlan(m, now, { standupId, standupFiredThisLaunch: true });
    if (plan.type === 'skip' || plan.type === 'heartbeat') continue;
    out.push(now + Math.max(0, plan.firstDelayMs));
  }
  return out.sort((a, b) => a - b).slice(0, MAX_TIMES);
}

/** A business's reminder snooze: until a time, or off until turned back on. */
export type ReminderSnooze = number | 'off' | undefined;

export function snoozeActive(s: ReminderSnooze, now: number): boolean {
  return s === 'off' || (typeof s === 'number' && s > now);
}

/** A sound snooze from storage or the window, or undefined. */
export function parseSnooze(v: unknown): ReminderSnooze {
  return v === 'off' || (typeof v === 'number' && Number.isFinite(v) && v > 0) ? v : undefined;
}

/** One closed business as the reminder sees it. */
export interface ReminderEntry {
  id: string;
  name: string | null;
  closedAt?: number;
  snooze?: ReminderSnooze;
  lastRemindedAt?: number;
  waits: Waits | null;
}

/** Closed four hours or more and not snoozed. A business with no closed time
 *  (never opened on this install) is never due. */
export function isDue(e: Pick<ReminderEntry, 'closedAt' | 'snooze'>, now: number): boolean {
  if (typeof e.closedAt !== 'number' || snoozeActive(e.snooze, now)) return false;
  return now - e.closedAt >= REMIND_AFTER_MS;
}

/** The due businesses to notify now: none reminded in this closed spell yet,
 *  or the last reminder four hours ago or more (a relaunch keeps the time). */
export function reminderPlan<E extends ReminderEntry>(entries: E[], now: number): E[] {
  return entries.filter((e) => {
    if (!isDue(e, now)) return false;
    const last = e.lastRemindedAt;
    if (typeof last !== 'number' || last < (e.closedAt as number) || last > now) return true;
    return now - last >= REMIND_EVERY_MS;
  });
}

/** The number on the business button: owner items and follow ups across the
 *  due businesses with known counts; 'dot' when a business is due but none
 *  counts; null when nothing is due. Catch ups show on the row only. */
export function buttonMark(entries: Array<{ due?: boolean; waits?: Waits | null }>): number | 'dot' | null {
  const due = entries.filter((e) => e.due);
  if (!due.length) return null;
  const n = due.reduce((sum, e) => sum + (e.waits ? e.waits.needsYou + e.waits.followUps : 0), 0);
  return n > 0 ? n : 'dot';
}

/** How long a business has been closed, in the largest whole unit. */
export function closedFor(ms: number): { unit: 'minutes' | 'hours' | 'days'; n: number } {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 60) return { unit: 'minutes', n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: 'hours', n: hours };
  return { unit: 'days', n: Math.floor(hours / 24) };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The notification's words for one business (main has no translations; the
 *  window's row uses the businessMenu keys with the same parts). */
export function reminderBody(e: Pick<ReminderEntry, 'closedAt' | 'waits'>, now: number): string {
  const c = closedFor(now - (e.closedAt ?? now));
  const closed = `Closed ${plural(c.n, c.unit.slice(0, -1), c.unit)}.`;
  const w = e.waits;
  const parts: string[] = [];
  if (w?.needsYou) parts.push(`${w.needsYou} on Needs you`);
  if (w?.followUps) parts.push(plural(w.followUps, 'follow up', 'follow ups'));
  if (w?.catchUps) parts.push(plural(w.catchUps, 'job to catch up', 'jobs to catch up'));
  if (!parts.length) return `${closed} Its mail and schedules wait.`;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${closed} ${list} ${parts.length === 1 && (w?.needsYou === 1 || w?.followUps === 1 || w?.catchUps === 1) ? 'waits' : 'wait'}.`;
}

/** The grouped notification's words when two or more are due at once. */
export function groupedTitle(entries: Array<Pick<ReminderEntry, 'name'>>): string {
  return `${entries.length} businesses are waiting`;
}
export function groupedBody(entries: Array<Pick<ReminderEntry, 'name'>>): string {
  const names = entries.map((e) => e.name ?? 'New business');
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${list} have been closed a while. Open the business menu to see what waits.`;
}
