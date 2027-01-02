/**
 * The one check on what passes between areas (shared/areaCheck.ts has the
 * rules; docs/designs/office-for-several-people.md, step 3; owner, 2026-12-27).
 *
 * The router asks `gate` about every message an agent sends, before anything of
 * it is delivered. What may not pass is kept in the app's private folder: a
 * teammate's words go straight to a Needs you card, Michael's wait for the
 * separate check, and so do both sides of a job one area gave another through
 * him (`onOneJob`). `tick` runs the checks, and `boards` keeps each person's copy
 * of the task board and roster. With nobody but the owner running an area it
 * does nothing and writes nothing.
 * A card over one department's facts is its own person's to decide (`facts`,
 * main/doorDesk.ts), once the check has said they may read its words.
 */
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { privateRoot } from '../shared/agentPrivatePaths';
import type { FoundationJob } from '../shared/foundations';
import { RESEARCH_ID } from '../shared/research';
import { areasRunBy, areasViewedBy, emptyPeople, type OfficePeople, type OfficePerson } from '../shared/officePeople';
import {
  AREA_RULES, agentsSeenBy, areaCheckPrompt, areaWords, cardWords, cardsFor, closestFolders, handOn, mayTell, ownMatters, parseAreaVerdict, personBehind, rosterFor, tooLongToCheck,
  type AreaHeld, type AreaHeldResult, type AreaVerdict, type HeldBecause, type OwnMatter
} from '../shared/areaCheck';
import { hiddenFailLog, hiddenFailReason } from '../shared/failureReport';
import { writeFileAtomic } from './atomicFile';
import { runHiddenModel } from './hiddenModel';
import { quickCheckOptions, type QuickCheckDeps } from './standingCheck';
import type { HiveMessage } from './hive';

export const AREAS_DIR = 'areas';
/** How the id of a person's own message to Michael starts. */
export const PERSON_ASK = 'pa-';
const HELD_FILE = 'area-held.json';
const WAITING_FILE = 'area-waiting.json';
const CARDS_FILE = 'area-cards.json';
const FRESH_FILE = 'area-fresh.json';
/** The agent, who it now works for, and since when. */
type Fresh = [string, string, number?];
const SINCE_FILE = 'area-since.json';
const THREADS_FILE = 'area-threads.jsonl';
const HELD_OPEN_MAX = 200;
const ANSWERED_KEPT = 200;
const CARDS_KEPT = 5000;
const THREADS_KEPT = 4000;
/** A check that can't run is tried again for this long, then the owner decides. */
const CHECK_WAIT_MS = 30 * 60_000;
const AT_ONCE = 2;
/** Michael is asked to reword once per conversation, and at most twice an hour
 *  for one agent, however he threads it. */
const REWORD_WINDOW_MS = 60 * 60_000;

/** `mark` is what it held when it was put before the owner. */
interface SentFile { path: string; mark: string | null }
interface HeldRow { key: string; at: number; msg: HiveMessage; to: string[]; personId: string; because: HeldBecause; hidden: string | null; note: string | null; file?: unknown; files: SentFile[]; closed?: boolean;
  /** The sender's area when it was held: a later move never hands it on. */
  fromArea?: string }
interface WaitingRow { key: string; msg: HiveMessage; to: string[]; personId: string; file?: unknown; firstAt: number; tries: number; nextAt: number }
/** `to` and `act` say which agents share a job; `files` are the marks of what an
 *  agent sent Michael with it. Rows from before jobs were tracked have none. */
interface ThreadRow { id: string; root: string; from: string; to?: string[]; act?: string; files?: string[]; said?: string }
/** How much of each message the check can read back as what was asked. */
const SAID_MAX = 1200;
const ASKED_KEPT = 3;
/** The sender of a person's own message in a thread. */
const PERSON = 'person:';
/** A bigger file is not marked: it waits for the owner like any other. */
const MARK_MAX = 100 * 1024 * 1024;

export interface DeskAgent { id: string; name: string; role?: string; cwd?: string; isGod?: boolean; isAssistant?: boolean; archived?: boolean }
export interface AreaDeskDeps {
  home: () => string | null;
  hiveRoot: () => string | null;
  /** The office's people; throws when the file can't be read just now. */
  org: () => OfficePeople;
  agents: () => DeskAgent[];
  /** Whether this person has the office on their own computer. */
  joined?: (personId: string) => boolean;
  godId: () => string;
  /** Deliver a message that has passed, with the file its sender named. */
  deliver: (msg: HiveMessage, file: unknown) => void;
  /** An app note; returns its id. */
  tell: (to: string, note: { subject: string; body: string }, about: HiveMessage | null) => string;
  /** A message in Michael's inbox, read or not: how a thread began before this. */
  mailOf: (id: string) => { from: string; conversation?: string; in_reply_to?: string | null } | null;
  check: (prompt: string) => Promise<AreaVerdict | null>;
  /** The kinds of work an agent handles (main/memberWork.ts). */
  work?: (agentId: string) => readonly FoundationJob[];
  /** Whether this person decides all of their departments' work (shared/officePeople.ts). */
  decidesAll?: (personId: string) => boolean;
  log: (e: Record<string, unknown>) => void;
  /** The cards on Needs you changed, or who one waits for. */
  changed?: () => void;
  now?: () => number;
}

