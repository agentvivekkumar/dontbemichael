/**
 * Send on approval (docs/designs/send-on-approval.md): the proposals an agent
 * put up for the owner, kept by the app in mail-proposals.json in the app's
 * data folder (never tasks.json, which agents write), so what goes out is what
 * the owner approved. The rules are in shared/mailProposals.ts.
 */
import type { ReplyPart } from '../shared/replyParts';
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import {
  addressKey,
  addressesIn,
  alsoWaiting,
  addSendRecord,
  approvedUnsent,
  blankProblem,
  groupTo,
  isGroup,
  keptPeople,
  recipientDomains,
  removedLastTime,
  splitGroup,
  GROUP_BODY_MAX,
  decisionMessage,
  describeEdits,
  fileProposal, sameTextWaiting,
  heldFileBytes,
  isWhatsApp,
  whatsappMemoryLine,
  whatsappMessage,
  whatsappWho,
  liveFileKeys,
  memoryLine,
  promiseMessage,
  pruneProposals,
  readPromises,
  sendingChangeMessage,
  sendingMemoryLine,
  standingMemoryLine,
  waitingProposals,
  STANDING_KIND_MAX,
  STANDING_SENDS_KEPT,
  type MailProposal,
  type ProposalContact,
  type ProposalDecision,
  type SendRecord,
  type StandingApproval
} from '../shared/mailProposals';
import { localDay } from '../shared/messageView';
import { blankHeld } from '../shared/outgoingSecrets';
import type { SendingMode } from '../shared/mailboxes';
import type { BirdErrorKind } from '../shared/whatsapp';
import type { PromisedSend, ProposalStore } from './mail';
import { emailLinkFor } from '../shared/emailLink';

export interface MailApprovalDeps {
  path: string;
  /** A hive message from the app (sender "mail"). Returns false when it could
   *  not go out (no hive), so nothing is recorded as told. */
  send(msg: { to: string; act: 'request' | 'inform'; subject: string; body: string; from?: 'whatsapp' }): boolean | void;
  /** A note for the agent's memory, with the Why the app built for it: the
   *  channel, an id and the date, never email text (memory evidence, D6). */
  remember(agentId: string, line: string, why: string): void;
  /** A toast titled with Michael's name (only Michael notifies). */
  toast(body: string): void;
  agentName(id: string): string;
  godId(): string;
  /** The Ask me board reads the list again. */
  changed(): void;
  /** Whether the agent could send this proposal's email now (its access and
   *  grant). Absent: assumed, as before. The late sweep skips one that can't,
   *  so Michael is never sent on a dead errand (OV6). */
  canSend?: (agentId: string, mailbox: string, proposalId: string) => boolean;
  /** Every owner decision and withdrawal, for Pulse's kept as is (E2). No
   *  subject or body: the member, the decision and whether it was edited. */
  onDecision?: (agentId: string, decision: 'approve' | 'approve-edited' | 'changes' | 'decline' | 'cancelled') => void;
  /** After every save: the file copy keys still needed (agent-attach-files.md),
   *  so the copies of an email that left waiting or approved, whatever the
   *  move, are deleted in this one place. */
  filesLive?: (keys: string[]) => void;
  /** A line in the office log (ids and counts only, D14). */
  audit?: (entry: Record<string, unknown>) => void;
  now?: () => number;
}

/** A Send only grant on pause (S3, D10): since when, and whether Michael was told. */
export interface PausedNotice { since: number; told: boolean }

/** Michael hears about a paused grant once it has lasted this long, so the
 *  app's launch (members respawning) and a hire in flight never set it off (EV1). */
export const PAUSE_NOTICE_MS = 5 * 60 * 1000;

interface StoreFile {
  proposals: MailProposal[];
  standing: StandingApproval[];
  sends: SendRecord[];
  paused: Record<string, PausedNotice>;
}

const SUBJECT_MAX = 500;
/** WhatsApp's limit for one text message. */
const WHATSAPP_TEXT_MAX = 4096;
const BODY_MAX = 200_000;
const NOTE_MAX = 2000;
const STORE_UNREADABLE =
  'The saved mail approvals file could not be read, so nothing was saved over it. Try again; if it keeps failing, the file needs repair.';

/** The email with every value that needs the owner's yes taken out, for a
 *  message, a note or a reminder. */
const unheld = (p: MailProposal): MailProposal => ({ ...p, subject: blankHeld(p.subject), body: blankHeld(p.body) });

export class MailApprovals implements ProposalStore {
  /** The file as last read or written, with its size and time stamp then. */
  private cache: { mtimeMs: number; size: number; store: StoreFile } | null = null;

  constructor(private deps: MailApprovalDeps) {}

  private now(): number { return this.deps.now?.() ?? Date.now(); }

  private empty(): StoreFile {
    return { proposals: [], standing: [], sends: [], paused: {} };
  }

