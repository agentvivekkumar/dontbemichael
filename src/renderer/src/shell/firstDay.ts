/**
 * The first launch setup card and tour (docs/designs/first-launch-setup.md),
 * as pure rules: which rows the card shows and in what state, when it ends,
 * and which tour steps there are. FirstDayCard and FirstDayTour draw them.
 * The opening's own rules (clockingIn.ts) still decide who has clocked in.
 */

/** Rows check off in any order; at most one pulses, the first unfinished. */
export type RowState = 'done' | 'active' | 'coming' | 'amber';
export type RowKey = 'michael' | 'team' | 'schedules' | 'tasks';

export interface SetupRow {
  key: RowKey;
  state: RowState;
  /** Counts shown at the end of the row ("1 of 2"). */
  count?: { n: number; total: number };
  /** Names still coming (team), or who has a task and who is next (tasks). */
  coming?: string[];
  handedLast?: string;
  next?: string;
  /** Team: members that did not start. Tasks: the cap passed. */
  failed?: string[];
  capped?: boolean;
  /** Schedules: how many the office has; some could not be saved. */
  schedules?: number;
  someFailed?: boolean;
  /** Team: Try again is under way. */
  retrying?: boolean;
}

/** How long Michael gets to hand out first tasks once everyone is in (R3). */
export const HAND_OUT_CAP_MS = 90_000;
/** How long "All set" stays (R3), and the cap's amber card. */
export const ALL_SET_MS = 2_000;
export const CAP_SHOWN_MS = 4_000;
/** The longest the card stays up, whatever holds it: a read that keeps
 *  failing (the schedules, the task board) must never leave "Setting up"
 *  on the floor for good (ship review, 2026-12-07). Past the opening's own
 *  cap and the hand out cap, with room for a slow first start. */
export const CARD_CAP_MS = 300_000;

/** Whether this launch's team start adds anyone, so the opening must hold for
 *  it. Never for an office with no team (its opening ends once Michael is in,
 *  eng E2), nor after the first run unless someone failed to start. */
export function teamWillStart(c: { businessTeam?: ReadonlyArray<unknown>; businessTeamStarted?: boolean; businessTeamRetry?: ReadonlyArray<string>; research?: { on?: boolean } }): boolean {
  const team = c.businessTeam?.length ?? 0;
  if (!c.businessTeamStarted) return team > 0 || !!c.research?.on;
  return team > 0 && (c.businessTeamRetry?.length ?? 0) > 0;
}

export interface SetupInput {
  godReady: boolean;
  /** The ids the office's team is made of (its picked members and Research). */
  expected: ReadonlyArray<string>;
  /** Everyone on the floor but Michael, with whether they still clock in. */
  floor: ReadonlyArray<{ id: string; name: string; clockingIn: boolean }>;
  /** The opening has ended (everyone in, or its cap): clockingIn.ts decides. */
  openingOver: boolean;
  /** The team start runs, or was expected this launch and has not finished. */
  starting: boolean;
  failed: ReadonlyArray<string>;
  retrying: boolean;
  /** The office's schedules once the team start is done; null before. */
  schedules: number | null;
  schedulesFailed: boolean;
  /** First task cards to hand out, by member, with the card's assignee as the
   *  task board last read it (undefined: not read yet). */
  firstTasks: ReadonlyArray<{ id: string; name: string; assignee?: string }>;
  /** How many first task cards could not be made: the row says so, amber,
   *  and never reads as all handed out. */
  notMade?: number;
  /** When the team row first checked off, for the hand out cap. */
  teamInAt: number | null;
  now: number;
  /** How long the card has been up (ms), for the whole card cap. */
  shownFor?: number;
}

export interface SetupView {
  rows: SetupRow[];
  /** Every row checked off, green: the card ends on "All set". */
  allDone: boolean;
  /** Nothing left to wait for, but a schedule or a first task was not set:
   *  the card ends amber with its rows showing, never on a green "All set".
   *  A member who did not start holds the card instead, with Try again,
   *  until the retry works or the whole card cap ends it. */
  endsAmber: boolean;
  /** The hand out cap passed with work not handed out, or the whole card
   *  cap passed with any row still open. */
  capped: boolean;
  /** The team row checked off at this render (amber counts). */
  teamIn: boolean;
  handedOut: boolean;
}

/** The card's rows at `now`. Handed out means the card's assignee is that
 *  member (R5), whatever its status. */
