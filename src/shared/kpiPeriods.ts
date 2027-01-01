/**
 * The spans of whole days the KPIs count over (docs/designs/role-kpis.md).
 * Day keys only ("2026-12-31"), worked out on the calendar, so a clock change
 * never loses or doubles a day. Quarter and year follow the month the
 * business's financial year starts, or the calendar year. Pure.
 */
export const KPI_PERIODS = ['week', 'month', 'quarter', 'year'] as const;
export type KpiPeriod = (typeof KPI_PERIODS)[number];
/** What the owner picks: one of these, or the one before it (owner, 2027-01-01). */
export type KpiPick = KpiPeriod | `last-${KpiPeriod}`;
export const KPI_LAST = KPI_PERIODS.map((p) => `last-${p}` as const);
export const isKpiPick = (v: unknown): v is KpiPick => ([...KPI_PERIODS, ...KPI_LAST] as unknown[]).includes(v);
export const readPick = (pick: KpiPick): { period: KpiPeriod; last: boolean } => {
  const last = pick.startsWith('last-');
  return { period: (last ? pick.slice(5) : pick) as KpiPeriod, last };
};

export interface Span { from: string; to: string }

const utc = (day: string): Date => new Date(`${day}T00:00:00Z`);
const key = (d: Date): string => d.toISOString().slice(0, 10);
const ymd = (y: number, m: number, d: number): string => key(new Date(Date.UTC(y, m, d)));

export const addDays = (day: string, n: number): string => { const d = utc(day); d.setUTCDate(d.getUTCDate() + n); return key(d); };
/** Whole days from `a` to `b`; below zero when `b` is earlier. */
export const daysBetween = (a: string, b: string): number => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
export const inSpan = (day: string, s: Span): boolean => day >= s.from && day <= s.to;
export const monthSpan = (day: string): Span => { const d = utc(day), y = d.getUTCFullYear(), m = d.getUTCMonth(); return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) }; };
export const weekSpan = (day: string): Span => { const from = addDays(day, -((utc(day).getUTCDay() + 6) % 7)); return { from, to: addDays(from, 6) }; };

/** The period `back` before the one `today` is in (0 is this one). */
export function kpiSpan(period: KpiPeriod, today: string, yearStarts = 1, back = 0): Span {
  if (period === 'week') return weekSpan(addDays(today, -7 * back));
  const d = utc(today), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const size = { month: 1, quarter: 3, year: 12 }[period];
  // Months since the financial year last began, cut to the start of the period.
  const into = (m - (yearStarts - 1) + 12) % 12;
  const first = m - (into % size) - size * back;
  return { from: ymd(y, first, 1), to: ymd(y, first + size, 0) };
}

/** The last `n` weeks, this one last. */
export const lastWeeks = (today: string, n: number): Span[] => Array.from({ length: n }, (_, i) => weekSpan(addDays(today, -7 * (n - 1 - i))));
/** The weeks of a month, cut at its ends, as far as they have begun; `back` is 1
 *  for the month before. */
export const monthWeeks = (today: string, back = 0): Span[] => {
  const m = kpiSpan('month', today, 1, back), out: Span[] = [];
  for (let from = m.from; from <= m.to && from <= today; from = addDays(out[out.length - 1].to, 1)) { const to = weekSpan(from).to; out.push({ from, to: to < m.to ? to : m.to }); }
  return out;
};
/** The last 12 months, this one last. */
export const lastMonths = (today: string): Span[] => { const d = utc(today); return Array.from({ length: 12 }, (_, i) => monthSpan(ymd(d.getUTCFullYear(), d.getUTCMonth() - 11 + i, 1))); };
/** One column: a week, a month, or a quarter with its number in the year. */
export type Column = Span & { quarter?: number };
/** The spans its columns show: the last 8 weeks, the weeks of this month, the
 *  last 4 quarters, or the last 12 months. This one is always the last, so in
 *  January the quarters of the year before are still there (owner, 2026-12-31). */
export function kpiColumns(period: KpiPeriod, today: string, yearStarts = 1): Column[] {
  if (period === 'week') return lastWeeks(today, 8);
  if (period === 'month') return monthWeeks(today);
  if (period !== 'quarter') return lastMonths(today);
  return [3, 2, 1, 0].map((back) => {
    const s = kpiSpan('quarter', today, yearStarts, back);
    return { ...s, quarter: Math.floor(((utc(s.from).getUTCMonth() - (yearStarts - 1) + 12) % 12) / 3) + 1 };
  });
}

/** With Compare: one place where a bar of each side stands. */
export interface Pair { now?: Span; was?: Span }
/** The days Compare sets beside each other (owner, 2027-01-01): up to the same
 *  day, as Pulse does. `whole`: all of the period before. */
export interface Compared { now: Span; was: Span; whole: boolean; pairs: Pair[] }

/** The same day one period earlier, no later than the end of its month. */
function sameDayBefore(day: string, period: KpiPeriod): string {
  if (period === 'week') return addDays(day, -7);
  const d = utc(day), first = ymd(d.getUTCFullYear(), d.getUTCMonth() - { month: 1, quarter: 3, year: 12 }[period], 1), end = monthSpan(first).to;
  const same = addDays(first, d.getUTCDate() - 1);
  return same < end ? same : end;
}

export function compareSpans(pick: KpiPick, today: string, yearStarts = 1): Compared {
  const { period, last } = readPick(pick), back = last ? 1 : 0;
  const all = kpiSpan(period, today, yearStarts, back), before = kpiSpan(period, today, yearStarts, back + 1);
  const now = last ? all : { from: all.from, to: today }, was = last ? before : { from: before.from, to: sameDayBefore(today, period) };
  const cut = (s: Span, in_: Span): Span | undefined => (s.from > in_.to ? undefined : { from: s.from, to: s.to < in_.to ? s.to : in_.to });
  // A week by its days, a month by its days 1 to 7 and so on, the others by
  // their months: weeks from Monday never begin on the same day of two months.
  const nth = (s: Span, i: number): Span => {
    if (period === 'week') { const d = addDays(s.from, i); return { from: d, to: d }; }
    if (period === 'month') return { from: addDays(s.from, i * 7), to: i === 4 ? s.to : addDays(s.from, i * 7 + 6) };
    const d = utc(s.from); return monthSpan(ymd(d.getUTCFullYear(), d.getUTCMonth() + i, 1));
  };
  const pairs = Array.from({ length: { week: 7, month: 5, quarter: 3, year: 12 }[period] }, (_, i): Pair => {
    const a = cut(nth(all, i), now), b = cut(nth(before, i), was);
    return { ...(a ? { now: a } : {}), ...(b ? { was: b } : {}) };
  }).filter((p) => p.now || p.was);
  return { now, was, whole: was.to === before.to, pairs };
}
