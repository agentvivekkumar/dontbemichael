'use strict';

// Which way a report reads, and the parts that keep their own order (issue
// 882). How it looks on screen is report-direction.electron.test.cjs.

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { hasRtl, mainDir, blockDir, pieces } = loadTs('src/renderer/src/markdown/textDirection.ts');
const { cleanCopy } = loadTs('src/renderer/src/components/fileTabCopy.ts');
const own = (s) => pieces(s).filter((p) => p.own).map((p) => p.text);

test('a text reads by its main language, not its first word', () => {
  // Value: protects=an Arabic report that opens with an English name; fails_when=direction goes back to the first letter
  assert.equal(mainDir('Alpha Stone وBeta هما الأفضل خدمة.'), 'rtl');
  assert.equal(mainDir('النخيل is the client we should call first.'), 'ltr');
  assert.equal(mainDir('Call شركة النخيل about the order today.'), 'ltr');
  assert.equal(mainDir('הדוח מוכן לבדיקה'), 'rtl');
  assert.equal(mainDir('گزارش آماده است'), 'rtl');
  assert.equal(mainDir('2026-12-24'), 'ltr');
  assert.equal(mainDir('الملف https://example.com/a/very/long/address/with/many/english/words/in/it'), 'rtl', 'an address is no language');
  assert.ok(!hasRtl('Café, 日本語, Привет'));
});

test('a block turns only when it starts, ends and mostly runs the other way', () => {
  // Value: protects=mixed sentences stay with their report; fails_when=one English name moves a line to the left
  assert.equal(blockDir('This line is plain English.', 'rtl'), 'ltr');
  assert.equal(blockDir('The client is called شركة النخيل (Cairo).', 'rtl'), 'ltr');
  assert.equal(blockDir('Alpha Stone and Beta Gamma Delta هم الأفضل', 'rtl'), 'rtl');
  assert.equal(blockDir('مرحبا بكم', 'ltr'), 'rtl');
  assert.equal(blockDir('24 / 7', 'rtl'), 'rtl');
});

test('links, paths, dates and signed numbers are found whole, without the sentence\'s punctuation', () => {
  // Value: protects=a date or path readable inside Arabic; fails_when=one is cut short, or takes the full stop with it
  assert.deepEqual(own('آخر تحديث 2026-12-24، ثم و2027-01.'), ['2026-12-24', '2027-01']);
  assert.deepEqual(own('الرابط https://example.com/report/. أو someone@example.com!'), ['https://example.com/report/', 'someone@example.com']);
  assert.deepEqual(own('`C:\\Office\\دراسة السوق - الربع.docx` كما ورد'), ['C:\\Office\\دراسة السوق - الربع.docx']);
  assert.deepEqual(own('افتح C:\\My Office\\دراسة السوق.docx الآن'), ['C:\\My Office\\دراسة السوق.docx']);
  assert.deepEqual(own('افتح ~/Office/plan.md و Marketing/دراسة.md.'), ['~/Office/plan.md', 'Marketing/دراسة.md']);
  assert.deepEqual(own('الهاتف +20 100 555 0100 والنمو 4.2% والفرق -5% والسعر $1,300.'), ['+20 100 555 0100', '4.2%', '-5%', '$1,300']);
  for (const plain of ['الصفحات 10-20', 'و/أو', 'خدمة 24/7', 'في 24 ديسمبر 2026.', 'الإصدار 0.7.2', '`أ` و/أو `ب`']) assert.deepEqual(own(plain), [], plain);
  const text = 'قبل 2026-12-24، https://example.com/a). بعد';
  assert.equal(pieces(text).map((p) => p.text).join(''), text, 'no letter is lost');
});

test('a long line is cut quickly', () => {
  // Value: protects=a big report opens at once; fails_when=a pattern goes back over the line again and again
  const start = Date.now();
  for (const s of ['كلمة '.repeat(20000), 'أ/'.repeat(20000), '`' + 'ا/ب '.repeat(8000), 'C:\\' + 'ملف '.repeat(20000), '1-'.repeat(20000), '+1 '.repeat(20000), 'a.'.repeat(20000)]) pieces(s);
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
});

test('Copy keeps the direction and the parts that keep their own order', () => {
  // Value: protects=a report pasted into an email reads the same way; fails_when=Copy drops dir or bdi
  const t = (s) => ({ nodeType: 3, nodeName: '#text', childNodes: [], textContent: s });
  const el = (name, attrs, ...childNodes) => ({ nodeType: 1, nodeName: name, childNodes, textContent: childNodes.map((c) => c.textContent).join(''), getAttribute: (n) => attrs[n] ?? null });
  const out = cleanCopy(el('DIV', {}, el('P', { dir: 'rtl' }, t('في '), el('BDI', { dir: 'ltr' }, t('2026-12-24')), t('.'))));
  assert.equal(out.html, '<p dir="rtl">في <bdi dir="ltr">2026-12-24</bdi>.</p>');
  assert.equal(out.text, 'في 2026-12-24.');
});
