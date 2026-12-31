/**
 * A member's held asks (docs/designs/member-asks-to-run.md, owner 2026-12-21,
 * and plain-member-asks.md, 2026-12-22). Kept by the app in
 * its data folder, never a folder agents can write, so what runs is what the
 * owner allowed. The GitHub held store's pattern: hold, decide, run once.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { expireHeld, pruneHeld } from '../shared/github';
import {
  allowedMessage, commandText, declinedMessage, expiredMessage, keyText, noNeedMessage, saysText, type MemberAsk
} from '../shared/memberAsks';
import { SHELL_TOOLS, type Loss, type LossReading } from '../shared/lossList';

const NOTE_MAX = 2000;
/** The plain words check is asked this often at most, per card. */
const WORD_TRIES = 3;

export interface MemberAskDeps {
  path: string;
  /** A message to the member: the owner's answer (fromOwner) or the app's notice. */
  tell(agentId: string, msg: { act: 'inform' | 'request'; subject: string; body: string }, fromOwner: boolean): void;
  /** Needs you reads the list again. */
  changed(): void;
  /** A new card: the plain words check may fill its line. */
  filed?(ask: MemberAsk): void;
  /** The member-asked count (fixed words only). */
  count?(agentId: string, tool: string, outcome: 'asked' | 'allowed' | 'declined' | 'expired', losses?: readonly Loss[]): void;
  now?: () => number;
}

/** What the hook does with one call. */
export type AskVerdict = { kind: 'allow' } | { kind: 'held'; ask: MemberAsk; fresh: boolean }
  /** The owner's yes for the same command counts in this other folder. */
  | { kind: 'elsewhere'; cwd: string };

export interface AskedCall {
  agentId: string;
  tool: string;
  input: unknown;
  cwd: string;
  losses: readonly Loss[];
  /** It does the same from any folder: a yes for it is not tied to one. */
  anywhere?: boolean;
  /** The call's id, when the event carries one. */
  useId?: string;
}

/** A call the first check let through on the owner's yes, still running. */
interface Passed { key: string; agentId: string; askId: string; decided?: number }

export class MemberAskStore {
  private asks: MemberAsk[] = [];
  /** In memory only: after a restart a loss is simply held again. */
  private readonly passed = new Map<string, Passed>();
  /** Yes and folder pairs a member was already sent back over. In memory: after a restart it is told once more. */
  private readonly sentBack = new Set<string>();
  private loaded = false;
  constructor(private readonly deps: MemberAskDeps) {}

  private now(): number { return this.deps.now?.() ?? Date.now(); }

  private load(): void {
    if (this.loaded) return;
    try {
      const raw = JSON.parse(readFileSync(this.deps.path, 'utf8')) as { asks?: unknown };
      this.asks = Array.isArray(raw.asks) ? (raw.asks as MemberAsk[]).filter((a) => a && typeof a.id === 'string' && typeof a.key === 'string' && typeof a.agentId === 'string') : [];
    } catch { this.asks = []; }
    this.loaded = true;
  }

