/**
 * Calendar changes held for the owner (owner, 2026-12-11): a member whose
 * email is set to Send on approval asked to change, cancel or invite people
 * outside the business to an event. The app keeps the exact change in its own
 * data folder (never one agents can write), the owner sees it on Needs you,
 * and Approve has the app make it at Google. The member is told either way.
 */
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { asksNewTime, type HeldCalendarChange, type HeldEventNow } from '../shared/google';
import { writeFileAtomic } from './atomicFile';

export interface CalendarHeldDeps {
  path: string;
  /** A hive message to the member (from the app). */
  tell(agentId: string, subject: string, body: string): void;
  /** Needs you reads the list again. */
  changed(): void;
  /** Makes the change at Google. When the event moved since the card came up,
   *  nothing is made and `event` is how it stands now, for the card. */
  make(h: HeldCalendarChange): Promise<{ ok: true } | { ok: false; reason: string; event?: HeldEventNow }>;
  /** How the event stands at Google, for a card held without it. */
  read?(h: HeldCalendarChange): Promise<HeldEventNow | undefined>;
  now?: () => number;
}

/** Undecided after a day: not made, and the member is told (as GitHub writes). */
export const CALENDAR_HELD_EXPIRE_MS = 24 * 60 * 60 * 1000;
const MAX_HELD = 200;
const NOTE_MAX = 2000;
/** A card whose event could not be read is tried again after this long. */
const READ_AGAIN_MS = 5 * 60 * 1000;

export type CalendarHeldInput = Omit<HeldCalendarChange, 'id' | 'state' | 'created'>;

const same = (a: CalendarHeldInput, b: HeldCalendarChange): boolean =>
  a.agentId === b.agentId && a.accountId === b.accountId && a.calendarId === b.calendarId && a.eventId === b.eventId && a.kind === b.kind
  && a.notify === b.notify && JSON.stringify(a.what) === JSON.stringify(b.what)
  // The change itself too: one that differs only where the card shows nothing
  // is its own card, never answered by another's (0.5.9 ship review).
  && JSON.stringify(a.patch ?? null) === JSON.stringify(b.patch ?? null);

/** One event can be on two calendars of an account under one id, and changing
 *  one is not changing the other (0.7.4 ship review). "primary" is the
 *  account's own calendar, whose id is its address. */
const onCalendar = (calendarId: string, account: string): string => (calendarId === 'primary' ? account : calendarId).toLowerCase();

/** A member's newer request `b` for the same event does everything its older
 *  one `a` asked: the same fields and guests, with new values or more. */
const covers = (b: HeldCalendarChange, a: HeldCalendarChange): boolean => {
  if (a.agentId !== b.agentId || a.accountId !== b.accountId || a.eventId !== b.eventId || onCalendar(a.calendarId, a.account) !== onCalendar(b.calendarId, b.account) || (a.notify && !b.notify)) return false;
  if (b.kind === 'cancel') return true;
  if (a.kind === 'cancel') return false;
  const has = (mine: string[] | undefined, theirs: string[] | undefined): boolean => (theirs ?? []).every((x) => (mine ?? []).some((y) => y.toLowerCase() === x.toLowerCase()));
  return has(b.what.invite, a.what.invite) && has(b.what.remove, a.what.remove) && has(Object.keys(b.patch ?? {}), Object.keys(a.patch ?? {}));
};

/** Which event, for a message to its member: its id and time, never its title.
 *  Someone outside may have written the title, and a message from the app is
 *  taken at its word (0.7.4 outside review). */
const named = (h: HeldCalendarChange): string => {
  const plain = (v: string): string => v.replace(/[^\w@.:+-]/g, '').slice(0, 80);
  return `the event ${plain(h.eventId)}${h.event?.start ? ` (starts ${plain(h.event.start)})` : ''}`;
};

export class CalendarHeldStore {
  private list: HeldCalendarChange[] = [];
  private loaded = false;
  /** When each card with no event was last looked up. */
  private readonly lookedUp = new Map<string, number>();
  constructor(private readonly deps: CalendarHeldDeps) {}

  private now(): number { return this.deps.now?.() ?? Date.now(); }

