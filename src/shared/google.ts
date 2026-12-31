/**
 * Google Workspace through the app's own Google sign-in
 * (docs/designs/google-workspace.md).
 *
 * The owner signs in to one or more Google accounts in Settings. Each account
 * keeps its refresh token in the secret store (`google:<id>`); config holds
 * only what is shown here. Each member's Capabilities give a level per account
 * and service. The broker and Claude's PreToolUse hook both check every call
 * with `googleAccess`.
 *
 * Shared by the main process and the renderer: no node or electron imports.
 */
import type { HeldKind } from './outgoingSecrets';
import { RESEARCH_ID } from './research';
import { sendingMode, type SendingMode } from './mailboxes';

export type GoogleService = 'calendar' | 'drive';
export type GoogleLevel = 'read' | 'change';
export type GoogleOp = 'read' | 'change';

/** The services of the first slice, in the order screens list them. */
export const GOOGLE_SERVICES: readonly GoogleService[] = ['calendar', 'drive'];

/** The OAuth scope each service needs. Calendar is sensitive (Google verifies
 *  it, no fee); drive.file is non-sensitive and reaches only files the app made
 *  or the owner opened with it. No restricted scope is ever asked for (G6). */
export const GOOGLE_SCOPES: Record<GoogleService, string> = {
  calendar: 'https://www.googleapis.com/auth/calendar',
  drive: 'https://www.googleapis.com/auth/drive.file'
};

/** Asked with every sign-in, to learn which account signed in. */
export const GOOGLE_IDENTITY_SCOPES = ['openid', 'email'] as const;

/** Gmail through Sign in with Google (docs/designs/gmail-signin.md): the one
 *  restricted scope, read and sent through the Gmail API. It reads, files and
 *  sends, and cannot delete mail for good (docs/designs/gmail-api.md, GA-1). It
 *  is not a GoogleService: no member is given Gmail here; mail grants stay per mailbox
 *  (GS-5, GS-R1), so googleAccess never reaches mail. */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.modify';

/** Whether a granted scope string carries Gmail. */
export function hasMailScope(scope: string | undefined): boolean {
  return (scope ?? '').split(/\s+/).includes(GMAIL_SCOPE);
}

/** The scopes for a Gmail mailbox's sign in: identity and Gmail. Calendar and
 *  Drive the account already allowed are kept by Google (include_granted_scopes). */
export function gmailScopes(): string[] {
  return [...GOOGLE_IDENTITY_SCOPES, GMAIL_SCOPE];
}

/** A signed in Google account. Metadata only: the refresh token lives in the
 *  secret store under `google:<id>`. */
export interface GoogleAccount {
  /** Stable id; also the secret handle `google:<id>`. */
  id: string;
  email: string;
  /** The services Google granted (the owner may untick one on Google's screen). */
  services: GoogleService[];
  /** Google granted Gmail on this sign in (docs/designs/gmail-signin.md, GS-5).
   *  Kept apart from `services`: only a mailbox uses it, never a member grant. */
  mail?: boolean;
  /** Which build key made this sign-in, so another build asks to sign in again
   *  instead of failing with Google's raw error. Never the key itself. */
  keyFingerprint: string;
  status: 'connected' | 'needs-attention';
  /** Plain words for the owner when status is needs-attention. */
  statusReason?: string;
  createdAt: number;
  updatedAt: number;
}

/** A member's Google grants: per account id, a level per service. */
export type GoogleCapability = { [accountId: string]: Partial<Record<GoogleService, GoogleLevel>> };

export interface GoogleAccessConfig {
  google?: GoogleAccount[];
  /** The office's own mailboxes: their addresses count as inside the business. */
  mailboxes?: Array<{ address: string }>;
  agentCapabilities?: { [agentId: string]: { google?: GoogleCapability; email?: { enabled?: boolean; send?: boolean; sending?: SendingMode } } };
}

export interface GoogleTool { service: GoogleService | null; op: GoogleOp }

