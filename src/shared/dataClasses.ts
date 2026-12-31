/**
 * The fixed patterns for private data that has a shape (an email, a card
 * number, a key). Two readers, two lists:
 *
 * - `patternHits`: everything that looks like private data, for the GitHub and
 *   local git checks (its keys and passwords are the same list as below), and as a hint to the privacy check ("a phone number is
 *   in it").
 * - `fixedHit`: what never goes to the internet, whatever the owner chose
 *   (docs/designs/privacy-card-that-explains-itself.md). Nobody can say yes to
 *   one, so each shape here is exact: a tracking, order or phone number must
 *   never read as a card or an account.
 *
 * Who a fact is about, and whether it is private, is not a shape: that is the
 * privacy check's own judgment (shared/privacyRule.ts).
 *
 * Pure: no fs, no electron.
 */

/** The kinds the patterns name. The privacy history still holds older ones
 *  (names, companies, quoted and so on), shown by their labels. */
export type DataClassId = 'contact' | 'money' | 'accounts' | 'secrets';

export interface PatternHit { classId: DataClassId }

/** Luhn check for a card number. */
function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const isCard = (digits: string): boolean => digits.length >= 13 && digits.length <= 19 && luhn(digits);
/** How card numbers start: Visa 4, Mastercard 51 to 55 and 22 to 27, Amex 34
 *  and 37, Diners 30, 36 and 38, JCB 35, Discover 6011 and 65, UnionPay 62.
 *  Lists of round numbers and years mostly start otherwise, so they are not
 *  read as a card (owner review: a list of price tiers read as one). */
const CARD_START = /^(?:4|5[1-5]|2[2-7]|3[04-8]|6011|6[25])/;

/**
 * Whether a run of digit groups holds a card number: the whole run, one solid
 * group, or groups printed the way cards are (four digits that start like a
 * card, then groups of four to six, the last of any length). Reading only the
 * whole run missed a card written next to its expiry, its security code or
 * another number ("4111 1111 1111 1111 12/27"): the extra digits failed the
 * Luhn check.
 */
function hasCard(run: string): boolean {
  const groups = run.split(/[ -]/);
  if (isCard(groups.join(''))) return true;
  for (let i = 0; i < groups.length; i++) {
    if (isCard(groups[i])) return true;
    if (groups[i].length !== 4 || !CARD_START.test(groups[i])) continue;
    let digits = groups[i];
    for (let j = i + 1; j < groups.length && digits.length < 19; j++) {
      digits += groups[j];
      if (isCard(digits)) return true;
      // A group outside four to six digits can only end a card.
      if (groups[j].length < 4 || groups[j].length > 6) break;
    }
  }
  return false;
}

// The part before the @ is at most 64 characters (the email standard's limit).
// Unbounded, a long run with no @ in it (digits, a key, a pasted blob) was
// scanned to its end from every character: 60,000 of them took 1.5 s on the
// main thread. Bounded, an address hidden at the end of a long run still matches.
const EMAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
// A phone number: an optional +country code, then 9 to 15 digits in groups.
const PHONE = /(?:^|[^\w])(\+?\d[\d\s().-]{7,}\d)(?![\w])/g;
// Digit groups joined by one space or hyphen: "4111 1111 1111 1111 12/27".
const DIGIT_RUN = /\d+(?:[ -]\d+)*/g;
const IBAN = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b/;
const US_SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const SECRETS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAIza[0-9A-Za-z_-]{30,}/,
  /\bb[km]_[a-z]+[0-9]+_[A-Za-z0-9]{8,}/,
  // Stripe (secret and restricted; a pk_ key is public), SendGrid, Hugging Face,
  // GitLab, GitHub's longer kind, npm, a Slack app and a Stripe webhook.
  /\b[sr]k_(?:live|test)_[A-Za-z0-9]{10,}/,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/,
  /\bhf_[A-Za-z0-9]{30,}/,
  /\bglpat-[A-Za-z0-9_-]{16,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bnpm_[A-Za-z0-9]{30,}/,
  /\bxapp-[A-Za-z0-9-]{20,}/,
  /\bwhsec_[A-Za-z0-9+/=]{20,}/,
  // A Slack webhook address: whoever has it can post.
  /\bhttps:\/\/hooks\.slack(?:-gov)?\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9/_-]{20,}/,
  // A login token (JWT): "eyJ", which is {" in base64, then two dots.
  /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]*/,
  // The key with its lines, so none of it stays in what the app keeps.
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----(?:(?:[^-]|-(?!----)){1,8000}-----END [A-Z ]{0,30}PRIVATE KEY-----)?/
];

