'use strict';
/**
 * Compare on the KPIs (docs/designs/role-kpis.md, "Compare"): each KPI beside
 * the period before it, the same days on both sides, and nothing said where
 * nothing is known.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { countPage } = loadTs('src/shared/kpiCount.ts');
const P = loadTs('src/shared/kpiPeriods.ts');
const { KNOWN_KINDS } = loadTs('src/shared/kpiFacts.ts');
let n = 0;
const f = (kind, on, more = {}) => ({ id: `r${++n}`, keeper: 'm', kind, work: KNOWN_KINDS[kind]?.work ?? 'sales', on, source: 'work', at: n, ...more });
const r = (kind, from, to, more = {}) => ({ id: `s${++n}`, keeper: 'm', kind, work: KNOWN_KINDS[kind]?.work ?? 'sales', from, to, read: P.addDays(to, 1), system: 'the books', parts: [], at: n, ...more });
const page = (facts, period, today, more = {}) => countPage({ facts, readings: [], period, today, currency: 'USD', compare: true, ...more });
const cards = (p) => p.sections.flatMap((s) => s.cards);
const card = (p, shape, kind) => cards(p).find((c) => c.shape === shape && (!kind || c.kind === kind));
const vs = (p, kind, shape = 'total') => card(p, shape, kind).vs;
const times = (k, make) => Array.from({ length: k }, (_, i) => make(i));
const days = (s) => (s ? P.daysBetween(s.from, s.to) + 1 : 0);
const span = (from, to) => ({ from, to });
/** One a day, so a count is a number of days. */
const daily = (from, to, kind = 'complaint') => times(P.daysBetween(from, to) + 1, (i) => f(kind, P.addDays(from, i), { who: `C${i}` }));

test('both sides are the same days, no later than the end of a shorter month', () => {
  const at = (pick, today, ys) => { const c = P.compareSpans(pick, today, ys); return [c.now, c.was, c.whole]; };
  assert.deepEqual(at('month', '2027-01-10'), [span('2027-01-01', '2027-01-10'), span('2026-12-01', '2026-12-10'), false]);
  assert.deepEqual(at('month', '2027-01-01'), [span('2027-01-01', '2027-01-01'), span('2026-12-01', '2026-12-01'), false]);
  assert.deepEqual(at('month', '2026-03-31'), [span('2026-03-01', '2026-03-31'), span('2026-02-01', '2026-02-28'), true]);
  assert.deepEqual(at('year', '2028-02-29'), [span('2028-01-01', '2028-02-29'), span('2027-01-01', '2027-02-28'), false]);
  assert.deepEqual(at('week', '2026-12-20'), [span('2026-12-14', '2026-12-20'), span('2026-12-07', '2026-12-13'), true], 'a Sunday: both whole');
  assert.deepEqual(at('week', '2026-12-16'), [span('2026-12-14', '2026-12-16'), span('2026-12-07', '2026-12-09'), false]);
  assert.deepEqual(at('quarter', '2026-12-31'), [span('2026-10-01', '2026-12-31'), span('2026-07-01', '2026-09-30'), true]);
  assert.deepEqual(at('quarter', '2026-05-31'), [span('2026-04-01', '2026-05-31'), span('2026-01-01', '2026-02-28'), false]);
  assert.deepEqual(at('year', '2026-06-10', 4), [span('2026-04-01', '2026-06-10'), span('2025-04-01', '2025-06-10'), false]);
  assert.deepEqual(at('last-year', '2026-06-10', 4), [span('2025-04-01', '2026-03-31'), span('2024-04-01', '2025-03-31'), true]);
  assert.deepEqual(at('last-month', '2026-12-14'), [span('2026-11-01', '2026-11-30'), span('2026-10-01', '2026-10-31'), true]);
});

