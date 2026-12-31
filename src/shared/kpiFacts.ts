/**
 * What a member may tell the app for the KPIs (docs/designs/role-kpis.md):
 * facts (one thing that happened or is still open), readings (a total or a
 * level read in a connected system, never the rows behind it) and notes
 * (something learned, or a tip). Pure: this file only says what a message must
 * look like. main/kpis.ts keeps them and kpiCount.ts does the sums.
 *
 * Nothing here is trusted: it all comes from an agent, which may have read it
 * in someone's email. Every text is one short line, and nothing is guessed: an
 * entry the app can't read is refused with the reason.
 */
import { FOUNDATION_JOBS, isFoundationJob, type FoundationJob } from './foundations';

export type Work = FoundationJob;
export const FACTS_MAX = 200;
export const PARTS_MAX = 12;
export const RESTS_MAX = 12;

export type FactState = 'open' | 'done' | 'won' | 'lost';
export type FactSource = 'told' | 'work' | 'system';

export interface Fact {
  /** The member's own lasting id for it: sending it again replaces it. */
  id: string;
  kind: string;
  work: Work;
  /** The day it happened, or began. */
  on: string;
  state?: FactState;
  amount?: number;
  currency?: string;
  count?: number;
  who?: string;
  what?: string;
  why?: string;
  due?: string;
  /** The day it was finished, answered or left. */
  end?: string;
  source: FactSource;
  /** The connected system it was read in, or who told it when not the owner. */
  from?: string;
}

export interface Part { name: string; amount?: number; count?: number; /** Its last one. */ on?: string; /** Usual days between two. */ every?: number }
export type LevelUnit = 'money' | 'percent' | 'number';
/** A total over whole days, or a level on one day (`value`). */
export interface Reading {
  id: string;
  kind: string;
  work: Work;
  from: string;
  to: string;
  /** The day it was read. */
  read: string;
  amount?: number;
  currency?: string;
  count?: number;
  value?: number;
  unit?: LevelUnit;
  parts: Part[];
  /** Empty for a level nobody read in a system. */
  system: string;
}

export interface NoteIn { type: 'learned' | 'tip'; work: Work; title: string; text: string; rests: string[] }

/** The kinds the KPI list knows, each with the work it usually is and what it
 *  is, for the instructions. Any other kind is welcome: it is counted by itself. */