/** Measured 2027-01-01 on 86 made up cards and messages, two to ten times each:
 *  the older small model held back a fifth of a person's own cards and now and
 *  then answered as a programmer; this one held back none. */
const CHECK_MODEL = 'claude-haiku-5-5';

/** The separate check, in the same small session as a standing approval's. A
 *  yes is asked twice and both must agree: one in fifty let another area's fact
 *  through, each time a different one. */
export function areaCheck(deps: QuickCheckDeps): AreaDeskDeps['check'] {
  const once = async (prompt: string): Promise<AreaVerdict | null> => {
    try {
      const r = await runHiddenModel(prompt, { ...quickCheckOptions(deps), model: CHECK_MODEL, answerReady: (text) => parseAreaVerdict(text) !== null });
      const v = r.ok && r.text ? parseAreaVerdict(r.text) : null;
      if (!v) deps.log?.({ kind: 'area-check-unread', reason: r.ok ? 'unreadable' : hiddenFailReason(r), ...hiddenFailLog(r) });
      return v;
    } catch (e) {
      deps.log?.({ kind: 'area-check-unread', reason: String(e).slice(0, 200) });
      return null;
    }
  };
  return async (prompt) => { const v = await once(prompt); return v?.ok ? once(prompt) : v; };
}

const sha = (...parts: string[]): string => createHash('sha256').update(parts.join('\u0000')).digest('hex').slice(0, 32);
const real = (p: string): string => { try { return realpathSync.native(p); } catch { return resolve(p); } };
const within = (dir: string, p: string): boolean => { const r = relative(dir, p); return r === '' || (!r.startsWith(`..${sep}`) && r !== '..' && !isAbsolute(r)); };
/** What a file holds, as a mark: Michael's copy of it has the same one. */
function fileMark(p: string): string | null {
  try {
    const s = lstatSync(p);
    return s.isFile() && s.size <= MARK_MAX ? createHash('sha256').update(readFileSync(p)).digest('hex') : null;
  } catch { return null; }
}
/** The same for a file the owner is asked about. One too big to read through
 *  goes by when it was last touched, which no program can set back. */
function heldMark(p: string): string | null {
  try { return fileMark(p) ?? `touched ${lstatSync(p).ctimeMs}`; } catch { return null; }
}
const pathsOf = (file: unknown): string[] => (Array.isArray(file) ? file : [file]).filter((p): p is string => typeof p === 'string' && !!p);

export class AreaDesk {
  private people: OfficePeople = emptyPeople();
  private running = new Set<string>();
  private threads: { home: string; byId: Map<string, ThreadRow>; rows: number } | null = null;
  private reworded: Array<{ root: string; to: string; at: number }> = [];
  private boardSig = new Map<string, string>();
  /** Card checks: one at a time beside Michael's messages, and not again for a
   *  while after one that could not run. */
  private judging = new Set<string>();
  private cardWait = new Map<string, { tries: number; at: number }>();
  /** Whether someone may read the words of a card about their department's
   *  facts: it can hold another one's too. Asked again after a restart. */
  private factsRead = new Map<string, { ok?: boolean; tries: number; at: number }>();
  /** Open cards kept off a board, told to Michael in one note per person. */
  private offBoard = new Map<string, Array<{ title: string; area: string; note: string }>>();
  constructor(private readonly deps: AreaDeskDeps) {}

  private now(): number { return (this.deps.now ?? Date.now)(); }
  private on(): boolean { return this.people.areas.some((a) => a.personId); }

  /** Before each round of the router. False when who may see what can't be read
   *  just now: nothing is routed on a guess, and the next round tries again. */
  ready(): boolean {
    try { this.people = this.deps.org(); return true; } catch (e) { console.error('[areas] people not readable', e); return false; }
  }

  /** The person this agent works for and where its copies are; null is the owner. */
  copyFor(agentId: string): { person: string; dir: string } | null {
    const root = this.deps.hiveRoot();
    const person = root ? personBehind(this.deps.org(), agentId) : null;
    return root && person ? { person: person.name, dir: join(root, AREAS_DIR, person.id) } : null;
  }

  /** The person whose yes is enough for this agent's work, money included; null
   *  while that is the owner's. */
  decidesFor(agentId: string): string | null {
    const person = personBehind(this.deps.org(), agentId);
    return person && this.deps.decidesAll?.(person.id) ? person.name : null;
  }

  // — small files in the app's private folder —

