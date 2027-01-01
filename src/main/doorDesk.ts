/**
 * The office's side of the door (shared/officeDoor.ts has the rules;
 * docs/designs/office-for-several-people.md, step 8; owner, 2026-12-28): who
 * has joined, what each of them sees, and what they may do. It knows nothing
 * about the network: main/doorServer.ts hands it a computer's key and what
 * that computer asked for.
 *
 *  - A computer is known by its key alone. The person it belongs to, and what
 *    they may do, is looked up again for every request, so a change by the
 *    owner counts from the next one.
 *  - A computer nobody knows can do one thing: hand in an invite. The owner
 *    then lets it in on Needs you.
 *  - Everything refused is refused the same way, whatever the reason.
 */
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { privateRoot } from '../shared/agentPrivatePaths';
import { TEXT_CODE_EXTENSIONS } from '../shared/askFiles';
import { closestFolders } from '../shared/areaCheck';
import { askAsText, cardText, isAnswered, isWithdrawn, readAskShape, withoutDetail } from '../shared/askMeRouting';
import { cardReplyEmail, isGroup, isWhatsApp, type MailProposal, type ProposalRef } from '../shared/mailProposals';
import { attachmentKind } from '../shared/attachmentKind';
import { isNextAt } from '../shared/cardGuards';
import type { HeldWrite } from '../shared/github';
import type { HeldCalendarChange } from '../shared/google';
import type { MemberAsk } from '../shared/memberAsks';
import {
  ASK_BYTES_MAX, ASK_FILES_MAX, DOOR_VERSION, LATE_MS, aboutMoney, isDoorAction, isLive, looksSuspicious, readAppCan, type AppCan, type DoorState, type JoinWaiting, type NeedChoice, type OfficeAgent, type OfficeCard, type OfficeFile, type OfficeFileView,
  type OfficeJob, type OfficeMessage, type OfficeNeed, type OfficeProfile, type OfficeView, type OthersWaiting, type PersonDoor
} from '../shared/officeDoor';
import { areasRunBy, areasViewedBy, personMay, personMayGiveWork, personMayMessageMichael, type OfficePeople, type OfficePerson } from '../shared/officePeople';
import { SHELL_TOOLS } from '../shared/lossList';
import { suspectLinks, suspectOf } from '../shared/suspect';
import { sourcesOf } from '../shared/askSources';
import { PASSED_ON, type OriginalEmail } from '../shared/emailLink';
import type { AreaHeld } from '../shared/areaCheck';
import type { PersonAskHeld, PersonTurn } from '../shared/personAsk';
import { isRoutine } from '../shared/messageView';
import { ownerOf, type ScheduledMission } from '../shared/missions';
import { pulseFor } from '../shared/pulseForPerson';
import type { PulseView } from '../shared/pulseView';
import type { KpiPage } from '../shared/kpiCount';
import { isKpiPick } from '../shared/kpiPeriods';
import type { Kpis, Viewer } from './kpis';
import { isPeriod, type Period } from '../shared/teamPerformance';
import type { DeskAgent } from './areaDesk';
import { writeFileAtomic } from './atomicFile';
import { readCopy, readInPlace } from './steadyFile';
import { FILE_MAX, checkNumber, isSalt, newCode, newSalt, promiseOf, writeInvite } from './doorWire';
import { newRoomSecret, roomOf, type Meeting } from './relayWire';

const DOOR_FILE = 'door.json';
const INVITE_MS = 24 * 60 * 60_000;
/** A computer that waits this long for the owner has to be invited again. */
const WAIT_MS = 24 * 60 * 60_000;
const WAITING_MAX = 20;
const NOTE_MAX = 2000;
const ANSWER_MAX = 6000;
const IMAGE_MAX = 5 * 1024 * 1024;
const TEXT_SHOWN = 200_000;
const FILES_SHOWN = 400;
const FILES_READ = 6000;
const DEPTH = 7;
/** Documents being turned into text for one person at once. */
const PARSES_MAX = 2;
/** What the office's own card would show in full: more than this is the owner's. */
const GITHUB_FILES = 40;
const DETAIL_MAX = 60_000;
/** What a person's app may ask for in ten seconds: opening a file weighs more. */
const ASKED_MS = 10_000;
const ASKED_COST = 200;
/** The agents a KPIs page is about; null is all this person may see. */
const kpiWho = (v: unknown): string[] | null => (Array.isArray(v) ? v.slice(0, 100).map((x) => str(x, 80)).filter(Boolean) : null);
const COST: Partial<Record<string, number>> = { files: 4, file: 10, find: 4, download: 10, attachment: 10, passedOn: 10, passedOnFile: 10, agent: 4, messages: 6, pulse: 10, kpis: 10, kpiHide: 4, kpiUpdate: 20 };
/** Each file a `find` names is looked for on the disk. */
const findCost = (paths: unknown): number => COST.find! + (Array.isArray(paths) ? Math.min(paths.length, FIND_MAX) : 0);
const FIND_MAX = 20;
/** Messages of one agent: the newest, each cut, and this much in all. */
const MESSAGES_SHOWN = 100;
const MESSAGE_MAX = 8000;
const MESSAGES_TEXT = 400_000;
/** Pulse reads the whole period again: one answer serves everyone for a moment. */
const PULSE_MS = 5000;
/** An agent's messages are read from every member's mail: the same way. */
const MAIL_MS = 3000;
const LISTED_MS = 2000;
/** New words read for money: this long, and this many times an hour for one person. */
const CHECKED_MAX = 20_000;
const READS_AN_HOUR = 40;

const TEXT = new Set(['.txt', '.csv', '.tsv', '.json', '.html', '.htm', '.css', '.js', '.ts', '.xml', '.yml', '.yaml', '.log', '.ics', '.vcf', '.eml']);
const DOCS = new Set(['.pdf', '.docx', '.doc', '.xlsx', '.xls', '.pptx', '.rtf', '.odt', '.ods']);
const IMAGES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const SKIP = new Set(['node_modules', '__pycache__', 'dist', 'build', 'vendor']);

/** `can`: what the app on that computer last said it can show. */
export interface Joined { personId: string; key: string; computer: string; since: number; can?: AppCan[] }
interface DoorFile {
  secret?: string; port?: number;
  joined: Joined[];
  /** Who had joined while money was still the owner's (2026-12-28 to 31), until
   *  the owner says OK. Left out in a file from then: everyone in `joined`. */
  before?: string[];
  invites: Array<{ personId: string; hash: string; until: number }>;
  /** `promise`: what their app promised to show; `ours`: the office's part; `check`: the number, once they showed it. */
  waiting: Array<{ id: string; personId: string; key: string; computer: string; at: number; promise: string; ours: string; check?: string }>;
  /** Who may come from outside the office, each with the secret of their own meeting place (main/relayWire.ts). */
  outside: Array<Meeting & { off?: true;
    /** The place in the open invite: it takes over when that computer is let in,
     *  so the one it replaces knows only the old one. */
    next?: string }>;
}
interface Ask { q?: unknown; kind?: unknown; options?: unknown; parts?: unknown; [k: string]: unknown }
interface Card { id: string; title?: string; status?: string; assignee?: string; description?: string; result?: string; createdAt?: string; closedAt?: string; waitingOn?: unknown; humanQA?: Ask[]; [k: string]: unknown }

/** What they changed on a card before they decided, and what they wrote. */
export interface DecideWords { subject?: string; body?: string; files?: number[]; people?: number[]; note?: string }
/** A file sent with a message to Michael: its name is only a label. */
export interface AskFile { name: string; ending: string; bytes: Buffer }

/** `first_to`: who it was for, where the app gave Michael a copy instead. */
export type OfficeMail = OfficeMessage & { first_to?: string[] };