  private coerceStore(v: unknown): StoreFile | null {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const raw = v as Record<string, unknown>;
    const ok = <T extends { id?: unknown }>(a: unknown): T[] => (Array.isArray(a) ? (a as T[]).filter((x) => x && typeof x.id === 'string') : []);
    const sends = Array.isArray(raw.sends) ? (raw.sends as unknown[]).filter((r): r is SendRecord => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
      const rec = r as Record<string, unknown>;
      return typeof rec.agentId === 'string'
        && typeof rec.mailbox === 'string'
        && typeof rec.messageId === 'string'
        && Array.isArray(rec.references)
        && rec.references.every((ref) => typeof ref === 'string')
        && typeof rec.to === 'string'
        && typeof rec.subject === 'string'
        && typeof rec.sentAt === 'number'
        && Number.isFinite(rec.sentAt)
        && Number.isFinite(new Date(rec.sentAt).getTime());
    }) : [];
    // A damaged notice is dropped, so pausedDue starts that pause's wait again.
    const paused: Record<string, PausedNotice> = {};
    if (raw.paused && typeof raw.paused === 'object' && !Array.isArray(raw.paused)) {
      const now = this.now();
      for (const [key, n] of Object.entries(raw.paused as Record<string, unknown>)) {
        if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
        const { since, told } = n as Record<string, unknown>;
        if (typeof since === 'number' && Number.isFinite(since) && since <= now && typeof told === 'boolean') paused[key] = { since, told };
      }
    }
    return { ...raw, proposals: ok<MailProposal>(raw.proposals), standing: ok<StandingApproval>(raw.standing), sends, paused };
  }

  private stamp(): { mtimeMs: number; size: number } | null {
    try {
      const s = statSync(this.deps.path);
      return { mtimeMs: s.mtimeMs, size: s.size };
    } catch { return null; }
  }

  /** The store, from memory until the file changes on disk. Null when the
   *  file is there but can't be read. */
  private current(): StoreFile | null {
    const st = this.stamp();
    if (!st) { this.cache = null; return this.empty(); }
    if (this.cache && this.cache.mtimeMs === st.mtimeMs && this.cache.size === st.size) return this.cache.store;
    let store: StoreFile | null = null;
    try { store = this.coerceStore(JSON.parse(readFileSync(this.deps.path, 'utf8'))); } catch { /* unreadable */ }
    this.cache = store ? { ...st, store } : null;
    return store;
  }

  private load(): StoreFile { return this.current() ?? this.empty(); }

  private loadForWrite(): StoreFile {
    const store = this.current();
    if (!store) throw new Error(STORE_UNREADABLE);
    return store;
  }

  /** Writes the parts given and keeps every other part as it is (EV3: a save
   *  that knew only proposals and standing wiped the rest). */
  private save(next: Partial<StoreFile>): void {
    const cur = this.loadForWrite();
    const data = { ...cur, ...next, proposals: pruneProposals(next.proposals ?? cur.proposals, this.now()) };
    const tmp = `${this.deps.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    renameSync(tmp, this.deps.path);
    const st = this.stamp();
    this.cache = st ? { ...st, store: data } : null;
    if (next.proposals) {
      try { this.deps.filesLive?.(liveFileKeys(data.proposals)); } catch (e) { console.error('[mail] outgoing copies sweep:', e); }
    }
    // Paused-grant notices are only Michael's bookkeeping; nothing on screen shows them.
    if (next.proposals || next.standing || next.sends) {
      try { this.deps.changed(); } catch { /* window gone */ }
    }
  }

  private read(): MailProposal[] { return this.load().proposals; }
  private write(list: MailProposal[]): void { this.save({ proposals: list }); }
  private today(): string { return localDay(new Date(this.now()).toISOString()); }

  /** Standing approvals still in force, for one agent or all. */
  standing(agentId?: string): StandingApproval[] {
    return this.load().standing.filter((r) => !r.revokedAt && (!agentId || r.agentId === agentId));
  }

  getStanding(id: string): StandingApproval | undefined { return this.load().standing.find((r) => r.id === id); }

  /** One email sent under a standing approval, kept for the owner to look over. */
  recordStandingSend(id: string, email: { to: string; subject: string }): void {
    const all = this.load().standing;
    this.save({ standing: all.map((r) => (r.id === id ? { ...r, sends: [...(r.sends ?? []), { at: this.now(), to: email.to.slice(0, 200), subject: email.subject.slice(0, 200) }].slice(-STANDING_SENDS_KEPT) } : r)) });
  }

  /** The owner revoked it on the Access tab: the agent is told and remembers. */
  revokeStanding(id: string): { ok: true } | { ok: false; error: string } {
    const all = this.load().standing;
    const rule = all.find((r) => r.id === id);
    if (!rule || rule.revokedAt) return { ok: false, error: 'not found' };
    const revoked = { ...rule, revokedAt: this.now() };
    this.save({ standing: all.map((r) => (r.id === id ? revoked : r)) });
    try {
      this.deps.send({ to: rule.agentId, act: 'inform', subject: 'Standing approval revoked', body: `The owner revoked your standing approval "${rule.kind}". Propose these emails for approval again.` });
    } catch (e) { console.error('[mail] revoke message:', e); }
    try { this.deps.remember(rule.agentId, standingMemoryLine(revoked, false, this.today()), `you revoked standing approval ${rule.id} on the Access tab, ${this.today()}`); } catch { /* the revoke stands */ }
    return { ok: true };
  }

  /** Withdraws waiting and approved proposals: one id, or every one of an
   *  agent's from a mailbox. The agent hears once, with the reason. */
  cancel(match: { id: string } | { agentId: string; mailbox: string }, reason: string): number {
    // An email being sent is withdrawn too: its send checks again just before
    // the server and stops (once it reached the server it stays sent).
    const gone = this.withdraw(match, reason, (p) => p.state === 'waiting' || p.state === 'approved' || p.state === 'sending');
    if (!gone.length) return 0;
    const agentId = gone[0].agentId;
    const lines = gone.map(unheld).map((p) => `"${p.subject.slice(0, 80)}" to ${groupTo(p)} (${p.id})`).join('\n');
    try {
      this.deps.send({ to: agentId, act: 'inform', subject: gone.length === 1 ? 'Email withdrawn' : `${gone.length} emails withdrawn`, body: `Not sent, and not to be sent another way: ${reason}\n${lines}` });
    } catch (e) { console.error('[mail] cancel message:', e); }
    return gone.length;
  }

  /** Marks the matching emails cancelled with a reason; returns them. */
  private withdraw(match: { id: string } | { agentId: string; mailbox: string }, reason: string, open: (p: MailProposal) => boolean): MailProposal[] {
    const list = this.read();
    const gone = list.filter((p) => open(p) && ('id' in match ? p.id === match.id : p.agentId === match.agentId && p.mailbox === match.mailbox));
    if (!gone.length) return [];
    const ids = new Set(gone.map((p) => p.id));
    this.write(list.map((p) => (ids.has(p.id) ? { ...p, state: 'cancelled' as const, decidedAt: this.now(), cancelReason: reason } : p)));
    // A group's emails withdrawn together count as one decision in Pulse.
    const counted = new Set<string>();
    for (const p of gone) {
      const key = p.group ?? p.id;
      if (counted.has(key)) continue;
      counted.add(key);
      try { this.deps.onDecision?.(p.agentId, 'cancelled'); } catch { /* best-effort */ }
    }
    return gone;
  }

  /**
   * The owner changed a member's Sending on a mailbox it keeps (owner,
   * 2026-10-09). The member is told and its memory notes get the new rule, so
   * an older note to propose no longer wins. Can send takes its waiting emails
   * off Ask me and hands them back to send itself, except one held for what it
   * holds, which is the owner's to decide in every mode; approved ones stay, and it
   * may still send them by id. Draft only is withdrawn by `cancel` first.
   * `handBack` false (a paused grant, which can't send) keeps them on Ask me.
   */
  sendingChanged(agentId: string, mailbox: string, address: string, sending: SendingMode, handBack = true): void {
    const handedBack = sending === 'send' && handBack
      ? this.withdraw({ agentId, mailbox }, `The owner set you to Can send from ${address}, so it is yours to send.`, (p) => p.state === 'waiting' && !p.holds?.length)
      : [];
    try { this.deps.send({ to: agentId, ...sendingChangeMessage(address, sending, handedBack) }); } catch (e) { console.error('[mail] sending change message:', e); }
    try { this.deps.remember(agentId, sendingMemoryLine(address, sending, this.today()), `you changed Sending for mailbox ${mailbox}, ${this.today()}`); } catch { /* the change stands */ }
  }

  /**
   * Waiting emails from a mailbox their member sends from on Can send, which
   * puts nothing on Ask me: handed back with the same notice as a switch, so
   * an office whose cards came before this rule ends up the same (owner,
   * 2026-10-09). `canSend` gives the mailbox's address, or null when the
   * member does not send from it on Can send. Run at launch.
   */
  handBackCanSend(canSend: (agentId: string, mailbox: string) => string | null): number {
    const groups = new Map<string, MailProposal>();
    for (const p of this.waiting().filter((x) => !x.holds?.length)) groups.set(`${p.agentId}\u0000${p.mailbox}`, p);
    let n = 0;
    for (const p of groups.values()) {
      const address = canSend(p.agentId, p.mailbox);
      if (address === null) continue;
      this.sendingChanged(p.agentId, p.mailbox, address, 'send');
      n++;
    }
    return n;
  }

  /**
   * A member lost a mailbox (its Send only grant ended, the mailbox moved or was
   * removed, or its email was turned off): its waiting and approved emails from
   * there are withdrawn and its standing approvals there revoked (D13, ship D3).
   * Up to two messages: one for the emails, one for the approvals, each revoked
   * approval with its memory note.
   */
  endGrant(agentId: string, mailbox: string, reason: string): void {
    this.cancel({ agentId, mailbox }, reason);
    const all = this.load().standing;
    const ending = all.filter((r) => r.agentId === agentId && r.mailbox === mailbox && !r.revokedAt);
    if (!ending.length) return;
    const at = this.now();
    const ids = new Set(ending.map((r) => r.id));
    this.save({ standing: all.map((r) => (ids.has(r.id) ? { ...r, revokedAt: at } : r)) });
    try {
      this.deps.send({ to: agentId, act: 'inform', subject: ending.length === 1 ? 'Standing approval revoked' : 'Standing approvals revoked', body: `${reason} So the owner's standing approvals from there are revoked: ${ending.map((r) => `"${r.kind}"`).join(', ')}.` });
    } catch (e) { console.error('[mail] revoke message:', e); }
    for (const r of ending) {
      try { this.deps.remember(agentId, standingMemoryLine({ ...r, revokedAt: at }, false, this.today()), `standing approval ${r.id} ended with its mailbox, ${this.today()}`); } catch { /* the revoke stands */ }
    }
  }

  /** Keeps a send made under a Send only grant (E1b). */
  recordSend(rec: SendRecord): void {
    this.save({ sends: addSendRecord(this.load().sends, rec) });
  }

  /** The member's own send from a mailbox with this Message-ID. */
  sendRecord(agentId: string, mailbox: string, messageId: string): SendRecord | undefined {
    const id = messageId.trim();
    return this.load().sends.find((r) => r.agentId === agentId && r.mailbox === mailbox && r.messageId === id);
  }

  /** The member's latest sends from a mailbox, newest first. */
  recentSends(agentId: string, mailbox: string, limit = 20): SendRecord[] {
    return this.load().sends.filter((r) => r.agentId === agentId && r.mailbox === mailbox).slice(-limit).reverse();
  }

  /**
   * The grants paused now, by `agent:mailbox`. Returns the ones whose pause
   * has lasted PAUSE_NOTICE_MS and that Michael has not heard about, marking
   * them told; a grant no longer paused is forgotten, so a later pause is told
   * again (D10: Michael is told once per pause).
   */
  pausedDue(pausedNow: string[]): string[] {
    const now = this.now();
    const cur = this.load().paused;
    const next: Record<string, PausedNotice> = {};
    const due: string[] = [];
    for (const key of pausedNow) {
      const prior = cur[key] ?? { since: now, told: false };
      const tell = !prior.told && now - prior.since >= PAUSE_NOTICE_MS;
      if (tell) due.push(key);
      next[key] = { since: prior.since, told: prior.told || tell };
    }
    const same = Object.keys(next).length === Object.keys(cur).length && Object.entries(next).every(([k, v]) => cur[k]?.since === v.since && cur[k]?.told === v.told);
    if (!same) this.save({ paused: next });
    return due;
  }

  /** The proposals waiting for the owner, for Ask me. */
  waiting(): MailProposal[] { return waitingProposals(this.read()); }

  get(id: string): MailProposal | undefined { return this.read().find((p) => p.id === id); }

  /** The emails a group was split into, in order. */
  children(groupId: string): MailProposal[] { return this.read().filter((p) => p.group === groupId); }

  /** Bytes of file copies this member holds for emails not yet sent. */
  heldFileBytes(agentId: string): number { return heldFileBytes(this.read(), agentId); }

  /** The copy keys still needed, for the sweep at start. Null when the store
   *  can't be read: then nothing is known to be dead, and nothing is swept. */
  liveFileKeys(): string[] | null {
    const store = this.current();
    return store ? liveFileKeys(store.proposals) : null;
  }

  file(p: Omit<MailProposal, 'id' | 'createdAt' | 'state'>, replaces?: readonly string[]): MailProposal & { replacedAll?: string[]; leftOff?: string[]; also?: string[] } {
    const list = this.read();
    const draft: MailProposal = { ...p, id: `mp_${this.now().toString(36)}_${randomBytes(3).toString('hex')}`, createdAt: this.now(), state: 'waiting' };
    // People the owner took off this member's last group come back marked (OV3).
    if (isGroup(draft)) {
      const again = removedLastTime(list, draft);
      if (again.length) draft.removedBefore = again;
    }
    const next = fileProposal(list, draft, replaces);
    // The card it replaced (same email still waiting), so the agent is told
    // its earlier id no longer works.
    const gone = list.filter((x) => x.state === 'waiting' && !next.some((y) => y.id === x.id));
    const proposal: MailProposal = gone.length ? { ...draft, replaces: gone[0].id } : draft;
    this.write(next.map((x) => (x.id === draft.id ? proposal : x)));
    const to = (x: Pick<MailProposal, 'people' | 'to'>): string[] => (isGroup(x) ? x.people!.map((y) => y.email) : addressesIn(x.to));
    const on = new Set(to(p).map(addressKey));
    const leftOff = [...new Set(gone.flatMap(to).filter((a) => !on.has(addressKey(a))))];
    const also = isGroup(draft) ? alsoWaiting(next, draft).map((x) => x.id) : [];
    this.deps.toast(isGroup(p)
      ? `${this.deps.agentName(p.agentId)} has an email to ${p.people!.length} people for you to approve in ASK ME.`
      : `${this.deps.agentName(p.agentId)} has an email for you to approve in ASK ME.`);
    return { ...proposal, ...(gone.length > 1 ? { replacedAll: gone.map((x) => x.id) } : {}), ...(leftOff.length ? { leftOff } : {}), ...(also.length ? { also } : {}) };
  }

  /** The member's waiting email this one is a copy of, for somebody else. */
  sameText(p: Pick<MailProposal, 'agentId' | 'mailbox' | 'to' | 'subject' | 'body'> & Partial<MailProposal>): MailProposal | null {
    return sameTextWaiting(this.read(), { ...p, id: '', createdAt: 0, state: 'waiting' });
  }

  /** Before an approved email goes out: throws when it can't be recorded, so
   *  nothing is sent that a restart could send again (Codex P1). */
  markSending(id: string): void {
    this.write(this.read().map((p) => (p.id === id && p.state === 'approved' ? { ...p, state: 'sending' as const } : p)));
    if (this.get(id)?.state !== 'sending') throw new Error('not recorded');
  }

  /** The send failed: the email is approved and can be sent again. */
  unmarkSending(id: string): void {
    this.write(this.read().map((p) => (p.id === id && p.state === 'sending' ? { ...p, state: 'approved' as const } : p)));
  }

  /** What a sent email promised goes to Michael as one request, so each
   *  promise becomes a card he keeps until the follow up is sent. */
  promised(sent: PromisedSend): boolean {
    const promises = readPromises(sent.promises);
    if (!promises.length) return true;
    const link = sent.messageId ? emailLinkFor(sent.mailbox, { from: `To ${sent.to.split(',')[0].trim()}`, date: new Date(this.now()).toISOString(), messageId: sent.messageId }) : null;
    const msg = promiseMessage({ member: this.deps.agentName(sent.agentId), memberId: sent.agentId, to: sent.to, subject: blankHeld(sent.subject), body: blankHeld(sent.body), link, promises: promises.map(blankHeld), sentAt: this.now() });
    if (this.deps.send({ to: this.deps.godId(), ...msg }) !== false) return true;
    console.error('[mail] promises not filed: no hive');
    return false;
  }

  markSent(id: string, messageId: string): void {
    this.write(this.read().map((p) => (p.id === id ? { ...p, state: 'sent' as const, sentAt: this.now(), messageId } : p)));
  }

  /**
   * The owner's decision on Ask me. Approve keeps the subject and body as the
   * owner left them; the agent is told, and anything the owner changed or
   * said goes into its memory notes so it learns their way of writing.
   */
  decide(id: string, decision: ProposalDecision, edit: { subject?: unknown; body?: unknown; files?: unknown; people?: unknown }, rawNote: unknown, rawStanding?: unknown): { ok: true } | { ok: false; error: string } {
    const list = this.read();
    const p = list.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'not found' };
    if (p.state !== 'waiting') return { ok: false, error: 'already decided' };
    if (isWhatsApp(p)) return decision === 'approve' ? { ok: false, error: 'use send or copy' } : this.decideWhatsApp(p, decision, edit.body, rawNote);
    const note = typeof rawNote === 'string' ? rawNote.trim().slice(0, NOTE_MAX) : '';
    if (decision === 'changes' && !note) return { ok: false, error: 'note needed' };
    // An edit the owner emptied is refused, never quietly replaced by the
    // agent's draft; a field left out keeps the draft.
    if (decision === 'approve' && ((typeof edit.subject === 'string' && !edit.subject.trim()) || (typeof edit.body === 'string' && !edit.body.trim()))) {
      return { ok: false, error: 'subject and body needed' };
    }
    const subject = typeof edit.subject === 'string' && edit.subject.trim() ? edit.subject.slice(0, SUBJECT_MAX) : p.subject;
    const body = typeof edit.body === 'string' && edit.body.trim() ? edit.body.slice(0, BODY_MAX) : p.body;
    // Approve and Ask for changes both keep what the owner edited on the
    // card: with changes, the member starts its new version from it.
    const edits = decision !== 'decline' ? describeEdits({ subject: p.subject, body: p.body }, { subject, body }) : '';
    // A field the owner cleared before Ask for changes is said so, never
    // passed off as the draft kept word for word (pre-landing review).
    const cleared = decision === 'changes'
      ? (['subject', 'body'] as const).filter((k) => typeof edit[k] === 'string' && !(edit[k] as string).trim())
      : [];
    // The files the owner left on the card, by position; any other list is
    // refused rather than read generously.
    const items = p.files?.items ?? [];
    let keptFiles: number[] | undefined;
    if (decision !== 'decline' && edit.files !== undefined && items.length) {
      const raw = edit.files;
      if (!Array.isArray(raw) || raw.some((n) => !Number.isInteger(n) || n < 0 || n >= items.length) || new Set(raw).size !== raw.length) {
        return { ok: false, error: 'files not understood' };
      }
      if (raw.length < items.length) keptFiles = [...(raw as number[])].sort((a, b) => a - b);
    }
    const removed = keptFiles ? items.filter((_, i) => !keptFiles!.includes(i)).map((f) => f.name) : [];
    if (isGroup(p)) return this.decideGroup(list, p, decision, { subject, body, keptFiles, removed, edits, cleared, note, rawPeople: edit.people });
    // The owner ticked the agent's offer: this kind goes out without asking
    // from now on, in the words the owner left on the card.
    const kind = decision === 'approve' && typeof rawStanding === 'string' ? rawStanding.replace(/\s+/g, ' ').trim().slice(0, STANDING_KIND_MAX) : '';
    const standing: StandingApproval | undefined = kind
      ? { id: `sa_${this.now().toString(36)}_${randomBytes(3).toString('hex')}`, agentId: p.agentId, mailbox: p.mailbox, kind, createdAt: this.now(), fromProposal: p.id, sends: [] }
      : undefined;
    const next: MailProposal = {
      ...p,
      state: decision === 'approve' ? 'approved' : decision === 'changes' ? 'changes' : 'declined',
      decidedAt: this.now(),
      ...(decision === 'approve' ? { approved: { subject, body, ...(keptFiles ? { files: keptFiles } : {}) } } : {}),
      ...(note ? { note } : {}),
      ...(standing ? { standingId: standing.id } : {})
    };
    this.save({ proposals: list.map((x) => (x.id === id ? next : x)), ...(standing ? { standing: [...this.load().standing, standing] } : {}) });
    const told = this.told(p, { subject, body }, edits);
    const msg = decisionMessage(told.p, decision, told.edits, note, standing, removed, edits || cleared.length ? { ...told.after, cleared } : undefined);
    try { this.deps.send({ to: p.agentId, ...msg }); } catch (e) { console.error('[mail] approval message:', e); }
    try { this.deps.onDecision?.(p.agentId, decision === 'approve' ? (edits ? 'approve-edited' : 'approve') : decision === 'changes' ? 'changes' : 'decline'); } catch { /* best-effort */ }
    const line = memoryLine(told.p, decision, told.edits, blankHeld(note), this.today(), cleared);
    if (line) { try { this.deps.remember(p.agentId, line, `you decided proposal ${p.id} on Needs you, ${this.today()}`); } catch { /* the decision stands */ } }
    if (standing) { try { this.deps.remember(p.agentId, standingMemoryLine(standing, true, this.today()), `you granted standing approval ${standing.id} on Needs you, ${this.today()}`); } catch { /* the approval stands */ } }
    return { ok: true };
  }

  /** The email and the owner's edits as the member's message and memory may say
   *  them: with no password, card, ID or code in them (outgoing-secrets.md).
   *  What goes out is still the version the owner approved. */
  private told(p: MailProposal, after: { subject: string; body: string }, edits: string): { p: MailProposal; after: { subject: string; body: string }; edits: string } {
    const clean = unheld(p);
    const left = { subject: blankHeld(after.subject), body: blankHeld(after.body) };
    return { p: clean, after: left, edits: edits && (describeEdits({ subject: clean.subject, body: clean.body }, left) || 'They changed a part the app leaves out of messages and notes.') };
  }

  /**
   * The owner's decision on a group email (one-approval-many-recipients.md).
   * Approve splits it into one approved email per person left on the card,
   * in the same save as the group's own change, so an app that stops between
   * never leaves half a group (S1). The people come from the group as the
   * member proposed it, by position only (OV1). Never a standing approval.
   */
  private decideGroup(
    list: MailProposal[], p: MailProposal, decision: ProposalDecision,
    d: { subject: string; body: string; keptFiles?: number[]; removed: string[]; edits: string; cleared: ('subject' | 'body')[]; note: string; rawPeople: unknown }
  ): { ok: true } | { ok: false; error: string } {
    const people = p.people ?? [];
    const keep = decision === 'decline' ? people.map((_, i) => i) : keptPeople(d.rawPeople, people.length);
    if (!keep) return { ok: false, error: 'people not understood' };
    const gone = people.filter((_, i) => !keep.includes(i));
    let children: MailProposal[] = [];
    let next: MailProposal;
    if (decision === 'approve') {
      if (d.body.length > GROUP_BODY_MAX) return { ok: false, error: 'body too long' };
      const blank = blankProblem([d.subject, d.body, ...(p.promises ?? [])], keep.map((i) => people[i]));
      if (blank) return { ok: false, error: blank };
      const approved = { subject: d.subject, body: d.body, ...(d.keptFiles ? { files: d.keptFiles } : {}) };
      children = splitGroup(p, keep, approved, this.now(), () => `mp_${this.now().toString(36)}_${randomBytes(3).toString('hex')}`);
      next = { ...p, state: 'split', decidedAt: this.now(), approved: { ...approved, people: keep }, children: children.map((c) => c.id), ...(d.note ? { note: d.note } : {}) };
    } else {
      next = {
        ...p, state: decision === 'changes' ? 'changes' : 'declined', decidedAt: this.now(),
        ...(d.note ? { note: d.note } : {}),
        ...(decision === 'changes' && gone.length ? { removedPeople: gone.map((x) => x.email) } : {})
      };
    }
    this.save({ proposals: [...list.map((x) => (x.id === p.id ? next : x)), ...children] });
    if (children.length) { try { this.deps.audit?.({ kind: 'mail-group-split', agentId: p.agentId, mailbox: p.mailbox, group: p.id, count: children.length }); } catch { /* the split stands */ } }
    const told = this.told(p, d, d.edits);
    const edited = d.edits || d.cleared.length ? { ...told.after, cleared: d.cleared } : undefined;
    const msg = decisionMessage(told.p, decision, told.edits, d.note, undefined, d.removed, edited, { children, removedPeople: decision === 'decline' ? [] : gone });
    try { this.deps.send({ to: p.agentId, ...msg }); } catch (e) { console.error('[mail] approval message:', e); }
    try { this.deps.onDecision?.(p.agentId, decision === 'approve' ? (d.edits ? 'approve-edited' : 'approve') : decision === 'changes' ? 'changes' : 'decline'); } catch { /* best-effort */ }
    const line = memoryLine(told.p, decision, told.edits, blankHeld(d.note), this.today(), d.cleared);
    // Who the owner took off, as a count and domains only (D6).
    const off = gone.length && decision !== 'decline' ? ` They took ${gone.length} ${gone.length === 1 ? 'person' : 'people'} off (${recipientDomains(gone.map((x) => x.email).join(','))}).` : '';
    if (line) { try { this.deps.remember(p.agentId, off ? `${line.replace(/\n$/, '')}${off}\n` : line, `you decided proposal ${p.id} on Needs you, ${this.today()}`); } catch { /* the decision stands */ } }
    return { ok: true };
  }

  // ── WhatsApp suggestions (docs/designs/whatsapp-channel.md) ─────────────

  /** A member's suggested WhatsApp reply, on Needs you. One waiting per chat:
   *  a new one replaces it. */
  fileWhatsApp(input: { agentId: string; contact: string; name: string | null; text: string; why?: string; lastInboundAt: number | null; parts?: ReplyPart[]; partsUnchecked?: boolean }): MailProposal {
    const contact: ProposalContact = { key: input.contact, ...(input.contact.startsWith('bsuid:') ? {} : { phone: input.contact }), ...(input.name ? { name: input.name } : {}) };
    const list = this.read();
    const draft: MailProposal = {
      id: `wp_${this.now().toString(36)}_${randomBytes(3).toString('hex')}`,
      agentId: input.agentId, mailbox: 'whatsapp', to: input.contact, subject: '', body: input.text.slice(0, WHATSAPP_TEXT_MAX),
      createdAt: this.now(), state: 'waiting', channel: 'whatsapp', contact,
      ...(input.why ? { why: input.why } : {}),
      ...(input.lastInboundAt !== null ? { lastInboundAt: input.lastInboundAt } : {}),
      ...(input.parts?.length ? { parts: input.parts } : {}),
      ...(input.partsUnchecked ? { partsUnchecked: true } : {})
    };
    const next = fileProposal(list, draft);
    const replaced = list.find((x) => x.state === 'waiting' && !next.some((y) => y.id === x.id));
    const proposal: MailProposal = replaced ? { ...draft, replaces: replaced.id } : draft;
    this.write(next.map((x) => (x.id === draft.id ? proposal : x)));
    this.deps.toast(`${this.deps.agentName(input.agentId)} has a WhatsApp reply for you in ASK ME.`);
    return proposal;
  }

  /**
   * The owner chose Send or Copy to WhatsApp on a waiting card. The text as
   * the owner left it is kept; Send moves to sending (the app then sends it
   * through Bird), Copy to handed (the app copies it and opens the chat; it is
   * sent when the owner's reply shows up).
   */
  takeWhatsApp(id: string, how: 'send' | 'copy', rawBody: unknown): { ok: true; proposal: MailProposal } | { ok: false; error: string } {
    const list = this.read();
    const p = list.find((x) => x.id === id);
    if (!p || !isWhatsApp(p)) return { ok: false, error: 'not found' };
    if (p.state !== 'waiting') return { ok: false, error: 'already decided' };
    if (typeof rawBody === 'string' && !rawBody.trim()) return { ok: false, error: 'text needed' };
    const body = typeof rawBody === 'string' ? rawBody.slice(0, WHATSAPP_TEXT_MAX) : (p.approved?.body ?? p.body);
    const next: MailProposal = { ...p, state: how === 'send' ? 'sending' : 'handed', decidedAt: this.now(), approved: { subject: '', body } };
    delete next.sendError;
    delete next.sendErrorKind;
    this.write(list.map((x) => (x.id === id ? next : x)));
    if (this.get(id)?.state !== next.state) return { ok: false, error: 'not recorded' };
    return { ok: true, proposal: next };
  }

  /** Bird took the reply: it is sent from the office. The member hears, and learns the owner's edits. */
  whatsappSent(id: string, messageId: string): void {
    const p = this.get(id);
    if (!p || !isWhatsApp(p) || p.state !== 'sending') return;
    this.write(this.read().map((x) => (x.id === id ? { ...x, state: 'sent' as const, sentAt: this.now(), messageId, sentVia: 'office' as const } : x)));
    this.toldSent(p, 'sent-office');
  }

  /** Bird did not take it: back on the card with why and its kind (a balance
   *  refusal offers Add funds in Bird), the owner's text kept. */
  whatsappSendFailed(id: string, words: string, kind?: BirdErrorKind): void {
    this.write(this.read().map((x) => {
      if (x.id !== id || x.state !== 'sending') return x;
      const next: MailProposal = { ...x, state: 'waiting' as const, sendError: words.slice(0, 300) };
      if (kind) next.sendErrorKind = kind; else delete next.sendErrorKind;
      return next;
    }));
  }

  /**
   * The owner wrote to a contact from the phone (an echo Bird reported at
   * `at`). A copied reply is now sent; a card still waiting is closed, since
   * the owner answered without it. Returns how many cards it closed.
   */
  whatsappEcho(contact: string, at: number): number {
    const list = this.read();
    const hit = list.filter((p) => isWhatsApp(p) && p.to === contact && (p.state === 'handed' || p.state === 'waiting') && at >= p.createdAt);
    if (!hit.length) return 0;
    const ids = new Set(hit.map((p) => p.id));
    this.write(list.map((p) => (ids.has(p.id) ? { ...p, state: 'sent' as const, sentAt: at, sentVia: 'phone' as const, ...(p.state === 'waiting' ? { decidedAt: at } : {}) } : p)));
    for (const p of hit) {
      if (p.state === 'handed') this.toldSent(p, 'sent-phone');
      else {
        try { this.deps.send({ to: p.agentId, from: 'whatsapp', ...whatsappMessage(p, 'answered-phone') }); } catch (e) { console.error('[whatsapp] answered message:', e); }
        try { this.deps.onDecision?.(p.agentId, 'cancelled'); } catch { /* best-effort */ }
      }
    }
    return hit.length;
  }

  /** WhatsApp was removed (every member) or one member lost it: their open
   *  suggestions are withdrawn and each hears once. */
  cancelWhatsApp(reason: string, agentId?: string): number {
    const list = this.read();
    // A reply being sent finishes as sent or back on the card; only waiting ones go.
    const open = list.filter((p) => isWhatsApp(p) && p.state === 'waiting' && (!agentId || p.agentId === agentId));
    if (!open.length) return 0;
    const ids = new Set(open.map((p) => p.id));
    this.write(list.map((p) => (ids.has(p.id) ? { ...p, state: 'cancelled' as const, decidedAt: this.now(), cancelReason: reason } : p)));
    for (const agentId of new Set(open.map((p) => p.agentId))) {
      const mine = open.filter((p) => p.agentId === agentId);
      try { this.deps.send({ to: agentId, from: 'whatsapp', act: 'inform', subject: mine.length === 1 ? 'WhatsApp reply withdrawn' : `${mine.length} WhatsApp replies withdrawn`, body: `Not sent, and not to be sent another way: ${reason}\n${mine.map((p) => `${whatsappWho(p.contact)} (${p.id})`).join('\n')}` }); } catch (e) { console.error('[whatsapp] cancel message:', e); }
    }
    return open.length;
  }

  private toldSent(p: MailProposal, outcome: 'sent-office' | 'sent-phone'): void {
    const edits = describeEdits({ subject: '', body: p.body }, { subject: '', body: p.approved?.body ?? p.body });
    try { this.deps.send({ to: p.agentId, from: 'whatsapp', ...whatsappMessage(p, outcome, edits) }); } catch (e) { console.error('[whatsapp] sent message:', e); }
    try { this.deps.onDecision?.(p.agentId, edits ? 'approve-edited' : 'approve'); } catch { /* best-effort */ }
    const line = whatsappMemoryLine(p, 'sent', edits, '', this.today());
    if (line) { try { this.deps.remember(p.agentId, line, `you sent WhatsApp suggestion ${p.id}, ${this.today()}`); } catch { /* the send stands */ } }
  }

  /** Ask for changes or Not now on a WhatsApp card. */
  private decideWhatsApp(p: MailProposal, decision: 'changes' | 'decline', rawBody: unknown, rawNote: unknown): { ok: true } | { ok: false; error: string } {
    const note = typeof rawNote === 'string' ? rawNote.trim().slice(0, NOTE_MAX) : '';
    if (decision === 'changes' && !note) return { ok: false, error: 'note needed' };
    const edited = decision === 'changes' && typeof rawBody === 'string' && rawBody !== p.body ? rawBody.slice(0, WHATSAPP_TEXT_MAX) : undefined;
    const edits = edited !== undefined && edited.trim() ? describeEdits({ subject: '', body: p.body }, { subject: '', body: edited }) : '';
    const list = this.read();
    this.write(list.map((x) => (x.id === p.id ? { ...x, state: decision === 'changes' ? 'changes' as const : 'declined' as const, decidedAt: this.now(), ...(note ? { note } : {}) } : x)));
    try { this.deps.send({ to: p.agentId, from: 'whatsapp', ...whatsappMessage(p, decision, edits, note, edited) }); } catch (e) { console.error('[whatsapp] decision message:', e); }
    try { this.deps.onDecision?.(p.agentId, decision); } catch { /* best-effort */ }
    const line = whatsappMemoryLine(p, decision, edits, note, this.today());
    if (line) { try { this.deps.remember(p.agentId, line, `you decided WhatsApp suggestion ${p.id} on Needs you, ${this.today()}`); } catch { /* the decision stands */ } }
    return { ok: true };
  }

  /** An approved email the agent has not sent within the hour goes to
   *  Michael once, so it is never stranded. */
  sweep(): void {
    const list = this.read();
    // One the agent can't send now (its grant is paused or ended) is not a
    // job for Michael: it goes when it can, or was withdrawn.
    const late = approvedUnsent(list, this.now()).filter((p) => this.deps.canSend?.(p.agentId, p.mailbox, p.id) ?? true);
    if (!late.length) return;
    const told = new Set<string>();
    // A group's late emails go to Michael as one reminder naming the people
    // still unsent; one whose group record is gone is reminded on its own (OV4).
    const batches = new Map<string, MailProposal[]>();
    for (const p of late) {
      const key = p.group && list.some((g) => g.id === p.group) ? p.group : p.id;
      batches.set(key, [...(batches.get(key) ?? []), p]);
    }
    for (const [key, batch] of batches) {
      const p = unheld(batch[0]);
      const who = this.deps.agentName(p.agentId);
      const group = batch.length && p.group === key ? list.find((g) => g.id === key) : undefined;
      const body = group
        ? `The owner approved ${who}'s email "${blankHeld(group.subject).slice(0, 120)}" to ${(group.people ?? []).length} people over an hour ago, and ${batch.length === 1 ? '1 of them has' : `${batch.length} of them have`} not gone out. Ask ${who} to send ${batch.length === 1 ? 'it' : 'each'}: send with mailbox "${p.mailbox}" and ${batch.length === 1 ? 'this' : 'its'} proposal id:\n${batch.map((c) => `- "${c.id}": ${c.to}`).join('\n')}`
        : `The owner approved ${who}'s email to ${p.to.slice(0, 200)}, "${p.subject.slice(0, 120)}", over an hour ago and it has not gone out. Ask ${who} to send it: send with mailbox "${p.mailbox}" and proposal "${p.id}".`;
      const sent = this.deps.send({ to: this.deps.godId(), act: 'request', subject: 'Approved email not sent', body });
      if (sent !== false) for (const c of batch) told.add(c.id);
    }
    if (!told.size) return;
    this.write(list.map((p) => (told.has(p.id) ? { ...p, remindedMichael: true } : p)));
  }
}