/** Each md-google tool, its service and the level it needs. The broker and
 *  the hook check tools against this one map. No prototype, so "constructor"
 *  is never a known tool. `list_accounts` has no service: it lists only what
 *  the member was given. */
export const GOOGLE_TOOLS: Record<string, GoogleTool> = Object.assign(Object.create(null) as Record<string, GoogleTool>, {
  list_accounts: { service: null, op: 'read' },
  calendar_list_calendars: { service: 'calendar', op: 'read' },
  calendar_list_events: { service: 'calendar', op: 'read' },
  calendar_get_event: { service: 'calendar', op: 'read' },
  calendar_free_busy: { service: 'calendar', op: 'read' },
  calendar_create_event: { service: 'calendar', op: 'change' },
  calendar_update_event: { service: 'calendar', op: 'change' },
  calendar_delete_event: { service: 'calendar', op: 'change' },
  calendar_respond: { service: 'calendar', op: 'change' },
  drive_list_files: { service: 'drive', op: 'read' },
  drive_read_file: { service: 'drive', op: 'read' },
  drive_create_file: { service: 'drive', op: 'change' },
  drive_update_file: { service: 'drive', op: 'change' }
});

const SERVICE_WORDS: Record<GoogleService, string> = { calendar: 'Google Calendar', drive: 'Google Drive' };

export type GoogleAccessResult =
  | { ok: true; account?: GoogleAccount; service?: GoogleService }
  | { ok: false; reason: string };

/** The accounts a member holds a service on (any level). */
export function grantedAccounts(cfg: GoogleAccessConfig, agentId: string, service: GoogleService): GoogleAccount[] {
  const caps = cfg.agentCapabilities?.[agentId]?.google ?? {};
  return (cfg.google ?? []).filter((a) => !!caps[a.id]?.[service]);
}

/**
 * The one access rule. `account` is what the call named: an account's email
 * or id; left out, the member's only account for that service is used. Fails
 * closed on an unknown tool, account or level. Reasons are read by the agent.
 */
export function googleAccess(cfg: GoogleAccessConfig, agentId: string, toolName: string, account?: unknown): GoogleAccessResult {
  const tool = GOOGLE_TOOLS[toolName];
  if (!tool) return { ok: false, reason: 'That is not a Google tool.' };
  if (agentId === RESEARCH_ID) return { ok: false, reason: 'Research holds no office data, so it has no Google access.' };
  const caps = cfg.agentCapabilities?.[agentId]?.google ?? {};
  if (!tool.service) {
    return Object.values(caps).some((c) => c && Object.values(c).some(Boolean))
      ? { ok: true }
      : { ok: false, reason: 'The owner has not given you any Google account in your Capabilities. Do not try another way; tell Michael what you need.' };
  }
  const service = tool.service;
  const words = SERVICE_WORDS[service];
  const mine = grantedAccounts(cfg, agentId, service);
  let acct: GoogleAccount | undefined;
  const named = typeof account === 'string' ? account.trim().toLowerCase() : '';
  if (named) {
    acct = (cfg.google ?? []).find((a) => a.id.toLowerCase() === named || a.email.toLowerCase() === named);
    if (!acct) return { ok: false, reason: `There is no Google account ${String(account).slice(0, 120)} in this office. Call list_accounts to see yours.` };
  } else {
    if (!mine.length) return { ok: false, reason: `The owner has not given you ${words} in your Capabilities. Do not try another way; tell Michael what you need.` };
    if (mine.length > 1) return { ok: false, reason: `You have ${words} on more than one account. Say which with "account" (an email from list_accounts).` };
    acct = mine[0];
  }
  const level = caps[acct.id]?.[service];
  if (!level) return { ok: false, reason: `The owner has not given you ${words} on ${acct.email}. Do not try another way; tell Michael what you need.` };
  if (tool.op === 'change' && level !== 'change') return { ok: false, reason: `You can read ${words} on ${acct.email} but not change it. Tell Michael if the work needs a change.` };
  if (acct.status === 'needs-attention') return { ok: false, reason: `${acct.email} needs the owner to sign in to Google again in Settings. Tell Michael.` };
  if (!acct.services.includes(service)) return { ok: false, reason: `The owner did not allow ${words} when signing in ${acct.email}. Tell Michael; the owner can allow it in Settings.` };
  return { ok: true, account: acct, service };
}