export interface DoorDeskDeps {
  home: () => string | null;
  org: () => OfficePeople;
  agents: () => Array<DeskAgent & { status?: string; character?: string; dept?: string }>;
  godId: () => string;
  michael: () => string;
  business: () => string;
  tasks: () => unknown[] | null;
  boardOf: (personId: string) => unknown[];
  isWork: (path: string) => boolean;
  readText: (path: string) => Promise<string | null>;
  mail: () => MailProposal[];
  github: () => HeldWrite[];
  calendar: () => HeldCalendarChange[];
  commands: () => MemberAsk[];
  /** An email it answers came from someone the office marked as a suspect. */
  suspectMail: (p: MailProposal) => boolean;
  /** A mailbox's address, for the card. */
  address?: (mailbox: string) => string | undefined;
  /** An attached file's bytes, checked against what was proposed. */
  attachment: (proposalId: string, index: number) => { name: string; bytes: Buffer } | null;
  /** An email in one of the office's mailboxes, as the owner's tab shows it. */
  original: (ref: { mailbox: string; messageId: string }) => Promise<OriginalEmail | null>;
  /** One of its attachments, held to the kinds and size the owner's tab opens. */
  originalFile: (ref: { mailbox: string; messageId: string }, index: number) => Promise<{ name: string; bytes: Buffer } | null>;
  /** What waits because it holds one department's facts, each with that area. */
  facts: () => Array<{ kind: 'areaHeld' | 'personAsk'; areaId: string; agent: string; item: AreaHeld | PersonAskHeld; text: string }>;
  /** Whether this person may read those words: they can hold another department's facts too. */
  factsFit: (personId: string, text: string) => boolean;
  /** The same handlers the owner's window uses, with this person's name on
   *  what the agent is told and on the record. */
  decide: (person: OfficePerson, area: string, kind: OfficeNeed['kind'], id: string, choice: NeedChoice, words: DecideWords) => Promise<{ ok: boolean; why?: string }>;
  answer: (person: OfficePerson, area: string, card: Card, index: number, words: string, picked?: number, all?: boolean) => boolean;
  /** Whether an email or message they changed is about money, whatever the
   *  words; null when it could not be told. */
  money: (text: string) => Promise<boolean | null>;
  desk: { ask: (personId: string, text: string, files: AskFile[]) => { ok: boolean; why?: string }; askOwner: (personId: string, id: string) => boolean; conversation: (personId: string) => PersonTurn[] };
  /** Every scheduled job in the office. */
  jobs: () => ScheduledMission[];
  profile: (agentId: string) => OfficeProfile | null;
  /** An agent's messages, newest first, with secrets taken out. */
  messages: (agentId: string) => OfficeMail[];
  /** Since when this agent has worked for who runs its area (main/areaDesk.ts). */
  worksSince: (agentId: string) => number | null;
  pulse: (period: Period, compare: boolean) => PulseView;
  /** The KPIs tab (main/kpis.ts), for this person. */
  kpis: Pick<Kpis, 'page' | 'hide' | 'keepers' | 'update'>;
  record: (by: { id: string; name: string } | null, did: 'approved' | 'declined' | 'changed' | 'stopped', about: string) => void;
  random?: (n: number) => Buffer;
  now?: () => number;
  /** Who joined, waits or is invited changed. */
  changed?: () => void;
}

export type DoorReply = { head: Record<string, unknown>; bytes?: Buffer };
const NO: DoorReply = { head: { ok: false, why: 'no' } };
const yes = (more: object = {}): DoorReply => ({ head: { ok: true, ...more } });
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const line = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\s\p{C}]+/gu, ' ').trim().slice(0, max) : '');
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const inside = (dir: string, p: string): boolean => { const r = relative(dir, p); return r === '' || (!!r && r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r)); };
/** The same by its words alone, in any case where the disk has no case. */
const within = (dir: string, p: string): boolean => (process.platform === 'linux' ? inside(dir, p) : inside(dir.toLowerCase(), p.toLowerCase()));
/** `named` is the folder as the office has it, before any link is followed. */
interface Folder { id: string; dir: string; named: string }
const real = (p: string): string | null => { try { return realpathSync.native(p); } catch { return null; } };

export class DoorDesk {
  /** Whose cards the owner chose to see as well, until the app closes. */
  private readonly shown = new Set<string>();
  private readonly here = new Set<string>();
  private readonly busy = new Map<string, number>();
  private readonly mails = new Map<string, { at: number; all: OfficeMail[] }>();
  private readonly listed = new Map<string, { at: number; files: OfficeFile[] }>();
  /** What each person asked for lately, by weight. */
  private readonly asked = new Map<string, Array<{ at: number; cost: number }>>();
  /** New words already read for money, and when each person had some read. */
  private readonly verdicts = new Map<string, boolean>();
  private readonly reads = new Map<string, number[]>();
  private readonly pulses = new Map<string, { at: number; view: PulseView }>();
  /** Messages a person sent that came back unsent: still theirs, with their words. */
  private readonly sentBy = new Map<string, string>();
  constructor(private readonly deps: DoorDeskDeps) {}
  private now(): number { return (this.deps.now ?? Date.now)(); }
  /** Only so many at once for one person: another one is told to wait. */
  private async few<T>(what: string, max: number, job: () => Promise<T>): Promise<T | null> {
    const n = this.busy.get(what) ?? 0;
    if (n >= max) return null;
    this.busy.set(what, n + 1);
    try { return await job(); } finally { const left = (this.busy.get(what) ?? 1) - 1; if (left) this.busy.set(what, left); else this.busy.delete(what); }
  }

  // — kept in the app's private folder —

  read(): DoorFile {
    const home = this.deps.home();
    let v: Partial<DoorFile> = {};
    if (home) {
      try { v = JSON.parse(readFileSync(join(privateRoot(home), DOOR_FILE), 'utf8')) as Partial<DoorFile>; } catch (e) {
        // Not readable just now: nobody is let in, and nothing is saved over it.
        if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') throw e;
      }
    }
    return { ...v, joined: v.joined ?? [], invites: v.invites ?? [], waiting: v.waiting ?? [], outside: v.outside ?? [] };
  }
  save(patch: Partial<DoorFile>, quiet = false): void {
    const home = this.deps.home();
    if (!home) throw new Error('no office is open');
    mkdirSync(privateRoot(home), { recursive: true });
    const was = this.read();
    // Fixed at the first change after the update: whoever joins later is under the new rule.
    writeFileAtomic(join(privateRoot(home), DOOR_FILE), JSON.stringify({ ...was, before: was.before ?? was.joined.map((j) => j.personId), ...patch }, null, 1), 0o600);
    if (!quiet) this.deps.changed?.();
  }
  /** Whether anyone could come in: with nobody joined or invited the office
   *  listens to nothing. */
  inUse(): boolean {
    if (!this.deps.home()) return false;
    const d = this.read();
    const known = new Set(this.deps.org().people.map((p) => p.id));
    return d.joined.some((j) => known.has(j.personId)) || d.waiting.some((w) => known.has(w.personId)) || d.invites.some((i) => known.has(i.personId) && i.until > this.now());
  }

  // — joining —

  /** An invite for one person: works once, for a day. A new one ends the old. */
  invite(personId: string, office: string, addrs: string[]): string | null {
    if (!this.deps.org().people.some((p) => p.id === personId)) return null;
    const code = newCode(this.deps.random ?? randomBytes);
    const d = this.read();
    const next = newRoomSecret();
    const o = d.outside.find((x) => x.personId === personId && !x.off);
    this.save({ outside: d.outside.map((x) => (x === o ? { ...x, next } : x)), invites: [...d.invites.filter((i) => i.personId !== personId && i.until > this.now()), { personId, hash: sha(code), until: this.now() + INVITE_MS }] });
    return writeInvite({ office, code, addrs, ...(o ? { room: roomOf(next) } : {}) });
  }

  // — from outside the office —

