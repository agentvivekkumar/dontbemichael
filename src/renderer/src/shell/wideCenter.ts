/**
 * Who has the center of the window (docs/designs/open-wide-everywhere.md).
 * Everything that opens wide opens in the same place, one at a time: a
 * person's or Michael's panel (with Edit over it), the conversation with
 * Michael, or a long Needs you card. The Needs you column is hidden meanwhile
 * (owner, 2026-12-30). Panels and the conversation share one remembered
 * choice; a card is never remembered. Whatever the owner opened last takes the
 * center, and the other waits at the side.
 *
 * Pure, with no imports, so the tests load it as it runs.
 */

/** The last owner action that opened something: the conversation, or the
 *  right column (a person, Michael's panel, or the Needs you board). */
export type CenterClaim = 'dock' | 'column' | null;

export type Center = 'dock' | 'panel' | 'card' | null;

/** Why something wide stepped aside by itself, so it can come back by itself:
 *  a file was shown, or another view was picked. */
export type Aside = 'file' | 'view' | null;

export interface CenterState {
  /** The owner's one remembered choice, set only by the Open wide button. */
  openWide: boolean;
  /** Esc, the Needs you button or a file sent it to the side for now. */
  sideForNow: boolean;
  dockOpen: boolean;
  selectedId: string | null;
  rightColumn: string;
  floorView: string;
  centerClaim: CenterClaim;
  wideCard: WideCard | null;
}

/** The right column shows on the office and beside a file only. */
const columnView = (view: string): boolean => view === 'office' || view === 'file';

export function centerOf(s: CenterState): Center {
  if (cardCentered(s)) return 'card';
  if (!s.openWide || s.sideForNow) return null;
  if (s.dockOpen && s.centerClaim !== 'column') return 'dock';
  return s.rightColumn === 'person' && !!s.selectedId && columnView(s.floorView) && s.centerClaim !== 'dock' ? 'panel' : null;
}

/** The one stored choice, from what storage holds: before it was one choice,
 *  panels and the conversation each had their own, and either one being wide
 *  counts. */
export function storedWide(get: (key: string) => string | null): boolean {
  const own = get('cth.openWide');
  if (own !== null) return own === '1';
  return get('cth.panelWide') === '1' || get('cth.dockWide') === '1';
}

/** Esc in the conversation (6B): wide, it goes back to the side for now, from
 *  the message box too; at the side, Esc inside the conversation closes it,
 *  and Esc in the message box does nothing, as before. */
export function dockEscAction(e: { wide: boolean; inDock: boolean; composing: boolean }): 'side' | 'close' | 'none' {
  if (e.composing) return 'none';
  if (e.wide) return 'side';
  return e.inDock ? 'close' : 'none';
}

/** A file shown while a panel or the conversation is wide takes the center
 *  (open-file-from-wide-dock.md): it goes to the side for now, and comes back
 *  when the file closes. A side the owner chose is left as it is. */
export function fileShownPatch(s: CenterState): { sideForNow: true; aside: 'file' } | null {
  const c = centerOf(s);
  return c === 'dock' || c === 'panel' ? { sideForNow: true, aside: 'file' } : null;
}

/** After a file tab closes: when no file is shown any more and a file moved
 *  it, it comes back wide. Another file still shown, or a side the owner chose,
 *  keeps it at the side. */
export function fileClosedPatch(s: { aside: Aside }, viewAfter: string): { sideForNow: false; aside: null } | null {
  return s.aside === 'file' && viewAfter !== 'file' ? { sideForNow: false, aside: null } : null;
}

/** Another view picked while the conversation is wide, or waits behind a wide
 *  card that this view puts away, shows that view: the conversation steps
 *  aside, and the office brings it back. */
export function viewChangedPatch(before: CenterState, after: CenterState & { aside: Aside }): { sideForNow: boolean; aside: Aside } | null {
  if (before.floorView === after.floorView) return null;
  if (after.floorView === 'office') return after.aside === 'view' ? { sideForNow: false, aside: null } : null;
  if (after.floorView === 'file') return fileShownPatch(after);
  return centerOf(after) === 'dock' ? { sideForNow: true, aside: 'view' } : null;
}

/** Where everything wide sits, under the top bar (wide panel WD2). */
export const WIDE_FRAME = { position: 'absolute', top: 12, bottom: 12, insetInlineStart: '10%', insetInlineEnd: '10%', zIndex: 200 } as const;

/** The element id of the center host the wide 1:1 is drawn into (App.tsx). */
export const DOCK_CENTER_ID = 'cth-dock-center';

/**
 * A long Needs you card open wide (docs/designs/needs-you-card-wide.md): an
 * email draft, a WhatsApp reply, a Work style update or a Report card moves
 * to the center. Only the owner's click sets it and it is never remembered
 * (3A); anything else the owner opens there clears it (E2). A file tab sends
 * it to the side for now (M6).
 */
export interface WideCard { key: string; asideForFile: boolean }

/** Where a wide card can stay: the Needs you board in the column, on the
 *  office or a file tab. A person's panel, a closed column or another view
 *  sends it back (M6). */
export function wideCardStays(s: { rightColumn: string; floorView: string }): boolean {
  return s.rightColumn === 'board' && (s.floorView === 'office' || s.floorView === 'file');
}

/** The card is in the center right now. */
export function cardCentered(s: { wideCard: WideCard | null; rightColumn: string; floorView: string }): boolean {
  return !!s.wideCard && !s.wideCard.asideForFile && wideCardStays(s);
}

/** A file shown while a card is wide sends it to the side for now. */
export function cardFileShownPatch(c: WideCard | null): { wideCard: WideCard } | null {
  return c && !c.asideForFile ? { wideCard: { ...c, asideForFile: true } } : null;
}

/** The last file tab closed: a card a file moved comes back wide. */
export function cardFileClosedPatch(c: WideCard | null, viewAfter: string): { wideCard: WideCard } | null {
  return c?.asideForFile && viewAfter !== 'file' ? { wideCard: { ...c, asideForFile: false } } : null;
}

/** Which line a card that left the board while wide shows (2A), from its
 *  final state: answered somewhere else, or taken back (withdrawn, replaced,
 *  handed on, its member gone, or no state found). */
export function goneReason(state: string | null | undefined): 'answered' | 'took' {
  return state === 'approved' || state === 'sent' || state === 'sending' || state === 'declined' || state === 'changes' ? 'answered' : 'took';
}

/** The element id of the center host a wide card is drawn into (App.tsx). */
export const CARD_CENTER_ID = 'cth-card-center';

/** The long kinds that can open wide, and only they (needs-you-card-wide.md,
 *  1A): email and WhatsApp drafts (the mail: cards), Work style updates
 *  (offer:) and Report cards. Short kinds never carry the button. */
export function longCard(prefix: string, report = false): boolean {
  return report || prefix === 'mail:' || prefix === 'offer:';
}

/** Letters of question text from which one question is a long read (M6). */
export const LONG_QUESTION = 600;

/** Whether a question card opens wide (needs-you-question-wide.md, D2, M6): it
 *  asks two or more questions, or its text is long. Read from the content,
 *  never from its height, so the button does not come and go with the column's
 *  width; option text does not count. */
export function longQuestion({ q, parts }: { q: unknown; parts: number }): boolean {
  return parts >= 2 || (typeof q === 'string' && q.trim().length >= LONG_QUESTION);
}
