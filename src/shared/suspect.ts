/**
 * An ask about someone the team suspects, or about a change to where money
 * goes (docs/designs/suspected-scam-cards.md; owner, 2026-12-22: the card said
 * only "probably a scam", linked no record, and made the suspect's address a
 * link that starts an email to them).
 *
 * Michael marks the ask:
 *   "suspect": {"who": "...", "why": ["..."], "said": "...", "money": true, "confirm": "..."}
 * or, when its scam or bank words are about something else, "notSuspect": true.
 *
 * One reader for the card, the card detail, the email tab and Michael's checks
 * (ownerRequests.ts), so they can't disagree. It never throws.
 */
import { sourcesOf } from './askSources';
import { emailIdsIn } from './emailLink';

export interface Suspect { who: string; why: string[]; said: string; money: boolean; confirm: string }

/** Reasons a card shows. */
export const WHY_MAX = 3;
/** Characters of the stranger's words a card shows; the ask keeps them all. */
export const SAID_SHOWN = 400;

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** The suspect an ask is marked with, whatever shape Michael wrote it in; null
 *  when it is not marked. */
export function suspectOf(entry: unknown): Suspect | null {
  const e = (entry && typeof entry === 'object' ? entry : {}) as { suspect?: unknown; money?: unknown; confirm?: unknown };
  const raw = e.suspect;
  if (!raw) return null;
  const o = (typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const why = (Array.isArray(o.why) ? o.why : [o.why]).map(text).filter(Boolean).slice(0, WHY_MAX);
  return { who: text(o.who) || text(raw), why, said: text(o.said), money: o.money === true || e.money === true, confirm: text(o.confirm) || text(e.confirm) };
}

const SCAM_WORDS = /\b(scam\w*|phish\w*|fraud\w*|spoof\w*|impersonat\w*|suspected|look-?alike|(?:fake|bogus) (?:invoice|e-?mail|sender|site|website|alert|enquiry|inquiry|message|account|request)s?)\b/i;

const PAY = String.raw`(?:bank(?:ing)?|payment|remittance|wire|ach|routing|direct deposit|zelle|venmo|paypal|payout)`;
const DETAIL = String.raw`(?:accounts?|details?|numbers?|instructions?|info(?:rmation)?|address)`;
const MONEY_WORDS: readonly RegExp[] = [
  new RegExp(String.raw`(?<!\bopen(?:ing)? (?:a |an |the |our )?)\b(?:new|changed|updated|different) (?:${PAY} ){1,2}${DETAIL}\b`, 'i'),
  new RegExp(String.raw`\b${PAY} (?:${DETAIL} )?(?:(?:has|have|is|are|was|were) )?(?:now )?(?:changed|changing|different)\b`, 'i'),
  /\b(?:new|changed|updated|different) (?:iban|sort code)\b|\b(?:iban|sort code) (?:has |have )?changed\b/i,
  /\b(?:chang(?:ed|ing)|switch(?:ed|ing)|moved) banks?\b/i,
  /\b(?:pay|wire|transfer|send)\b[^.\n]{0,60}\b(?:new|different) (?:bank )?(?:account|link)\b/i
];

const isMoneyChange = (s: string): boolean => MONEY_WORDS.some((re) => re.test(s));

/** Everything the ask says to the owner: title, question, parts, options. */
function askSays(entry: object, title: string): string {
  const e = entry as { q?: unknown; parts?: unknown; options?: unknown };
  const out = [title, text(e.q)];
  for (const list of [e.parts, e.options]) if (Array.isArray(list)) for (const x of list) {
    const o = (x && typeof x === 'object' ? x : {}) as { q?: unknown; label?: unknown };
    out.push(text(o.q), text(o.label));
  }
  return out.filter(Boolean).join('\n');
}

const DATES = /\b\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*(?: \d{4})?\b|\b20\d\d-\d\d-\d\d\b|\b20\d\d\b/gi;

/** Whether a source's id is a record's own number ("HubSpot contact 1234",
 *  "cus_NffrFeUfNV2Hib") and not its name, an address or a date. */
export function isRecordId(id: string): boolean {
  if (id.includes('@')) return false;
  const s = id.replace(DATES, '').replace(/\b\d+ results?\b/gi, '');
  return /(?<![\w.])#?\d{3,}(?![\w.]*\.\w)/.test(s) || /\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{10,}\b/.test(s);
}

/** Systems whose tools give each record's own link, so its number alone is a
 *  link left behind (seen live, 2026-12-22). */
const GIVES_LINKS = /\b(hubspot|github)\b/i;

/* ───────────────────────── What opens on a suspect's card ───────────────────────── */

/** Pages that show the office its own records. A fake alert often quotes such a
 *  site as its own, which must not close the real record. */
const RECORD_HOSTS = new Set(['app.hubspot.com', 'qbo.intuit.com', 'dashboard.stripe.com', 'github.com', 'mail.google.com']);
/** Sites where anyone can put a page, take a payment or hide an address. */
const OPEN_TO_ANYONE = [
  'docs.google.com', 'drive.google.com', 'sites.google.com', 'forms.gle', 'dropbox.com', 'onedrive.live.com', '1drv.ms',
  'sharepoint.com', 'notion.so', 'notion.site', 'box.com', 'wetransfer.com',
  'buy.stripe.com', 'checkout.stripe.com', 'invoice.stripe.com', 'paypal.me', 'bit.ly', 'tinyurl.com', 't.co', 'lnkd.in'
];

const on = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
const webHost = (url: string): string | null => {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : null; } catch { return null; }
};
const DOMAIN = /(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}/gi;
// An address may be written so it can't be clicked: evil[.]example.
const domainsIn = (s: string): string[] => (s.replace(/\[\.\]|\(\.\)/g, '.').toLowerCase().match(DOMAIN) ?? []).map((d) => d.replace(/^www\./, ''));

