/**
 * A Gmail mailbox signed in with Google, read and sent through the Gmail API
 * with the `gmail.modify` scope (docs/designs/gmail-api.md). MailService talks
 * to it through the same interface as an IMAP connection (ImapLike), so every
 * rule about who may read, file or send stays in one place. App password
 * mailboxes never come here.
 *
 * Message ids: Gmail's are 64 bit hex, too big for a JavaScript number, and
 * some are all digits. They carry a "g" in front ("g18c5f3a2b"), so one is
 * never taken for an IMAP number or the other way round.
 */
import { randomBytes } from 'node:crypto';
import { simpleParser } from 'mailparser';
import type { ImapLike, MailUid } from './mail';

const API = 'https://gmail.googleapis.com';
const ME = '/gmail/v1/users/me';
/** A call's own limit, all its tries together. */
const CALL_TIMEOUT_MS = 120_000;
/** Google allows 500 ids a page. A search stops at MAX_IDS and says so. */
const PAGE_IDS = 500;
const MAX_IDS = 10_000;
/** Messages read at once: Gmail refuses an account's calls when too many overlap. */
const AT_ONCE = 5;
/** Tries of a call Google asked to repeat later, 1, 2 and 4 seconds apart. */
const TRIES = 4;
/** Newest drafts looked at for one this app made (draftByTag). */
const DRAFTS_LOOKED_AT = 20;
/** A message over this goes up as an upload, which takes up to 35 MB; the
 *  plain JSON call is for small requests. */
const JSON_RAW_MAX = 3 * 1024 * 1024;

/** The one "UIDVALIDITY" of every Gmail API mailbox: its ids never restart. */
export const GMAIL_VALIDITY = 'gmail';
/** Our own header on an email we send. Gmail replaces our Message-ID but keeps
 *  this, so a send whose answer was lost can be found. The recipient can see
 *  it, so its value is random and says nothing. Written the way nodemailer
 *  writes header names. */
export const SEND_TAG_HEADER = 'X-Dbm-Send';

export type GmailErrorKind = 'auth' | 'scope' | 'admin-off' | 'api-off' | 'no-mailbox' | 'limited' | 'network' | 'timeout' | 'not-found' | 'bad-request' | 'closed' | 'unknown';

export class GmailApiError extends Error {
  /** `mayHaveActed`: in one of the call's tries, Google may have done what it
   *  was asked though it never said so. A plain refusal did nothing. */
  constructor(readonly kind: GmailErrorKind, message: string, readonly mayHaveActed = false) { super(message); }
}

/** Errors from before the request left this computer. */
const NEVER_REACHED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

interface Part {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: Part[];
}
interface Message { id: string; threadId?: string; labelIds?: string[]; sizeEstimate?: number; internalDate?: string; payload?: Part; raw?: string }

/** Gmail's id for one of ours, or null when it is not a Gmail id. */
const gmailId = (uid: MailUid): string | null => /^g([0-9a-f]{1,16})$/.exec(String(uid))?.[1] ?? null;
const uidFor = (id: string): string => `g${id}`;

/** Our id for the number IMAP calls a Gmail message by (X-GM-MSGID, which
 *  Google documents as the decimal of the API's hex id). */
export function uidFromImapId(decimal: string | undefined): string | null {
  return decimal && /^\d{1,20}$/.test(decimal) ? uidFor(BigInt(decimal).toString(16)) : null;
}

/** Gmail's own folders, under the names IMAP gives them, so MailService's
 *  folder rules read them the same way. All Mail is not a label. */
const FOLDERS: Array<{ path: string; specialUse?: string; label?: string }> = [
  { path: 'INBOX', label: 'INBOX' },
  { path: '[Gmail]/All Mail', specialUse: '\\All' },
  { path: '[Gmail]/Sent Mail', specialUse: '\\Sent', label: 'SENT' },
  { path: '[Gmail]/Drafts', specialUse: '\\Drafts', label: 'DRAFT' },
  { path: '[Gmail]/Spam', specialUse: '\\Junk', label: 'SPAM' },
  { path: '[Gmail]/Trash', specialUse: '\\Trash', label: 'TRASH' },
  { path: '[Gmail]/Starred', specialUse: '\\Flagged', label: 'STARRED' },
  { path: '[Gmail]/Important', specialUse: '\\Important', label: 'IMPORTANT' }
];
/** Mail a folder never shows unless it is that folder. */
const OFF_LIMITS = ['SPAM', 'TRASH', 'DRAFT'];