export function setupView(i: SetupInput): SetupView {
  const rows: SetupRow[] = [{ key: 'michael', state: i.godReady ? 'done' : 'coming' }];
  const hasTeam = i.expected.length > 0;
  let teamIn = true;
  let handedOut = true;
  let capped = false;
  if (hasTeam) {
    const ids = new Set(i.expected);
    const mine = i.floor.filter((a) => ids.has(a.id));
    const inCount = mine.filter((a) => !a.clockingIn).length;
    const failed = i.retrying ? [] : [...i.failed];
    teamIn = i.godReady && i.openingOver && !i.starting;
    rows.push({
      key: 'team',
      state: teamIn ? (failed.length ? 'amber' : 'done') : 'coming',
      count: { n: inCount, total: i.expected.length },
      coming: mine.filter((a) => a.clockingIn).map((a) => a.name),
      ...(failed.length ? { failed } : {}),
      ...(i.retrying ? { retrying: true } : {})
    });
    const scheduled = i.schedules !== null && !i.starting;
    rows.push({ key: 'schedules', state: scheduled ? (i.schedulesFailed ? 'amber' : 'done') : 'coming', ...(scheduled ? { schedules: i.schedules ?? 0, someFailed: i.schedulesFailed } : {}) });
    // Known only once the team start is done; a team with no first tasks has no row.
    const tasks = i.firstTasks;
    const notMade = i.notMade ?? 0;
    if (i.starting || tasks.length > 0 || notMade > 0) {
      const handed = tasks.filter((t) => t.assignee === t.id);
      handedOut = !i.starting && handed.length === tasks.length;
      capped = !handedOut && teamIn && i.teamInAt !== null && i.now - i.teamInAt >= HAND_OUT_CAP_MS;
      const last = handed[handed.length - 1];
      const next = tasks.find((t) => t.assignee !== t.id);
      rows.push({
        key: 'tasks',
        state: handedOut ? (notMade > 0 ? 'amber' : 'done') : capped ? 'amber' : 'coming',
        ...(tasks.length ? { count: { n: handed.length, total: tasks.length } } : {}),
        ...(last && next ? { handedLast: last.name, next: next.name } : {}),
        ...(capped ? { capped: true } : {})
      });
    }
  }
  // The first unfinished row is the one being worked on.
  const first = rows.find((r) => r.state === 'coming');
  if (first) first.state = 'active';
  const allDone = rows.every((r) => r.state === 'done');
  // A schedule or first task not set can't be retried here: nothing more to
  // wait for, so the card ends amber. A member who did not start holds it.
  const endsAmber = !allDone && rows.every((r) => r.state === 'done' || (r.state === 'amber' && !r.capped && !r.failed));
  const stalled = !allDone && !endsAmber && (i.shownFor ?? 0) >= CARD_CAP_MS;
  return { rows, allDone, endsAmber, capped: capped || stalled, teamIn: hasTeam ? teamIn : i.godReady, handedOut: hasTeam ? handedOut : true };
}

/** The tour's steps (R9): your team (only when someone is on the floor),
 *  Talk to Michael, Needs you. */
export type TourStep = 'team' | 'talk' | 'needs';
export function tourSteps(hasTeam: boolean): TourStep[] {
  return hasTeam ? ['team', 'talk', 'needs'] : ['talk', 'needs'];
}

/** What the Needs you step says (R10), by what waits there now. */
export type NeedsLine = 'question' | 'questions' | 'note' | 'empty';
export function needsLine(questions: number, reports: number): NeedsLine {
  if (questions === 1) return 'question';
  if (questions > 1) return 'questions';
  return reports > 0 ? 'note' : 'empty';
}

/** Where the bubble goes beside its anchor: the side asked for, else the
 *  other side when it would leave the window, kept inside the window. */
export interface Box { left: number; top: number; width: number; height: number }
export type Side = 'above' | 'below' | 'left';
export function placeBubble(anchor: Box, bubble: { width: number; height: number }, view: { width: number; height: number }, want: Side, gap = 14, margin = 8): { left: number; top: number; side: Side } {
  const clampX = (x: number) => Math.max(margin, Math.min(x, view.width - bubble.width - margin));
  const clampY = (y: number) => Math.max(margin, Math.min(y, view.height - bubble.height - margin));
  const cx = anchor.left + anchor.width / 2;
  const above = anchor.top - gap - bubble.height;
  const below = anchor.top + anchor.height + gap;
  if (want === 'left') {
    const left = anchor.left - gap - bubble.width;
    if (left >= margin) return { left, top: clampY(anchor.top + Math.min(24, anchor.height / 2) - 20), side: 'left' };
    want = 'below';
  }
  let side: Side = want;
  if (side === 'above' && above < margin) side = 'below';
  else if (side === 'below' && below + bubble.height > view.height - margin && above >= margin) side = 'above';
  return { left: clampX(cx - bubble.width / 2), top: side === 'above' ? Math.max(margin, above) : clampY(below), side };
}

/** A field the owner may be typing in: the tour never takes focus from it,
 *  and Esc there is the field's, never Skip. */
export function isEditable(el: Element | null): boolean {
  if (!el) return false;
  if ((el as HTMLElement).isContentEditable === true) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type);
  }
  return !!el.closest?.('.xterm');
}

/** How long Needs you waits for Michael's first note before it says All clear
 *  as usual. The note took about 25 seconds (measured 2026-12-23). */
export const FIRST_NOTE_WAIT_MS = 180_000;

/** Needs you as opened for a new office (docs/designs/new-office-first-look.md,
 *  M1 to M3): since when, and whether a report has been there yet. */
export interface FirstLook { since: number; seen: boolean }

/** The first look at `now`: over once the owner closes the column, the note
 *  is read, or none came in time. The same object when nothing changed. */
export function nextFirstLook(look: FirstLook | null, i: { column: 'closed' | 'board' | 'person'; reports: number; now: number }): FirstLook | null {
  if (!look || i.column === 'closed') return null;
  if (i.reports > 0) return look.seen ? look : { ...look, seen: true };
  return look.seen || i.now - look.since >= FIRST_NOTE_WAIT_MS ? null : look;
}

/** Whether the floor says "Your office is empty": nobody but Michael (he is no
 *  team), nobody only away (`away`: archived, not back yet, or did not start), and no other
 *  card's moment. */
export function officeEmpty(i: { floor: ReadonlyArray<{ isGod?: boolean }>; away: number; setupOn: boolean; talkStep: boolean; opening: boolean; closing: boolean; teamStarting: boolean; godStatus: string; michaelStopped: boolean }): boolean {
  return i.floor.every((a) => a.isGod) && i.away === 0
    && !i.setupOn && !i.talkStep && !i.opening && !i.closing && !i.teamStarting
    && i.godStatus !== 'booting' && i.godStatus !== 'failed' && !i.michaelStopped;
}
