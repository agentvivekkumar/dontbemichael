import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Keeps the Needs you card the owner is in at the same spot on screen when
 * other cards arrive or leave (docs/designs/needs-you-card-stays-put.md, CP-1),
 * and counts the cards that arrived out of sight above it.
 *
 *   cards added or removed --> measure the held card again, before the screen
 *                              is drawn --> scroll by the difference
 *
 * The held card is the one with focus, else the open one, while part of it is
 * in view; with the owner scrolled past it, the first card in view. Its place is kept as an offset in the list, not on screen,
 * so the owner's own scrolling never counts as a move. The browser's own
 * scroll anchoring is off on this list, so the two never add up.
 *
 * One exception: someone waiting to be let in (JoinCards) is brought into view,
 * unless the owner is typing in a card (owner, 2026-12-29).
 */

/** Marks the element whose children are the cards. */
export const CARD_LIST_ATTR = 'data-askme-list';
/** Marks a card someone waits behind at their own screen. */
export const WAITING_PERSON_ATTR = 'data-join-card';
/** How much of a card must show before it counts as seen. */
const SEEN_PX = 24;

const isTextField = (el: Element | null): boolean =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== 'checkbox' && el.type !== 'radio');
const cardIn = (node: Node): HTMLElement | null =>
  node instanceof HTMLElement ? (node.matches('section') ? node : node.querySelector<HTMLElement>('section')) : null;

export function useHeldPlace({ root, end, keys, active, stickyTop, drawn }: {
  root: RefObject<HTMLElement>;
  /** An empty last child: it grows when the list is too short to scroll. */
  end: RefObject<HTMLElement>;
  /** The keys of the cards on the board now, hidden ones left out. */
  keys: RefObject<readonly string[]>;
  /** Off until the board has settled on a card: at launch they arrive one by one. */
  active: boolean;
  /** The height of the sticky row the cards slide under. */
  stickyTop: number;
  /** Whether the card list is drawn at all (a blocker can fold it away). */
  drawn: boolean;
}): { above: number; showAbove: () => void } {
  const [above, setAbove] = useState(0);
  const fresh = useRef(new Set<HTMLElement>());
  const activeRef = useRef(active);
  activeRef.current = active;
  const stickyRef = useRef(stickyTop);
  stickyRef.current = stickyTop;

  useEffect(() => {
    const box = root.current;
    const tail = end.current;
    if (!box || !tail) return;
    let held: { el: HTMLElement; top: number; mine: boolean } | null = null;
    let known: ReadonlySet<string> = new Set(keys.current ?? []);

    const offset = (el: HTMLElement): number => el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    /** The card the owner is in: the one with focus, else the open one. */
    const mine = (): HTMLElement | null => {
      const focused = box.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('section') : null;
      return (focused && box.contains(focused) ? focused : null) ?? box.querySelector<HTMLElement>('.cth-askme-card.is-open:not([data-askme-hidden])');
    };
    const inView = (el: HTMLElement): boolean => {
      const c = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      return c.height > 0 && c.top < b.bottom && c.bottom > b.top + stickyRef.current;
    };
    const remember = (): void => {
      held = null;
      if (!box.clientHeight) return;
      const own = mine();
      const el = own && inView(own) ? own : box.scrollTop > 0 ? [...box.querySelectorAll<HTMLElement>('section')].find(inView) : undefined;
      if (el) held = { el, top: offset(el), mine: el === own };
    };
    /** The empty room the list needs at its end to be scrolled to `top`. */
    const roomFor = (top: number): number => {
      const cardsEnd = offset(tail) + (parseFloat(getComputedStyle(box).paddingBottom) || 0);
      return Math.max(0, Math.ceil(top + box.clientHeight - cardsEnd));
    };
    const hold = (): void => {
      if (!activeRef.current || !held || !box.clientHeight || !box.contains(held.el) || (held.mine && mine() !== held.el)) return;
      const moved = offset(held.el) - held.top;
      if (Math.abs(moved) < 0.5) return;
      const to = Math.max(0, box.scrollTop + moved);
      tail.style.height = `${Math.max(tail.offsetHeight, roomFor(to))}px`;
      box.scrollTop = to;
    };
    const outOfSight = (el: HTMLElement): boolean =>
      el.offsetHeight > 0 && el.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + stickyRef.current + SEEN_PX;
    const recount = (): void => {
      if (!box.clientHeight) return;
      for (const el of fresh.current) if (!box.contains(el) || !outOfSight(el)) fresh.current.delete(el);
      setAbove(fresh.current.size);
      // The room is given back as the owner scrolls away from it.
      if (tail.offsetHeight) tail.style.height = `${Math.min(tail.offsetHeight, roomFor(box.scrollTop))}px`;
    };

    const sizes = new ResizeObserver(() => {
      // Something above grew while the owner types: that was not their doing.
      if (isTextField(document.activeElement)) hold();
      remember();
      recount();
    });
    const lists = new MutationObserver((changes) => {
      const now = keys.current ?? [];
      const arrived = now.some((k) => !known.has(k));
      known = new Set(now);
      const person = changes.some((c) => [...c.addedNodes].some((n) => n instanceof HTMLElement && n.hasAttribute(WAITING_PERSON_ATTR)));
      if (person && !(box.contains(document.activeElement) && isTextField(document.activeElement))) box.scrollTop = 0;
      else hold();
      // A card moved between the column and the center is not an arrival.
      if (arrived && activeRef.current) {
        for (const c of changes) for (const n of c.addedNodes) {
          const card = cardIn(n);
          if (card && box.contains(card) && outOfSight(card)) fresh.current.add(card);
        }
      }
      watch();
      remember();
      recount();
    });
    const watch = (): void => {
      lists.observe(box, { childList: true });
      const list = box.querySelector(`[${CARD_LIST_ATTR}]`);
      if (list) lists.observe(list, { childList: true });
      for (const child of box.children) if (child !== tail) sizes.observe(child);
    };
    watch();
    remember();
    const onScroll = (): void => { remember(); recount(); };
    box.addEventListener('scroll', onScroll, { passive: true });
    box.addEventListener('focusin', remember);
    box.addEventListener('focusout', remember);
    return () => {
      lists.disconnect();
      sizes.disconnect();
      box.removeEventListener('scroll', onScroll);
      box.removeEventListener('focusin', remember);
      box.removeEventListener('focusout', remember);
    };
  }, [root, end, keys, drawn]);

  const showAbove = useCallback(() => {
    const first = [...fresh.current].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    if (!first) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    first.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    (first.querySelector<HTMLElement>('.cth-askme-head') ?? root.current)?.focus({ preventScroll: true });
  }, [root]);

  return { above, showAbove };
}