/** Whether a member gets the md-google tools at spawn. */
export function hasGoogleTools(caps: { google?: GoogleCapability } | undefined): boolean {
  return Object.values(caps?.google ?? {}).some((c) => c && Object.values(c).some(Boolean));
}

/** True when md-google goes from not attached to attached: the member needs a
 *  restart, because tool servers are attached only at spawn. */
export function googleToolsJustAttached(before: { google?: GoogleCapability } | undefined, after: { google?: GoogleCapability } | undefined): boolean {
  return !hasGoogleTools(before) && hasGoogleTools(after);
}

export function secretRefForGoogle(id: string): string {
  return `google:${id}`;
}

/** The services a granted scope string covers. */
export function servicesFromScopes(scope: string | undefined): GoogleService[] {
  const got = new Set((scope ?? '').split(/\s+/).filter(Boolean));
  return GOOGLE_SERVICES.filter((s) => got.has(GOOGLE_SCOPES[s]));
}

/** The scopes to ask for: identity plus each service's. */
export function scopesFor(services: readonly GoogleService[]): string[] {
  return [...GOOGLE_IDENTITY_SCOPES, ...services.map((s) => GOOGLE_SCOPES[s])];
}

/** Who Settings offers Google to: everyone but Research, which holds no office data. */
export function googlePickable<A extends { id: string }>(agents: readonly A[]): A[] {
  return agents.filter((a) => a.id !== RESEARCH_ID);
}

/** Every member's grants on one account dropped (the account was removed). */
export function withoutAccount<C extends { google?: GoogleCapability }>(caps: { [agentId: string]: C }, accountId: string): { caps: { [agentId: string]: C }; affected: string[] } {
  const out: { [agentId: string]: C } = {};
  const affected: string[] = [];
  for (const [id, c] of Object.entries(caps)) {
    if (c?.google?.[accountId]) {
      const rest = { ...c.google };
      delete rest[accountId];
      out[id] = { ...c, google: rest };
      affected.push(id);
    } else out[id] = c;
  }
  return { caps: out, affected };
}

// ─── Calendar guests outside the business (owner, 2026-12-10) ─────────────────
// An event's guests get its title, place and notes on their own calendars, so
// inviting people outside the business is sending, like an email. It follows
// the member's email Sending choice: Can send invites; Send on approval makes
// the event without them and asks the owner on Needs you; Draft only (or no
// email) makes it without them and the member tells Michael.

/** Mail services anyone can sign up for: a shared domain there is not a business. */
const PUBLIC_MAIL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net', 'zoho.com', 'yandex.com', 'mail.com', 'fastmail.com',
  'hotmail.co.uk', 'hotmail.fr', 'hotmail.de', 'hotmail.it', 'hotmail.es', 'live.co.uk', 'live.fr', 'outlook.in', 'outlook.co.uk', 'outlook.fr', 'outlook.de',
  'yahoo.co.uk', 'yahoo.co.in', 'yahoo.com.au', 'yahoo.ca', 'yahoo.fr', 'yahoo.de', 'yahoo.co.jp', 'rocketmail.com',
  'web.de', 'gmx.de', 't-online.de', 'freenet.de', 'orange.fr', 'free.fr', 'laposte.net', 'sfr.fr', 'libero.it', 'virgilio.it',
  'btinternet.com', 'sky.com', 'virginmedia.com', 'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'cox.net', 'bellsouth.net',
  'rediffmail.com', 'qq.com', '163.com', '126.com', 'sina.com', 'naver.com', 'hanmail.net', 'daum.net', 'mail.ru', 'bk.ru', 'inbox.ru', 'yandex.ru',
  'tutanota.com', 'tuta.io', 'hey.com', 'duck.com', 'mailbox.org', 'posteo.de', 'seznam.cz', 'wp.pl', 'o2.pl', 'uol.com.br', 'bol.com.br', 'terra.com.br']);

