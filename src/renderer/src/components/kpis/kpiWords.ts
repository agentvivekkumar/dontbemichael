/**
 * The words on a KPI (docs/designs/role-kpis.md): fixed sentences with the
 * numbers the app counted put in, so no agent words a headline. Pure.
 */
import type { TFunction } from 'i18next';
import type { KpiCard, KpiNeed, KpiPage, KpiShape, KpiSources, Money } from '@shared/kpiCount';
import { isKnownKind } from '@shared/kpiFacts';
import { monthSpan } from '@shared/kpiPeriods';
import type { Column, KpiPick, Span } from '@shared/kpiPeriods';

export interface Words {
  money: (m: Money) => string;
  number: (n: number) => string;
  percent: (part: number, whole: number) => string;
  day: (day: string) => string;
  month: (day: string) => string;
  /** "Q4", or "Q4 2026" for one of an earlier year than the `last` beside it. */
  quarter: (c: Column, last: Column) => string;
  /** "Q4, Oct to Dec" */
  quarterMonths: (c: Span, name: string) => string;
  /** "Dec 1 to Dec 6", or one day alone. */
  spanOf: (c: Span) => string;
  /** "Oct 1 to Dec 31, 2026": which days a last period was. */
  days: (c: Span) => string;
  list: (names: string[]) => string;
  kind: (kind: string) => string;
}

export function kpiWords(t: TFunction, lang: string): Words {
  const at = (day: string): Date => new Date(`${day}T12:00:00Z`);
  const thisYear = new Date().getFullYear();
  const short = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' });
  const plain = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  return {
    money: ({ amount, currency }) => {
      // Cents only where they can matter.
      const digits = Math.abs(amount) < 1000 && !Number.isInteger(amount) ? 2 : 0;
      try {
        if (currency) return new Intl.NumberFormat(lang, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
      } catch { /* a code the system doesn't know: the number alone */ }
      return new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(amount);
    },
    number: (n) => plain.format(n),
    percent: (part, whole) => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(whole ? part / whole : 0),
    day: (d) => (Math.abs(at(d).getUTCFullYear() - thisYear) > 0 && Math.abs(at(d).getTime() - Date.now()) > 120 * 86_400_000 ? long : short).format(at(d)),
    month: (d) => month.format(at(d)),
    quarter: (c, last) => (c.quarter! > last.quarter! ? t('kpis.quarterOf', { n: c.quarter, year: at(c.from).getUTCFullYear() }) : t('kpis.quarter', { n: c.quarter })),
    spanOf: (c) => (c.from === c.to ? short.format(at(c.from)) : t('kpis.fromTo', { from: short.format(at(c.from)), to: short.format(at(c.to)) })),
    days: (c) => t('kpis.fromTo', { from: (c.from.slice(0, 4) === c.to.slice(0, 4) ? short : long).format(at(c.from)), to: long.format(at(c.to)) }),
    quarterMonths: (c, name) => t('kpis.quarterMonths', { name, from: month.format(at(c.from)), to: month.format(at(c.to)) }),
    list: (names) => { try { return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names); } catch { return names.join(', '); } },
    kind: (kind) => (isKnownKind(kind) ? t(`kpis.kind.${kind}`) : kind.charAt(0).toLocaleUpperCase(lang) + kind.slice(1))
  };
}

/** A kind the office named itself, for more than one: "Subscribers this year".
 *  Only a plain name of a thing: "cakes ordered", "cash in the bank" and
 *  "feedback" stay as they are. */
