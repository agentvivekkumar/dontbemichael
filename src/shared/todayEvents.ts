/**
 * The owner's day from their Google calendars (docs/designs/today-calendar.md):
 * what the Today card on Needs you, the next event chip and the closing bar
 * show. Pure, and shared by main and the renderer: no node or electron imports.
 *
 * Main reads raw rows per account (google.ts `readTodayEvents`) and keeps them
 * per account (todayCalendar.ts). Everything else, dedupe across accounts
 * included, happens here when the view is built, so dropping one account never
 * hides an event another account still holds.
 */
import { addressesIn } from './mailHolds';
import { isPublicMailDomain } from './google';

/** The Google event types the card reads (ET1). Work location and birthdays are never asked for. */
// Meetings and Gmail bookings only. Out of office and focus time are time blocks, not
// meetings: never requested and never shown (owner 2026-12-17, replacing ET1's muted rows).
export type TodayEventType = 'default' | 'fromGmail';
export const TODAY_EVENT_TYPES: readonly TodayEventType[] = ['default', 'fromGmail'];

/** One event as one account's calendar holds it. Plain text only. */
export interface TodayRow {
  accountId: string;
  /** The account's address, for E2's authuser. */
  accountEmail: string;
  calendarId: string;
  primary: boolean;
  eventId: string;
  recurringEventId?: string;
  iCalUID?: string;
  title: string;
  type: TodayEventType;
  allDay: boolean;
  /** Timed events: instants (ms). */
  start: number;
  end: number;
  /** All day events: Google's dates, the end exclusive ("YYYY-MM-DD"). */
  startDate?: string;
  endDate?: string;
  /** This account organizes it: its copy wins the dedupe. */
  organizerSelf: boolean;
  /** Guests outside the business (E4). */
  outsideGuests: string[];
  /** A video link on an allowed host (S3), checked in main when the row was built. */
  join?: string;
  /** The event in Google Calendar (E2), checked in main when the row was built. */
  open?: string;
}

/** A copy over this old is read again on the minute tick (owner, 2026-12-16: 15 minutes). */
export const TODAY_STALE_MS = 15 * 60_000;
/** Opening Needs you or coming back to the window reads a copy over this old (D1, O2). */
export const TODAY_LOOK_AGE_MS = 60_000;

/** Why an account's calendar is not current. */
export interface TodayFailure {
  /** Show "Sign in again": a new sign in would help. */
  signIn: boolean;
  /** A connected account whose last read failed: a read can retry it. The card
   *  offers Try again unless Sign in again shows (E1). */
  retry?: boolean;
}

/** What main keeps per account with Calendar. */
export interface TodayAccount {
  accountId: string;
  email: string;
  rows: TodayRow[];
  /** The instants the rows cover: a day outside this range was not read. */
  covered?: { from: number; to: number };
  /** Shown only once it is the account's state the owner should see. */
  failure?: TodayFailure;
  /** More than the cap came back for a calendar: the list is cut short. */
  cutShort?: boolean;
  /** When the last read landed (E2, the Refresh tooltip). */
  readAt?: number;
}

/** What `today:get` returns. `accounts` is empty when no account has Calendar. */
export interface TodayView {
  accounts: TodayAccount[];
  /** A read, or the follow up it queued, is running in main (O1). */
  reading?: boolean;
}

/** A row after dedupe: one per event, keeping every account's copy (E4). */
export interface TodayEvent extends TodayRow {
  copies: Array<{ accountId: string; eventId: string; recurringEventId?: string }>;
}

// ─── Days ─────────────────────────────────────────────────────────────────────

