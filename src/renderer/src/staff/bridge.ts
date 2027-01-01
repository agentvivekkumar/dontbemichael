import type { CthApi } from '../../../preload';
import type { NeedKind, OfficeCard, OfficeMessage, StaffAnswer } from '@shared/officeDoor';
import type { PulseView } from '@shared/pulseView';
import type { KpiPage } from '@shared/kpiCount';
import { kindOf } from '@shared/askFiles';
import type { DockItem, OwnerDock } from '@shared/ownerRequests';
import type { PersonTurn } from '@shared/personAsk';
import { PASSED_ON, parseEmailHref, type OpenAttachmentResult, type OriginalResult } from '@shared/emailLink';
import { employeeOffice, holdFile, officeFile, officeFileId, onEmployeeOffice, refused } from '../shell/employee';

/**
 * What the office's own screens call, answered on an employee's computer from
 * what the office sent (docs/designs/office-for-several-people.md, step 12).
 * Loaded before any screen. Everything not listed here does nothing: this page
 * holds no office of its own, and whatever it asks for is checked on the
 * office computer.
 */
const view = () => employeeOffice().view;
const items = (kind: NeedKind | NeedKind[]): unknown[] => (view()?.needs ?? []).filter((n) => [kind].flat().includes(n.kind) && n.item).map((n) => n.item);

const config = () => ({ onboardingComplete: true, businessName: view()?.me.business ?? '' });
const configListeners = new Set<(c: unknown) => void>();
const ownerListeners = new Set<() => void>();
const jobListeners = new Set<() => void>();
const listen = <T>(set: Set<T>) => (cb: T): (() => void) => { set.add(cb); return () => { set.delete(cb); }; };
/** The office sent something new: the screens read again. */
export function officeChanged(): void { configListeners.forEach((l) => l(config())); ownerListeners.forEach((l) => l()); jobListeners.forEach((l) => l()); }

// — the board —

const asTask = (c: OfficeCard): Record<string, unknown> => ({
  id: c.id, title: c.title, description: c.about, assignee: c.agent, status: c.status, createdAt: c.createdAt, priority: c.priority, dependsOn: c.dependsOn,
  ...(c.waitingOn ? { waitingOn: c.waitingOn } : {}), ...(c.result ? { result: c.result } : {}), ...(c.nextAt ? { nextAt: c.nextAt } : {}),
  ...(c.closedBy ? { closedBy: c.closedBy } : {}), ...(c.closedReason ? { closedReason: c.closedReason } : {}),
  humanQA: c.asks.map(asQuestion)
});
const asQuestion = ({ at: _at, ...q }: OfficeCard['asks'][number]): Record<string, unknown> => q;

/** An answer from a card on Needs you. It goes only to the very question they
 *  read: with other words or options there by now, it isn't theirs any more. */
async function answer(taskId: string, patch: { humanQA?: unknown }, index?: number): Promise<{ ok: boolean; landed: boolean }> {
  const no = (why?: string, words?: string) => { refused(taskId, why, words); return { ok: false, landed: false }; };
  const ask = index === undefined ? undefined : view()?.cards.find((c) => c.id === taskId)?.asks[index];
  const said = (Array.isArray(patch.humanQA) ? patch.humanQA : [])[index ?? -1] as { q?: string; a?: string; picked?: number; options?: unknown; parts?: unknown } | undefined;
  const need = ask && view()?.needs.find((n) => n.id === `${taskId}#${ask.at}`);
  const same = (x: { q?: unknown; options?: unknown; parts?: unknown }) => JSON.stringify([x.q, x.options ?? null, x.parts ?? null]);
  if (!ask || !need?.question || !said || same(said) !== same(ask)) return no('gone');
  // The office writes the option down itself: only what was typed beside it goes along.
  const label = typeof said.picked === 'number' ? need.question.options[said.picked] : undefined;
  const text = label === undefined ? said.a ?? '' : (said.a ?? '').replace(`Picked: ${label}`, '').replace(/^\. Note: /, '');
  const r = await window.staff.ask('answer', { id: need.id, mark: need.question.mark, text, ...(label === undefined ? {} : { picked: said.picked }) });
  return r.ok ? { ok: true, landed: true } : no(r.why, r.words);
}

// — approvals —

const CHOICE: Record<string, string> = { approve: 'approve', send: 'approve', allow: 'approve', changes: 'changes', decline: 'decline', deny: 'decline' };
async function decide(kind: NeedKind, id: string, how: string, rest: Record<string, unknown> = {}): Promise<{ ok: boolean; error?: string; reason?: string }> {
  const r: StaffAnswer = CHOICE[how] ? await window.staff.ask('decide', { kind, id, choice: CHOICE[how], ...rest }) : { ok: false };
  if (!r.ok) refused(id, r.why, r.words);
  return { ok: r.ok };
}