  /** Lets a person come from outside the office, or stops it. Their meeting
   *  place stays the same, so someone at home gets back in when it is on again;
   *  it changes when their computer is signed out. */
  setOutside(personId: string, on: boolean): boolean {
    if (!this.deps.org().people.some((p) => p.id === personId)) return false;
    const d = this.read();
    const had = d.outside.find((o) => o.personId === personId);
    if ((!!had && !had.off) === on) return true;
    const row = { personId, secret: had?.secret ?? newRoomSecret(), ...(had?.next ? { next: had.next } : {}), ...(on ? {} : { off: true as const }) };
    this.save({ outside: [...d.outside.filter((o) => o !== had), row] });
    this.deps.record(null, 'changed', `${this.deps.org().people.find((p) => p.id === personId)!.name} ${on ? 'may' : 'may not'} connect from outside the office`);
    return true;
  }
  /** Where this person's app finds the office through the relay. */
  room(personId: string): string | null { const o = this.read().outside.find((x) => x.personId === personId && !x.off); return o ? roomOf(o.secret) : null; }
  /** Where the office has to wait: for people allowed from outside who joined
   *  or are about to. */
  meetings(): Meeting[] {
    if (!this.deps.home()) return [];
    const d = this.read();
    const known = new Set(this.deps.org().people.map((p) => p.id));
    return d.outside.filter((o) => !o.off && known.has(o.personId)).flatMap((o) => {
      const coming = d.waiting.some((w) => w.personId === o.personId) || d.invites.some((i) => i.personId === o.personId && i.until > this.now());
      return [...(d.joined.some((j) => j.personId === o.personId) ? [o.secret] : []), ...(o.next && coming ? [o.next] : [])].map((secret) => ({ personId: o.personId, secret }));
    });
  }
  /** Their meeting place is only theirs: a computer that comes that way is this
   *  person's, or a new one with this person's invite. */
  private mayComeFrom(outsideOf: string | undefined, personId: string): boolean { return !outsideOf || (outsideOf === personId && !!this.room(personId)); }
  /** An invite is handed in with a promise of a number, answered with the
   *  office's own, and only then shown: see checkNumber in main/doorWire.ts. The
   *  owner is asked once the number stands. */
  private join(key: string, m: Record<string, unknown>, office: string, outsideOf?: string): DoorReply {
    const d = this.read();
    const org = this.deps.org();
    const known = (id: string): boolean => org.people.some((p) => p.id === id);
    const mine = d.waiting.find((w) => w.key === key && known(w.personId) && w.at + WAIT_MS > this.now());
    const answer = (w: DoorFile['waiting'][number]): DoorReply => yes({ state: w.check ? 'waiting' : 'number', ours: w.ours, business: this.deps.business() });
    if (mine) {
      if (!this.mayComeFrom(outsideOf, mine.personId)) return NO;
      if (mine.check || m.shown === undefined) return answer(mine);
      // Not what was promised: someone is in between, or trying numbers.
      if (!isSalt(m.shown) || promiseOf(m.shown) !== mine.promise) { this.save({ waiting: d.waiting.filter((w) => w !== mine) }); return { head: { ok: false, why: 'refused' } }; }
      const stands = { ...mine, check: checkNumber(office, key, m.shown, mine.ours) };
      this.save({ waiting: d.waiting.map((w) => (w === mine ? stands : w)) });
      return answer(stands);
    }
    const code = str(m.code, 64);
    const invite = /^[0-9a-f]{32}$/.test(code) ? d.invites.find((i) => i.hash === sha(code) && i.until > this.now() && known(i.personId)) : undefined;
    if (!invite || !this.mayComeFrom(outsideOf, invite.personId)) return { head: { ok: false, why: m.again === true ? 'refused' : 'used' } };
    if (!isSalt(m.promise)) return NO;
    const waiting = d.waiting.filter((w) => w.personId !== invite.personId && w.at + WAIT_MS > this.now());
    if (waiting.length >= WAITING_MAX) return NO;
    const row = { id: `join-${randomBytes(5).toString('hex')}`, personId: invite.personId, key, computer: line(m.computer, 60) || 'Computer', at: this.now(), promise: m.promise, ours: newSalt(this.deps.random) };
    this.save({ invites: d.invites.filter((i) => i !== invite), waiting: [...waiting, row] });
    return answer(row);
  }
  /** The cards on the owner's Needs you. */
  joining(): JoinWaiting[] {
    const org = this.deps.org();
    const d = this.read();
    return d.waiting.filter((w) => w.check && w.at + WAIT_MS > this.now()).flatMap((w) => {
      const p = org.people.find((x) => x.id === w.personId);
      return p ? [{ id: w.id, personId: p.id, person: p.name, computer: w.computer, check: w.check!, at: w.at, replaces: d.joined.find((j) => j.personId === p.id)?.computer ?? null }] : [];
    });
  }
  /** One computer for each person: a new one takes the old one's place. */
  letIn(id: string, ok: boolean): boolean {
    const d = this.read();
    const w = d.waiting.find((x) => x.id === id && x.check);
    const p = w && this.deps.org().people.find((x) => x.id === w.personId);
    if (!w || !p) return false;
    this.save({
      waiting: d.waiting.filter((x) => x !== w),
      outside: d.outside.map((o) => (o.personId === p.id ? { personId: o.personId, secret: (ok && o.next) || o.secret, ...(o.off ? { off: true as const } : {}) } : o)),
      ...(ok ? { joined: [...d.joined.filter((j) => j.personId !== p.id && j.key !== w.key), { personId: p.id, key: w.key, computer: w.computer, since: this.now() }] } : {})
    });
    this.deps.record(null, ok ? 'approved' : 'declined', `${p.name} joins from ${w.computer}`);
    return true;
  }
  /** Ends a person's access from their computer, and any open invite. */
  signOut(personId: string, by: { id: string; name: string } | null = null): boolean {
    const d = this.read();
    const j = d.joined.find((x) => x.personId === personId);
    if (!j && !d.invites.some((i) => i.personId === personId) && !d.waiting.some((w) => w.personId === personId)) return false;
    this.save({ joined: d.joined.filter((x) => x.personId !== personId), invites: d.invites.filter((i) => i.personId !== personId), waiting: d.waiting.filter((w) => w.personId !== personId),
      // The computer that left knew the old meeting place.
      outside: d.outside.map((o) => (o.personId === personId ? { personId, secret: newRoomSecret(), ...(o.off ? { off: true as const } : {}) } : o)) });
    if (j) this.deps.record(by, 'stopped', `${this.deps.org().people.find((p) => p.id === personId)?.name ?? 'Someone'} signed out from ${j.computer}`);
    return true;
  }
  doors(): PersonDoor[] {
    const d = this.read();
    return this.deps.org().people.map((p) => {
      const j = d.joined.find((x) => x.personId === p.id);
      const i = d.invites.find((x) => x.personId === p.id && x.until > this.now());
      return { personId: p.id, joined: j ? { computer: j.computer, since: j.since, here: this.here.has(p.id) } : null, invited: i ? { until: i.until } : null, outside: d.outside.some((o) => o.personId === p.id && !o.off) };
    });
  }
  seen(personId: string, on: boolean): void { if (on) this.here.add(personId); else this.here.delete(personId); this.deps.changed?.(); }

  /** The person this computer belongs to right now, or null. */
  personOf(key: string): OfficePerson | null {
    const j = this.read().joined.find((x) => x.key === key);
    return (j && this.deps.org().people.find((p) => p.id === j.personId)) || null;
  }
  /** What this person's app can show, kept so their cards stay theirs while it is closed. */
  appCan(personId: string, can: unknown): void {
    const d = this.read();
    const now = readAppCan(can);
    const j = d.joined.find((x) => x.personId === personId);
    if (!j || JSON.stringify(j.can ?? []) === JSON.stringify(now)) return;
    this.save({ joined: d.joined.map((x) => (x === j ? { ...j, can: now } : x)) });
  }

  // — who decides —

  private before(d = this.read()): string[] { return d.before ?? d.joined.map((j) => j.personId); }
  /** Whether everything in this person's departments is theirs to decide,
   *  money included. Only someone who joined under the older rule waits for
   *  the owner's OK. */
  decidesAll(personId: string): boolean { return !this.before().includes(personId); }
  /** For the one card on Needs you that asks for that OK. */
  rule(): DoorState['rule'] {
    const d = this.read();
    const org = this.deps.org();
    return this.before(d).flatMap((id) => {
      const person = org.people.find((p) => p.id === id);
      const areas = areasRunBy(org, id).map((a) => a.name);
      return person && areas.length && d.joined.some((j) => j.personId === id) ? [{ personId: id, person: person.name, areas }] : [];
    });
  }
  acceptRule(ids: string[]): void {
    const now = this.rule().filter((r) => ids.includes(r.personId));
    if (!now.length) return;
    this.save({ before: this.before().filter((id) => !now.some((r) => r.personId === id)) });
    for (const r of now) this.deps.record(null, 'approved', `${r.person} decides everything in ${r.areas.join(', ')}, money included`);
  }
  /** The person whose yes another department needs for facts from this area;
   *  null while it is the owner's. */
  private factsPerson(areaId: string, org: OfficePeople, d: DoorFile): { person: OfficePerson; area: string } | null {
    const a = org.areas.find((x) => x.id === areaId);
    const person = a?.personId ? org.people.find((p) => p.id === a.personId) : undefined;
    return a && person && d.joined.some((j) => j.personId === person.id && j.can?.includes('facts')) && !this.before(d).includes(person.id) ? { person, area: a.name } : null;
  }

