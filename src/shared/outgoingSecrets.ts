/**
 * What an email, reply or calendar invite may not carry to people outside the
 * business without the owner's yes (docs/designs/outgoing-secrets.md, owner
 * 2026-12-31): a password or key, a card number, a government ID number or an
 * access code. The shapes are the fixed patterns (dataClasses.ts), read for
 * ordinary business mail:
 *
 * - a bank account number goes, since an invoice carries the business's own;
 * - a private link goes, since invites, resets and signing links are ordinary;
 * - a meeting's own passcode or dial in PIN goes, since every Zoom and Teams
 *   invite carries one.
 *
 * Pure: no fs, no electron.
 */
import { BLANKED, fixedSpans, readable, type FixedSpan } from './dataClasses';
import { stripQuoted } from './replyParts';

export const HELD_KINDS = ['secrets', 'card', 'id', 'code'] as const;
export type HeldKind = (typeof HELD_KINDS)[number];

const HELD_PHRASE: Record<HeldKind, string> = {
  secrets: 'a password or key',
  card: 'a card number',
  id: 'a government ID number',
  code: 'an access code'
};

/** "a password or key and a card number", for what the app tells a member.
 *  Never the value. */
export function heldWords(kinds: readonly HeldKind[]): string {
  const w = HELD_KINDS.filter((k) => kinds.includes(k)).map((k) => HELD_PHRASE[k]);
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] ?? '';
}

const isHeld = (s: FixedSpan): boolean => (HELD_KINDS as readonly string[]).includes(s.kind);

/** A key known by its make, not by a label beside it: held even inside a link. */
const MADE_KEY = /^(?:sk-|sk_live_|rk_live_|AKIA|gh[pousr]_|github_pat_|xox[a-z]-|AIza|SG\.|hf_|glpat-|npm_|xapp-|whsec_|b[km]_|-----BEGIN|https:\/\/hooks\.slack)/;
const madeKey = (v: string): boolean => MADE_KEY.test(v);

