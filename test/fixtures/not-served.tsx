import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/renderer/src/App';
import { officeMayOpen } from '../../src/shared/companyProfile';
import '../../src/renderer/src/i18n';
import '../../src/renderer/src/design/global.css';

// The whole app with only the main process replaced, for
// not-served.electron.test.cjs (src/shared/servedPlaces.ts). Every name and
// address is made up. The case is in the page's address: what the office's
// country is, or "setup" for a new one.
const quiet = (v: unknown = null) => { const r = Promise.resolve(v); return Object.assign(() => {}, { then: r.then.bind(r), catch: r.catch.bind(r), finally: r.finally.bind(r) }); };
const start = new URLSearchParams(location.hash.slice(1));
const setup = start.has('setup');
const agent = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, character: 'michael', accent: 'blue', description: 'Deliveries', project: '', tmuxTarget: '', cwd: '/office', status: 'idle', action: '', progress: 0, provider: 'claude', command: 'claude', goal: 'Help', ...extra
});
let config: Record<string, unknown> = setup
  ? { onboardingComplete: false, theme: start.get('theme') ?? 'light', agents: [], projects: [] }
  : { onboardingComplete: true, harnessHome: '/office', businessName: 'Mill Street Goods', firstDay: null, businessTeam: ['nick'], agents: [], projects: [], mailboxes: [], theme: start.get('theme') ?? 'light', caseStudyOffered: true,
    companyProfile: { ceo: 'Dana', address: { street: '1 Main St', city: start.get('city') ?? undefined, region: start.get('region') ?? undefined, country: start.get('country') ?? undefined } } };
// As main does: decided at the start, and only a new start lifts it.
const held = !officeMayOpen(config);
const spawned: string[] = [];
const tell: ((c: unknown) => void)[] = [];
let quit: () => void = () => {};
let closing: (e: unknown) => void = () => {};
const save = (patch: Record<string, unknown>) => { config = { ...config, ...patch }; for (const cb of tell) cb(config); return quiet(config); };
const lists = new Set(['agentsStopped', 'areaHeld', 'areasFreshDue', 'askFiles', 'connectorsPendingRestarts', 'degradedNotices', 'doorConversation', 'drainPendingHires', 'hiveHistory', 'hiveInbox', 'hiveLog', 'hiveOwnerRequests', 'integrationsList', 'integrationsTemplates', 'kgList', 'listCalendarHeld', 'listGitHubHeld', 'listMailProposals', 'listMailStanding', 'listMemberAsks', 'listMissions', 'listPtys', 'listScheduleRequests', 'mailRecentSends', 'memoryResetFolders', 'personAllowed', 'personAsksHeld', 'personAsksPending', 'pulseHeld', 'pulseLearned', 'quickbooksRoleDefaults', 'recentDecisions', 'researchKept', 'runCompareLastRuns', 'runCompareSuggestions', 'silentList', 'toolsStatus']);
const base: Record<string, unknown> = {
  platform: 'darwin', harnessHomeSync: () => (setup ? null : '/office'), pathForFile: () => '',
  rosterReadSync: () => ({ agents: [], archived: [], restorable: setup ? [] : [agent('nick', 'Nick')], queues: {}, selectedId: null }),
  getConfig: () => quiet(config), updateConfig: save,
  onConfigChanged: (cb: (c: unknown) => void) => { tell.push(cb); return () => { tell.splice(tell.indexOf(cb), 1); }; },
  onCloseRequested: (cb: typeof quit) => { quit = cb; return () => {}; },
  onClosingTime: (cb: typeof closing) => { const before = closing; closing = (e) => { before(e); cb(e); }; return () => {}; },
  startClosingTime: () => quiet({ ok: true }),
  homeStatus: () => quiet({ path: '/office', exists: true, hasOffice: !setup, held }),
  hiveRegistry: () => quiet({ agents: {} }), hiveTasks: () => quiet({ tasks: [] }), hiveGodId: () => quiet('god'),
  doorState: () => quiet({ doors: [], joining: [], others: [], elsewhere: [], late: {}, rule: [] }),
  spawnPty: (o: { id: string }) => { spawned.push(o.id); return quiet({ ok: true, cwd: '/office' }); }
};
(window as unknown as { cth: unknown }).cth = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : () => quiet(lists.has(k) ? [] : null)) });

const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const seen = (el: Element): boolean => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const field = (name: string): HTMLInputElement => {
  const label = [...document.querySelectorAll('label')].find((l) => seen(l) && new RegExp(`^${name}`, 'i').test(l.textContent?.trim() ?? ''));
  const input = label?.querySelector('input');
  if (!input) throw new Error(`no field ${name}`);
  return input;
};
const put = (el: HTMLInputElement, words: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, words);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
(window as unknown as { place: unknown }).place = {
  wait: async (ms: number) => { await wait(ms); },
  // `leave: false`: still typing, the field keeps the focus.
  type: async (name: string, words: string, leave = true) => { const f = field(name); f.focus(); put(f, words); await wait(60); if (leave) { f.blur(); await wait(60); } },
  press: async (words: string) => { const b = [...document.querySelectorAll<HTMLElement>('button, label')].find((x) => seen(x) && x.textContent?.trim().startsWith(words)); if (!b) throw new Error(`no button ${words}`); b.scrollIntoView({ block: 'center' }); b.click(); await wait(400); },
  save: async (patch: Record<string, unknown>) => { save(patch); await wait(300); },
  quit: async () => { quit(); closing({ phase: 'started', acked: 0, total: 1 }); await wait(300); },
  show: async (words: string) => { [...document.querySelectorAll('b, legend, label')].find((x) => x.textContent?.includes(words))?.scrollIntoView({ block: 'center' }); await wait(200); },
  read: () => ({
    note: /The app isn't offered here/.test(document.body.innerText), office: !!document.querySelector('canvas, [id*="needs-you"]'),
    text: document.body.innerText, spawned: [...spawned], title: document.querySelector('h1')?.textContent ?? null,
    regionNeeded: [...document.querySelectorAll('input[aria-required="true"]')].some((i) => /^(State|Region|Province)/i.test(i.closest('label')?.textContent?.trim() ?? '')),
    saveOff: [...document.querySelectorAll('button')].find((b) => /Save the address/.test(b.textContent ?? ''))?.disabled ?? null
  })
};
createRoot(document.getElementById('root')!).render(<App />);
