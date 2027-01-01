import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { WideButton, WideHeader } from '@/shell/PanelChrome';
import { Icon } from './Icon';

/**
 * Folding for the Ask me cards that are not questions: mail approvals,
 * schedule changes and Work style updates (owner, 2026-11-05). They join the
 * board's one open card rule (DESIGN.md 7.8): folded, a card shows its title
 * and a line or two; open, everything. The board owns which card is open; a
 * card only reports clicks, and focus inside its body pins it open, so a newer
 * card arriving never folds it mid edit.
 *
 * A folded card hides its body instead of dropping it, so typed edits and a
 * running review survive folding.
 */
export interface FoldControl {
  open: boolean;
  /** Open it, or fold it when it is open. */
  toggle: () => void;
  /** Keep it open: focus went into its body. */
  pin: () => void;
  /** Open wide (docs/designs/needs-you-card-wide.md, 1A): only the board sets
   *  it, and only for the long kinds; a card draws the button when given it. */
  wide?: FoldWide;
  /** The person this card also waits for: they have not answered in two days
   *  (main/doorDesk.ts), so the owner has it too. */
  late?: string;
}

/** A long card's Open wide state: its board key, whether it is in the center
 *  now, and the button's action (wide, or back to the side). */
export interface FoldWide { key: string; on: boolean; toggle: () => void }

/** The card frame: the plain card, `line-2` ring and `shadow-md` when open.
 *  Wide, the card fills the center (open-wide-everywhere.md): one thing to read
 *  scrolls as one page; `sides`, the header and the bottom row stay and each
 *  side scrolls by itself (global.css, .cth-sides). */
export function foldCardStyle(open: boolean, hide: boolean, wide = false, sides = false): CSSProperties {
  if (wide) {
    return {
      position: 'relative', flex: 1, minHeight: 0, overflowX: 'hidden', overflowY: sides ? 'hidden' : 'auto', padding: sides ? 0 : '0 24px', borderRadius: 'var(--cth-r-xl)',
      background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-lg)',
      display: 'flex', flexDirection: 'column', gap: sides ? 0 : 8, fontFamily: 'var(--cth-font-ui)'
    };
  }
  return {
    position: 'relative', flexShrink: 0, padding: '12px 14px', borderRadius: 'var(--cth-r-xl)',
    background: 'var(--cth-card)',
    boxShadow: open ? 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-md)' : 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)',
    display: hide ? 'none' : 'flex', flexDirection: 'column', gap: 8, fontFamily: 'var(--cth-font-ui)'
  };
}

/** The class the board's hover and focus rules read; wide adds the reading
 *  type (global.css, t-read 14 / 22). */
export function foldCardClass(open: boolean, wide = false): string {
  return `${open ? 'cth-askme-card is-open' : 'cth-askme-card'}${wide ? ' cth-askme-wide' : ''}`;
}

/** The button row: wide, pinned to the bottom of the scrolling card (M3). */
export function foldActionsStyle(wide: boolean): CSSProperties {
  return wide
    ? { position: 'sticky', bottom: 1, zIndex: 1, margin: 'auto 0 1px', padding: '10px 0 13px', background: 'var(--cth-card)', boxShadow: '0 -1px 0 var(--cth-line)' }
    : {};
}

/** Who a wide card is from, their department and when it was asked: the wide
 *  header's one quiet line. */
export function wideLine(who: string, dept?: string, at?: number | string): string {
  const d = at ? new Date(at) : null;
  const time = d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  return [who, dept, time].filter(Boolean).join(', ');
}

/** What a wide card's header shows. */
export interface WideHead { photo: ReactNode; title: string; line?: string; badge?: ReactNode }

/** The shared header on a wide card. A card that scrolls as one page pins it
 *  at the top; its ground covers the card's own side padding. */
export function CardWideHeader({ head, wide, pinned, late }: { head: WideHead; wide: FoldWide; pinned: boolean; late?: string }) {
  const { t } = useTranslation();
  return (
    <WideHeader photo={head.photo} title={head.title} badge={head.badge} line={[head.line, late && t('askMe.alsoWaiting', { person: late })].filter(Boolean).join(', ')} back={<WideButton on onToggle={wide.toggle} />}
      style={pinned ? { position: 'sticky', top: 0, zIndex: 1, margin: '1px -23px 0' } : undefined} />
  );
}

/** The header that folds and opens the card: the title row, the summary while
 *  folded, and the chevron. Enter and Space work like a click. */