/** An email their card passes on, by its place on that card: `<card.place@…>`. */
function passedOn(href: string): { id: string; index: number } | null {
  const ref = parseEmailHref(href);
  const at = ref?.mailbox === PASSED_ON ? /^<(.+)\.(\d+)@passed-on\.office>$/.exec(ref.messageId) : null;
  return at ? { id: at[1], index: Number(at[2]) } : null;
}
async function original(href: string): Promise<OriginalResult> {
  const at = passedOn(href);
  const r: StaffAnswer = at ? await window.staff.ask('passedOn', at) : { ok: false };
  return r.ok && r.email ? { ok: true, email: r.email, gmailUrl: null } : { ok: false, reason: r.why === 'away' ? 'network' : 'unknown', gmailUrl: null };
}
async function originalFile(href: string, file: number): Promise<OpenAttachmentResult> {
  const at = passedOn(href);
  const r: StaffAnswer = at ? await window.staff.get('passedOnFile', { ...at, file }) : { ok: false };
  return r.ok || r.why === 'cancelled' ? { ok: true } : { ok: false, reason: r.why === 'runs' ? 'kind' : 'failed', gmailUrl: null };
}
/** A yes or no on their department's own facts. */
async function decideFact(kind: 'areaHeld' | 'personAsk', id: string, yes: boolean): Promise<{ ok: true } | { ok: false; why: 'missing' | 'failed' }> {
  const r: StaffAnswer = await window.staff.ask('decide', { kind, id, choice: yes ? 'approve' : 'decline' });
  return r.ok ? { ok: true } : { ok: false, why: r.why === 'gone' ? 'missing' : 'failed' };
}

// — the conversation with Michael —

