import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DictionaryView } from '../../src/renderer/src/components/DictionaryView';
import { WordPop } from '../../src/renderer/src/components/WordPop';
import { WordsHere } from '../../src/renderer/src/components/DictionaryLookup';
import { NeedsYouBoard } from '../../src/renderer/src/shell/NeedsYouBoard';
import { TopBar } from '../../src/renderer/src/shell/TopBar';
import { useStore } from '../../src/renderer/src/store/store';
import { setAppTheme } from '../../src/renderer/src/design/theme';
import { refreshNeedsYou } from '../../src/renderer/src/shell/useNeedsYou';
import type { ApprovedItem, DraftItem, OntologyKind, OntologyView } from '../../src/shared/ontology';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/tokens.css';
import '../../src/renderer/src/design/global.css';

// The dictionary's tab, the Needs you board and the tab bar as the app draws
// them, under StrictMode, with only the main process replaced by a small store
// in memory (dictionary-screen.md). Every name is made up.
const ago = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();
const item = (id: string, kind: OntologyKind, by: string, days: number, rest: Partial<ApprovedItem>): ApprovedItem => ({
  id, kind, name: rest.text ?? id, evidence: [{ by, source: by === 'owner' ? 'owner' : 'email', ref: 'card-1', quote: 'as we always say', at: ago(days) }],
  approvedAt: ago(days), version: 1, ...rest
} as ApprovedItem);
const view: OntologyView = {
  approved: [
    item('customer', 'term', 'owner', 60, { name: 'Customer', definition: 'A business that has paid us at least once.', aliases: ['client'] }),
    // Sent in without a capital: every screen still shows "Goodwill credit".
    item('credit', 'term', 'kelly', 3, { name: 'goodwill credit', definition: 'Money off the next invoice, given when we got something wrong.' }),
    item('rush', 'term', 'kelly', 45, { name: 'Rush job', definition: 'Work promised in under three working days, for an extra fee.' }),
    item('handover', 'term', 'ryan', 50, { name: 'Handover pack', definition: 'The files and notes a customer gets when a job ends.' }),
    item('launch', 'term', 'ryan', 2, { name: 'Launch week', definition: 'The seven days after a website goes live.' }),
    item('r-credit', 'rule', 'owner', 5, { text: 'A goodwill credit over $200 needs the owner.' }),
    item('r-rush', 'rule', 'owner', 40, { text: 'A rush job is paid before it starts.', appliesTo: ['rush'] }),
    item('r-late', 'rule', 'kelly', 40, { text: 'A customer hears from us the same day when a job runs late.' }),
    item('r-pack', 'rule', 'ryan', 41, { text: 'Every customer gets a handover pack within two days.' }),
    item('r-refund', 'rule', 'owner', 42, { text: 'Offer a client a goodwill credit before a refund.' }),
    item('rel', 'relation', 'kelly', 44, { name: 'Customer receives Handover pack', subject: 'customer', verb: 'receives', object: 'handover', many: false }),
    ...Array.from({ length: 60 }, (_, i) => item(`extra-${i}`, 'term', 'ryan', 70 + i, { name: `Service ${String(i + 1).padStart(2, '0')}`, definition: 'One of the services on our rate card, with its usual scope and price.' }))
  ],
  drafts: [], once: [], history: [], unmarked: []
};
const draft = (id: string, kind: OntologyKind, by: string, rest: Partial<DraftItem>): DraftItem => ({
  id, kind, op: 'add', name: rest.text ?? id, createdAt: ago(1), need: 'Quoting a new job',
  evidence: ['card-1', 'card-2'].map((ref) => ({ by, source: 'email', ref, quote: 'as the client put it', at: ago(1) })), ...rest
} as DraftItem);
const listeners = new Set<() => void>();
const calls: unknown[][] = [];
let fail: string | null = null;
let added = 0;
const change = (name: string, args: unknown[], apply: () => { id?: string } | void) => {
  calls.push([name, ...args]);
  if (fail) return Promise.resolve({ ok: false, error: fail });
  const r = apply() ?? {};
  setTimeout(() => listeners.forEach((l) => l()), 0);
  return Promise.resolve({ ok: true, ...r });
};
const drop = (id: string): void => { view.approved = view.approved.filter((i) => i.id !== id && i.subject !== id && i.object !== id); };
const card = {
  id: 't1', title: 'Juniper Bakery wants $260 back', status: 'waiting', assignee: 'kelly', createdAt: ago(0),
  humanQA: [{ q: 'Our customer paid extra for a rush job and the prices came out wrong. Another client asked too. Send the money back, or give a goodwill credit?', askedAt: ago(0), raisedBy: 'kelly', kind: 'choice', options: [{ label: 'Send the customer the money' }, { label: 'Give a goodwill credit' }] }]
};
const raised: Array<{ id: string; humanQA: Array<{ a?: string }> }> = [];
/** What each dictionary card was answered with. */
const answers: string[][] = [];
let held: unknown[] = [];
const quiet = (v: unknown = null) => { const r = Promise.resolve(v); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r) }); };
const base: Record<string, unknown> = {
  ontologyGet: () => Promise.resolve(JSON.parse(JSON.stringify(view))),
  onOntologyChanged: (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); },
  ontologyAdd: (kind: OntologyKind, f: Record<string, unknown>) => change('add', [kind, f], () => { const id = `new-${++added}`; view.approved.push(item(id, kind, 'owner', 0, f as Partial<ApprovedItem>)); return { id }; }),
  ontologyEdit: (id: string, f: Record<string, unknown>) => change('edit', [id, f], () => { view.approved = view.approved.map((i) => (i.id === id ? { ...i, ...f } as ApprovedItem : i)); }),
  ontologyPlain: (rows: Array<{ id: string; plain: ApprovedItem['plain'] }>) => change('plain', [rows], () => {
    view.approved = view.approved.map((i) => { const r = rows.find((x) => x.id === i.id); return r ? { ...i, plain: r.plain, plainDraft: undefined } : i; });
    return { count: rows.length } as never;
  }),
  ontologyHandbook: (doc: unknown) => { calls.push(['handbook', doc]); return Promise.resolve(saveAnswer); },
  ontologyRetire: (id: string) => (view.approved.some((i) => i.id === id) ? change('retire', [id], () => drop(id)) : Promise.resolve({ ok: false, error: 'gone' })),
  ontologyMerge: (from: string, into: string) => change('merge', [from, into], () => {
    const gone = view.approved.find((i) => i.id === from)!;
    drop(from);
    view.approved = view.approved.map((i) => (i.id === into ? { ...i, aliases: [...(i.aliases ?? []), gone.name] } : i));
  }),
  ontologyMark: (id: string, on: boolean) => change('mark', [id, on], () => { view.unmarked = [...(view.unmarked ?? []).filter((x) => x !== id), ...(on ? [] : [id])]; }),
  ontologyDecide: (id: string, action: string, f?: Record<string, unknown>, into?: string) => ([...view.drafts, ...view.once].some((d) => d.id === id)
    ? change('decide', [id, action, f ?? null, into ?? null], () => {
      const d = [...view.drafts, ...view.once].find((x) => x.id === id)!;
      view.drafts = view.drafts.filter((x) => x !== d);
      view.once = view.once.filter((x) => x !== d);
      if (action === 'approve') view.approved.push(item(`a-${id}`, d.kind, 'kelly', 0, { name: d.name, text: d.text, definition: d.definition, ...f } as Partial<ApprovedItem>));
    }) : Promise.resolve({ ok: false, error: 'gone' })),
  listCalendarHeld: () => Promise.resolve(held),
  hiveTasks: () => Promise.resolve({ tasks: JSON.parse(JSON.stringify([card, ...raised])) }),
  hivePatchTask: (id: string, p: { humanQA: Array<{ a?: string }> }) => {
    const task = raised.find((x) => x.id === id);
    if (!task || task.humanQA[0].a) return Promise.resolve({ ok: true, landed: false });
    task.humanQA = p.humanQA as never;
    answers.push([id, p.humanQA[0].a!]);
    return Promise.resolve({ ok: true, landed: true });
  },
  getConfig: () => quiet({ businessName: 'Harbor Studio' }),
  hiveRegistry: () => quiet({ agents: { god: { name: 'Morgan' } } })
};
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet()) });