export const KNOWN_KINDS: Record<string, { work: Work; is: string }> = {
  sale: { work: 'sales', is: 'something sold, on the day of the sale: amount, who' },
  quote: { work: 'sales', is: 'a price sent: amount, who, state open, won or lost, end when answered, why when lost' },
  deal: { work: 'sales', is: 'a longer sale with stages: the same as a quote' },
  plan: { work: 'sales', is: 'a customer paying every month: monthly amount, who, on the start day, end when it stops' },
  lead: { work: 'marketing', is: 'a new enquiry: who, what is where it came from, won when they bought' },
  post: { work: 'marketing', is: 'something published, such as a post, an article, a page or a newsletter: who is its title in a few words ("Conference leads"), what is only where it went out ("Blog", "LinkedIn"), on the day it went out, or a day ahead when it is planned, never one that nothing says went out' },
  draft: { work: 'marketing', is: 'something written that someone still means to send out: who is its title, what is only where it will go, the same as a post, on the day it was ready, open, done with end when it went out or was dropped. One that already went out is only a post' },
  campaign: { work: 'marketing', is: 'something sent or run: what, count of orders or replies it brought' },
  'money in': { work: 'finance', is: 'money received: amount, who' },
  'money out': { work: 'finance', is: 'money paid: amount, what it was for in one or two words' },
  invoice: { work: 'finance', is: 'money owed to the business: amount, who, due, open or done, end when paid' },
  'job to invoice': { work: 'finance', is: 'finished work with no invoice yet: who, what, amount, on the day it was finished, open, done with end when invoiced' },
  bill: { work: 'finance', is: 'money the business owes: amount, who, due, open or done, end when paid' },
  request: { work: 'support', is: 'a customer question or problem: who, what it is about, open or done, end when solved' },
  complaint: { work: 'support', is: 'an unhappy customer: who, why' },
  praise: { work: 'support', is: 'a happy customer: who' },
  customer: { work: 'support', is: 'a customer of the business: who, on the day they started, end and why when they left' },
  project: { work: 'support', is: 'work under way for a customer: who, what, on the day it began, due, open, done with end when it was handed over' },
  'customer at risk': { work: 'support', is: 'a customer who may leave: who, why, open, done when they are fine again' },
  contact: { work: 'support', is: 'a talk with a customer: who' },
  email: { work: 'front-desk', is: 'an email from a person that needs an answer from the business: who, what in two or three words, never its text, on the day it came, open while it waits, done with end once answered. The answered ones of the last 30 days, also those answered at once, go together: one fact for each day they came and day they were answered, with count and no who, never counting one you sent by name' },
  meeting: { work: 'front-desk', is: 'a call or meeting with someone outside, whoever set it up: who, on its day, open, done, or lost when they did not come' },
  invitation: { work: 'front-desk', is: 'someone asked to pick a time or confirm: who, what, on the day they were asked, open, done with end when they answered' },
  booking: { work: 'front-desk', is: 'what customers book with this business as its trade, such as a table, a visit or an appointment, never a meeting or call (that is meeting): who, on its day, open, done, or lost when they did not come' },
  'time off': { work: 'people', is: 'someone away: who, on the first day, end the last day, never why' },
  'job opening': { work: 'people', is: 'a job to fill: what, open or done, end when filled' },
  'job application': { work: 'people', is: 'someone who applied: who, what is the job, on the day they applied, open while they wait for an answer, done with end when they have one' },
  leaver: { work: 'people', is: 'someone who left: who' },
  'open shift': { work: 'people', is: 'a shift with nobody: on its day, what, open or done' },
  problem: { work: 'it', is: 'something that stopped working: what, open or done, end when it worked again' },
  improvement: { work: 'it', is: 'something new or better put in place, such as a release, a repair to the code or a setup: what, on the day it went live' },
  'security risk': { work: 'it', is: 'a weak spot or a suspicious message that was found: what is the kind of risk, on the day it was found, open until it is dealt with, done with end' },
  'two step login': { work: 'it', is: 'one account: what or who, done when it is on, open when it is not' },
  'computer up to date': { work: 'it', is: 'one computer: what, done when it is, open when it is not' },
  'backup test': { work: 'it', is: 'a backup that was opened and worked: on, what' },
  'access review': { work: 'it', is: 'a check of who can sign in to what: on, what' },
  'access left open': { work: 'it', is: 'someone who left and can still sign in: who, what, open or done' },
  'out of stock': { work: 'operations', is: 'an item at zero that people still buy: what, open or done' },
  'low stock': { work: 'operations', is: 'an item at or under the level it is reordered at, but not at zero (that is out of stock): what, open, done when it is back' },
  'order to ship': { work: 'operations', is: 'an order to send to a customer: who, due is the day promised, open, done with end when it left' },
  delivery: { work: 'operations', is: 'goods ordered from a supplier: who, due, open or done, end when it came' },
  waste: { work: 'operations', is: 'something thrown away: amount, what, why' },
  redo: { work: 'operations', is: 'work done again, or a return: what, who, why' },
  mistake: { work: 'operations', is: 'something wrong that a check found, in goods, work or records: what is the kind of mistake in two or three words, count is how many of that kind, on the day it was found, open until it is put right, done with end. One that the check put right itself counts too, with end the same day' },
  'quality check': { work: 'operations', is: 'one round of checking goods, work or records: what, on its day, done, or lost when it was due and nobody did it' },
  'safety check': { work: 'operations', is: 'a check that was due: what, done, or lost when it was missed' },
  'price change': { work: 'operations', is: 'a supplier changed a price: what, who' },
  renewal: { work: 'contracts', is: 'something that renews or ends: what, amount, due is the last day to act, open or done' },
  license: { work: 'contracts', is: 'a license, permit, insurance or training that expires: what, who, due, open or done' },
  duty: { work: 'contracts', is: 'something the business must do by a day: what, due, open or done' },
  agreement: { work: 'contracts', is: 'an agreement waiting to be signed: who, what, on the day it was sent, open or done' }
};

/** Seen in a mailbox or a calendar, where the member keeps no row with an id:
 *  the same kind, day and name is the same one, whatever id it comes with. */
export const NO_ROW_KINDS: ReadonlySet<string> = new Set(['email', 'meeting', 'invitation']);