export function manyOf(kind: string): string {
  const words = kind.split(' '), last = words[words.length - 1];
  // "website form sent": it is the forms that are more than one.
  if (words.length > 1 && /^(sent|left|lost|won|sold|paid|done|made|held|built|kept|met|given|written|bought|brought|shipped|open|late)$/.test(last)) return `${manyOf(words.slice(0, -1).join(' '))} ${last}`;
  if (/[^s]s$/.test(last) || words.some((x) => /^(in|of|on|for|from|per|to|with|at|by|and)$/.test(x)) || !/[a-z]$/.test(last) || /(ing|ed|time|feedback|traffic|work|staff|stock|people|news|ware|ness)$/.test(last)) return kind;
  return [...words.slice(0, -1), /[^aeiou]y$/.test(last) ? `${last.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(last) ? `${last}es` : `${last}s`].join(' ');
}

/** `kpis.head.<shape>.<kind>`, or the sentence that fits any kind. */
const head = (t: TFunction, shape: string, kind: string, values: Record<string, unknown>): string =>
  t([...(isKnownKind(kind) ? [`kpis.head.${shape}.${kind}`] : []), `kpis.head.${shape}.any`], values as never) as unknown as string;

/** Several of a kind the office named itself, as its card counts them. */
const several = (c: KpiCard): boolean => {
  switch (c.shape) {
    case 'total': return c.unit === 'count' && c.value !== 1;
    case 'open': return c.n !== 1;
    case 'level': return c.unit === 'number' && c.value !== 1;
    case 'dates': return c.rows.length + c.more !== 1;
    case 'by': case 'top': case 'outcome': case 'share': return true;
    default: return false;
  }
};

/** A member's own words at the start of a line: "contact without name" gets a
 *  capital; "digitalPress" and "example.com" are written the way they are. */
export const capital = (s: string, lang = 'en'): string => (/^\p{Ll}[^\s\p{Lu}.@]*(?:[\s:,]|$)/u.test(s) ? s.charAt(0).toLocaleUpperCase(lang) + s.slice(1) : s);

/** A card's title: it starts with a capital, also with a member's word first. */
export function headline(c: KpiCard, t: TFunction, w: Words, period: KpiPick, lang = 'en'): string {
  return capital(sentence(c, t, w, period), lang);
}

function sentence(c: KpiCard, t: TFunction, w: Words, period: KpiPick): string {
  const many = !isKnownKind(c.kind) && several(c);
  const kind = w.kind(many ? manyOf(c.kind) : c.kind);
  switch (c.shape) {
    case 'total': return c.span ? t('kpis.head.span', { kind, from: w.day(c.span.from), to: w.day(c.span.to) }) : t(`kpis.head.total.${period}`, { kind });
    case 'open': return head(t, c.money ? 'openMoney' : 'open', c.kind, { count: c.n, kind, money: c.money ? w.money(c.money) : '' });
    case 'outcome': return head(t, 'outcome', c.kind, { count: c.yes, total: c.yes + c.no, kind });
    case 'top': {
      const part = c.parts.reduce((a, p) => a + p.value, 0);
      return head(t, c.id.endsWith('top-what') ? 'topWhat' : 'topWho', c.kind, { count: c.parts.length, kind, share: c.unit === 'money' ? w.percent(c.others.value > 0 ? Math.min(part, c.total * 0.99) : part, c.total) : t('kpis.ofTotal', { part: w.number(part), total: w.number(c.total) }) });
    }
    case 'rhythm': return head(t, 'rhythm', c.kind, { count: c.late, kind });
    case 'dates': {
      const ahead = c.rows.length + c.more - c.past;
      return ahead ? head(t, 'dates', c.kind, { count: ahead, days: c.days, kind }) : t('kpis.head.datesPast', { count: c.past, kind });
    }
    case 'by': {
      // Two that are equal are both the most.
      const tied = c.rows.filter((x) => x.n === c.rows[0].n);
      if (tied.length > 1) return t(tied.length > 2 ? 'kpis.head.byTieMany' : 'kpis.head.byTie', { kind, names: w.list(tied.map((x) => x.name)), count: tied.length, n: w.number(c.rows[0].n) });
      return head(t, c.field === 'why' ? 'byWhy' : 'byWhat', c.kind, { name: c.rows[0].name, n: w.number(c.rows[0].n), total: w.number(c.total), kind });
    }
    case 'time': return c.days < 1 ? head(t, 'timeSame', c.kind, { kind }) : head(t, 'time', c.kind, { count: Math.round(c.days), kind });
    case 'share': return head(t, 'share', c.kind, { count: c.done, total: c.total, kind });
    case 'latest': return head(t, 'latest', c.kind, { count: c.days, kind });
    case 'level': return kind;
    case 'running': return head(t, c.money ? 'running' : 'runningNow', c.kind, { count: c.n, kind });
    case 'mood': return c.unhappy ? t('kpis.head.mood', { count: c.unhappy }) : t('kpis.head.moodHappy', { count: c.happy });
    case 'since': return t('kpis.head.since');
    case 'away': { const now = c.rows.filter((r) => r.late).length; return now ? t('kpis.head.away', { count: now }) : t('kpis.head.awaySoon', { count: c.rows.length }); }
    case 'again': return head(t, 'again', c.kind, { count: c.rows.length, kind });
  }
}

/** With nothing in the picked period, no bar is in its color: a week that
 *  reaches over its start has only what came before it. */
export const barsOf = <T extends { hot: boolean }>(cols: T[], none?: boolean): T[] => (none ? cols.map((c) => ({ ...c, hot: false })) : cols);

export const pickOf = (p: Pick<KpiPage, 'period' | 'last'>): KpiPick => (p.last ? `last-${p.period}` : p.period);

/** A total read before its days were over is not whole. One that reaches the end
 *  of the period says when it was read; others say which part it is. */
export function earlyLine(c: KpiCard, page: Pick<KpiPage, 'span'>, t: TFunction, w: Words): string {
  const e = c.shape === 'total' ? c.early ?? [] : [];
  if (!e.length) return '';
  if (e.length === 1 && e[0].to >= page.span.to) return t('kpis.readOn', { day: w.day(e[0].read) });
  const whole = (s: Span): boolean => s.from.endsWith('-01') && s.to === monthSpan(s.from).to;
  return t('kpis.notWhole', { names: w.list(e.map((s) => (whole(s) ? w.month(s.from) : w.spanOf(s)))) });
}

/** Beside what is open on the company page: the one to look at first. */
export function firstOpen(c: KpiCard, t: TFunction, w: Words): string {
  if (c.shape === 'dates') return t('kpis.late', { count: c.past });
  const x = c.shape === 'open' ? c.rows[0] : undefined;
  if (c.shape !== 'open' || !x) return '';
  if (c.many) return c.n > (x.n ?? 1) ? t('kpis.row.most', { name: x.name, n: w.number(x.n ?? 1) }) : x.name;
  if (!x.days) return t('kpis.row.today', { name: x.name });
  return t(x.late ? 'kpis.row.late' : c.n > 1 ? 'kpis.row.oldest' : 'kpis.row.one', { name: x.name, count: x.days });
}

/** A hidden one's short name. */
export function shortName(kind: string, shape: KpiShape, t: TFunction, w: Words): string {
  return `${w.kind(kind)}, ${t(`kpis.shape.${shape}`)}`;
}

export function howCounted(c: KpiCard, t: TFunction): string {
  return `${t([`kpis.howOf.${c.shape}.${isKnownKind(c.kind) ? c.kind : 'any'}`, `kpis.how.${c.shape}`])} ${t('kpis.how.from', { count: c.from })}`;
}

export function needLine(n: KpiNeed, t: TFunction, w: Words): string {
  return t(`kpis.need.${n.field}`, { n: w.number(n.n), of: w.number(n.of), kind: w.kind(n.kind).toLocaleLowerCase() });
}

/** Where the numbers came from; null when nothing says. `mine` is the owner looking. */
export function sourceLine(s: KpiSources, t: TFunction, w: Words, god: string, mine: boolean): string | null {
  const from = [
    ...(s.told ? [t(mine ? 'kpis.from.told' : 'kpis.from.toldOwner', { god })] : []),
    ...(s.toldBy.length ? [t('kpis.from.toldBy', { names: w.list(s.toldBy), god })] : []),
    ...(s.work ? [t('kpis.from.work')] : []),
    ...s.systems.map((x) => t('kpis.from.system', { name: x.name, day: w.day(x.day) }))
  ];
  return from.length ? t('kpis.from.line', { list: w.list(from) }) : null;
}