  hasJoined(personId: string): boolean { return this.read().joined.some((j) => j.personId === personId); }

  // — whose card it is —

  /** The person an agent's cards wait for: who runs its area, once they joined. */
  private decider(org: OfficePeople, agentId: string, joined: Set<string>): { person: OfficePerson; area: string } | null {
    const a = org.areas.find((x) => x.members.includes(agentId));
    const person = a?.personId ? org.people.find((p) => p.id === a.personId) : undefined;
    return a && person && joined.has(person.id) && personMay(org, person.id, 'approve', agentId) ? { person, area: a.name } : null;
  }
  /** Everything waiting that is not the owner's, with who it waits for. */
  private waitingForPeople(): Array<{ need: OfficeNeed; person: OfficePerson; area: string; card?: Card; index?: number }> {
    const d = this.read();
    const joined = new Set(d.joined.map((j) => j.personId));
    if (!joined.size) return [];
    const org = this.deps.org();
    const before = new Set(this.before(d));
    const out: ReturnType<DoorDesk['waitingForPeople']> = [];
    /** `asBefore` is asked only for someone still under the older rule. */
    const add = (agent: string, ownersOwn: (person: OfficePerson) => boolean, asBefore: () => boolean, need: () => OfficeNeed, more: { card?: Card; index?: number } = {}): void => {
      const to = this.decider(org, agent, joined);
      if (to && !ownersOwn(to.person) && !(before.has(to.person.id) && asBefore())) out.push({ need: need(), ...to, ...more });
    };
    for (const p of this.deps.mail()) {
      const files = p.files?.items.map((f) => f.name) ?? [];
      const people = (p.people ?? []).flatMap((x) => [x.name, x.line ?? '']);
      const says = [p.subject, p.body, p.approved?.subject, p.approved?.body, p.to, p.cc, ...files, ...people, ...(p.promises ?? [])];
      // Words the owner put on it are not for anyone else, and an email it
      // passes on is the owner's until this person can read that email too.
      add(p.agentId, (who) => (!!p.approved && this.sentBy.get(p.id) !== who.id) || (passedOn(p).length > 0 && !(d.joined.find((j) => j.personId === who.id)?.can?.includes('passedOn') && passedOn(p).every((r) => r.messageId))),
        () => !!p.holds?.length || !!p.filesForOwner || passedOn(p).length > 0 || aboutMoney(...says) || looksSuspicious(...says) || this.deps.suspectMail(p), () => mailNeed(p, this.deps.address?.(p.mailbox) ?? p.mailbox));
    }
    for (const h of this.deps.github()) {
      const input = textIn(h.input);
      const long = h.files.length > GITHUB_FILES || JSON.stringify(h.input, null, 2).length > DETAIL_MAX;
      add(h.agentId, () => long, () => h.flags.some((f) => f !== 'public' && f !== 'delete') || /visib|collaborat|setting|secret|delete_repo/i.test(h.tool) || aboutMoney(h.says, input) || looksSuspicious(h.says, input), () => ({
        id: h.id, kind: 'github', agent: h.agentId, at: h.created, about: line(h.says, 200) || h.repo,
        item: { id: h.id, agentId: h.agentId, tool: h.tool, hash: '', repo: h.repo, branch: h.branch, files: h.files, flags: h.flags, visibility: h.visibility, says: h.says, input: h.input, state: h.state, created: h.created }, choices: ['approve', 'changes', 'decline']
      }));
    }
    for (const h of this.deps.calendar()) {
      const says = [h.title, h.what.title, h.what.description, h.what.location];
      add(h.agentId, () => false, () => !!h.holds?.length || aboutMoney(...says) || looksSuspicious(...says), () => calendarNeed(h));
    }
    for (const a of this.deps.commands()) {
      // Outside an agent's own limits it could reach other areas.
      add(a.agentId, () => a.outside || !SHELL_TOOLS.has(a.tool) || !a.losses?.length, () => aboutMoney(a.command), () => ({
        id: a.id, kind: 'command', agent: a.agentId, at: a.created, about: line(a.plain || a.says, 300), item: commandItem(a), choices: ['approve', 'decline']
      }));
    }
    const all = ((this.deps.tasks() ?? []) as Card[]).filter((c) => c && typeof c.id === 'string' && c.status !== 'triage' && c.status !== 'done');
    const boards = new Map<string, Card[]>();
    for (const c of all) {
      if (typeof c.assignee !== 'string' || !Array.isArray(c.humanQA) || all.filter((x) => x.id === c.id).length > 1) continue;
      const to = this.decider(org, c.assignee, joined);
      if (!to) continue;
      if (!boards.has(to.person.id)) boards.set(to.person.id, this.deps.boardOf(to.person.id) as Card[]);
      const theirs = boards.get(to.person.id)!.find((x) => x?.id === c.id);
      c.humanQA.forEach((e, index) => {
        if (!e || typeof e.q !== 'string' || isAnswered(e) || isWithdrawn(e)) return;
        const shape = readAskShape(e);
        const says = [c.title, e.q, ...(shape.kind === 'choice' ? shape.options.map((o) => o.label) : shape.kind === 'parts' ? shape.parts.flatMap((p) => [p.q, ...(p.options ?? []).map((o) => o.label)]) : [])].map((x) => str(x, 20_000));
        // Any kind of its own (a report, a hire, a job change, the company's
        // answers) is the owner's, and so are words not checked for them yet,
        // and one a rule the owner wrote keeps for them (`forOwner`).
        const copy = theirs?.humanQA?.[index];
        const whole = askAsText(str(e.q, 20_000), shape);
        const checked = !!copy && copy.q === e.q && theirs?.title === c.title && askAsText(str(copy.q, 20_000), readAskShape(copy)) === whole;
        add(c.assignee!, () => !!e.kind || !!e.foundation || !!e.jobChange || !!e.hire || e.forOwner === true || !checked, () => !!suspectOf(e) || !!e.money || aboutMoney(...says) || looksSuspicious(...says), () => ({
          id: `${c.id}#${index}`, kind: 'question', agent: c.assignee!, at: Date.parse(str(e.askedAt, 40)) || Date.parse(str(c.createdAt, 40)) || 0, about: line(c.title, 200),
          question: { q: [str(e.q, 20_000), ...(shape.kind === 'parts' ? shape.parts.map((p, i) => `${i + 1}. ${p.q}`) : [])].join('\n'), options: shape.kind === 'choice' ? shape.options.map((o) => o.label) : [], mark: sha(`${c.title ?? ''}\n${whole}`).slice(0, 24) }, choices: []
        }), { card: c, index });
      });
    }
    for (const f of this.deps.facts()) {
      const to = this.factsPerson(f.areaId, org, d);
      if (to && this.deps.factsFit(to.person.id, f.text)) out.push({ ...to, need: { id: f.item.id, kind: f.kind, agent: f.agent, at: f.item.at, about: line('question' in f.item ? f.item.question : f.item.subject || f.item.body, 200), item: f.item, choices: ['approve', 'decline'] } });
    }
    return out;
  }
  private open(personId: string, kind: string, id: string): ReturnType<DoorDesk['waitingForPeople']>[number] | undefined {
    return this.waitingForPeople().find((w) => w.person.id === personId && w.need.kind === kind && w.need.id === id);
  }

  /** For the owner's Needs you: which cards wait for someone else and are not
   *  shown, and the one line about each person. */
  others(): { hidden: Record<OfficeNeed['kind'], string[]>; people: OthersWaiting[]; late: Record<string, string> } {
    const hidden: Record<OfficeNeed['kind'], string[]> = { email: [], whatsapp: [], github: [], calendar: [], command: [], question: [], areaHeld: [], personAsk: [] };
    const late: Record<string, string> = {};
    const people = new Map<string, OthersWaiting>();
    const since = new Map(this.read().joined.map((j) => [j.personId, j.since]));
    for (const w of this.waitingForPeople()) {
      // Nobody answered for two days: the owner has it too. An old card starts
      // its two days when its person joined.
      if (this.now() - Math.max(w.need.at, since.get(w.person.id) ?? 0) >= LATE_MS) { late[w.need.id] = w.person.name; continue; }
      const p = people.get(w.person.id) ?? { personId: w.person.id, person: w.person.name, areas: [], count: 0, shown: this.shown.has(w.person.id) };
      p.count++;
      if (!p.areas.includes(w.area)) p.areas.push(w.area);
      people.set(p.personId, p);
      if (!p.shown) hidden[w.need.kind].push(w.need.id);
    }
    return { hidden, people: [...people.values()], late };
  }
  show(personId: string, on: boolean): void { if (on) this.shown.add(personId); else this.shown.delete(personId); }

