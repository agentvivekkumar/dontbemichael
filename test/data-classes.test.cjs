'use strict';

/**
 * The data privacy layer (issue #230, docs/designs/research-agent-privacy.md):
 * the seeded classes, the owner's choices over them, and the fixed patterns
 * that refuse a message to Research before any AI call.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const dc = loadTs('src/shared/dataClasses.ts');

test('the seeded classes keep their fixed order and safe defaults', () => {
  // Value: protects=the owner sees one stable list with the sensitive kinds kept in; fails_when=a default flips to allowed or the order changes; why_new=new feature; seam=none
  assert.deepEqual(dc.DATA_CLASSES.map((c) => c.id), ['places', 'industry', 'dates', 'general', 'names', 'contact', 'companies', 'money', 'accounts', 'health', 'quoted', 'secrets']);
  const s = dc.dataClassSettings(undefined);
  assert.deepEqual(['places', 'industry', 'dates', 'general'].map((id) => s[id]), ['allowed', 'allowed', 'allowed', 'allowed']);
  for (const id of ['names', 'contact', 'companies', 'money', 'accounts', 'health', 'quoted', 'secrets']) assert.equal(s[id], 'private', id);
  assert.deepEqual(dc.allowedCount(s), { allowed: 4, private: 8 });
});

test('passwords and keys stay private whatever is stored', () => {
  // Value: protects=a secret never reaches the internet; fails_when=a stored "allowed" unlocks secrets; why_new=new feature; seam=none
  const s = dc.dataClassSettings({ secrets: 'allowed', names: 'allowed', places: 'private', bogus: 'allowed' });
  assert.equal(s.secrets, 'private');
  assert.equal(s.names, 'allowed');
  assert.equal(s.places, 'private');
  assert.equal(dc.dataClassSettings({ names: 'maybe' }).names, 'private');
});

test('a Bird key is a secret, a word with underscores is not', () => {
  // Value: protects=a pasted WhatsApp key never reaches the internet; fails_when=the Bird key shape is dropped from SECRETS; why_new=specialist review P3 2026-12-06; seam=none
  const key = ['bk', 'us1', 'MadeUpKeyNotReal0000'].join('_');
  assert.deepEqual(dc.patternHits(`use ${key} please`).map((h) => h.classId), ['secrets']);
  assert.equal(dc.patternHits('a book_us1_draft note').some((h) => h.classId === 'secrets'), false);
});

test('only choices that differ from a default are saved', () => {
  // Value: protects=a later default change reaches offices that never touched it; fails_when=defaults are copied into config; why_new=new feature; seam=none
  assert.deepEqual(dc.cleanDataClassOverrides({ places: 'allowed', names: 'allowed', secrets: 'allowed' }), { names: 'allowed' });
  assert.equal(dc.cleanDataClassOverrides('nope'), null);
  assert.equal(dc.cleanDataClassOverrides([]), null);
});

test('patterns name the class of what they find', () => {
  // Value: protects=a refusal names what to leave out; fails_when=a pattern maps to the wrong class or misses a shape; why_new=new feature; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('write to jane.smith@example.com').includes('contact'));
  assert.ok(cls('call +1 512 555 0142 today').includes('contact'));
  assert.ok(cls('card 4111 1111 1111 1111').includes('money'));
  assert.ok(!cls('order 4111 1111 1111 1112').includes('money'), 'fails Luhn: not a card');
  assert.ok(cls('IBAN GB82 WEST 1234 5698 7654 32').includes('accounts'));
  assert.ok(cls('SSN 123-45-6789').includes('accounts'));
  // Fake keys are built at run time so the repository's secret scan stays quiet.
  assert.ok(cls('key sk-' + 'abcdefghijklmnopqrstuvwx').includes('secrets'));
  assert.ok(cls('ghp_' + 'abcdefghijklmnopqrstuvwxyz0123').includes('secrets'));
  assert.ok(cls('pass' + 'word: ' + 'hunter22x').includes('secrets'));
  assert.ok(cls('customer 123456789012').includes('accounts'));
  assert.ok(cls('call 5125550142').includes('contact'), 'a bare phone length run counts as contact too');
});

test('digits in any script are read as digits', () => {
  // Value: protects=a number typed in Devanagari, Arabic-Indic or Bengali digits never reaches Research; fails_when=only ASCII digits trip the patterns; why_new=an Aadhaar or account number in Hindi digits passed the recheck; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Is aadhaar १२३४ ५६७८ ९०१२ valid?').includes('contact'), 'Devanagari, grouped like the ASCII form');
  assert.ok(cls('Who owns ९८७६५४३२१०?').includes('contact'));
  assert.ok(cls('Bank for account ٥٠١٠٠١٢٣٤٥٦٧٨٩?').length > 0, 'Arabic-Indic');
  assert.ok(cls('acct ۵۰۱۰۰۱۲۳۴۵۶۷۸۹').length > 0, 'Extended Arabic-Indic');
  assert.ok(cls('card ४१११ ११११ ११११ ११११').includes('money'), 'a card still passes Luhn once read');
  assert.ok(!cls('card ४१११ ११११ ११११ १११२').includes('money'), 'and still fails it when it should');
  assert.ok(cls('customer ১২৩৪৫৬৭৮৯০১২').includes('accounts'), 'Bengali');
  assert.deepEqual(cls('२०२५ में खाद्य सुरक्षा नियम'), [], 'a year in Devanagari is still a year');
});

test('any hyphen or dash separates digit groups', () => {
  // Value: protects=a phone, SSN or card copied from Word or Outlook never reaches Research; fails_when=only '-' counts as a separator; why_new=a non-breaking hyphen (U+2011) or a dash hid the shape; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Who owns 555\u2011123\u20114567?').includes('contact'), 'non-breaking hyphen');
  assert.ok(cls('Is SSN 123\u201045\u20106789 real?').includes('accounts'), 'U+2010 hyphen');
  assert.ok(cls('Who owns 98765\u201343210?').includes('contact'), 'en dash');
  assert.ok(cls('call 555\u2212123\u22124567').includes('contact'), 'minus sign');
  assert.ok(cls('card 4111\u20121111\u20121111\u20121111').includes('money'), 'figure dash');
  for (const t of ['a well\u2011known supplier', 'open 9\u20135 weekdays', 'sales 2019\u20132024', 'menu\u2014pizza, pasta']) assert.deepEqual(cls(t), [], t);
});

test('a dotted phone number is a phone, a count grouped in thousands is not', () => {
  // Value: protects=a US phone written with dots never reaches Research; fails_when=the thousands exclusion matches inside a phone; why_new=555.123.4567 was never read as a phone; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Who owns 555.123.4567?').includes('contact'));
  assert.ok(cls('call +1 555.123.4567').includes('contact'));
  assert.ok(cls('call (555) 123.4567').includes('contact'));
  for (const t of ['compare 1.234.567.890 units', 'population 12.345.678 (2020)', 'turnover 1.234.567.890,50 euros', '1.234.567 visitors in 2024']) assert.deepEqual(cls(t), [], t);
});

test('a card is found beside its expiry, its security code or another number', () => {
  // Value: protects=card details never reach Research; fails_when=digits next to a card fail it on Luhn and it passes as plain text; why_new=a card typed with its expiry tripped no pattern at all; seam=none
  const money = (t) => dc.patternHits(t).some((h) => h.classId === 'money');
  for (const t of [
    'charge 4111 1111 1111 1111 12/27',
    'card 4111-1111-1111-1111 12-27',
    'visa 4242 4242 4242 4242 0827 cvc 314',
    'card 4111111111111111 123',
    'room 12 4111 1111 1111 1111',
    'amex 3782 822463 10005 0425',
    'card 6011 0000 0000 0000 001 12/27',
    'mastercard 2223 0031 2200 3222 12/27',
    'diners 3056 930902 5904 12/27',
    'jcb 3530 1113 3330 0000 12/27'
  ]) assert.ok(money(t), t);
  assert.ok(!money('order 4111 1111 1111 1112 12/27'), 'fails Luhn: not a card');
});

test('a money amount is found whatever mark or grouping it is written with', () => {
  // Value: protects=business figures stay private when the model's rewrite keeps one; fails_when=an amount with a currency mark passes as plain text; why_new=PR 411 found "Rs 1,35,000" passing the recheck; seam=none
  const money = (t) => dc.patternHits(t).some((h) => h.classId === 'money');
  for (const t of [
    'payroll is Rs 1,35,000 a month', 'salary Rs. 135000', 'fee ₹5,000', 'paid $2,000', 'invoice $2,000.50 due',
    'total 5,000 INR', 'rent 2000 USD', 'worth €12,500', 'cost £1,200', 'about $5k a month', 'Rs 2 lakh', '$2.5 million in sales',
    'price ＄2,000'
  ]) assert.ok(money(t), t);
});

test('small prices, years, counts and percentages are not money amounts', () => {
  // Value: protects=ordinary asks reach Research; fails_when=a year, a count or a small price reads as a business figure; why_new=PR 411 recheck must not refuse plain questions; seam=none
  const money = (t) => dc.patternHits(t).some((h) => h.classId === 'money');
  for (const t of [
    'flour at $25 a bag', 'lunch is $9.99', 'Rs 500 note', 'rules for 2026', 'opened in 2025', '1,200 restaurants in Texas', 'a 30% margin',
    'sold 5,000 units', 'the 50 lb bag', 'path 10 m wide', 'Rs is short for rupees', 'users 1,000,000'
  ]) assert.ok(!money(t), t);
});

test('the patterns stay quick on the longest text the check reads', () => {
  // Value: protects=the main process never stalls on a long message or web answer; fails_when=a pattern backtracks over a long run without spaces (the email pattern took 1.5 s on 60,000 digits); why_new=found reviewing PR 582; seam=none; no_claim=engine speed on other machines beyond the loose bound
  const n = 60_000; // TRUST_MAX_CHARS, the most the trust layer reads
  const runs = { digits: '1'.repeat(n), letters: 'ab'.repeat(n / 2), dots: '1.'.repeat(n / 2), hyphens: '1-'.repeat(n / 2), at: 'a@'.repeat(n / 2), domain: `x@${'a.'.repeat(n / 2 - 1)}`, money: '$1,'.repeat(n / 3), codes: '1 rs '.repeat(n / 5) };
  for (const [name, text] of Object.entries(runs)) {
    const start = process.hrtime.bigint();
    dc.patternHits(text);
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    // gstack-timing-ok: the unbounded pattern took 1.5 s here and the bounded one a few ms, so 300 ms is far from both.
    assert.ok(ms < 300, `${name}: ${Math.round(ms)} ms`);
  }
  assert.ok(dc.patternHits(`${'x'.repeat(100)}john@example.com`).some((h) => h.classId === 'contact'), 'an address at the end of a long run still counts');
});

test('plain research questions trip no pattern', () => {
  // Value: protects=ordinary asks reach Research; fails_when=years, prices or counts read as private; why_new=new feature; seam=none
  for (const t of ['pizza suppliers in Austin', 'food safety rules for 2026', 'average price of flour per 50 lb bag, around $25', 'how many restaurants opened in Texas in 2025',
    'Is the exchange open on 2026-10-13 10:30 Eastern?', 'sales tax for 2022 2023 2024', 'ISBN 978-0-13-468599-1', 'compare 1.234.567.890 units',
    'stock sizes 6 8 10 12 14 16 18 20 22 24', 'delivery zones 78701 78702 78703 78704', 'revenue by year 2017 2018 2019 2020 2021 2022',
    'price points 1100 1200 1300 1400 1500 1600 1700']) {
    assert.deepEqual(dc.patternHits(t), [], t);
  }
});

test('a pattern on a class the owner allows does not refuse', () => {
  // Value: protects=the owner's choice decides; fails_when=an allowed class still refuses; why_new=new feature; seam=none
  const allowContact = dc.dataClassSettings({ contact: 'allowed' });
  assert.equal(dc.privatePatternHit('email info@example.com', allowContact), null);
  assert.equal(dc.privatePatternHit('email info@example.com', dc.dataClassSettings(undefined)).classId, 'contact');
});