/** "Also waiting for Dana": the first answer counts, theirs or the owner's. */
export function LateLine({ late }: { late?: string }) {
  const { t } = useTranslation();
  return late ? <div dir="auto" style={{ marginTop: 4, fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-3)', overflowWrap: 'anywhere' }}>{t('askMe.alsoWaiting', { person: late })}</div> : null;
}

export function FoldHeader({ open, toggle, title, summary, wide, head, sides = false, late }: {
  open: boolean; toggle: () => void; title: ReactNode; summary: ReactNode; wide?: FoldWide; head?: WideHead; sides?: boolean; late?: string;
}) {
  // Wide, everything's shared header; it does not fold the card (M1).
  if (wide?.on && head) return <CardWideHeader head={head} wide={wide} pinned={!sides} late={late} />;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
        className="cth-askme-head"
        style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
      >
        {title}
        <LateLine late={late} />
        {!open && (
          <div dir="auto" style={{
            marginTop: 7, fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'
          }}>{summary}</div>
        )}
      </div>
      <span
        aria-hidden="true"
        onClick={toggle}
        className="cth-askme-chevron"
        style={{ flexShrink: 0, marginTop: -3, marginInlineEnd: -5, width: 24, height: 24, display: 'grid', placeItems: 'center', borderRadius: 6, cursor: 'pointer', color: 'var(--cth-ink-3)' }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
          style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 160ms var(--cth-ease)' }}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </span>
      {wide && <CardWideButton onToggle={wide.toggle} style={{ marginTop: -3 }} />}
    </div>
  );
}

/**
 * Open wide on a card header, drawn as the chevron's twin (card-wide-icon.md,
 * W1): a borderless 24 px target, a 12 px glyph at the chevron's stroke
 * weight, ink-3 with the chevron's hover. The panel's boxed WideButton stays
 * for the wide view's Back to the side, like the panel headers.
 */
export function CardWideButton({ onToggle, style }: { onToggle: () => void; style?: CSSProperties }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-wide-button
      className="cth-askme-wideicon"
      onClick={onToggle}
      aria-label={t('panel.openWide')}
      aria-pressed={false}
      title={t('panel.openWide')}
      style={{
        flexShrink: 0, width: 24, height: 24, padding: 0, display: 'grid', placeItems: 'center',
        border: 'none', borderRadius: 6, background: 'transparent', cursor: 'pointer', color: 'var(--cth-ink-3)', ...style
      }}
    >
      {/* 12 px, not 14: the arrows fill the grid corner to corner. The
          stroke matches the chevron's 2.2 at 14 px, about 1.3 px. */}
      <Icon name="expand" size={0.75} style={{ strokeWidth: 2.55 }} />
    </button>
  );
}

/** The body: shown while open, hidden (still mounted) while folded. Focus in it
 *  pins the card open. */
export function FoldBody({ open, pin, children, wide = false, sides = false }: { open: boolean; pin: () => void; children: ReactNode; wide?: boolean; sides?: boolean }) {
  // Two sides (open-wide-everywhere.md, D3): in the column the same children
  // are one list in reading order, `CardSide` and `CardPart` drawing no box.
  if (sides) return <div onFocusCapture={pin} className={wide ? 'cth-sides' : 'cth-sides-list'} style={open ? undefined : { display: 'none' }}>{children}</div>;
  return (
    <div onFocusCapture={pin} style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 8,
      // Wide: one reading column, at most 720 px across (t-read, DESIGN.md 4.2).
      ...(wide ? { width: '100%', maxWidth: 720, alignSelf: 'center', flex: '1 0 auto', paddingTop: 6 } : {}) }}>
      {children}
    </div>
  );
}

/** One side of a wide card: what to read, what to write, or the bottom row with
 *  what the owner does. The three are always there, in the column too, so
 *  nothing is rebuilt as the card moves and typed words stay. */
export function CardSide({ side, wide, label, children }: { side: 'read' | 'write' | 'act'; wide: boolean; label?: string; children: ReactNode }) {
  const group = wide && side !== 'act';
  return (
    <div data-side={side} role={group ? 'group' : undefined} aria-label={group ? label : undefined} tabIndex={group ? -1 : undefined}>{children}</div>
  );
}

/** Children that keep place `n` in the column's one list, whichever side they
 *  are on when the card is wide. */
export function CardPart({ n, children }: { n: 0 | 1 | 2 | 3 | 4 | 6; children: ReactNode }) {
  return <div data-part={n}>{children}</div>;
}

/** Without a board to fold it (no `fold` given), a card stays open. */
export const ALWAYS_OPEN: FoldControl = { open: true, toggle: () => {}, pin: () => {} };
