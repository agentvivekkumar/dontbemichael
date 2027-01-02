/**
 * A link to one email in a connected mailbox (docs/designs/original-email-view.md).
 *
 * A member's mail `read` gives one ready to paste, `[Dana Ortiz, 27 Oct](email:<mailbox id>/<Message-ID>)`,
 * and members and Michael carry it into the filing and the ask like a web
 * link. A card shows it as an Email chip; the chip opens the email itself in
 * an office tab, fetched by main from the owner's mailbox, read only.
 *
 * The Message-ID header is the reference, not the tool's `folder:uid` id:
 * archiving moves a message and gives it a new uid, its Message-ID stays.
 * Main parses every link again and never trusts the renderer's.
 */
import { clipUnits } from './cutText';

export const EMAIL_SCHEME = 'email:';

/** RFC 5322 keeps a header line within 998 characters. */
export const MESSAGE_ID_MAX = 998;

/** How many units of a link's words show on the chip. */
export const EMAIL_LABEL_MAX = 60;

export interface EmailRef { mailbox: string; messageId: string }
/** The mailbox of an email that a card on an employee's screen passes on: not a
 *  real one, so nothing of the office's mailbox is named there. */
export const PASSED_ON = 'passed-on';

/** What the owner's tab receives for one email (main to renderer). */
export interface OriginalEmail {
  /** The mailbox's own address, for the tab's meta line. */
  mailboxAddress: string;
  fromName: string;
  fromAddress: string;
  to: string;
  cc: string;
  subject: string;
  /** ISO time, or '' when the email has no usable date. */
  date: string;
  /** The HTML body as sent, or null for a text only email. */
  html: string | null;
  text: string;
  attachments: Array<{ name: string; size: number }>;
  /** `cid:` pictures carried inside the email, as data URIs, by content id. */
  inline: Record<string, string>;
  /** Over the size the app parses whole: headers and text only. */
  large: boolean;
  /** Passed on by an email about someone suspected: nothing in it opens. */
  suspect?: true;
}

export type OriginalFailure = 'broken' | 'mailbox' | 'message' | 'auth' | 'blocked' | 'network' | 'unknown';

export type OriginalResult =
  | { ok: true; email: OriginalEmail; gmailUrl: string | null }
  | { ok: false; reason: OriginalFailure; gmailUrl: string | null };

/** The owner only calls main answers for the email tab. */
export const EMAIL_IPC = { original: 'mail:original', pictures: 'mail:originalPictures', cancel: 'mail:originalCancel', openAttachment: 'mail:openAttachment' } as const;

/** Opening one of an email's attachments from its tab (source-attachments.md):
 *  opened in its own app, or why not. `kind`: not a kind the office takes in
 *  (a program, a script, an archive, a web page, a file with macros). */
export type OpenAttachmentResult =
  | { ok: true }
  | { ok: false; reason: 'kind' | 'too-big' | 'failed' | 'broken'; gmailUrl: string | null };

const MAILBOX_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;

/**
 * True for a Message-ID the searches can carry safely: `<local@domain>`, at
 * most 998 characters, and no space, quote, backslash or line break. Legal
 * ones with those are rare; their email gets no link and is named in words.
 */
export function isSafeMessageId(id: string): boolean {
  return id.length >= 5 && id.length <= MESSAGE_ID_MAX && /^<[^<>\s"\\@]+@[^<>\s"\\@]+>$/.test(id);
}

/** The link's address part, or null when the mailbox id or Message-ID won't do. */
export function emailHref(ref: EmailRef): string | null {
  if (!MAILBOX_ID.test(ref.mailbox) || !isSafeMessageId(ref.messageId)) return null;
  return `${EMAIL_SCHEME}${ref.mailbox}/${encodeURIComponent(ref.messageId)}`;
}

/** The mailbox and Message-ID an `email:` link names, or null for anything else. */
export function parseEmailHref(href: string): EmailRef | null {
  if (typeof href !== 'string' || href.slice(0, EMAIL_SCHEME.length).toLowerCase() !== EMAIL_SCHEME) return null;
  const rest = href.slice(EMAIL_SCHEME.length);
  const slash = rest.indexOf('/');
  if (slash < 1) return null;
  const mailbox = rest.slice(0, slash);
  let messageId: string;
  try { messageId = decodeURIComponent(rest.slice(slash + 1)); } catch { return null; }
  if (!MAILBOX_ID.test(mailbox) || !isSafeMessageId(messageId)) return null;
  return { mailbox, messageId };
}

/** An email link as a member writes it: the ready to paste `[words](email:...)`
 *  a read gives, `<email:...>`, or the bare `email:...`. Null for anything
 *  else. The words come back clipped, as a chip shows them. */
export function readEmailLink(v: unknown): (EmailRef & { label?: string }) | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  const md = /^\[([^\]\r\n]*)\]\(\s*<?(email:[^\s<>()]+)>?\s*\)$/i.exec(s);
  const href = md ? md[2] : s.replace(/^<(.*)>$/, '$1');
  const ref = parseEmailHref(href);
  if (!ref) return null;
  const label = md ? clipUnits(md[1].replace(/\s+/g, ' ').trim(), EMAIL_LABEL_MAX).trim() : '';
  return label ? { ...ref, label } : ref;
}

