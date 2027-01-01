'use strict';
/**
 * The KPI list and the sums (docs/designs/role-kpis.md, steps 4 and 8): every
 * KPI with facts that show it and facts that must not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { countPage } = loadTs('src/shared/kpiCount.ts');
const P = loadTs('src/shared/kpiPeriods.ts');
const { KNOWN_KINDS } = loadTs('src/shared/kpiFacts.ts');
const TODAY = '2026-12-31';
let n = 0;
const f = (kind, on, more = {}) => ({ id: `r${++n}`, keeper: 'm', kind, work: KNOWN_KINDS[kind]?.work ?? 'sales', on, source: 'work', at: n, ...more });
const r = (kind, from, to, more = {}) => ({ id: `s${++n}`, keeper: 'm', kind, work: KNOWN_KINDS[kind]?.work ?? 'sales', from, to, read: TODAY, system: 'the books', parts: [], at: n, ...more });
const page = (facts, more = {}) => countPage({ facts, readings: [], period: 'quarter', today: TODAY, currency: 'USD', ...more });
const cards = (p) => p.sections.flatMap((s) => s.cards);
const card = (p, shape, kind) => cards(p).find((c) => c.shape === shape && (!kind || c.kind === kind));
const times = (k, make) => Array.from({ length: k }, (_, i) => make(i));

test('periods follow the calendar, or the month the financial year starts', () => {
  assert.deepEqual(P.kpiSpan('week', TODAY), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(P.kpiSpan('month', '2026-02-10'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(P.kpiSpan('quarter', TODAY), { from: '2026-10-01', to: '2026-12-31' });
  assert.deepEqual(P.kpiSpan('quarter', TODAY, 1, 1), { from: '2026-07-01', to: '2026-09-30' });
  assert.deepEqual(P.kpiSpan('year', TODAY, 4), { from: '2026-04-01', to: '2027-03-31' });
  assert.deepEqual(P.kpiSpan('year', '2026-02-10', 4), { from: '2025-04-01', to: '2026-03-31' });
  assert.deepEqual(P.kpiSpan('quarter', '2026-01-15', 2), { from: '2025-11-01', to: '2026-01-31' });
  assert.deepEqual(P.kpiSpan('quarter', '2026-01-15', 1, 1), { from: '2025-10-01', to: '2025-12-31' });
  assert.equal(P.kpiColumns('year', TODAY).length, 12);
  assert.deepEqual(P.kpiColumns('week', TODAY)[7], P.kpiSpan('week', TODAY));
});

test('sales are the sum of the period, with the quarter before only when it was recorded from its start', () => {
  const now = [f('sale', '2026-10-05', { amount: 0.1 }), f('sale', '2026-12-31', { amount: 0.2 })];
  const c = card(page(now), 'total');
  assert.equal(c.value, 0.3); assert.equal(c.unit, 'money'); assert.equal(c.before, undefined); assert.equal(c.columns, undefined); assert.equal(c.also, 2);
  assert.equal(card(page([...now, f('sale', '2026-08-20', { amount: 9 })]), 'total').before, undefined, 'half a quarter is no comparison');
  assert.equal(card(page([...now, f('sale', '2026-07-03', { amount: 9 })]), 'total').before, 9);
  const cols = card(page([...now, f('sale', '2026-11-03', { amount: 5 })]), 'total').columns;
  assert.deepEqual(cols.map((x) => [x.value, x.hot]), [[0.1, true], [5, true], [0.2, true]]);
});

test('nothing recorded is never zero: no card, no column, and the page says it is elsewhere', () => {
  const p = page([f('sale', '2025-03-05', { amount: 10 })]);
  assert.deepEqual(p.sections, []); assert.equal(p.elsewhere, true);
  assert.equal(page([]).elsewhere, false);
  const cols = card(page([f('sale', '2026-07-05', { amount: 10 }), f('sale', '2026-09-05', { amount: 10 }), f('sale', '2026-12-05', { amount: 10 })], { period: 'year' }), 'total').columns;
  assert.deepEqual(cols.map((c) => c.value), [10, null, 10, null, null, 10]);
});

test('two currencies are never added', () => {
  const c = card(page([f('sale', '2026-12-01', { amount: 100 }), f('sale', '2026-12-02', { amount: 70, currency: 'EUR' }), f('sale', '2026-12-03', { amount: 30, currency: 'EUR' })]), 'total');
  assert.equal(c.value, 100); assert.equal(c.currency, 'USD'); assert.deepEqual(c.apart, [{ currency: 'EUR', amount: 100 }]);
});

test('on days a reading covers, only the reading counts', () => {
  const facts = [f('sale', '2026-11-10', { amount: 5 }), f('sale', '2026-12-10', { amount: 5 })];
  const p = page(facts, { readings: [r('sale', '2026-11-01', '2026-11-30', { amount: 100, count: 10 })] });
  assert.equal(card(p, 'total').value, 105);
  assert.equal(card(p, 'total').also, 11);
  // The same month read twice, and a quarter read half way through it.
  const q = page(facts, { readings: [r('sale', '2026-11-01', '2026-11-30', { amount: 90, read: '2026-11-30' }), r('sale', '2026-11-01', '2026-11-30', { amount: 100, read: '2026-12-02' })] });
  assert.equal(card(q, 'total').value, 105, 'the newer one');
  const h = page([f('sale', '2026-12-30', { amount: 5 })], { readings: [r('sale', '2026-10-01', '2026-12-31', { amount: 100, read: '2026-12-15' })] });
  assert.equal(card(h, 'total').value, 105, 'a reading holds no day after it was read');
});

test('a system read only for a longer span shows that span', () => {
  const c = card(page([], { period: 'week', readings: [r('sale', '2026-12-01', '2026-12-31', { amount: 100 })] }), 'total');
  assert.equal(c.value, 100); assert.deepEqual(c.span, { from: '2026-12-01', to: '2026-12-31' }); assert.equal(c.columns, undefined);
});

test('who is late follows each one\'s own rhythm', () => {
  const every = (who, gap, last, k = 5) => times(k, (i) => f('sale', P.addDays(TODAY, -(last + gap * i)), { who, amount: 10 }));
  const c = card(page([...every('Lakeside', 30, 64), ...every('Cafe', 14, 6), ...every('Law', 45, 71, 4), ...every('Once', 10, 100, 2)]), 'rhythm');
  assert.equal(c.late, 2);
  assert.deepEqual(c.rows.map((x) => [x.name, x.usual, x.since, x.late]), [['Lakeside', 30, 64, true], ['Law', 45, 71, true], ['Cafe', 14, 6, false]]);
  assert.equal(card(page(every('Cafe', 14, 6)), 'rhythm'), undefined, 'nobody late, nothing to show');
  assert.equal(card(page(every('Gone', 7, 300)), 'rhythm'), undefined, 'gone for good is not late');
  const part = card(page([], { readings: [r('sale', '2026-12-01', '2026-12-31', { amount: 5, parts: [{ name: 'Lakeside', on: '2026-10-28', every: 30 }] })] }), 'rhythm');
  assert.equal(part.rows[0].since, 64);
});

test('who brings in most needs four names and most of the money named', () => {
  const some = [['A', 50], ['B', 30], ['a', 10], ['C', 5], ['D', 5]].map(([who, amount]) => f('sale', '2026-12-01', { who, amount }));
  const c = card(page(some), 'top');
  assert.deepEqual(c.parts, [{ name: 'A', value: 60 }, { name: 'B', value: 30 }, { name: 'C', value: 5 }]);
  assert.deepEqual(c.others, { n: 1, value: 5 });
  assert.equal(card(page(some.slice(0, 3)), 'top'), undefined);
  assert.equal(card(page([...some, f('sale', '2026-12-02', { amount: 900 })]), 'top'), undefined, 'mostly unnamed');
  assert.equal(card(page(times(6, (i) => f('sale', '2026-12-02', { who: `C${i}`, amount: 50 }))), 'top'), undefined, 'nobody stands out');
});

test('quotes: waiting, won and lost, why; a shop with none sees none of it', () => {
  const lost = times(3, (i) => f('quote', '2026-11-01', { state: 'lost', end: '2026-11-20', who: `L${i}`, why: i ? 'Price' : 'price', amount: 10 }));
  const p = page([f('quote', '2026-12-10', { state: 'open', who: 'Patel', amount: 3400 }), f('quote', '2026-11-01', { state: 'won', end: '2026-11-05', who: 'W', amount: 7 }), ...lost]);
  const o = card(p, 'open'); assert.equal(o.n, 1); assert.equal(o.money.amount, 3400); assert.equal(o.rows[0].days, 21);
  const w = card(p, 'outcome'); assert.deepEqual([w.yes, w.no, w.yesMoney.amount, w.noMoney.amount], [1, 3, 7, 30]);
  assert.equal(card(p, 'by'), undefined, 'one reason alone is no list');
  assert.equal(card(page([...lost, f('quote', '2026-11-01', { state: 'lost', end: '2026-11-20', who: 'z', why: 'too slow' })]), 'by').rows[0].n, 3);
  assert.equal(card(page(lost.slice(0, 2)), 'outcome'), undefined);
  assert.deepEqual(cards(page([f('sale', '2026-12-01', { amount: 5 })])).map((c) => c.shape), ['total']);
});

test('money in stands with money out, and invoices say what is late', () => {
  const p = page([f('money in', '2026-12-01', { amount: 100 }), f('money out', '2026-12-02', { amount: 60, what: 'rent' }), f('invoice', '2026-11-01', { state: 'open', who: 'Lee', amount: 9, due: '2026-12-01' }), f('invoice', '2026-12-20', { state: 'open', who: 'Patel', amount: 5, due: '2027-01-20' }), f('invoice', '2026-11-01', { state: 'done', end: '2026-11-09', who: 'Paid', amount: 5 })]);
  const t = card(p, 'total'); assert.equal(t.kind, 'money in'); assert.equal(t.second.value, 60);
  assert.equal(cards(p).filter((c) => c.shape === 'total').length, 1);
  const o = card(p, 'open'); assert.deepEqual([o.n, o.late, o.money.amount, o.rows[0].name, o.rows[0].days], [2, 1, 14, 'Lee', 30]);
});

test('dates ahead come in order, and one that has passed is said', () => {
  const p = page([f('license', '2026-01-01', { state: 'open', what: 'Food permit', due: '2027-02-09' }), f('renewal', '2026-01-01', { state: 'open', what: 'Cleaning', amount: 4800, due: '2027-01-15' }), f('renewal', '2026-01-01', { state: 'open', what: 'Old', due: '2026-12-20' }), f('renewal', '2026-01-01', { state: 'done', what: 'Settled', due: '2027-01-02' }), f('renewal', '2026-01-01', { state: 'open', what: 'Far', due: '2027-12-20' })]);
  const d = card(p, 'dates', 'renewal'); assert.deepEqual(d.rows.map((x) => x.name), ['Old', 'Cleaning']); assert.equal(d.past, 1); assert.equal(d.rows[1].days, 15);
  assert.equal(card(p, 'dates', 'license').rows[0].name, 'Food permit');
});

test('support: open, what about, how long, happy and unhappy by name', () => {
  const done = times(5, (i) => f('request', '2026-12-01', { state: 'done', end: P.addDays('2026-12-01', i), what: i < 3 ? 'delivery' : 'price', who: `c${i}` }));
  const p = page([...done, f('request', '2026-12-20', { state: 'open', who: 'Ana', what: 'delivery' }), f('complaint', '2026-12-05', { who: 'Ana', why: 'late' }), f('praise', '2026-12-06', { who: 'Bo' })]);
  assert.equal(card(p, 'time').days, 2);
  assert.deepEqual(card(p, 'by').rows[0], { name: 'delivery', n: 4 });
  const m = card(p, 'mood'); assert.deepEqual([m.happy, m.unhappy, m.rows[0].name, m.rows[0].more], [1, 1, 'Ana', 'late']);
  assert.ok(card(page([f('praise', '2026-12-06', { who: 'Bo' })]), 'mood'), 'praise alone shows too');
  const twice = card(page([...times(3, (i) => f('praise', `2026-12-0${i + 1}`, { who: i ? 'Bo' : 'bo' })), f('praise', '2026-12-09', { who: 'Cy' }), f('complaint', '2026-12-02', { who: 'Di' }), f('complaint', '2026-12-04', { who: 'Di' })]), 'mood');
  assert.deepEqual([twice.happy, twice.unhappy, twice.rows.length, twice.from], [2, 1, 1, 6], 'customers, not messages');
  assert.equal(card(page(done.slice(1)), 'time'), undefined);
});

test('customers and plans: here now, who came and who left', () => {
  const p = page([f('customer', '2025-01-01', { who: 'A' }), f('customer', '2026-11-01', { who: 'B' }), f('customer', '2025-01-01', { who: 'C', end: '2026-12-01', why: 'moved' }), f('plan', '2024-01-01', { who: 'A', amount: 50 }), f('plan', '2026-01-01', { who: 'Z', amount: 20, end: '2026-02-01' })]);
  const c = card(p, 'running', 'customer'); assert.deepEqual([c.n, c.started, c.ended, c.endedNames[0]], [2, 1, 1, 'C']);
  assert.deepEqual(card(p, 'running', 'plan').money, { currency: 'USD', amount: 50 });
});

test('staff, computers, stock and checks', () => {
  const p = page([
    f('time off', '2026-12-30', { who: 'Ana', end: '2027-01-04' }), f('time off', '2027-03-01', { who: 'Far' }),
    ...times(3, (i) => f('two step login', '2026-10-01', { state: 'done', what: `acc${i}` })), f('two step login', '2026-10-01', { state: 'open', what: 'Bank' }),
    f('backup test', '2026-12-01', { what: 'Files' }), f('problem', '2026-12-01', { what: 'Card reader', state: 'done', end: '2026-12-01' }), f('problem', '2026-11-20', { what: 'card reader', state: 'open' }),
    ...times(3, (i) => f('delivery', '2026-12-01', { who: 'Farm', state: 'done', due: '2026-12-05', end: i ? '2026-12-04' : '2026-12-09' })),
    ...times(6, (i) => f('safety check', '2026-12-0' + (i + 1), { what: 'Fridge', state: i ? 'done' : 'lost' }))
  ]);
  assert.deepEqual(card(p, 'away').rows.map((x) => x.name), ['Ana']);
  const s = card(p, 'share', 'two step login'); assert.deepEqual([s.done, s.total, s.missing], [3, 4, ['Bank']]);
  assert.equal(card(p, 'latest').days, 30);
  assert.deepEqual(card(p, 'again', 'problem').rows, [{ name: 'Card reader', n: 2 }]);
  assert.deepEqual([card(p, 'share', 'delivery').done, card(p, 'share', 'delivery').total], [2, 3]);
  assert.deepEqual([card(p, 'share', 'safety check').done, card(p, 'share', 'safety check').total], [5, 6]);
});

test('a kind nobody listed counts by itself, after the ones on the list', () => {
  const p = page([f('sale', '2026-12-01', { amount: 5 }), ...times(4, (i) => f('cakes ordered', '2026-12-0' + (i + 1), { count: 2 }))]);
  assert.deepEqual(cards(p).map((c) => [c.kind, c.value]), [['sale', 5], ['cakes ordered', 8]]);
  assert.equal(cards(p)[1].unit, 'count');
});

test('a level is a line only with six points, and marks when something happened', () => {
  const level = (k, more) => times(k, (i) => r('food cost', P.addDays('2026-10-05', i * 7), P.addDays('2026-10-05', i * 7), { value: 30 + i, unit: 'percent', work: 'finance', ...more }));
  const p = page([f('price change', '2026-11-04', { what: 'Cheese' })], { readings: level(12) });
  const c = card(p, 'level'); assert.equal(c.points.length, 12); assert.deepEqual(c.event, { day: '2026-11-04', text: 'Cheese' }); assert.equal(c.value, 41);
  assert.equal(card(page([], { readings: level(3), today: '2026-10-25' }), 'level').points.length, 0);
  assert.equal(card(page([], { readings: level(3), today: '2027-02-25' }), 'level'), undefined, 'an old level is not now');
});

test('needs data names only what is half there', () => {
  const lost = (more) => f('quote', '2026-12-01', { state: 'lost', end: '2026-12-02', who: 'x', ...more });
  assert.deepEqual(page([lost(), lost(), lost({ why: 'price' })]).needs, [{ kind: 'quote', field: 'why', n: 2, of: 3 }]);
  assert.deepEqual(page(times(9, () => f('sale', '2026-12-01', { amount: 5 }))).needs, [], 'a till sale has no name to miss');
  assert.deepEqual(page([]).needs, []);
});

test('hidden KPIs leave the page and are listed, and the whole company is brief', () => {
  const facts = [f('sale', '2026-12-01', { amount: 5 }), f('quote', '2026-12-10', { state: 'open', who: 'P' }), f('deal', '2026-12-10', { state: 'open', who: 'D' }), f('invoice', '2026-12-10', { state: 'open', who: 'I' })];
  const p = page(facts, { hidden: ['sales:sale:total'] });
  assert.deepEqual(p.hidden, [{ id: 'sales:sale:total', kind: 'sale', shape: 'total' }]);
  assert.equal(card(p, 'total'), undefined);
  const b = page(facts, { brief: true });
  assert.deepEqual(b.sections.map((s) => [s.work, s.row.main?.kind, s.row.open?.kind, s.cards.length]), [['sales', 'sale', 'quote', 3], ['finance', undefined, 'invoice', 1]]);
  assert.equal(p.sections[0].row, undefined, 'only the company page has rows');
});

test('at most two tips, none older than two weeks', () => {
  const at = Date.parse('2026-12-30T12:00:00Z');
  const note = (o) => ({ id: ++n, keeper: 'm', type: 'tip', work: 'sales', title: 't', text: '', at, behind: [], ...o });
  const p = page([], { notes: [note({}), note({ at: at - 1 }), note({ at: at - 2, work: 'finance' }), note({ at: at - 20 * 86400000 }), note({ type: 'learned', at: at - 60 * 86400000 })] });
  assert.deepEqual(p.sections.map((s) => [s.work, s.tips.length, s.learned.length]), [['sales', 2, 1]]);
});

test('the ones with no source are counted and said, never left out', () => {
  const p = page([...times(21, () => f('lead', '2026-12-01', { what: 'the Chamber' })), ...times(13, () => f('lead', '2026-12-02', { what: 'website sign up' })), ...times(19, () => f('lead', '2026-12-03'))]);
  const c = card(p, 'by');
  assert.deepEqual([card(p, 'total').value, c.total, c.rows[0].n, c.none, c.from], [53, 53, 21, 19, 53]);
  assert.equal(card(page([...times(4, () => f('lead', '2026-12-01', { what: 'a' })), ...times(3, () => f('lead', '2026-12-01', { what: 'b' }))]), 'by').none, undefined);
});

test('a kind nobody listed is only waiting when it can end or fall due', () => {
  const people = times(15, (i) => f('subscriber', '2026-12-09', { state: 'open', who: `P${i}` }));
  assert.deepEqual(cards(page(people)).map((c) => c.shape), ['total']);
  assert.ok(card(page([...people, f('subscriber', '2026-12-09', { state: 'done', who: 'Q' })]), 'open'), 'one has ended');
  assert.ok(card(page([f('site visit', '2026-12-09', { state: 'open', who: 'Lee', due: '2027-01-05' })]), 'open'), 'one has a date');
});

test('too few months for a picture: the weeks are drawn instead, for totals and for new customers', () => {
  const day = (kind, n, on, x = {}) => times(n, (i) => f(kind, on, { who: `${on} ${i}`, ...x }));
  const facts = [['2026-11-28', 2], ['2026-12-08', 1], ['2026-12-15', 27], ['2026-12-22', 45], ['2026-12-29', 17]];
  const p = page([...facts.flatMap(([on, n]) => day('customer', n, on, { state: 'open' })), ...facts.flatMap(([on, n]) => day('lead', n, on))], { period: 'year' });
  for (const shape of ['running', 'total']) {
    const c = card(p, shape);
    assert.equal(c.weekly, true); assert.deepEqual(c.columns.map((x) => x.value), [2, null, 1, 27, 45, 17], 'a week with nothing is a gap, never a zero');
    assert.deepEqual([c.columns[0].from, c.columns[5].from, c.columns.every((x) => x.hot)], ['2026-11-23', '2026-12-28', true]);
  }
  // Three months are enough, and are drawn as months.
  const q = card(page([...day('customer', 2, '2026-10-05', { state: 'open' }), ...day('customer', 1, '2026-11-05', { state: 'open' }), ...day('customer', 3, '2026-12-05', { state: 'open' })], { period: 'year' }), 'running');
  assert.equal(q.weekly, undefined); assert.deepEqual(q.columns.map((x) => x.value), [2, 1, 3]);
});

test('weeks are not drawn when they would mislead or say nothing', () => {
  const at = (...rows) => rows.flatMap(([on, n]) => times(n, () => f('sale', on, { amount: 10 })));
  const none = (facts, x) => assert.equal(card(page(facts, { period: 'year', ...x }), 'total').columns, undefined);
  none(at(['2026-12-08', 1], ['2026-12-29', 4]));
  none(at(['2026-12-08', 1], ['2026-12-15', 1], ['2026-12-22', 1]));
  none(at(['2026-02-08', 9], ['2026-12-08', 1], ['2026-12-15', 2], ['2026-12-22', 3]));
  const some = at(['2026-12-08', 1], ['2026-12-15', 2], ['2026-12-22', 3]);
  none(some, { readings: [r('sale', '2026-11-01', '2026-11-30', { amount: 100 })] });
  assert.deepEqual(card(page(some, { period: 'year' }), 'total').columns.map((c) => c.value), [10, 20, 30, null]);
});

test('the company page: one row for each kind of work, on months they all share', () => {
  const facts = [f('sale', '2026-02-03', { amount: 10, keeper: 'a' }), f('sale', '2026-12-03', { amount: 30, keeper: 'a' }), f('sale', '2026-12-04', { amount: 5, keeper: 'b' }), f('problem', '2026-12-05', { what: 'Till', state: 'done', end: '2026-12-06' }),
    f('deal', '2026-11-01', { who: 'Lee', state: 'open' }), f('quote', '2026-12-20', { who: 'Patel', state: 'open', due: '2026-12-28' })];
  const p = page(facts, { brief: true, period: 'year' });
  assert.equal(p.axis.weeks, false); assert.equal(p.axis.spans.length, 12);
  const [sales, it] = p.sections.map((s) => s.row);
  assert.deepEqual([sales.cols[1], sales.cols[11], sales.cols[5]], [10, 35, null], 'a month with nothing is empty, never a zero');
  assert.deepEqual(sales.keepers, ['a', 'm', 'b'].sort((x, y) => facts.filter((z) => z.keeper === y && z.work === 'sales').length - facts.filter((z) => z.keeper === x && z.work === 'sales').length || x.localeCompare(y)));
  assert.equal(sales.open.kind, 'quote', 'past its date comes before open for longer');
  assert.deepEqual([it.main.value, it.cols[11]], [1, 1]);
  const young = page([f('sale', '2026-12-03', { amount: 30 }), f('sale', '2026-12-29', { amount: 5 })], { brief: true, period: 'year' });
  assert.equal(young.axis.weeks, true); assert.deepEqual(young.sections[0].row.cols.filter((v) => v !== null), [30, 5]);
  assert.equal(page(facts, { period: 'year' }).axis, undefined);
});

test('rows that stand for many: the most first, and the same check missed again gives its day', () => {
  const o = card(page([f('mistake', '2026-10-05', { what: 'Old', state: 'open', count: 2 }), f('mistake', '2026-12-05', { what: 'Missing name', state: 'open', count: 40 })]), 'open');
  assert.equal(o.many, true); assert.deepEqual(o.rows.map((x) => x.n), [40, 2]);
  const check = (on, state) => f('quality check', on, { what: 'Stock check', state });
  const s = card(page([...times(4, (i) => check(`2026-12-0${i + 1}`, 'done')), check('2026-12-06', 'lost'), check('2026-12-09', 'lost')]), 'share');
  assert.deepEqual([s.done, s.total, s.missing, s.missed], [4, 6, [], '2026-12-09']);
});

test('every kind of work has its own row and columns', () => {
  const week = (kind, ...ns) => ns.flatMap((n, i) => times(n, () => f(kind, P.addDays('2026-12-08', i * 7), { work: 'marketing' })));
  const facts = [...week('lead', 1, 2, 3), ...week('subscriber', 4, 2, 1)];
  assert.deepEqual(cards(page(facts, { period: 'year' })).filter((c) => c.shape === 'total').map((c) => !!c.columns), [true, true]);
  assert.deepEqual(page(facts, { period: 'year', brief: true }).sections.map((s) => [s.row.main.kind, s.row.main.value, s.row.cols.filter((v) => v !== null)]), [['lead', 6, [1, 2, 3]]]);
});

test('every kind the instructions name can show something', () => {
  for (const kind of Object.keys(KNOWN_KINDS)) {
    const facts = times(8, (i) => f(kind, P.addDays(TODAY, -100 + i * 12), { who: `W${i % 5}`, what: `T${i % 3}`, why: 'late', amount: 10 + i, state: i < 6 ? 'done' : 'open', due: P.addDays(TODAY, i), ...(i < 6 ? { end: P.addDays(TODAY, -5) } : {}) }));
    const won = times(3, (i) => f(kind, '2026-12-01', { state: 'won', who: `V${i}`, end: '2026-12-09' }));
    const now = f(kind, TODAY, { who: 'Z', what: 'z', end: P.addDays(TODAY, 2) });
    assert.ok(cards(page([...facts, ...won, now])).length, kind);
  }
});

test('a check of the records: what it found, what is left and what it was, each as many as it stands for', () => {
  const p = page([f('mistake', '2026-10-05', { what: 'Missing name', count: 12, state: 'open' }), f('mistake', '2026-11-11', { what: 'Wrong type', count: 9, state: 'done', end: '2026-11-11' }), ...times(5, (i) => f('mistake', `2026-12-0${i + 1}`, { what: 'Wrong type', count: 4, state: 'done', end: `2026-12-0${i + 1}` })),
    f('quality check', '2026-12-01', { what: 'Customer list', count: 300, state: 'done' }), f('quality check', '2026-12-08', { what: 'Customer list', count: 200, state: 'lost' })]);
  assert.equal(card(p, 'total', 'mistake').value, 41);
  const o = card(p, 'open', 'mistake'); assert.deepEqual([o.n, o.more, o.rows[0].n], [12, 0, 12]);
  assert.deepEqual(card(p, 'by', 'mistake').rows[0], { name: 'Wrong type', n: 29 });
  assert.equal(card(p, 'time', 'mistake').days, 0);
  assert.equal(card(p, 'total', 'quality check').value, 1, 'rounds that took place, not things looked at');
});

test('published work: how much, where, and what is planned; a draft is not published', () => {
  const p = page([...times(6, (i) => f('post', P.addDays('2026-10-05', i * 14), { who: `Post ${i}`, what: i % 3 ? 'LinkedIn' : 'Blog' })), f('post', '2027-01-05', { who: 'New Year', what: 'LinkedIn' }), f('draft', '2026-12-20', { what: 'After go live', state: 'open' })]);
  assert.equal(card(p, 'total', 'post').value, 6);
  assert.deepEqual(card(p, 'by', 'post').rows[0].name, 'LinkedIn');
  assert.equal(card(p, 'dates', 'post').rows.length, 1);
  assert.equal(card(p, 'open', 'draft').n, 1);
});

test('email: who waits and how fast it is answered; meetings and invitations beside it', () => {
  const p = page([f('email', '2026-12-26', { who: 'Ana', what: 'price list', state: 'open' }), f('email', '2026-12-30', { who: 'Bo', state: 'open' }), ...times(5, (i) => f('email', `2026-12-1${i}`, { who: `P${i}`, state: 'done', end: `2026-12-1${i + (i > 3 ? 1 : 0)}` })),
    f('meeting', '2027-01-05', { who: 'Cy', state: 'open' }), f('invitation', '2026-12-29', { who: 'Di', state: 'open' })]);
  const o = card(p, 'open', 'email'); assert.deepEqual([o.n, o.rows[0].name, o.rows[0].days], [2, 'Ana', 5]);
  assert.equal(card(p, 'time', 'email').days, 0); assert.equal(card(p, 'dates', 'meeting').rows[0].name, 'Cy'); assert.equal(card(p, 'open', 'invitation').n, 1);
  // Answered ones sent together by the day count as many, so quick answers weigh in.
  const many = card(page([f('email', '2026-12-10', { state: 'done', end: '2026-12-10', count: 19 }), f('email', '2026-12-11', { state: 'done', end: '2026-12-15', count: 4 })]), 'time'); assert.deepEqual([many.days, many.n], [0, 23]);
  // Past meetings read in the calendar as a total, the next one a fact.
  const q = page([f('meeting', '2027-01-05', { who: 'Cy', state: 'open' }), f('meeting', '2026-12-10', { who: 'Ed', state: 'done' })], { readings: [r('meeting', '2026-12-01', '2026-12-31', { count: 9 })] });
  assert.equal(card(q, 'total').value, 9);
});

test('a customer who may leave shows the reason when it is known', () => {
  const p = page([f('customer at risk', '2026-12-22', { who: 'Miller Law', why: 'price', state: 'open' })]);
  assert.equal(card(p, 'open').rows[0].more, 'price');
});

test('average sale and returning customers, only when the records can say', () => {
  const now = times(6, (i) => f('sale', '2026-11-10', { who: `C${i}`, amount: 10 * (i + 1) }));
  assert.equal(card(page(now), 'total').average, 35); assert.equal(card(page(now.slice(0, 4)), 'total').average, undefined);
  assert.equal(card(page(now), 'share'), undefined, 'no records from before');
  const c = card(page([...now, f('sale', '2026-06-01', { who: 'c1', amount: 5 }), f('sale', '2026-07-20', { who: 'C2', amount: 5 })]), 'share');
  assert.deepEqual([c.done, c.total, c.missing.length], [2, 6, 4]);
});

test('a kind nobody listed says how it ended and how long it took; a level needs no system', () => {
  const p = page(times(6, (i) => f('site inspection', '2026-12-01', { state: i < 5 ? 'won' : 'lost', end: '2026-12-04', who: `S${i}` })));
  assert.equal(card(p, 'outcome').yes, 5); assert.equal(card(p, 'time').days, 3);
  const l = page([], { readings: [{ ...r('cash in the bank', '2026-12-30', '2026-12-30', { value: 12000, unit: 'money', work: 'finance' }), system: '' }] });
  assert.equal(card(l, 'level').value, 12000); assert.deepEqual([l.sources.work, l.sources.systems], [true, []]);
});

test('bills all past their date are said once; one still to come keeps its place in time', () => {
  const bill = (who, due) => f('bill', '2026-09-01', { who, amount: 50, state: 'open', due });
  const late = page([bill('Power Co', '2026-09-15'), bill('Water Co', '2026-12-15')]);
  assert.equal(card(late, 'dates'), undefined); assert.deepEqual([card(late, 'open').n, card(late, 'open').late], [2, 2]);
  const next = page([bill('Power Co', '2026-09-15'), bill('Water Co', P.addDays(TODAY, 9))]);
  assert.equal(card(next, 'dates').rows.length, 2); assert.equal(card(next, 'open').n, 2);
});

test('This quarter: one bar is a quarter, the last four, and the picked one is the strong one', () => {
  const facts = [f('sale', '2026-02-03', { amount: 10 }), f('sale', '2026-08-03', { amount: 20 }), f('sale', '2026-09-03', { amount: 5 }), f('sale', '2026-11-03', { amount: 30 })];
  const c = card(page(facts), 'total');
  assert.deepEqual(c.columns.map((x) => [x.quarter, x.value, x.hot]), [[1, 10, false], [2, null, false], [3, 25, false], [4, 30, true]], 'a quarter with nothing is a gap');
  assert.equal(c.value, 30); assert.equal(c.weekly, undefined);
  assert.ok(card(page(facts, { period: 'year' }), 'total').columns.every((x) => x.quarter === undefined), 'the year keeps its months');
  // January: the year before is still there.
  assert.deepEqual(P.kpiColumns('quarter', '2027-01-15').map((x) => [x.quarter, x.from]), [[2, '2026-04-01'], [3, '2026-07-01'], [4, '2026-10-01'], [1, '2027-01-01']]);
  // A financial year from April: its first quarter is April to June.
  assert.deepEqual(P.kpiColumns('quarter', TODAY, 4).map((x) => [x.quarter, x.from, x.to]), [[4, '2026-01-01', '2026-03-31'], [1, '2026-04-01', '2026-06-30'], [2, '2026-07-01', '2026-09-30'], [3, '2026-10-01', '2026-12-31']]);
  assert.deepEqual(card(page(facts, { yearStarts: 4 }), 'total').columns.map((x) => x.quarter), [4, 1, 2, 3]);
  // New customers follow it too, and a system read month by month adds up.
  assert.deepEqual(card(page([f('customer', '2026-08-05', { who: 'A', state: 'open' }), f('customer', '2026-12-05', { who: 'B', state: 'open' })]), 'running').columns.map((x) => x.value), [1, 1]);
  const read = ['07', '08', '10', '11'].map((m, i) => r('money in', `2026-${m}-01`, `2026-${m}-30`, { amount: 100 * (i + 1) }));
  assert.deepEqual(card(page([], { readings: read }), 'total').columns.map((x) => x.value), [300, 700]);
});

test('everything in one quarter: its months, then its weeks, as one bar says nothing', () => {
  const at = (...rows) => rows.map(([on, amount]) => f('sale', on, { amount }));
  const c = card(page(at(['2026-10-05', 10], ['2026-11-05', 20], ['2026-12-05', 30])), 'total');
  assert.deepEqual(c.columns.map((x) => [x.quarter, x.value]), [[undefined, 10], [undefined, 20], [undefined, 30]]);
  assert.equal(card(page(at(['2026-12-08', 10], ['2026-12-15', 20], ['2026-12-22', 30])), 'total').weekly, true);
});

test('a period that has just begun: the KPI stays with the bars before it, and never says zero', () => {
  const sold = [f('sale', '2026-08-03', { amount: 20 }), f('sale', '2026-11-03', { amount: 30 })];
  const on = (facts, today, period, more = {}) => cards(page(facts, { today, period, ...more })).find((c) => c.shape === 'total');
  const q = on(sold, '2027-01-01', 'quarter');
  assert.equal(q.none, true); assert.equal(q.unit, 'money'); assert.equal(q.currency, 'USD'); assert.equal(q.from, 2); assert.equal(q.since, undefined);
  assert.deepEqual(q.columns.map((x) => [x.quarter, x.value, x.hot]), [[3, 20, false], [4, 30, false], [1, null, true]]);
  // The first new one, and it is an ordinary number again.
  const n = on([...sold, f('sale', '2027-01-01', { amount: 7 })], '2027-01-01', 'quarter');
  assert.equal(n.none, undefined); assert.equal(n.value, 7);
  const many = ['2026-09-02', '2026-10-07', '2026-11-12', '2026-11-18', '2026-11-25', '2026-12-09'].map((d) => f('sale', d, { amount: 5 }));
  for (const [today, period] of [['2026-12-14', 'week'], ['2026-12-01', 'month'], ['2027-01-01', 'quarter'], ['2027-01-01', 'year']]) {
    const c = on(many, today, period);
    assert.equal(c?.none, true, period); assert.ok(c.columns.some((x) => x.value !== null), period); assert.ok(c.columns.every((x) => !x.hot || x.value === null), period);
  }
  // One bar before it: words, and which one it was.
  const one = on([f('sale', '2026-11-03', { amount: 30 })], '2027-01-01', 'quarter');
  assert.equal(one.columns, undefined); assert.deepEqual([one.none, one.before, one.last], [true, 30, undefined]);
  const old = on([f('sale', '2026-05-03', { amount: 30 })], '2027-01-01', 'quarter');
  assert.equal(old.before, undefined); assert.deepEqual([old.last.quarter, old.last.value, old.last.from], [2, 30, '2026-04-01']);
  // A month is not "last year".
  const year = on([f('sale', '2026-12-03', { amount: 30 })], '2027-01-01', 'year');
  assert.equal(year.before, undefined); assert.equal(year.last.from, '2026-12-01');
  // Nothing in any of the bars, or only something still to come: no card.
  assert.equal(on([f('sale', '2025-11-03', { amount: 30 })], '2027-01-01', 'quarter'), undefined);
  assert.equal(on([f('sale', '2027-02-03', { amount: 30 })], '2027-01-01', 'quarter'), undefined);
});

test('money went out and none came in yet: each says its own, never a zero', () => {
  const was = [f('money in', '2026-08-03', { amount: 20 }), f('money in', '2026-11-03', { amount: 30 }), f('money out', '2026-08-04', { amount: 6 }), f('money out', '2026-11-04', { amount: 8 })];
  for (const [kind, other] of [['money in', 'money out'], ['money out', 'money in']]) {
    const p = page([...was, f(kind, '2027-01-02', { amount: 9 })], { today: '2027-01-02' });
    const a = card(p, 'total', kind), b = card(p, 'total', other);
    assert.deepEqual([a.value, a.none, a.second, b.none, b.second], [9, undefined, undefined, true, undefined]);
  }
});

test('the company page shares the four quarters, and keeps its rows on the first day of one', () => {
  const facts = [f('sale', '2026-08-03', { amount: 20 }), f('sale', '2026-11-03', { amount: 30 }), f('problem', '2026-12-05', { what: 'Till', state: 'done', end: '2026-12-06' })];
  const p = page(facts, { brief: true });
  assert.deepEqual(p.axis.spans.map((s) => s.quarter), [1, 2, 3, 4]); assert.equal(p.axis.weeks, false);
  assert.deepEqual(p.sections[0].row.cols, [null, null, 20, 30]);
  const j = page(facts, { brief: true, today: '2027-01-01' });
  assert.deepEqual(j.sections.map((s) => [s.work, s.row.main.none, s.row.cols]), [['sales', true, [null, 20, 30, null]], ['it', true, [null, null, 1, null]]]);
  // All of it in one quarter, and too long ago for weeks: its months.
  const o = page([f('sale', '2026-10-03', { amount: 20 }), f('sale', '2026-12-03', { amount: 30 })], { brief: true });
  assert.deepEqual([o.axis.weeks, o.axis.spans.map((s) => s.from), o.sections[0].row.cols], [false, ['2026-10-01', '2026-11-01', '2026-12-01'], [20, null, 30]]);
});

test('This month: one bar is a week of it, cut at its ends, and they add up to the number', () => {
  assert.deepEqual(P.monthWeeks(TODAY).map((s) => [s.from, s.to]), [['2026-12-01', '2026-12-06'], ['2026-12-07', '2026-12-13'], ['2026-12-14', '2026-12-20'], ['2026-12-21', '2026-12-27'], ['2026-12-28', '2026-12-31']]);
  assert.deepEqual(P.monthWeeks(TODAY, 1).map((s) => s.from), ['2026-11-01', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  assert.deepEqual(P.monthWeeks('2026-12-10').map((s) => s.from), ['2026-12-01', '2026-12-07'], 'no week that has not begun');
  const facts = [['2026-02-03', 9], ['2026-11-30', 7], ['2026-12-02', 10], ['2026-12-15', 20], ['2026-12-29', 5]].map(([on, amount]) => f('sale', on, { amount }));
  const c = card(page(facts, { period: 'month' }), 'total');
  assert.deepEqual(c.columns.map((x) => x.value), [10, null, 20, null, 5], 'a week with nothing is a gap, and no other month is there');
  assert.ok(c.columns.every((x) => x.hot)); assert.equal(c.value, 35); assert.equal(c.before, 7); assert.equal(c.weekly, undefined);
  assert.deepEqual(card(page([f('customer', '2026-12-05', { who: 'A', state: 'open' }), f('customer', '2026-12-16', { who: 'B', state: 'open' })], { period: 'month' }), 'running').columns.map((x) => x.value), [1, null, 1, null, null]);
});

test('a month with one week so far has the weeks of the month before beside it', () => {
  const facts = [['2026-12-02', 10], ['2026-12-15', 20], ['2026-12-29', 5]].map(([on, amount]) => f('sale', on, { amount }));
  const none = card(page(facts, { period: 'month', today: '2027-01-01' }), 'total');
  assert.equal(none.none, true); assert.equal(none.before, 35);
  assert.deepEqual(none.columns.map((x) => [x.value, x.hot]), [[10, false], [null, false], [20, false], [null, false], [5, false], [null, true]]);
  const one = card(page([...facts, f('sale', '2027-01-01', { amount: 7 })], { period: 'month', today: '2027-01-01' }), 'total');
  assert.deepEqual([one.value, one.columns.at(-1).value, one.columns.at(-1).hot, one.columns.length], [7, 7, true, 6]);
  // Longer ago than that: words, with the month it was.
  const old = card(page([f('sale', '2026-10-15', { amount: 5 })], { period: 'month' }), 'total');
  assert.deepEqual([old.none, old.columns, old.last.from, old.last.value], [true, undefined, '2026-10-01', 5]);
  const p = page(facts, { period: 'month', brief: true }), j = page(facts, { period: 'month', brief: true, today: '2027-01-01' });
  assert.deepEqual([p.axis.weeks, p.axis.spans.length, p.sections[0].row.cols], [true, 5, [10, null, 20, null, 5]]);
  assert.deepEqual([j.axis.spans.length, j.sections[0].row.cols], [6, [10, null, 20, null, 5, null]]);
});

test('a total read for the month is cut into weeks only when every week was read too', () => {
  const month = r('website view', '2026-12-01', '2026-12-31', { count: 100 }), before = r('website view', '2026-11-01', '2026-11-30', { count: 80 });
  const weeks = P.monthWeeks(TODAY).map((s, i) => r('website view', s.from, s.to, { count: [10, 20, 0, 30, 40][i] }));
  const on = (readings, facts = [], more = {}) => page(facts, { readings, period: 'month', ...more });
  const only = card(on([month, before]), 'total');
  assert.deepEqual([only.value, only.before, only.columns], [100, 80, undefined]);
  const all = card(on([month, before, ...weeks]), 'total');
  assert.equal(all.value, 100, 'never counted twice'); assert.deepEqual(all.columns.map((x) => x.value), [10, 20, 0, 30, 40]);
  // One week missing, or read before the month was: the bars would say less than the number.
  assert.equal(card(on([month, ...weeks.slice(0, 4)]), 'total').columns, undefined);
  assert.equal(card(on([month, ...weeks.slice(0, 4), { ...weeks[4], read: '2026-12-29' }]), 'total').columns, undefined);
  // A few rows of its own beside the month's total are not the weeks.
  const own = [f('website view', '2026-12-02'), f('website view', '2026-12-16')];
  assert.equal(card(on([month], own), 'total').columns, undefined);
  assert.deepEqual(on([month], own, { brief: true }).sections[0].row.cols, [null, null, null, null, null]);
  for (const [period, value] of [['quarter', 180], ['year', 180]]) assert.equal(card(on([month, before, ...weeks], [], { period }), 'total').value, value);
  // Nothing but zeros is no picture.
  assert.equal(card(on([{ ...month, count: 0 }, ...weeks.map((x) => ({ ...x, count: 0 }))]), 'total').columns, undefined);
});