test('the pairs hold every compared day once, on any day of three years', () => {
  for (const ys of [1, 4, 11]) for (let i = 0; i < 1100; i += ys === 1 ? 1 : 7) {
    const today = P.addDays('2026-01-01', i);
    for (const pick of [...P.KPI_PERIODS, ...P.KPI_LAST]) {
      const c = P.compareSpans(pick, today, ys);
      for (const side of ['now', 'was']) {
        const got = c.pairs.map((p) => p[side]).filter(Boolean);
        assert.equal(got[0].from, c[side].from, `${pick} ${today} ${side}`); assert.equal(got[got.length - 1].to, c[side].to, `${pick} ${today} ${side}`);
        got.slice(1).forEach((s, j) => assert.equal(s.from, P.addDays(got[j].to, 1), `${pick} ${today} ${side}`));
      }
      // While it goes on: all of both, each day once, and today never as still to come.
      if (pick.startsWith('last-')) { assert.equal(c.ahead, undefined, pick); continue; }
      if (!c.ahead) { assert.ok(c.whole, `${pick} ${today}`); continue; }
      const { before, slots, done } = c.ahead, now = slots.map((p) => p.now).filter(Boolean);
      assert.deepEqual([days(before), now[0].from], [slots.reduce((a, p) => a + days(p.was), 0), c.now.from], `${pick} ${today}`);
      now.slice(1).forEach((s, j) => assert.equal(s.from, P.addDays(now[j].to, 1), `${pick} ${today}`));
      assert.equal(!!done, now[now.length - 1].to === today, `${pick} ${today}`);
      for (const p of slots) assert.equal(p.ahead, !p.now || p.now.to <= today ? undefined : p.now.from > today ? 'all' : 'rest', `${pick} ${today}`);
    }
  }
});

test('the bars of a pair add up to the number on both sides', () => {
  const facts = daily('2025-01-01', '2026-12-10', 'request');
  for (const pick of [...P.KPI_PERIODS, ...P.KPI_LAST]) {
    const p = page(facts, pick, '2026-12-10'), c = card(p, 'total', 'request');
    if (pick === 'last-year') { assert.equal(c.vs.since, '2025-01-01', 'nothing of 2024'); continue; }
    assert.equal(c.value, days(p.compare.now), pick); assert.equal(c.vs.was, days(p.compare.was), pick);
    const add = (side) => c.vs.pairs.reduce((a, x) => a + (x[side] ?? 0), 0);
    // While it goes on the bars show all of the one before; the number keeps to the same days.
    assert.deepEqual([add('now'), add('was')], [c.value, p.compare.ahead ? days(p.compare.ahead.before) : c.vs.was], pick);
    assert.equal(c.vs.whole, p.compare.ahead ? days(p.compare.ahead.before) : undefined, pick);
  }
});

test('a sale on the 11th of last month is compared from the 11th on', () => {
  const facts = [f('sale', '2026-11-02', { amount: 10 }), f('sale', '2026-12-11', { amount: 500 }), f('sale', '2026-12-02', { amount: 40 }), f('sale', '2027-01-03', { amount: 60 })];
  assert.equal(vs(page(facts, 'month', '2027-01-10'), 'sale').was, 40);
  assert.equal(vs(page(facts, 'month', '2027-01-11'), 'sale').was, 540);
  assert.equal(vs(page(facts, 'last-month', '2027-01-10'), 'sale').was, 10);
});

test('a total read by the month is never cut: whole ones only, and how far', () => {
  const m = (month, to, amount, more) => r('money in', `2026-${month}-01`, `2026-${month}-${to}`, { amount, ...more });
  const readings = [m('07', 31, 100), m('08', 31, 200), m('09', 30, 300), m('10', 31, 400), m('11', 30, 500), m('12', 31, 60, { read: '2026-12-14' })];
  const on = (pick, today = '2026-12-14', rs = readings) => vs(page([], pick, today, { readings: rs }), 'money in');
  assert.deepEqual(on('month'), { all: 500, whole: 500 }, 'December goes on: no difference, one bar each');
  const q = on('quarter');
  assert.deepEqual([q.was, q.now, q.upTo], [300, 900, { now: '2026-11-30', was: '2026-08-31' }]);
  assert.deepEqual([q.pairs, q.whole], [[{ now: 400, was: 100 }, { now: 500, was: 200 }, { now: 60, was: 300, ahead: 'rest' }], 600]);
  const end = [...readings.slice(0, 4), m('11', 30, 500, { read: '2026-11-30' })];
  assert.equal(on('month', '2026-11-30', end).whole, 400, 'the last day of a shorter month, too');
  const last = on('last-month');
  assert.deepEqual([last.was, last.upTo, last.all], [400, undefined, undefined], 'a finished one in full');
  // Read on the 26th it misses days; on its last day it is whole, with a note.
  const nov = (read) => readings.map((x) => (x.from === '2026-11-01' ? { ...x, read } : x));
  assert.equal(on('last-month', '2026-12-14', nov('2026-11-26')).was, undefined);
  const noted = card(page([], 'last-month', '2026-12-14', { readings: nov('2026-11-30') }), 'total', 'money in');
  assert.equal(noted.vs.was, 400); assert.deepEqual(noted.early, [{ from: '2026-11-01', to: '2026-11-30', read: '2026-11-30' }]);
  const before = readings.map((x) => (x.from === '2026-10-01' ? { ...x, read: '2026-10-31' } : x));
  assert.deepEqual(card(page([], 'last-month', '2026-12-14', { readings: before }), 'total', 'money in').early, [{ from: '2026-10-01', to: '2026-10-31', read: '2026-10-31' }], 'the note covers the other side too');
});