/** Local midnight that starts the day holding `t`. */
export function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `n` days after the one starting the day holding `t` (DST safe). */
export function dayStart(t: number, n: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** The local date of `t` as "YYYY-MM-DD". */
export function ymd(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Whether the event happens at some point in [from, to). */
function overlaps(e: TodayRow, from: number, to: number): boolean {
  if (e.allDay) {
    const s = e.startDate ?? '';
    const x = e.endDate ?? '';
    const day = ymd(from);
    const last = ymd(to - 1);
    return s <= last && x > day;
  }
  return e.start < to && e.end > from;
}

/** Whether the event is over at `now`. An all day event ends at the local midnight after its last day. */
function ended(e: TodayRow, now: number): boolean {
  if (e.allDay) return (e.endDate ?? '') <= ymd(now);
  return e.end <= now;
}

/** Sort key: all day first, then start time, then title. */
function byStart(a: TodayRow, b: TodayRow): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.allDay) return (a.startDate ?? '').localeCompare(b.startDate ?? '') || a.title.localeCompare(b.title);
  return a.start - b.start || a.end - b.end || a.title.localeCompare(b.title);
}

// ─── Dedupe ───────────────────────────────────────────────────────────────────

/**
 * One row per event across accounts and calendars: the same iCalUID at the same
 * start. The kept copy is the organizer's, else the first by account order with
 * the primary calendar first. Every copy is kept for E4.
 */
