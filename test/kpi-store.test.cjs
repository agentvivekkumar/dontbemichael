'use strict';
/**
 * What members tell the app for the KPIs, kept in a real harness.db
 * (docs/designs/role-kpis.md, step 3 and R10). Reruns itself under Electron's
 * Node, which better-sqlite3 is built for (see pulse-telemetry.test.cjs).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.env.KPI_UNDER_ELECTRON) {
  let bin = null;
  try { bin = require('electron'); } catch { bin = null; }
  const ok = typeof bin === 'string' && fs.existsSync(bin);
  test('KPI store (run under Electron\'s Node)', { skip: ok ? false : 'no Electron binary' }, () => {
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', KPI_UNDER_ELECTRON: '1' };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(bin, ['--test', '--test-reporter=tap', __filename], { env, encoding: 'utf8', timeout: 300_000 });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /# fail 0/, 'the nested run reported its own results');
  });
  return;
}

const loadTs = require('./load-ts.cjs');
const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { app: { getPath: () => os.tmpdir() } } };
const { PersistStore } = loadTs('src/main/db.ts');
const { Kpis } = loadTs('src/main/kpis.ts');
const DAY = 86_400_000;

function setup(t, over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-kpi-'));
  const persist = new PersistStore(path.join(dir, 'harness.db'));
  persist.open();
  t.after(() => { persist.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const s = { now: new Date(2026, 11, 31, 10).getTime(), office: '/office', told: [], team: { ada: ['sales', 'marketing'], ben: ['finance'], cat: ['sales'], god: [] }, area: { ada: 'a1', ben: 'a2', cat: 'a3' }, person: { ada: null, ben: null, cat: null } };
  Object.assign(s, over);
  const kpis = new Kpis({
    db: () => persist.database(), office: () => s.office, now: () => s.now,
    sender: (id) => (s.team[id] ? { work: s.team[id], any: id === 'god' } : null),
    members: () => Object.keys(s.team), godId: () => 'god', nameOf: (id) => id.toUpperCase(),
    areaOf: (id) => s.area[id] ?? null, personOf: (id) => s.person[id] ?? null,
    settings: () => ({ currency: 'USD' }), tell: (to, subject, body) => s.told.push({ to, subject, body })
  });
  return { s, kpis, db: persist.database() };
}
const sale = (id, more = {}) => ({ id, kind: 'sale', on: '2026-12-10', amount: 100, source: 'work', ...more });
const total = (p) => p.sections.flatMap((x) => x.cards).find((c) => c.shape === 'total');

test('the same id replaces, remove takes back, and what is wrong is named while the rest is kept', (t) => {
  const { kpis, db } = setup(t);
  assert.equal(kpis.handle('ada', { facts: [sale('1'), sale('2')] }), null, 'nothing to say when all of it was kept');
  assert.equal(kpis.handle('ada', { facts: [sale('1', { amount: 150 })] }), null);
  assert.equal(total(kpis.page('ada', 'quarter')).value, 250);
  assert.equal(JSON.parse(db.prepare("SELECT was FROM kpi_facts WHERE rid = '1'").get().was)[0].amount, 100, 'what it said before');
  const said = kpis.handle('ada', { facts: [sale('3', { amount: '9' }), sale('4')] });
  assert.match(said, /Fact "3": .*plain number/); assert.match(said, /the rest was/);
  assert.equal(kpis.handle('ada', { remove: ['4'] }), null);
  assert.equal(total(kpis.page('ada', 'quarter')).value, 250);
});

test('a row sent again from the record keeps who told it, and changes nothing', (t) => {
  const { s, kpis, db } = setup(t);
  kpis.handle('ada', { facts: [sale('1', { source: 'told', from: 'Dana' })] });
  const row = () => db.prepare("SELECT source, origin, at, was FROM kpi_facts WHERE rid = '1'").get(), before = row();
  s.now += DAY;
  kpis.handle('ada', { facts: [sale('1')] });
  assert.deepEqual(row(), before);
  kpis.handle('ada', { facts: [sale('1', { amount: 120 })] });
  assert.equal(row().source, 'work', 'a change is the member\'s own');
  kpis.handle('ada', { watch: ['sale'] });
  kpis.update(['ada']);
  assert.match(s.told.at(-1).body, /never send it all again.* since 2027-01-01/s);
});

test('a message with nothing to read gets the format, three times a day at most', (t) => {
  const { s, kpis } = setup(t);
  for (let i = 0; i < 3; i++) assert.match(kpis.handle('ada', undefined), /"to": "kpi"/);
  assert.equal(kpis.handle('ada', undefined), null);
  s.now += DAY; assert.ok(kpis.handle('ada', {}));
  assert.equal(kpis.handle('research', { facts: [sale('1')] }), null, 'nobody the app knows as a sender');
  assert.match(kpis.handle('ada', { facts: {} }), /lists/);
  assert.match(kpis.handle('ada', { facts: Array.from({ length: 201 }, (_, i) => sale(`x${i}`)) }), /at most 200/);
});

test('the same fact from two members is asked about, once, and a member\'s own twins are fine', (t) => {
  const { kpis } = setup(t);
  kpis.handle('ada', { facts: [sale('1', { who: 'Lee' }), sale('2', { who: 'Lee' }), sale('3')] });
  assert.equal(total(kpis.page(null, 'quarter')).value, 300);
  const said = kpis.handle('cat', { facts: [sale('z', { who: ' lee ' }), sale('y')] });
  assert.match(said, /"z" .*from ADA/); assert.match(said, /"new": true/);
  assert.equal(total(kpis.page(null, 'quarter')).value, 400);
  assert.equal(kpis.handle('cat', { facts: [sale('z', { who: 'Lee', new: true })] }), null);
  assert.equal(total(kpis.page(null, 'quarter')).value, 500);
});

test('whoever does the work keeps the fact: the sale Finance wrote down, twice, gives way to the one from Sales', (t) => {
  const { kpis } = setup(t);
  const lee = { who: 'Lee', source: 'told' };
  kpis.handle('ben', { facts: [sale('order-lee', lee)] });
  const said = kpis.handle('ben', { facts: [sale('O-8', lee), { id: 'I-8', kind: 'invoice', on: '2026-12-10', amount: 100, who: 'Lee', state: 'open' }] });
  assert.match(said, /Saved, but "O-8" looks the same as your "order-lee"/, 'one thing under two ids is pointed out');
  assert.equal(kpis.handle('ada', { facts: [sale('O-8', lee)] }), null);
  const cards = kpis.page(null, 'quarter').sections.flatMap((x) => x.cards);
  assert.deepEqual(cards.filter((c) => c.kind === 'sale' && c.shape === 'total').map((c) => c.value), [100]);
  assert.ok(cards.some((c) => c.kind === 'invoice'), 'what Finance does keep stays');
  assert.match(kpis.handle('ben', { facts: [sale('O-8', lee)] }), /from ADA/, 'and it does not come back');
  // What Michael kept while alone goes to the member hired for it.
  kpis.handle('god', { facts: [sale('told-1', { who: 'Ann' })] });
  assert.equal(kpis.handle('ada', { facts: [sale('9', { who: 'Ann' })] }), null);
  assert.equal(total(kpis.page(null, 'quarter')).value, 200);
});

test('across two people the members learn nothing, and Michael decides', (t) => {
  const { s, kpis } = setup(t, { now: new Date(2026, 11, 20, 10).getTime(), person: { ada: 'p1', cat: 'p2', ben: null } });
  kpis.handle('ada', { facts: [sale('1', { who: 'Lee' })] });
  assert.equal(kpis.handle('cat', { facts: [sale('z', { who: 'Lee' })] }), null);
  assert.equal(s.told.length, 1); assert.equal(s.told[0].to, 'god');
  assert.equal(total(kpis.page('cat', 'quarter')), undefined, 'held until he says');
  const token = /"same": "([0-9a-f]+)"/.exec(s.told[0].body)[1];
  assert.match(kpis.handle('cat', { same: token, yes: false }), /only the manager/);
  assert.equal(kpis.handle('god', { same: token, yes: false }), null);
  assert.equal(total(kpis.page('cat', 'quarter')).value, 100);
  assert.match(kpis.handle('god', { same: token, yes: true }), /already settled/);
  // Nobody answered: counted after three days rather than lost.
  kpis.handle('cat', { facts: [sale('q', { who: 'Lee', amount: 100 })] });
  assert.equal(total(kpis.page('cat', 'quarter')).value, 100);
  s.now += 4 * DAY; assert.equal(total(kpis.page('cat', 'quarter')).value, 200);
});

test('a new kind of its own is kept, named beside the ones in use, and can be renamed', (t) => {
  const { s, kpis } = setup(t);
  assert.equal(kpis.handle('ada', { facts: [sale('1', { kind: 'cake ordered' })] }), null, 'the first one has nothing to compare with');
  assert.equal(kpis.handle('cat', { facts: [sale('1', { kind: 'cakes ordered' })] }), null, 'a plural is the same');
  const said = kpis.handle('cat', { facts: [sale('2', { kind: 'cake booking' })] });
  assert.match(said, /"cake booking"/); assert.match(said, /in use: "cake ordered"/);
  assert.equal(kpis.handle('cat', { rename: { from: 'cake booking', to: 'cake ordered' } }), null);
  assert.equal(total(kpis.page(null, 'quarter')).value, 300);
  s.person.cat = 'p2';
  assert.doesNotMatch(kpis.handle('cat', { facts: [sale('5', { kind: 'wedding cake' })] }) ?? '', /ADA|catering/);
  kpis.handle('ada', { facts: [sale('9', { kind: 'secret project' })] });
  assert.doesNotMatch(kpis.handle('cat', { facts: [sale('6', { kind: 'pie' })] }), /secret/, 'another person\'s names stay with them');
});

test('a note needs facts the app has, and goes when one of them changes', (t) => {
  const { kpis } = setup(t);
  kpis.handle('ada', { facts: [sale('1', { who: 'Lee' })] });
  const note = { type: 'tip', title: 'Call Lee', text: 'They usually order by now.', facts: ['1'] };
  assert.match(kpis.handle('ada', { notes: [{ ...note, facts: ['1', 'nope'] }] }), /"nope"/);
  assert.equal(kpis.handle('ada', { notes: [note] }), null);
  const tips = () => kpis.page('ada', 'quarter').sections.flatMap((x) => x.tips);
  assert.deepEqual(tips().map((n) => [n.title, n.behind]), [['Call Lee', ['Lee']]]);
  kpis.handle('ada', { facts: [sale('1', { who: 'Lee' })] });
  assert.equal(tips().length, 1, 'sent again unchanged');
  kpis.handle('ada', { facts: [sale('1', { who: 'Lee', amount: 5 })] });
  assert.equal(tips().length, 0);
});

test('an employee\'s page is counted from what they may see, never cut down afterwards', (t) => {
  const { kpis } = setup(t, { person: { ada: null, ben: 'p1', cat: null } });
  kpis.handle('ada', { facts: [sale('1')] });
  kpis.handle('ben', { facts: [{ id: 'm', kind: 'money in', on: '2026-12-10', amount: 70, source: 'work' }] });
  kpis.handle('god', { facts: [sale('g', { amount: 9 })] });
  const me = { id: 'p1', keeper: (id) => id === 'ben', area: (a) => a === 'a2' };
  assert.deepEqual(kpis.page(null, 'quarter', me).sections.map((x) => x.work), ['finance'], 'money included, sales not, Michael\'s not');
  assert.equal(total(kpis.page(null, 'quarter', me)).value, 70);
  const none = kpis.page('ada', 'quarter', me);
  assert.deepEqual([none.sections, none.elsewhere, none.needs, none.hidden], [[], false, [], []], 'no sign that it exists');
  // Each hides for themselves.
  kpis.hide('finance:money in:total', true, me);
  assert.equal(kpis.page(null, 'quarter', me).sections.length, 0);
  assert.equal(total(kpis.page('ben', 'quarter')).value, 70);
  kpis.hide('finance:money in:total', false, me);
  assert.equal(kpis.page(null, 'quarter', me).sections.length, 1);
});

test('the work decides whose page: a new member takes over a job, and a removed one\'s facts stay in its area', (t) => {
  const { s, kpis } = setup(t);
  kpis.handle('ada', { facts: [sale('1')] });
  s.team.ada = ['marketing'];
  assert.equal(total(kpis.page('cat', 'quarter')).value, 100, 'cat does sales now');
  assert.equal(total(kpis.page('ada', 'quarter')), undefined);
  delete s.team.cat;
  assert.equal(total(kpis.page('ada', 'quarter')).value, 100, 'nobody else does it');
  kpis.dropMember('ada'); delete s.team.ada;
  assert.equal(total(kpis.page(null, 'quarter')).value, 100);
  s.team.ada = ['sales'];
  assert.equal(total(kpis.page('ada', 'quarter')).value, 100, 'the new one does that work');
  assert.equal(kpis.keepers().length, 0, 'but keeps nothing yet');
  const see = (area) => ({ id: 'p', keeper: () => false, area: (a) => a === area });
  assert.equal(total(kpis.page(null, 'quarter', see('a1'))).value, 100);
  assert.equal(total(kpis.page(null, 'quarter', see('a2'))), undefined);
});

test('two offices in one database never mix', (t) => {
  const { s, kpis } = setup(t);
  kpis.handle('ada', { facts: [sale('1')] });
  s.office = '/other';
  assert.deepEqual(kpis.page(null, 'quarter').sections, []);
  assert.deepEqual(kpis.keepers(), []);
});

test('who keeps facts, and where they read them', (t) => {
  const { s, kpis } = setup(t);
  kpis.handle('ben', { readings: [{ kind: 'sale', system: 'the books', from: '2026-12-01', to: '2026-12-31', amount: 41200, count: 90 }] });
  assert.deepEqual(kpis.keepers(), [{ id: 'ben', systems: ['the books'], heard: s.now }]);
});

test('the weekly job leaves out who has nothing new, by hand it does not, and never twice in ten minutes', (t) => {
  const { s, kpis } = setup(t);
  kpis.d.daysWorked = (_since, id) => (id === 'cat' ? 0 : 2);
  kpis.handle('ada', { watch: ['sale'], facts: [sale('1')] }); kpis.handle('cat', { watch: ['sale'], facts: [sale('2')] });
  kpis.handle('ben', { readings: [{ kind: 'sale', system: 'the books', from: '2026-12-01', to: '2026-12-31', amount: 5 }] });
  assert.equal(kpis.update(), 2);
  assert.deepEqual(s.told.map((x) => x.to).sort(), ['ada', 'ben']);
  assert.match(s.told.find((x) => x.to === 'ben').body, /Read the books again.*each of these weeks, also when it is 0: 20\d\d-\d\d-01 to /);
  assert.equal(kpis.update(['ada', 'cat']), 1, 'ada was asked a moment ago');
  s.now += 11 * 60_000;
  assert.equal(kpis.update(['ada', 'cat']), 2);
});

test('each member is asked what to follow in its own job once, a new hire too, and again when its work changes', (t) => {
  const { s, kpis } = setup(t);
  const days = { ada: 5, ben: 5, cat: 0, god: 9 };
  kpis.d.daysWorked = (_from, id) => days[id];
  kpis.handle('ada', { facts: [sale('1')] });
  assert.equal(kpis.askWhatToFollow(), 'ada'); assert.equal(kpis.askWhatToFollow(), 'ben'); assert.equal(kpis.askWhatToFollow(), null, 'who was hired just now settles in first');
  assert.match(s.told[0].body, /do not send that again/); assert.doesNotMatch(s.told[1].body, /do not send that again/);
  assert.match(s.told[1].body, /your own job description/); assert.match(s.told[1].body, /"invoice"/);
  kpis.handle('ada', { watch: ['sale'] }); kpis.handle('ben', { watch: [] });
  s.now += 30 * DAY; days.cat = 1;
  assert.equal(kpis.askWhatToFollow(), 'cat'); assert.equal(kpis.askWhatToFollow(), null); kpis.handle('cat', { watch: ['sale'] });
  s.now += 2 * DAY; s.team.ben = [...s.team.ben, 'contracts'];
  assert.equal(kpis.askWhatToFollow(), 'ben'); assert.match(s.told.at(-1).body, /has changed, so decide again/); assert.match(s.told.at(-1).body, /"renewal"/);
  s.team.ben = ['contracts'];
  assert.equal(kpis.askWhatToFollow(), null, 'a job edited twice in a day is asked about once');
  s.now += 2 * DAY; assert.equal(kpis.askWhatToFollow(), 'ben');
  s.team = { god: [] };
  assert.equal(kpis.askWhatToFollow(), 'god', 'Michael keeps records only when he is alone');
});

test('a member that sent one new fact but was never asked for the rest is said to be missing, and is asked first when its page is open', (t) => {
  const { s, kpis } = setup(t);
  kpis.handle('cat', { facts: [sale('1', { on: '2026-12-31' })] });
  assert.deepEqual(kpis.page('cat', 'year').collecting, ['CAT']);
  assert.equal(kpis.page('cat', 'year').sections[0].cards.find((c) => c.shape === 'total').since, '2026-12-31', 'one day of facts never passes for a year');
  assert.deepEqual(kpis.page(null, 'year').collecting, ['ADA', 'BEN', 'CAT'], 'Michael keeps nothing here himself');
  assert.deepEqual(kpis.page(null, 'year', { id: 'p', keeper: (id) => id === 'ben', area: () => false }).collecting, ['BEN'], 'an employee is told only of who they may see');
  kpis.page('cat', 'year');
  assert.equal(kpis.askNext(), 'cat');
  assert.deepEqual(kpis.page('cat', 'year').collecting, ['CAT'], 'asked is not answered');
  s.now += 60_000; kpis.handle('cat', { watch: ['sale'], facts: [sale('2', { on: '2026-10-02' })] });
  assert.deepEqual(kpis.page('cat', 'year').collecting, ['CAT'], 'a first answer is not yet the whole of it');
  s.team = { cat: ['sales'], god: [] };
  s.now += 61_000; assert.equal(kpis.askNext(), 'cat');
  assert.match(s.told.at(-1).body, /- sale: 2026-10 1, 2026-11 0, 2026-12 1\n/);
  s.now += 60_000; kpis.handle('cat', { watch: ['sale'] });
  assert.equal(kpis.page('cat', 'year').collecting, undefined);
  s.now += 61_000; assert.equal(kpis.askNext(), null, 'asked once whether it is whole');
});

test('the next one is asked once the one before has answered, else after ten minutes, and opening the office again does not start over', (t) => {
  const { s, kpis } = setup(t);
  assert.equal(kpis.askNext(), 'ada'); assert.equal(kpis.askNext(), null);
  s.now += 2 * 60_000; assert.equal(kpis.askNext(), null, 'still at it');
  kpis.handle('ada', { watch: ['sale'] }); assert.equal(kpis.askNext(), 'ben', 'answered');
  kpis.handle('ben', { watch: ['invoice'] }); assert.equal(kpis.askNext(), null, 'never two in one minute');
  s.now += 61_000; assert.equal(kpis.askNext(), 'cat', 'everyone once, before anyone is asked again');
  s.now += 9 * 60_000; assert.equal(new Kpis(kpis.d).askNext(), null, 'counted from what was kept, not from the start of the app');
  s.now += 2 * 60_000; assert.equal(kpis.askNext(), 'ada', 'no answer in ten minutes: on to who is asked whether everything is in');
});

test('a name of its own that says the same as a listed one is to be moved, never filled beside it', (t) => {
  const { s, kpis } = setup(t);
  s.team = { cat: ['operations'], god: [] };
  assert.equal(kpis.askNext(), 'cat');
  kpis.handle('cat', { watch: ['mistake'], facts: [{ id: '1', kind: 'records corrected', work: 'operations', on: '2026-12-31', count: 7 }] });
  s.now += 61_000; assert.equal(kpis.askNext(), 'cat');
  const note = s.told.at(-1).body;
  assert.match(note, /You named "records corrected" yourself/); assert.doesNotMatch(note, /- records corrected: 2026/); assert.match(note, /- mistake: nothing/);
  kpis.handle('cat', { rename: { from: 'records corrected', to: 'mistake' }, watch: ['mistake'] });
  assert.deepEqual(kpis.page('cat', 'year').sections[0].cards.map((c) => c.kind), ['mistake']);
});

test('one that never says what it follows is asked three times, a day apart, and then left alone', (t) => {
  const { s, kpis } = setup(t);
  s.team = { cat: ['sales'], god: [] };
  for (let i = 0; i < 3; i++) { assert.equal(kpis.askNext(), 'cat'); s.now += DAY / 2; assert.equal(kpis.askNext(), null); s.now += DAY / 2 + 1; }
  assert.equal(kpis.askNext(), null); assert.equal(kpis.page('cat', 'year').collecting, undefined);
  s.team.cat = ['sales', 'support']; assert.equal(kpis.askNext(), 'cat', 'other work is another question');
});

test('Update now asks a member that was never asked for all of it, not only for what is new', (t) => {
  const { s, kpis } = setup(t);
  kpis.handle('ada', { facts: [sale('1')] });
  assert.equal(kpis.update(['ada']), 1); assert.match(s.told[0].body, /for the last 12 months/);
  assert.equal(s.told.length, 1);
});

test('one asked before the app kept what for is asked again', (t) => {
  const { s, kpis } = setup(t);
  kpis.setKv('kpi:asked:', { ada: s.now });
  assert.equal(kpis.askWhatToFollow(), 'ada');
});

test('what a member follows with nothing recorded is said on its page, and it gets the weekly note', (t) => {
  const { s, kpis } = setup(t);
  assert.equal(kpis.handle('ada', { watch: ['quote', 'Sales', 'site visits'] }), null);
  assert.deepEqual(kpis.page('ada', 'quarter').watching, ['quote', 'sale', 'site visits']);
  assert.deepEqual(kpis.keepers().map((k) => k.id), ['ada']);
  assert.equal(kpis.update(['ada']), 1); assert.match(s.told[0].body, /You follow: quote, sale, site visits\./);
  kpis.handle('ada', { facts: [sale('1'), { id: 'v', kind: 'site visit', on: '2026-12-01', work: 'sales' }] });
  assert.deepEqual(kpis.page('ada', 'quarter').watching, ['quote']);
  assert.equal(kpis.page(null, 'quarter').watching, undefined);
  assert.match(kpis.handle('ada', { watch: 'quote' }), /"watch" is a list/); assert.match(kpis.handle('ada', { watch: Array.from({ length: 9 }, (_, i) => `k${i}`) }), /at most 8/);
  assert.equal(kpis.handle('ada', { watch: [] }), null);
  assert.equal(kpis.page('ada', 'quarter').watching, undefined);
});

test('an email or a meeting sent again under another id is the same one, and what is open is named with its id', (t) => {
  const { s, kpis } = setup(t);
  s.team.ada = ['front-desk'];
  kpis.handle('ada', { watch: ['email'], facts: [{ id: 'a', kind: 'email', on: '2026-12-28', who: 'Ana Ruiz', what: 'price list', state: 'open' }, { id: 'b', kind: 'email', on: '2026-12-30', who: 'Tom Beck', state: 'open' }, { id: 'g', kind: 'email', on: '2026-12-30', state: 'done', end: '2026-12-30', count: 2 }, { id: 'm', kind: 'meeting', on: '2027-01-05', who: 'Hospital' }] });
  assert.equal(kpis.handle('ada', { facts: [{ id: 'mail-tom', kind: 'email', on: '2026-12-30', who: 'tom beck', state: 'open' }, { id: 'x', kind: 'email', on: '2026-12-30', state: 'done', end: '2026-12-30', count: 3 }, { id: 'y', kind: 'email', on: '2026-12-30', state: 'done', end: '2026-12-31', count: 1 }], notes: [{ type: 'learned', title: 'Saturday', text: 'Tom asks again.', facts: ['mail-tom'] }] }), null);
  const of = (shape) => kpis.page('ada', 'quarter').sections[0].cards.find((c) => c.shape === shape && c.kind === 'email');
  assert.equal(of('open').n, 2); assert.equal(kpis.page('ada', 'quarter').sections[0].learned.length, 1);
  s.now += 11 * 60_000;
  assert.equal(kpis.update(['ada']), 1);
  assert.match(s.told[0].body, /"a": email, Ana Ruiz, price list, 2026-12-28/); assert.match(s.told[0].body, /"m": meeting, Hospital, 2027-01-05/); assert.doesNotMatch(s.told[0].body, /"g":/); assert.match(s.told[0].body, /answered emails, as counts, up to 2026-12-31/);
  assert.match(kpis.handle('ada', { facts: [{ id: 'z', kind: 'email', on: '2026-12-30', state: 'done', count: 2 }] }), /"end" is missing/);
  kpis.handle('ada', { facts: [{ id: 'a', kind: 'email', on: '2026-12-28', who: 'Ana Ruiz', state: 'done', end: '2026-12-31' }] });
  assert.equal(of('open').n, 1); assert.equal(of('time').n, 5);
  // Another kind keeps its own rows: a shop sells twice to one person in a day.
  kpis.handle('ben', { facts: [sale('1', { kind: 'lead', amount: undefined }), sale('2', { kind: 'lead', amount: undefined })] });
  assert.equal(kpis.page('ben', 'quarter').sections[0].cards.find((c) => c.shape === 'total').value, 2);
});

test('a post or a check sent again under a new id is the same one; two on one day stay two', (t) => {
  const { kpis } = setup(t);
  const post = (id, who, more = {}) => ({ id, kind: 'post', on: '2026-12-10', who, what: 'Blog', ...more });
  const n = () => kpis.page('ada', 'quarter').sections.flatMap((x) => x.cards).find((c) => c.shape === 'total' && c.kind === 'post')?.value;
  kpis.handle('ada', { facts: [post('a', 'Conference leads'), post('b', 'Lead routing')] });
  kpis.handle('ada', { facts: [post('x', 'conference leads'), post('y', 'Conference leads', { what: 'LinkedIn' })] });
  assert.equal(n(), 3);
});

test('two emails from one person on one day are two, also when both come again under other ids', (t) => {
  const { s, kpis } = setup(t);
  s.team.ada = ['front-desk'];
  const mail = (id, what, more = {}) => ({ id, kind: 'email', on: '2026-12-24', who: 'Brad Hay', what, state: 'open', ...more });
  const n = () => kpis.page('ada', 'quarter').sections[0].cards.find((c) => c.shape === 'open' && c.kind === 'email')?.n;
  kpis.handle('ada', { facts: [mail('a', 'partner offer'), mail('b', 'outreach offer')] });
  assert.equal(n(), 2);
  kpis.handle('ada', { facts: [mail('x', 'outreach offer'), mail('y', 'partner offer')] });
  assert.equal(n(), 2);
  kpis.handle('ada', { facts: [mail('z', 'outreach offer', { state: 'done', end: '2026-12-31' })] });
  assert.equal(n(), 1);
  assert.equal(kpis.page('ada', 'quarter').sections[0].cards.find((c) => c.shape === 'open').rows[0].more, 'partner offer');
});

test('a fact sent through the hive reaches the writer, never the mail, and only a problem is answered', async (t) => {
  const { HiveManager } = loadTs('src/main/hive.ts');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-kpi-hive-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'ada', name: 'Ada', provider: 'claude', cwd: home });
  await hive.ensureAgent({ id: 'research', name: 'Pete', provider: 'claude', cwd: home, isResearch: true });
  const { kpis } = setup(t);
  hive.onKpi((actor, payload) => kpis.handle(actor, payload));
  let n = 0;
  const drop = (id, msg) => { fs.writeFileSync(path.join(home, 'hive', 'agents', id, 'outbox', `m-${++n}.json`), JSON.stringify({ to: 'kpi', act: 'inform', subject: 'k', body: '', ...msg })); hive.routeOnce(); };
  drop('ada', { kpi: { facts: [sale('1')] }, from: 'god' });
  assert.equal(total(kpis.page('ada', 'quarter')).value, 100, 'the sender is its folder, never what it says');
  assert.equal(hive.inbox('ada').length, 0);
  drop('ada', { kpi: { facts: [sale('2', { on: 'yesterday' })] } });
  assert.equal(hive.inbox('ada')[0].from, 'kpi'); assert.match(hive.inbox('ada')[0].body, /your copy: .*Fact "2"/);
  drop('ada', { in_reply_to: hive.inbox('ada')[0].id });
  drop('research', { kpi: { facts: [sale('3')] } });
  assert.equal(hive.inbox('god').filter((m) => m.from === 'ada').length, 0, 'never mail');
  assert.equal(total(kpis.page(null, 'quarter')).value, 100, 'Research sends none');
});

test('last year can be compared in December too', (t) => {
  const { kpis, s } = setup(t);
  kpis.handle('ada', { facts: [sale('old', { on: '2025-01-03', amount: 5 }), sale('mid', { on: '2025-06-03', amount: 6 }), sale('last', { on: '2026-05-03', amount: 20 })] });
  s.now = new Date(2027, 11, 31, 10).getTime();
  const p = kpis.page('ada', 'last-year');
  assert.deepEqual([p.last, p.span.from, total(p).value, total(p).before], [true, '2026-01-01', 20, 11]);
  assert.equal(total(kpis.page('ada', 'year')), undefined, 'nothing in any of this year\'s bars');
  assert.equal(kpis.page('ada', 'last-month').last, true);
});

test('Compare reads as far back as the period before began, and only what the viewer may see', (t) => {
  const { kpis, s } = setup(t);
  kpis.handle('ada', { facts: [sale('a0', { on: '2025-01-02', amount: 5 }), sale('a1', { on: '2025-11-03', amount: 7 }), sale('a2', { on: '2026-05-03', amount: 20, who: 'Lee' })] });
  kpis.handle('cat', { facts: [sale('c0', { on: '2025-01-03', amount: 1000, who: 'Secret' }), sale('c1', { on: '2026-06-03', amount: 2000, who: 'Secret' })] });
  const own = { id: 'p1', keeper: (id) => id === 'ada', area: () => false };
  const p = kpis.page(null, 'year', own, true);
  assert.deepEqual([total(p).value, total(p).vs.was], [20, 12]); assert.doesNotMatch(JSON.stringify(p), /Secret|\b(1000|2000|1012)\b/);
  assert.equal(total(kpis.page(null, 'year', null, true)).vs.was, 1012);
  assert.equal(kpis.page(null, 'year').compare, undefined); assert.equal(total(kpis.page(null, 'year')).vs, undefined);
  s.now = new Date(2027, 11, 31, 10).getTime();
  assert.deepEqual([total(kpis.page('ada', 'last-year', null, true)).value, total(kpis.page('ada', 'last-year', null, true)).vs.was], [20, 12], 'two years back, in December');
  kpis.hide(total(p).id, true);
  assert.equal(total(kpis.page('ada', 'last-year', null, true)), undefined, 'hidden stays hidden');
  assert.ok(kpis.page('nobody', 'month', null, true).compare, 'a page with nothing on it still says what it would compare');
});

test('a department page is its members together, their other work included, and never more than the viewer may see', (t) => {
  const { kpis, s } = setup(t);
  s.team = { ada: ['sales', 'marketing'], ben: ['finance'], cat: ['sales'], god: [] };
  kpis.handle('ada', { facts: [sale('a1', { amount: 100, who: 'Lee' }), { id: 'l1', kind: 'lead', on: '2026-12-10', who: 'Kim', source: 'work' }], watch: ['sale', 'quote'] });
  kpis.handle('cat', { facts: [sale('c1', { amount: 40, who: 'Bo' })], watch: ['deal'] });
  kpis.handle('ben', { facts: [{ id: 'm1', kind: 'money in', on: '2026-12-10', amount: 70, source: 'work' }] });
  const page = kpis.page(['ada', 'cat'], 'quarter');
  assert.deepEqual(page.sections.map((x) => x.work), ['sales', 'marketing'], 'finance is another department');
  assert.equal(total(page).value, 140); assert.deepEqual([...page.watching].sort(), ['deal', 'quote']);
  assert.equal(total(kpis.page(['ada'], 'quarter')).value, 100); assert.equal(total(kpis.page(['cat'], 'quarter')).value, 40);
  const me = { id: 'p1', keeper: (id) => id === 'cat', area: () => false };
  assert.equal(total(kpis.page(['ada', 'cat'], 'quarter', me)).value, 40);
  assert.equal(kpis.page(['ada'], 'quarter', me).sections.length, 0);
  assert.equal(kpis.page([], 'quarter').sections.length, 0, 'nobody is not everybody');
});