  private file(name: string): string | null { const h = this.deps.home(); return h ? join(privateRoot(h), name) : null; }
  private read<T>(name: string): T[] {
    const p = this.file(name);
    if (!p || !existsSync(p)) return [];
    const v = JSON.parse(readFileSync(p, 'utf8')) as unknown;
    return Array.isArray(v) ? v as T[] : [];
  }
  private write(name: string, rows: unknown[]): void {
    const p = this.file(name);
    if (!p) throw new Error('no office is open');
    mkdirSync(privateRoot(this.deps.home()!), { recursive: true });
    writeFileAtomic(p, JSON.stringify(rows, null, 1));
  }

  // — who has written in a conversation —

  private threadMap(): Map<string, ThreadRow> {
    const home = this.deps.home() ?? '';
    if (this.threads?.home === home) return this.threads.byId;
    const byId = new Map<string, ThreadRow>();
    const p = this.file(THREADS_FILE);
    let rows = 0;
    if (p && existsSync(p)) {
      const lines = readFileSync(p, 'utf8').split('\n').filter(Boolean);
      for (const l of lines.slice(-THREADS_KEPT)) { try { const r = JSON.parse(l) as ThreadRow; byId.set(r.id, r); } catch { /* a line cut short */ } }
      rows = lines.length;
      if (rows > THREADS_KEPT * 2) { writeFileAtomic(p, [...byId.values()].map((r) => JSON.stringify(r)).join('\n') + '\n'); rows = byId.size; }
    }
    this.threads = { home, byId, rows };
    return byId;
  }
  /** What this person's side last wrote in a conversation: a bare "yes" means
   *  nothing to the check without it. */
  private askedIn(root: string, person: OfficePerson, notId: string): string | undefined {
    const theirs = [...this.threadMap().values()].filter((r) => r.root === root && r.id !== notId && r.said && (r.from === PERSON + person.id || personBehind(this.people, r.from)?.id === person.id));
    return theirs.slice(-ASKED_KEPT).map((r) => r.said).join('\n\n') || undefined;
  }
  private rootOf(msg: Pick<HiveMessage, 'conversation' | 'in_reply_to'>): string {
    return (msg.in_reply_to && this.threadMap().get(msg.in_reply_to)?.root) || msg.conversation;
  }
  private note(id: string, root: string, from: string, more: Omit<ThreadRow, 'id' | 'root' | 'from'> = {}): void {
    const row: ThreadRow = { id, root, from, ...more };
    this.threadMap().set(id, row);
    const p = this.file(THREADS_FILE);
    if (!p) return;
    mkdirSync(privateRoot(this.deps.home()!), { recursive: true });
    appendFileSync(p, `${JSON.stringify(row)}\n`);
  }
  /** Everyone who wrote in this message's conversation, as far as is known. */
  private writersBefore(msg: HiveMessage): string[] {
    const map = this.threadMap();
    const root = this.rootOf(msg);
    const out = new Set([...map.values()].filter((r) => r.root === root || r.root === msg.conversation).map((r) => r.from));
    // From before areas were in use: what it answers is still in his mail.
    let at = msg.in_reply_to;
    for (let i = 0; at && i < 20; i++) {
      const m = this.deps.mailOf(at);
      if (!m) break;
      out.add(m.from);
      at = m.in_reply_to ?? null;
    }
    return [...out];
  }

  // — a job one area gave another —