// What stands where a secret would: "<your-password>", "${API_KEY}", "********",
// YOUR_KEY_HERE, a read from the settings, or a word about the secret. Each form
// holds nothing of a real value: "${KEY:-abc123}" carries one, so it is not here.
const STAND_IN = new RegExp(`^(?:${[
  '<[a-z][a-z _.-]*>?', '\\[[a-z][a-z _-]*\\]?', '\\{\\{?[a-z_ .]*\\}?\\}?', '\\$\\{[a-z_][\\w.]*(?:\\}|:\\?.*)?', '\\$\\{\\{.*', '\\$\\([a-z].*', '%[a-z_]+%', '[*•.x#_-]{3,}',
  '(?:your|insert|enter)[_-][a-z_-]+', '(?:my|the|some)[_-](?:[a-z]+[_-])?(?:password|passwd|pwd|secret|token|key)', '[a-z]+(?:[_-][a-z]+)*[_-]here', '(?:replace|change)[_-]?(?:me|this|it)',
  '(?:process\\.env|os\\.environ|os\\.getenv|getenv|import\\.meta\\.env|env|secrets|vars|config|settings)(?:\\.get)?[.([]+["\']?[a-z_][a-z_.]*["\']?[\\])]*', '[a-z_][a-z_.]*\\(\\)', '/run/secrets/[\\w.-]+',
  'true|false|null|none|undefined|required|optional|string|number|boolean|redacted|removed|hidden|masked|example|placeholder|password|passwd|pass|secret|token|incorrect|invalid|missing|expired|encrypted|disabled|enabled|changed|updated|revoked|always|never|should|please'
].join('|')})$`, 'i');
const SHELL_NAME = /^\$[A-Z_][A-Z0-9_]*$/;
/** Whether a value only stands in for a secret, with or without the quote,
 *  bracket or full stop of the text it sits in. */
