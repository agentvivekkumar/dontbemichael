import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/renderer/src/App';
import { refreshNeedsYou } from '../../src/renderer/src/shell/useNeedsYou';
import { useStore } from '../../src/renderer/src/store/store';
import type { MailProposal } from '../../src/shared/mailProposals';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/global.css';

// The whole app with only the main process replaced, for
// open-wide.electron.test.cjs (docs/designs/open-wide-everywhere.md). Every
// name, address and word is made up.
const at = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();
const opts = (...labels: string[]) => labels.map((label, i) => ({ label, ...(i === 0 ? { recommended: true } : {}) }));
interface Card { id: string; title: string; status: string; assignee: string; description?: string; humanQA: Record<string, unknown>[] }
const long = 'The bakery on Mill Street moves to weekly deliveries from January. Two of their three standing orders overlap, and the driver who knows the back entrance is away until the 12th.\n\n- The Tuesday order is paid until March\n- The Friday order is billed at the end of each month\n- The third one is a trial that ends on the 9th\n\nMoving all three to one day saves two trips a week, but the Friday order needs the cold van. I have not told them anything yet, and nothing changes until you decide. The new price list would start with the first weekly delivery, and the contract asks for two weeks of notice for either side.';
let cards: Card[] = [
  { id: 'many', title: 'Set up weekly deliveries for the bakery', status: 'waiting', assignee: 'nick', description: 'Background for the card.',
    humanQA: [{ q: `**Four things to settle before I write to them.**\n\n${long}`, askedAt: at(59), raisedBy: 'nick', parts: [
      { q: 'Which day should the weekly delivery be?', options: opts('Tuesday', 'Friday', 'Not yet') },
      { q: 'Should the Friday order keep the cold van?', options: opts('Yes, keep it', 'No') },
      { q: 'Who tells the bakery?', options: opts('Kelly', 'I will do it') },
      { q: 'What should the note about the new prices say?' }
    ] }] },
  { id: 'choice', title: 'Pick how the trial order ends', status: 'waiting', assignee: 'kelly', humanQA: [{ q: long, askedAt: at(80), raisedBy: 'kelly', options: opts('End it on the 9th', 'Turn it into a standing order', 'Ask them first') }] },
  { id: 'plain', title: 'What to tell the driver', status: 'waiting', assignee: 'kelly', humanQA: [{ q: long, askedAt: at(90), raisedBy: 'kelly' }] },
  { id: 'short', title: 'Order more boxes?', status: 'waiting', assignee: 'kelly', humanQA: [{ q: 'We are down to 40 boxes. Order 200 more?', askedAt: at(95), raisedBy: 'kelly', options: opts('Yes', 'No') }] }
];
let mail: MailProposal[] = [{
  id: 'm1', agentId: 'kelly', mailbox: 'mb', to: 'dana@bakery.example', cc: 'orders@bakery.example', subject: 'Your weekly delivery from January',
  body: 'Hi Dana,\n\nThanks for your note. We can bring all three orders on Tuesdays from the 13th of January, between 6 and 7 in the morning.\n\nThe Friday order would then come in the cold van together with the other two, so nothing changes for the cakes.\n\nI will send the new price list by Thursday. If Tuesday does not suit you, tell me which day does and I will check with the driver.\n\nBest,\nKelly',
  createdAt: Date.now() - 600_000, state: 'waiting', offersTimes: true, promises: ['Send the new price list by Thursday'],
  parts: [{ label: 'Can all three orders come on one day?', wants: true, state: 'answered' }, { label: 'Does the cold van still come?', wants: true, state: 'answered' }, { label: 'Send the new price list', wants: true, state: 'acknowledged' }]
} as unknown as MailProposal];
const agent = (id: string, name: string, description: string, extra: Record<string, unknown> = {}) => ({
  id, name, character: 'michael', accent: 'blue', description, project: '', tmuxTarget: '', cwd: '/office', status: 'idle', action: '', progress: 0, provider: 'claude', goal: `Look after ${description.toLowerCase()} for the shop.`, ...extra
});
const agents = [agent('god', 'Morgan', 'Office manager', { isGod: true, character: 'michael' }), agent('nick', 'Nick', 'Deliveries', { department: 'operations' }), agent('kelly', 'Kelly', 'Customer support')];
const quiet = (v: unknown = null) => { const r = Promise.resolve(v); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r), finally: r.finally.bind(r) }); };
const config = {
  onboardingComplete: true, harnessHome: '/office', businessName: 'Mill Street Goods', firstDay: null, businessTeam: ['nick', 'kelly'], agents: [], projects: [],
  mailboxes: [{ id: 'mb', address: 'hello@goods.example' }], theme: document.location.hash.includes('dark') ? 'dark' : 'light', caseStudyOffered: true
};
// What the preload answers with a list, so an empty office answers with none.
const lists = new Set(['agentsStopped', 'areaHeld', 'areasFreshDue', 'askFiles', 'connectorsPendingRestarts', 'degradedNotices', 'doorConversation', 'drainPendingHires', 'hiveHistory', 'hiveInbox', 'hiveLog', 'hiveOwnerRequests', 'integrationsList', 'integrationsTemplates', 'kgList', 'listCalendarHeld', 'listGitHubHeld', 'listMailProposals', 'listMailStanding', 'listMemberAsks', 'listMissions', 'listScheduleRequests', 'mailRecentSends', 'memoryResetFolders', 'personAllowed', 'personAsksHeld', 'personAsksPending', 'pulseHeld', 'pulseLearned', 'quickbooksRoleDefaults', 'recentDecisions', 'researchKept', 'runCompareLastRuns', 'runCompareSuggestions', 'silentList', 'toolsStatus']);
const closeAsks = new Set<() => void>(), closingEvents = new Set<(e: unknown) => void>(), mailEvents = new Set<() => void>();
let cancelled = 0;
// Emails with something to pick and nothing to type: a group with files, and an offer to send without asking.
const group = { ...mail[0], id: 'g1', to: '', cc: undefined, subject: 'New delivery days', body: 'We now deliver on Tuesdays.', offersTimes: undefined, parts: undefined, promises: undefined,
  people: [{ email: 'dana@bakery.example', name: 'Dana' }, { email: 'sam@cafe.example', name: 'Sam' }], files: { items: [{ from: '/office/prices.pdf', name: 'prices.pdf', size: 2000 }, { from: '/office/days.pdf', name: 'days.pdf', size: 2000 }] } } as unknown as MailProposal;
