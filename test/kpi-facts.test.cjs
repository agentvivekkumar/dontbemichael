'use strict';
/** What a member may send for the KPIs, and what is refused (docs/designs/role-kpis.md). */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const F = loadTs('src/shared/kpiFacts.ts');
const today = '2026-12-31';
const sales = { work: ['sales', 'marketing'], any: false };
const fact = (o, by = sales) => F.readFact({ id: 'a1', kind: 'sale', on: '2026-12-10', ...o }, by, today);
const why = (r) => { assert.equal(r.ok, false); return r.why; };

test('a fact keeps only what the app knows, on one line, and never a guess', () => {
  const r = fact({ amount: 1200, who: ' Lee\n\u202eKitchens ', currency: 'usd', extra: 'x', source: 'told' });
  assert.deepEqual(r.value, { id: 'a1', kind: 'sale', work: 'sales', on: '2026-12-10', source: 'told', amount: 1200, currency: 'USD', who: 'Lee Kitchens' });
  assert.match(why(fact({ on: '2026-02-30' })), /"on"/);
  assert.match(why(fact({ on: '31/12/2026' })), /"on"/);
  assert.match(why(fact({ amount: '1,200' })), /plain number/);
  assert.match(why(fact({ amount: Infinity })), /plain number/);
  assert.match(why(fact({ state: 'maybe' })), /"state"/);
  assert.match(why(fact({ currency: 'dollars' })), /"currency"/);
  assert.match(why(fact({ end: '2026-12-01' })), /before/);
  assert.match(why(fact({ on: '2027-01-05' })), /future/);
  assert.match(why(fact({ id: '' })), /"id"/);
  assert.equal(fact({ kind: 'booking', on: '2027-01-05' }).ok, true, 'a booking lies ahead');
});

test('one name for one kind, whatever a member calls it', () => {
  for (const [a, b] of [['Sales', 'sale'], ['invoices', 'invoice'], ['Order', 'sale'], ['permits', 'license'], ['money_in', 'money in'], ['Deliveries', 'delivery'], ['Two-step login', 'two step login'], ['Cakes ordered', 'cakes ordered']]) assert.equal(F.kindName(a), b, a);
  assert.equal(F.kindName('constructor'), 'constructor');
  assert.equal(F.isKnownKind('constructor'), false);
});

test('a member\'s fact counts under work it does itself; Michael may keep any', () => {
  assert.equal(fact({ kind: 'lead' }).value.work, 'marketing');
  assert.equal(fact({ work: 'finance' }).value.work, 'sales', 'another job\'s name does not stick');
  assert.equal(fact({ kind: 'cakes ordered', work: 'Marketing' }).value.work, 'marketing');
  assert.equal(fact({ kind: 'invoice' }, { work: ['finance'], any: true }).value.work, 'finance');
  assert.equal(fact({ kind: 'invoice', work: 'sales' }, { work: [], any: true }).value.work, 'sales');
  assert.match(why(fact({ kind: 'cakes ordered' }, { work: [], any: true })), /"work" is missing/);
});

test('why someone is away is never kept', () => {
  const r = fact({ kind: 'time off', who: 'Ana', why: 'surgery', end: '2027-01-04', on: '2026-12-30' }, { work: ['people'], any: false });
  assert.equal(r.value.why, undefined);
});

test('a reading is a total or a level with at most 12 parts, never rows', () => {
  const read = (o) => F.readReading({ kind: 'sale', system: 'the till', from: '2026-12-01', to: '2026-12-31', amount: 41200, ...o }, sales, today);
  assert.equal(read({}).value.id, 'the till: sale 2026-12-01 2026-12-31');
  assert.equal(read({}).value.read, today);
  assert.match(why(read({ parts: Array.from({ length: 13 }, (_, i) => ({ name: `c${i}` })) })), /never every row/);
  assert.match(why(read({ system: '' })), /"system"/);
  assert.match(why(read({ amount: undefined })), /"amount" or "count"/);
  assert.match(why(read({ from: '2027-01-01', to: '2027-01-31' })), /not come yet/);
  assert.match(why(read({ value: 3 })), /one day/);
  assert.equal(F.readReading({ kind: 'cash', system: 'the bank', on: '2026-12-30', value: 9100, unit: 'money' }, sales, today).value.unit, 'money');
});

test('a note rests on facts and never carries a link', () => {
  const note = (o) => F.readNote({ type: 'tip', title: 'Call Lakeside first', text: 'Their last order was Oct 28.', facts: ['a1'], ...o }, sales);
  assert.equal(note({}).ok, true);
  for (const text of ['see https://x.test', 'www.x.test', '[here](x)', 'go to pay-me.com now']) assert.match(why(note({ text })), /link/, text);
  assert.match(why(note({ facts: [] })), /"facts"/);
  assert.match(why(note({ type: 'alert' })), /"type"/);
});

test('near names meet, and a name under the word a record uses is kept', () => {
  const K = require('./load-ts.cjs')('src/shared/kpiFacts.ts');
  assert.equal(K.kindStem('cake order'), K.kindStem('cakes ordered'));
  assert.notEqual(K.kindStem('site visit'), K.kindStem('site plan'));
  const by = { work: ['finance'], any: false }, f = { id: '1', kind: 'payment', on: '2026-12-31', amount: 5 };
  assert.equal(K.readFact({ ...f, customer: 'Harbor Print' }, by, '2026-12-31').value.who, 'Harbor Print');
  assert.equal(K.readFact({ ...f, customer: 'A', who: 'B' }, by, '2026-12-31').value.who, 'B');
});

test('a name cut to fit ends at a whole word, also one an earlier version cut in the middle', () => {
  assert.equal(F.wholeWords('Terms link', 60), 'Terms link');
  const long = 'Till app: older receipts may still be waiting, not counted (first seen in May)';
  const cut = F.wholeWords(long, 60);
  assert.equal(cut, 'Till app: older receipts may still be waiting, not counted…'); assert.ok([...cut].length <= 60);
  assert.doesNotMatch(F.wholeWords([...long].slice(0, 60).join(''), 60), /\(|\bco…$/);
  assert.equal(F.wholeWords(cut, 60), cut, 'cut once, never again');
  assert.equal(fact({ what: long }).value.what, cut);
});