  /** Throws when the file can't be written: the hook then refuses (fail closed). */
  private save(): void {
    this.asks = pruneHeld(this.asks, this.now());
    const tmp = `${this.deps.path}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify({ asks: this.asks }, null, 2), { mode: 0o600 });
    renameSync(tmp, this.deps.path);
  }

  private expire(): MemberAsk[] {
    const was = new Map(this.asks.map((a) => [a.id, a.state]));
    const ids = expireHeld(this.asks, this.now());
    const gone = this.asks.filter((a) => ids.includes(a.id));
    for (const a of gone) {
      try { this.deps.tell(a.agentId, expiredMessage(a, was.get(a.id) === 'approved'), false); } catch { /* the card still goes */ }
      this.deps.count?.(a.agentId, a.tool, 'expired');
    }
    return gone;
  }

  /** Expire old ones and tell their members (called on a timer). */
  sweep(): void {
    this.load();
    if (!this.expire().length) return;
    this.save();
    this.deps.changed();
  }

  /** The cards waiting for the owner. */
  waiting(): MemberAsk[] {
    this.load();
    if (this.expire().length) { try { this.save(); } catch { /* next sweep */ } }
    return this.asks.filter((a) => a.state === 'waiting').map((a) => ({ ...a }));
  }

  private keyOf(c: AskedCall, cwd = c.anywhere ? '' : c.cwd): string {
    return createHash('sha256').update(keyText(c.agentId, cwd, c.tool, c.input)).digest('hex');
  }

  /** A yes for this same command that counts in another folder, named once per
   *  folder: a member that runs it here again means this one, and asks. */
  private elsewhere(c: AskedCall): MemberAsk | undefined {
    if (c.anywhere || !c.cwd) return undefined;
    const a = this.asks.filter((x) => x.state === 'approved' && !x.anywhere && x.cwd && x.cwd !== c.cwd && x.agentId === c.agentId && x.key === this.keyOf(c, x.cwd)).pop();
    const pair = a && `${a.id}\n${c.cwd}`;
    if (!pair || this.sentBack.has(pair)) return undefined;
    this.sentBack.add(pair);
    return a;
  }

  /**
   * One call that must have the owner's yes: run it on an unspent one (spent at
   * once, and given back when the call never ran), or hold it on a card (the
   * same card when that exact call already waits). A yes that counts in another
   * folder is kept, and the member is told where (issue 895).
   */
  answer(c: AskedCall): AskVerdict {
    this.load();
    this.expire();
    const key = this.keyOf(c);
    // An ask from before issue 895 keeps its folder in the key.
    const keys = [key, this.keyOf(c, c.cwd)];
    const mine = this.asks.filter((a) => a.agentId === c.agentId && keys.includes(a.key));
    const approved = mine.find((a) => a.state === 'approved');
    if (approved) {
      const decided = approved.decided;
      approved.state = 'used';
      approved.decided = this.now();
      try { this.save(); } catch (e) { approved.state = 'approved'; approved.decided = decided; throw e; }
      if (c.useId) this.passed.set(c.useId, { key, agentId: c.agentId, askId: approved.id, decided });
      return { kind: 'allow' };
    }
    const waiting = mine.find((a) => a.state === 'waiting');
    if (waiting) return { kind: 'held', ask: { ...waiting }, fresh: false };
    const there = this.elsewhere(c);
    if (there) return { kind: 'elsewhere', cwd: there.cwd };
    return { kind: 'held', ask: this.file(c, key), fresh: true };
  }

  private file(c: AskedCall, key: string): MemberAsk {
    const { agentId, tool, input, cwd } = c;
    const similar = this.similarTo(c);
    const ask: MemberAsk = {
      id: `ma-${this.now().toString(36)}-${randomBytes(3).toString('hex')}`,
      agentId, tool, key, cwd,
      command: commandText(tool, input),
      says: saysText(tool, input),
      outside: SHELL_TOOLS.has(tool) && (input as { dangerouslyDisableSandbox?: unknown } | undefined)?.dangerouslyDisableSandbox === true,
      ...(c.losses.length ? { losses: [...c.losses] } : {}),
      ...(c.anywhere ? { anywhere: true } : {}),
      ...(similar ? { similar: { command: similar.command, at: similar.decided ?? similar.created } } : {}),
      state: 'waiting',
      created: this.now()
    };
    this.asks.push(ask);
    try { this.save(); } catch (e) { this.asks = this.asks.filter((a) => a !== ask); throw e; }
    this.deps.count?.(agentId, tool, 'asked', c.losses);
    this.deps.changed();
    this.askWords(ask);
    return { ...ask };
  }

  /** An approved, unspent ask of this member in the same folder, for the same losses (2a). */
  private similarTo(c: AskedCall): MemberAsk | undefined {
    const kinds = (l?: readonly Loss[]): string => (l ?? []).map((x) => x.kind).join();
    const want = kinds(c.losses);
    return want ? this.asks.find((a) => a.agentId === c.agentId && a.cwd === c.cwd && a.state === 'approved' && kinds(a.losses) === want) : undefined;
  }

  /** Whether the first check already let this exact call through on the owner's yes. */
  hasPassed(c: AskedCall): boolean {
    const key = this.keyOf(c);
    return [...this.passed.values()].some((m) => m.key === key);
  }

  /** The call ran, whether it worked or not: the yes is used up. */
  callEnded(useId: string | undefined): void {
    if (useId) this.passed.delete(useId);
  }

  /** A batch is over: a call in it that never ran was refused by another check,
   *  so the owner's yes is still good. */
  batchEnded(useIds: readonly string[]): void {
    for (const id of useIds) {
      const m = this.passed.get(id);
      if (!m) continue;
      this.passed.delete(id);
      const a = this.asks.find((x) => x.id === m.askId);
      if (!a || a.state !== 'used') continue;
      a.state = 'approved';
      a.decided = m.decided;
      try { this.save(); } catch (e) { console.error('[asks] give back', e); }
    }
  }

  private askWords(a: MemberAsk): void {
    a.tries = (a.tries ?? 0) + 1;
    try { this.deps.filed?.({ ...a }); } catch { /* the card stands without plain words */ }
  }

  /** The service was busy or out of use: that ask was not one of its tries. */
  wordsLater(id: string): void {
    const a = this.asks.find((x) => x.id === id);
    if (a?.tries) a.tries--;
  }

  /** Cards still without their plain line try again, a few times at most (called on a timer). */
  retryWords(): void {
    this.load();
    for (const a of this.asks) if (a.state === 'waiting' && !a.plain && (a.tries ?? 0) < WORD_TRIES) this.askWords(a);
  }

  /**
   * Cards from before the short list (plain-member-asks.md, 4): one that turns
   * out to lose nothing leaves, and its member is told to run it. One that
   * can't be read in full stays, with its losses named.
   */
  recheck(read: (a: MemberAsk) => LossReading | null): void {
    this.load();
    const gone = new Set<string>();
    let changed = false;
    for (const a of this.asks) {
      if ((a.state !== 'waiting' && a.state !== 'approved') || a.outside || a.losses) continue;
      const r = read({ ...a });
      if (!r) continue;
      if (r.losses.length) { a.losses = r.losses; changed = true; continue; }
      if (r.unread) continue;
      try { if (a.state === 'waiting') this.deps.tell(a.agentId, noNeedMessage(a), false); } catch (e) { console.error('[asks] recheck', e); continue; }
      gone.add(a.id);
    }
    if (!gone.size && !changed) return;
    this.asks = this.asks.filter((a) => !gone.has(a.id));
    this.save();
    this.deps.changed();
  }

  /** The plain words check answered: the card shows its line. */
  setWords(id: string, plain: string): void {
    this.load();
    const a = this.asks.find((x) => x.id === id);
    if (!a || a.state !== 'waiting') return;
    a.plain = plain;
    this.save();
    this.deps.changed();
  }

  /** The owner's answer. "deny" may carry the owner's words. Returns false
   *  when the card is gone or decided. */
  decide(id: string, decision: 'allow' | 'deny', note?: string): boolean {
    this.load();
    this.expire();
    const a = this.asks.find((x) => x.id === id);
    if (!a || a.state !== 'waiting') return false;
    const n = typeof note === 'string' ? note.trim().slice(0, NOTE_MAX) : '';
    const before = this.asks.map((x) => ({ ...x }));
    a.state = decision === 'deny' ? 'declined' : 'approved';
    a.decided = this.now();
    if (n) a.note = n;
    // Not saved, not answered: the card stays.
    try { this.save(); } catch (e) { this.asks = before; throw e; }
    try {
      this.deps.tell(a.agentId, decision === 'deny' ? declinedMessage(a, n) : allowedMessage(a), true);
    } catch (e) { console.error('[asks] tell', e); }
    this.deps.count?.(a.agentId, a.tool, decision === 'deny' ? 'declined' : 'allowed', a.losses);
    this.deps.changed();
    return true;
  }

  /** The member was let go or replaced: its asks and cards go with it. */
  dropMember(agentId: string): void {
    this.load();
    const before = this.asks.length;
    this.asks = this.asks.filter((a) => a.agentId !== agentId);
    for (const [k, m] of this.passed) if (m.agentId === agentId) this.passed.delete(k);
    if (this.asks.length === before) return;
    this.save();
    this.deps.changed();
  }
}