/** A description that names an email by its bare `email:` address (older
 *  cards do) gets it as a link with `words`, so it shows as an Email chip.
 *  One already inside a Markdown link or angle brackets is left as it is, and
 *  a sentence's closing mark after it stays outside the link. */
export function linkBareEmails(text: string, words: string): string {
  // Not a Markdown link's own target, `](email:`: only that "(" is skipped,
  // so an address in brackets in a sentence, "(email:...)", is still linked.
  return text.replace(/(^|\]\(|[^<\w/:])(email:[a-z0-9][a-z0-9-]{0,59}\/[^\s()<>[\]]+)/gi, (all: string, pre: string, href: string) => {
    if (pre === '](') return all;
    const [, address, tail] = /^(.*?)([.,;:!?'"]*)$/.exec(href) as RegExpExecArray;
    return parseEmailHref(address) ? `${pre}[${words}](${address})${tail}` : all;
  });
}

/** Every email link inside some text (a card as JSON included), by
 *  Message-ID in lower case: the same email joins across mailboxes and
 *  however the link was spelled (docs/designs/mixed-topic-messages.md, S13). */
export function emailIdsIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/email:[a-z0-9][a-z0-9-]{0,59}\/[^\s()<>[\]"\\]+/gi)) {
    const ref = parseEmailHref(m[0].replace(/[.,;:!?']+$/, ''));
    if (ref) out.add(ref.messageId.toLowerCase());
  }
  return out;
}

/** Cards by the emails they cite (E1): built once per card list, so each
 *  card detail and email view looks its emails up instead of scanning. */
export function cardsByEmail<T>(cards: readonly T[], textOf: (card: T) => string): Map<string, T[]> {
  const index = new Map<string, T[]>();
  for (const card of cards) {
    for (const id of emailIdsIn(textOf(card))) {
      const list = index.get(id);
      if (list) list.push(card); else index.set(id, [card]);
    }
  }
  return index;
}

/** The cards that cite any of `ids`, other than `self`, each once, newest
 *  first by `at`. */
export function cardsCiting<T>(index: Map<string, T[]>, ids: Iterable<string>, self: T | null, at: (card: T) => string): T[] {
  const seen = new Set<T>();
  for (const id of ids) for (const c of index.get(id.toLowerCase()) ?? []) if (c !== self) seen.add(c);
  return [...seen].sort((a, b) => (Date.parse(at(b)) || 0) - (Date.parse(at(a)) || 0));
}

/** A tab's key for one email, the same however the link was spelled. */
export function emailTabId(ref: EmailRef): string {
  return `${EMAIL_SCHEME}${ref.mailbox}/${ref.messageId.toLowerCase()}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The name in "Dana Ortiz <dana@x.com>", else the address. A comma inside a
 *  quoted name, "Ortiz, Dana" <dana@x.com>, is part of the name. Read by
 *  index, not a pattern, so a long hostile From header costs linear time. A
 *  name with quotes inside it, "Dana "DJ" Ortiz", keeps them rather than
 *  falling back to the raw header with its address. */
export function senderName(from: string): string {
  const text = String(from ?? '').trim();
  const close = text.startsWith('"') ? text.indexOf('"', 1) : -1;
  const comma = text.indexOf(',', close + 1);
  const s = (comma < 0 ? text : text.slice(0, comma)).trim();
  const open = s.lastIndexOf('<');
  if (open < 0 || !s.endsWith('>')) return s;
  const address = s.slice(open + 1, -1);
  if (address.includes('>')) return s;
  let name = s.slice(0, open).trim();
  if (name.startsWith('"')) name = name.slice(1);
  if (name.endsWith('"')) name = name.slice(0, -1);
  return name.trim() || address.trim();
}

/** The words a link shows: the sender and a short date, "Dana Ortiz, 27 Oct",
 *  in the Mac's own time. No brackets or line breaks, cut at 60 units. */
export function emailLabel(from: string, isoDate: string): string {
  const who = senderName(from).replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Email';
  const d = isoDate ? new Date(isoDate) : null;
  const when = d && !Number.isNaN(d.getTime()) ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : '';
  return clipUnits(when ? `${who}, ${when}` : who, EMAIL_LABEL_MAX).trim();
}

/** The ready to paste link a read gives, or null when the email can't have one. */
export function emailLinkFor(mailbox: string, msg: { from?: string; date?: string; messageId?: string }): string | null {
  const href = emailHref({ mailbox, messageId: String(msg.messageId ?? '') });
  if (!href) return null;
  return `[${emailLabel(String(msg.from ?? ''), String(msg.date ?? ''))}](${href})`;
}

/** Gmail's search for one exact message, in the right signed in account. */
export function gmailMessageUrl(address: string, messageId: string): string {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(address)}#search/rfc822msgid%3A${encodeURIComponent(messageId)}`;
}
