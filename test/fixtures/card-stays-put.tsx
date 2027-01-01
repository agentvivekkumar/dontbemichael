import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NeedsYouBoard } from '../../src/renderer/src/shell/NeedsYouBoard';
import { refreshNeedsYou } from '../../src/renderer/src/shell/useNeedsYou';
import { useStore } from '../../src/renderer/src/store/store';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/tokens.css';
import '../../src/renderer/src/design/global.css';

// The Needs you board as the app draws it, with only the main process replaced:
// cards arrive and leave while the owner is in one. Every name is made up.
interface Card { id: string; title: string; status: string; assignee: string; humanQA: Record<string, unknown>[] }
let cards: Card[] = [];
const at = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();
const parts = [
  { q: 'What should we do about the late order?', options: [{ label: 'Hold the next delivery', recommended: true }, { label: 'Send it today' }] },
  { q: 'Who tells the customer?', options: [{ label: 'Kelly', recommended: true }, { label: 'I will' }] }
];
const card = (id: string, minutes: number, extra: Record<string, unknown> = {}, assignee = 'kelly'): Card => ({
  id, title: `Question ${id}`, status: 'waiting', assignee,
  humanQA: [{ q: `**Can you decide ${id}?** A line of background so the card has some height.`, askedAt: at(minutes), raisedBy: assignee, ...extra }]
});
const quiet = (v: unknown = null) => { const r = Promise.resolve(v); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r) }); };
const none = (): null => null;
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** Someone asking to join, and a stop only the owner can fix. */
let joining: Record<string, unknown>[] = [];
let stop: Record<string, unknown> | null = null;
const stopHears = new Set<(v: unknown) => void>();
const base: Record<string, unknown> = {
  doorState: () => Promise.resolve({ doors: [], joining: [...joining], others: [], elsewhere: [], late: {}, rule: [] }),
  officeBreakView: () => Promise.resolve(stop), onOfficeBreak: (hear: (v: unknown) => void) => { stopHears.add(hear); return () => { stopHears.delete(hear); }; },
  rosterReadSync: none, harnessHomeSync: none, askFileNames: () => Promise.resolve({}),
  hiveTasks: () => Promise.resolve({ tasks: JSON.parse(JSON.stringify(cards)) }),
  hivePatchTask: async (id: string, patch: { humanQA: Card['humanQA'] }) => { cards = cards.map((c) => (c.id === id ? { ...c, humanQA: patch.humanQA } : c)); await wait(60); return { ok: true, landed: true }; },
  // Slow on purpose: the card has left the board while the answer is still on its way.
  hiveRememberOwnerAnswer: () => wait(200), hiveSend: () => wait(60)
};
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet()) });
useStore.setState({
  rightColumn: 'board', floorView: 'office', launchLock: false, opening: { kind: 'open' }, godStatus: 'ready',
  agents: [{ id: 'kelly', name: 'Kelly', role: 'support' }, { id: 'ryan', name: 'Ryan', role: 'sales' }]
} as never);

