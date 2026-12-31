import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MailProposalCards } from '../../src/renderer/src/components/MailProposalCards';
import type { FoldControl } from '../../src/renderer/src/components/AskCardFold';
import { useStore } from '../../src/renderer/src/store/store';
import { CARD_CENTER_ID, cardCentered } from '../../src/renderer/src/shell/wideCenter';
import { wideCardBack } from '../../src/renderer/src/shell/wideCard';
import type { MailProposal } from '../../src/shared/mailProposals';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/tokens.css';
import '../../src/renderer/src/design/global.css';

// The real email card under StrictMode, as the app renders it in development,
// with the board's fold and the center reduced to what the card reads, and
// only the main-process boundary replaced (needs-you-card-wide.md, eng review T6).
const card = (id: string): MailProposal => ({
  id, agentId: 'Kelly', mailbox: 'mb', to: 'brad@x.example', subject: `Subject ${id}`,
  body: `Hi Brad,\n\nThe long reply for ${id}.`, createdAt: Date.now(), state: 'waiting'
} as MailProposal);

const calls: string[] = [];
let state: string | null = null;
let decideOk = true;
// A callable promise: hooks await what a method returns, and listeners call it to stop.
const quiet = (v: unknown = null) => { const r = Promise.resolve(v); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r) }); };
const base: Record<string, unknown> = {
  getConfig: () => quiet({ mailboxes: [{ id: 'mb', address: 'hello@x.example' }] }),
  hiveRegistry: () => quiet({ agents: { god: { name: 'Morgan' } } }),
  mailProposalState: (id: string) => { calls.push(`state:${id}`); return Promise.resolve(state); },
  decideMailProposal: (id: string, decision: string) => { calls.push(`decide:${id}:${decision}`); return Promise.resolve(decideOk ? { ok: true } : { ok: false }); }
};
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet()) });

let setList: (l: MailProposal[]) => void = () => {};
function Board() {
  const [list, set] = useState<MailProposal[]>([card('p1')]);
  setList = set;
  const wideOnKey = useStore((s) => (cardCentered(s) ? s.wideCard?.key ?? null : null));
  const fold = (id: string): FoldControl => {
    const key = `mail:${id}`;
    const on = wideOnKey === key;
    return { open: true, toggle: () => {}, pin: () => {}, wide: { key, on, toggle: () => useStore.getState().setWideCard(on ? null : key) } };
  };
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex' }}>
      <div id={CARD_CENTER_ID} style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }} />
      <div data-column style={{ width: 420, flexShrink: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <MailProposalCards proposals={list} refresh={() => {}} fold={fold} />
      </div>
    </div>
  );
}

const center = (): HTMLElement => document.getElementById(CARD_CENTER_ID)!;
const body = (): HTMLTextAreaElement | null => document.querySelector('textarea[aria-label="Message"]') ?? [...document.querySelectorAll('textarea')].find((t) => t.value.startsWith('Hi Brad')) ?? null;
const button = (words: string): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === words);
const key = (el: Element | null, k: string, meta = false): void => { el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, metaKey: meta, bubbles: true, cancelable: true })); };
(window as unknown as { wideTest: unknown }).wideTest = {
  ready: () => !!body(),
  open: (id: string) => useStore.getState().setWideCard(`mail:${id}`),
  type: (extra: string) => {
    const t = body()!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(t, t.value + extra);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  },
  escInBody: () => { const t = body()!; t.focus(); key(t, 'Escape'); },
  escHere: () => key(document.activeElement, 'Escape'),
  cmdEnter: () => { const t = body()!; t.focus(); key(t, 'Enter', true); },
  approve: () => button('Approve')?.click(),
  close: () => button('Close')?.click(),
  setState: (s: string | null) => { state = s; },
  failSends: (fail: boolean) => { decideOk = !fail; },
  list: (ids: string[]) => setList(ids.map(card)),
  // The store's own actions, as the app calls them (coverage gaps 17 to 22).
  openFile: () => useStore.getState().openFileTab({ id: '/notes/plan.md', title: 'plan', kind: 'text', who: {} } as never),
  closeFile: () => useStore.getState().closeFileTab('/notes/plan.md'),
  column: (c: string) => useStore.getState().setRightColumn(c as never),
  wideDock: () => { useStore.setState({ openWide: true } as never); useStore.getState().setDock(true); },
  resetDock: () => useStore.setState({ openWide: false, dockOpen: false } as never),
  back: () => wideCardBack(),
  pill: () => useStore.getState().openNeedsYou(),
  read: () => {
    const t = body();
    const approve = button('Approve');
    return {
      wideKey: useStore.getState().wideCard?.key ?? null,
      inCenter: !!t && center().contains(t),
      inColumn: !!t && !!document.querySelector('[data-column]')?.contains(t),
      bodyValue: t?.value ?? null,
      focusOnWideButton: !!document.activeElement?.closest('[data-wide-button]') || document.activeElement?.hasAttribute('data-wide-button') === true,
      approveDisabled: approve ? approve.matches(':disabled') : null,
      gone: document.querySelector('[data-wide-gone] [role="alert"]')?.textContent ?? null,
      copy: !!button('Copy text'),
      note: useStore.getState().wideCardNote?.text ?? null,
      aside: useStore.getState().wideCard?.asideForFile ?? null,
      view: useStore.getState().floorView,
      focusOnHead: !!document.activeElement?.classList.contains('cth-askme-head') && !!document.querySelector('[data-column]')?.contains(document.activeElement),
      // The card header's Open wide, as drawn (card-wide-icon.md, W1).
      icon: (() => {
        const b = document.querySelector<HTMLButtonElement>('[data-column] .cth-askme-wideicon');
        const chev = document.querySelector<HTMLElement>('[data-column] .cth-askme-chevron');
        if (!b) return null;
        const cs = getComputedStyle(b);
        const svg = b.querySelector('svg')!;
        return {
          label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), wideAttr: b.hasAttribute('data-wide-button'),
          w: b.offsetWidth, h: b.offsetHeight, border: cs.borderStyle, shadow: cs.boxShadow, bg: cs.backgroundColor,
          color: cs.color, chevColor: chev ? getComputedStyle(chev).color : null,
          glyph: svg.getBoundingClientRect().width, stroke: getComputedStyle(svg).strokeWidth
        };
      })(),
      text: document.body.innerText,
      calls: [...calls]
    };
  }
};

useStore.setState({ rightColumn: 'board', floorView: 'office' } as never);
createRoot(document.getElementById('root')!).render(<StrictMode><Board /></StrictMode>);
