'use strict';
// Last week, last month, last quarter and last year on the KPIs page
// (docs/designs/role-kpis.md, "The period before", owner 2027-01-01).
const { test } = require('node:test');
const assert = require('node:assert');
const loadTs = require('./load-ts.cjs');
const C = loadTs('src/shared/kpiCount.ts'), P = loadTs('src/shared/kpiPeriods.ts'), F = loadTs('src/shared/kpiFacts.ts');

const NEW_YEAR = '2027-01-01';
let n = 0;
const f = (kind, on, more = {}) => ({ id: `f${++n}`, keeper: 'm', kind, work: F.KNOWN_KINDS[kind]?.work ?? 'sales', on, source: 'work', at: n, ...more });
const r = (kind, from, to, read, more = {}) => ({ id: `r${++n}`, keeper: 'm', kind, work: F.KNOWN_KINDS[kind]?.work ?? 'sales', from, to, read, system: 'the books', parts: [], at: n, ...more });
const page = (facts, period, more = {}) => C.countPage({ facts, readings: [], today: NEW_YEAR, currency: 'USD', period, ...more });
const cards = (p) => p.sections.flatMap((s) => s.cards);
const card = (p, shape, kind) => cards(p).find((c) => c.shape === shape && (!kind || c.kind === kind));
const sale = (on, amount = 10, more = {}) => f('sale', on, { amount, ...more });

test('the eight picks, and nothing else', () => {
  for (const p of ['week', 'month', 'quarter', 'year', 'last-week', 'last-month', 'last-quarter', 'last-year']) assert.ok(P.isKpiPick(p), p);
  for (const p of ['last', 'last-', 'last-day', 'decade', '', null, 7, ['week']]) assert.equal(P.isKpiPick(p), false, String(p));
  assert.deepEqual(P.readPick('last-month'), { period: 'month', last: true }); assert.deepEqual(P.readPick('year'), { period: 'year', last: false });
});

test('which days a last period was', () => {
  const span = (period, today, yearStarts = 1) => { const p = page([], period, { today, yearStarts }); assert.equal(p.last, true); return [p.period, p.span.from, p.span.to]; };
  assert.deepEqual(span('last-week', NEW_YEAR), ['week', '2026-12-21', '2026-12-27']);
  assert.deepEqual(span('last-month', NEW_YEAR), ['month', '2026-12-01', '2026-12-31']);
  assert.deepEqual(span('last-quarter', NEW_YEAR), ['quarter', '2026-10-01', '2026-12-31']);
  assert.deepEqual(span('last-year', NEW_YEAR), ['year', '2026-01-01', '2026-12-31']);
  assert.deepEqual(span('last-week', '2027-01-04'), ['week', '2026-12-28', '2027-01-03'], 'a Monday: the week that ended yesterday');
  assert.deepEqual(span('last-month', '2028-03-01'), ['month', '2028-02-01', '2028-02-29'], 'a leap year');
  assert.deepEqual(span('last-month', '2026-12-31'), ['month', '2026-11-01', '2026-11-30'], 'the 31st, after a month of 30 days');
  // A financial year from April.
  assert.deepEqual(span('last-quarter', NEW_YEAR, 4), ['quarter', '2026-10-01', '2026-12-31']);
  assert.deepEqual(span('last-year', NEW_YEAR, 4), ['year', '2025-04-01', '2026-03-31']);
  assert.equal(page([], 'month').last, undefined);
});

test('a sale is in the period of its day, never in two', () => {
  const facts = [sale('2026-10-01', 1), sale('2026-12-01', 2), sale('2026-12-31', 4), sale(NEW_YEAR, 8), sale('2026-09-30', 16)];
  const sold = (period) => card(page(facts, period), 'total').value;
  assert.equal(sold('last-month'), 6); assert.equal(sold('month'), 8);
  assert.equal(sold('last-quarter'), 7); assert.equal(sold('quarter'), 8);
  assert.equal(sold('last-year'), 23); assert.equal(sold('year'), 8);
});