test('not recorded is not zero', () => {
  const from = (day) => vs(page(daily(day, '2026-12-14'), 'last-month', '2026-12-14'), 'complaint', 'mood');
  const total = (day, pick = 'last-month') => vs(page(daily(day, '2026-12-14', 'request'), pick, '2026-12-14'), 'request');
  assert.equal(total('2026-10-08').was, 24, 'a week after its start still counts');
  assert.deepEqual(total('2026-10-09'), { since: '2026-10-09' });
  assert.deepEqual(total('2026-10-20'), { since: '2026-10-20' });
  assert.deepEqual(from('2026-10-20'), { since: '2026-10-20' }, 'the same for a card of names');
  const all = page(daily('2026-10-20', '2026-12-14'), 'last-month', '2026-12-14');
  assert.equal(all.compare.none, true, 'true of every KPI: the page says it once');
  const some = page([...daily('2026-10-20', '2026-12-14'), f('sale', '2026-09-01', { amount: 5 }), f('sale', '2026-11-03', { amount: 5 })], 'last-month', '2026-12-14');
  assert.equal(some.compare.none, undefined); assert.deepEqual(vs(some, 'sale'), { nothing: true }, 'recorded, and nothing happened');
});

test('nothing in the picked period stays Nothing yet, beside what was there before', () => {
  const p = page([f('sale', '2026-11-05', { amount: 7 }), f('sale', '2026-12-01', { amount: 90 }), f('sale', '2026-12-20', { amount: 10 })], 'month', '2027-01-01');
  const c = card(p, 'total', 'sale');
  assert.deepEqual([c.none, c.value, c.vs.was, c.vs.whole], [true, 0, 90, 100]);
  assert.deepEqual(c.vs.pairs, [{ now: null, was: 90, ahead: 'rest' }, { now: null, was: null, ahead: 'all' }, { now: null, was: 10, ahead: 'all' }, { now: null, was: null, ahead: 'all' }, { now: null, was: null, ahead: 'all' }], 'all of it is still to come');
  const none = card(page([f('sale', '2026-11-05', { amount: 7 }), f('sale', '2026-12-20', { amount: 10 })], 'month', '2027-01-01'), 'total', 'sale');
  assert.deepEqual([none.none, none.vs], [true, { all: 10, whole: 10 }], 'nothing by the 1st: all of it');
});