/** Words as words only. Gmail runs an operator, OR or a brace even inside
 *  quotes (probed 2026-12-23), so everything but letters and digits becomes a
 *  space and capitals go. Null when nothing is left to look for. */
function plainWords(text: string): string | null {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  return words ? `"${words}"` : null;
}
/** A single address or domain, which Gmail matches better whole. It starts
 *  with a letter or digit and holds nothing Gmail reads as an operator. */
function addressWord(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^@/, '');
  return /^[a-z0-9][a-z0-9._+-]*(@[a-z0-9][a-z0-9.-]*)?$/.test(t) && /[.@]/.test(t) ? t : null;
}
/** A Message-ID as a search word. It comes from outside mail, so one that
 *  could end the word and start a command is not searched for. */
function idWord(messageId: string): string | null {
  const id = messageId.trim().replace(/^<|>$/g, '');
  return id && !/[\s"(){}<>]/.test(id) ? `rfc822msgid:${id}` : null;
}

const KNOWN_KEYS = new Set(['all', 'draft', 'seen', 'text', 'from', 'subject', 'since', 'or', 'header', 'gmraw']);

/** MailService's IMAP style query as Gmail search words, or null when it can
 *  match nothing. A key this does not know throws: a search that silently
 *  dropped one would show more mail than was asked for. */
export function gmailQuery(query: Record<string, unknown>): string | null {
  const out: string[] = [];
  for (const key of Object.keys(query)) if (!KNOWN_KEYS.has(key)) throw new Error(`Gmail search has no "${key}"`);
  const add = (prefix: string, word: string | null): boolean => { if (word) out.push(prefix + word); return !!word; };
  const text = (v: unknown): string => String(v ?? '');
  if (query.text !== undefined && !add('', (/@/.test(text(query.text)) && addressWord(text(query.text))) || plainWords(text(query.text)))) return null;
  if (query.from !== undefined && !add('from:', addressWord(text(query.from)) ?? plainWords(text(query.from)))) return null;
  if (query.subject !== undefined && !add('subject:', plainWords(text(query.subject)))) return null;
  if (query.since instanceof Date) out.push(`after:${Math.floor(query.since.getTime() / 1000)}`);
  if (Array.isArray(query.or)) {
    const words = query.or.map((o) => gmailQuery(o as Record<string, unknown>)).filter((w): w is string => !!w);
    if (!words.length) return null;
    out.push(`{${words.join(' ')}}`);
  }
  const id = (query.header as Record<string, string> | undefined)?.['message-id'] ?? (query.gmraw !== undefined ? /^rfc822msgid:(.+)$/.exec(text(query.gmraw))?.[1] ?? '' : undefined);
  if (id !== undefined && !add('', idWord(id))) return null;
  if (query.draft === false) out.push('-in:drafts');
  return out.join(' ');
}

const headerOf = (m: Message, name: string): string | undefined => m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
const isIn = (m: Message, label: string): boolean => (m.labelIds ?? []).includes(label);

/** The named headers (all when none are named) as header lines, for the same
 *  parser that reads whole messages. */
function headerBlock(m: Message, names?: string[]): Buffer {
  const wanted = names?.map((n) => n.toLowerCase());
  const lines = (m.payload?.headers ?? []).filter((h) => !wanted || wanted.includes(h.name.toLowerCase()))
    .map((h) => `${h.name}: ${h.value.replace(/[\r\n]+\s*/g, ' ')}`);
  return Buffer.from(`${lines.join('\r\n')}\r\n\r\n`, 'utf8');
}

/** A message part as the structure MailService reads (ImapFlow's shape).
 *  Gmail gives decoded sizes, so no encoding is named. */
function structureOf(p: Part): Record<string, unknown> {
  const header = (name: string): string => p.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
  const disposition = /^\s*([\w-]+)/.exec(header('content-disposition'))?.[1]?.toLowerCase();
  return {
    part: partKey(p), type: (p.mimeType ?? 'text/plain').toLowerCase(), size: p.body?.size ?? 0,
    ...(p.filename ? { parameters: { name: p.filename }, dispositionParameters: { filename: p.filename } } : {}),
    ...(disposition ? { disposition } : {}),
    ...(p.parts?.length ? { childNodes: p.parts.map(structureOf) } : {})
  };
}
/** The top part's id is empty, which would read as no part. */
const partKey = (p: Part): string => p.partId || 'top';
function findPart(p: Part, key: string): Part | null {
  if (partKey(p) === key) return p;
  for (const child of p.parts ?? []) { const hit = findPart(child, key); if (hit) return hit; }
  return null;
}

/** What Google's refusal means, from its status and reason words. */
async function refusal(res: Response): Promise<GmailApiError> {
  let error: { message?: string; errors?: Array<{ reason?: string }>; details?: Array<{ reason?: string }> } = {};
  try { error = ((await res.json()) as { error?: typeof error }).error ?? {}; } catch { /* not JSON */ }
  const reasons = [...(error.errors ?? []), ...(error.details ?? [])].map((r) => r.reason ?? '').filter(Boolean);
  const has = (re: RegExp): boolean => reasons.some((r) => re.test(r));
  const kind: GmailErrorKind = has(/insufficientPermissions|SCOPE_INSUFFICIENT/i) ? 'scope'
    : res.status === 401 ? 'auth'
      : has(/domainPolicy/i) ? 'admin-off'
        : has(/accessNotConfigured|SERVICE_DISABLED/i) ? 'api-off'
          : /mail service not enabled/i.test(error.message ?? '') ? 'no-mailbox'
            : res.status === 429 || has(/LimitExceeded/i) ? 'limited'
              : res.status >= 500 ? 'network'
                : res.status === 404 ? 'not-found'
                  : res.status === 400 || res.status === 413 ? 'bad-request' : 'unknown';
  // Ours to fix, not the owner's: the build's Google project lacks the API.
  if (kind === 'api-off') console.error('[mail] the Gmail API is not enabled for this build\'s Google project');
  return new GmailApiError(kind, `${res.status}${reasons.length ? ` ${[...new Set(reasons)].join(' ')}` : ''}${error.message ? `: ${error.message.slice(0, 160)}` : ''}`, res.status >= 500);
}

/**
 * How fast one account's mail is read. Google allows an account 6,000 units a
 * minute (developers.google.com/workspace/gmail/api/reference/quota, read
 * 2026-12-23) and refuses the rest, so a member paging through a big inbox was
 * told to slow down. Reads wait their turn here instead: PACE_BURST at once,
 * then PACE_PER_SECOND, which stays under 6,000 in any minute. One per account,
 * shared by all its clients. Sends and filing count but never wait.
 */
const PACE_BURST = 1500;
const PACE_PER_SECOND = 70;
export class GmailPace {
  private free = PACE_BURST;
  private at: number;
  constructor(private readonly now: () => number = Date.now) { this.at = now(); }
  /** Counts a call and says how long it should wait first. */
  take(units: number): number {
    const t = this.now();
    this.free = Math.min(PACE_BURST, this.free + Math.max(0, t - this.at) / 1000 * PACE_PER_SECOND) - units;
    this.at = t;
    return this.free >= 0 ? 0 : Math.ceil(-this.free / PACE_PER_SECOND * 1000);
  }
}
/** What Google counts for a call, from the same page. */
function unitsOf(method: string, path: string, format: unknown): number {
  const whole = format === 'full' || format === 'raw';
  if (path === 'drafts/send') return 100;
  if (path === 'messages/batchModify') return 50;
  if (path.startsWith('threads/')) return whole ? 120 : 40;
  if (path.includes('/attachments/')) return 20;
  if (method === 'GET' && /^(messages|drafts)\//.test(path)) return whole ? 60 : 20;
  return path.startsWith('drafts') && method !== 'GET' ? 10 : 5;
}

export interface GmailClientOptions {
  fetchImpl?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  pace?: GmailPace;
}

interface CallOptions {
  query?: Record<string, string | number | string[] | undefined>;
  json?: unknown;
  body?: { type: string; bytes: Buffer };
  upload?: boolean;
  timeoutMs?: number;
  /** Safe to repeat when Google may have acted on it already. A call refused
   *  for its rate was not acted on, so any call repeats after that. */
  repeatable?: boolean;
}

export class GmailApiClient implements ImapLike {
  readonly gmail = true as const;
  usable = true;
  /** The last search stopped at MAX_IDS: there is more. */
  capped = false;
  readonly mailbox = { uidValidity: GMAIL_VALIDITY };
  private readonly stop = new AbortController();
  private readonly fetchImpl: typeof fetch;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly pace: GmailPace;
  private queue: Promise<void> = Promise.resolve();
  private open: { path: string; label?: string; readOnly: boolean } | null = null;
  /** The owner's labels, by name. */
  private labels = new Map<string, string>();
  /** Headers read while this folder is open: who sent a message is asked for
   *  right after whether it is there. */
  private heads = new Map<string, Message | null>();
  private full: Message | null = null;

  constructor(private readonly address: string, private readonly token: string, opts: GmailClientOptions = {}) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.pace = opts.pace ?? new GmailPace();
    this.wait = opts.wait ?? ((ms) => new Promise((r) => { setTimeout(r, ms); }));
  }

  private async call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, o: CallOptions = {}): Promise<T> {
    const url = new URL(`${API}${o.upload ? '/upload' : ''}${ME}/${path}`);
    for (const [k, v] of Object.entries(o.query ?? {})) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) url.searchParams.append(k, String(one));
    const type = o.body?.type ?? (o.json !== undefined ? 'application/json' : undefined);
    const again = method === 'GET' || o.repeatable === true;
    const units = unitsOf(method, path, o.query?.format);
    const turn = this.pace.take(units);
    if (method === 'GET' && turn) await this.wait(turn);
    // One limit for all the tries, so none is still running after it.
    const limit = AbortSignal.timeout(o.timeoutMs ?? CALL_TIMEOUT_MS);
    // Once one try may have been acted on, so may the call as a whole, whatever
    // a later try is told.
    let mayHaveActed = false;
    for (let tries = 1; ; tries++) {
      let error: GmailApiError;
      try {
        if (this.stop.signal.aborted) throw new GmailApiError('closed', 'The mailbox was closed.');
        if (limit.aborted) throw new GmailApiError('timeout', 'Gmail took too long to answer.');
        const res = await this.fetchImpl(url, {
          method,
          headers: { authorization: `Bearer ${this.token}`, ...(type ? { 'content-type': type } : {}) },
          ...(o.body ? { body: new Uint8Array(o.body.bytes) } : o.json !== undefined ? { body: JSON.stringify(o.json) } : {}),
          signal: AbortSignal.any([this.stop.signal, limit])
        });
        if (res.ok) {
          const text = await res.text();
          return (text ? JSON.parse(text) : {}) as T;
        }
        error = await refusal(res);
      } catch (e) {
        if (e instanceof GmailApiError) error = e;
        else if (this.stop.signal.aborted) error = new GmailApiError('closed', 'The mailbox was closed.', true);
        else if (limit.aborted) error = new GmailApiError('timeout', 'Gmail took too long to answer.', true);
        else {
          const code = (e as { cause?: { code?: string } })?.cause?.code ?? '';
          error = new GmailApiError('network', `Gmail could not be reached${code ? ` (${code})` : ''}.`, !NEVER_REACHED.has(code));
        }
      }
      mayHaveActed ||= error.mayHaveActed;
      if (tries >= TRIES || !(error.kind === 'limited' || (again && error.kind === 'network'))) {
        throw mayHaveActed && !error.mayHaveActed ? new GmailApiError(error.kind, error.message, true) : error;
      }
      // A refused try counts at Google too.
      await this.wait(Math.max(1000 * 2 ** (tries - 1), this.pace.take(units)));
    }
  }

  // ── The connection ────────────────────────────────────────────────────────

  async connect(): Promise<void> {
    const p = await this.call<{ emailAddress?: string }>('GET', 'profile');
    const same = (a: string): string => a.trim().toLowerCase().replace(/@googlemail\.com$/, '@gmail.com');
    // The token is this account's, so another address means the wrong mail.
    if (same(p.emailAddress ?? '') !== same(this.address)) throw new GmailApiError('auth', 'Google signed in another account.');
  }
  close(): void {
    this.usable = false;
    this.stop.abort();
  }
  /** Closes once the calls that already hold or wait for a folder are done:
   *  one caller's sign out never cuts off another's work halfway. */
  async logout(): Promise<void> {
    this.usable = false;
    await this.queue;
    this.close();
  }

  async list(): Promise<Array<{ path: string; specialUse?: string; delimiter: string }>> {
    const r = await this.call<{ labels?: Array<{ id: string; name: string; type?: string }> }>('GET', 'labels');
    const own = (r.labels ?? []).filter((l) => l.type === 'user');
    this.labels = new Map(own.map((l) => [l.name, l.id]));
    return [...FOLDERS.map((f) => ({ path: f.path, ...(f.specialUse ? { specialUse: f.specialUse } : {}), delimiter: '/' })), ...own.map((l) => ({ path: l.name, delimiter: '/' }))];
  }

  /** One caller at a time has a folder open, as on an IMAP connection. */
  async getMailboxLock(path: string, opts: { readOnly?: boolean } = {}): Promise<{ release(): void }> {
    const before = this.queue;
    let done = (): void => {};
    this.queue = new Promise((r) => { done = r; });
    await before;
    try {
      const own = FOLDERS.find((f) => f.path.toLowerCase() === path.toLowerCase());
      const label = own ? own.label : await this.labelId(path);
      if (!own && !label) throw new GmailApiError('not-found', `no label ${path}`);
      this.heads.clear();
      this.full = null;
      this.open = { path: own?.path ?? path, ...(label ? { label } : {}), readOnly: opts.readOnly === true };
      return { release: () => { done(); } };
    } catch (e) { done(); throw e; }
  }

  private folder(): { path: string; label?: string; readOnly: boolean } {
    if (!this.open) throw new Error('no Gmail folder is open');
    return this.open;
  }

  /** Whether the open folder shows a message. */
  private shows(m: Message): boolean {
    const { label } = this.folder();
    return (!label || isIn(m, label)) && this.readable(m);
  }
  /** Spam, trash and drafts are read only in their own folder. */
  private readable(m: Message): boolean {
    return !OFF_LIMITS.some((l) => l !== this.folder().label && isIn(m, l));
  }

  // ── Reading ───────────────────────────────────────────────────────────────

  private async message(id: string, format: 'metadata' | 'full' | 'raw' | 'minimal'): Promise<Message | null> {
    try { return await this.call<Message>('GET', `messages/${id}`, { query: { format } }); } catch (e) {
      // Gmail answers 400 for an id it never made.
      if (e instanceof GmailApiError && (e.kind === 'not-found' || e.kind === 'bad-request')) return null;
      throw e;
    }
  }
  private async head(id: string): Promise<Message | null> {
    const kept = this.heads.get(id);
    if (kept !== undefined) return kept;
    const m = await this.message(id, 'metadata');
    this.heads.set(id, m);
    return m;
  }
  /** Each message's headers, AT_ONCE at a time, in the order asked. */
  private async *headsOf(ids: string[]): AsyncGenerator<Message> {
    for (let i = 0; i < ids.length; i += AT_ONCE) {
      for (const m of await Promise.all(ids.slice(i, i + AT_ONCE).map((id) => this.head(id)))) if (m) yield m;
    }
  }

  /** Ids of the open folder's messages a query matches, newest first. */
  async search(query: Record<string, unknown>): Promise<string[]> {
    this.capped = false;
    const { label } = this.folder();
    if (query.uid !== undefined) {
      const ids = String(query.uid).split(',').map((u) => gmailId(u.trim())).filter((u): u is string => !!u);
      const out: string[] = [];
      for await (const m of this.headsOf(ids)) if (this.shows(m)) out.push(uidFor(m.id));
      return out;
    }
    const answered = (query.header as Record<string, string> | undefined)?.references;
    if (answered !== undefined) return this.answering(answered);
    const q = gmailQuery(query);
    if (q === null) return [];
    return this.ids(q, [...(label ? [label] : []), ...(query.seen === false ? ['UNREAD'] : [])], label === 'SPAM' || label === 'TRASH');
  }

  /** Google lists the newest first (probed 2026-12-23), MAX_IDS at most. */
  private async ids(q: string, labelIds: string[], includeSpamTrash = false): Promise<string[]> {
    const out: string[] = [];
    let pageToken: string | undefined;
    do {
      const r = await this.call<{ messages?: Array<{ id: string }>; nextPageToken?: string }>('GET', 'messages', {
        query: { ...(q ? { q } : {}), labelIds, maxResults: PAGE_IDS, pageToken, ...(includeSpamTrash ? { includeSpamTrash: 'true' } : {}) }
      });
      out.push(...(r.messages ?? []).map((m) => uidFor(m.id)));
      pageToken = r.nextPageToken;
    } while (pageToken && out.length < MAX_IDS);
    this.capped = !!pageToken;
    return out;
  }

  /** The inbox's read mail that arrived by `at`, for a switch whose old login
   *  no longer works (MailService.carryHandled). */
  async readBy(at: number): Promise<string[]> {
    return this.ids(`is:read before:${Math.floor(at / 1000) + 1}`, ['INBOX']);
  }

  private async threadOf(messageId: string): Promise<string | undefined> {
    const word = idWord(messageId);
    if (!word) return undefined;
    const r = await this.call<{ messages?: Array<{ threadId?: string }> }>('GET', 'messages', { query: { q: word, maxResults: 1 } });
    return r.messages?.[0]?.threadId;
  }
  private async thread(id: string): Promise<Message[]> {
    try { return (await this.call<{ messages?: Message[] }>('GET', `threads/${id}`, { query: { format: 'metadata' } })).messages ?? []; } catch (e) {
      if (e instanceof GmailApiError && e.kind === 'not-found') return [];
      throw e;
    }
  }
  /** Messages that name `messageId` in their References. Gmail cannot search
   *  that header, so its conversation is read instead. */
  private async answering(messageId: string): Promise<string[]> {
    const threadId = await this.threadOf(messageId);
    if (!threadId) return [];
    return (await this.thread(threadId))
      .filter((m) => this.shows(m) && (headerOf(m, 'References') ?? '').includes(messageId))
      .sort((a, b) => Number(b.internalDate ?? 0) - Number(a.internalDate ?? 0))
      .map((m) => uidFor(m.id));
  }

  private async item(m: Message, query: Record<string, unknown>): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {
      uid: uidFor(m.id), size: m.sizeEstimate,
      flags: new Set([...(isIn(m, 'UNREAD') ? [] : ['\\Seen']), ...(isIn(m, 'DRAFT') ? ['\\Draft'] : []), ...(isIn(m, 'STARRED') ? ['\\Flagged'] : [])])
    };
    if (query.envelope) {
      const p = await simpleParser(headerBlock(m, ['from', 'to', 'cc', 'subject', 'date', 'message-id']));
      const people = (a: typeof p.from | typeof p.to): Array<{ name: string; address?: string }> => (Array.isArray(a) ? a : a ? [a] : []).flatMap((x) => x.value.flatMap((v) => v.group ?? [v])).map((v) => ({ name: v.name, address: v.address }));
      // mailparser reads a date it cannot make out as now, so then it is when Gmail got the email.
      const dated = !Number.isNaN(Date.parse(headerOf(m, 'Date') ?? ''));
      out.envelope = { from: people(p.from), to: people(p.to), cc: people(p.cc), subject: p.subject ?? '', messageId: p.messageId, date: dated ? p.date : m.internalDate ? new Date(Number(m.internalDate)) : undefined };
    }
    if (Array.isArray(query.headers)) out.headers = headerBlock(m, query.headers as string[]);
    if (query.bodyStructure && m.payload) out.bodyStructure = structureOf(m.payload);
    if (m.raw !== undefined) out.source = Buffer.from(m.raw, 'base64url');
    return out;
  }

  /** A message by id. The id keeps working after the message is archived, so
   *  the open folder only decides about spam, trash and drafts. */
  async fetchOne(uid: MailUid, query: Record<string, unknown>): Promise<Record<string, unknown> | false> {
    const id = gmailId(uid);
    if (!id) return false;
    const m = query.source ? await this.message(id, 'raw') : query.bodyStructure ? await this.whole(id) : await this.head(id);
    // A draft goes back with its flag: MailService says why it is not read.
    if (!m || (!this.readable(m) && !isIn(m, 'DRAFT'))) return false;
    return this.item(m, query);
  }
  private async whole(id: string): Promise<Message | null> {
    if (this.full?.id !== id) this.full = await this.message(id, 'full');
    return this.full;
  }

  async *fetch(range: string | MailUid[], query: Record<string, unknown>): AsyncGenerator<Record<string, unknown>> {
    const ids = (Array.isArray(range) ? range : range.split(',')).map(gmailId).filter((u): u is string => !!u);
    for await (const m of this.headsOf(ids)) if (this.readable(m)) yield await this.item(m, query);
  }

  /** One part's bytes. Gmail gives text as UTF-8 whatever its header names
   *  (probed 2026-12-23), so nothing is decoded again. */
  async download(uid: MailUid, part = 'top', options: { maxBytes?: number } = {}): Promise<{ content?: AsyncIterable<Buffer> }> {
    const id = gmailId(uid);
    const m = id ? await this.whole(id) : null;
    const node = m?.payload ? findPart(m.payload, part) : null;
    if (!m || !node) throw new GmailApiError('not-found', 'no such part');
    const data = node.body?.data ?? (node.body?.attachmentId ? (await this.call<{ data?: string }>('GET', `messages/${m.id}/attachments/${node.body.attachmentId}`)).data : undefined) ?? '';
    const bytes = Buffer.from(data, 'base64url').subarray(0, options.maxBytes);
    return { content: (async function* () { yield bytes; })() };
  }

  // ── Filing ────────────────────────────────────────────────────────────────

  private async labelId(name: string): Promise<string | undefined> {
    const find = (): string | undefined => this.labels.get(name) ?? [...this.labels].find(([n]) => n.toLowerCase() === name.toLowerCase())?.[1];
    const known = find();
    if (known) return known;
    await this.list();
    return find();
  }
  private async makeLabel(name: string): Promise<string> {
    const there = await this.labelId(name);
    if (there) return there;
    try {
      const made = await this.call<{ id: string }>('POST', 'labels', { json: { name, labelListVisibility: 'labelShow', messageListVisibility: 'show' } });
      this.labels.set(name, made.id);
      return made.id;
    } catch (e) {
      // Made meanwhile, by the owner or another call: use that one.
      const now = await this.labelId(name).catch(() => undefined);
      if (now) return now;
      throw e;
    }
  }
  async mailboxCreate(path: string): Promise<void> { await this.makeLabel(path); }

  private async change(range: string | MailUid[], add: string[], remove: string[]): Promise<void> {
    if (this.folder().readOnly) throw new Error('this Gmail folder is open read only');
    const ids = (Array.isArray(range) ? range : range.split(',')).map(gmailId).filter((u): u is string => !!u);
    if (!ids.length) return;
    this.heads.clear();
    // One call for all of them; the same labels set twice change nothing.
    await this.call('POST', 'messages/batchModify', { json: { ids, addLabelIds: add, removeLabelIds: remove }, repeatable: true });
  }
  async messageFlagsAdd(range: string | MailUid[], flags: string[], opts: { useLabels?: boolean } = {}): Promise<void> {
    if (opts.useLabels) { await this.change(range, await Promise.all(flags.map((f) => this.makeLabel(f))), []); return; }
    if (flags.some((f) => f !== '\\Seen')) throw new Error('only read is marked in Gmail');
    await this.change(range, [], ['UNREAD']);
  }
  async messageMove(range: string | MailUid[], destination: string): Promise<void> {
    if (destination === '[Gmail]/All Mail') return this.change(range, [], ['INBOX']);
    if (destination === '[Gmail]/Spam') return this.change(range, ['SPAM'], ['INBOX']);
    throw new Error(`mail is not moved to ${destination} in Gmail`);
  }

  // ── Drafts and sending ────────────────────────────────────────────────────
  //
  // Every send is a draft first. Gmail sends one draft once: a second try is
  // refused with 404, even at the same moment (probed 2026-12-23), so a send
  // whose answer was lost is tried again with the same draft.

  /** Gmail files its own sent mail, and drafts go through createDraft. */
  async append(path: string): Promise<never> { throw new Error(`mail is not added to ${path} in Gmail`); }

  /** Saves a built message as a draft, in the conversation it answers: Gmail
   *  joins one only when told its id (probed), whatever the headers say. */
  async createDraft(raw: Buffer, timeoutMs?: number): Promise<{ draftId: string; id?: string; threadId?: string }> {
    const head = raw.subarray(0, Math.max(0, raw.indexOf('\r\n\r\n'))).toString('latin1').replace(/\r\n[ \t]+/g, ' ');
    const parent = /^In-Reply-To:\s*(<[^>\r\n]+>)/mi.exec(head)?.[1];
    // Not finding the conversation never holds the email up.
    const threadId = parent ? await this.threadOf(parent).catch(() => undefined) : undefined;
    type Draft = { id: string; message?: { id?: string; threadId?: string } };
    let d: Draft;
    if (raw.length <= JSON_RAW_MAX) {
      d = await this.call<Draft>('POST', 'drafts', { json: { message: { raw: raw.toString('base64url'), ...(threadId ? { threadId } : {}) } }, timeoutMs });
    } else {
      const mark = `dbm${randomBytes(18).toString('hex')}`;
      const bytes = Buffer.concat([
        Buffer.from(`--${mark}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ message: threadId ? { threadId } : {} })}\r\n--${mark}\r\nContent-Type: message/rfc822\r\n\r\n`),
        raw, Buffer.from(`\r\n--${mark}--\r\n`)
      ]);
      d = await this.call<Draft>('POST', 'drafts', { upload: true, query: { uploadType: 'multipart' }, body: { type: `multipart/related; boundary=${mark}`, bytes }, timeoutMs });
    }
    return { draftId: d.id, id: d.message?.id, threadId: d.message?.threadId };
  }
  /** Sends a draft. `not-found`: it was sent already, or someone deleted it.
   *  Repeatable: the same draft never goes out twice. */
  async sendDraft(draftId: string, timeoutMs?: number): Promise<{ id: string }> {
    return this.call<{ id: string }>('POST', 'drafts/send', { json: { id: draftId }, timeoutMs, repeatable: true });
  }
  /** False when there was no such draft: it was sent, or someone deleted it. */
  async deleteDraft(draftId: string): Promise<boolean> {
    try { await this.call('DELETE', `drafts/${draftId}`, { repeatable: true }); return true; } catch (e) {
      if (e instanceof GmailApiError && e.kind === 'not-found') return false;
      throw e;
    }
  }
  async hasDraft(draftId: string): Promise<boolean> {
    try { await this.call('GET', `drafts/${draftId}`, { query: { format: 'minimal' } }); return true; } catch (e) {
      if (e instanceof GmailApiError && e.kind === 'not-found') return false;
      throw e;
    }
  }
  /** A draft this app made and lost the answer to, by its tag. */
  async draftByTag(tag: string): Promise<{ draftId: string; threadId?: string } | null> {
    const r = await this.call<{ drafts?: Array<{ id: string; message?: { id: string; threadId?: string } }> }>('GET', 'drafts', { query: { maxResults: DRAFTS_LOOKED_AT } });
    for (const d of r.drafts ?? []) {
      const m = d.message ? await this.message(d.message.id, 'metadata') : null;
      if (m && headerOf(m, SEND_TAG_HEADER) === tag) return { draftId: d.id, threadId: d.message?.threadId };
    }
    return null;
  }
  /** The sent email with this tag, in the conversation its draft was in. */
  async sentByTag(threadId: string, tag: string): Promise<{ id: string; messageId?: string } | null> {
    const m = (await this.thread(threadId)).find((x) => isIn(x, 'SENT') && headerOf(x, SEND_TAG_HEADER) === tag);
    return m ? { id: m.id, messageId: headerOf(m, 'Message-ID') } : null;
  }
  /** The Message-ID Gmail gave a sent email, which its answers will name. */
  async messageIdOf(id: string): Promise<string | undefined> {
    const m = await this.message(id, 'metadata');
    return m ? headerOf(m, 'Message-ID') : undefined;
  }
}