function standIn(value: string): boolean {
  for (let v = value.replace(/^["'`]+/, '').slice(0, 200); v; v = v.slice(0, -1)) {
    if (STAND_IN.test(v) || SHELL_NAME.test(v)) return true;
    if (!/["'`.,;:!?)\]}]$/.test(v)) return false;
  }
  return false;
}

const mixed = (v: string): boolean => /\d/.test(v) && /[A-Za-z]/.test(v);
// A value is judged by its first 1,000 characters and then taken whole (the REST
// of it). Read to its end each time, "password=password=..." over a long text was
// scanned again from every one of them.
const LABEL = /\b(?:password|passwd|pwd|api[_ -]?key|secret|token)\s*[:=]\s*(\S{6,1000})/gi;
const LABEL_REST = /\S*/y;
// The same under the longer names settings files give it: DB_PASSWORD=...,
// "client_secret": "...", api_token: ... The name must end there, so
// "token_type" and "password_policy" are not read, and nor is a "next_page_token".
const PASSWORD_NAME = /(?<![\w.-])["']?[\w.-]{0,40}?(?:password|passwd|passphrase|pwd|[_-]pass)["']?\s{0,3}(?:=>|:=|=|:)\s{0,3}["'`]?([^\s"'`,;]{6,200})/gi;
const KEY_NAME = /(?<![\w.-])["']?[\w.-]{0,40}?(?:api[_-]?key|(?:access|secret|private|account|signing|encryption|master)[_-]?key|secret|(?:api|access|auth|refresh|bot|id|session|bearer|deploy|user|service|github|gitlab|npm|slack)[_-]?token)["']?\s{0,3}(?:=>|:=|=|:)\s{0,3}["'`]?([^\s"'`,;]{8,200})/gi;
// A shell line: what follows the = is the value itself, a plain word too.
const SHELL_SET = /(?<![\w.-])[A-Z][A-Z0-9_]{0,40}_(?:PASSWORD|PASSWD|PASSPHRASE|PWD|PASS|SECRET|TOKEN)=["']?([^\s"'`,;]{6,200})/g;
// Code that fetches the value ("hash(x1"), and a folder ("WORK_PWD=/srv/app").
const CALL = /^[A-Za-z_][\w.]*\(/;
const A_PATH = /^[~.]{0,2}(?:\/[\w.-]+){2,}\/?$/;
// A password inside a link of any kind, "scheme://user:pass@host". The same word twice
// (postgres:postgres) is a program's published default, left to the check.
const LINK_LOGIN = /\b[a-z][a-z0-9+.-]{1,20}:\/\/([^\s:/?#@"'<>`,]{0,64}):([^\s/?#"'<>`,]{3,200})@/gi;
// "curl -u user:pass".
const CURL_LOGIN = /\bcurl\b[^\n|;]{0,200}?\s(?:-u|--user)[ =]?["']?([^\s:'"]{1,64}):([^\s'"]{3,200})/g;

/** The matches of a shape whose value is a real one. After any other the search
 *  goes on from its value, which may name the next: "password: password: Maple92". */
function* realValues(t: string, re: RegExp, g: number, ok: (v: string, m: RegExpExecArray) => boolean = () => true, rest?: RegExp): Generator<{ start: number; value: string; whole: string; from: number }> {
  const r = new RegExp(re.source, re.flags);
  for (let m = r.exec(t); m; m = r.exec(t)) {
    const start = m.index + m[0].lastIndexOf(m[g]);
    if (!standIn(m[g]) && ok(m[g], m)) {
      let more = '';
      if (rest) { rest.lastIndex = r.lastIndex; more = rest.exec(t)?.[0] ?? ''; r.lastIndex += more.length; }
      yield { start, value: m[g] + more, whole: m[0] + more, from: m.index };
    } else r.lastIndex = start;
  }
}

/** The keys and passwords the text spells out, each at the place of its value. */
function* secretSpans(t: string): Generator<{ start: number; value: string }> {
  for (const re of SECRETS) for (const m of t.matchAll(new RegExp(re.source, 'g'))) yield { start: m.index!, value: m[0] };
  for (const m of realValues(t, LABEL, 1, undefined, LABEL_REST)) yield { start: m.from, value: m.whole };
  yield* realValues(t, PASSWORD_NAME, 1, (v) => /[A-Za-z]/.test(v) && /[\d!@#$%^&*~]/.test(v) && !CALL.test(v));
  yield* realValues(t, KEY_NAME, 1, (v) => mixed(v) && !CALL.test(v));
  yield* realValues(t, SHELL_SET, 1, (v, m) => !A_PATH.test(v) && (/[A-Za-z]/.test(v) || !m[0].includes('_TOKEN=')));
  yield* realValues(t, LINK_LOGIN, 2, (v, m) => v !== m[1]);
  yield* realValues(t, CURL_LOGIN, 2, (v, m) => v !== m[1]);
}
const LONG_DIGITS = /\b\d{9,}\b/;
// A number grouped in thousands with dots, the European way: "1.234.567".
const THOUSANDS = /^[1-9]\d{0,2}(?:\.\d{3}){2,}$/;

// A decimal digit in any script ("१२३४", "٥٠١"). The patterns above match ASCII
// digits only and NFKC leaves these alone, so an Aadhaar or account number
// typed in Devanagari or Arabic-Indic digits passed as plain text.
const OTHER_DIGIT = /(?![0-9])\p{Nd}/gu;
const IS_DIGIT = /^\p{Nd}$/u;
// Hyphens, dashes and minus signs other than '-'. NFKC turns the non-breaking
// hyphen Word and Outlook put in phone numbers into U+2010, not '-', and keeps
// dashes and the minus sign, so "555‑123‑4567" was not read as a phone.
const OTHER_HYPHEN = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;

/**
 * The ASCII digit for a decimal digit in any script. Unicode encodes every
 * decimal digit in runs of ten, 0 to 9 in order, and back to back runs (the
 * maths digits) are whole runs too, so a digit's value is its distance from
 * the first digit of its stretch, modulo ten. This holds for scripts added
 * later without a table to keep up to date.
 */
function asciiDigit(ch: string): string {
  const cp = ch.codePointAt(0) as number;
  let first = cp;
  while (IS_DIGIT.test(String.fromCodePoint(first - 1))) first--;
  return String((cp - first) % 10);
}

/** The text as the patterns read it. */
export const readable = (text: unknown): string => (typeof text === 'string'
  ? text.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(OTHER_DIGIT, asciiDigit).replace(OTHER_HYPHEN, '-')
  : '');

/**
 * The private data fixed patterns can see, each tied to its class so a
 * refusal names it. Patterns catch only what has a shape (an email, a card
 * number, a key); names and quoted text are left to the AI check.
 */
export function patternHits(text: string): PatternHit[] {
  const hits: PatternHit[] = [];
  // Fullwidth forms and invisible characters must not hide a shape (ship
  // review: an sk- key with a zero width space, a joiner or a Hangul filler
  // inside passed as plain text), and nor must digits in another script or
  // a hyphen that is not '-'.
  const t = readable(text);
  if (!secretSpans(t).next().done) hits.push({ classId: 'secrets' });
  if (EMAIL.test(t)) hits.push({ classId: 'contact' });
  for (const m of t.matchAll(DIGIT_RUN)) {
    if (hasCard(m[0])) { hits.push({ classId: 'money' }); break; }
  }
  if (IBAN.test(t)) hits.push({ classId: 'accounts' });
  if (US_SSN.test(t)) hits.push({ classId: 'accounts' });
  // Shapes that look like digits but are not contact details: dates and
  // times, lists of years, book numbers (ship review: plain questions were
  // refused as phone numbers).
  const plain = t
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' ')
    .replace(/\b(?:ISBN(?:-1[03])?:?\s*)?97[89][- ]?\d{1,5}[- ]?\d{1,7}[- ]?\d{1,7}[- ]?[\dX]\b/gi, ' ')
    .replace(/\b(?:(?:19|20)\d{2}[\s,]+)+(?:19|20)\d{2}\b/g, ' ');
  for (const m of plain.matchAll(PHONE)) {
    const digits = m[1].replace(/\D/g, '');
    // Years, prices and plain counts are not phone numbers: a phone has 9 to
    // 15 digits and either a + or a separator inside it. A count grouped in
    // thousands ("1.234.567.890") is not one either, but only a whole number
    // grouped that way: "555.123.4567" is a dotted phone number.
    if (digits.length >= 9 && digits.length <= 15 && (/^\+/.test(m[1]) || /[\s().-]/.test(m[1])) && !m[1].split(/[\s()]+/).some((n) => THOUSANDS.test(n))) {
      hits.push({ classId: 'contact' });
      break;
    }
  }
  if (LONG_DIGITS.test(plain) && !hits.some((h) => h.classId === 'money' || h.classId === 'accounts')) {
    hits.push({ classId: 'accounts' });
    // A bare run of phone length may be a phone number too.
    if (/\b\d{9,15}\b/.test(plain) && !hits.some((h) => h.classId === 'contact')) hits.push({ classId: 'contact' });
  }
  return hits;
}


/** What never goes out, by kind. */
export const FIXED_KINDS = ['secrets', 'code', 'link', 'card', 'bank', 'id'] as const;
export type FixedKind = (typeof FIXED_KINDS)[number];

/** How each kind reads in a refusal: "it holds {phrase}". */
export const FIXED_PHRASE: Record<FixedKind, string> = {
  secrets: 'a password or key',
  code: 'an access code',
  link: 'a private link',
  card: 'a card number',
  bank: 'a bank account number',
  id: 'a government ID number'
};

/** Where one fixed thing sits in the text as the patterns read it. */
export interface FixedSpan { kind: FixedKind; start: number; end: number }

/** A real card number: its length and opening digits as the card brands issue
 *  them, and Luhn. Luhn alone passes one tracking number in ten. */
function brandCard(digits: string): boolean {
  if (!luhn(digits)) return false;
  switch (digits.length) {
    case 13: return /^4/.test(digits);
    case 14: return /^3[068]/.test(digits);
    case 15: return /^3[47]/.test(digits);
    case 16: return /^(?:4|5[1-5]|2[2-7]|35|6011|6[25]|64[4-9])/.test(digits);
    case 19: return /^(?:4|6)/.test(digits);
    default: return false;
  }
}

/** A real IBAN: the check digits hold (ISO 13616, mod 97). The shape alone
 *  also fits a postal tracking number such as RR123456789DE. */
function realIban(raw: string): boolean {
  const v = raw.replace(/\s/g, '');
  if (v.length < 15 || v.length > 34) return false;
  let rem = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) {
    const n = c >= 'A' ? String(c.charCodeAt(0) - 55) : c;
    for (const d of n) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

// A key by its make: a short prefix, then a long run with capitals and digits.
const PREFIXED_KEY = /\b[a-z]{2,8}_(?=[A-Za-z0-9]{0,40}\d)(?=[A-Za-z0-9]{0,40}[A-Z])[A-Za-z0-9]{16,}/g;
// A key in a request header: "X-Auth: ...", "Authorization: Bearer ...".
const HEADER_KEY = /\b(?:x-[a-z-]{0,20}(?:auth|key|token)[a-z-]{0,20}|authorization|api-key)\s{0,3}:\s{0,3}(?:(?:bearer|basic|token)\s{1,3})?([^\s"']{8,1000})/gi;
const HEADER_REST = /[^\s"']*/y;
const BEARER = /\bbearer\s{1,3}([A-Za-z0-9._~+/=-]{16,})/gi;
// "the wifi password is Maple92", "passphrase: ...": a value with a digit or a sign in it.
const PASSWORD_IS = /\b(?:pass ?word|passwd|passphrase|pass ?code|wi-?fi key|contraseña|passwort|kennwort|mot de passe)\s{0,3}(?:is|was|:|=|es|ist|est|lautet)\s{0,3}["'“‘]?([^\s"'”’]{4,1000})/gi;
const PASSWORD_REST = /[^\s"'”’]*/y;
// "I sign in as frontdesk with ...": letters, digits and a sign in one word.
const SIGN_IN_WITH = /\b(?:sign(?:ing|ed)?|log(?:ging|ged)?)[ -]?in\b[^\n.]{0,60}?\b(?:with|using|and)\s{1,3}["'“‘]?((?=[^\s]{0,40}\d)(?=[^\s]{0,40}[A-Za-z])(?=[^\s]{0,40}[!#$%^&*])[^\s"'”’]{6,40})/gi;
// "PIN 4471", "the alarm code is 4471". "PIN code 560001" is an Indian postcode,
// "building code 2021" a rule book.
const CODE_IS = /\b(?!building code (?:19|20)\d\d\b)(?:pin(?! ?code)|(?:door|gate|alarm|access|entry|keypad|lock|safe|garage|building|security|login|sign-?in|verification|one[ -]time) (?:pin|code)|passcode|cvv|cvc|otp|türcode|código de acceso|code d'accès)\s{0,3}(?:is|was|to|of|:|=|#|es|ist|est)?\s{0,3}["'“‘]?#?(\d{3,8})(?![\d.,]*\d)\b/gi;
// Links that carry their own way in: a token in the query, or an invite, reset or sign link.
const URL_RE = /https?:\/\/[^\s<>"'”’)\]]{4,2000}/gi;
const TOKEN_PARAM = /[?&#;](?:access(?:_?token|_?key)?|auth(?:_?token|key|_?key)?|token|id_token|sig|signature|x-amz-signature|x-goog-signature|key|api_?key|secret|password|pwd|session(?:_?id)?|invite(?:_?code)?|reset(?:_?token)?|ticket|otp|sv|sharekey|resourcekey|rlkey)=([^&#;\s]{6,})/gi;
// A one time link whose token is all digits, where the word leaves no doubt. A
// barcode or an order can follow "verify" or "confirm", so those need more digits.
const DIGIT_LINK = /\/(?:(?:reset(?:-?password)?|invite|invitation|magic-?link|unsubscribe)\/\d{12,}|(?:verify|confirm)\/\d{16,})(?:[^\w.%-]|$)|[?&#;](?:auth(?:_?token)?|access_?token|sig|signature|session(?:_?id)?|invite(?:_?code)?|reset(?:_?token)?)=\d{12,}(?:[^\w.%-]|$)/i;
const TOKEN_PATH = /\/(?:reset(?:-?password)?|invite|invitation|invites|join|magic-?link|sign|signing|verify|confirm|unsubscribe|share|shared|s|pay|i)\/(?:[A-Za-z]{1,12}\/)?([A-Za-z0-9_-]{16,})(?:[^\w.%-]|$)/g;
// A bank number needs a bank word right before it: a long number alone may be an order or a parcel.
const BANK_NUMBER = /\b(?:account(?: number| no\.?| nr\.?)?|acct\.?|routing(?: number)?|sort code|wire(?:d)?|bank transfer|iban|konto(?:nummer)?|cuenta(?: bancaria)?|compte(?: bancaire)?)\s{0,3}(?:is|was|to|in|into|:|=|#|an|a|es|ist|est)?\s{0,3}#?(\d(?:[ -]?\d){6,16})(?![ -]?\d)/gi;
const PASSPORT = /\b(?:passport|driver'?s licen[cs]e|driving licen[cs]e|reisepass|pasaporte|passeport)\s{0,3}(?:number|no\.?|nr\.?|#|número|numéro|nummer)?\s{0,3}(?:is|:|=|#)?\s{0,3}((?=[A-Z0-9]{0,11}\d{3})[A-Z0-9]{6,12})\b/g;
const SSN_BARE = /\b(?:ssn|social security(?: number| no\.?)?|national insurance(?: number| no\.?)?|aadhaar|sozialversicherungsnummer)\s{0,3}(?:is|:|=|#)?\s{0,3}((?=[A-Z0-9 ]{0,16}\d)[A-Z0-9](?:[A-Z0-9 ]?[A-Z0-9]){7,13})\b/gi;

// A card written with dots: "4111.1111.1111.1111".
const DOTTED_CARD = /(?<![\d.])(?:\d{4}(?:\.\d{4}){3}|3[47]\d{2}\.\d{6}\.\d{5})(?!\.?\d)/g;

// ID numbers of more countries. Each needs its name beside it, or check digits
// a made up number would fail, so a part or order number is never read as one.
const NI_NUMBER = /\b(?:NI (?:number|no\.?)|NINO)["']?\s{0,3}(?:is|:|=|#)?\s{0,3}["']?([A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D])\b/gi;
const DNI = /\b(?:DNI|NIF|NIE)\b[^\d\n]{0,12}?\b((?:\d{2}\.?\d{3}\.?\d{3}|[XYZ]-?\d{7})-?[A-HJ-NP-TV-Z])\b/gi;
const FISCAL_CODE = /\b[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b/gi;
const FISCAL_CODE_NAMED = /\bcodice[ _-]?fiscale\b[^\w\n]{0,5}([A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z])\b/gi;
const CPF = /(?<![\d.-])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d-])/g;
const CPF_NAMED = /\bCPF\b[^\d\n]{0,20}(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/gi;
const SIN = /(?:\bSIN|_sin|["']sin(?=["'])|\b[Ss]ocial [Ii]nsurance(?: [Nn]umber| [Nn]o\.?)?)["']?\s{0,3}(?:number|no\.?)?\s{0,3}(?:is|:|=|#)?\s{0,3}["']?(\d{3}([ -]?)\d{3}\2\d{3})(?![ -]?\d)/g;

/** Spain: the letter is the number modulo 23. */
function dniLetter(v: string): boolean {
  const s = v.replace(/[.-]/g, '').toUpperCase();
  return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(s.slice(0, -1).replace(/^[XYZ]/, (c) => String('XYZ'.indexOf(c)))) % 23] === s.at(-1);
}

/** Italy: the last letter sums the others, by where each stands. */
function fiscalLetter(v: string): boolean {
  const s = v.toUpperCase();
  const odd = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const c = s.charCodeAt(i);
    const n = c < 65 ? c - 48 : c - 65;
    sum += i % 2 ? n : odd[n];
  }
  return sum % 26 === s.charCodeAt(15) - 65;
}

/** Brazil: the last two digits check the nine before them. */
function cpfDigits(v: string): boolean {
  const d = [...v.replace(/\D/g, '')].map(Number);
  if (d.every((x) => x === d[0])) return false;
  const check = (n: number): number => (d.slice(0, n).reduce((s, x, i) => s + x * (n + 1 - i), 0) * 10) % 11 % 10;
  return check(9) === d[9] && check(10) === d[10];
}

// How long an IBAN is, by country (the SWIFT IBAN registry).
const IBAN_LENGTH: Record<string, number> = Object.fromEntries(
  '15NO 16BE 18DK FO FI GL NL SD FK 19MK SI 20AT BA EE KZ LT LU MN XK 21CH HR LI LV 22BG BH CR DE GB GE IE ME RS VA 23AE GI IL IQ OM SO TL 24AD CZ ES MD PK RO SA SE SK TN VG 25LY PT ST 26IS TR 27BI DJ FR GR IT MC MR SM 28AL AZ BY CY DO GT HN HU LB NI PL SV 29BR EG PS QA UA 30JO KW MU YE 31MT SC 32LC 33RU'
    .split(/(?=\d\d)/).flatMap((g) => g.slice(2).trim().split(' ').map((c) => [c, Number(g.slice(0, 2))]))
);
const IBAN_START = /(?<![A-Za-z0-9])[A-Za-z]{2}\d{2}(?=[ -]?[A-Za-z0-9])/g;

/** An IBAN in small letters or with hyphens ("gb29-nwbk-6016-..."). With those
 *  the shape fits ordinary words, so the country, its exact length, eight
 *  digits and the check digits must all hold. */
function looseIbanSpans(t: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  for (const m of t.matchAll(IBAN_START)) {
    const length = IBAN_LENGTH[m[0].slice(0, 2).toUpperCase()];
    if (!length) continue;
    let v = m[0];
    let at = m.index! + 4;
    while (v.length < length) {
      if (/[ -]/.test(t[at] ?? '')) at++;
      if (!/[A-Za-z0-9]/.test(t[at] ?? '')) break;
      v += t[at++];
    }
    if (v.length === length && !/[A-Za-z0-9]/.test(t[at] ?? '') && v.replace(/\D/g, '').length >= 10 && realIban(v.toUpperCase())) out.push({ start: m.index!, end: at });
  }
  return out;
}

/** The IBANs in the text. The shape reads on into a capital word right after
 *  one ("... 1332 BIC CAIXESBB"), so each place it could end is tried. */
function ibanSpans(t: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  const re = new RegExp(IBAN.source, 'g');
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const ends = [...m[0].matchAll(/\s|$/g)].map((x) => x.index!);
    const end = ends.reverse().find((e) => realIban(m![0].slice(0, e)));
    if (end) out.push({ start: m.index, end: m.index + end });
    // On from its end, or from its next word: another may start inside it.
    re.lastIndex = m.index + (end ?? ends.at(-1)!);
  }
  return out;
}

export function fixedSpans(t: string): FixedSpan[] {
  const out: FixedSpan[] = [];
  const add = (kind: FixedKind, start: number, value: string): void => { out.push({ kind, start, end: start + value.length }); };
  const group = (kind: FixedKind, re: RegExp, ok: (v: string) => boolean = () => true): void => {
    for (const m of t.matchAll(re)) {
      const v = m[1] ?? m[0];
      if (ok(v)) add(kind, m.index! + m[0].lastIndexOf(v), v);
    }
  };
  for (const s of secretSpans(t)) add('secrets', s.start, s.value);
  group('secrets', PREFIXED_KEY);
  for (const s of realValues(t, HEADER_KEY, 1, (v) => /\d/.test(v), HEADER_REST)) add('secrets', s.start, s.value);
  group('secrets', BEARER, mixed);
  for (const s of realValues(t, PASSWORD_IS, 1, (v) => /[\d!@#$%^&*_]/.test(v.slice(0, -1)), PASSWORD_REST)) add('secrets', s.start, s.value);
  group('secrets', SIGN_IN_WITH);
  group('code', CODE_IS);
  for (const u of t.matchAll(URL_RE)) {
    // Without the full stop or comma of the sentence it stands in, which hid
    // the end of its token (ship review 2026-12-23).
    const url = u[0].replace(/[^\w/=-]+$/, '');
    const has = [...url.matchAll(TOKEN_PARAM)].some((m) => /\d/.test(m[1]) && m[1].length >= 8 && mixed(m[1]))
      || DIGIT_LINK.test(url) || [...url.matchAll(TOKEN_PATH)].some((m) => mixed(m[1]) && !/-[a-z]+-/.test(m[1]));
    if (has) add('link', u.index!, url);
  }
  for (const m of t.matchAll(DIGIT_RUN)) {
    for (const c of cardSpans(m[0])) add('card', m.index! + c.start, m[0].slice(c.start, c.end));
  }
  group('card', DOTTED_CARD, (v) => brandCard(v.replace(/\D/g, '')));
  for (const s of ibanSpans(t)) add('bank', s.start, t.slice(s.start, s.end));
  for (const s of looseIbanSpans(t)) add('bank', s.start, t.slice(s.start, s.end));
  group('bank', BANK_NUMBER);
  group('id', new RegExp(US_SSN.source, 'g'), (v) => /[1-9]/.test(v));
  group('id', PASSPORT);
  group('id', SSN_BARE, (v) => (v.match(/\d/g) ?? []).length >= 6);
  group('id', NI_NUMBER);
  group('id', DNI, dniLetter);
  group('id', FISCAL_CODE, fiscalLetter);
  group('id', FISCAL_CODE_NAMED);
  group('id', CPF, cpfDigits);
  group('id', CPF_NAMED, (v) => /[1-9]/.test(v));
  group('id', SIN, (v) => /[1-9]/.test(v) && luhn(v.replace(/\D/g, '')));
  return out;
}

const LOCK_WORD = /\b(?:gates?|doors?|alarms?|safes?|(?:pad)?locks?|lockers?|lockbox|key ?(?:pad|box|safe)s?|garage|openers?|vault|intercom|shutters?|turnstiles?|barriers?|pins?|(?:pass)?codes?|combination|tür|tor|tresor|schloss|puerta|port[oó]n|código|candado|alarma|cerradura|porte|portail|cadenas|coffre)\b/i;
/** Digits and a word for something they could open. Only a hint for the check:
 *  a lock's model or a door's size reads the same here. */
export function lockDigits(text: unknown): boolean {
  const t = readable(text);
  return LOCK_WORD.test(t) && /(?<![\p{L}\d])\d{3,8}(?![\p{L}\d])|\b\d{1,2}(?:(?:\s*[-,/]\s*|\s+)(?:then\s+)?\d{1,2}){2,}\b/u.test(t);
}

/** The cards in a run of digit groups, as hasCard reads one, by position. */
function cardSpans(run: string): Array<{ start: number; end: number }> {
  const groups = [...run.matchAll(/\d+/g)].map((m) => ({ text: m[0], start: m.index!, end: m.index! + m[0].length }));
  const out: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < groups.length; i++) {
    if (brandCard(groups[i].text)) { out.push(groups[i]); continue; }
    if (groups[i].text.length !== 4) continue;
    let digits = groups[i].text;
    for (let j = i + 1; j < groups.length && digits.length < 19; j++) {
      digits += groups[j].text;
      if (brandCard(digits)) { out.push({ start: groups[i].start, end: groups[j].end }); break; }
      if (groups[j].text.length < 4 || groups[j].text.length > 6) break;
    }
  }
  return out;
}

/** The first thing in the text that never goes out, or null. */
export function fixedHit(text: unknown): FixedKind | null {
  const spans = fixedSpans(readable(text));
  return FIXED_KINDS.find((k) => spans.some((s) => s.kind === k)) ?? null;
}

/** What stands where a never sent value was, in anything the app keeps. */
export const BLANKED = '[removed]';

/** The text with every never sent value taken out, for what the app writes to
 *  disk or quotes in a note. Text without one comes back exactly as given. */
export function blankFixed(text: string): string {
  const t = readable(text);
  const spans = fixedSpans(t).sort((a, b) => a.start - b.start);
  if (!spans.length) return text;
  let out = '';
  let at = 0;
  for (const s of spans) {
    if (s.end <= at) continue;
    out += (s.start > at ? t.slice(at, s.start) : '') + (s.start >= at ? BLANKED : '');
    at = s.end;
  }
  return out + t.slice(at);
}

/** The text with these exact words taken out: a secret only the privacy check
 *  recognised (a lock combination), by the words it named. */
export function blankWords(text: string, words: readonly string[]): string {
  return words.filter((w) => w.length > 1).reduce((t, w) => t.split(w).join(BLANKED), text);
}