test('a period that goes on stands beside all of the one before, what is still to come marked', () => {
  const bars = (facts, pick, today) => vs(page(facts, pick, today), 'request').pairs;
  const old = f('request', '2024-01-01'), all = (was) => ({ now: null, was, ahead: 'all' });
  assert.deepEqual(bars([old, ...daily('2026-11-01', '2026-12-10', 'request')], 'month', '2026-12-10'), [{ now: 7, was: 7 }, { now: 3, was: 7, ahead: 'rest' }, all(7), all(7), all(2)]);
  assert.deepEqual(bars([old, ...daily('2026-12-07', '2026-12-16', 'request')], 'week', '2026-12-16'), [...times(3, () => ({ now: 1, was: 1 })), ...times(4, () => all(1))]);
  assert.deepEqual(bars([old, ...daily('2026-10-01', '2026-12-31', 'request')], 'quarter', '2027-01-01'), [{ now: null, was: 31, ahead: 'rest' }, all(30), all(31)]);
  const year = bars([old, ...daily('2025-01-01', '2026-02-10', 'request')], 'year', '2026-02-10');
  assert.deepEqual([year.length, year[0], year[1], year[11]], [12, { now: 31, was: 31 }, { now: 10, was: 28, ahead: 'rest' }, all(31)]);
  // February has no 29th to come; January still shows its last days.
  const feb = bars([old, ...daily('2026-01-01', '2026-02-03', 'request')], 'month', '2026-02-03');
  assert.deepEqual(feb[4], { now: null, was: 3 });
  assert.deepEqual(bars([old, ...daily('2026-02-01', '2026-03-03', 'request')], 'month', '2026-03-03')[4], all(null));
  const last = bars([old, ...daily('2026-01-01', '2026-02-28', 'request')], 'month', '2026-02-28');
  assert.deepEqual([last.some((x) => x.ahead), last[4]], [false, { now: null, was: 3 }], 'nothing is to come on the last day');
});

test('records that begin within the period before: its bars show, without a difference', () => {
  const v = vs(page(daily('2026-11-20', '2026-12-10', 'request'), 'month', '2026-12-10'), 'request');
  assert.deepEqual([v.since, v.was, v.whole], ['2026-11-20', undefined, 11]);
  assert.deepEqual(v.pairs.map((x) => x.was), [null, null, 2, 7, 2]);
  const c = card(page(daily('2026-12-02', '2026-12-10', 'request'), 'month', '2026-12-10'), 'total', 'request');
  assert.deepEqual([c.vs, !!c.columns], [{ since: '2026-12-02' }, true], 'none of it recorded: the chart it always had');
});

test('two currencies are never added', () => {
  const p = (was) => vs(page([f('sale', '2026-09-01', { amount: 1 }), ...was, f('sale', '2026-11-02', { amount: 100 }), f('sale', '2026-11-09', { amount: 50 })], 'last-month', '2026-12-14'), 'sale');
  const mixed = p([f('sale', '2026-10-02', { amount: 30 }), f('sale', '2026-10-03', { amount: 999, currency: 'EUR' })]);
  assert.equal(mixed.was, 30); assert.deepEqual(mixed.apart, [{ amount: 999, currency: 'EUR' }]);
  const other = p([f('sale', '2026-10-03', { amount: 999, currency: 'EUR' })]);
  assert.deepEqual(other, { apart: [{ amount: 999, currency: 'EUR' }] }, 'no zero, and no "nothing recorded"');
});

test('a customer who stopped buying has a row, and one a system leaves out is not zero', () => {
  const sale = (who, on, amount) => f('sale', on, { who, amount });
  const facts = [sale('Old', '2026-09-01', 1), sale('Gone', '2026-10-05', 900), sale('Ana', '2026-10-06', 50), ...[['Ana', 400], ['Lee', 300], ['Kim', 200], ['Bo', 20], ['Cy', 10]].map(([who, a], i) => sale(who, `2026-11-0${i + 1}`, a))];
  const two = card(page(facts, 'last-month', '2026-12-14'), 'top', 'sale').two;
  assert.deepEqual(two.find((x) => x.name === 'Gone'), { name: 'Gone', now: 0, was: 900 });
  assert.deepEqual(two.find((x) => x.name === 'Ana'), { name: 'Ana', now: 400, was: 50 });
  const parts = (...xs) => xs.map(([name, amount]) => ({ name, amount }));
  const readings = [r('money in', '2026-10-01', '2026-10-31', { amount: 1000, parts: parts(['Ana', 500], ['Lee', 300], ['Kim', 150], ['Tom', 50]) }), r('money in', '2026-11-01', '2026-11-30', { amount: 1000, parts: parts(['Ana', 500], ['Patel', 300], ['Kim', 150], ['Tom', 50]) })];
  const sys = card(page([], 'last-month', '2026-12-14', { readings }), 'top', 'money in').two;
  assert.deepEqual(sys.find((x) => x.name === 'Patel'), { name: 'Patel', now: 300, was: null });
  assert.deepEqual(sys.find((x) => x.name === 'Lee'), { name: 'Lee', now: null, was: 300 });
});

