/**
 * Counts what members told the app into the KPIs of a page
 * (docs/designs/role-kpis.md, steps 4 and 8). Pure, and the only place a KPI
 * is worked out: no agent ever sends one.
 *
 *  - A KPI shows only when its facts exist, are recent and are enough. There
 *    is no list of KPIs per job title: a shop never sees how long deals take
 *    because it never records a deal.
 *  - Nothing recorded is never zero: it is left out.
 *  - Under 20, a share is "2 of 7" and names, never a percent (the view).
 *  - A target, a goal or "good" and "bad" exist nowhere in here.
 */
import { isKnownKind, nameKey, type Fact, type LevelUnit, type Reading, type Work } from './kpiFacts';
import { FOUNDATION_JOBS } from './foundations';
import { addDays, compareSpans, daysBetween, inSpan, kpiColumns, kpiSpan, lastMonths, lastWeeks, monthWeeks, readPick, type Column, type Compared, type KpiPeriod, type KpiPick, type Span } from './kpiPeriods';

export interface StoredFact extends Fact { keeper: string; at: number }
export interface StoredReading extends Reading { keeper: string; at: number }
export interface StoredNote { id: number; keeper: string; type: 'learned' | 'tip'; work: Work; title: string; text: string; at: number; /** Names behind it. */ behind: string[] }

export interface Money { amount: number; currency: string }
export interface Row { name: string; more?: string; /** How many it stands for, when more than one. */ n?: number; days?: number; money?: Money; day?: string; to?: string; late?: boolean }

/** With Compare: the same KPI in the period before (owner, 2027-01-01), or why
 *  it can't be set beside it. At most one of `was`, `all`, `since`,
 *  `nothing`, `wait` and `few`; with none, nothing can be said. */
export interface Versus {
  was?: number;
  /** How many things `was` counted: a percent needs enough behind it. */
  of?: number;
  /** What was there in another currency: shown, never added. */
  apart?: Money[];
  /** `ahead`: all of it is still to come, or the rest of it. */
  pairs?: Array<{ now: number | null; was: number | null; ahead?: 'all' | 'rest' }>;
  /** While the period goes on: all of the one before, which the bars show. What
   *  is said in words still compares the same days. */
  whole?: number;
  /** A connected system is read by the month: only the finished ones are
   *  compared, up to these days, and then `now` is not the card's number. */
  upTo?: { now: string; was: string };
  now?: number;
  /** All of the period before: it can't be cut at the same day. */
  all?: number;
  /** Recorded only from this day on. Not recorded is not zero. */
  since?: string;
  /** Nothing recorded on those days. */
  nothing?: true;
  /** Comparable once the period is over. */
  wait?: true;
  /** Something, but less than this KPI needs. */
  few?: true;
}
/** One thing counted in both. Null: a system that names only its biggest did not name it. */
export interface Two { name: string; now: number | null; was: number | null }

interface Base {
  /** What Hide remembers: the kind and the question. */
  id: string;
  kind: string;
  /** The facts it was counted from. */
  from: number;
  /** A currency other than the one drawn was left out of the picture. */
  apart?: Money[];
  /** On the page of a last period, or with Compare: about today, not about that period. */
  now?: true;
  vs?: Versus;
}
/** `row`: the same on the company page's shared months. `weekly` beside columns: weeks, because there are too few months yet. */
export type Columns = Array<Column & { value: number | null; hot: boolean }>;
export type KpiCard = Base & (
  | { shape: 'total'; unit: 'money' | 'count'; /** 0 with `none`, and then never shown. */ value: number; /** Nothing yet in this period, only in the ones before it. */ none?: boolean; /** With `none`, no columns and nothing in the period before (`before`): the last one with something. */ last?: Column & { value: number }; currency?: string; also?: number; before?: number; span?: Span; /** In a last period: totals of a system read before their own days were over. */ early?: Array<Span & { read: string }>; /** The first day there is anything for, when that is well into the period and no columns show it. */ since?: string; columns?: Columns; weekly?: boolean; row?: Array<number | null>; /** Of one. */ average?: number; second?: { kind: string; value: number; currency: string } }
  | { shape: 'open'; n: number; /** Those without a row here. */ more: number; money?: Money; late: number; rows: Row[]; /** Rows stand for many each: the most first, and the bar is how many. */ many?: boolean }
  | { shape: 'outcome'; /** With Compare, those of the period before. */ old?: { yes: number; no: number; yesMoney?: Money; noMoney?: Money }; yes: number; no: number; yesMoney?: Money; noMoney?: Money; yesNames: string[]; noNames: string[] }
  | { shape: 'top'; two?: Two[]; parts: Array<{ name: string; value: number }>; others: { n: number; value: number }; unit: 'money' | 'count'; currency?: string; total: number }
  | { shape: 'rhythm'; late: number; rows: Array<{ name: string; usual: number; since: number; late: boolean }> }
  | { shape: 'dates'; days: number; past: number; rows: Row[]; more: number }
  | { shape: 'by'; two?: Two[]; /** The others, and those with nothing noted. */ twoRest?: Record<'others' | 'none', { now: number; was: number }>; field: 'what' | 'why'; rows: Array<{ name: string; n: number }>; /** All of them, those with nothing noted too. */ total: number; others: number; /** With nothing noted. */ none?: number }
  | { shape: 'time'; days: number; n: number; before?: number }
  | { shape: 'share'; old?: { done: number; total: number }; done: number; total: number; missing: string[]; /** The last one missed, when the same thing is done over and over. */ missed?: string }
  | { shape: 'latest'; day: string; days: number; what?: string }
  | { shape: 'level'; unit: LevelUnit; currency?: string; day: string; value: number; points: Array<{ day: string; value: number }>; event?: { day: string; text: string } }
  | { shape: 'running'; old?: { started: number; ended: number }; n: number; money?: Money; started: number; ended: number; endedNames: string[]; /** How many were new. */ columns?: Columns; weekly?: boolean; row?: Array<number | null> }
  | { shape: 'mood'; old?: { happy: number; unhappy: number }; happy: number; unhappy: number; rows: Row[] }
  | { shape: 'since'; rows: Array<{ name: string; days: number }> }
  | { shape: 'away'; rows: Row[] }
  | { shape: 'again'; rows: Array<{ name: string; n: number }> }
);
export type KpiShape = KpiCard['shape'];

export interface KpiNeed { kind: string; field: 'who' | 'what' | 'why' | 'due' | 'end' | 'amount'; n: number; of: number }
/** One kind of work on the company page: its main number, what is open now, and
 *  how it went on the months (or weeks) every row shares. */
export interface KpiRow { main?: KpiCard; open?: KpiCard; cols: Array<number | null>; /** Who keeps it, the most first. */ keepers: string[] }
export interface KpiSection { work: Work; cards: KpiCard[]; learned: StoredNote[]; tips: StoredNote[]; row?: KpiRow }
export interface KpiSources { told: boolean; toldBy: string[]; work: boolean; systems: Array<{ name: string; day: string }> }
export interface KpiPage { /** The quarters, months or weeks the rows of the company page share. */ axis?: { spans: Column[]; weeks: boolean }; /** Members whose earlier work is not in yet: their numbers are not whole. */ collecting?: string[]; period: KpiPeriod; /** The one before this one: "Last month". */ last?: true; span: Span; /** With Compare. `none`: no KPI here goes back far enough. */ compare?: Compared & { none?: true }; sections: KpiSection[]; needs: KpiNeed[]; hidden: Array<{ id: string; kind: string; shape: KpiShape }>; sources: KpiSources; updatedAt: number | null; /** Something is recorded, only not in this period. */ elsewhere: boolean; /** What this member follows and has nothing recorded for yet. */ watching?: string[]; /** Someone who only looks: no "Update now". */ readOnly?: true }