  /** A person asked Michael something: what follows from it is their job. */
  personAsked(id: string, personId: string, text: string): void {
    if (!this.threadMap().has(id)) this.note(id, id, PERSON + personId, { to: [this.deps.godId()], act: 'request', said: text.slice(0, SAID_MAX) });
  }
  /** Work a person asked for, handed over as Michael. Their own agent and the
   *  owner's get it at once; another person's gets it after the check. */
  giveJob(personId: string, msg: HiveMessage): void {
    this.people = this.deps.org();
    const behind = personBehind(this.people, msg.to);
    if (behind && behind.id !== personId) { if (!this.gate(msg, [msg.to], undefined).size) this.deps.deliver(msg, undefined); return; }
    this.note(msg.id, this.rootOf(msg), msg.from, { to: [msg.to], act: msg.act });
    this.deps.deliver(msg, undefined);
  }
  /** Whether this person may read these words of Michael's about their job. */
  async fits(personId: string, text: string, asked: string): Promise<AreaVerdict | null> {
    this.people = this.deps.org();
    const person = this.people.people.find((p) => p.id === personId);
    if (!person) return null;
    if (tooLongToCheck(text)) return { ok: false, area: '', note: '' };
    return this.deps.check(this.prompt(person, 'message', areasRunBy(this.people, personId).flatMap((a) => a.members), text, { from: null }, asked.slice(0, SAID_MAX * 2)));
  }
  /** The cards on a person's copy of the board. */
  boardOf(personId: string): unknown[] {
    const root = this.deps.hiveRoot();
    try { return root ? (JSON.parse(readFileSync(join(root, AREAS_DIR, personId, 'tasks.json'), 'utf8')) as { tasks: unknown[] }).tasks : []; } catch { return []; }
  }
  /** Whether Michael gave one of these two a job the other asked him for, in
   *  this conversation. An owner's agent counts as asking only when it sent him
   *  a request: a plain note of its own is not a job for someone else. */
  private onOneJob(root: string, a: string, b: string): boolean {
    const god = this.deps.godId();
    const rows = [...this.threadMap().values()].filter((r) => r.root === root);
    const asked = (r: ThreadRow, who: string): boolean => {
      if (!r.to?.includes(god)) return false;
      const person = personBehind(this.people, who);
      return r.from === who ? r.act === 'request' || !!person : !!person && r.from === PERSON + person.id;
    };
    const gave = (asker: string, worker: string): boolean => {
      const at = rows.findIndex((r) => asked(r, asker));
      return at >= 0 && rows.slice(at + 1).some((r) => r.from === god && r.act === 'request' && !!r.to?.includes(worker));
    };
    return gave(a, b) || gave(b, a);
  }
  /** What Michael reads under a message that may be a job for another area. */
  linkFor(msg: HiveMessage): string | null {
    if (!this.on() || msg.from === RESEARCH_ID || msg.from === this.deps.godId() || (msg.act !== 'request' && !personBehind(this.people, msg.from))) return null;
    // An answer to his own request is the end of a job, not a new one.
    const before = msg.in_reply_to ? this.threadMap().get(msg.in_reply_to) : undefined;
    return before?.from === this.deps.godId() ? null : handOn(msg.id, this.nameOf(msg.from));
  }
  /** The marks of the files an agent sends Michael, read from its own folder. */
  private marks(from: string, file: unknown): string[] {
    const cwd = this.deps.agents().find((a) => a.id === from)?.cwd;
    return cwd ? pathsOf(file).filter((p) => within(real(cwd), real(p))).flatMap((p) => { const m = fileMark(p); return m ? [m] : []; }) : [];
  }

  // — the gate —

  /**
   * Which of `targets` this message must not be delivered to now. What is kept
   * back is saved before this returns, so a stop right after loses nothing.
   */
  gate(msg: HiveMessage, targets: string[], file: unknown): Set<string> {
    const kept = new Set<string>();
    if (!this.on()) return kept;
    const god = msg.from === this.deps.godId();
    const root = this.rootOf(msg);
    const files = !god && file !== undefined && targets.includes(this.deps.godId()) ? this.marks(msg.from, file) : [];
    this.note(msg.id, root, msg.from, { to: targets, act: msg.act, ...(files.length ? { files } : {}), ...(personBehind(this.people, msg.from) ? { said: `${msg.subject}\n${msg.body}`.slice(0, SAID_MAX) } : {}) });
    if (msg.from === RESEARCH_ID) return kept;
    // One card or one check per person, however many of their agents it is for.
    const byPerson = new Map<string, string[]>();
    for (const t of targets) {
      const person = t === RESEARCH_ID || t === this.deps.godId() ? null : personBehind(this.people, t);
      if (!person || personBehind(this.people, msg.from)?.id === person.id) continue;
      byPerson.set(person.id, [...(byPerson.get(person.id) ?? []), t]);
    }
    for (const [personId, to] of byPerson) {
      const key = sha(msg.id, personId);
      // An area they can only view works for someone who sees more, so what
      // its agents were told elsewhere could come along: checked like his.
      if (god || to.every((t) => mayTell(this.people, msg.from, t) || this.onOneJob(root, msg.from, t))) {
        const rows = this.read<WaitingRow>(WAITING_FILE);
        if (!rows.some((r) => r.key === key)) this.write(WAITING_FILE, [...rows, { key, msg, to, personId, ...(file === undefined ? {} : { file }), firstAt: this.now(), tries: 0, nextAt: 0 }]);
      } else this.hold(msg, to, personId, 'area', this.areaName(msg.from), null, file);
      to.forEach((t) => kept.add(t));
    }
    return kept;
  }

  private areaName(agentId: string): string {
    return this.people.areas.find((a) => a.members.includes(agentId))?.name ?? this.nameOf(agentId);
  }
  private nameOf(id: string): string { return this.deps.agents().find((a) => a.id === id)?.name?.trim() || id; }
  private names(ids: string[]): string { return ids.map((i) => this.nameOf(i)).join(' and '); }

