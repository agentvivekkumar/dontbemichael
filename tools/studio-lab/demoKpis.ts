/**
 * The office demo's KPIs: a year of Juniper Financial Planners' business, as
 * the team would have told it to the app, counted by the app's own code
 * (shared/kpiCount.ts). Money and invoices were read in QuickBooks, so the
 * months before the office opened are there too; the rest is the team's work.
 * Everything here is made up.
 */
import { countPage, type KpiPage, type StoredFact, type StoredNote } from '@shared/kpiCount';
import type { KpiPick } from '@shared/kpiPeriods';
import { dayKey } from '@shared/teamPerformance';

const facts: StoredFact[] = [];
const day = (month: number, d: number) => `2026-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const TODAY = dayKey(Date.now()); // Thursday 19 November 2026 (demoDay.ts)
function add(keeper: string, kind: string, work: StoredFact['work'], on: string, more: Partial<StoredFact> = {}) {
  // Nothing that is still to come.
  if (on > TODAY) return;
  const books = work === 'finance' || work === 'sales';
  facts.push({ id: `k${facts.length}`, keeper, kind, work, on, at: Date.now(), source: books ? 'system' : 'work', ...(books ? { from: 'QuickBooks' } : {}), ...more });
}
/** Splits a month's total over its clients, in whole tens, so the parts add up to it. */
function split(total: number, n: number): number[] {
  const part = Math.floor(total / n / 10) * 10;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - part * (n - 1) : part));
}

const CLIENTS = ['The Parks', 'Lena Ortiz', 'Margaret Chen', 'Grace Liu', 'Tom Avery', 'Nina Patel', 'Cole Bakery', 'Ruth Abrams', 'The Novaks', 'Ivy Florists', 'Ben Castillo', 'June Mercer'];
const MONTHS = {
  moneyIn: [23800, 22950, 26100, 27400, 25600, 28900, 24200, 26300, 30100, 31850, 21400],
  sales: [21500, 20800, 24900, 26300, 24100, 27800, 22600, 25700, 29400, 30900, 20700],
  requests: [16, 15, 18, 19, 17, 21, 18, 20, 23, 24, 17],
  meetings: [18, 16, 21, 20, 19, 22, 15, 18, 23, 24, 17],
  leads: [4, 3, 5, 6, 5, 6, 4, 5, 8, 9, 6]
};
const ABOUT = ['an account form', 'a meeting', 'tax papers', 'an account form', 'a fee', 'an account form'];

MONTHS.moneyIn.forEach((total, i) => {
  const m = i + 1;
  const big: Array<[string, number, number]> = [['Oakridge Dental Group', 4200, 2], ['Blue Ridge Builders', 2600, 6], ...(i % 3 === 0 && i < 9 ? [['The Hendersons', 3750, 10] as [string, number, number]] : [])];
  for (const [who, amount, d] of big) add('oscar', 'money in', 'finance', day(m, d), { who, amount });
  split(total - big.reduce((s, [, a]) => s + a, 0), 6).forEach((amount, j) => add('oscar', 'money in', 'finance', day(m, 3 + j * 3), { who: CLIENTS[(i * 5 + j) % CLIENTS.length], amount }));
  for (const [what, amount, d] of [['Wages', 9400, 1], ['Rent', 2100, 1], ['Software', 640, 5], ['Insurance', 480, 8]] as const) add('oscar', 'money out', 'finance', day(m, d), { what, amount });
  split(MONTHS.sales[i], 5).forEach((amount, j) => add('dwight', 'sale', 'sales', day(m, 2 + j * 4), { who: CLIENTS[(i * 3 + j) % CLIENTS.length], amount }));
  const many = (n: number, keeper: string, kind: string, work: StoredFact['work'], more: (j: number, on: string) => Partial<StoredFact>) => {
    for (let j = 0; j < n; j++) { const on = day(m, 1 + ((j * 5) % 18)); add(keeper, kind, work, on, more(j, on)); }
  };
  many(MONTHS.requests[i], 'kelly', 'request', 'support', (j, on) => ({ who: CLIENTS[(i + j) % CLIENTS.length], what: ABOUT[j % ABOUT.length], state: 'done', end: on }));
  many(MONTHS.meetings[i], 'pam', 'meeting', 'front-desk', (j) => ({ who: CLIENTS[(i * 2 + j) % CLIENTS.length], state: 'done' }));
  many(MONTHS.leads[i], 'ryan', 'lead', 'marketing', (j) => ({ who: `Enquiry ${m}.${j}`, what: ['Referral', 'Website', 'Referral', 'Workshop'][(i + j) % 4] }));
});
// Still open today. Oscar's Hendersons invoice is not sent yet, so it is not owed.
for (const [who, amount, on, due] of [['The Parks', 1850, day(10, 22), day(11, 5)], ['Grace Liu', 980, day(10, 29), day(11, 12)], ['Lena Ortiz', 1200, day(11, 10), day(12, 1)]] as const) add('oscar', 'invoice', 'finance', on, { who, amount, due, state: 'open' });
for (const [who, amount, on] of [['Ruth Abrams', 2400, day(11, 7)], ['Cole Bakery', 1800, day(11, 13)]] as const) add('dwight', 'quote', 'sales', on, { who, amount, state: 'open' });
add('kelly', 'request', 'support', day(11, 18), { who: 'Tom Avery', what: 'tax papers', state: 'open' });
for (const who of ['The Parks', 'Lena Ortiz']) add('pam', 'email', 'front-desk', day(11, 18), { who, what: 'a review slot', state: 'open' });
add('ryan', 'draft', 'marketing', day(11, 17), { who: 'Note to past clients', what: 'Email', state: 'open' });

const notes: StoredNote[] = [{ id: 1, keeper: 'oscar', type: 'tip', work: 'finance', title: 'Remind the Parks first', text: 'Their $1,850 invoice is 14 days past its date, longer than any other.', at: Date.now(), behind: ['The Parks'] }];

/** The KPIs page for these members (all of them: null), as main would send it. */
export const kpis = (who: string[] | null, period: KpiPick, compare = false): KpiPage => countPage({
  facts: who ? facts.filter((f) => who.includes(f.keeper)) : facts, readings: [], notes: who ? notes.filter((n) => who.includes(n.keeper)) : notes,
  period, today: TODAY, currency: 'USD', brief: !who, compare
});
