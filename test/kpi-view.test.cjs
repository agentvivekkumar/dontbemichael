'use strict';
// The KPIs tab (docs/designs/role-kpis.md): every headline is a fixed sentence
// the app fills in, for every kind and shape, with no key showing and no dash.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('esbuild');
const i18next = require('i18next');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const load = async () => {
  const out = await build({ stdin: { contents: "export * from './src/renderer/src/components/kpis/kpiWords'; export * from './src/renderer/src/components/kpis/kpiTiles'; export * from './src/shared/kpiFacts'; export * from './src/shared/kpiCount'; export * from './src/shared/kpiPeriods';", resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', alias: { '@shared': path.join(root, 'src/shared') } });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: JSON.parse(read('src/renderer/src/i18n/locales/en.json')) } }, interpolation: { escapeValue: false } });
  return { ...m.exports, t: i18n.t.bind(i18n) };
};
const clean = (s, about) => { assert.ok(s && !/kpis\.|\{\{|undefined|NaN|[\u2013\u2014]| - /.test(s), `${about}: ${s}`); return s; };

test('every kind and shape has a sentence, a name and a way of counting', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const row = { name: 'Lee', value: 3, n: 3, days: 4, day: '2026-12-20', late: true, usual: 14, since: 20 };
  const base = { id: 'x', from: 3 };
  const shapes = [
    { shape: 'total', value: 5, unit: 'count', currency: '' }, { shape: 'open', n: 2, late: 0, rows: [row] }, { shape: 'open', n: 1, late: 0, rows: [row], money: { amount: 5, currency: 'USD' } },
    { shape: 'outcome', yes: 2, no: 1, yesNames: [], noNames: [] }, { shape: 'top', parts: [row], others: { n: 1, value: 1 }, total: 4, unit: 'count', currency: '' },
    { shape: 'rhythm', late: 2, rows: [row] }, { shape: 'dates', days: 90, past: 0, rows: [row], more: 0 }, { shape: 'dates', days: 90, past: 1, rows: [row], more: 0 },
    { shape: 'by', field: 'what', rows: [row], total: 5, others: 2 }, { shape: 'by', field: 'why', rows: [row], total: 5, others: 2 }, { shape: 'time', days: 3, n: 5 }, { shape: 'time', days: 0, n: 5 },
    { shape: 'share', done: 2, total: 3, missing: [] }, { shape: 'latest', day: '2026-12-01', days: 30 }, { shape: 'level', points: [], value: 3, day: '2026-12-01', unit: 'count' },
    { shape: 'running', n: 3, started: 1, ended: 0, endedNames: [] }, { shape: 'running', n: 3, started: 1, ended: 0, endedNames: [], money: { amount: 5, currency: 'USD' } },
    { shape: 'mood', happy: 2, unhappy: 1, rows: [] }, { shape: 'since', rows: [row] }, { shape: 'away', rows: [row] }, { shape: 'again', rows: [row] }
  ];
  for (const kind of [...Object.keys(m.KNOWN_KINDS), 'cakes ordered']) for (const s of shapes) for (const id of ['x', 'x:top-what']) {
    const c = { ...base, ...s, kind, id }, about = `${kind} ${s.shape}`;
    clean(m.headline(c, m.t, w, 'quarter'), about);
    clean(m.howCounted(c, m.t), about);
    clean(m.shortName(kind, s.shape, m.t, w), about);
  }
  for (const field of ['who', 'what', 'why', 'due', 'end', 'amount']) clean(m.needLine({ kind: 'quote', field, n: 2, of: 6 }, m.t, w), field);
  assert.equal(w.kind('cakes ordered'), 'Cakes ordered', 'a kind the office thought of shows under its own name');
});

test('a kind the office named itself is said for one and for many', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const say = (kind, value) => m.headline({ id: 'x', from: 1, shape: 'total', unit: 'count', kind, value }, m.t, w, 'year');
  assert.equal(say('subscriber', 15), 'Subscribers this year'); assert.equal(say('subscriber', 1), 'Subscriber this year');
  assert.equal(say('sales enquiry', 3), 'Sales enquiries this year'); assert.equal(say('site visit', 2), 'Site visits this year');
  assert.equal(say('delivery box', 2), 'Delivery boxes this year'); assert.equal(say('home inquiry', 2), 'Home inquiries this year');
  assert.equal(m.manyOf('website form sent'), 'website forms sent'); assert.equal(m.manyOf('deal lost'), 'deals lost');
  for (const same of ['cakes ordered', 'subscribers', 'cash in the bank', 'feedback', 'overtime', 'staff training']) assert.equal(m.manyOf(same), same);
});

test('money: cents only where they matter, currencies by their own sign', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  assert.equal(w.money({ amount: 40.5, currency: 'USD' }), '$40.50');
  assert.equal(w.money({ amount: 12450.5, currency: 'USD' }), '$12,451');
  assert.equal(w.money({ amount: 90, currency: 'EUR' }), '€90');
  assert.equal(w.money({ amount: 90, currency: '' }), '90');
});

test('where the numbers came from says who told whom', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const s = { told: 2, toldBy: ['Ana'], work: 1, systems: [{ name: 'the books', day: '2026-12-31' }] };
  assert.equal(m.sourceLine(s, m.t, w, 'Michael', true), "From what you told Michael, what Ana told Michael, the team's own work, and the books, read Dec 31");
  assert.match(m.sourceLine(s, m.t, w, 'Michael', false), /what the owner told Michael/);
  assert.equal(m.sourceLine({ told: 0, toldBy: [], work: 0, systems: [] }, m.t, w, 'Michael', true), null);
});

test('the tab only looks: it raises no card, shows no Research and uses no coral', () => {
  const view = read('src/renderer/src/components/kpis/KpisView.tsx'), cards = read('src/renderer/src/components/kpis/KpiCards.tsx');
  assert.match(view, /a\.id !== 'research'/);
  assert.doesNotMatch(view + cards, /coral-|humanQA|addTask/);
  assert.match(read('src/renderer/src/shell/TopBar.tsx'), /tab\('kpis', t\('floorView\.kpis'\)\)/);
});

test('every card is on the page: no button holds any back, and a chart has its own row', async () => {
  const m = await load(), F = false, T = true;
  assert.doesNotMatch(read('src/renderer/src/components/kpis/KpisView.tsx'), /kpis\.(more|fewer)'|\.slice\(0/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).kpis;
  assert.ok(!('more' in en) && !('fewer' in en));
  assert.deepEqual(m.tileSpans([F, F, F, F, F], true), [5, 7, 7, 5, 12]);
  assert.deepEqual(m.tileSpans([T, F, F, F, F], true), [12, 7, 5, 5, 7]);
  assert.deepEqual(m.tileSpans([T, F, F, T, F, F, F], true), [12, 7, 5, 12, 5, 7, 12], 'a chart lower down');
  assert.deepEqual(m.tileSpans([F, F], false), [7, 5]);
  for (let n = 0; n < 256; n++) {
    const tall = Array.from({ length: 8 }, (_, i) => !!(n & (1 << i)));
    let at = 0;
    for (const s of m.tileSpans(tall, true)) { at += s; assert.ok(at <= 12, 'no gap in a row'); at %= 12; }
    assert.equal(at, 0);
  }
});

test('three of five never make 100 percent', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const say = (value) => m.headline({ id: 'x:top-who', from: 5, kind: 'money in', shape: 'top', unit: 'money', currency: 'USD', total: 1000, parts: [{ name: 'A', value: 1000 - value }], others: { n: value ? 2 : 0, value } }, m.t, w, 'quarter');
  assert.match(say(3), /99%/); assert.match(say(0), /100%/); assert.match(say(200), /80%/);
});

test('everyone is in one department, and its own work comes first', async () => {
  const m = await load();
  const team = [{ id: 'x1', description: 'Finance' }, { id: 'x2', description: 'Sales and Marketing' }, { id: 'x3', description: 'Sales' }, { id: 'x4', description: 'Baker' }];
  assert.deepEqual(m.byDepartment(team).map((d) => [d.dept, d.members.map((a) => a.id)]), [['sales', ['x2', 'x3']], ['finance', ['x1']], ['team', ['x4']]]);
  const sections = [{ work: 'sales' }, { work: 'marketing' }, { work: 'finance' }];
  assert.deepEqual(m.ownFirst(sections, 'marketing').map((s) => s.work), ['marketing', 'sales', 'finance']);
  assert.deepEqual(m.ownFirst(sections, null), sections);
  const view = read('src/renderer/src/components/kpis/KpisView.tsx');
  assert.match(view, /dept && dept\.members\.length > 1 && \(/, 'the agent filter only where there is a choice');
});