export function dedupeRows(accounts: readonly TodayAccount[]): TodayEvent[] {
  const order = new Map(accounts.map((a, i) => [a.accountId, i]));
  const all = accounts.flatMap((a) => a.rows);
  const rank = (r: TodayRow): number => (r.organizerSelf ? 0 : 1000) + (order.get(r.accountId) ?? 999) * 2 + (r.primary ? 0 : 1);
  const groups = new Map<string, TodayRow[]>();
  for (const r of all) {
    const key = r.iCalUID ? `${r.iCalUID}|${r.allDay ? r.startDate : r.start}` : `${r.accountId}|${r.calendarId}|${r.eventId}`;
    const g = groups.get(key);
    if (g) g.push(r); else groups.set(key, [r]);
  }
  const out: TodayEvent[] = [];
  for (const g of groups.values()) {
    const sorted = [...g].sort((a, b) => rank(a) - rank(b));
    const kept = sorted[0];
    const seen = new Set<string>();
    const copies = sorted
      .map((r) => ({ accountId: r.accountId, eventId: r.eventId, ...(r.recurringEventId ? { recurringEventId: r.recurringEventId } : {}) }))
      .filter((c) => { const k = `${c.accountId}|${c.eventId}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const guests = [...new Set(g.flatMap((r) => r.outsideGuests))];
    out.push({ ...kept, outsideGuests: guests, copies });
  }
  return out.sort(byStart);
}

// ─── Sections ─────────────────────────────────────────────────────────────────

/** Meetings and bookings count toward the rule of 3; a row of any other type never does. */
export const counts = (e: Pick<TodayRow, 'type'>): boolean => e.type === 'default' || e.type === 'fromGmail';

/** Below this many of today's events still to come, tomorrow shows (D2, D2a). */
export const TOMORROW_BELOW = 3;

export interface TodaySections {
  /** none: no account has Calendar, so nothing shows. reading: nothing read yet (2A). */
  state: 'none' | 'reading' | 'ready';
  today: TodayEvent[];
  /** Null when tomorrow is not shown. */
  tomorrow: TodayEvent[] | null;
  /** "Nothing else today" / "Nothing tomorrow" only for a day every account read. */
  todayEmpty: boolean;
  tomorrowEmpty: boolean;
  /** Accounts the owner should hear about, in config order. */
  failures: Array<{ accountId: string; email: string; signIn: boolean; retry: boolean }>;
  cutShort: boolean;
}

/** Whether every account's last read covers [from, to). */
function everyCovers(accounts: readonly TodayAccount[], from: number, to: number): boolean {
  return accounts.length > 0 && accounts.every((a) => !!a.covered && a.covered.from <= from && a.covered.to >= to);
}

/** The card's lists at `now`. */
/** The Today card has events to show: what is left of today, or tomorrow's
 *  once it shows (owner, 2026-12-16: Needs you opens with them, and the quiet
 *  pill opens them). Not while reading, and not for failures alone. */
export function todayHasEvents(view: TodayView | null, now: number): boolean {
  if (!view) return false;
  const s = todaySections(view, now);
  return s.state === 'ready' && (s.today.length > 0 || (s.tomorrow?.length ?? 0) > 0);
}

/** The Today card shows something: events, or a calendar that could not be
 *  read. The quiet pill opens it for either, so a failed read is never stuck
 *  in a column nothing opens; only events open the column by themselves. */
export function todayCardShows(view: TodayView | null, now: number): boolean {
  if (!view) return false;
  const s = todaySections(view, now);
  return todayHasEvents(view, now) || s.failures.length > 0;
}

export function todaySections(view: TodayView, now: number): TodaySections {
  const accounts = view.accounts;
  const failures = accounts.filter((a) => a.failure).map((a) => ({ accountId: a.accountId, email: a.email, signIn: !!a.failure?.signIn, retry: !!a.failure?.retry }));
  const cutShort = accounts.some((a) => a.cutShort);
  if (!accounts.length) return { state: 'none', today: [], tomorrow: null, todayEmpty: false, tomorrowEmpty: false, failures: [], cutShort: false };
  const read = accounts.some((a) => a.covered);
  if (!read && !failures.length) return { state: 'reading', today: [], tomorrow: null, todayEmpty: false, tomorrowEmpty: false, failures, cutShort };
  const t0 = dayStart(now, 0), t1 = dayStart(now, 1), t2 = dayStart(now, 2);
  const events = dedupeRows(accounts);
  const today = events.filter((e) => overlaps(e, t0, t1) && !ended(e, now));
  const tomorrowAll = events.filter((e) => overlaps(e, t1, t2));
  const left = today.filter(counts).length;
  const showTomorrow = read && left < TOMORROW_BELOW;
  const todayCovered = everyCovers(accounts, now, t1);
  const tomorrowCovered = everyCovers(accounts, t1, t2);
  return {
    state: 'ready',
    today,
    tomorrow: showTomorrow ? tomorrowAll : null,
    todayEmpty: today.length === 0 && todayCovered,
    tomorrowEmpty: showTomorrow && tomorrowAll.length === 0 && tomorrowCovered,
    failures,
    cutShort
  };
}

/** Rows the card shows before "N more", today and tomorrow together (owner, 2026-12-16: keep it simple). */
export const TODAY_SHOWN = 3;

/** The first 3 events across today then tomorrow; the rest behind one "N more". */
export function todayFold(today: TodayEvent[], tomorrow: TodayEvent[] | null, expanded: boolean): { today: TodayEvent[]; tomorrow: TodayEvent[]; rest: number } {
  const next = tomorrow ?? [];
  if (expanded) return { today, tomorrow: next, rest: 0 };
  const t = today.slice(0, TODAY_SHOWN);
  const m = next.slice(0, TODAY_SHOWN - t.length);
  return { today: t, tomorrow: m, rest: today.length + next.length - t.length - m.length };
}

/** Where the card sits: behind the rest line while a blocker shows alone (owner, 2026-12-01). */
export const todayCardSlot = (blockers: number, showRest: boolean): 'top' | 'folded' => (blockers > 0 && !showRest ? 'folded' : 'top');

// ─── Countdown, chip, Join ────────────────────────────────────────────────────

/** From an hour out it carries the minutes too: "in 2 h" for 2 h 50 min reads
 *  almost an hour too close (owner, 2026-12-24). */
export type Countdown = { kind: 'now' } | { kind: 'min'; n: number } | { kind: 'hour'; n: number; m: number };

/** The countdown for one of today's timed events (E3). Null for an event already over. */
export function countdown(e: Pick<TodayRow, 'allDay' | 'start' | 'end'>, now: number): Countdown | null {
  if (e.allDay || e.end <= now) return null;
  if (e.start <= now) return { kind: 'now' };
  const mins = Math.floor((e.start - now) / 60_000);
  if (mins >= 60) return { kind: 'hour', n: Math.floor(mins / 60), m: mins % 60 };
  return { kind: 'min', n: Math.max(1, mins) };
}

/**
 * Which of today's rows carry a countdown: every running timed event says
 * "now", and the next one not yet started gets "in N". Keyed by index in `today`.
 */
export function countdowns(today: readonly TodayEvent[], now: number): Map<number, Countdown> {
  const out = new Map<number, Countdown>();
  let next = -1;
  today.forEach((e, i) => {
    if (e.allDay || e.end <= now) return;
    if (e.start <= now) out.set(i, { kind: 'now' });
    else if (next < 0 || e.start < today[next].start) next = i;
  });
  if (next >= 0) { const c = countdown(today[next], now); if (c) out.set(next, c); }
  return out;
}

/** The next event chip: the first of today's timed meetings or bookings not yet over (running ones first). */
export function nextEvent(today: readonly TodayEvent[], now: number): TodayEvent | null {
  return today.filter((e) => !e.allDay && counts(e) && e.end > now).sort((a, b) => a.start - b.start)[0] ?? null;
}

/** Join shows from 10 minutes before start until the end (E1). */
export const JOIN_BEFORE_MS = 10 * 60_000;
export function joinOpen(e: Pick<TodayRow, 'allDay' | 'start' | 'end' | 'join'>, now: number): boolean {
  return !!e.join && !e.allDay && now >= e.start - JOIN_BEFORE_MS && now < e.end;
}

/** The video services Join opens (S3). A host matches exactly or as a subdomain when marked. */
export const JOIN_HOSTS: ReadonlyArray<{ host: string; subdomains: boolean }> = [
  { host: 'meet.google.com', subdomains: false },
  { host: 'zoom.us', subdomains: true },
  { host: 'teams.microsoft.com', subdomains: false },
  { host: 'teams.live.com', subdomains: false },
  { host: 'webex.com', subdomains: true },
  { host: 'gotomeeting.com', subdomains: false },
  { host: 'meet.goto.com', subdomains: false }
];

function parseHttps(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password ? u : null;
  } catch { return null; }
}

/** The link as Join may open it, or null when its host is not a known video service (S3). */
export function joinLink(url: string | undefined): string | null {
  if (!url) return null;
  const u = parseHttps(url.trim());
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const ok = JOIN_HOSTS.some((h) => host === h.host || (h.subdomains && host.endsWith(`.${h.host}`)));
  return ok ? u.toString() : null;
}

/** The first https link in some text (a location or description). */
export function firstHttpsLink(text: string | undefined): string | undefined {
  if (!text) return undefined;
  for (const m of text.matchAll(/https:\/\/[^\s<>"')\]]+/g)) {
    // "https://zoom.us/j/123, please": the comma or full stop ends the sentence, not the link.
    const link = joinLink(m[0].replace(/[.,;:!?]+$/, ''));
    if (link) return link;
  }
  return undefined;
}

/** The event's Google link as a row may open it (E2): https on www.google.com/calendar/ or calendar.google.com, with the account. */
export function openLink(url: string | undefined, accountEmail: string): string | null {
  if (!url) return null;
  const u = parseHttps(url.trim());
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const ok = (host === 'www.google.com' && u.pathname.startsWith('/calendar/')) || host === 'calendar.google.com';
  if (!ok) return null;
  if (accountEmail) u.searchParams.set('authuser', accountEmail);
  return u.toString();
}

// ─── What waits for an event's people (E4) ────────────────────────────────────

export interface WaitingMail { id: string; to?: string; cc?: string; people?: Array<{ email: string }> }
export interface WaitingHold { id: string; accountId: string; eventId: string; what: { invite?: string[]; remove?: string[] } }

const domainOf = (email: string): string => email.slice(email.lastIndexOf('@') + 1).toLowerCase();

/**
 * The Needs you cards about an event's people: waiting emails to one of its
 * outside guests (exact address, or the same business domain, never a public
 * one), and held calendar changes on the event or inviting or removing a
 * guest. Card keys as the board keys them ("mail:<id>", "calendar:<id>").
 * Member questions never match.
 */
export function waitingFor(e: Pick<TodayEvent, 'outsideGuests' | 'copies' | 'recurringEventId'>, mail: readonly WaitingMail[], holds: readonly WaitingHold[]): string[] {
  const guests = e.outsideGuests.map((g) => g.toLowerCase());
  const guestSet = new Set(guests);
  const domains = new Set(guests.map(domainOf).filter((d) => d && !isPublicMailDomain(d)));
  const matches = (addr: string): boolean => guestSet.has(addr) || domains.has(domainOf(addr));
  const keys: string[] = [];
  for (const m of mail) {
    const addrs = [...addressesIn(m.to), ...addressesIn(m.cc), ...(m.people ?? []).map((p) => (p.email ?? '').toLowerCase()).filter(Boolean)];
    if (addrs.some(matches)) keys.push(`mail:${m.id}`);
  }
  const recurring = e.recurringEventId ?? e.copies.find((c) => c.recurringEventId)?.recurringEventId;
  for (const h of holds) {
    const onEvent = e.copies.some((c) => c.accountId === h.accountId && c.eventId === h.eventId) || (!!recurring && h.eventId === recurring);
    const people = [...(h.what.invite ?? []), ...(h.what.remove ?? [])].map((p) => p.toLowerCase());
    if (onEvent || people.some((p) => guestSet.has(p))) keys.push(`calendar:${h.id}`);
  }
  return keys;
}

/** The Refresh button's read age (E2): from the oldest read among accounts
 *  read with no failure showing. Null when no account qualifies. */
export type RefreshAge = { kind: 'now' } | { kind: 'min'; n: number } | { kind: 'hour'; n: number };
export function refreshAge(view: TodayView | null, now: number): RefreshAge | null {
  if (!view) return null;
  const times = view.accounts.filter((a) => a.readAt !== undefined && !a.failure).map((a) => a.readAt as number);
  if (!times.length) return null;
  const ms = Math.max(0, now - Math.min(...times));
  if (ms < 60_000) return { kind: 'now' };
  if (ms < 3_600_000) return { kind: 'min', n: Math.floor(ms / 60_000) };
  return { kind: 'hour', n: Math.floor(ms / 3_600_000) };
}

/** The `today:get` options a page may pass; anything else is dropped. */
export interface TodayGetArgs { wait?: boolean; waitMs?: number; maxAgeMs?: number; asked?: boolean }
export function todayGetArgs(raw: unknown): TodayGetArgs {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const out: TodayGetArgs = { wait: o.wait === true };
  const num = (v: unknown, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : undefined);
  const waitMs = num(o.waitMs, 15_000);
  if (waitMs !== undefined) out.waitMs = waitMs;
  if (typeof o.maxAgeMs === 'number' && Number.isFinite(o.maxAgeMs) && o.maxAgeMs >= 0 && o.maxAgeMs <= TODAY_STALE_MS) out.maxAgeMs = o.maxAgeMs;
  if (o.asked === true) out.asked = true;
  return out;
}

/** Where the Needs you column stands, for the read when it opens (D1). */
export interface BoardState { open: boolean; minimized: boolean; floorView: string; rightColumn: string; personPicked: boolean }
/** Whether the column shows the board: open, not minimized, the office or a
 *  file in front, and board mode (person mode with no person shows the board). */
export function boardShown(b: BoardState): boolean {
  const floor = b.floorView === 'office' || b.floorView === 'file';
  const board = b.rightColumn === 'board' || (b.rightColumn === 'person' && !b.personPicked);
  return b.open && !b.minimized && floor && board;
}
/** The board went from not shown to shown. The first evaluation (prev null) never counts. */
export function boardOpened(prev: BoardState | null, next: BoardState): boolean {
  return prev !== null && !boardShown(prev) && boardShown(next);
}

/** How a press ended (DR2, eng re-run OV2): done when a connected account was
 *  read (a press reads every one) and none failed; failed when one did or the
 *  call failed; null when the press could read nothing (only accounts that
 *  need a new sign in). */
export type PressResult = 'done' | 'failed' | null;
export function pressResult(view: TodayView | null, callFailed: boolean): PressResult {
  if (callFailed) return 'failed';
  if (!view) return null;
  // Connected: no failure, or a failure a read can retry (needs attention
  // accounts carry a failure without retry and are never read).
  const connected = view.accounts.filter((a) => !a.failure || a.failure.retry);
  if (!connected.length) return null;
  return connected.some((a) => a.failure?.retry) ? 'failed' : 'done';
}