/** Levels worth following when a member can know them: one number on one day. */
export const LEVELS: Partial<Record<Work, string>> = {
  support: 'the average review rating',
  marketing: 'visitors to the website, the share of them who buy, what one new customer costs in ads',
  finance: 'cash in the bank, gross margin, food or labor cost as a percent of sales, the share of hours that is billed',
  it: 'how much of the time the website or product was up',
  operations: 'days of stock left'
};

/** Other words members use for the same thing. */
const SAME_KIND: Record<string, string> = {
  order: 'sale', 'new order': 'sale', payment: 'money in', 'payment received': 'money in', expense: 'money out', cost: 'money out',
  estimate: 'quote', proposal: 'quote', ticket: 'request', 'support request': 'request', issue: 'request', appointment: 'booking',
  'unanswered email': 'email', 'email waiting': 'email', 'email to answer': 'email', invite: 'invitation', 'meeting request': 'invitation', 'at risk customer': 'customer at risk', 'unbilled job': 'job to invoice', 'low on stock': 'low stock', shipment: 'order to ship',
  permit: 'license', licence: 'license', insurance: 'license', incident: 'problem', outage: 'problem', return: 'redo', callback: 'redo', subscription: 'plan',
  'blog post': 'post', 'social post': 'post', article: 'post', 'content published': 'post', 'post published': 'post', 'draft waiting': 'draft', 'content draft': 'draft',
  error: 'mistake', defect: 'mistake', correction: 'mistake', 'data error': 'mistake', 'mistake found': 'mistake', inspection: 'quality check', 'data check': 'quality check',
  applicant: 'job application', application: 'job application', bug: 'problem', release: 'improvement', vulnerability: 'security risk', 'suspicious email': 'security risk', 'phishing email': 'security risk'
};

const plain = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\s\p{C}\u2028\u2029]+/gu, ' ').trim();
  return s ? [...s].slice(0, max).join('').trim() : undefined;
};
/** A name too long to keep, or one kept before this rule: it ends at a whole
 *  word with "…", never inside one or in half a bracket. */
export function wholeWords(s: string, max: number): string {
  const all = [...s];
  if (all.length < max || (all.length === max && s.endsWith('…'))) return s;
  let cut = all.slice(0, max - 1).join('').replace(/\s+\S*$/u, '');
  const open = cut.lastIndexOf('(');
  if (open > max / 3 && cut.indexOf(')', open) < 0) cut = cut.slice(0, open);
  return `${cut.replace(/[\s,;:.(\u2013\u2014-]+$/u, '')}…`;
}
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** A real calendar day, near enough to be about this business. */
export function isDay(v: unknown): v is string {
  const m = typeof v === 'string' ? DAY.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12 ? v : undefined);
const text = (o: Record<string, unknown>, k: string, max: number): string | undefined => plain(o[k], max);
const named = (o: Record<string, unknown>, k: string, max: number): string | undefined => { const s = plain(o[k], max); return s && wholeWords(s, max); };

/** One word for one kind: small letters, single spaces, no plural on the last word of a known one. */
export function kindName(v: unknown): string | undefined {
  const s = plain(v, 40)?.toLowerCase().replace(/[_-]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim();
  if (!s) return undefined;
  const known = (k: string): string | undefined => (Object.hasOwn(KNOWN_KINDS, k) ? k : Object.hasOwn(SAME_KIND, k) ? SAME_KIND[k] : undefined);
  return known(s) ?? known(s.replace(/ies$/, 'y')) ?? known(s.replace(/es$/, '')) ?? known(s.replace(/s$/, '')) ?? s;
}
export const isKnownKind = (kind: string): boolean => Object.hasOwn(KNOWN_KINDS, kind);

/** Two names for one new kind that differ only by their endings: "cake order"
 *  and "cakes ordered". */
export const kindStem = (kind: string): string => kind.split(' ').map((w) => w.replace(/s$/, '').replace(/(?<=[a-z]{4})ed$/, '')).join(' ');

export interface Sender { work: readonly Work[]; /** Michael may keep a fact of any kind of work. */ any: boolean }

/** The work an entry counts as. A member's fact is always about work it does
 *  itself: one named for another job counts under its own main one. */
function workFor(raw: unknown, kind: string, by: Sender): Work | null {
  const said = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/ +/g, '-') : undefined;
  const usual = isKnownKind(kind) ? KNOWN_KINDS[kind].work : undefined;
  const fits = (w: unknown): w is Work => isFoundationJob(w) && (by.any || !by.work.length || by.work.includes(w));
  if (fits(said)) return said;
  if (fits(usual)) return usual;
  return by.work[0] ?? usual ?? null;
}