  // — what a person sees —

  view(personId: string): OfficeView | null {
    const org = this.deps.org();
    const me = org.people.find((p) => p.id === personId);
    if (!me) return null;
    const runs = areasRunBy(org, personId);
    const views = areasViewedBy(org, personId).filter((a) => !runs.includes(a));
    const cards = (this.deps.boardOf(personId) as Card[]).filter((c) => c && typeof c.id === 'string' && typeof c.assignee === 'string' && personMay(org, personId, 'seeCards', c.assignee));
    const team = this.deps.agents();
    const god = team.find((a) => a.id === this.deps.godId());
    const needs = this.waitingForPeople().filter((w) => w.person.id === personId).map((w) => w.need).sort((a, b) => b.at - a.at);
    const asked = new Set(needs.filter((n) => n.kind === 'question').map((n) => n.id));
    const agents = [...runs, ...views].flatMap((area) => area.members.flatMap((id): OfficeAgent[] => {
      const a = team.find((x) => x.id === id);
      if (!a) return [];
      return [{
        id, name: a.name?.trim() || id, role: line(a.role, 120), areaId: area.id, runs: runs.includes(area), now: a.archived ? 'away' : a.status === 'working' ? 'working' : 'free', status: live(a.status),
        ...(a.character ? { character: a.character } : {}), ...(a.dept ?? area.dept ? { dept: a.dept ?? area.dept } : {})
      }];
    }));
    return {
      me: { id: me.id, name: me.name, business: this.deps.business(), michael: this.deps.michael(), ...(god?.character ? { michaelLook: god.character } : {}), michaelStatus: live(god?.status), mayAsk: personMayMessageMichael(org, personId), runs: personMayGiveWork(org, personId) },
      areas: [...runs.map((a) => ({ id: a.id, name: a.name, runs: true })), ...views.map((a) => ({ id: a.id, name: a.name, runs: false }))],
      agents, needs, jobs: this.jobs(org, personId), turns: this.deps.desk.conversation(personId), cards: cards.map((c) => cardView(c, asked, this.decidesAll(personId), (id) => id === this.deps.godId() || id === 'god' || id === 'human' || personMay(org, personId, 'seeCards', id))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 500)
    };
  }

  /** Their agents' jobs, never Michael's: his name what the whole office does. */
  private jobs(org: OfficePeople, personId: string): OfficeJob[] {
    const god = this.deps.godId();
    return this.deps.jobs().flatMap((m): OfficeJob[] => {
      if ((m.kind ?? 'dispatch') !== 'dispatch' || ownerOf(m, god) === god || !personMay(org, personId, 'seeAgent', m.to)) return [];
      return [{
        id: m.id, label: m.label, to: m.to, intervalMs: m.intervalMs, enabled: m.enabled, ...(m.weekly ? { weekly: m.weekly } : {}), ...(m.times ? { times: m.times } : {}), ...(m.focus ? { focus: m.focus } : {}),
        ...(m.lastFiredAt !== undefined ? { lastFiredAt: m.lastFiredAt } : {}), ...(m.scheduledSince !== undefined ? { scheduledSince: m.scheduledSince } : {})
      }];
    });
  }
  /** What passed between an agent and Michael or another agent this person
   *  sees, since it has worked for them. Anyone else is left out whole, and so
   *  are the app's own notes: they can name what is hidden, and nobody checked
   *  them. */
  private messages(org: OfficePeople, personId: string, agentId: string): OfficeMessage[] {
    this.dropOld(this.mails, MAIL_MS);
    const since = personMay(org, personId, 'readMessages', agentId) ? this.deps.worksSince(agentId) : null;
    if (since === null) return [];
    const god = this.deps.godId();
    const shown = (id: string): string | null => (id === 'human' ? 'human' : id === god || id === 'god' ? 'god' : personMay(org, personId, 'seeCards', id) ? id : null);
    const out: OfficeMessage[] = [];
    let text = 0;
    let had = this.mails.get(agentId);
    if (!had) { had = { at: Date.now(), all: this.deps.messages(agentId) }; this.mails.set(agentId, had); }
    for (const m of had.all) {
      if (!(Date.parse(m.created_at) >= since) || (m.from !== agentId && m.to !== agentId) || isRoutine(m)) continue;
      const from = shown(m.from);
      const to = shown(m.to);
      // One the app gave Michael instead still names who it was for.
      if (!from || !to || m.first_to?.some((id) => !shown(id))) continue;
      const body = str(m.body, MESSAGE_MAX);
      text += body.length;
      if (out.length >= MESSAGES_SHOWN || text > MESSAGES_TEXT) break;
      // The office's own name for a conversation can hold a card's title.
      out.push({ id: sha(m.id).slice(0, 24), conversation: sha(m.conversation || m.id).slice(0, 24), from, to, act: str(m.act, 40), subject: str(m.subject, 300), body, created_at: m.created_at });
    }
    return out;
  }
  private pulse(org: OfficePeople, personId: string, period: Period, compare: boolean): PulseView {
    const key = `${period} ${compare}`;
    let had = this.pulses.get(key);
    if (!had || Math.abs(Date.now() - had.at) > PULSE_MS) { had = { at: Date.now(), view: this.deps.pulse(period, compare) }; this.pulses.set(key, had); }
    return pulseFor(had.view, (id) => personMay(org, personId, 'seeAgent', id));
  }

  // — KPIs —

  /** Whose facts count for this person: agents in areas they run or can view,
   *  and what agents since deleted kept there. Money is no exception (owner,
   *  2026-12-31): the job decides. Facts of an agent in no area, Michael's own
   *  included, are the owner's. */
  private viewer(org: OfficePeople, personId: string): Viewer {
    return { id: personId, keeper: (id) => personMay(org, personId, 'seeKpis', id), area: (id) => [...areasRunBy(org, personId), ...areasViewedBy(org, personId)].some((a) => a.id === id) };
  }
  private kpis(org: OfficePeople, personId: string, who: string[] | null, period: unknown, compare: boolean): KpiPage {
    const page = this.deps.kpis.page(who, isKpiPick(period) ? period : 'quarter', this.viewer(org, personId), compare);
    const runs = areasRunBy(org, personId).some((a) => (who ? who.some((id) => a.members.includes(id)) : true));
    return runs ? page : { ...page, readOnly: true };
  }

  // — files —