const domainOf = (email: string): string => email.slice(email.lastIndexOf('@') + 1).toLowerCase();

/** A mail service anyone can sign up for: a shared domain there is not a business. */
export const isPublicMailDomain = (domain: string): boolean => PUBLIC_MAIL.has(domain.toLowerCase());

/** The guests in `emails` who are outside the business: not one of its own
 *  Google accounts or mailboxes, and not at a business domain one of those uses. */
export function outsideGuests(cfg: { google?: ReadonlyArray<{ email?: string }>; mailboxes?: GoogleAccessConfig['mailboxes'] }, emails: readonly string[]): string[] {
  const own = [...(cfg.google ?? []).map((a) => a.email), ...(cfg.mailboxes ?? []).map((m) => m.address)].filter((e): e is string => typeof e === 'string' && e.includes('@')).map((e) => e.toLowerCase());
  const ownSet = new Set(own);
  const domains = new Set(own.map(domainOf).filter((d) => !isPublicMailDomain(d)));
  return [...new Set(emails.map((e) => e.trim()).filter(Boolean))].filter((e) => !ownSet.has(e.toLowerCase()) && !domains.has(domainOf(e)));
}

/** How a member may reach people outside the business from the calendar: its email Sending choice. */
export function guestSending(cfg: GoogleAccessConfig, agentId: string): SendingMode {
  const email = cfg.agentCapabilities?.[agentId]?.email;
  return email && email.enabled !== false ? sendingMode({ send: email.send === true, sending: email.sending }) : 'draft';
}

/** When an event is, and what an invited guest sees with it. */
export interface HeldEventNow {
  start?: string; end?: string; timeZone?: string;
  location?: string; meet?: boolean;
  /** The event is a whole repeating series: Google's recurrence lines, and
   *  `start` is its first date. */
  recurrence?: string[];
  /** One date of a repeating series. */
  oneDate?: boolean;
}

/**
 * A calendar change that reaches people outside the business, held for the
 * owner because the member's email is set to Send on approval (owner,
 * 2026-12-11). The card shows exactly what changes; Approve has the app make
 * this change at Google, as the tool checked it, and tell the member.
 */
export interface HeldCalendarChange {
  id: string;
  agentId: string;
  accountId: string;
  /** The account's address, shown on the card. */
  account: string;
  /** As the member gave it (not encoded); primary when none. */
  calendarId: string;
  eventId: string;
  /** The event's title when it was held, and its Google link. */
  title: string;
  link?: string;
  /** change: edit the event; cancel: delete it and email the guests;
   *  invite: add the outside guests left off a new event. */
  kind: 'change' | 'cancel' | 'invite';
  /** The event as Google had it when it was held, so the card says when it is.
   *  Absent on a card held before this was kept. */
  event?: HeldEventNow;
  /** What the guests will see change, for the card. */
  what: {
    start?: string; end?: string; timeZone?: string;
    title?: string; location?: string; description?: string;
    invite?: string[]; remove?: string[]; meet?: boolean;
    /** How it would repeat. */
    recurrence?: string[];
  };
  /** Google emails the guests about it. */
  notify: boolean;
  /** What the event holds that outside guests get only with the owner's yes
   *  (outgoingSecrets.ts), by kind and never the value: held on Can send too. */
  holds?: HeldKind[];
  /** The event's own words that hold it, when "what" does not show them. */
  says?: string;
  /** For change: the fields sent to Google on Approve. */
  patch?: Record<string, unknown>;
  /** making while the app makes it, so a second press does nothing. */
  state: 'waiting' | 'making';
  created: number;
}

/** The card asks for a new time, so Find another time can answer it (owner, 2026-12-15). */
export const asksNewTime = (h: Pick<HeldCalendarChange, 'kind' | 'what'>): boolean => h.kind === 'change' && !!(h.what.start || h.what.end);