export interface CountInput {
  facts: readonly StoredFact[];
  readings: readonly StoredReading[];
  notes?: readonly StoredNote[];
  period: KpiPick;
  /** Local day. */
  today: string;
  yearStarts?: number;
  currency?: string;
  hidden?: readonly string[];
  /** The whole company: one row for each kind of work. */
  brief?: boolean;
  /** Beside the period before, up to the same day. */
  compare?: boolean;
}

/** A tip is dropped after this long; what was learned, later. */
export const TIP_DAYS = 14;
export const LEARNED_DAYS = 90;
const AHEAD_DAYS = 90;
const TOP = 3;
const ROWS = 5;
const DAY_MS = 86_400_000;

const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Money is added in hundredths, so 0.1 and 0.2 make 0.3. */
const sum = (xs: number[]): number => Math.round(xs.reduce((a, x) => a + Math.round(x * 100), 0)) / 100;
const label = (f: Fact): string => f.who ?? f.what ?? '';
const byName = <T extends { name: string }>(rows: Array<T & { value: number }>): Array<{ name: string; value: number; n: number }> => {
  const m = new Map<string, { name: string; value: number; n: number }>();
  for (const r of rows) { const k = nameKey(r.name), had = m.get(k); if (had) { had.value = sum([had.value, r.value]); had.n++; } else m.set(k, { name: r.name, value: r.value, n: 1 }); }
  return [...m.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
};

/** One kind, in one kind of work, as the counting needs it. */
class Kind {
  constructor(readonly kind: string, readonly work: Work, readonly facts: StoredFact[], readonly readings: StoredReading[], private readonly i: Required<Pick<CountInput, 'today' | 'yearStarts'>> & { period: KpiPeriod; last: boolean; upTo: string; currency?: string; axis?: readonly Span[]; vs?: Compared }) {}
  of(facts: StoredFact[]): Kind { return new Kind(this.kind, this.work, facts, this.readings, this.i); }
  /** What stands now is counted on this day, also on the page of a last period. */
  get today(): string { return this.i.today; }
  /** What a period adds up is drawn up to here: today, or its last day when it is over. */
  get upTo(): string { return this.i.upTo; }
  get last(): boolean { return this.i.last; }
  get vs(): Compared | undefined { return this.i.vs; }
  /** The days that happened in it: with Compare up to today, as on the other side. */
  get days(): Span { return this.i.vs?.now ?? this.span(); }
  get period(): KpiPeriod { return this.i.period; }
  /** The spans its columns show. */
  get columns(): Column[] { return kpiColumns(this.i.period, this.i.upTo, this.i.yearStarts); }
  /** The same count for each of the shared months, when the page has them. */
  row(pick: (s: Span) => number | null): { row?: Array<number | null> } {
    const axis = this.i.axis;
    return axis ? { row: this.i.period === 'month' && !this.cuts(axis) ? axis.map(() => null) : axis.map(pick) } : {};
  }
  span(back = 0): Span { return kpiSpan(this.i.period, this.i.upTo, this.i.yearStarts, back); }
  cur(x: { currency?: string }): string { return x.currency ?? this.i.currency ?? ''; }
  /** The currency its picture is drawn in: the business's own when it is
   *  there, else the one used most. Others are shown apart, never added. */
  main(rows: Array<{ currency?: string; amount?: number }>): string {
    const n = new Map<string, number>();
    for (const r of rows) if (r.amount !== undefined) n.set(this.cur(r), (n.get(this.cur(r)) ?? 0) + 1);
    const own = this.i.currency ?? '';
    return n.has(own) ? own : [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? own;
  }
  /** What a list of facts adds up to, by currency, the main one first. */
  money(rows: Array<{ currency?: string; amount?: number }>): Money[] {
    const main = this.main(rows), by = new Map<string, number[]>();
    for (const r of rows) if (r.amount !== undefined) by.set(this.cur(r), [...(by.get(this.cur(r)) ?? []), r.amount]);
    return [...by].map(([currency, xs]) => ({ currency, amount: sum(xs) })).sort((a, b) => Number(b.currency === main) - Number(a.currency === main) || a.currency.localeCompare(b.currency));
  }
  /** Readings of totals that lie inside a span and don't overlap: the one
   *  that covers most days first, the newest when two cover the same. */
  covering(s: Span): Array<StoredReading & { upTo: string }> {
    const out: Array<StoredReading & { upTo: string }> = [];
    const rows = this.readings.filter((r) => r.value === undefined && r.from >= s.from && r.to <= s.to)
      // It can't hold days after it was read.
      .map((r) => ({ ...r, upTo: r.read < r.to ? r.read : r.to })).filter((r) => r.upTo >= r.from)
      .sort((a, b) => daysBetween(b.from, b.upTo) - daysBetween(a.from, a.upTo) || b.read.localeCompare(a.read) || b.at - a.at);
    for (const r of rows) if (!out.some((o) => r.from <= o.upTo && r.upTo >= o.from)) out.push(r);
    return out;
  }
  /** Facts and readings of a span, with nothing counted twice: on days a
   *  reading covers, only the reading counts. */
  total(s: Span): { facts: StoredFact[]; readings: StoredReading[]; count: number | null; money: Money[] } {
    const readings = this.covering(s);
    const facts = this.facts.filter((f) => inSpan(f.on, s) && f.on <= this.upTo && !readings.some((r) => f.on >= r.from && f.on <= r.upTo));
    // A reading of money alone doesn't say how many there were.
    const known = readings.every((r) => r.count !== undefined);
    return { facts, readings, count: known ? facts.reduce((n, f) => n + (f.count ?? 1), 0) + readings.reduce((n, r) => n + (r.count ?? 0), 0) : null, money: this.money([...facts, ...readings]) };
  }
  /** Whether its totals can be cut into these weeks: one read for a month can
   *  only when each week of it was read as well, or the bars would say less. */
  cuts(weeks: readonly Span[]): boolean {
    return this.readings.every((r) => {
      if (r.value !== undefined || r.to < weeks[0].from || r.from > weeks[weeks.length - 1].to || weeks.some((s) => r.from >= s.from && r.to <= s.to)) return true;
      const upTo = r.read < r.to ? r.read : r.to;
      return weeks.every((s) => {
        const from = s.from > r.from ? s.from : r.from, to = s.to < upTo ? s.to : upTo, read = from > to ? [] : this.covering(s);
        return from > to || (read.some((x) => x.from <= from) && read.some((x) => x.upTo >= to));
      });
    });
  }
  /** Whether all of these days are known: a total read for a longer time can't
   *  be cut, one read before its days were over misses some, and a system
   *  nobody read for them says nothing. */
  sure(s: Span): boolean {
    if (!this.readings.some((r) => r.value === undefined)) return true;
    if (!this.cuts([s])) return false;
    const t = this.total(s);
    if (t.readings.some((r) => r.read < r.to)) return false;
    if (t.facts.length) return true;
    let day = s.from;
    for (const r of [...t.readings].sort((a, b) => a.from.localeCompare(b.from))) { if (r.from > day) return false; day = addDays(r.to, 1); }
    return day > s.to;
  }
  first(): string | null { const days = [...this.facts.map((f) => f.on), ...this.readings.filter((r) => r.value === undefined).map((r) => r.from)].sort(); return days[0] ?? null; }
  open(): StoredFact[] { return this.facts.filter((f) => f.state === 'open'); }
  /** Finished in a span: the day it ended, or the day it is about. */
  closed(s: Span, ...states: string[]): StoredFact[] { return this.facts.filter((f) => !!f.state && states.includes(f.state) && inSpan(f.end ?? f.on, s)); }
}

type Made = KpiCard | null;
type Maker = (k: Kind) => Made;
const base = (k: Kind, q: string, from: number, apart: Money[] = []): Base => ({ id: `${k.work}:${k.kind}:${q}`, kind: k.kind, from, ...(apart.length ? { apart } : {}) });
/** One that says how things stand today. */
const nowBase = (k: Kind, q: string, from: number, apart: Money[] = []): Base => ({ ...base(k, q, from, apart), ...(k.last || k.vs ? { now: true as const } : {}) });

/** Two months and the days around them: longer than that has three months. */
const WEEKS = 10;
/** The columns of a period, from the first one with something in it. Two
 *  quarters are a picture; with all of it in one, its months are. An office
 *  with too few months gets its weeks instead, when all it has fits in them. */
const columns = (k: Kind, pick: (s: Span) => number | null): { columns?: Columns; weekly?: boolean } => {
  const now = k.span();
  const make = (spans: Column[], least = 3, whole = false): Columns | null => {
    const cols = spans.map((s) => ({ ...s, value: pick(s), hot: s.to >= now.from && s.from <= now.to }));
    const shown = whole ? cols : cols.slice(Math.max(0, cols.findIndex((c) => c.value !== null)));
    return shown.filter((c) => c.value !== null).length >= least && shown.every((c) => (c.value ?? 0) >= 0) ? shown : null;
  };
  if (k.period === 'month') {
    // Its weeks; with one week so far, those of the month before stand beside it.
    const now = k.columns, both = [...monthWeeks(k.upTo, 1), ...now];
    const cols = (k.cuts(now) ? make(now, 2, true) : null) ?? (k.cuts(both) ? make(both, 2) : null);
    return cols?.some((c) => c.value) ? { columns: cols } : {};
  }
  const usual = k.period === 'quarter' ? make(k.columns, 2) ?? make(lastMonths(k.upTo)) : make(k.columns);
  if (usual || k.period === 'week') return usual ? { columns: usual } : {};
  const weeks = lastWeeks(k.upTo, WEEKS), first = k.first();
  const cols = first && first >= weeks[0].from && k.cuts(weeks) ? make(weeks) : null;
  // The same every week is no picture.
  return cols && new Set(cols.map((c) => c.value).filter((v) => v !== null)).size > 1 ? { columns: cols, weekly: true } : {};
};

/** Nothing yet in this period: the ones before it stay in sight, and nobody
 *  says zero. Null when there is nothing in any of its columns either. */
const nothingYet = (k: Kind): Made => {
  // Only the weeks of this month are drawn: it may have been months ago.
  const spans = k.period === 'month' ? lastMonths(k.upTo) : k.columns, all = k.total({ from: spans[0].from, to: k.upTo }), currency = all.money[0]?.currency;
  const pick = (s: Span): number | null => {
    const t = k.total(s);
    if (!t.facts.length && !t.readings.length) return null;
    return currency === undefined ? t.count : t.money.find((m) => m.currency === currency)?.amount ?? null;
  };
  const last = spans.map((s) => ({ ...s, value: pick(s) })).filter((s): s is Column & { value: number } => s.value !== null).pop();
  if (!last) return null;
  if (k.vs) {
    const vs = versus(k, k.vs, pick, currency, true);
    return { ...base(k, 'total', all.facts.length + all.readings.length), shape: 'total', none: true, value: 0, unit: currency === undefined ? 'count' : 'money', ...(currency !== undefined ? { currency } : {}), ...(vs.was === undefined && vs.all === undefined && vs.whole === undefined ? { last } : {}), vs, ...k.row(pick) };
  }
  const justBefore = last.from === k.span(1).from && last.to === k.span(1).to;
  const cols = columns(k, pick);
  return {
    ...base(k, 'total', all.facts.length + all.readings.length), shape: 'total', none: true, value: 0, unit: currency === undefined ? 'count' : 'money',
    ...(currency !== undefined ? { currency } : {}), ...cols, ...(cols.columns && k.period !== 'month' ? {} : justBefore ? { before: last.value } : { last }), ...k.row(pick)
  };
};

/** The bars while a period goes on: all of the one before, also when its
 *  records begin halfway, beside this one so far. */
const goingOn = (k: Kind, c: Compared, value: (s: Span) => number | null): Pick<Versus, 'pairs' | 'whole'> => {
  const whole = c.ahead ? value(c.ahead.before) : null;
  if (!c.ahead || whole === null) return {};
  const rows = c.ahead.slots.map((p) => ({ now: p.now && p.ahead !== 'all' ? value(p.now) : null, was: p.was ? value(p.was) : null, ...(p.ahead ? { ahead: p.ahead } : {}) }));
  const cut = (spans: Span[]): boolean => !spans.length || k.cuts(spans);
  const drawn = rows.filter((p) => p.now !== null || p.was !== null).length >= 2 && rows.some((p) => p.now || p.was) && rows.every((p) => (p.now ?? 0) >= 0 && (p.was ?? 0) >= 0)
    && cut(c.ahead.slots.flatMap((p) => (p.ahead === 'all' ? [] : p.now ?? []))) && cut(c.ahead.slots.flatMap((p) => p.was ?? []));
  return { whole, ...(drawn ? { pairs: rows } : {}) };
};
/** What a number was in the period before, and the bars of both. */
const versus = (k: Kind, c: Compared, value: (s: Span) => number | null, currency?: string, none = false): Versus => {
  const { pairs, ...said } = sameDays(k, c, value, currency, none);
  return { ...said, ...(c.ahead ? goingOn(k, c, value) : pairs ? { pairs } : {}) };
};
const sameDays = (k: Kind, c: Compared, value: (s: Span) => number | null, currency?: string, none = false): Versus => {
  const first = k.first();
  // Only when the records go back to its start: half of it would look like growth.
  if (!first || daysBetween(c.was.from, first) > 7) return first && first <= k.upTo ? { since: first } : {};
  const months = k.period === 'quarter' || k.period === 'year', whole = c.pairs.length;
  const ok = (p: Compared['pairs'][number]): boolean => (!p.now || k.sure(p.now)) && (!p.was || k.sure(p.was));
  const good = months ? c.pairs.findIndex((p) => !ok(p)) : k.sure(c.now) && k.sure(c.was) ? -1 : 0, n = good < 0 ? whole : good;
  const all = (): Versus => { const v = value(k.span(1)); return v === null ? { nothing: true } : { all: v }; };
  if (!n) return all();
  const pairs = c.pairs.slice(0, n), upTo = n < whole ? { now: pairs[n - 1].now!.to, was: pairs[n - 1].was!.to } : undefined;
  const sides = { now: { from: c.now.from, to: upTo?.now ?? c.now.to }, was: { from: c.was.from, to: upTo?.was ?? c.was.to } };
  const was = value(sides.was), t = k.total(sides.was);
  const apart = currency === undefined ? [] : t.money.filter((m) => m.currency !== currency);
  // Something, only not in what this number counts: another currency is shown as it is.
  if (was === null && t.facts.length + t.readings.length) return apart.length ? { apart } : {};
  if (was === null) return none && !c.whole ? all() : { nothing: true };
  const now = upTo ? value(sides.now) : undefined;
  if (upTo && now === null) return all();
  const both = pairs.map((p) => ({ now: p.now ? value(p.now) : null, was: p.was ? value(p.was) : null }));
  const spans = (side: 'now' | 'was'): Span[] => pairs.flatMap((p) => p[side] ?? []);
  const drawn = !none && both.filter((p) => p.now !== null || p.was !== null).length >= 2 && both.some((p) => p.now || p.was) && both.every((p) => (p.now ?? 0) >= 0 && (p.was ?? 0) >= 0) && k.cuts(spans('now')) && k.cuts(spans('was'));
  return { was, ...(t.count !== null ? { of: t.count } : {}), ...(apart.length ? { apart } : {}), ...(drawn ? { pairs: both } : {}), ...(upTo ? { upTo, now: now! } : {}) };
};
/** The same for a card that only facts can answer. */
const factsBack = (k: Kind, facts: readonly StoredFact[] = k.facts): Versus | null => {
  const c = k.vs;
  if (!c) return null;
  const first = facts.map((f) => f.on).sort()[0];
  if (!first || daysBetween(c.was.from, first) > 7) return first ? { since: first } : {};
  // A system's totals stood there then, and say nothing about this.
  return !facts.some((f) => inSpan(f.on, c.was)) && k.readings.some((r) => r.value === undefined && r.from <= c.was.to && r.to >= c.was.from) ? {} : { was: 0 };
};
/** With Compare, `vs` and what the period before had; nothing of it otherwise. */
const beside = <T extends object>(v: Versus | null, empty: boolean, old: () => T): { vs?: Versus } & Partial<T> => {
  if (!v) return {};
  if (v.was === undefined) return { vs: v } as { vs?: Versus } & Partial<T>;
  return (empty ? { vs: { nothing: true } } : { vs: {}, ...old() }) as { vs?: Versus } & Partial<T>;
};
/** The biggest of either, so one that is gone now is still there. */
const twoOf = (now: Array<{ name: string; value: number }>, was: Array<{ name: string; value: number }>, n: number, gone: { now: null | 0; was: null | 0 } = { now: 0, was: 0 }): Two[] => {
  const m = new Map<string, Two>();
  for (const [rows, side] of [[now, 'now'], [was, 'was']] as const) for (const r of rows) { const k = nameKey(r.name), had = m.get(k) ?? { name: r.name, ...gone }; had[side] = r.value; m.set(k, had); }
  const all = [...m.values()], keep = new Set([...now.slice(0, n), ...was.slice(0, n)].map((r) => nameKey(r.name)));
  return all.filter((r) => keep.has(nameKey(r.name))).sort((a, b) => Math.max(b.now ?? 0, b.was ?? 0) - Math.max(a.now ?? 0, a.was ?? 0) || a.name.localeCompare(b.name));
};

/** How much, or how many, and whether it changes. */
const total = (k: Kind): Made => {
  const now = k.total(k.span()), n = now.facts.length + now.readings.length;
  let used = now, span: Span | undefined;
  if (!n) {
    // A connected system read only for a longer span than the one picked: that
    // span, said as such, is better than nothing.
    const wide = k.readings.filter((r) => r.value === undefined && r.from <= k.span().to && r.to >= k.span().from).sort((a, b) => b.read.localeCompare(a.read) || b.at - a.at)[0];
    if (!wide) return nothingYet(k);
    span = { from: wide.from, to: wide.to };
    used = { facts: [], readings: [wide], count: wide.count ?? null, money: k.money([wide]) };
  }
  const unit = used.money.length ? 'money' as const : 'count' as const;
  const currency = used.money[0]?.currency;
  const value = unit === 'money' ? used.money[0].amount : used.count;
  if (value === null) return null;
  const pick = (s: Span): number | null => {
    const t = k.total(s);
    if (!t.facts.length && !t.readings.length) return null;
    return unit === 'count' ? t.count : t.money.find((m) => m.currency === currency)?.amount ?? null;
  };
  const first = k.first()!;
  const before = k.span(1);
  // Only when the records go back to its start: half a quarter would look like a jump.
  const vs = k.vs && !span ? versus(k, k.vs, pick, currency) : undefined;
  const was = !span && !vs && daysBetween(before.from, first) <= 7 ? pick(before) : null;
  // One that can't be compared stays the picture it is without Compare.
  const cols = span || (vs && (!vs.since || vs.whole !== undefined)) ? {} : columns(k, pick), from = k.span().from;
  const old = vs?.whole !== undefined ? k.total(k.vs!.ahead!.before).readings : vs?.was !== undefined || vs?.all !== undefined ? k.total(vs.upTo ? { from: k.vs!.was.from, to: vs.upTo.was } : vs.all !== undefined ? k.span(1) : k.vs!.was).readings : [];
  const early = [...old, ...(k.last ? used.readings : vs ? used.readings.filter((x) => x.to < k.today) : [])].filter((r) => r.read <= r.to).map((r) => ({ from: r.from, to: r.to, read: r.read })).sort((a, b) => a.from.localeCompare(b.from));
  return {
    ...base(k, 'total', used.facts.length + used.readings.length, used.money.slice(1)), shape: 'total', unit, value,
    ...(currency !== undefined ? { currency } : {}), ...(unit === 'money' && used.count !== null && used.count > 1 ? { also: used.count } : {}),
    ...(k.kind === 'sale' && unit === 'money' && (used.count ?? 0) >= 5 ? { average: Math.round((value / used.count!) * 100) / 100 } : {}),
    ...(was !== null ? { before: was } : {}), ...(vs ? { vs } : {}), ...(early.length ? { early } : {}), ...(span ? { span } : cols), ...k.row(pick),
    ...(!span && !vs && !cols.columns && k.period !== 'week' && daysBetween(from, first) > 7 && first <= k.upTo ? { since: first } : {})
  };
};

const row = (k: Kind, f: StoredFact, days: number, late: boolean): Row => ({ name: label(f), days, late, ...(f.who && (f.what ?? f.why) ? { more: f.what ?? f.why } : {}), ...(f.amount !== undefined ? { money: { amount: f.amount, currency: k.cur(f) } } : {}), ...(f.due ? { day: f.due } : {}) });

/** One fact may stand for several of the same. */
const many = (fs: readonly StoredFact[]): number => fs.reduce((n, f) => n + Math.max(1, Math.round(f.count ?? 1)), 0);

/** What waits now, and since when. */
const open: Maker = (k) => {
  const rows = k.open().filter((f) => f.on <= k.today);
  if (!rows.length) return null;
  const late = (f: StoredFact): boolean => !!f.due && f.due < k.today;
  const money = k.money(rows), bulk = rows.some((f) => many([f]) > 1);
  const all = rows.map((f) => ({ f, r: { ...row(k, f, daysBetween(late(f) ? f.due! : f.on, k.today), late(f)), ...(many([f]) > 1 ? { n: many([f]) } : {}) } })).filter((x) => x.r.name)
    .sort((a, b) => Number(b.r.late) - Number(a.r.late) || (bulk ? (b.r.n ?? 1) - (a.r.n ?? 1) : 0) || (b.r.days ?? 0) - (a.r.days ?? 0));
  const shown = all.slice(0, ROWS);
  return { ...nowBase(k, 'open', rows.length, money.slice(1)), shape: 'open', n: many(rows), more: many(rows) - many(shown.map((x) => x.f)), ...(money[0] ? { money: money[0] } : {}), late: rows.filter(late).length, rows: shown.map((x) => x.r), ...(bulk ? { many: true } : {}) };
};

const names = (fs: StoredFact[]): string[] => [...new Map(fs.map(label).filter(Boolean).map((n) => [nameKey(n), n])).values()].slice(0, 8);
/** How the ones that ended in the period went. */
const outcome = (yes: string, no: string, min = 3): Maker => (k) => {
  const a = k.closed(k.days, yes), b = k.closed(k.days, no);
  if (a.length + b.length < min) return null;
  const c = k.vs, a0 = c ? k.closed(c.was, yes) : [], b0 = c ? k.closed(c.was, no) : [];
  const am = k.money(a), bm = k.money(b), main = k.main([...a, ...b]);
  const of = (m: Money[]): Money | undefined => m.find((x) => x.currency === main);
  return { ...base(k, 'outcome', a.length + b.length, [...am, ...bm].filter((m) => m.currency !== main)), shape: 'outcome', yes: a.length, no: b.length, ...(of(am) ? { yesMoney: of(am) } : {}), ...(of(bm) ? { noMoney: of(bm) } : {}), yesNames: names(a), noNames: names(b),
    ...beside(factsBack(k), !a0.length && !b0.length, () => ({ old: { yes: a0.length, no: b0.length, ...(of(k.money(a0)) ? { yesMoney: of(k.money(a0)) } : {}), ...(of(k.money(b0)) ? { noMoney: of(k.money(b0)) } : {}) } })) };
};

/** Who or what most of it comes from or goes to. */
const top = (field: 'who' | 'what'): Maker => (k) => {
  const t = k.total(k.span());
  const currency = k.main([...t.facts, ...t.readings]);
  const money = t.money.length > 0;
  const mine = <T extends { currency?: string; amount?: number }>(xs: T[]): T[] => (money ? xs.filter((x) => x.amount !== undefined && k.cur(x) === currency) : xs);
  const namesIn = (x: typeof t): { from: number; all: Array<{ name: string; value: number }>; whole: number } => {
    const facts = mine(x.facts);
    // Parts say who within a reading; its total says how much there was in all.
    const parts = mine(x.readings).flatMap((r) => r.parts.map((p) => ({ name: p.name, value: (money ? p.amount : p.count) ?? 0 })));
    return {
      from: facts.length + parts.length,
      all: byName([...facts.filter((f) => f[field]).map((f) => ({ name: f[field]!, value: money ? f.amount! : f.count ?? 1 })), ...parts]).filter((r) => r.value > 0),
      whole: money ? x.money.find((m) => m.currency === currency)?.amount ?? 0 : x.count ?? 0
    };
  };
  const { from, all, whole } = namesIn(t);
  const named = sum(all.map((r) => r.value));
  // Mostly unnamed, too few names to say anything, or nobody stands out: a
  // list of people, each there once, has no biggest three.
  if (all.length < 4 || all[0].value === all[TOP].value || whole <= 0 || named < whole * 0.6 || named > whole * 1.001) return null;
  const shown = all.slice(0, TOP), rest = sum([whole, -sum(shown.map((r) => r.value))]);
  const c = k.vs, back = c ? versus(k, c, (s) => namesIn(k.total(s)).whole || null, money ? currency : undefined) : null, old = c && back?.was !== undefined && !back.upTo ? namesIn(k.total(c.was)) : null;
  // A system names only its biggest: one it doesn't name was not zero.
  const two = old ? twoOf(all, old.all, TOP, { now: t.readings.length ? null : 0, was: k.total(c!.was).readings.length ? null : 0 }) : undefined;
  const vs: Versus | undefined = !back ? undefined : two ? {} : back.since ? { since: back.since } : back.nothing ? { nothing: true } : k.last || back.apart ? {} : { wait: true };
  return { ...base(k, `top-${field}`, from), shape: 'top', unit: money ? 'money' : 'count', ...(money ? { currency } : {}), total: whole, parts: shown.map(({ name, value }) => ({ name, value })), others: { n: all.length - shown.length, value: rest }, ...(vs ? { vs } : {}), ...(two ? { two } : {}) };
};

/** Who is past the time they usually come back, each by their own rhythm. */
const rhythm: Maker = (k) => {
  const days = new Map<string, { name: string; on: Set<string>; every?: number; last?: string }>();
  for (const f of k.facts) if (f.who && f.on <= k.today) { const d = days.get(nameKey(f.who)) ?? { name: f.who, on: new Set<string>() }; d.on.add(f.on); days.set(nameKey(f.who), d); }
  for (const r of k.readings) for (const p of r.parts) if (p.on && p.every && p.on <= k.today) {
    const d = days.get(nameKey(p.name)) ?? { name: p.name, on: new Set<string>() };
    if (!d.last || p.on >= d.last) { d.last = p.on; d.every = p.every; }
    days.set(nameKey(p.name), d);
  }
  const rows = [...days.values()].flatMap((d) => {
    const on = [...d.on].sort();
    // Four orders make three gaps: fewer is not a rhythm.
    const usual = on.length >= 4 ? median(on.slice(1).map((x, i) => daysBetween(on[i], x))) : d.every;
    const last = [on[on.length - 1], d.last].filter((x): x is string => !!x).sort().pop();
    if (!usual || !last || usual < 4) return [];
    const since = daysBetween(last, k.today);
    // Gone for good is not late.
    if (since > Math.max(usual * 6, 180)) return [];
    return [{ name: d.name, usual: Math.round(usual), since, late: since >= usual * 1.25 && since >= usual + 3 }];
  }).sort((a, b) => Number(b.late) - Number(a.late) || (b.since - b.usual) - (a.since - a.usual));
  const late = rows.filter((r) => r.late).length;
  return late ? { ...nowBase(k, 'rhythm', rows.length), shape: 'rhythm', late, rows: rows.slice(0, Math.max(ROWS, Math.min(late, 8))) } : null;
};

/** What comes next, by its day. */
const dates = (field: 'due' | 'on'): Maker => (k) => {
  const day = (f: StoredFact): string | undefined => f[field];
  const rows = k.facts.filter((f) => (f.state === 'open' || (f.state === undefined && (day(f) ?? '') >= k.today)) && day(f) && label(f)
    // A month's count sent as one fact is no date ahead.
    && (f.who || (f.count ?? 1) <= 1));
  const until = addDays(k.today, AHEAD_DAYS);
  const near = rows.filter((f) => day(f)! <= until && (field === 'due' || day(f)! >= k.today)).sort((a, b) => day(a)!.localeCompare(day(b)!));
  if (!near.length) return null;
  const all = near.map((f): Row => ({ name: f.what ?? f.who!, ...(f.what && f.who ? { more: f.who } : {}), day: day(f)!, days: daysBetween(k.today, day(f)!), late: day(f)! < k.today, ...(f.amount !== undefined ? { money: { amount: f.amount, currency: k.cur(f) } } : {}) }));
  return { ...nowBase(k, 'dates', near.length), shape: 'dates', days: AHEAD_DAYS, past: all.filter((r) => r.late).length, rows: all.slice(0, 8), more: Math.max(0, all.length - 8) };
};
/** The same, beside a card of what is open: once every date has passed, that
 *  card already names them all as late. */
const ahead: Maker = (k) => {
  const c = dates('due')(k);
  return c?.shape === 'dates' && c.past < c.rows.length + c.more ? c : null;
};

/** What they were about, or why. The ones with nothing noted are counted and
 *  said: "21 of 34" beside a total of 53 would hide 19. */
const by = (field: 'what' | 'why', min = 5, pick: (f: StoredFact) => boolean = () => true): Maker => (k) => {
  const of = (s: Span) => {
    const all = k.facts.filter((f) => pick(f) && inSpan(f.on > k.today ? f.on : field === 'why' ? f.end ?? f.on : f.on, s)), named = all.filter((f) => f[field]);
    return { all, named, rows: byName(named.map((f) => ({ name: f[field]!, value: f.count ?? 1 }))) };
  };
  const { all, named, rows } = of(k.days);
  if (named.length < min || named.length < all.length * 0.6 || rows.length < 2 || rows[0].value < 2) return null;
  const n = rows.reduce((a, r) => a + r.value, 0), shown = rows.slice(0, ROWS), none = all.filter((f) => !f[field]).reduce((a, f) => a + (f.count ?? 1), 0);
  return { ...base(k, `by-${field}`, all.length), shape: 'by', field, rows: shown.map((r) => ({ name: r.name, n: r.value })), total: n + none, others: n - shown.reduce((a, r) => a + r.value, 0), ...(none ? { none } : {}),
    ...beside(factsBack(k), !k.vs || !of(k.vs.was).all.length, () => {
      const was = of(k.vs!.was), two = twoOf(rows, was.rows, TOP), add = (xs: number[]): number => xs.reduce((a, x) => a + x, 0), noted = add(was.rows.map((r) => r.value));
      return { two, twoRest: { others: { now: n - add(two.map((r) => r.now ?? 0)), was: noted - add(two.map((r) => r.was ?? 0)) }, none: { now: none, was: add(was.all.map((f) => f.count ?? 1)) - noted } } };
    }) };
};

/** How long one usually takes. */
const time: Maker = (k) => {
  // One fact may stand for several that began and ended on the same days.
  const took = (s: Span): number[] => k.closed(s, 'done', 'won').filter((f) => f.end).flatMap((f) => Array<number>(Math.min(1000, Math.max(1, Math.round(f.count ?? 1)))).fill(daysBetween(f.on, f.end!)));
  const now = took(k.days), was = took(k.vs?.was ?? k.span(1)), back = factsBack(k);
  return now.length >= 5 ? { ...base(k, 'time', now.length), shape: 'time', days: median(now), n: now.length, ...(was.length >= 5 ? { before: median(was) } : {}), ...(back ? { vs: was.length >= 5 ? {} : back.since ? { since: back.since } : was.length ? { few: true as const } : back.was === undefined ? {} : { nothing: true as const } } : {}) } : null;
};

/** How many of a list are in order now, with the others named. */
const share: Maker = (k) => {
  const yes = k.facts.filter((f) => f.state === 'done'), no = k.open();
  return yes.length + no.length >= 2 ? { ...nowBase(k, 'share', yes.length + no.length), shape: 'share', done: yes.length, total: yes.length + no.length, missing: names(no) } : null;
};
/** The same for things that happen: done and missed in the period. */
const kept: Maker = (k) => {
  const yes = k.closed(k.days, 'done'), no = k.closed(k.days, 'lost'), old = k.vs && { done: k.closed(k.vs.was, 'done').length, total: k.closed(k.vs.was, 'done', 'lost').length };
  if (yes.length + no.length < 5) return null;
  // The same check done one day and missed the next: its day says more than its name.
  const did = new Set(yes.map((f) => nameKey(label(f)))), again = no.some((f) => did.has(nameKey(label(f))));
  const last = again ? no.map((f) => f.end ?? f.on).sort().pop() : undefined;
  return { ...base(k, 'kept', yes.length + no.length), shape: 'share', done: yes.length, total: yes.length + no.length, missing: again ? [] : names(no), ...(last ? { missed: last } : {}), ...beside(factsBack(k), !old?.total, () => ({ old: old! })) };
};
/** Customers of this period who had bought before it began: only by name, and
 *  only when the records go back far enough to know. */
const returning: Maker = (k) => {
  const first = k.first();
  const of = (s: Span): { named: StoredFact[]; who: StoredFact[]; back: StoredFact[] } | null => {
    const now = k.facts.filter((f) => inSpan(f.on, s) && f.on <= k.today), named = now.filter((f) => f.who);
    if (!first || daysBetween(first, s.from) < 60 || named.length < now.length * 0.6) return null;
    const before = new Set(k.facts.filter((f) => f.who && f.on < s.from).map((f) => nameKey(f.who!))), who = perName(named);
    return { named, who, back: who.filter((f) => before.has(nameKey(f.who!))) };
  };
  const got = of(k.days);
  if (!got) return null;
  const { named, who, back } = got, was = k.vs ? of(k.vs.was) : null;
  return who.length >= 5 ? { ...base(k, 'returning', named.length), shape: 'share', done: back.length, total: who.length, missing: names(who.filter((f) => !back.includes(f))), ...(k.vs ? was?.who.length ? { vs: {}, old: { done: was.back.length, total: was.who.length } } : { vs: was ? { nothing: true as const } : { since: first! } } : {}) } : null;
};
/** Came by the day they were due, of those that have come. */
const onTime: Maker = (k) => {
  const of = (s: Span): { came: StoredFact[]; late: StoredFact[] } => { const came = k.closed(s, 'done').filter((f) => f.due && f.end); return { came, late: came.filter((f) => f.end! > f.due!) }; };
  const { came, late } = of(k.days), was = k.vs && of(k.vs.was);
  return came.length >= 3 ? { ...base(k, 'on-time', came.length), shape: 'share', done: came.length - late.length, total: came.length, missing: names(late), ...beside(factsBack(k), !was?.came.length, () => ({ old: { done: was!.came.length - was!.late.length, total: was!.came.length } })) } : null;
};

const latest: Maker = (k) => {
  const f = [...k.facts].filter((x) => x.on <= k.today).sort((a, b) => b.on.localeCompare(a.on))[0];
  return f ? { ...nowBase(k, 'latest', 1), shape: 'latest', day: f.on, days: daysBetween(f.on, k.today), ...(f.what ? { what: f.what } : {}) } : null;
};

/** Everyone on a list now, and who came and went in the period. */
const running: Maker = (k) => {
  const s = k.span(), here = k.facts.filter((f) => f.on <= k.today && !(f.end && f.end <= k.today) && f.state !== 'lost');
  const ended = k.facts.filter((f) => f.end && f.end <= k.today && inSpan(f.end, s));
  if (!here.length && !ended.length) return null;
  const money = k.money(here);
  const news = (c: Span): StoredFact[] => k.facts.filter((f) => inSpan(f.on, c) && f.on <= k.today);
  const c = k.vs, old = c && { started: news(c.was).length, ended: k.facts.filter((f) => f.end && inSpan(f.end, c.was)).length };
  // Nobody came or went in it: only how many there are today.
  const of = news(s).length || ended.length || old?.started || old?.ended || (c?.ahead && news(c.ahead.before).length) ? base : nowBase;
  if (c && of === base) {
    // Customers who were there before the office kept a list have their own
    // first day, so the list goes back as far as its oldest one.
    const v = versus(new Kind(k.kind, k.work, k.facts.filter((f) => f.on <= k.today), [], { today: k.today, yearStarts: 1, period: k.period, last: k.last, upTo: k.upTo }), c, (x) => news(x).length || null);
    const vs: Versus = v.since || (v.nothing && !old!.ended) ? v : { was: old!.started, of: old!.started, ...(v.pairs ? { pairs: v.pairs } : {}), ...(v.whole !== undefined ? { whole: v.whole } : {}) };
    return { ...base(k, 'running', here.length, money.slice(1)), shape: 'running', n: here.length, ...(money[0] ? { money: money[0] } : {}), started: news(s).length, ended: ended.length, endedNames: names(ended), vs, ...(vs.was !== undefined ? { old } : {}), ...(vs.since && vs.whole === undefined ? columns(k, (x) => news(x).length || null) : {}), ...k.row((x) => news(x).length || null) };
  }
  return { ...of(k, 'running', here.length, money.slice(1)), shape: 'running', n: here.length, ...(money[0] ? { money: money[0] } : {}), started: news(s).length, ended: ended.length, endedNames: names(ended), ...columns(k, (c) => news(c).length || null), ...k.row((c) => news(c).length || null) };
};

/** Those not heard from for longest. */
const since: Maker = (k) => {
  const last = new Map<string, { name: string; on: string }>();
  for (const f of k.facts) if (f.who && f.on <= k.today) { const had = last.get(nameKey(f.who)); if (!had || f.on > had.on) last.set(nameKey(f.who), { name: f.who, on: f.on }); }
  const rows = [...last.values()].map((r) => ({ name: r.name, days: daysBetween(r.on, k.today) })).sort((a, b) => b.days - a.days);
  return rows.length >= 3 && rows[0].days >= 30 ? { ...nowBase(k, 'since', rows.length), shape: 'since', rows: rows.slice(0, ROWS) } : null;
};

const away: Maker = (k) => {
  const until = addDays(k.today, 14);
  const rows = k.facts.filter((f) => f.who && f.state !== 'lost' && f.on <= until && (f.end ?? f.on) >= k.today).sort((a, b) => a.on.localeCompare(b.on));
  return rows.length ? { ...nowBase(k, 'away', rows.length), shape: 'away', rows: rows.slice(0, 8).map((f) => ({ name: f.who!, day: f.on, to: f.end ?? f.on, late: f.on <= k.today })) } : null;
};

/** The same thing twice or more in 90 days. */
const again: Maker = (k) => {
  const rows = byName(k.facts.filter((f) => f.what && f.on <= k.today && daysBetween(f.on, k.today) <= 90).map((f) => ({ name: f.what!, value: 1 }))).filter((r) => r.n >= 2);
  return rows.length ? { ...nowBase(k, 'again', rows.reduce((a, r) => a + r.n, 0)), shape: 'again', rows: rows.slice(0, ROWS).map((r) => ({ name: r.name, n: r.n })) } : null;
};

/** How many checks took place. Not how many things were looked at: only some
 *  reports say, and adding those to rounds of one would mean nothing. */
const looked: Maker = (k) => total(k.of(k.facts.filter((f) => f.state !== 'lost').map(({ count: _count, ...f }) => f)));

/** The questions each kind answers, the first as its main number when it can be. */
const LIST: Record<string, Maker[]> = {
  sale: [total, rhythm, returning, top('who'), top('what')],
  quote: [open, outcome('won', 'lost'), by('why', 3, (f) => f.state === 'lost'), time],
  deal: [open, outcome('won', 'lost'), by('why', 3, (f) => f.state === 'lost'), time],
  plan: [running],
  lead: [total, by('what', 4), outcome('won', 'lost')],
  post: [total, by('what'), dates('on')],
  draft: [open, time],
  campaign: [by('what', 2)],
  'money in': [total, top('who')],
  'money out': [total, top('what')],
  invoice: [open, time],
  'job to invoice': [open],
  bill: [ahead, open],
  request: [open, by('what'), time, total],
  complaint: [], praise: [],
  customer: [running, by('why', 3, (f) => !!f.end)],
  project: [open, onTime, dates('due')],
  'customer at risk': [open, by('why', 3)],
  contact: [since],
  email: [open, time],
  meeting: [total, dates('on'), kept],
  invitation: [open],
  booking: [total, dates('on'), kept],
  'time off': [away],
  'job opening': [open, time],
  'job application': [open, total, by('what'), time],
  leaver: [total],
  'open shift': [dates('on')],
  problem: [open, again, time, total],
  improvement: [total],
  'security risk': [open, total, by('what'), time],
  'two step login': [share], 'computer up to date': [share],
  'backup test': [latest],
  'access review': [latest],
  'access left open': [open],
  'out of stock': [open],
  'low stock': [open],
  'order to ship': [open, onTime],
  delivery: [onTime, dates('due')],
  waste: [total, by('why', 4)],
  redo: [total, by('why', 4), again],
  mistake: [total, open, by('what'), time],
  'quality check': [looked, kept],
  'safety check': [kept],
  'price change': [total, top('who')],
  renewal: [dates('due')], license: [dates('due')], duty: [dates('due')],
  agreement: [open]
};
/** Open says something only of a kind that can end or fall due. Someone on an
 *  email list is "open" for good, and waits for nothing. */
const waiting: Maker = (k) => (k.facts.some((f) => f.due || f.end || (f.state && f.state !== 'open')) ? open(k) : null);
/** A kind nobody listed, such as cakes ordered: whatever its facts can say (R7). */
const ANY: Maker[] = [total, waiting, outcome('won', 'lost'), time, ahead, top('what'), top('who')];

/** Which card leads: money and counts that a period adds up. */
const LEADS = new Set<KpiShape>(['total', 'running']);

/** What waits, and matters first: past its date, then open for longest. */
export function openFirst(cards: readonly KpiCard[]): KpiCard | undefined {
  const at = (c: KpiCard): [number, number] | null => c.shape === 'open' ? [Number(c.late > 0), Math.max(0, ...c.rows.map((r) => r.days ?? 0))]
    : c.shape === 'dates' && c.past ? [1, Math.max(0, ...c.rows.map((r) => -(r.days ?? 0)))] : null;
  return cards.flatMap((c) => { const a = at(c); return a ? [{ c, a }] : []; }).sort((x, y) => y.a[0] - x.a[0] || y.a[1] - x.a[1])[0]?.c;
}

/** The quarters or months every row of the company page shares; the last weeks
 *  while the office has nothing older, and months when it is all in one quarter. */
function axisOf(i: Pick<CountInput, 'facts' | 'readings' | 'yearStarts'> & { period: KpiPeriod; upTo: string }): { spans: Column[]; weeks: boolean } {
  const usual = kpiColumns(i.period, i.upTo, i.yearStarts);
  if (i.period === 'week') return { spans: usual, weeks: true };
  const all = i.readings.filter((r) => r.value === undefined), has = (s: Span): boolean => i.facts.some((f) => inSpan(f.on, s) && f.on <= i.upTo) || all.some((r) => r.from >= s.from && r.to <= s.to);
  if (i.period === 'month') return { spans: usual.filter(has).length > 1 ? usual : [...monthWeeks(i.upTo, 1), ...usual], weeks: true };
  const weeks = lastWeeks(i.upTo, WEEKS);
  const young = i.facts.every((f) => f.on >= weeks[0].from) && all.every((r) => weeks.some((s) => r.from >= s.from && r.to <= s.to));
  if (young && i.facts.length + all.length > 0) return { spans: weeks, weeks: true };
  if (i.period !== 'quarter' || usual.filter(has).length !== 1) return { spans: usual, weeks: false };
  const months = lastMonths(i.upTo);
  return { spans: months.slice(Math.max(0, months.findIndex(has))), weeks: false };
}

function level(k: Kind, events: StoredFact[]): Made {
  const rows = k.readings.filter((r) => r.value !== undefined).sort((a, b) => a.from.localeCompare(b.from) || a.at - b.at);
  const last = rows[rows.length - 1];
  if (!last || daysBetween(last.from, k.today) > 45) return null;
  const same = rows.filter((r) => r.unit === last.unit && k.cur(r) === k.cur(last));
  const points = [...new Map(same.map((r) => [r.from, { day: r.from, value: r.value! }])).values()].slice(-12);
  const drawn = points.length >= 6;
  // Something that happened while it was measured, on the line as a mark. It
  // is only when, never why.
  const e = drawn ? events.filter((f) => f.on > points[0].day && f.on < last.from && (f.what || f.who)).sort((a, b) => b.on.localeCompare(a.on))[0] : undefined;
  return { ...nowBase(k, 'level', same.length), shape: 'level', unit: last.unit ?? 'number', ...(last.unit === 'money' ? { currency: k.cur(last) } : {}), day: last.from, value: last.value!, points: drawn ? points : [], ...(e ? { event: { day: e.on, text: e.what ?? e.who! } } : {}) };
}

/** Customers, not messages: one who wrote three times is one happy customer. */
const perName = (fs: StoredFact[]): StoredFact[] => { const seen = new Set<string>(); return fs.filter((f) => { const n = f.who ? nameKey(f.who) : ''; if (n && seen.has(n)) return false; seen.add(n); return true; }); };
function mood(k: Kind, praise: StoredFact[]): Made {
  const s = k.days, bad = k.facts.filter((f) => inSpan(f.on, s)).sort((a, b) => b.on.localeCompare(a.on)), good = praise.filter((f) => inSpan(f.on, s));
  const c = k.vs, old = c && { happy: perName(praise.filter((f) => inSpan(f.on, c.was))).length, unhappy: perName(k.facts.filter((f) => inSpan(f.on, c.was))).length };
  if (!bad.length && !good.length) return null;
  return { ...base(k, 'mood', bad.length + good.length), shape: 'mood', happy: perName(good).length, unhappy: perName(bad).length, rows: perName(bad).filter((f) => f.who).slice(0, ROWS).map((f) => ({ name: f.who!, day: f.on, ...(f.why ? { more: f.why } : {}) })), ...beside(factsBack(k, [...k.facts, ...praise]), !old?.happy && !old?.unhappy, () => ({ old: old! })) };
}

/** A KPI that would show if one more thing were written down: only when some
 *  of its facts exist, so it never lists what this business doesn't do. */
const NEEDS: Array<{ kind: string; field: KpiNeed['field']; when?: (f: StoredFact) => boolean }> = [
  { kind: 'sale', field: 'who' }, { kind: 'quote', field: 'why', when: (f) => f.state === 'lost' }, { kind: 'deal', field: 'why', when: (f) => f.state === 'lost' },
  { kind: 'invoice', field: 'due', when: (f) => f.state === 'open' }, { kind: 'bill', field: 'due', when: (f) => f.state === 'open' },
  { kind: 'request', field: 'end', when: (f) => f.state === 'done' }, { kind: 'request', field: 'what' }, { kind: 'problem', field: 'end', when: (f) => f.state === 'done' },
  { kind: 'lead', field: 'what' }, { kind: 'money out', field: 'what' }, { kind: 'renewal', field: 'due', when: (f) => f.state === 'open' }, { kind: 'license', field: 'due', when: (f) => f.state === 'open' }
];
function needsOf(facts: readonly StoredFact[], today: string): KpiNeed[] {
  return NEEDS.flatMap(({ kind, field, when }) => {
    const all = facts.filter((f) => f.kind === kind && (!when || when(f)) && (f.state === 'open' || daysBetween(f.on, today) <= 366));
    const without = all.filter((f) => f[field] === undefined).length, have = all.length - without;
    // A shop that never writes down who bought is not missing a name.
    const partly = field === 'who' ? have >= 3 : all.length >= 3;
    return partly && without > all.length * 0.4 ? [{ kind, field, n: without, of: all.length }] : [];
  }).slice(0, 3);
}

export function countPage(i: CountInput): KpiPage {
  const { period, last } = readPick(i.period);
  const yearStarts = i.yearStarts ?? 1, span = kpiSpan(period, i.today, yearStarts, last ? 1 : 0), upTo = last ? span.to : i.today, hidden = new Set(i.hidden ?? []);
  const out: KpiPage = { period, ...(last ? { last: true as const } : {}), span, sections: [], needs: [], hidden: [], sources: { told: false, toldBy: [], work: false, systems: [] }, updatedAt: null, elsewhere: i.facts.length + i.readings.length > 0 };
  const vs = i.compare ? compareSpans(i.period, i.today, yearStarts) : undefined;
  if (vs) out.compare = vs;
  const events = i.facts.filter((f) => f.kind === 'price change');
  if (i.brief) out.axis = axisOf({ facts: i.facts, readings: i.readings, yearStarts, period, upTo });
  for (const work of FOUNDATION_JOBS) {
    const facts = i.facts.filter((f) => f.work === work), readings = i.readings.filter((r) => r.work === work);
    const kinds = [...new Set([...facts, ...readings].map((x) => x.kind))];
    // The list's own order first, then the kinds nobody listed, the busiest first.
    const at = (k: string): number => { const n = Object.keys(LIST).indexOf(k); return n < 0 ? 999 : n; };
    kinds.sort((a, b) => at(a) - at(b) || facts.filter((f) => f.kind === b).length - facts.filter((f) => f.kind === a).length || a.localeCompare(b));
    // Two that are only half of one picture.
    if (kinds.includes('praise') && !kinds.includes('complaint')) kinds.splice(kinds.indexOf('praise'), 0, 'complaint');
    const cards: KpiCard[][] = [];
    for (const kind of kinds) {
      const k = new Kind(kind, work, facts.filter((f) => f.kind === kind), readings.filter((r) => r.kind === kind), { today: i.today, period, last, upTo, yearStarts, currency: i.currency, ...(out.axis ? { axis: out.axis.spans } : {}), ...(vs ? { vs } : {}) });
      const made = [...(isKnownKind(kind) ? LIST[kind] ?? ANY : ANY).map((m) => m(k)), kind === 'complaint' ? mood(k, facts.filter((f) => f.kind === 'praise')) : null, level(k, events)].filter((c): c is KpiCard => !!c);
      cards.push(made);
    }
    // One question of every kind before the second question of any.
    const row: KpiCard[] = [];
    for (let n = 0; n < Math.max(0, ...cards.map((c) => c.length)); n++) for (const c of cards) if (c[n]) row.push(c[n]);
    // Money out stands beside money in, not under it; with Compare each has its own bars.
    const inn = vs ? undefined : row.find((c) => c.shape === 'total' && c.kind === 'money in' && !c.span && !c.none), outt = row.find((c) => c.shape === 'total' && c.kind === 'money out' && !c.span && !c.none);
    if (inn?.shape === 'total' && outt?.shape === 'total' && inn.currency === outt.currency && !hidden.has(inn.id) && !hidden.has(outt.id)) { inn.second = { kind: outt.kind, value: outt.value, currency: outt.currency ?? '' }; if (!inn.early && outt.early) inn.early = outt.early; row.splice(row.indexOf(outt), 1); }
    for (const c of row) if (hidden.has(c.id)) out.hidden.push({ id: c.id, kind: c.kind, shape: c.shape });
    let shown = row.filter((c) => !hidden.has(c.id));
    // On the page of a last period, what that period adds up to comes first.
    const lead = shown.find((c) => LEADS.has(c.shape) && !c.now) ?? (shown.every((c) => c.now) ? shown.find((c) => LEADS.has(c.shape)) : undefined);
    if (lead) shown = [lead, ...shown.filter((c) => c !== lead)];
    const notes = (i.notes ?? []).filter((n) => n.work === work).sort((a, b) => b.at - a.at);
    const now = Date.parse(`${addDays(i.today, 1)}T00:00:00Z`), fresh = (n: StoredNote, days: number): boolean => now - n.at <= (days + 1) * DAY_MS;
    const section: KpiSection = { work, cards: shown, tips: notes.filter((n) => n.type === 'tip' && fresh(n, TIP_DAYS)).slice(0, 2), learned: notes.filter((n) => n.type === 'learned' && fresh(n, LEARNED_DAYS)).slice(0, 3) };
    if (i.brief && shown.length) {
      const waits = openFirst(shown), main = lead ?? shown.find((c) => c !== waits && !c.now) ?? shown.find((c) => c !== waits);
      const by = new Map<string, number>();
      for (const x of [...facts, ...readings]) by.set(x.keeper, (by.get(x.keeper) ?? 0) + 1);
      section.row = { ...(main ? { main } : {}), ...(waits ? { open: waits } : {}), cols: (main && 'row' in main && main.row) || out.axis!.spans.map(() => null), keepers: [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id) };
    }
    if (section.cards.length || section.learned.length || section.tips.length) out.sections.push(section);
  }
  if (vs) {
    // When that is so for every KPI, the page says it once.
    const all = out.sections.flatMap((s) => (i.brief ? [s.row?.main] : s.cards)).filter((c): c is KpiCard => !!c?.vs);
    if (all.length && all.every((c) => c.vs!.since && c.vs!.whole === undefined)) out.compare = { ...vs, none: true };
  }
  // At most two tips on a page, the newest.
  const tips = out.sections.flatMap((s) => s.tips).sort((a, b) => b.at - a.at).slice(0, 2);
  for (const s of out.sections) s.tips = s.tips.filter((n) => tips.includes(n));
  out.sections = out.sections.filter((s) => s.cards.length || s.learned.length || s.tips.length);
  if (!i.brief) out.needs = needsOf(i.facts, i.today);
  const told = i.facts.filter((f) => f.source === 'told');
  out.sources = {
    told: told.some((f) => !f.from), toldBy: [...new Set(told.flatMap((f) => (f.from ? [f.from] : [])))].slice(0, 4), work: i.facts.some((f) => f.source === 'work') || i.readings.some((r) => !r.system),
    systems: [...[...i.readings.filter((r) => r.system).map((r) => ({ name: r.system, day: r.read })), ...i.facts.filter((f) => f.source === 'system' && f.from).map((f) => ({ name: f.from!, day: f.on > i.today ? i.today : f.on }))]
      .reduce((m, s) => { const had = m.get(nameKey(s.name)); if (!had || s.day > had.day) m.set(nameKey(s.name), s); return m; }, new Map<string, { name: string; day: string }>()).values()].slice(0, 4)
  };
  const at = [...i.facts, ...i.readings].reduce((m, x) => Math.max(m, x.at), 0);
  out.updatedAt = at || null;
  return out;
}