  private folders(): Folder[] {
    return this.deps.agents().flatMap((a) => { const dir = a.cwd && a.id !== this.deps.godId() ? real(a.cwd) : null; return dir ? [{ id: a.id, dir, named: normalize(a.cwd!) }] : []; });
  }
  /** The agents this file belongs to, by the closest folder around it. */
  private ownersOf(folders: Folder[], path: string): string[] { return closestFolders(folders, (dir) => inside(dir, path)).map((f) => f.id); }
  files(personId: string, agentId: string): OfficeFile[] {
    const org = this.deps.org();
    if (!personMay(org, personId, 'readFiles', agentId)) return [];
    // Looked through once every few seconds at most, however often it is asked.
    const had = this.listed.get(`${personId} ${agentId}`);
    if (had && Math.abs(Date.now() - had.at) < LISTED_MS) return had.files;
    const files = this.look(org, personId, agentId);
    if (this.listed.size > 100) this.listed.clear();
    this.listed.set(`${personId} ${agentId}`, { at: Date.now(), files });
    return files;
  }
  private look(org: OfficePeople, personId: string, agentId: string): OfficeFile[] {
    const folders = this.folders();
    const base = folders.find((f) => f.id === agentId)?.dir;
    if (!base) return [];
    const canDownload = personMay(org, personId, 'downloadFiles', agentId);
    const out: OfficeFile[] = [];
    let read = 0;
    const walk = (dir: string, depth: number): void => {
      // Another agent's own folder inside this one is that agent's.
      if (depth > DEPTH || !this.ownersOf(folders, dir).includes(agentId)) return;
      let names: import('node:fs').Dirent[] = [];
      try { names = readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const n of names) {
        if (n.name.startsWith('.') || SKIP.has(n.name) || ++read > FILES_READ) continue;
        const path = join(dir, n.name);
        if (n.isDirectory()) { walk(path, depth + 1); continue; }
        // Never a link: it could lead anywhere.
        if (!n.isFile() || !this.deps.isWork(path)) continue;
        try { const s = lstatSync(path); out.push({ agent: agentId, path: relative(base, path).split(sep).join('/'), name: n.name, at: s.mtimeMs, size: s.size, canDownload }); } catch { /* gone */ }
      }
    };
    walk(base, 0);
    return out.sort((a, b) => b.at - a.at).slice(0, FILES_SHOWN);
  }
  /** The file a request names, or null for anything they may not have. */
  private fileFor(personId: string, action: 'readFiles' | 'downloadFiles', agentId: string, rel: string, folders = this.folders()): string | null {
    if (!rel || isAbsolute(rel) || rel.includes('\0') || rel.split(/[\\/]/).some((s) => s === '..' || s.startsWith('.'))) return null;
    const base = folders.find((f) => f.id === agentId)?.dir;
    if (!base) return null;
    const asked = join(base, rel);
    const path = real(asked);
    // A link anywhere on the way makes the real place another one.
    if (path !== asked || !inside(base, path) || !this.deps.isWork(path)) return null;
    const owners = this.ownersOf(folders, path);
    const org = this.deps.org();
    return owners.includes(agentId) && personMay(org, personId, action, agentId) ? path : null;
  }
  /** A file a card or a message names, as one of their agents' files. What they
   *  may not have looks the same as what is not there. */
  private find(personId: string, named: string, first: string[], all: Folder[]): { agent: string; path: string } | null {
    if (!named || named.includes('\0')) return null;
    const org = this.deps.org();
    const theirs = all.filter((f) => personMay(org, personId, 'readFiles', f.id));
    const full = named.startsWith('~/') ? join(homedir(), named.slice(2)) : named;
    if (isAbsolute(full)) {
      // By its words first: only looking up a path elsewhere can already reach
      // another computer (\\server\share) or hold the office up.
      const lies = normalize(full);
      if (!theirs.some((f) => within(f.dir, lies) || within(f.named, lies))) return null;
      const path = real(lies);
      const owners = path ? this.ownersOf(all, path) : [];
      const at = theirs.find((f) => owners.includes(f.id));
      const rel = path && at ? relative(at.dir, path).split(sep).join('/') : '';
      return at && this.fileFor(personId, 'readFiles', at.id, rel, all) ? { agent: at.id, path: rel } : null;
    }
    const rel = named.replace(/^\.\//, '');
    const at = [...theirs].sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id))).find((f) => this.fileFor(personId, 'readFiles', f.id, rel, all));
    return at ? { agent: at.id, path: rel } : null;
  }
  private async fileView(path: string): Promise<OfficeFileView> {
    const ext = extname(path).toLowerCase();
    if (IMAGES[ext]) {
      const b = readInPlace(path, IMAGE_MAX);
      return b ? { ok: true, kind: 'image', data: b.toString('base64'), type: IMAGES[ext] } : { ok: false, why: 'tooBig' };
    }
    const md = ext === '.md' || ext === '.markdown';
    if (!md && !TEXT.has(ext) && !TEXT_CODE_EXTENSIONS.has(ext.slice(1)) && !DOCS.has(ext)) return { ok: false, why: 'cantShow' };
    const home = this.deps.home();
    const text = DOCS.has(ext) ? home && await readCopy(home, path, FILE_MAX, this.deps.readText) : readInPlace(path, 5 * 1024 * 1024)?.toString('utf8') ?? null;
    return text === null ? { ok: false, why: 'cantShow' } : { ok: true, kind: md ? 'markdown' : 'text', text: text.slice(0, TEXT_SHOWN), cut: text.length > TEXT_SHOWN };
  }

  private dropOld(kept: Map<string, { at: number }>, ms: number): void { for (const [k, v] of kept) if (Math.abs(Date.now() - v.at) > ms) kept.delete(k); }
  /** More than a person could ask for: a changed app, or one that went wrong. */
  private tooMuch(personId: string, cost: number): boolean {
    const now = Date.now();
    const lately = (this.asked.get(personId) ?? []).filter((x) => x.at > now - ASKED_MS && x.at <= now);
    const over = lately.reduce((n, x) => n + x.cost, cost) > ASKED_COST;
    if (!over) lately.push({ at: now, cost });
    this.asked.set(personId, lately);
    return over;
  }
  /** Has new words read for money, the same ones once, and only so often. */
  private async moneyIn(personId: string, body: string): Promise<boolean | null> {
    const id = sha(body);
    const known = this.verdicts.get(id);
    if (known !== undefined) return known;
    const now = Date.now();
    const lately = (this.reads.get(personId) ?? []).filter((t) => t > now - 3600_000);
    if (lately.length >= READS_AN_HOUR) return null;
    this.reads.set(personId, [...lately, now]);
    const money = await this.few(`read ${personId}`, PARSES_MAX, () => this.deps.money(body));
    if (money !== null) { if (this.verdicts.size > 500) this.verdicts.clear(); this.verdicts.set(id, money); }
    return money;
  }

  // — one request —

  /** Everything but `watch`, which the server keeps open. */
  async handle(key: string, m: Record<string, unknown>, at: { office: string; outsideOf?: string } = { office: '' }, bytes?: Buffer): Promise<DoorReply> {
    const act = m.do;
    if (!isDoorAction(act)) return NO;
    if (m.v !== DOOR_VERSION) return { head: { ok: false, why: 'version' } };
    const me = this.personOf(key);
    if (!me) return act === 'join' ? this.join(key, m, at.office, at.outsideOf) : { head: { ok: false, why: 'unknown' } };
    if (!this.mayComeFrom(at.outsideOf, me.id)) return NO;
    if (act !== 'leave' && this.tooMuch(me.id, bytes ? COST.file! : act === 'find' ? findCost(m.paths) : COST[act] ?? 1)) return { head: { ok: false, why: 'busy' } };
    const org = this.deps.org();
    switch (act) {
      case 'hello': case 'ping': return yes();
      case 'join': return yes({ state: 'in', business: this.deps.business() });
      case 'leave': this.signOut(me.id, { id: me.id, name: me.name }); return yes();
      case 'ask': {
        const files = askFiles(m.files, bytes);
        if (typeof files === 'string') return { head: { ok: false, why: files } };
        const r = this.deps.desk.ask(me.id, str(m.text, 20_000), files);
        return r.ok ? yes() : { head: { ok: false, why: r.why ?? 'no' } };
      }
      case 'askOwner': return this.deps.desk.askOwner(me.id, str(m.id, 80)) ? yes() : NO;
      case 'decide': return this.decideFor(key, me, m, at.outsideOf);
      case 'answer': {
        const w = this.open(me.id, 'question', str(m.id, 200));
        const words = str(m.text, ANSWER_MAX).trim();
        const n = typeof m.picked === 'number' && Number.isInteger(m.picked) ? m.picked : undefined;
        // For the words they saw: another question may stand there by now.
        if (!w?.card || w.index === undefined || m.mark !== w.need.question?.mark) return { head: { ok: false, why: 'gone' } };
        const option = n === undefined ? undefined : w.need.question?.options[n];
        const said = [option, words].filter(Boolean).join('\n');
        if (!said || (n !== undefined && option === undefined)) return NO;
        // Under the older rule: the question wasn't about money, so an answer that is goes past what they decide.
        const all = this.decidesAll(me.id);
        if (!all && words && (aboutMoney(words) || looksSuspicious(words))) return { head: { ok: false, why: 'money' } };
        return this.deps.answer(me, w.area, w.card, w.index, said, n, all) ? yes() : { head: { ok: false, why: 'gone' } };
      }
      case 'files': return yes({ files: this.files(me.id, str(m.agent, 80)) });
      case 'file': {
        const path = this.fileFor(me.id, 'readFiles', str(m.agent, 80), str(m.path, 2000));
        if (!path) return yes({ file: { ok: false, why: 'gone' } });
        const file = DOCS.has(extname(path).toLowerCase()) ? await this.few(`parse ${me.id}`, PARSES_MAX, () => this.fileView(path)) : await this.fileView(path);
        return file ? yes({ file }) : { head: { ok: false, why: 'busy' } };
      }
      case 'find': {
        const paths = Array.isArray(m.paths) ? m.paths.slice(0, FIND_MAX) : [];
        const first = Array.isArray(m.first) ? m.first.filter((x): x is string => typeof x === 'string').slice(0, 4) : [];
        const all = this.folders();
        return yes({ found: paths.map((p) => this.find(me.id, str(p, 1024), first, all)) });
      }
      case 'agent': {
        const id = str(m.agent, 80);
        const profile = personMay(org, me.id, 'seeAgent', id) ? this.deps.profile(id) : null;
        return profile ? yes({ profile }) : NO;
      }
      case 'messages': {
        const messages = this.messages(org, me.id, str(m.agent, 80));
        const mark = sha(messages.map((x) => x.id).join()).slice(0, 24);
        return yes(m.mark === mark ? { mark } : { mark, messages });
      }
      case 'pulse': return yes({ pulse: this.pulse(org, me.id, isPeriod(m.period) ? m.period : 'this-week', m.compare === true) });
      case 'kpis': return yes({ kpis: this.kpis(org, me.id, kpiWho(m.who), m.period, m.compare === true) });
      case 'kpiHide': { this.deps.kpis.hide(str(m.id, 90), m.hidden === true, this.viewer(org, me.id)); return yes({}); }
      case 'kpiUpdate': {
        // It is work for the agent: only for someone who may give it some.
        const who = kpiWho(m.who);
        const which = this.deps.kpis.keepers().map((k) => k.id).filter((id) => (!who || who.includes(id)) && personMay(org, me.id, 'giveWork', id));
        return yes({ asked: which.length ? this.deps.kpis.update(which) : 0 });
      }
      case 'download': {
        const path = this.fileFor(me.id, 'downloadFiles', str(m.agent, 80), str(m.path, 2000));
        const bytes = path && readInPlace(path, FILE_MAX);
        return path && bytes ? { head: { ok: true, name: basename(path), size: bytes.length }, bytes } : { head: { ok: false, why: 'gone' } };
      }
      case 'attachment': {
        const w = this.open(me.id, 'email', str(m.id, 80));
        const file = w && personMay(org, me.id, 'downloadFiles', w.need.agent) && typeof m.index === 'number' && Number.isInteger(m.index) && m.index >= 0 ? this.deps.attachment(w.need.id, m.index) : null;
        return file ? { head: { ok: true, name: file.name, size: file.bytes.length }, bytes: file.bytes } : { head: { ok: false, why: 'gone' } };
      }
      case 'passedOn': {
        const at = this.passedRef(org, me.id, m);
        const email = at && await this.few(`mail ${me.id}`, PARSES_MAX, () => this.deps.original(at.ref).catch(() => null));
        // Opening it takes a moment: still theirs to see.
        if (!email || !this.passedRef(this.deps.org(), me.id, m)) return { head: { ok: false, why: 'gone' } };
        return yes({ email: { ...fitEmail(email), ...(at.suspect ? { suspect: true } : {}) } });
      }
      case 'passedOnFile': {
        const at = this.passedRef(org, me.id, m);
        const n = m.file;
        const file = at && !at.suspect && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 500 ? await this.few(`mail ${me.id}`, PARSES_MAX, () => this.deps.originalFile(at.ref, n).catch(() => null)) : null;
        const still = file && this.passedRef(this.deps.org(), me.id, m);
        return file && still && !still.suspect ? { head: { ok: true, name: file.name, size: file.bytes.length }, bytes: file.bytes } : { head: { ok: false, why: 'gone' } };
      }
      default: return NO;
    }
  }
  /** An email that an email waiting for this person passes on, or takes files
   *  from, by its place on the card: never by an address they could make up. */
  private passedRef(org: OfficePeople, personId: string, m: Record<string, unknown>): { ref: { mailbox: string; messageId: string }; suspect: boolean } | null {
    const w = this.open(personId, 'email', str(m.id, 80));
    const p = w && personMay(org, personId, 'readMail', w.need.agent) ? this.deps.mail().find((x) => x.id === w.need.id) : undefined;
    const r = p && typeof m.index === 'number' ? passedOn(p)[m.index] : undefined;
    return p && r?.messageId ? { ref: { mailbox: r.mailbox, messageId: r.messageId }, suspect: this.deps.suspectMail(p) } : null;
  }
  private async decideFor(key: string, me: OfficePerson, m: Record<string, unknown>, outsideOf?: string): Promise<DoorReply> {
    const w = this.open(me.id, str(m.kind, 20), str(m.id, 80));
    if (!w) return { head: { ok: false, why: 'gone' } };
    const choice = w.need.choices.find((c) => c === m.choice);
    if (!choice || w.need.kind === 'question') return NO;
    // A yes carries no words: there would be nobody to read them first.
    const note = choice === 'approve' ? '' : str(m.note, NOTE_MAX).trim();
    if (choice === 'changes' && !note) return NO;
    const mail = w.need.kind === 'email' || w.need.kind === 'whatsapp' ? w.need.item as MailProposal : null;
    const was = mail && { subject: mail.subject, body: mail.approved?.body ?? mail.body };
    const body = mail && typeof m.body === 'string' ? m.body.slice(0, 100_000) : undefined;
    const subject = mail && w.need.kind === 'email' && typeof m.subject === 'string' ? m.subject.slice(0, 1000) : undefined;
    // Who and what they left on it. A list that isn't one is refused: guessing
    // would send it to someone they took off.
    const files = left(m.files, mail?.files?.items.length ?? 0);
    const people = left(m.people, mail?.people?.length ?? 0);
    if (files === null || people === null || (choice === 'approve' && people?.length === 0)) return NO;
    if (was && choice === 'approve') {
      if ((body !== undefined && !body.trim()) || (subject !== undefined && !subject.trim())) return NO;
      // Under the older rule their own words can make it one of the owner's.
      const said = [subject !== was.subject ? subject : '', body !== was.body ? body : ''].filter(Boolean).join('\n');
      if (said && !this.decidesAll(me.id)) {
        if (aboutMoney(said) || looksSuspicious(said)) return { head: { ok: false, why: 'money' } };
        // No list of words catches everything, so new words are read as well.
        if (said.length > CHECKED_MAX) return { head: { ok: false, why: 'long' } };
        const money = await this.moneyIn(me.id, said);
        if (money !== false) return { head: { ok: false, why: money ? 'money' : 'unread' } };
        // It took a moment: still theirs, and still the same card.
        if (this.personOf(key)?.id !== me.id || !this.mayComeFrom(outsideOf, me.id) || JSON.stringify(this.open(me.id, w.need.kind, w.need.id)?.need.item) !== JSON.stringify(w.need.item)) return { head: { ok: false, why: 'gone' } };
      }
    }
    const r = await this.deps.decide(me, w.area, w.need.kind, w.need.id, choice, {
      ...(body !== undefined ? { body } : {}), ...(subject !== undefined && subject !== was?.subject ? { subject } : {}), ...(files ? { files } : {}), ...(people ? { people } : {}), ...(note ? { note } : {})
    });
    if (w.need.kind === 'whatsapp' && choice === 'approve') { if (this.sentBy.size > 500) this.sentBy.clear(); this.sentBy.set(w.need.id, me.id); }
    return r.ok ? yes() : { head: { ok: false, why: 'failed', words: line(r.why, 300) } };
  }
}