  private load(): void {
    if (this.loaded) return;
    try {
      const raw = JSON.parse(readFileSync(this.deps.path, 'utf8')) as { held?: unknown };
      // A change the app was making when it stopped is shown again: making it
      // twice sets the same fields, so Approve stays safe to press.
      this.list = Array.isArray(raw.held)
        ? (raw.held as HeldCalendarChange[]).filter((h) => h && typeof h.id === 'string' && typeof h.agentId === 'string' && typeof h.eventId === 'string').map((h) => ({ ...h, state: 'waiting' as const }))
        : [];
    } catch (e) {
      // Only a file that is not there yet is an empty list. One that could
      // not be read (a passing lock on Windows) or parsed is tried again on
      // the next call and never saved over (0.5.9 ship review).
      this.list = [];
      if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') return;
    }
    this.loaded = true;
    this.dropCovered();
  }

  /** A corrected request takes the place of the one it corrects (owner,
   *  2026-12-24): two cards for one event left the old one to be approved by
   *  mistake. Two different changes keep a card each. */
  private dropCovered(): void {
    this.list = this.list.filter((a, i) => a.state !== 'waiting' || !this.list.slice(i + 1).some((b) => covers(b, a)));
  }

  private save(): void {
    if (!this.loaded) throw new Error('calendar held list not read');
    writeFileAtomic(this.deps.path, JSON.stringify({ held: this.list }, null, 2), 0o600);
  }

  /** Takes out the expired ones; true when any went. */
  private expire(): boolean {
    const cut = this.now() - CALENDAR_HELD_EXPIRE_MS;
    const gone = this.list.filter((h) => h.state === 'waiting' && h.created < cut);
    if (!gone.length) return false;
    this.list = this.list.filter((h) => !gone.includes(h));
    for (const h of gone) this.deps.tell(h.agentId, 'Calendar change expired', `The owner did not decide your change to ${named(h)} on ${h.account} within a day, so it was not made. Ask again if it is still needed.`);
    return true;
  }

  /** Holds a change for the owner. The same change asked again keeps its one
   *  card. Returns false when it could not be kept (the member is told so). */
  hold(input: CalendarHeldInput): boolean {
    try {
      this.load();
      this.expire();
      const kept = this.list.find((h) => same(input, h));
      if (kept) {
        // Its one card says when the event is now, and what it holds now:
        // Approve refuses words the card does not show (outgoing-secrets.md).
        const now = { event: input.event ?? kept.event, holds: input.holds, says: input.says };
        if (kept.state === 'waiting' && JSON.stringify(now) !== JSON.stringify({ event: kept.event, holds: kept.holds, says: kept.says })) {
          Object.assign(kept, now);
          try { this.save(); } catch { /* shown; Approve checks the time again */ }
          this.deps.changed();
        }
        return true;
      }
      if (this.list.length >= MAX_HELD) return false;
      const h: HeldCalendarChange = { ...input, id: `cal-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`, state: 'waiting', created: this.now() };
      const before = this.list;
      this.list = [...before, h];
      this.dropCovered();
      // Not kept, not shown: the member is told the card could not be made.
      try { this.save(); } catch (e) { this.list = before; throw e; }
      this.deps.changed();
      return true;
    } catch {
      return false;
    }
  }

  /** A member deleted an event: the cards waiting for it go too, since there is
   *  nothing left to approve. A whole series takes the cards for its dates. */
  eventGone(byAgentId: string, accountId: string, calendarId: string, eventId: string): void {
    this.load();
    const gone = this.list.filter((h) => h.state === 'waiting' && h.accountId === accountId && onCalendar(h.calendarId, h.account) === onCalendar(calendarId, h.account) && (h.eventId === eventId || h.eventId.startsWith(`${eventId}_`)));
    if (!gone.length) return;
    this.list = this.list.filter((h) => !gone.includes(h));
    try { this.save(); } catch { /* gone from the list shown; Approve would find no event */ }
    for (const h of gone) if (h.agentId !== byAgentId) this.deps.tell(h.agentId, 'Calendar event deleted', `${named(h).replace(/^t/, 'T')} on ${h.account} was deleted, so your change to it no longer waits for the owner. Do not make it again.`);
    this.deps.changed();
  }

  /** A card held before the event's time was kept, looked up at Google so it
   *  says when too (owner, 2026-12-24). The list shows at once; the time
   *  follows. */
  private async lookUp(h: HeldCalendarChange): Promise<void> {
    this.lookedUp.set(h.id, this.now());
    let event: HeldEventNow | undefined;
    try { event = await this.deps.read?.({ ...h, what: { ...h.what } }); } catch { return; /* tried again later */ }
    // Decided, or given its time, while Google answered.
    if (!event || h.event || h.state !== 'waiting' || !this.list.includes(h)) return;
    h.event = event;
    try { this.save(); } catch { /* shown; looked up again next start */ }
    this.deps.changed();
  }