test('what they were about: the rows and the rest add up on both sides', () => {
  const ask = (on, what) => f('request', on, what ? { what } : {});
  const facts = [ask('2026-10-01', 'price'), ...['price', 'price', 'refund', 'size', 'late', 'late', 'late'].map((w, i) => ask(`2026-10-1${i}`, w)), ask('2026-10-20'),
    ...['price', 'price', 'price', 'refund', 'new', 'colour', 'hours', 'stairs'].map((w, i) => ask(`2026-11-1${i}`, w)), ask('2026-11-20')];
  const c = card(page(facts, 'last-month', '2026-12-14'), 'by', 'request');
  const add = (side) => c.two.reduce((a, x) => a + x[side], 0) + c.twoRest.others[side] + c.twoRest.none[side];
  assert.deepEqual([add('now'), add('was')], [9, 9]);
  assert.deepEqual(c.two.find((x) => x.name === 'late'), { name: 'late', now: 0, was: 3 });
});

test('won and lost, checks kept, how long, happy and unhappy: both periods', () => {
  const done = (kind, on, state, more) => f(kind, on, { state, end: on, ...more });
  const facts = [
    ...times(10, (i) => done('quote', P.addDays('2026-10-02', i), i < 6 ? 'won' : 'lost', { who: `A${i}` })), ...times(8, (i) => done('quote', P.addDays('2026-11-02', i), i < 2 ? 'won' : 'lost', { who: `B${i}` })),
    ...times(12, (i) => done('quality check', P.addDays('2026-10-01', i), i < 9 ? 'done' : 'lost', { what: 'Till count' })), ...times(14, (i) => done('quality check', P.addDays('2026-11-01', i), i < 12 ? 'done' : 'lost', { what: 'Till count' })),
    f('complaint', '2026-10-01', { who: 'Z' }), f('praise', '2026-10-02', { who: 'Y' }), f('praise', '2026-11-02', { who: 'X' }), f('complaint', '2026-11-03', { who: 'W' })
  ];
  const p = page(facts, 'last-month', '2026-12-14');
  const q = card(p, 'outcome', 'quote'); assert.deepEqual([q.yes, q.no, q.old.yes, q.old.no], [2, 6, 6, 4]);
  const k = card(p, 'share', 'quality check'); assert.deepEqual([k.done, k.total, k.old], [12, 14, { done: 9, total: 12 }]);
  const m = card(p, 'mood'); assert.deepEqual([m.happy, m.unhappy, m.old], [1, 1, { happy: 1, unhappy: 1 }]);
});

test('new and left customers are compared, and how many there are now is not', () => {
  const c = (on, end) => f('customer', on, { who: `K${n}`, state: 'open', ...(end ? { end } : {}) });
  const p = page([c('2024-03-01'), c('2026-10-03'), c('2026-10-09'), c('2026-11-04'), c('2026-02-01', '2026-10-20')], 'last-month', '2026-12-14');
  const run = card(p, 'running', 'customer');
  assert.deepEqual([run.n, run.started, run.ended, run.old], [4, 1, 0, { started: 2, ended: 1 }]);
});

test('what stands today goes under Now, as on the page of a last period', () => {
  const p = page([f('quote', '2026-12-01', { who: 'Lee', state: 'open', amount: 5 }), f('invoice', '2026-11-01', { who: 'Lee', amount: 9, state: 'open', due: '2026-12-01' }), f('sale', '2026-11-02', { amount: 3 }), f('sale', '2026-12-02', { amount: 3 })], 'month', '2026-12-14');
  for (const c of cards(p)) assert.equal(!!c.now, c.shape !== 'total', `${c.kind} ${c.shape}`);
});

test('without Compare nothing of it is on the page', () => {
  const facts = [...daily('2026-09-01', '2026-12-14'), ...times(9, (i) => f('sale', P.addDays('2026-10-01', i * 8), { who: `W${i % 5}`, amount: 10 + i }))];
  for (const pick of [...P.KPI_PERIODS, ...P.KPI_LAST]) for (const brief of [true, false]) {
    const p = countPage({ facts, readings: [], period: pick, today: '2026-12-14', currency: 'USD', brief });
    assert.doesNotMatch(JSON.stringify(p), /"(vs|two|twoRest|old|compare)":/, pick);
  }
});