/** Every piece of text in a change, as it is written: inside JSON a line break
 *  sticks to the next word. */
function textIn(v: unknown, depth = 0): string {
  if (typeof v === 'string') return v;
  if (!v || typeof v !== 'object' || depth > 8) return '';
  return Object.values(v).map((x) => textIn(x, depth + 1)).join('\n');
}

/** Which of a card's files or people are still on it, by place: undefined when
 *  nothing was said, null when it makes no sense. */
function left(v: unknown, of: number): number[] | undefined | null {
  if (v === undefined || !of) return undefined;
  return Array.isArray(v) && v.length <= of && new Set(v).size === v.length && v.every((n) => Number.isInteger(n) && n >= 0 && n < of) ? v as number[] : null;
}
/** The files sent with a message, cut out of the bytes that came with it; or
 *  why they are not taken. What each one is comes from its bytes. */
function askFiles(v: unknown, bytes?: Buffer): AskFile[] | 'no' | 'kind' | 'big' {
  if (v === undefined && !bytes) return [];
  if (!Array.isArray(v) || !v.length || v.length > ASK_FILES_MAX || !bytes) return 'no';
  if (bytes.length > ASK_BYTES_MAX) return 'big';
  const out: AskFile[] = [];
  let at = 0;
  for (const f of v as Array<{ name?: unknown; size?: unknown } | null>) {
    const size = f?.size;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || at + size > bytes.length) return 'no';
    const part = bytes.subarray(at, at += size);
    const name = line(basename(str(f?.name, 300).replace(/\\/g, '/')), 160) || 'file';
    const kind = attachmentKind(part, name);
    if (!kind) return 'kind';
    out.push({ name, ending: kind.ending, bytes: part });
  }
  return at === bytes.length ? out : 'no';
}
/** The emails an email passes on or takes files from, in the card's order. */
const passedOn = (p: MailProposal): ProposalRef[] => [...(p.forward ? [p.forward] : []), ...(p.attachFrom ?? [])];
/** The name such an email has on someone's card: its place, never its real id. */
const passedRefFor = (p: MailProposal, index: number): ProposalRef => ({ mailbox: PASSED_ON, id: '', messageId: `<${p.id}.${index}@passed-on.office>` });
/** Small enough for one answer: pictures inside it go first, then its design. */
const EMAIL_MAX = 6 * 1024 * 1024;
function fitEmail(e: OriginalEmail): OriginalEmail {
  for (const small of [e, { ...e, inline: {} }, { ...e, inline: {}, html: null, large: true }]) if (Buffer.byteLength(JSON.stringify(small)) <= EMAIL_MAX) return small;
  return { ...e, inline: {}, html: null, large: true, text: e.text.slice(0, 1_000_000), attachments: e.attachments.slice(0, 500) };
}
const live = (v: unknown): OfficeAgent['status'] => (isLive(v) ? v : 'idle');
/** The last part of a folder on the office computer: the rest is nobody's business. */
const last = (p: unknown): string => str(p, 4000).split(/[\\/]/).filter(Boolean).pop() ?? '';