  /** Put it on Needs you. The same words the owner already refused are not
   *  asked about twice. */
  private hold(msg: HiveMessage, to: string[], personId: string, because: HeldBecause, hidden: string | null, note: string | null, file: unknown): void {
    const person = this.people.people.find((p) => p.id === personId)?.name ?? '';
    const rows = this.read<HeldRow>(HELD_FILE);
    const same = rows.find((r) => r.personId === personId && r.msg.from === msg.from && r.msg.subject === msg.subject && r.msg.body === msg.body && JSON.stringify(r.file) === JSON.stringify(file));
    this.deps.log({ kind: 'area-held', from: msg.from, to: to.join(','), id: msg.id, because });
    if (same?.closed) { this.deps.tell(msg.from, areaWords.refusedFrom(this.names(to)), msg); return; }
    if (same) return;
    const files = pathsOf(file).map((path): SentFile => ({ path, mark: heldMark(path) }));
    const next = [...rows, { key: sha(msg.id, personId), at: this.now(), msg, to, personId, because, hidden, note, ...(file === undefined ? {} : { file }), files, ...(this.areaIdOf(msg.from) ? { fromArea: this.areaIdOf(msg.from)! } : {}) }];
    const open = next.filter((r) => !r.closed);
    const dropped = open.slice(0, Math.max(0, open.length - HELD_OPEN_MAX));
    this.write(HELD_FILE, [...next.filter((r) => r.closed).slice(-ANSWERED_KEPT), ...open.slice(dropped.length)]);
    for (const r of dropped) this.deps.tell(r.msg.from, { subject: `Not sent to ${this.names(r.to)}`, body: 'Too many messages were waiting for the owner, so this one was taken off the list. Send it again if it still matters.' }, r.msg);
    this.deps.tell(msg.from, areaWords.waitingFrom(this.names(to), person), msg);
    for (const t of to) this.deps.tell(t, areaWords.waitingTo(this.nameOf(msg.from)), msg.in_reply_to ? msg : null);
    this.deps.changed?.();
  }

  // — Needs you —

  held(): AreaHeld[] {
    const here = new Set(this.deps.agents().map((a) => a.id));
    return this.read<HeldRow>(HELD_FILE).filter((r) => !r.closed).map((r) => ({
      id: r.key, at: r.at, from: r.msg.from, fromName: this.nameOf(r.msg.from), toNames: r.to.map((t) => this.nameOf(t)),
      person: this.people.people.find((p) => p.id === r.personId)?.name ?? '', because: r.because, hidden: r.hidden,
      subject: r.msg.subject, body: r.msg.body, files: r.files.map((f) => basename(f.path)), note: r.note,
      ...(r.to.some((t) => here.has(t)) ? {} : { gone: true })
    })).sort((a, b) => b.at - a.at);
  }

  /** What waits because of one department's facts, with that area: its own
   *  person decides it (main/doorDesk.ts). Anything else is the owner's. */
  facts(): Array<{ areaId: string; agent: string; item: AreaHeld; text: string }> {
    const areas = this.people.areas;
    const named = (name: string | null): string | null => { const a = areas.filter((x) => !!name && x.name.trim().toLowerCase() === name.trim().toLowerCase()); return a.length === 1 ? a[0].id : null; };
    const rows = new Map(this.read<HeldRow>(HELD_FILE).map((r) => [r.key, r]));
    return this.held().flatMap((item) => {
      const r = rows.get(item.id)!;
      const files = r.files.map((f) => this.fileArea(f.path));
      const areaId = r.because === 'area' ? (r.fromArea && r.fromArea === this.areaIdOf(r.msg.from) ? r.fromArea : null)
        : r.because === 'thread' || r.because === 'words' ? named(r.hidden) : r.because === 'file' ? files[0] ?? null : null;
      return areaId && !item.gone && files.every((f) => f === areaId) ? [{ areaId, agent: r.msg.from, item, text: `${r.msg.subject}\n\n${r.msg.body}` }] : [];
    });
  }
  private areaIdOf(agentId: string): string | null { return this.people.areas.find((a) => a.members.includes(agentId))?.id ?? null; }
  /** The one area a file is in, going by whose folder that is. */
  fileArea(path: string): string | null {
    const folders = this.deps.agents().filter((a) => a.cwd && a.id !== this.deps.godId()).map((a) => ({ id: a.id, dir: real(a.cwd!) }));
    const inside = closestFolders(folders, (f) => within(f, real(path)));
    const at = new Set(inside.map((f) => this.people.areas.find((a) => a.members.includes(f.id))?.id ?? ''));
    return at.size === 1 ? [...at][0] || null : null;
  }
  /** Whether this person may read these words before deciding on them. False
   *  until the check has said yes. */
  factsFit(personId: string, text: string): boolean {
    const person = this.people.people.find((p) => p.id === personId);
    if (!person || tooLongToCheck(text)) return false;
    const key = sha(personId, agentsSeenBy(this.people, personId).sort().join(','), AREA_RULES, this.own(person).join(','), text);
    const had = this.factsRead.get(key);
    if (had?.ok !== undefined) return had.ok;
    const job = `facts ${key}`;
    if (!this.running.has(job) && (had?.at ?? 0) <= this.now() && this.running.size < AT_ONCE) {
      const mine = areasRunBy(this.people, personId).flatMap((a) => a.members);
      this.run(job, async () => {
        const v = await this.deps.check(this.prompt(person, 'message', mine, text));
        const tries = (had?.tries ?? 0) + 1;
        if (this.factsRead.size > 500) this.factsRead.clear();
        this.factsRead.set(key, v ? { ok: v.ok, tries, at: 0 } : { tries, at: this.now() + Math.min(30 * 60_000, 30_000 * 2 ** tries) });
        if (v) this.deps.changed?.();
      });
    }
    return false;
  }