test('the bars end with that period, which has the strong color', () => {
  const facts = [sale('2026-02-03', 1), sale('2026-05-03', 2), sale('2026-08-03', 3), sale('2026-12-02', 4), sale('2026-12-09', 5), sale('2026-12-22', 6), sale(NEW_YEAR, 99)];
  const bars = (period) => card(page(facts, period), 'total').columns;
  assert.deepEqual(bars('last-quarter').map((c) => [c.quarter, c.value, c.hot]), [[1, 1, false], [2, 2, false], [3, 3, false], [4, 15, true]]);
  assert.deepEqual(bars('last-month').map((c) => [c.from, c.value, c.hot]), [['2026-12-01', 4, true], ['2026-12-07', 5, true], ['2026-12-14', null, true], ['2026-12-21', 6, true], ['2026-12-28', null, true]], 'all its weeks, also the last one');
  const year = bars('last-year');
  assert.equal(year[0].from, '2026-02-01'); assert.equal(year[year.length - 1].to, '2026-12-31'); assert.ok(year.every((c) => c.hot));
  const weeks = bars('last-week');
  assert.deepEqual([weeks[weeks.length - 1].to, weeks.filter((c) => c.hot).length], ['2026-12-27', 1]);
  // The whole company shares them.
  assert.deepEqual(page(facts, 'last-quarter', { brief: true }).axis.spans.map((s) => s.quarter), [1, 2, 3, 4]);
});

test('compared with the one before it, a whole year back in December too', () => {
  const facts = [sale('2025-01-02', 5), sale('2025-11-20', 7), sale('2026-03-05', 20), sale('2026-09-09', 30), sale('2026-11-03', 40), sale('2026-12-03', 50)];
  const was = (period, today = NEW_YEAR) => card(page(facts, period, { today }), 'total').before;
  assert.equal(was('last-month'), 40); assert.equal(was('last-quarter'), 30); assert.equal(was('last-year'), 12); assert.equal(was('last-year', '2027-12-31'), 12);
});

test('what waits now stands apart, and is not in the numbers of that month', () => {
  const quote = (on, more) => f('quote', on, { who: `Q${++n}`, amount: 100, ...more });
  const facts = [quote('2026-11-10', { state: 'open' }), ...['2026-12-05', '2026-12-12', '2026-12-19'].map((end) => quote('2026-11-02', { state: 'lost', end })), quote('2026-12-20', { state: 'won', end: NEW_YEAR }), sale('2026-12-04')];
  const p = page(facts, 'last-month');
  assert.equal(card(p, 'open').now, true); assert.equal(card(p, 'open').n, 1); assert.equal(card(p, 'open').rows[0].days, 52, 'counted to today');
  const went = card(p, 'outcome');
  assert.deepEqual([went.now, went.yes, went.no], [undefined, 0, 3], 'the one won today is not last month\'s');
  assert.equal(card(p, 'total').now, undefined);
  // This month says nothing of it: the page is as it was.
  assert.ok(cards(page(facts, 'month')).every((c) => !('now' in c)));
});

test('every card about today is marked, and none is lost', () => {
  const facts = [
    f('bill', '2026-12-10', { who: 'Power Co', amount: 50, state: 'open', due: '2027-01-09' }), f('time off', '2026-12-30', { who: 'Ann', end: '2027-01-04' }),
    f('access review', '2026-12-01', { what: 'Logins' }), ...['Bank', 'Mail'].map((what) => f('two step login', '2026-06-01', { what, state: 'done' })),
    ...['A', 'B', 'C'].map((who) => f('contact', '2026-10-01', { who })), ...[1, 2].map(() => f('problem', '2026-12-15', { what: 'Printer', state: 'open' })),
    ...['2026-09-01', '2026-09-15', '2026-09-29', '2026-10-13'].map((on) => sale(on, 5, { who: 'Lee' }))
  ];
  const readings = [r('cash in the bank', '2026-12-31', '2026-12-31', '2026-12-31', { value: 900, unit: 'money' })];
  const p = page(facts, 'last-month', { readings });
  const now = cards(p).filter((c) => c.now).map((c) => c.shape);
  for (const shape of ['open', 'dates', 'away', 'latest', 'share', 'since', 'again', 'rhythm', 'level']) assert.ok(now.includes(shape), shape);
  const today = new Set(cards(page(facts, 'month', { readings })).map((c) => c.id));
  for (const c of cards(p).filter((x) => x.now)) assert.ok(today.has(c.id), c.id);
});