function webOpens(url: string, s: Suspect): boolean {
  const host = webHost(url);
  if (!host || OPEN_TO_ANYONE.some((d) => on(host, d))) return false;
  if (s.said.includes(url)) return false;
  if (RECORD_HOSTS.has(host)) return true;
  return ![...domainsIn(s.who), ...domainsIn(s.said)].some((d) => on(host, d));
}

/** A file the office shows as text in its own tab. Any other may be what the
 *  stranger sent, saved from their email. */
export const suspectFileOpens = (path: string): boolean => /\.(md|txt|csv)$/i.test(path.trim());

/** What may open on a card, given its entries: null when none is a suspect, so
 *  the card is as any other; else a test for a web address, true only for a
 *  source of the card that is not the stranger's own. */
export function suspectLinks(entries: readonly unknown[] | undefined): ((url: string) => boolean) | null {
  const suspects = (entries ?? []).map(suspectOf).filter((s): s is Suspect => !!s);
  if (!suspects.length) return null;
  const same = (u: string): string => { try { return new URL(u).href; } catch { return u; } };
  const urls = new Set<string>();
  for (const e of entries ?? []) for (const s of sourcesOf(e).items) {
    if (s.kind === 'web' && suspects.every((x) => webOpens(s.url, x))) urls.add(same(s.url));
  }
  return (url) => urls.has(same(url));
}

/** Whether any card marks as a suspect the ask that cites this email. */
export function emailIsSuspect(cards: readonly { humanQA?: readonly unknown[] }[], messageId: string): boolean {
  const id = messageId.toLowerCase();
  return cards.some((c) => (c.humanQA ?? []).some((e) => suspectOf(e) && emailIdsIn(JSON.stringify(e)).has(id)));
}

/* ───────────────────────── What Michael still has to add ───────────────────────── */

/** What an open ask about a suspect lacks, in words for Michael; '' when
 *  nothing. An ask only its words give away is asked to be marked. */
export function suspectNeeds(entry: unknown, title = ''): string {
  if (!entry || typeof entry !== 'object') return '';
  const e = entry as { notSuspect?: unknown; noSource?: unknown; kind?: unknown };
  const says = askSays(entry, title);
  const s = suspectOf(entry);
  if (!s) {
    if (e.notSuspect === true || e.kind === 'foundation') return '';
    if (isMoneyChange(says)) return 'mark it: "suspect" if someone asks to change where money goes, else "notSuspect"';
    return SCAM_WORDS.test(says) ? 'mark it: "suspect" or "notSuspect"' : '';
  }
  const { items } = sourcesOf(entry);
  const needs: string[] = [];
  if (!s.why.length) needs.push('"why"');
  if (!s.said && !items.some((x) => x.kind === 'email')) needs.push('"said"');
  const opens = suspectLinks([entry]);
  const found = items.some((x) => (x.kind === 'web' ? !!opens?.(x.url)
    : x.kind === 'email' ? true
    : x.kind === 'file' ? suspectFileOpens(x.url)
    : x.kind === 'named' && isRecordId(x.id) && !GIVES_LINKS.test(`${x.label} ${x.id}`)));
  if (!found && e.noSource !== true) needs.push('a source on this ask with the record\'s own link (HubSpot and GitHub give one), or its number where the system has no link');
  if (!s.confirm && (s.money || isMoneyChange([says, s.said, ...s.why].join('\n')))) needs.push('"confirm"');
  return needs.length ? `needs ${needs.join(', ')}` : '';
}