type Read<T> = { ok: true; value: T } | { ok: false; why: string };
const bad = (why: string): { ok: false; why: string } => ({ ok: false, why });

export function readFact(raw: unknown, by: Sender, today: string): Read<Fact> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('it is not an object');
  const o = raw as Record<string, unknown>;
  const id = text(o, 'id', 80), kind = kindName(o.kind);
  if (!id) return bad('"id" is missing: use the row\'s own lasting id in your record');
  if (!kind) return bad('"kind" is missing');
  if (!isDay(o.on)) return bad('"on" must be a day like 2026-12-31');
  for (const k of ['due', 'end'] as const) if (o[k] !== undefined && o[k] !== null && !isDay(o[k])) return bad(`"${k}" must be a day like 2026-12-31`);
  for (const k of ['amount', 'count'] as const) if (o[k] !== undefined && o[k] !== null && num(o[k]) === undefined) return bad(`"${k}" must be a plain number, with no sign, comma or currency in it`);
  const count = num(o.count);
  if (count !== undefined && count < 0) return bad('"count" must not be below zero');
  const state = o.state === undefined || o.state === null ? undefined : (['open', 'done', 'won', 'lost'] as const).find((s) => s === o.state);
  if (o.state !== undefined && o.state !== null && !state) return bad('"state" is open, done, won or lost');
  const currency = o.currency === undefined || o.currency === null ? undefined : text(o, 'currency', 12)?.toUpperCase();
  if (o.currency !== undefined && o.currency !== null && !/^[A-Z]{3}$/.test(currency ?? '')) return bad('"currency" is three letters, like USD');
  // Only what can lie ahead may be dated later than today.
  const ahead = state === 'open' || kind === 'booking' || kind === 'meeting' || kind === 'time off' || kind === 'open shift' || kind === 'post' || kind === 'plan' || kind === 'customer';
  if (!ahead && o.on > today) return bad('"on" is in the future: send it once it has happened, or as "state": "open" with "due"');
  const work = workFor(o.work, kind, by);
  if (!work) return bad(`"work" is missing: one of ${FOUNDATION_JOBS.join(', ')}`);
  // A name under the word a record would use is still a name.
  const who = named(o, 'who', 60) ?? named(o, 'customer', 60) ?? named(o, 'supplier', 60);
  const source = (['told', 'work', 'system'] as const).find((s) => s === o.source) ?? 'work';
  const end = isDay(o.end) ? o.end : undefined;
  if (kind === 'email' && state === 'done' && !end) return bad('"end" is missing: the day it was answered');
  if (end && end < o.on) return bad('"end" is before "on"');
  return {
    ok: true,
    value: {
      id, kind, work, on: o.on, source,
      ...(state ? { state } : {}), ...(num(o.amount) !== undefined ? { amount: num(o.amount) } : {}), ...(currency ? { currency } : {}), ...(count !== undefined ? { count } : {}),
      ...(who ? { who } : {}), ...(named(o, 'what', 60) ? { what: named(o, 'what', 60) } : {}),
      // Someone's reason to be away is never kept (assumption 10).
      ...(kind !== 'time off' && named(o, 'why', 80) ? { why: named(o, 'why', 80) } : {}),
      ...(isDay(o.due) ? { due: o.due } : {}), ...(end ? { end } : {}), ...(text(o, 'from', 40) ? { from: text(o, 'from', 40) } : {})
    }
  };
}