  /** The changes waiting for the owner. */
  waiting(): HeldCalendarChange[] {
    this.load();
    if (this.expire()) { try { this.save(); } catch { /* shown again next read */ } }
    if (this.deps.read) for (const h of this.list) if (!h.event && this.now() - (this.lookedUp.get(h.id) ?? -Infinity) >= READ_AGAIN_MS) void this.lookUp(h);
    return this.list.map((h) => ({ ...h, what: { ...h.what } }));
  }

  /** Expire old ones and tell their members (on a timer). */
  sweep(): void {
    this.load();
    if (!this.expire()) return;
    try { this.save(); } catch { /* tried again next sweep */ }
    this.deps.changed();
  }

  /**
   * The owner's decision. Approve makes the change at Google first; when that
   * fails the card stays, with the reason, and the member hears nothing yet.
   * Retime (owner, 2026-12-15): the owner took that time themself after the
   * card came up; nothing is made and the member finds another time.
   */
  async decide(id: string, decision: 'approve' | 'decline' | 'retime' | 'changes', note?: string): Promise<{ ok: boolean; reason?: string }> {
    this.load();
    // A change past its day is never made, even before the sweep reaches it.
    if (this.expire()) { try { this.save(); } catch { /* shown again next read */ } this.deps.changed(); }
    const h = this.list.find((x) => x.id === id);
    if (!h || h.state !== 'waiting') return { ok: false };
    if (decision === 'retime' && !asksNewTime(h)) return { ok: false };
    const n = typeof note === 'string' ? note.trim().slice(0, NOTE_MAX) : '';
    if (decision === 'changes' && !n) return { ok: false };
    const what = `your change to ${named(h)} on ${h.account}`;
    if (decision !== 'approve') {
      const before = this.list;
      this.list = this.list.filter((x) => x !== h);
      try { this.save(); } catch {
        this.list = before;
        return { ok: false, reason: 'The decision could not be saved. Try again.' };
      }
      // The owner's own words, and what it takes to act on them in a fresh
      // session: the event and who was not invited (owner, 2026-12-24).
      if (decision === 'changes') this.deps.tell(h.agentId, 'Calendar change: changes asked', `The owner asked for changes to ${what} before approving it: ${n}\n\nNothing was changed at Google yet (calendar ${h.calendarId}, event ${h.eventId}${h.what.invite?.length ? `; not invited yet: ${h.what.invite.join(', ')}` : ''}). Do what they ask, then ask for the change again as it should be now${h.what.invite?.length ? ', the invite included' : ''}; what needs their approval comes back to them as a new card.`);
      else if (decision === 'retime') this.deps.tell(h.agentId, 'Calendar change needs another time', `The owner did not approve ${what}: that time no longer works for them. Nothing was changed. Check the calendar again for a time that is free now and ask for the change with that time.`);
      else this.deps.tell(h.agentId, 'Calendar change not approved', `The owner did not approve ${what}. Nothing was changed. Do not make it another way.`);
      this.deps.changed();
      return { ok: true };
    }
    h.state = 'making';
    let res: Awaited<ReturnType<CalendarHeldDeps['make']>>;
    try { res = await this.deps.make({ ...h, what: { ...h.what } }); } catch { res = { ok: false, reason: 'The Google call failed in the app.' }; }
    if (!res.ok) {
      h.state = 'waiting';
      if (res.event) { h.event = res.event; try { this.save(); } catch { /* shown; Approve checks the time again */ } }
      this.deps.changed();
      return { ok: false, reason: res.reason };
    }
    this.list = this.list.filter((x) => x !== h);
    try { this.save(); } catch { /* made; a stale card would only make it again */ }
    const told = h.notify ? ' Google emailed the guests about it.' : ' The guests were not emailed.';
    const done = (h.kind === 'cancel' ? 'cancelled the event' : h.kind === 'invite' ? 'invited the guests' : 'made the change') + (h.event?.recurrence ? ', for every date in the series' : h.event?.oneDate ? ', for that one date' : '');
    this.deps.tell(h.agentId, 'Calendar change made', `The owner approved ${what}, and the app ${done}.${told} Do not make it again.`);
    this.deps.changed();
    return { ok: true };
  }
}
