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

test('a last period: its days, its own words, and a total that is not whole yet', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en'), total = { id: 'x', from: 3, kind: 'sale', shape: 'total', unit: 'count', value: 5 };
  for (const period of ['week', 'month', 'quarter', 'year']) {
    assert.equal(m.pickOf({ period }), period); assert.equal(m.pickOf({ period, last: true }), `last-${period}`);
    assert.equal(m.headline(total, m.t, w, `last-${period}`), `Sales last ${period}`);
    assert.equal(clean(m.t(`kpis.before.last-${period}`), period), `The ${period} before`);
    assert.equal(m.t(`kpis.periods.last-${period}`), `Last ${period}`);
  }
  assert.equal(w.days({ from: '2026-10-01', to: '2026-12-31' }), 'Oct 1 to Dec 31, 2026');
  assert.equal(w.days({ from: '2025-04-01', to: '2026-03-31' }), 'Apr 1, 2025 to Mar 31, 2026');
  const page = { span: { from: '2026-10-01', to: '2026-12-31' } }, early = (...e) => m.earlyLine({ ...total, early: e }, page, m.t, w);
  const oct = { from: '2026-10-01', to: '2026-10-31', read: '2026-10-30' }, dec = { from: '2026-12-01', to: '2026-12-31', read: '2026-12-26' };
  assert.equal(early(dec), 'Read on Dec 26'); assert.equal(early(oct), 'Not complete for Oct'); assert.equal(early(oct, dec), 'Not complete for Oct and Dec');
  assert.equal(early({ from: '2026-12-21', to: '2026-12-27', read: '2026-12-25' }), 'Not complete for Dec 21 to Dec 27');
  assert.equal(early(), ''); assert.equal(m.earlyLine({ shape: 'open' }, page, m.t, w), '');
  assert.deepEqual(m.barsOf([{ value: 1, hot: true }], true), [{ value: 1, hot: false }], 'nothing in the picked period: no bar in its color');
  assert.equal(m.barsOf([{ value: 1, hot: true }])[0].hot, true);
  const cards = [{ id: 'a' }, { id: 'b', now: true }, { id: 'c' }];
  const { own, now } = m.apartNow(cards);
  assert.deepEqual([own.map((c) => c.id), now.map((c) => c.id)], [['a', 'c'], ['b']]);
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

test('every card is on the page, once: no button holds any back, and every row is full', async () => {
  const m = await load();
  assert.doesNotMatch(read('src/renderer/src/components/kpis/KpisView.tsx'), /kpis\.(more|fewer)'|\.slice\(0/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).kpis;
  assert.ok(!('more' in en) && !('fewer' in en));
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ name: `R${i}`, n: 1, days: i }));
  const make = [
    (id) => ({ id, shape: 'total', columns: [{}] }), (id) => ({ id, shape: 'total' }), (id) => ({ id, shape: 'open', late: 0, rows: rows(4) }), (id) => ({ id, shape: 'open', late: 0, rows: rows(1) }),
    (id) => ({ id, shape: 'by', rows: rows(5) }), (id) => ({ id, shape: 'share' }), (id) => ({ id, shape: 'time' }), (id) => ({ id, shape: 'level', points: [{}] })
  ];
  for (let seed = 0; seed < 4096; seed++) {
    const cards = [seed & 7, (seed >> 3) & 7, (seed >> 6) & 7, (seed >> 9) & 7].slice(0, 1 + (seed % 4)).map((k, i) => make[k](`c${i}`));
    const tiles = m.tilesOf(cards, seed % 3), cells = tiles.filter((t) => t.is === 'cell'), items = cells.flatMap((c) => c.items);
    let at = 0;
    for (const t of tiles) { if (t.is === 'tips') { assert.equal(at, 0, 'a tip never splits a row'); continue; } at += t.span; assert.ok(at <= 12); at %= 12; }
    assert.equal(at, 0, 'no gap in a row');
    assert.deepEqual(items.flatMap((x) => (x.is === 'card' ? [x.card.id] : [])).sort(), cards.filter((c) => c.shape !== 'time').map((c) => c.id).sort());
    assert.equal(items.filter((x) => x.is === 'know').length, cards.some((c) => c.shape === 'time') ? 1 : 0);
    assert.equal(items.filter((x) => x.is === 'learned').length, seed % 3 ? 1 : 0);
  }
  const top = m.tilesOf([make[0]('main'), make[4]('by'), make[2]('open')])[1];
  assert.equal(top.items[0].card.id, 'open', 'what is open stands beside the main number');
});