  /** The answer. A yes sends what the card showed, from the app's own copy,
   *  once; a file changed since is not what they agreed to. `who` is the
   *  department's person when it is not the owner. */
  decide(id: string, send: boolean, who?: string): AreaHeldResult {
    const rows = this.read<HeldRow>(HELD_FILE);
    const r = rows.find((x) => x.key === id && !x.closed);
    if (!r) return { ok: false, why: 'missing' };
    const here = new Set(this.deps.agents().map((a) => a.id));
    const to = r.to.filter((t) => here.has(t));
    if (!send) {
      this.write(HELD_FILE, rows.map((x) => (x === r ? { ...x, closed: true } : x)));
      if (here.has(r.msg.from)) this.deps.tell(r.msg.from, areaWords.refusedFrom(this.names(r.to), who), r.msg);
      for (const t of to) this.deps.tell(t, areaWords.refusedTo(this.nameOf(r.msg.from), who), r.msg.in_reply_to ? r.msg : null);
      return { ok: true };
    }
    if (!to.length) return { ok: false, why: 'gone' };
    if (r.files.some((f) => !f.mark || heldMark(f.path) !== f.mark)) return { ok: false, why: 'changed' };
    // Off the list first: two presses, or a stop in between, never send twice.
    this.write(HELD_FILE, rows.filter((x) => x !== r));
    try { for (const t of to) this.deps.deliver({ ...r.msg, to: t }, r.file); } catch (e) {
      console.error('[areas] sending what the owner allowed', e);
      this.write(HELD_FILE, rows);
      return { ok: false, why: 'failed' };
    }
    this.deps.log({ kind: 'area-allowed', from: r.msg.from, to: to.join(','), id: r.msg.id, ...(who ? { by: 'person' } : {}) });
    return { ok: true };
  }

  // — Michael's messages, and the words on cards —

  /** Runs what is due: Michael's messages in order for each person, then cards. */
  tick(): void {
    if (!this.deps.home()) return;
    const waiting = this.read<WaitingRow>(WAITING_FILE);
    const first = new Set<string>();
    for (const r of waiting) {
      if (first.has(r.personId)) continue;
      first.add(r.personId);
      if (this.running.has(r.key) || r.nextAt > this.now() || this.running.size >= AT_ONCE) continue;
      this.run(r.key, () => this.settle(r));
    }
  }

  private run(key: string, job: () => Promise<void>, set = this.running): void {
    set.add(key);
    void job().catch((e) => console.error('[areas] check', e)).finally(() => set.delete(key));
  }

  private async settle(r: WaitingRow): Promise<void> {
    const home = this.deps.home();
    const done = (): boolean => {
      // The office changed while the check ran: its row waits there.
      if (this.deps.home() !== home) return false;
      const rows = this.read<WaitingRow>(WAITING_FILE);
      if (!rows.some((x) => x.key === r.key)) return false;
      this.write(WAITING_FILE, rows.filter((x) => x.key !== r.key));
      return true;
    };
    const { msg } = r;
    const send = (to: string[]): void => { for (const t of to) this.deps.deliver({ ...msg, to: t }, r.file); };
    const person = this.people.people.find((p) => p.id === r.personId);
    const theirs = r.to.filter((t) => person && personBehind(this.people, t)?.id === person.id);
    if (!person || !theirs.length) {
      // They work for someone else since: judged again as things stand now.
      if (!done()) return;
      const kept = this.gate({ ...msg }, r.to, r.file);
      send(r.to.filter((t) => !kept.has(t)));
      return;
    }
    const god = this.deps.godId();
    const root = this.rootOf(msg);
    if (this.fileNotTheirs(person, r.file, root)) { if (done()) this.hold(msg, r.to, r.personId, 'file', null, null, r.file); return; }
    const outsiders = this.writersBefore(msg).filter((w) => this.deps.agents().some((a) => a.id === w && !a.isGod && w !== RESEARCH_ID) && !mayTell(this.people, w, theirs[0]));
    // Those on the same job are checked, not held; anyone else who wrote is.
    const hidden = outsiders.filter((w) => !theirs.every((t) => this.onOneJob(root, w, t)));
    const job = outsiders.length > 0 || root.startsWith(PERSON_ASK);
    if (hidden.length) { if (done()) this.hold(msg, r.to, r.personId, 'thread', [...new Set(hidden.map((h) => this.areaName(h)))].join(', '), null, r.file); return; }
    const text = `${msg.subject}\n\n${msg.body}`;
    const v = tooLongToCheck(text) ? null : await this.deps.check(this.prompt(person, 'message', r.to, text, job ? { from: msg.from === god ? null : msg.from } : undefined, this.askedIn(root, person, msg.id), msg.from === god ? undefined : msg.from));
    if (v?.ok) { if (done()) send(r.to); return; }
    if (!v) {
      if (tooLongToCheck(text) || this.now() - r.firstAt >= CHECK_WAIT_MS) { if (done()) this.hold(msg, r.to, r.personId, 'unchecked', null, null, r.file); return; }
      if (this.deps.home() !== home) return;
      const wait = Math.min(5 * 60_000, 30_000 * 2 ** r.tries);
      this.write(WAITING_FILE, this.read<WaitingRow>(WAITING_FILE).map((x) => (x.key === r.key ? { ...x, tries: r.tries + 1, nextAt: this.now() + wait } : x)));
      return;
    }
    if (!done()) return;
    this.reworded = this.reworded.filter((x) => this.now() - x.at < REWORD_WINDOW_MS);
    const asked = this.reworded.filter((x) => x.to === r.personId);
    if (asked.some((x) => x.root === root) || asked.length >= 2) { this.hold(msg, r.to, r.personId, 'words', v.area, v.note, r.file); return; }
    this.reworded.push({ root, to: r.personId, at: this.now() });
    this.deps.log({ kind: 'area-returned', to: r.to.join(','), id: msg.id });
    this.note(this.deps.tell(msg.from, areaWords.reword(this.names(r.to), person.name, v), msg), root, 'system');
  }