export function readReading(raw: unknown, by: Sender, today: string): Read<Reading> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('it is not an object');
  const o = raw as Record<string, unknown>;
  const kind = kindName(o.kind), system = text(o, 'system', 40);
  if (!kind) return bad('"kind" is missing');
  const value = num(o.value), amount = num(o.amount), count = num(o.count);
  for (const k of ['value', 'amount', 'count'] as const) if (o[k] !== undefined && o[k] !== null && num(o[k]) === undefined) return bad(`"${k}" must be a plain number`);
  const from = isDay(o.from) ? o.from : isDay(o.on) ? o.on : undefined, to = isDay(o.to) ? o.to : isDay(o.on) ? o.on : undefined;
  if (!from || !to || to < from) return bad('it needs "from" and "to", the first and last day it covers (or "on" for a level on one day)');
  if (value === undefined && amount === undefined && count === undefined) return bad('it needs "amount" or "count" for a total, or "value" for a level');
  // A level someone told or counted has no system; a total has facts instead.
  if (!system && value === undefined) return bad('"system" is missing: name the connected system it was read in. What your own record keeps is sent as facts');
  if (value !== undefined && from !== to) return bad('a level is for one day: give "on" and "value"');
  const unit = (['money', 'percent', 'number'] as const).find((u) => u === o.unit) ?? (value !== undefined ? 'number' : undefined);
  const currency = text(o, 'currency', 12)?.toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) return bad('"currency" is three letters, like USD');
  if (Array.isArray(o.parts) && o.parts.length > PARTS_MAX) return bad(`"parts" takes at most ${PARTS_MAX}: send the biggest ones, never every row`);
  const parts: Part[] = [];
  for (const p of Array.isArray(o.parts) ? o.parts as Array<Record<string, unknown> | null> : []) {
    const name = p && typeof p === 'object' ? named(p, 'name', 60) : undefined;
    if (!p || !name) return bad('every part needs a "name"');
    const every = num(p.every);
    parts.push({ name, ...(num(p.amount) !== undefined ? { amount: num(p.amount) } : {}), ...(num(p.count) !== undefined ? { count: num(p.count) } : {}), ...(isDay(p.on) ? { on: p.on } : {}), ...(every !== undefined && every > 0 ? { every } : {}) });
  }
  const work = workFor(o.work, kind, by);
  if (!work) return bad(`"work" is missing: one of ${FOUNDATION_JOBS.join(', ')}`);
  if (from > today) return bad('it covers days that have not come yet');
  const read = isDay(o.read) && o.read <= today ? o.read : today;
  return {
    ok: true,
    value: {
      id: text(o, 'id', 80) ?? `${system ?? 'level'}: ${kind} ${from} ${to}`, kind, work, from, to, read, system: system ?? '', parts,
      ...(value !== undefined ? { value, unit } : { ...(amount !== undefined ? { amount } : {}), ...(count !== undefined ? { count } : {}) }), ...(currency ? { currency } : {})
    }
  };
}

export const WATCH_MAX = 8;
/** What a member says is worth following in its work: kinds, by name. */
export function readWatch(raw: unknown): Read<string[]> {
  if (!Array.isArray(raw)) return bad('"watch" is a list of kinds');
  if (raw.length > WATCH_MAX) return bad(`"watch" takes at most ${WATCH_MAX}: the ones that matter most`);
  const kinds = raw.map(kindName);
  return kinds.some((k) => !k) ? bad('every kind in "watch" is a short plain name') : { ok: true, value: [...new Set(kinds as string[])] };
}

/** A link in any dress: a tip never sends the owner anywhere. */
const LINK = /https?:|www\.|\]\(|\b[\w-]+\.(?:com|net|org|io|co|info|biz|ru|cn|xyz|top)\b/i;

export function readNote(raw: unknown, by: Sender): Read<NoteIn> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('it is not an object');
  const o = raw as Record<string, unknown>;
  const type = o.type === 'tip' || o.type === 'learned' ? o.type : undefined;
  if (!type) return bad('"type" is learned or tip');
  const title = named(o, 'title', 90), body = named(o, 'text', 240) ?? '';
  if (!title) return bad('"title" is missing: one short line');
  if (LINK.test(title) || LINK.test(body)) return bad('it has a link or an address in it: write it without');
  const rests = [...new Set((Array.isArray(o.facts) ? o.facts : []).map((x) => plain(x, 80)).filter((x): x is string => !!x))];
  if (!rests.length) return bad('"facts" is missing: the ids of the facts or readings it rests on, sent before it');
  if (rests.length > RESTS_MAX) return bad(`"facts" takes at most ${RESTS_MAX} ids`);
  const work = workFor(o.work, '', by);
  if (!work) return bad(`"work" is missing: one of ${FOUNDATION_JOBS.join(', ')}`);
  return { ok: true, value: { type, work, title, text: body, rests } };
}

/** Names compared without case, spaces or a full stop. */
export const nameKey = (s: string): string => s.normalize('NFKC').toLocaleLowerCase().replace(/[\s.,]+/g, ' ').trim();