test('a row of the company page opens the department that keeps it', async () => {
  const m = await load(), depts = m.byDepartment([{ id: 's', description: 'Sales and Marketing' }, { id: 'f', description: 'Finance' }]);
  const home = (work, ...keepers) => m.homeOf({ work, row: { cols: [], keepers } }, depts);
  assert.equal(home('finance', 's', 'f'), 'finance'); assert.equal(home('marketing', 's'), 'sales', 'one member doing both');
  assert.equal(home('sales', 'god'), null, 'what only Michael keeps has no page: it is whole on this one');
  assert.match(read('src/renderer/src/components/kpis/KpisView.tsx'), /filter\(\(s\) => !board\.includes\(s\)\)/);
});

test('titles: a tie names both, a capital comes first, and own names read right', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const say = (c) => clean(m.headline({ id: 'x', from: 3, ...c }, m.t, w, 'year'), c.shape);
  const by = (...ns) => ({ shape: 'by', kind: 'post', field: 'what', total: 20, others: 0, rows: ns.map((n, i) => ({ name: ['Blog', 'LinkedIn', 'Website'][i], n })) });
  assert.equal(say(by(10, 10, 2)), 'Published: Blog and LinkedIn most, 10 each');
  assert.equal(say(by(12, 8)), 'Most went out on Blog, 12 of 20');
  assert.equal(say(by(5, 5, 5)), 'Published: 3 come up most, 5 each');
  assert.equal(say({ shape: 'by', kind: 'mistake', field: 'what', total: 9, others: 0, rows: [{ name: 'order without name', n: 6 }, { name: 'b', n: 3 }] }), 'Order without name is the most common mistake, 6 of 9');
  for (const same of ['iPhone case', 'digitalPress', 'example.com down']) assert.equal(m.capital(same), same);
  assert.equal(say({ shape: 'time', kind: 'app rejected', days: 1, n: 5 }), 'App rejected: usually 1 day');
  assert.equal(say({ shape: 'level', kind: 'early stage deal', unit: 'number', value: 28, day: '2026-12-31', points: [] }), 'Early stage deals');
  assert.equal(m.t('kpis.daysAgo', { count: 1014 }), '1,014 days');
  const open = (c) => clean(m.firstOpen({ shape: 'open', late: 0, more: 0, ...c }, m.t, w), 'open');
  assert.equal(open({ n: 3, rows: [{ name: 'Lee', days: 1200 }] }), 'Oldest: Lee, 1,200 days'); assert.equal(open({ n: 1, rows: [{ name: 'Lee', days: 1 }] }), 'Lee, 1 day');
  assert.equal(open({ n: 2, late: 1, rows: [{ name: 'Lee', days: 9, late: true }] }), 'Lee, 9 days past its date');
  assert.equal(open({ n: 50, many: true, rows: [{ name: 'wrong label', n: 40, days: 3 }] }), 'Most: wrong label, 40');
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

test('quarters are named, with the year when it is an earlier one, and the months they hold', async () => {
  const m = await load(), w = m.kpiWords(m.t, 'en');
  const names = (today, starts) => { const c = m.kpiColumns('quarter', today, starts); return c.map((x) => w.quarter(x, c[3])); };
  assert.deepEqual(names('2026-12-31'), ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.deepEqual(names('2027-01-15'), ['Q2 2026', 'Q3 2026', 'Q4 2026', 'Q1']);
  assert.equal(w.quarterMonths(m.kpiColumns('quarter', '2026-12-31')[3], 'Q4'), 'Q4, Oct to Dec');
  assert.equal(clean(m.t('kpis.nothingYet'), 'nothing yet'), 'Nothing yet');
});