function Screen() {
  const v = useStore((s) => s.floorView);
  const open = useStore((s) => s.dictionaryOpen);
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--cth-bg)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)' }}>
      <TopBar onOpenSettings={() => {}} />
      <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', justifyContent: 'flex-end' }}>
        {open && <div id="tab" style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'var(--cth-bg)', display: v === 'dictionary' ? 'flex' : 'none', flexDirection: 'column' }}><DictionaryView /></div>}
        <div id="email" style={{ flex: 1, padding: 24 }}><WordsHere text="Could we have the money for the rush job back? The handover pack never came." /></div>
        <div id="board" style={{ width: 400 }}><NeedsYouBoard /></div>
      </div>
      <WordPop />
    </div>
  );
}

const all = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] => [...root.querySelectorAll<T>(sel)];
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').trim();
const typeIn = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const pop = (): HTMLElement | null => document.querySelector('body > [role="dialog"]');
const look = (): HTMLElement | null => document.querySelector('.cth-titlebar-drag [role="dialog"]');
let saveAnswer: { ok: boolean; saved?: boolean } = { ok: true, saved: true };
const side = (): HTMLElement | null => document.querySelector('#tab aside, #tab [data-dict-solo]');
(window as unknown as { dict: unknown }).dict = {
  theme: (name: 'light' | 'dark') => setAppTheme(name),
  open: (id?: string) => useStore.getState().openDictionary(id),
  propose: () => {
    view.drafts = [
      draft('d-rule2', 'rule', 'ryan', { text: 'Travel costs are never part of a quote.' }),
      draft('d-visit', 'term', 'kelly', { name: 'Site survey', definition: 'A first look at the place before we quote.', plain: { short: 'A visit before we quote', topic: 'work', stance: 'always', when: 'A job needs a quote', then: 'Visit first' } }),
      draft('d-rule1', 'rule', 'ryan', { text: 'Travel costs are left out of a quote.' }),
      draft('d-lead', 'term', 'kelly', { name: 'Warm lead', definition: 'Someone who asked for a price.' })
    ];
    listeners.forEach((l) => l());
  },
  /** An office with nothing approved, whose team has seen three entries once. */
  young: () => {
    view.approved = [];
    const single = (id: string, kind: OntologyKind, by: string, rest: Partial<DraftItem>): DraftItem => { const d = draft(id, kind, by, { ...rest, quiet: true }); return { ...d, evidence: d.evidence.slice(0, 1).map((e) => ({ ...e, source: 'member' })) }; };
    view.once = [
      single('o-ready', 'term', 'kelly', { name: 'make ready', definition: 'The work on a unit between two tenants.' }),
      single('o-back', 'term', 'kelly', { name: 'Charge back', definition: 'A repair the tenant pays for.' }),
      single('o-rule', 'rule', 'ryan', { text: 'An account with no activity gets a note, not a statement.' })
    ];
    listeners.forEach((l) => l());
  },
  /** A second piece of work shows one of them, while it is being read. */
  second: (id: string) => {
    const d = view.once.find((x) => x.id === id)!;
    view.once = view.once.filter((x) => x !== d);
    view.drafts.push({ ...d, quiet: undefined });
    listeners.forEach((l) => l());
  },
  /** Michael's short lines came for the first entries. */
  lines: () => {
    const lines: Record<string, ApprovedItem['plain']> = {
      customer: { short: 'A business that has paid us at least once', topic: 'customers' },
      credit: { short: 'Money off the next invoice when we got something wrong', topic: 'money', stance: 'always', when: 'We got something wrong on a job', then: 'Money off the next invoice' },
      rush: { short: 'Work promised in under three working days, for an extra fee', topic: 'work', stance: 'always', when: 'A customer needs it in under three days', then: 'Extra fee' },
      handover: { short: 'The files and notes a customer gets when a job ends', topic: 'work' },
      'r-credit': { short: 'Give a credit over $200', topic: 'money', stance: 'ask', when: 'A credit would be over $200', then: 'Ask you first' },
      'r-rush': { short: 'Start a rush job before it is paid', topic: 'money', stance: 'never', when: 'A rush job is not paid yet', then: 'Work does not start' },
      'r-late': { short: 'Tell a customer the same day a job runs late', topic: 'customers', stance: 'always', when: 'A job is running late', then: 'Tell the customer today' }
    };
    view.approved = view.approved.map((i) => (lines[i.id] ? { ...i, plainDraft: lines[i.id] } : i));
    listeners.forEach((l) => l());
  },
  way: () => ({
    page: document.querySelector<HTMLElement>('#tab [data-dict-page]')?.dataset.dictPage ?? null,
    on: all('#tab [data-dict-way][aria-pressed="true"]').map((b) => text(b)),
    ways: all('#tab [data-dict-way]').map((b) => text(b)),
    title: text(document.querySelector('#tab h1')),
    ready: text(document.querySelector('#tab .cth-dict-ready')) || null,
    sits: all('#tab .cth-dict-sit').map((x) => x.innerText.replace(/\s*\n\s*/g, ' | ')),
    cols: Object.fromEntries(all('#tab [data-dict-col]').map((c) => [c.dataset.dictCol, all('button', c).map((b) => text(b))])),
    full: all('#tab .cth-dict-full').map((x) => text(x)),
    chips: all('#tab .cth-dict-chip').length,
    rest: text(document.querySelector('#tab .cth-dict-rest')) || null,
    chapters: all('#tab .cth-dict-left nav button').map((b) => all('span', b).map((x) => text(x)).join(' ')),
    entries: all('#tab .cth-dict-ent').map((x) => text(x)),
    checks: all('#tab .cth-dict-checkrow').length,
    wide: all('#tab *').filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX === 'auto').map((x) => x.className)
  }),
  /** One more is proposed, first by name, while the owner reads another. */
  arrive: () => { view.drafts.push(draft('d-early', 'term', 'kelly', { name: 'After hours', definition: 'Later than six.' })); listeners.forEach((l) => l()); },
  /** Michael raises a dictionary card for these drafts. */
  raise: (id: string, ...ids: string[]) => {
    raised.push({ id, title: 'Business dictionary candidates', status: 'waiting', assignee: 'god', createdAt: ago(0), humanQA: [{ q: 'New entries to look at.', askedAt: ago(0), raisedBy: 'god', kind: 'ontology', ontology: ids }] } as never);
    refreshNeedsYou();
  },
  waiting: () => useStore.getState().openDictionary(undefined, true),
  /** A calendar card from Ryan, a question from a member in no department and one from the manager. */
  people: () => {
    const now = Date.now();
    useStore.setState((s) => ({ agents: [...s.agents, { id: 'research', name: 'Pete', description: 'Research: looks things up' }, { id: 'god', name: 'Morgan', isGod: true }] }) as never);
    held = [{ id: 'h1', agentId: 'ryan', accountId: 'a', account: 'hello@example.com', calendarId: 'primary', eventId: 'e', title: 'Launch call', kind: 'invite', what: { invite: ['sam@example.com'] }, notify: true, state: 'waiting', created: Date.now() }];
    // Newest first on Needs you: each has its own moment, so their order never depends on the clock.
    for (const [who, ms] of [['research', 0], ['god', 20]] as const) raised.push({ id: `q-${who}`, title: 'A plain question', status: 'waiting', assignee: who, createdAt: new Date(now - ms).toISOString(), humanQA: [{ q: 'Is this right?', askedAt: new Date(now - ms).toISOString(), raisedBy: who, kind: 'text' }] } as never);
    refreshNeedsYou();
  },
  view: (v: string) => useStore.getState().setFloorView(v as never),
  files: (n: number) => { for (let i = 0; i < n; i++) useStore.getState().openFileTab({ id: `/notes/a long file name ${i}.md`, title: `a long file name ${i}.md`, kind: 'text', who: {} } as never); useStore.getState().setFloorView('dictionary'); },
  /** Click the first button with these words, in a part of the page. */
  click: (words: string, where = 'body') => {
    const root = where === 'pop' ? pop() : where === 'side' ? side() : document.querySelector(where);
    const b = all<HTMLButtonElement>('button', root ?? document.createElement('div')).find((x) => text(x) === words || text(x).startsWith(`${words}`) || x.getAttribute('aria-label') === words);
    if (!b) throw new Error(`no button "${words}" in ${where}`);
    b.focus();
    b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    b.click();
  },
  /** What the app answers the next Save as PDF. */
  saveAs: (r: typeof saveAnswer) => { saveAnswer = r; },
  /** A press on the empty page, outside anything open. */
  outside: () => { document.querySelector('#email')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); },
  tick: (name: string) => all<HTMLInputElement>('#tab input[type="checkbox"]').find((x) => x.getAttribute('aria-label') === `Pick ${name}`)!.click(),
  type: (label: string, value: string, where = 'body') => {
    const root = where === 'pop' ? pop()! : where === 'side' ? side()! : document.querySelector(where)!;
    const el = all<HTMLInputElement>('input, textarea', root).find((x) => x.getAttribute('aria-label') === label || text(document.querySelector(`label[for="${x.id}"]`)).startsWith(label));
    if (!el) throw new Error(`no field "${label}" in ${where}`);
    typeIn(el, value);
  },
  key: (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })),
  fail: (e: string | null) => { fail = e; },
  read: () => {
    const search = document.querySelector<HTMLInputElement>('#tab input[type="search"]');
    const tab = all<HTMLButtonElement>('button').find((b) => text(b) === 'Dictionary');
    const label = tab?.querySelector('span:last-child') as HTMLElement | null;
    const p = pop();
    const r = p?.getBoundingClientRect();
    return {
      view: useStore.getState().floorView,
      tab: tab ? { on: tab.getAttribute('aria-pressed'), whole: label!.scrollWidth <= label!.clientWidth + 1, inBar: tab.getBoundingClientRect().right <= tab.closest('[role="group"]')!.getBoundingClientRect().right } : null,
      rows: all('#tab .cth-dict-line').map((x) => text(x.querySelector('button span'))),
      filters: all('#tab nav button').map((b) => text(b)),
      searchWidth: Math.round(search?.getBoundingClientRect().width ?? 0),
      side: side() ? { title: text(side()!.querySelector('h2')), text: side()!.innerText } : null,
      pop: p ? { title: p.getAttribute('aria-label'), text: p.innerText, inWindow: r!.left >= 0 && r!.top >= 0 && r!.right <= innerWidth && r!.bottom <= innerHeight } : null,
      marks: all('#board .cth-word').map((m) => text(m)),
      markInChoice: all('#board [role="radio"] .cth-word, #board .cth-askme-opt .cth-word').length,
      emailMarks: all('#email .cth-word').map((m) => text(m)),
      look: look() ? { hits: all('li button > span:first-child', look()!).map((l) => text(l)), text: look()!.innerText, underBar: look()!.getBoundingClientRect().top >= document.querySelector('.cth-titlebar-drag')!.getBoundingClientRect().bottom, inWindow: look()!.getBoundingClientRect().left >= 0 && look()!.getBoundingClientRect().right <= innerWidth } : null,
      lookOnBoard: !!document.querySelector('#board input[type="search"]'),
      typed: all<HTMLInputElement>('input:not([type="search"]):not([type="checkbox"]), textarea', p ?? side() ?? document.createElement('div')).map((x) => x.value),
      status: all('[role="status"]').map((x) => text(x)).filter(Boolean),
      alert: text(document.querySelector('#tab [role="alert"]')) || null,
      focus: (document.activeElement?.getAttribute('aria-label') || text(document.activeElement)).slice(0, 40),
      scrolled: [document.scrollingElement?.scrollTop ?? 0, document.getElementById('root')!.scrollTop, document.body.scrollTop].reduce((a, b) => a + b, 0),
      pressed: all('#tab nav button[aria-pressed="true"]').map((b) => text(b)),
      cardTop: Math.round(document.querySelector('#tab [data-dict-solo] h2')?.getBoundingClientRect().top ?? 0),
      last: text(document.querySelector('#tab [data-dict-last]')) || null,
      nothing: text(document.querySelector('#tab [role="status"]')) || null,
      who: all('#board .cth-askme-card').map((c) => [c.dataset.askmeId ?? 'calendar', ...all('.cth-askme-head > div:first-child, [data-dept]', c).filter((x) => x.matches('[data-dept]')).map((x) => text(x.parentElement))]),
      saidBy: all('#tab .cth-dict-line button > span:nth-last-child(2)').map((x) => text(x)),
      cards: all('#board [data-askme-id]').map((c) => c.dataset.askmeId),
      answers: JSON.parse(JSON.stringify(answers)),
      calls: JSON.parse(JSON.stringify(calls))
    };
  }
};
useStore.setState({ rightColumn: 'board', floorView: 'office', launchLock: false, opening: { kind: 'open' }, agents: [{ id: 'kelly', name: 'Kelly' }, { id: 'ryan', name: 'Ryan' }] } as never);
createRoot(document.getElementById('root')!).render(<StrictMode><Screen /></StrictMode>);