const offer = { ...mail[0], id: 'o1', offersTimes: undefined, offerStanding: 'Delivery day notes' } as unknown as MailProposal;
const whatsapp = { ...mail[0], id: 'w1', channel: 'whatsapp', mailbox: 'whatsapp', to: '15550100', cc: undefined, subject: '', offersTimes: undefined, parts: undefined, promises: undefined, contact: { key: '15550100', name: 'Dana' }, lastInboundAt: Date.now() - 60_000 } as unknown as MailProposal;
const decided: unknown[] = [];
const base: Record<string, unknown> = {
  decideMailProposal: (id: string, decision: string, _edits: unknown, note?: string) => { decided.push([id, decision, note]); return quiet({ ok: true }); },
  decideWhatsApp: (id: string, decision: string, _text: unknown, note?: string) => { decided.push([id, decision, note]); return quiet({ ok: true }); },
  platform: 'darwin', rosterReadSync: () => ({ agents, archived: [], restorable: [], queues: {}, selectedId: 'god' }), harnessHomeSync: () => '/office',
  getConfig: () => quiet(config), updateConfig: () => quiet(config), hiveRegistry: () => quiet({ agents: { god: { name: 'Morgan', isGod: true } } }),
  hiveTasks: () => quiet({ tasks: JSON.parse(JSON.stringify(cards)) }), mailProposals: () => quiet([...mail]), listMailProposals: () => quiet([...mail]),
  mailProposalState: () => quiet(null), askFileNames: () => quiet({}), doorState: () => quiet({ doors: [], joining: [], others: [], elsewhere: [], late: {}, rule: [] }),
  pathForFile: () => '',
  onCloseRequested: (cb: () => void) => { closeAsks.add(cb); return () => closeAsks.delete(cb); },
  onClosingTime: (cb: (e: unknown) => void) => { closingEvents.add(cb); return () => closingEvents.delete(cb); },
  onMailProposalsUpdated: (cb: () => void) => { mailEvents.add(cb); return () => mailEvents.delete(cb); },
  startClosingTime: () => quiet({ ok: true }), cancelClose: () => { cancelled += 1; return quiet(); }
};
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => { return k in t ? t[k] : () => quiet(lists.has(k) ? [] : null); } });