  /** What is their own agents' daily work, so never private to them. */
  private own(person: OfficePerson): OwnMatter[] {
    if (!this.deps.work || this.deps.decidesAll?.(person.id) === false) return [];
    return ownMatters(areasRunBy(this.people, person.id).flatMap((a) => a.members).flatMap((id) => [...this.deps.work!(id)]));
  }
  private prompt(person: OfficePerson, kind: 'message' | 'card', to: string[], text: string, job?: { from: string | null }, asked?: string, from?: string): string {
    const team = this.deps.agents().filter((a) => !a.isGod && !a.isAssistant && a.id !== RESEARCH_ID && !a.archived);
    return areaCheckPrompt(this.people, person, team, { kind, to, text, own: this.own(person), ...(from ? { from } : {}), ...(job ? { job } : {}), ...(asked ? { asked } : {}) }, randomBytes(6).toString('hex'));
  }

  /** A file that is not in the folder of an agent this person may see, nor one
   *  an agent sent Michael for the job this is about. */
  private fileNotTheirs(person: OfficePerson, file: unknown, root: string): boolean {
    if (file === undefined) return false;
    const seen = new Set(agentsSeenBy(this.people, person.id));
    const folders = this.deps.agents().filter((a) => a.cwd && a.id !== this.deps.godId()).map((a) => ({ id: a.id, dir: real(a.cwd!) }));
    const sent = new Set([...this.threadMap().values()].filter((x) => x.root === root).flatMap((x) => x.files ?? []));
    return pathsOf(file).some((p) => !closestFolders(folders, (f) => within(f, real(p))).some((f) => seen.has(f.id)) && !(sent.size && sent.has(fileMark(p) ?? '')));
  }

  // — each person's board —

  /** Bring every person's copy up to date. `tasks` is null while the board does
   *  not parse: the copies stay as they are. */
  boards(tasks: unknown[] | null): void {
    const root = this.deps.hiveRoot();
    if (!root || !tasks) return;
    const base = join(root, AREAS_DIR);
    // Someone who only views reads theirs in the app, so there is none until they joined.
    const people = this.people.people.filter((p) => areasRunBy(this.people, p.id).length > 0 || (areasViewedBy(this.people, p.id).length > 0 && !!this.deps.joined?.(p.id)));
    if (existsSync(base)) for (const d of readdirSync(base)) {
      // Someone who runs nothing any more keeps no copy.
      if (!people.some((p) => p.id === d) && /^[\w-]{1,80}$/.test(d)) { rmSync(join(base, d), { recursive: true, force: true }); this.boardSig.delete(d); }
    }
    if (!people.length) return;
    const verdicts = new Map(this.read<[string, boolean]>(CARDS_FILE));
    const roster = JSON.stringify(rosterFor(this.deps.agents().filter((a) => !a.isAssistant)), null, 2);
    for (const person of people) {
      const scope = agentsSeenBy(this.people, person.id).sort().join(',');
      const own = this.own(person).join(',');
      const cards = cardsFor(this.people, person.id, tasks).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
      let unread = 0;
      const shown = cards.filter((c) => {
        const words = cardWords(c);
        const before = sha(person.id, scope, words);
        const key = sha(before, AREA_RULES, own);
        // A yes under the stricter rules of before still stands; a no is read again.
        const known = verdicts.get(key) ?? (verdicts.get(before) || undefined);
        // Not on their board until its words are checked; open cards first.
        if (known === undefined) {
          unread++;
          if (!this.judging.size && (this.cardWait.get(key)?.at ?? 0) <= this.now()) this.run(key, () => this.judgeCard(key, person, c, words), this.judging);
        }
        return known === true;
      });
      // A link to one that is kept back goes too: its id can say what it is about.
      const ids = new Set(shown.map((c) => c.id));
      const linked = shown.map((c) => (Array.isArray(c.dependsOn) ? { ...c, dependsOn: c.dependsOn.filter((d) => ids.has(d)) } : c));
      const off = this.offBoard.get(person.id);
      if (off?.length && !unread) { this.offBoard.delete(person.id); this.deps.tell(this.deps.godId(), areaWords.offBoard(person.name, off), null); }
      const board = JSON.stringify({ tasks: linked }, null, 2);
      const dir = join(base, person.id);
      const sig = sha(board, roster);
      if (this.boardSig.get(person.id) === sig && existsSync(join(dir, 'tasks.json'))) continue;
      mkdirSync(dir, { recursive: true });
      writeFileAtomic(join(dir, 'tasks.json'), board);
      writeFileAtomic(join(dir, 'registry.json'), roster);
      this.boardSig.set(person.id, sig);
    }
  }