const SEEN = 'dbm.staff.seen';
const seen = new Set<string>((() => { try { const v: unknown = JSON.parse(window.localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } })());
const replyKey = (turn: PersonTurn): string => `${turn.id}:${turn.replies.length}`;
const iso = (at: number): string => new Date(at).toISOString();
function conversation(): OwnerDock {
  const turns = view()?.turns ?? [];
  const items: DockItem[] = turns.flatMap((turn): DockItem[] => [
    { kind: 'owner', id: turn.id, conversation: turn.id, text: turn.text, at: iso(turn.at), status: turn.state === 'answered' ? 'answered' : turn.state === 'withOwner' ? 'waiting' : 'has-it', unread: turn.replies.length > 0 && !seen.has(replyKey(turn)) },
    ...turn.replies.map((r, i): DockItem => ({ kind: 'michael', id: `${turn.id}:${i}`, replyTo: turn.id, act: 'done', text: r.text, at: iso(r.at), notes: false }))
  ]);
  return { items, open: turns.filter((x) => x.state !== 'answered').length, unread: items.filter((i) => i.kind === 'owner' && i.unread).length, waitingForYou: 0 };
}
async function read(ids: string[]): Promise<void> {
  const turns = view()?.turns ?? [];
  const now = turns.map(replyKey);
  for (const turn of turns) if (ids.includes(turn.id)) seen.add(replyKey(turn));
  for (const k of [...seen]) if (!now.includes(k)) seen.delete(k);
  try { window.localStorage.setItem(SEEN, JSON.stringify([...seen])); } catch { /* unread again next time */ }
}

// — an agent's panel, its files and Pulse —

/** What an agent's Messages tab holds; it asks every few seconds, and the
 *  office sends the list again only when something is new. */
const messages = new Map<string, { mark?: string; rows: OfficeMessage[] }>();
async function history(agentId: string): Promise<OfficeMessage[]> {
  const had = messages.get(agentId);
  const r = await window.staff.ask('messages', { agent: agentId, ...(had?.mark ? { mark: had.mark } : {}) });
  if (!r.ok) throw new Error(r.why ?? 'failed');
  if (r.messages) messages.set(agentId, { mark: r.mark, rows: r.messages });
  return messages.get(agentId)?.rows ?? [];
}

const pulses = new Map<string, PulseView>();
async function pulse(period: string, compare: boolean): Promise<PulseView> {
  const r = await window.staff.ask('pulse', { period, compare });
  const key = `${period} ${compare}`;
  if (r.ok && r.pulse) pulses.set(key, r.pulse);
  // While the office can't be reached, what was last there stays.
  const shown = pulses.get(key);
  if (!shown) throw new Error(r.why ?? 'failed');
  return shown;
}
const kpiPages = new Map<string, KpiPage>();
async function kpiPage(who: string[] | null, period: string, compare = false): Promise<KpiPage> {
  const key = `${who?.join() ?? ''} ${period} ${compare}`;
  const r = await window.staff.ask('kpis', { ...(who ? { who } : {}), period, ...(compare ? { compare } : {}) });
  if (r.ok && r.kpis) kpiPages.set(key, r.kpis);
  // Kept only for while the office can't be reached: a no means no.
  else if (employeeOffice().state?.status === 'in') kpiPages.delete(key);
  const shown = kpiPages.get(key);
  if (!shown) throw new Error(r.why ?? 'failed');
  return shown;
}
async function kpiAsk(act: 'kpiHide' | 'kpiUpdate', args: Record<string, unknown>): Promise<number> {
  const r = await window.staff.ask(act, args);
  if (!r.ok) throw new Error(r.why ?? 'failed');
  return r.asked ?? 0;
}
const everyMinute = (cb: () => void): (() => void) => { const timer = setInterval(() => { if (!document.hidden) cb(); }, PULSE_AGAIN_MS); return () => clearInterval(timer); };
/** Pulse and the KPIs are read again while open: nothing tells this computer that a figure moved. */
const PULSE_AGAIN_MS = 60_000;

const bytesOf = (base64: string): number[] => Array.from(atob(base64), (c) => c.charCodeAt(0));
/** A file as the office's own file tab takes it. */
async function readFile(id: string): Promise<Record<string, unknown>> {
  const at = officeFile(id);
  const no = (error: 'not found' | 'too large' | 'unreadable') => ({ ok: false, error });
  if (!at) return no('not found');
  const r = await window.staff.ask('file', at);
  if (!r.ok || !r.file) return no('unreadable');
  const f = r.file;
  if (!f.ok) return no(f.why === 'gone' ? 'not found' : f.why === 'tooBig' ? 'too large' : 'unreadable');
  const where = { ok: true, place: at.agent, folder: at.path.split('/').slice(0, -1) };
  if (f.kind === 'image') { const bytes = bytesOf(f.data); return { ...where, kind: 'image', bytes, mime: f.type, size: bytes.length }; }
  const kind = kindOf(at.path);
  return {
    ...where, text: f.text, size: f.text.length, cut: f.cut,
    kind: f.kind === 'markdown' ? 'markdown' : kind === 'json' || kind === 'csv' ? kind : kind === 'excel' ? 'sheet' : ['word', 'powerpoint', 'pdf'].includes(kind) ? 'document' : 'text'
  };
}
/** Open file tabs read again when the office is back, or the window comes to the front. */
const fileListeners = new Set<(id: string) => void>();
const watched = new Set<string>();
const readAgain = (): void => { if (employeeOffice().state?.status === 'in') for (const id of watched) fileListeners.forEach((l) => l(id)); };
window.addEventListener('focus', readAgain);
let wasIn = false;
onEmployeeOffice(() => { const now = employeeOffice().state?.status === 'in'; if (now && !wasIn) readAgain(); wasIn = now; });

/** The files a card or a message names: a tab for the ones they may read, a plain name for the rest. */
async function findFiles(paths: string[], who: { raisedBy?: string; assignee?: string }): Promise<unknown[]> {
  const r = await window.staff.ask('find', { paths, first: [who.raisedBy, who.assignee].filter(Boolean) });
  return paths.map((path, i) => { const at = r.found?.[i]; return at ? { verdict: 'open', tab: true, path: officeFileId(at) } : { verdict: 'missing', tab: false, path }; });
}

const copied = async (write: () => Promise<void>): Promise<{ ok: boolean; error?: string }> => { try { await write(); return { ok: true }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; } };
const clip = (parts: Record<string, Blob>) => copied(() => navigator.clipboard.write([new ClipboardItem(parts)]));

// — files they send —

function choose(): Promise<{ ok: boolean; files: Array<{ path: string; name: string }> }> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = () => done({ ok: true, files: Array.from(input.files ?? []).map(holdFile) });
    input.oncancel = () => done({ ok: false, files: [] });
    input.click();
  });
}
// A pasted picture is only on the event itself; the box asks for it a moment later.
let pasted: File | null = null;
document.addEventListener('paste', (e) => { pasted = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/')) ?? null; }, true);

const known = {
  platform: /Mac/.test(navigator.platform) ? 'darwin' : /Win/.test(navigator.platform) ? 'win32' : 'linux',
  // Read by whether it is there: no Today card without a calendar of one's own.
  todayGet: undefined,
  getConfig: async () => config(),
  onConfigChanged: (cb: (c: unknown) => void) => { configListeners.add(cb); return () => { configListeners.delete(cb); }; },
  hiveRegistry: async () => ({ agents: { god: { name: view()?.me.michael ?? '' } } }),
  hiveLog: async () => [],
  listMissions: async () => view()?.jobs ?? [],
  onMissionsUpdated: listen(jobListeners),
  runCompareLastRuns: async () => [],
  quickbooksRoleDefaults: async () => [],
  hiveHistory: history,
  pulseSnapshot: pulse,
  onPulseUpdated: everyMinute,
  kpiPage,
  kpiHide: async (id: string, hidden: boolean) => { await kpiAsk('kpiHide', { id, hidden }); },
  kpiUpdate: (who: string[] | null) => kpiAsk('kpiUpdate', who ? { who } : {}),
  onKpisUpdated: everyMinute,
  askFiles: findFiles,
  // A file named without its ending stays the words it is.
  askFileNames: async () => ({}),
  readAskFile: readFile,
  // A picture beside a document in a file tab.
  readBinary: async (root: string, rel: string) => { const r = await readFile(`${root}/${rel}`); return r.ok && r.kind === 'image' ? { ok: true, bytes: new Uint8Array(r.bytes as number[]), mime: r.mime, size: r.size } : { ok: false, error: 'not found' }; },
  watchAskFile: async (id: string) => { watched.add(id); },
  unwatchAskFile: async (id: string) => { watched.delete(id); },
  onAskFileChanged: listen(fileListeners),
  openExternal: async (url: string) => { if (/^https?:\/\//i.test(url)) window.open(url, '_blank'); },
  reportProblem: () => window.staff.report(),
  ...window.staff.updates,
  arch: 'x64', // only names a download, and every one is for both
  copyToClipboard: (text: string) => copied(() => navigator.clipboard.writeText(text)),
  copyRich: (d: { text: string; html?: string }) => clip({ 'text/plain': new Blob([d.text], { type: 'text/plain' }), ...(d.html ? { 'text/html': new Blob([d.html], { type: 'text/html' }) } : {}) }),
  copyImage: (png: Uint8Array<ArrayBuffer>) => clip({ 'image/png': new Blob([png], { type: 'image/png' }) }),
  listScheduleRequests: async () => [],
  packsList: async () => ({ packs: [] }),
  hiveTasks: async () => ({ tasks: (view()?.cards ?? []).map(asTask) }),
  hiveMoveTask: async () => ({ ok: false }),
  hiveCloseTask: async () => ({ ok: false }),
  hivePatchTask: answer,
  listMailProposals: async () => items(['email', 'whatsapp']),
  listGitHubHeld: async () => items('github'),
  listCalendarHeld: async () => items('calendar'),
  listMemberAsks: async () => items('command'),
  areaHeld: async () => items('areaHeld'),
  personAsksHeld: async () => items('personAsk'),
  areaHeldDecide: (id: string, send: boolean) => decideFact('areaHeld', id, send),
  personAskAnswer: (id: string, how: string) => decideFact('personAsk', id, how === 'approve'),
  mailOriginal: original,
  mailOpenAttachment: originalFile,
  decideMailProposal: (id: string, how: string, left: Record<string, unknown>, note?: string) => decide('email', id, how, { ...left, ...(note ? { note } : {}) }),
  decideWhatsApp: (id: string, how: string, body?: string, note?: string) => decide('whatsapp', id, how, { ...(body !== undefined ? { body } : {}), ...(note ? { note } : {}) }),
  decideGitHubHeld: (id: string, how: string, note?: string) => decide('github', id, how, note ? { note } : {}),
  decideCalendarHeld: (id: string, how: string, note?: string) => decide('calendar', id, how, note ? { note } : {}),
  decideMemberAsk: (id: string, how: string, note?: string) => decide('command', id, how, note ? { note } : {}),
  openMailProposalFile: async (id: string, index: number) => {
    const r = await window.staff.get('attachment', { id, index });
    if (r.ok || r.why === 'cancelled') return { ok: true };
    refused(`${id}/${index}`, r.why, r.words);
    return { ok: false, reason: 'failed' };
  },
  ownerConversation: async () => conversation(),
  onOwnerChanged: (cb: () => void) => { ownerListeners.add(cb); return () => { ownerListeners.delete(cb); }; },
  ownerRead: read,
  attachFiles: choose,
  pathForFile: (f: File) => holdFile(f).path,
  saveClipboardImage: async () => (pasted ? { ok: true, file: holdFile(pasted) } : { ok: false })
};

const nothing = new Proxy(known as Record<string, unknown>, {
  get: (t, key) => {
    if (typeof key !== 'string' || key in t) return t[key as string];
    if (/^on[A-Z]/.test(key)) return () => () => undefined;
    if (key.endsWith('Sync')) return () => null;
    return async () => null;
  }
});
(window as unknown as { cth: CthApi }).cth = nothing as unknown as CthApi;