const box = (): HTMLElement => document.querySelector<HTMLElement>('#board [role="region"]')!;
const el = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-askme-id="${id}"]`);
/** Wait for what a step is about, not a guessed time: GitHub's machines are slow. */
const until = async (ok: () => boolean, what: string): Promise<void> => {
  const end = Date.now() + 8000;
  while (!ok()) { if (Date.now() > end) throw new Error(`never happened: ${what}`); await wait(20); }
};
const frame = (): Promise<void> => new Promise((done, fail) => {
  const late = setTimeout(() => fail(new Error('the window draws no frames')), 8000);
  requestAnimationFrame(() => { clearTimeout(late); done(); });
});
/** At least `ms`, then until nothing has moved for ten frames: a smooth scroll is over. */
const still = async (ms: number): Promise<void> => {
  await wait(ms);
  const look = (): string => `${box().scrollTop} ${[...document.querySelectorAll('[data-askme-id]')].map((c) => c.getBoundingClientRect().top)}`;
  const end = Date.now() + 8000;
  for (let same = 0, last = look(); same < 10;) {
    if (Date.now() > end) throw new Error('the board never stopped moving');
    await frame();
    const now = look();
    same = now === last ? same + 1 : 0;
    last = now;
  }
};
const openCard = (): string | undefined => document.querySelector<HTMLElement>('.cth-askme-card.is-open')?.dataset.askmeId;
const set = (field: HTMLTextAreaElement, v: string): void => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, v);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
(window as unknown as { board: unknown }).board = {
  start: async (kind: 'plain' | 'parts' | 'choice', older: number) => {
    cards = [card('mine', 5, kind === 'parts' ? { parts } : kind === 'choice' ? { options: parts[0].options } : {}), ...Array.from({ length: older }, (_, i) => card(`old${i}`, 60 + i))];
    refreshNeedsYou();
    // The board settles on a card one second after it is drawn (SETTLE_MS).
    await until(() => openCard() === 'mine', 'the first card opens'); await still(1800);
  },
  /** At launch: a second, newer card lands just after the first. */
  launch: async () => { cards = [card('mine', 5)]; refreshNeedsYou(); await until(() => openCard() === 'mine', 'the first card opens'); cards = [card('newer', 1), ...cards]; refreshNeedsYou(); await until(() => !!el('newer'), 'the second card lands'); await still(1800); },
  type: async (id: string, field: number, words: string) => { const f = [...el(id)!.querySelectorAll('textarea')].at(field)!; f.focus(); set(f, words); await wait(80); },
  pick: async (id: string) => { const b = el(id)!.querySelector<HTMLElement>('.cth-askme-chip, [role="radio"]')!; b.focus(); b.click(); await wait(80); },
  fold: async (id: string) => { el(id)!.querySelector<HTMLElement>('.cth-askme-head')!.click(); await wait(80); },
  press: async (words: string) => { [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.includes(words))?.click(); await still(700); },
  scroll: async (top: number) => { box().scrollTop = top; await wait(80); },
  arrive: async (...ids: string[]) => { cards = [...ids.map((id, i) => card(id, i, {}, i ? 'ryan' : 'kelly')), ...cards]; refreshNeedsYou(); await until(() => ids.every((id) => !!el(id)), `${ids} arrive`); await still(350); },
  leave: async (...ids: string[]) => { cards = cards.filter((c) => !ids.includes(c.id)); refreshNeedsYou(); await until(() => ids.every((id) => !el(id) || !!el(id)!.querySelector('[data-wide-gone]') || !!el(id)!.closest('[data-wide-gone]')), `${ids} leave`); await still(350); },
  join: async () => { joining = [{ id: 'j1', personId: 'p1', person: 'Dana', computer: 'Danas-Laptop', check: '123 456', at: Date.now(), replaces: null }]; refreshNeedsYou(); await until(() => !!document.querySelector('[data-join-card]'), 'the join request shows'); await still(350); },
  stop: async () => { stop = { until: null, checking: false, reason: 'signin', again: false }; for (const hear of stopHears) hear(stop); await until(() => !el('mine'), 'the other cards fold behind the stop'); await still(350); },
  answeredInChat: async (id: string) => { cards = cards.map((c) => (c.id === id ? { ...c, humanQA: [{ ...c.humanQA[0], a: 'Yes', answeredAt: at(0) }] } : c)); refreshNeedsYou(); await still(350); },
  view: async (floorView: string) => { useStore.setState({ floorView } as never); await wait(120); },
  /** What each moment looked like while something slow ran. */
  watch: async (words: string) => { const seen: string[] = []; const t = setInterval(() => seen.push(document.querySelector('[data-wide-gone]') ? 'gone' : 'fine'), 10); await (window as unknown as { board: { press: (w: string) => Promise<void> } }).board.press(words); clearInterval(t); return seen.includes('gone'); },
  read: () => {
    const top = (id: string): number | null => { const r = el(id)?.getBoundingClientRect(); return r ? Math.round(r.top) : null; };
    const b = box().getBoundingClientRect();
    const open = document.querySelector<HTMLElement>('.cth-askme-card.is-open');
    const join = document.querySelector<HTMLElement>('[data-join-card]')?.getBoundingClientRect();
    return {
      joinInView: !!join && join.top >= b.top - 1 && join.bottom <= b.bottom, joinTop: join ? Math.round(join.top) : null, behind: /\d+ more cards? waits? until/.exec(box().innerText)?.[0] ?? null,
      open: open?.dataset.askmeId ?? null, openInView: !!open && open.getBoundingClientRect().top >= b.top - 1 && open.getBoundingClientRect().top < b.bottom,
      focus: document.activeElement?.tagName, typed: open ? [...open.querySelectorAll('textarea')].map((f) => f.value).filter(Boolean) : [],
      picked: open?.querySelectorAll('.is-on').length ?? 0, above: document.querySelector('.cth-new-above')?.textContent ?? null,
      gone: document.querySelector('[data-wide-gone] [role="alert"]')?.textContent ?? null, sendOff: !!open?.querySelector('fieldset:disabled'),
      tops: Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-askme-id]')].map((c) => [c.dataset.askmeId, top(c.dataset.askmeId!)])),
      view: [Math.round(b.top), Math.round(b.bottom)], departments: !!document.querySelector('[data-askme-department-row]'), clear: /All clear/.test(box().innerText)
    };
  }
};
createRoot(document.getElementById('root')!).render(<StrictMode><div id="board" style={{ width: 420, height: 700, background: 'var(--cth-bg)' }}><NeedsYouBoard /></div></StrictMode>);