/** The email or message as the owner's card draws it. The email it answers is
 *  named, not linked: this person has no way into the mailbox. */
function mailNeed(p: MailProposal, address: string): OfficeNeed {
  const answers = p.theirLast?.label ?? cardReplyEmail(p)?.label;
  return {
    id: p.id, kind: isWhatsApp(p) ? 'whatsapp' : 'email', agent: p.agentId, at: p.createdAt, about: line(p.subject, 200),
    item: {
      id: p.id, agentId: p.agentId, mailbox: address, to: p.to, ...(p.cc ? { cc: p.cc } : {}), subject: p.subject, body: p.body, createdAt: p.createdAt, state: p.state,
      ...(p.approved ? { approved: { subject: p.approved.subject, body: p.approved.body } } : {}),
      ...(p.files ? { files: { key: '', items: p.files.items.map((f) => ({ name: f.name, size: f.size, kind: f.kind, sha256: '', from: last(f.from) })) } } : {}),
      ...(isGroup(p) ? { people: p.people, removedBefore: p.removedBefore } : {}), ...(answers ? { answers: { mailbox: '', messageId: '', label: line(answers, 300) } } : {}),
      ...(p.holds?.length ? { holds: p.holds } : {}), ...(p.filesForOwner ? { filesForOwner: true } : {}), ...(p.forward ? { forward: passedRefFor(p, 0) } : {}),
      ...(p.attachFrom?.length ? { attachFrom: p.attachFrom.map((_, i) => passedRefFor(p, i + (p.forward ? 1 : 0))) } : {}),
      leftOut: p.leftOut, promises: p.promises, offersTimes: p.offersTimes, parts: p.parts, partsUnchecked: p.partsUnchecked,
      ...(isWhatsApp(p) ? { channel: 'whatsapp', contact: p.contact, why: p.why, lastInboundAt: p.lastInboundAt } : {})
    },
    choices: ['approve', 'changes', 'decline']
  };
}
function calendarNeed(h: HeldCalendarChange): OfficeNeed {
  return {
    id: h.id, kind: 'calendar', agent: h.agentId, at: h.created, about: line(h.title, 200),
    item: { id: h.id, agentId: h.agentId, accountId: '', account: h.account, calendarId: '', eventId: '', title: h.title, kind: h.kind, event: h.event, what: h.what, notify: h.notify, state: h.state, created: h.created, ...(h.holds?.length ? { holds: h.holds } : {}) },
    choices: ['approve', 'changes', 'decline']
  };
}
function commandItem(a: MemberAsk): MemberAsk {
  return {
    id: a.id, agentId: a.agentId, tool: a.tool, key: '', cwd: last(a.cwd), command: a.command, says: a.says, plain: a.plain, outside: a.outside, state: a.state, created: a.created,
    losses: a.losses?.map((l) => ({ ...l, ...(l.where ? { where: last(l.where) } : {}) }))
  };
}
/** A card as their board shows it. `asked` are the questions that wait for
 *  them; one that waits for someone else is not shown as theirs to answer. */
function cardView(c: Card, asked: Set<string>, all: boolean, sees: (id: string) => boolean): OfficeCard {
  const status = (['todo', 'doing', 'waiting', 'blocked', 'done'] as const).find((s) => s === c.status) ?? 'todo';
  const asks = (Array.isArray(c.humanQA) ? c.humanQA : []).flatMap((e, at) => {
    if (!e || typeof e.q !== 'string' || e.kind || e.foundation || e.hire || e.jobChange || (!all && suspectOf(e))) return [];
    if (!isAnswered(e) && !isWithdrawn(e) && !asked.has(`${c.id}#${at}`)) return [];
    const keep = Object.fromEntries(ASK_FIELDS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
    if (typeof keep.raisedBy !== 'string' || !sees(keep.raisedBy)) delete keep.raisedBy;
    return [{ ...keep, ...(suspectOf(e) ? suspectView(e) : {}), q: str(e.q, 20_000), at }];
  });
  return {
    id: c.id, title: cardText(str(c.title, 300) || c.id), about: str(c.description, 4000), agent: c.assignee ?? '', status, waitingOn: line(c.waitingOn, 200) || null, result: str(c.result, 6000) || null,
    at: str(c.closedAt, 40) || str(c.createdAt, 40), createdAt: str(c.createdAt, 40), priority: typeof c.priority === 'number' ? c.priority : 3,
    dependsOn: Array.isArray(c.dependsOn) ? c.dependsOn.filter((d): d is string => typeof d === 'string') : [], ...(isNextAt(c.nextAt) ? { nextAt: c.nextAt } : {}),
    ...(c.closedBy === 'owner' ? { closedBy: 'owner', closedReason: str(c.closedReason, 300) } : {}), asks
  };
}
/** Why it looks like a trick, the sender's words, who to check with and the
 *  record: a source only opens where the owner's card would open it. An email
 *  or a file is named: this person has no way into the office computer. */
function suspectView(e: Ask): Record<string, unknown> {
  const { items, searched } = sourcesOf(e);
  const opens = suspectLinks([e]);
  return {
    suspect: suspectOf(e),
    sources: [...items.map((s) => (s.kind === 'web' && opens?.(s.url) ? { label: s.label, url: s.url } : s.kind === 'named' ? { label: s.label, id: s.id } : { label: s.label })), ...searched.map((s) => ({ label: s.label, searched: true }))]
  };
}
/** Of a question on a card, what is shown: nothing else on it goes over. */
const ASK_FIELDS = ['a', 'askedAt', 'answeredAt', 'dismissedAt', 'dismissedReason', 'dismissedBy', 'raisedBy', 'options', 'parts', 'picked', 'partAnswers'];
/** A question's list with one answer added, by someone who is not the owner. */
export function withAnswer(qa: Ask[], index: number, words: string, by: string, at: string, picked?: number): Ask[] {
  return qa.map((e, i) => (i === index ? { ...withoutDetail(e), a: words, answeredAt: at, answeredBy: by, ...(picked !== undefined ? { picked } : {}) } : e));
}