  private async judgeCard(key: string, person: OfficePerson, card: Record<string, unknown>, words: string): Promise<void> {
    const home = this.deps.home();
    const v: AreaVerdict | null = tooLongToCheck(words)
      ? { ok: false, area: 'too long to check', note: 'The card is longer than the check can read.' }
      : await this.deps.check(this.prompt(person, 'card', [String(card.assignee)], words));
    // No answer: asked again on a later round. It stays off the board until then.
    if (this.deps.home() !== home) return;
    if (!v) {
      const tries = this.cardWait.get(key)?.tries ?? 0;
      this.cardWait.set(key, { tries: tries + 1, at: this.now() + Math.min(30 * 60_000, 60_000 * 2 ** tries) });
      return;
    }
    this.cardWait.delete(key);
    this.write(CARDS_FILE, [...this.read<[string, boolean]>(CARDS_FILE).filter(([k]) => k !== key), [key, v.ok]].slice(-CARDS_KEPT));
    if (!v.ok && card.status !== 'done') this.offBoard.set(person.id, [...(this.offBoard.get(person.id) ?? []), { title: typeof card.title === 'string' && card.title ? card.title : String(card.id), area: v.area, note: v.note }]);
  }

  // — a fresh start when an area changes hands —

  /** The owner changed who runs what. Returns who must restart, and who no
   *  longer has to because it was put back in time. */
  changedHands(before: OfficePeople, after: OfficePeople): { restart: string[]; cancel: string[] } {
    this.people = after;
    const fresh = new Map(this.read<Fresh>(FRESH_FILE).map(([id, ...r]) => [id, r] as const));
    const restart: string[] = [];
    const cancel: string[] = [];
    const moved: string[] = [];
    for (const { id } of this.deps.agents()) {
      const was = personBehind(before, id)?.id;
      const is = personBehind(after, id)?.id;
      if (was === is) continue;
      moved.push(id);
      if (is) { fresh.set(id, [is, this.now()]); restart.push(id); }
      // Back with the owner before it restarted: nothing happened to it yet.
      else if (fresh.delete(id)) cancel.push(id);
      else restart.push(id);
    }
    if (moved.length) {
      this.write(FRESH_FILE, [...fresh].map(([id, r]) => [id, ...r]));
      this.write(SINCE_FILE, this.read<[string, string, number]>(SINCE_FILE).filter(([id]) => !moved.includes(id)));
    }
    return { restart, cancel };
  }
  /** Agents whose fresh start is still to come. */
  freshDue(): string[] { return this.read<Fresh>(FRESH_FILE).map(([id]) => id); }
  /** When its area was given away: its mail from before that is set aside. */
  freshSince(agentId: string): number { return this.read<Fresh>(FRESH_FILE).find(([id]) => id === agentId)?.[2] ?? this.now(); }
  /** Since when an agent has worked for the person who runs its area: from its
   *  fresh start on. What it wrote before that was never checked for them, so
   *  it is null until then, and counts from now where nothing was kept. */
  worksSince(agentId: string): number | null {
    const person = personBehind(this.deps.org(), agentId);
    if (!person || this.freshDue().includes(agentId)) return null;
    const rows = this.read<[string, string, number]>(SINCE_FILE);
    const had = rows.find(([id, who]) => id === agentId && who === person.id);
    if (had) return had[2];
    const at = this.now();
    this.write(SINCE_FILE, [...rows.filter(([id]) => id !== agentId), [agentId, person.id, at]]);
    return at;
  }
  /** It started with an empty conversation: Michael hears who it works for. */
  startedFresh(agentId: string): void {
    this.write(FRESH_FILE, this.read<Fresh>(FRESH_FILE).filter(([id]) => id !== agentId));
    this.worksSince(agentId);
    const person = personBehind(this.deps.org(), agentId);
    if (person) this.deps.tell(this.deps.godId(), areaWords.startedFresh(this.nameOf(agentId), person.name, areasRunBy(this.deps.org(), person.id).map((a) => a.name).join(', ')), null);
  }
}