const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const until = async (ok: () => boolean, what: string): Promise<void> => { const end = Date.now() + 8000; while (!ok()) { if (Date.now() > end) throw new Error(`never happened: ${what}`); await wait(20); } };
const frame = (): Promise<void> => new Promise((done, fail) => { const late = setTimeout(() => fail(new Error('the window draws no frames')), 8000); requestAnimationFrame(() => { clearTimeout(late); done(); }); });
/** At least `ms`, then until the cards and panels have been in place for three frames: on GitHub's Linux machine a move outlasts any guessed time. The office picture never rests, so it is left out. */
const still = async (ms: number): Promise<void> => {
  await wait(ms);
  const look = (): string => (document.getAnimations().some((a) => a.constructor === Animation && a.playState === 'running') ? `moving ${Math.random()}`
    : [...document.querySelectorAll('[data-wide-header], [data-askme-id], [data-mail-card], [data-wide-button]')].map((c) => { const r = c.getBoundingClientRect(); return `${r.left} ${r.top} ${r.width}`; }).join());
  const end = Date.now() + 20_000;
  for (let calm = 0, was = ''; calm < 3;) { if (Date.now() > end) throw new Error('it never stopped moving'); await frame(); const now = look(); calm = now === was ? calm + 1 : 0; was = now; }
};
const st = () => useStore.getState();
const q = <T extends HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const seen = (el: Element | null): boolean => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]'); };
const wideButton = (): HTMLButtonElement | undefined => [...document.querySelectorAll<HTMLButtonElement>('button[data-wide-button]')].find((b) => seen(b) && b.getAttribute('aria-pressed') === 'true');
const card = (id: string): HTMLElement | null => q(`[data-askme-id="${id}"]`);
const box = (el: Element | null | undefined) => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
(window as unknown as { wide: unknown }).wide = {
  ready: async () => { useStore.setState({ launchLock: false, opening: { kind: 'open' }, godStatus: 'ready', agents, selectedId: 'god' } as never); st().openNeedsYou(); refreshNeedsYou(); await until(() => !!card('many'), 'the board'); await wait(1500); },
  openCard: async (id: string) => { const c = id === 'mail' ? q('[data-mail-card]')! : card(id)!; c.querySelector<HTMLElement>('.cth-askme-wideicon')!.click(); await until(() => !!wideButton(), `${id} wide`); await still(420); },
  back: async () => { wideButton()!.click(); await still(420); },
  pill: async () => { q('#cth-needs-you-pill, [id*="needs-you"]')!.click(); await still(700); },
  person: async (id: string) => { st().select(id); await still(500); },
  sideButton: async () => { const b = [...document.querySelectorAll<HTMLButtonElement>('button[data-wide-button]')].find((x) => seen(x) && x.getAttribute('aria-pressed') !== 'true' && !x.classList.contains('cth-askme-wideicon'))!; b.focus(); b.click(); await still(450); },
  edit: async () => { [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => seen(b) && b.textContent?.trim() === 'Edit')!.click(); await still(450); },
  dock: async (open: boolean) => { st().setDock(open); await still(450); },
  esc: async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await still(450); },
  type: async (sel: string, words: string) => { const f = q<HTMLTextAreaElement>(sel)!; f.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(f, words); f.dispatchEvent(new Event('input', { bubbles: true })); await still(80); },
  pick: async (sel: string) => { q(sel)!.click(); await still(80); },
  press: async (words: string) => { const b = [...document.querySelectorAll<HTMLButtonElement>('button')].find((x) => seen(x) && x.textContent?.trim() === words); if (!b) throw new Error(`no button ${words}`); b.click(); await still(700); },
  view: async (v: string) => { st().setFloorView(v as never); await still(300); },
  gone: async (id: string) => { cards = cards.filter((c) => c.id !== id); refreshNeedsYou(); await still(700); },
  arrive: async () => { cards = [{ id: 'new', title: 'A new question', status: 'waiting', assignee: 'kelly', humanQA: [{ q: 'Can I take Friday off?', askedAt: at(0), raisedBy: 'kelly' }] }, ...cards]; refreshNeedsYou(); await still(700); },
  close: async () => { [...document.querySelectorAll<HTMLButtonElement>('[data-wide-gone] button')].find((b) => b.textContent === 'Close')?.click(); await still(400); },
  closing: async () => { closeAsks.forEach((cb) => cb()); closingEvents.forEach((cb) => cb({ phase: 'started', acked: 0, total: 2, waiting: ['nick', 'kelly'], confirmed: [] })); await still(900); },
  // A real press: whatever is on top at the button's middle gets it, or nothing.
  tap: async (words: string) => { const b = [...document.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.trim() === words && x.getBoundingClientRect().width > 0); if (!b) throw new Error(`no button ${words}`); const r = b.getBoundingClientRect(); (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null)?.click(); await still(700); },
  addBusiness: async () => { window.dispatchEvent(new CustomEvent('cth:add-business', { detail: {} })); await still(900); },
  mailIs: async (which: 'group' | 'offer' | 'whatsapp') => { mail = [{ group, offer, whatsapp }[which]]; mailEvents.forEach((cb) => cb()); refreshNeedsYou(); await still(700); },
  mailGone: async () => { mail = []; mailEvents.forEach((cb) => cb()); refreshNeedsYou(); await still(700); },
  // The conversation, wide, waiting behind a wide card, as after a file over both closed.
  behind: async () => { useStore.setState({ openWide: true, dockOpen: true, centerClaim: 'dock', sideForNow: false, aside: null } as never); await still(400); },
  file: async (id: string) => { st().openFileTab({ id: `/office/${id}.md`, title: id, kind: 'text', who: {} } as never); await still(500); },
  focusIn: async (sel: string) => { q(sel)!.focus(); await still(60); },
  // The email or WhatsApp card, open in the column or wide.
  unfold: async () => { const h = q('[data-mail-card] .cth-askme-head, [data-whatsapp-card] .cth-askme-head')!; if (h.getAttribute('aria-expanded') !== 'true') h.click(); await still(300); },
  widen: async () => { q('[data-mail-card] .cth-askme-wideicon, [data-whatsapp-card] .cth-askme-wideicon')!.click(); await until(() => !!wideButton(), 'wide'); await still(420); },
  // The card goes back by itself: something else, not the owner's hand, moved it.
  backAlone: async () => { st().setWideCard(null); await still(600); },
  theme: async (t: string) => { document.documentElement.setAttribute('data-cth-theme', t); await still(300); },
  read: () => {
    const column = q('[data-needs-you-column]') ?? q('#cth-needs-you-column');
    const header = [...document.querySelectorAll('[data-wide-header]')].find((h) => seen(h));
    const btn = wideButton();
    const pill = q('#cth-needs-you-pill');
    const sides = [...document.querySelectorAll('.cth-sides > [data-side]')].map((s) => [s.getAttribute('data-side'), ...(box(s) ?? [])]);
    return {
      openWide: st().openWide, side: st().sideForNow, view: st().floorView,
      header: box(header), text: document.body.innerText, button: box(btn), focusOnButton: document.activeElement?.hasAttribute('data-wide-button') ?? false,
      column: box(column), sides, boardSeen: seen(card('short')), pill: pill ? { waiting: Number(/\d+/.exec(pill.textContent ?? '')?.[0] ?? 0), off: !!pill.closest('[inert]') } : null,
      typed: [...document.querySelectorAll('textarea')].map((x) => x.value).filter(Boolean), picked: document.querySelectorAll('.cth-askme-chip.is-on, .cth-askme-opt.is-on').length,
      questions: document.querySelectorAll('.cth-askme-card.is-open .cth-askme-chip').length, gone: q('[data-wide-gone] [role="alert"]')?.textContent ?? null, note: st().wideCardNote?.text ?? null,
      // The box that asks what should change, or why not.
      noteBox: (() => { const n = q<HTMLTextAreaElement>('[data-side=act] textarea'); return n && { asks: n.placeholder, seen: seen(n), focused: document.activeElement === n, value: n.value }; })(), decided: [...decided],
      saved: localStorage.getItem('cth.openWide'), asked: /Discard changes to/.test(document.body.innerText),
      bar: !!q('[data-closing-bar]'), barFocused: !!document.activeElement?.closest('[data-closing-bar]'), cancelled, setup: seen(q('.cth-onb-glow')?.parentElement ?? null) && !!document.elementFromPoint(640, 400)?.closest('.cth-onb-glow, .cth-onb-glow ~ *'),
      focus: { lost: !document.activeElement || document.activeElement === document.body, inCard: !!document.activeElement?.closest('[data-askme-id="many"]'), inDock: !!document.activeElement?.closest('#cth-dock-center') }
    };
  }
};
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
