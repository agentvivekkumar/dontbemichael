import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { Icon } from '@/components/Icon';
import type { FoldWide } from '@/components/AskCardFold';
import { isComposingKey } from '@shared/imeGuard';
import { CARD_CENTER_ID } from './wideCenter';

/** The move to the center and back, as the wide panel's (DESIGN.md 7.6). */
const MOVE_MS = 320;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const still = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Send the wide card back to the side by the owner's hand (Back to the side,
 *  the indigo row, Esc, the strip): it opens in the column with focus (M7). */
export function wideCardBack(): void {
  useStore.getState().setWideCard(null, { back: true });
}

/**
 * Where a long Needs you card is drawn (docs/designs/needs-you-card-wide.md,
 * eng review E1). The card always renders into one DOM node of its own; the
 * node sits in the card's place in the column, and moves to the center host
 * while the card is wide. The card is never rebuilt, so what the owner typed
 * in it survives the move both ways. Where the card was, the column shows the
 * indigo row, one button that brings it back (D1, M7). Esc inside the wide
 * card leaves a field with text first, then sends the card back (E6): the
 * column's own Esc never sees it, as the node is outside the column.
 *
 * Without `wide` (a short kind, or no board) the card is drawn in place.
 */
export function WideSlot({ wide, title, pin, children }: { wide?: FoldWide; title: string; pin: () => void; children: ReactNode }) {
  if (!wide) return <>{children}</>;
  return <WideSlotOn wide={wide} title={title} pin={pin}>{children}</WideSlotOn>;
}