test('customers now: who came and went is that month\'s, and without any it is only today', () => {
  const facts = [f('customer', '2026-03-01', { who: 'A', state: 'open' }), f('customer', '2026-04-01', { who: 'B', state: 'done', end: '2026-12-10' }), f('customer', NEW_YEAR, { who: 'C', state: 'open' })];
  const c = card(page(facts, 'last-month'), 'running');
  assert.deepEqual([c.n, c.started, c.ended, c.endedNames, c.now], [2, 0, 1, ['B'], undefined]);
  const quiet = card(page([facts[0]], 'last-month'), 'running');
  assert.deepEqual([quiet.n, quiet.now], [1, true]);
});

test('on the company page the period\'s own number leads, and open work stands in its own place', () => {
  const facts = [f('customer', '2026-01-05', { who: 'A', state: 'open' }), sale('2026-12-04', 30), f('deal', '2026-11-01', { who: 'B', state: 'open', amount: 5 })];
  const row = (fs) => page(fs, 'last-month', { brief: true }).sections.find((s) => s.work === 'sales').row;
  assert.deepEqual([row(facts).main.shape, row(facts).main.value, row(facts).open.shape], ['total', 30, 'open']);
  const only = row([f('deal', '2026-11-01', { who: 'B', state: 'open', amount: 5 })]);
  assert.equal(only.main, undefined); assert.equal(only.open.shape, 'open');
});

test('a total read before its days were over says so, until it is read again', () => {
  const dec = (read, count = 9) => r('meeting', '2026-12-01', '2026-12-31', read, { count });
  const early = (readings, period = 'last-month') => card(page([], period, { readings }), 'total').early;
  assert.deepEqual(early([dec('2026-12-26')]), [{ from: '2026-12-01', to: '2026-12-31', read: '2026-12-26' }]);
  assert.ok(early([dec('2026-12-31')]), 'on its last day there was still some of it to come');
  assert.equal(early([dec('2026-12-26'), dec('2027-01-02')]), undefined);
  assert.equal(card(page([], 'month', { today: '2026-12-31', readings: [dec('2026-12-26')] }), 'total').early, undefined, 'a month still going on is never whole');
  assert.ok(early([r('meeting', '2026-12-21', '2026-12-27', '2026-12-25', { count: 2 })], 'last-week'));
  // October, never read again.
  const oct = r('meeting', '2026-10-01', '2026-10-31', '2026-10-30', { count: 3 }), nov = r('meeting', '2026-11-01', '2026-11-30', '2026-12-04', { count: 4 });
  assert.deepEqual(early([oct, nov, dec('2027-01-02')], 'last-quarter').map((e) => e.from), ['2026-10-01']);
  // Money out beside money in keeps its note.
  const both = [r('money in', '2026-12-01', '2026-12-31', '2027-01-02', { amount: 9 }), r('money out', '2026-12-01', '2026-12-31', '2026-12-26', { amount: 4 })];
  const c = card(page([], 'last-month', { readings: both }), 'total', 'money in');
  assert.equal(c.second.value, 4); assert.ok(c.early);
  // Counted from facts alone: no such note.
  assert.equal(card(page([sale('2026-12-04')], 'last-month'), 'total').early, undefined);
});

test('nothing in the last period: no zero, the ones before it stay, and a new office has none', () => {
  const c = card(page([sale('2026-03-04', 7), sale('2026-08-04', 9)], 'last-quarter'), 'total');
  assert.equal(c.none, true); assert.deepEqual(c.columns.map((x) => x.value), [7, null, 9, null]);
  assert.equal(card(page([sale('2026-08-04', 9)], 'last-quarter'), 'total').before, 9);
  const young = page([sale(NEW_YEAR)], 'last-month');
  assert.deepEqual([young.sections.length, young.elsewhere], [0, true]);
});

test('it moves on at the midnight that ends a month', () => {
  const facts = [sale('2026-11-04', 3), sale('2026-12-04', 5)];
  assert.equal(card(page(facts, 'last-month', { today: '2026-12-31' }), 'total').value, 3);
  assert.equal(card(page(facts, 'last-month'), 'total').value, 5);
});
