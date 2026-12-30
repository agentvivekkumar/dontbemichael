import type { CthApi } from '../../../preload';
import type { NeedKind, OfficeCard, StaffAnswer } from '@shared/officeDoor';
import type { DockItem, OwnerDock } from '@shared/ownerRequests';
import type { PersonTurn } from '@shared/personAsk';
import { employeeOffice, holdFile, refused } from '../shell/employee';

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
/** The office sent something new: the screens read again. */
export function officeChanged(): void { configListeners.forEach((l) => l(config())); ownerListeners.forEach((l) => l()); }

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
  listMissions: async () => [],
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