function WideSlotOn({ wide, title, pin, children }: { wide: FoldWide; title: string; pin: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const [node] = useState(() => {
    const d = document.createElement('div');
    d.style.display = 'contents';
    return d;
  });
  const holderRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const wasOn = useRef(false);
  const pinRef = useRef(pin);
  pinRef.current = pin;

  // Taken out in the same phase that puts it in: a cleanup run later (an
  // effect re-run by a hot reload, say) would leave the card nowhere.
  useLayoutEffect(() => () => node.remove(), [node]);
  useLayoutEffect(() => {
    const host = wide.on ? document.getElementById(CARD_CENTER_ID) : holderRef.current;
    if (!host || node.parentNode === host) return;
    const card = node.firstElementChild?.firstElementChild as HTMLElement | null;
    const first = node.isConnected ? card?.getBoundingClientRect() : undefined;
    const active = document.activeElement;
    const hadFocus = active instanceof HTMLElement && node.contains(active) ? active : null;
    Object.assign(node.style, wide.on
      ? { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0', pointerEvents: 'auto' }
      : { display: 'contents', flexDirection: '', flex: '', minHeight: '', pointerEvents: '' });
    if (wide.on) {
      node.setAttribute('role', 'region');
      node.setAttribute('aria-label', t('askMe.wideRegion', { title }));
    } else {
      node.removeAttribute('role');
      node.removeAttribute('aria-label');
    }
    host.appendChild(node);
    const goingBack = wasOn.current && !wide.on;
    wasOn.current = wide.on;
    // Moving a node drops its focus: the button the owner pressed keeps it,
    // or, when the header it sat in changed, Back to the side takes it.
    if (hadFocus) hadFocus.focus({ preventScroll: true });
    if (wide.on && hadFocus) {
      requestAnimationFrame(() => {
        if (!node.contains(document.activeElement)) node.querySelector<HTMLElement>('[data-wide-button]')?.focus({ preventScroll: true });
      });
    }
    const byHand = goingBack && useStore.getState().wideCardBack?.key === wide.key;
    // Back by the owner's hand: open in the column, focus on its header (M7).
    if (byHand) pinRef.current();
    // Only once the card has landed: scrolling it into view mid move, while
    // the moving card still reaches past the window, shifted the whole
    // window sideways for a moment (seen live, 2026-12-21).
    const settle = (): void => {
      if (!byHand) return;
      requestAnimationFrame(() => {
        const head = node.querySelector<HTMLElement>('.cth-askme-head');
        head?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        head?.focus({ preventScroll: true });
      });
    };
    const last = card?.getBoundingClientRect();
    if (still() || !card || !first?.width || !last?.width || !last.height) { settle(); return; }
    // From where it was to where it is, transform only (M8).
    const move = card.animate([
      { transformOrigin: '0 0', transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${first.width / last.width}, ${first.height / last.height})` },
      { transformOrigin: '0 0', transform: 'none' }
    ], { duration: MOVE_MS, easing: EASE });
    move.finished.then(settle, settle);
    // The row it leaves keeps the card's height, then eases to its own, so
    // the cards below do not jump.
    const row = rowRef.current;
    if (wide.on && row) row.animate([{ height: `${first.height}px` }, { height: `${row.offsetHeight}px` }], { duration: MOVE_MS, easing: EASE });
  }, [wide.on, wide.key, node, t, title]);


  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (!wide.on || e.key !== 'Escape' || e.defaultPrevented || isComposingKey(e)) return;
    const target = e.target as HTMLElement;
    const text = target instanceof HTMLTextAreaElement
      || (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio');
    e.preventDefault();
    e.stopPropagation();
    if (text && (target as HTMLInputElement | HTMLTextAreaElement).value.trim()) {
      (target as HTMLElement).blur();
      node.querySelector<HTMLElement>('[data-wide-button]')?.focus();
      return;
    }
    wideCardBack();
  };

  return (
    <>
      <div ref={holderRef} style={{ display: 'contents' }} />
      {wide.on && (
        <button ref={rowRef} type="button" data-wide-row onClick={wideCardBack} style={{
          flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, width: '100%', overflow: 'hidden', boxSizing: 'border-box',
          padding: '10px 12px', border: 'none', borderRadius: 'var(--cth-r-xl)', cursor: 'pointer', textAlign: 'start',
          background: 'var(--cth-indigo-soft)', boxShadow: 'inset 0 0 0 1.5px var(--cth-indigo)',
          fontFamily: 'var(--cth-font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--cth-indigo-text)'
        }}>
          <span aria-hidden style={{ display: 'grid', flexShrink: 0 }}><Icon name="expand" size={0.875} /></span>
          <span dir="auto" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('askMe.wideRow', { title })}</span>
          <span style={{ marginInlineStart: 'auto', flexShrink: 0, fontSize: 11.5, fontWeight: 500, color: 'var(--cth-ink-2)' }}>{t('panel.backToSide')}</span>
        </button>
      )}
      {createPortal(<div onKeyDown={onKey} style={{ display: 'contents' }}>{children}</div>, node)}
    </>
  );
}

/** A card that left the board with the owner's words still in it, while wide
 *  (2A) or open in the column (needs-you-card-stays-put.md, CP-2): a coral line
 *  saying why, then Copy text and Close. */
export function WideGone({ line, copy, notSent, onClose }: {
  line: string; copy: () => string;
  /** What was not sent; a wide card's edits unless given. */
  notSent?: string;
  /** Close; a wide card goes back to the side unless given. */
  onClose?: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div data-wide-gone style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      {/* The reason alone is what a card with nothing typed reads out (2A);
          here the owner's text is still on the card, so say it was not sent. */}
      <div role="alert" style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: '17px', color: 'var(--cth-coral-text)' }}>{line} {notSent ?? t('askMe.wideEditsNotSent')}</div>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(copy()).then(() => setCopied(true), () => setCopied(false)); }} style={goneBtn}>
        {copied ? t('askMe.wideCopied') : t('askMe.wideCopy')}
      </button>
      <button type="button" onClick={onClose ?? (() => useStore.getState().setWideCard(null))} style={goneBtn}>{t('askMe.wideClose')}</button>
    </div>
  );
}

const goneBtn = {
  height: 28, padding: '0 11px', border: 'none', borderRadius: 'var(--cth-r-md)', cursor: 'pointer',
  background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--cth-ink)'
} as const;

/**
 * The list a wide card's kind renders: the items as they are, plus the wide
 * one's last copy when it has left them, marked gone, under the same key, so
 * the same card stays mounted with its edits (2A, eng review E3).
 */
export function useKeepWide<T>(items: readonly T[], keyOf: (item: T) => string): { item: T; gone: boolean }[] {
  const wideKey = useStore((s) => s.wideCard?.key ?? null);
  const last = useRef(new Map<string, T>());
  const live = new Set<string>();
  for (const item of items) { const k = keyOf(item); live.add(k); last.current.set(k, item); }
  // Forget what is neither live nor wide, so the map stays small.
  for (const k of [...last.current.keys()]) if (!live.has(k) && k !== wideKey) last.current.delete(k);
  const out = items.map((item) => ({ item, gone: false }));
  const kept = wideKey && !live.has(wideKey) ? last.current.get(wideKey) : undefined;
  if (kept !== undefined) out.push({ item: kept, gone: true });
  return out;
}

/**
 * What a wide card that left the board shows (2A): nothing while it is live.
 * Gone with nothing typed, it closes and the live line says why; gone with
 * edits, it stays and returns the coral line. `why` asks where it went
 * ('answered' in the owner's chat, or the member 'took' it back).
 */
export function useGoneLine(gone: boolean, edited: boolean, why: () => Promise<'answered' | 'took'>, words: (r: 'answered' | 'took') => string): string | null {
  const [line, setLine] = useState<string | null>(null);
  const whyRef = useRef(why);
  whyRef.current = why;
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const editedRef = useRef(edited);
  editedRef.current = edited;
  useEffect(() => {
    if (!gone) { setLine(null); return; }
    let live = true;
    void whyRef.current().catch(() => 'took' as const).then((r) => {
      if (!live) return;
      const text = wordsRef.current(r);
      if (editedRef.current) { setLine(text); return; }
      const st = useStore.getState();
      st.setWideCard(null);
      st.setWideCardNote(text);
    });
    return () => { live = false; };
  }, [gone]);
  return gone ? line : null;
}