const URL_RE = /https?:\/\/[^\s<>"'”’)\]]+/gi;
/** The name and password a web address signs in with, before its @.
 *  That is a password, not a private link. */
const LOGIN_BEFORE = /^https?:\/\/[^\s/?#@]*:$/i;
/** "Password: https://..." and "your password: www...": a link, not a password. */
const LINK_VALUE = /[:=]\s*["'“‘<(]?(?:https?:\/\/|www\.)/i;

// ── A meeting's own passcode ────────────────────────────────────────────────

/** Something that says a meeting is being joined. */
const MEETING = /\b(?:zoom(?:gov)?\.(?:us|com)|teams\.(?:microsoft|live)\.com|meet\.google\.com|webex\.com|gotomeet(?:ing)?\.(?:me|com)|bluejeans\.com|whereby\.com|chime\.aws|ringcentral\.com)\b|\b(?:meeting|webinar|conference) (?:id|number)\b|\bdial(?:ing)?[ -]?in\b/gi;
/** The passcode's own label, right before its value. */
const MEETING_LABEL = /(?:^|[\s|,;.(*•·-])(?:(?:meeting|webinar|zoom|teams|webex|conference|host|participant|attendee)\s+)?(?:pass ?code|password|pwd|pin|access code)\s*(?:is|:|=|#)?\s*["'“‘]?$/i;
/** A word for something else that opens, between the meeting and the value. */
const NOT_MEETING = /\b(?:wi-?fi|doors?|gates?|alarms?|safes?|locks?|lockbox|accounts?|admin|log[ -]?in|sign[ -]?in|user ?names?|portal|servers?|routers?|vpn|bank|cards?|cvv|cvc)\b/i;
const VALUE = /[^\s:=]\S*$/;
/** How far from the meeting a passcode may stand. */
const MEETING_LINES = 4;
const MEETING_CHARS = 400;

function meetingPasscode(t: string, s: FixedSpan): boolean {
  if (s.kind !== 'code' && s.kind !== 'secrets') return false;
  // A span is the value alone or "password: value"; the label is before it.
  const value = VALUE.exec(t.slice(s.start, s.end))?.[0] ?? '';
  if (value.length < 3 || value.length > 12 || madeKey(value)) return false;
  const at = s.end - value.length;
  if (!MEETING_LABEL.test(t.slice(Math.max(0, at - 60), at))) return false;
  const near = (part: string, marker: RegExpMatchArray | undefined): boolean => !!marker && part.split('\n').filter((l) => l.trim()).length <= MEETING_LINES + 1 && !NOT_MEETING.test(part);
  const from = Math.max(0, at - MEETING_CHARS);
  const before = t.slice(from, at);
  const last = [...before.matchAll(MEETING)].at(-1);
  if (last && near(before.slice(last.index!), last)) return true;
  // "Passcode 482913, meeting ID 812 3456 7890": the meeting right after it.
  const after = t.slice(s.end, s.end + 120);
  const next = [...after.matchAll(MEETING)][0];
  const line = before.slice(before.lastIndexOf('\n') + 1);
  return !!next && after.slice(0, next.index!).split('\n').length <= 2 && !NOT_MEETING.test(line + after.slice(0, next.index!));
}

const KEY_FILE = /^-----BEGIN [A-Z ]*PRIVATE KEY-----$/;
/** A pasted key file is found by its first line; the key is what follows. With
 *  no last line the rest of the text goes, since where it ends can't be told. */
function wholeKey(t: string, s: FixedSpan): FixedSpan {
  if (!KEY_FILE.test(t.slice(s.start, s.end))) return s;
  const end = /-----END [A-Z ]*PRIVATE KEY-----/.exec(t.slice(s.end));
  return { ...s, end: end ? s.end + end.index + end[0].length : t.length };
}

/** The spans of a readable text that need the owner's yes. */
function heldSpans(t: string): FixedSpan[] {
  const found = fixedSpans(t).filter(isHeld);
  if (!found.length) return found;
  const urls = [...t.matchAll(URL_RE)].map((m) => ({ start: m.index!, end: m.index! + m[0].length }));
  return found.filter((s) => {
    const text = t.slice(s.start, s.end);
    if (s.kind === 'secrets' || s.kind === 'code') {
      // A token inside a link is a private link, unless it is a key by its make
      // or the password the address signs in with.
      const url = urls.find((u) => s.start >= u.start && s.end <= u.end);
      const login = !!url && t[s.end] === '@' && LOGIN_BEFORE.test(t.slice(url.start, s.start));
      if (!madeKey(text) && !login && (url || LINK_VALUE.test(text))) return false;
    }
    return !meetingPasscode(t, s);
  }).map((s) => wholeKey(t, s));
}

export interface HeldFind { kind: HeldKind; value: string }

/** Spaces read the same however a mail program wrapped or quoted them. */
const flat = (v: string): string => v.replace(/\n[ \t]*(?:>[ \t]*)+/g, '\n').replace(/\s+/g, ' ').trim();

/** What in the text needs the owner's yes, with the values, for comparing two
 *  texts. Never log, store or say a value. */
export function heldFinds(text: unknown): HeldFind[] {
  const t = readable(text);
  return heldSpans(t).map((s) => ({ kind: s.kind as HeldKind, value: flat(t.slice(s.start, s.end)) }));
}

const kindsOf = (finds: readonly { kind: HeldKind }[]): HeldKind[] => HELD_KINDS.filter((k) => finds.some((f) => f.kind === k));

/** The kinds in the text that need the owner's yes. */
export function heldKinds(text: unknown): HeldKind[] { return kindsOf(heldFinds(text)); }

/** The kinds in `text` that `known` does not already show. */
export function newHeldKinds(text: unknown, known: string): HeldKind[] {
  const finds = heldFinds(text);
  if (!finds.length) return [];
  const have = new Set(heldFinds(known).map((f) => f.value));
  return kindsOf(finds.filter((f) => !have.has(f.value)));
}

/** The text with every such value taken out, for a log, a title, a note or a
 *  message. Text without one comes back exactly as given. */
export function blankHeld(text: string): string {
  const t = readable(text);
  const spans = heldSpans(t).sort((a, b) => a.start - b.start);
  if (!spans.length) return text;
  let out = '';
  let at = 0;
  for (const s of spans) {
    if (s.end <= at) continue;
    if (s.start >= at) out += t.slice(at, s.start) + BLANKED;
    at = s.end;
  }
  return out + t.slice(at);
}

// ── Quoted text of the email being answered ─────────────────────────────────

const REPLY_SUBJECT = /^\s*(?:re|aw|sv|antw|res?p?)\s*:/i;

export interface HeldInEmail {
  /** What needs the owner's yes if nothing below clears it. */
  kinds: HeldKind[];
  /** True when every find stands only in quoted lines or a "Re:" subject:
   *  `quotedFrom` then says whether it really came from the email answered. */
  onlyQuoted: boolean;
}

/** What an email holds, before looking at the email it answers. */
export function heldInEmail(subject: string, body: string): HeldInEmail {
  const kinds = heldKinds(`${subject}\n${body}`);
  // The words the member wrote itself, without the lines it quotes.
  const own = `${REPLY_SUBJECT.test(subject) ? '' : subject}\n${stripQuoted(body)}`;
  return { kinds, onlyQuoted: kinds.length > 0 && !heldKinds(own).length };
}

/** Whether every value the email quotes is in the email it answers. A quote
 *  that isn't there is the member's own words in quote marks. */
export function quotedFrom(subject: string, body: string, answered: string): boolean {
  const source = flat(readable(answered));
  return heldFinds(`${subject}\n${body}`).every((f) => source.includes(f.value));
}
