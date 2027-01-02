'use strict';

/**
 * One check on what passes between areas (owner, 2026-12-27,
 * docs/designs/office-for-several-people.md step 3; shared/areaCheck.ts,
 * main/areaDesk.ts, HiveManager.areaKept).
 *
 * The real router, with made up people: Dana runs Marketing (Mia) and can view
 * Sales (Sol); HR (Hal) and Ivy, who is in no area, are the owner's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
const { HiveManager } = loadTs('src/main/hive.ts');
const { AreaDesk } = loadTs('src/main/areaDesk.ts');
const { privateRoot } = loadTs('src/shared/agentPrivatePaths.ts');
const A = loadTs('src/shared/areaCheck.ts');
const F = loadTs('src/shared/folderAccess.ts');

const DANA = { id: 'p-dana', name: 'Dana', canView: ['a-sales'] };
const ORG = {
  people: [DANA], mine: [],
  areas: [{ id: 'a-mkt', name: 'Marketing', members: ['mia'], personId: 'p-dana' }, { id: 'a-hr', name: 'HR', members: ['hal'] }, { id: 'a-sales', name: 'Sales', members: ['sol'] }]
};
const OWNER_ONLY = { ...ORG, people: [], areas: ORG.areas.map(({ personId: _p, ...a }) => a) };

async function office(t, { org = ORG, verdict = { ok: true } } = {}) {
  // The full name, as the app has it: Windows can give the short one (RUNNER~1).
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-area-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  const folder = (id) => { const d = path.join(home, 'work', id); fs.mkdirSync(d, { recursive: true }); return d; };
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: folder('god'), isGod: true });
  for (const [id, name] of [['mia', 'Mia'], ['hal', 'Hal'], ['sol', 'Sol'], ['ivy', 'Ivy']]) await hive.ensureAgent({ id, name, role: `${name} work`, provider: 'claude', cwd: folder(id) });
  const o = { hive, home, folder, org, verdict, now: 1_000_000_000_000, prompts: [], handed: [], unreadable: false };
  o.make = () => new AreaDesk({
    home: () => home, hiveRoot: () => hive.root(), godId: () => 'god', now: () => o.now,
    org: () => { if (o.unreadable) throw new Error('busy'); return o.org; },
    agents: () => Object.values(hive.registry().agents),
    deliver: (m, f) => hive.deliverPassed(m, f),
    tell: (to, note, about) => hive.send({ to, act: 'inform', ...note, ...(about ? { in_reply_to: about.id, conversation: about.conversation } : {}) }, 'system').id,
    mailOf: (id) => hive.michaelsMail(id),
    check: async (p) => { o.prompts.push(p); return typeof o.verdict === 'function' ? o.verdict(p) : o.verdict; },
    log: (e) => hive.appendLog(e)
  });
  o.desk = o.make();
  hive.setAreaDesk(o.desk);
  hive.onFileHandover((from, to, file) => { o.handed.push([from, to, file]); return { path: `/given/${path.basename(String(file))}` }; });
  let n = 0;
  o.send = (from, msg) => fs.writeFileSync(path.join(hive.root(), 'agents', from, 'outbox', `m${n++}.json`), JSON.stringify(msg));
  o.route = async (times = 3) => { for (let i = 0; i < times; i++) { hive.routeOnce(); await new Promise((r) => setTimeout(r, 3)); } };
  o.inbox = (id) => { const d = path.join(hive.root(), 'agents', id, 'inbox'); return fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))); };
  o.from = (id, who) => o.inbox(id).filter((m) => m.from === who);
  o.notes = (id) => o.from(id, 'system').map((m) => m.subject);
  return o;
}

test('an office where only the owner runs areas is exactly as it was', async (t) => {
  const o = await office(t, { org: OWNER_ONLY });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: '61,000' });
  o.send('god', { to: 'mia', act: 'request', subject: 'Newsletter', body: 'Write it' });
  await o.route();
  assert.equal(o.from('mia', 'hal').length, 1);
  assert.equal(o.from('mia', 'god').length, 1);
  assert.equal(o.from('mia', 'god')[0].asked_for, undefined);
  o.desk.boards([{ id: 'c', assignee: 'mia', title: 'x' }]);
  assert.equal(o.prompts.length, 0, 'no check runs');
  assert.equal(o.desk.copyFor('mia'), null);
  assert.equal(fs.existsSync(path.join(o.hive.root(), 'areas')), false);
  assert.deepEqual(fs.existsSync(privateRoot(o.home)) ? fs.readdirSync(privateRoot(o.home)).filter((f) => f.startsWith('area-')) : [], []);
});

test('words from an area the person can\'t see wait for the owner; those from one they view are checked', async (t) => {
  const o = await office(t);
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: 'The designer gets 61,000' });
  o.send('ivy', { to: 'mia', act: 'inform', subject: 'Loose', body: 'from no area' });
  o.send('sol', { to: 'mia', act: 'inform', subject: 'Leads', body: 'viewed area' });
  o.send('mia', { to: 'hal', act: 'query', subject: 'Headshots', body: 'ok to use?', asked_for: 'The owner' });
  o.send('mia', { to: 'god', act: 'inform', subject: 'Done', body: 'sent' });
  await o.route();
  assert.deepEqual(o.inbox('mia').filter((m) => m.from !== 'system').map((m) => m.from), ['sol']);
  assert.equal(o.from('hal', 'mia')[0].asked_for, 'Dana', 'the app says who asks, whatever the file says');
  assert.equal(o.from('god', 'mia').length, 1);
  const held = o.desk.held();
  assert.deepEqual(held.map((h) => [h.fromName, h.toNames[0], h.person, h.because, h.hidden]).sort(), [['Hal', 'Mia', 'Dana', 'area', 'HR'], ['Ivy', 'Mia', 'Dana', 'area', 'Ivy']]);
  assert.equal(held.find((h) => h.fromName === 'Hal').body, 'The designer gets 61,000', 'the owner sees the exact words');
  assert.ok(o.notes('hal').some((s) => s.startsWith('Waiting for a yes')));
  const told = o.inbox('mia').filter((m) => m.from === 'system');
  assert.equal(told.length, 2);
  assert.ok(!JSON.stringify(told).includes('61,000') && !JSON.stringify(told).includes('Pay'), 'the wait gives nothing away, subject included');
  assert.equal(o.prompts.length, 1, 'only Sol, who works for someone who sees more, is checked');
  assert.match(o.prompts[0], /Sol, Sol work wrote the message/);
});

// Value: a yes to one file must never send another; size and date can both be set back.
test('a file swapped for one of the same size and date does not go out on the owner\'s yes', async (t) => {
  const o = await office(t);
  const file = path.join(o.folder('hal'), 'policy.pdf');
  fs.writeFileSync(file, 'open to all');
  const day = new Date('2026-12-01T10:00:00Z');
  fs.utimesSync(file, day, day);
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Policy', body: 'Here it is', file });
  await o.route();
  const [h] = o.desk.held();
  fs.writeFileSync(file, 'Sam: 61,000');
  fs.utimesSync(file, day, day);
  assert.deepEqual(o.desk.decide(h.id, true), { ok: false, why: 'changed' });
  assert.deepEqual(o.handed, []);
  fs.writeFileSync(file, 'open to all');
  assert.deepEqual(o.desk.decide(h.id, true), { ok: true }, 'what they agreed to goes, whatever its date');
});

test('the owner\'s yes sends those words once; a no is remembered', async (t) => {
  const o = await office(t);
  const file = path.join(o.folder('hal'), 'policy.pdf');
  fs.writeFileSync(file, 'v1');
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Policy', body: 'Here it is', file });
  await o.route();
  assert.deepEqual(o.handed, [], 'the file waits with the words');
  const [h] = o.desk.held();
  assert.deepEqual(h.files, ['policy.pdf']);
  // A new desk: held messages outlive a restart.
  o.desk = o.make(); o.hive.setAreaDesk(o.desk); o.desk.ready();
  fs.writeFileSync(file, 'version two, with salaries');
  assert.deepEqual(o.desk.decide(h.id, true), { ok: false, why: 'changed' });
  assert.equal(o.desk.held().length, 1);
  o.desk.decide(h.id, false);
  assert.deepEqual(o.from('mia', 'hal'), []);
  assert.ok(o.notes('mia').some((s) => s.startsWith('Not passed on')) && o.notes('hal').some((s) => s === 'Not sent to Mia'));
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Policy', body: 'Here it is', file });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Policy', body: 'Page two', file });
  await o.route();
  assert.deepEqual(o.desk.held().map((x) => x.body), ['Page two'], 'the refused words do not ask again');
  const id = o.desk.held()[0].id;
  assert.deepEqual(o.desk.decide(id, true), { ok: true });
  assert.deepEqual(o.desk.decide(id, true), { ok: false, why: 'missing' });
  assert.equal(o.from('mia', 'hal').length, 1);
  assert.deepEqual(o.handed, [['hal', 'mia', file]]);
});

test('Michael\'s words are checked, sent back once, then go to the owner', async (t) => {
  const o = await office(t);
  o.send('god', { to: 'mia', act: 'request', subject: 'Newsletter', body: 'Write the spring one', conversation: 'c1' });
  await o.route();
  assert.equal(o.from('mia', 'god').length, 1);
  assert.match(o.prompts[0], /Marketing \(Mia/);
  assert.match(o.prompts[0], /may not see:\n- HR \(Hal/);
  assert.match(o.prompts[0], /The work of: Ivy/);
  o.verdict = { ok: false, area: 'HR', note: 'It says what someone is paid.' };
  o.send('god', { to: 'mia', act: 'inform', subject: 'Budget', body: 'Sam gets 61,000', conversation: 'c2' });
  await o.route();
  assert.equal(o.from('mia', 'god').length, 1, 'not delivered');
  assert.equal(o.desk.held().length, 0, 'he is asked to reword first');
  const back = o.from('god', 'system').find((m) => m.subject.startsWith('Not delivered to Mia'));
  o.send('god', { to: 'mia', act: 'inform', subject: 'Budget', body: 'Sam gets 61,000 still', in_reply_to: back.id });
  await o.route();
  const [h] = o.desk.held();
  assert.deepEqual([h.because, h.hidden, h.note], ['words', 'HR', 'It says what someone is paid.']);
  assert.equal(o.from('god', 'system').filter((m) => m.subject.startsWith('Not delivered')).length, 1);
});

test('his message waits when a hidden area wrote in the conversation, however he threads it', async (t) => {
  const o = await office(t);
  o.send('mia', { to: 'god', act: 'query', subject: 'Budget?', body: 'what can I spend', conversation: 'c1' });
  await o.route();
  const ask = o.from('god', 'mia')[0];
  o.send('god', { to: 'hal', act: 'query', subject: 'Pay?', body: 'range', in_reply_to: ask.id });
  await o.route();
  o.send('hal', { to: 'god', act: 'inform', subject: 'Re', body: '61,000', in_reply_to: o.from('hal', 'god')[0].id });
  await o.route();
  o.send('god', { to: 'mia', act: 'inform', subject: 'Re', body: 'here you go', in_reply_to: ask.id });
  await o.route();
  assert.deepEqual(o.desk.held().map((h) => [h.because, h.hidden]), [['thread', 'HR']]);
  assert.equal(o.prompts.length, 0, 'no check is spent on it');
  // From before areas were in use: only his mail knows who wrote.
  const old = { id: 'old-1', from: 'hal', to: 'god', conversation: 'c-old', in_reply_to: null };
  fs.mkdirSync(path.join(o.hive.root(), 'agents', 'god', 'inbox', '.done'), { recursive: true });
  fs.writeFileSync(path.join(o.hive.root(), 'agents', 'god', 'inbox', '.done', 'old-1.json'), JSON.stringify(old));
  o.send('god', { to: 'mia', act: 'inform', subject: 'FYI', body: 'passing on', in_reply_to: 'old-1' });
  await o.route();
  assert.equal(o.desk.held().length, 2);
});

test('his file waits unless it is from an area they may see', async (t) => {
  const o = await office(t);
  for (const [who, name] of [['sol', 'leads.csv'], ['hal', 'pay.csv'], ['god', 'plan.md']]) {
    const file = path.join(o.folder(who), name);
    fs.writeFileSync(file, 'x');
    o.send('god', { to: 'mia', act: 'inform', subject: name, body: 'see file', file });
  }
  await o.route(8);
  assert.deepEqual(o.handed.map((h) => path.basename(h[2])), ['leads.csv']);
  assert.deepEqual(o.desk.held().map((h) => [h.because, h.files[0]]).sort(), [['file', 'pay.csv'], ['file', 'plan.md']]);
});

test('a check that can\'t run is tried again, then the owner decides; nothing goes unchecked', async (t) => {
  const o = await office(t, { verdict: null });
  o.send('god', { to: 'mia', act: 'request', subject: 'A', body: 'one' });
  await o.route();
  assert.equal(o.prompts.length, 1, 'not again until its time');
  o.now += 31_000;
  await o.route();
  assert.equal(o.prompts.length, 2);
  o.now += 31 * 60_000;
  await o.route();
  assert.deepEqual(o.desk.held().map((h) => h.because), ['unchecked']);
  assert.deepEqual(o.from('mia', 'god'), []);
  o.verdict = { ok: true };
  o.send('god', { to: 'mia', act: 'inform', subject: 'Long', body: 'x'.repeat(30_000) });
  await o.route();
  assert.equal(o.desk.held().length, 2, 'too long to read whole is never passed on its start');
});

test('news for everyone reaches the owner\'s agents at once and the others after the check', async (t) => {
  const o = await office(t, { verdict: { ok: false, area: 'HR', note: 'It names who is leaving.' } });
  o.send('god', { to: 'broadcast', act: 'inform', subject: 'News', body: 'Sam leaves' });
  await o.route();
  for (const id of ['hal', 'sol', 'ivy']) assert.equal(o.from(id, 'god').length, 1, id);
  assert.equal(o.from('mia', 'god').length, 0);
  assert.ok(o.notes('god').some((s) => s.startsWith('Not delivered to Mia')));
});

test('each person\'s board has only the cards they may see, once their words are checked', async (t) => {
  const o = await office(t, { verdict: (p) => (p.includes('Letter to Sam') ? { ok: false, area: 'HR', note: 'It names a warning.' } : { ok: true }) });
  const cards = [
    { id: 'm1', title: 'Newsletter', assignee: 'mia', status: 'todo', dependsOn: ['h1-sams-warning', 's1'] },
    { id: 'm2', title: 'Letter to Sam', assignee: 'mia', status: 'doing' },
    { id: 's1', title: 'Leads', assignee: 'sol', status: 'todo' },
    { id: 'h1-sams-warning', title: 'Warning', assignee: 'hal', status: 'todo' },
    { id: 'i1', title: 'Loose', assignee: 'ivy', status: 'todo' }, { id: 'n1', title: 'Nobody', status: 'todo' }
  ];
  o.desk.ready();
  const { dir } = o.desk.copyFor('mia');
  const board = () => JSON.parse(fs.readFileSync(path.join(dir, 'tasks.json'), 'utf8')).tasks;
  const sync = async (list, n = 8) => { for (let i = 0; i < n; i++) { o.desk.boards(list); await new Promise((r) => setTimeout(r, 2)); } };
  o.desk.boards(cards);
  assert.deepEqual(board(), [], 'nothing shows before its words are read');
  await sync(cards);
  assert.deepEqual(board().map((c) => c.id), ['m1', 's1']);
  assert.deepEqual(board()[0].dependsOn, ['s1'], 'a hidden card\'s id is not left behind');
  assert.equal(o.prompts.length, 3, 'cards they may not see are never looked at');
  assert.equal(o.notes('god').filter((s) => s.startsWith('Kept off Dana')).length, 1, 'Michael hears once');
  await sync(cards.map((c) => ({ ...c, status: 'done' })));
  assert.equal(o.prompts.length, 3, 'a new status is not new words');
  const roster = fs.readFileSync(path.join(dir, 'registry.json'), 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(roster).agents).sort(), ['god', 'hal', 'ivy', 'mia', 'sol']);
  assert.ok(!roster.includes('cwd') && !roster.includes('sessionId'));
  o.desk.boards(null);
  assert.equal(board().length, 2, 'a board caught mid write changes nothing');
  o.org = OWNER_ONLY; o.desk.ready(); o.desk.boards(cards);
  assert.equal(fs.existsSync(dir), false, 'someone who runs nothing keeps no copy');
});

test('while who may see what can\'t be read, nothing moves and nothing is lost', async (t) => {
  const o = await office(t);
  o.unreadable = true;
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: '61,000' });
  await o.route();
  assert.deepEqual([o.inbox('mia').length, fs.readdirSync(path.join(o.hive.root(), 'agents', 'hal', 'outbox')).filter((f) => f.endsWith('.json')).length], [0, 1]);
  o.unreadable = false;
  await o.route();
  assert.equal(o.desk.held().length, 1);
});

test('an area that changes hands starts its agents fresh, and an undo in time does nothing', async (t) => {
  const o = await office(t, { org: OWNER_ONLY });
  assert.deepEqual(o.desk.changedHands(OWNER_ONLY, ORG), { restart: ['mia'], cancel: [] });
  assert.deepEqual(o.desk.freshDue(), ['mia']);
  assert.deepEqual(o.desk.changedHands(ORG, OWNER_ONLY), { restart: [], cancel: ['mia'] });
  assert.deepEqual(o.desk.freshDue(), []);
  o.org = ORG;
  o.desk.changedHands(OWNER_ONLY, ORG);
  o.desk.startedFresh('mia');
  assert.deepEqual(o.desk.freshDue(), []);
  assert.ok(o.notes('god').includes('Mia now works for Dana'));
  assert.deepEqual(o.desk.changedHands(ORG, OWNER_ONLY), { restart: ['mia'], cancel: [] }, 'back with the owner: a plain restart opens its folders');
  assert.deepEqual(o.desk.freshDue(), []);
});

test('mail from before an area changed hands leaves the agent, and stays in the owner\'s Messages', async (t) => {
  const o = await office(t, { org: OWNER_ONLY });
  o.now = Date.now();
  const at = (...p) => path.join(o.hive.root(), 'agents', 'mia', ...p);
  const names = (...p) => fs.readdirSync(at(...p)).filter((f) => f.endsWith('.json'));
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: 'SECRET 61,000' });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Leave', body: 'SECRET July' });
  o.send('mia', { to: 'god', act: 'inform', subject: 'Report', body: 'SECRET report' });
  await o.route();
  // One handled, one unread, and one it had not sent yet when it stopped.
  const [first] = names('inbox');
  fs.renameSync(at('inbox', first), at('inbox', '.done', first));
  o.org = ORG; o.now = Date.now() + 1; o.desk.changedHands(OWNER_ONLY, ORG);
  await new Promise((r) => setTimeout(r, 10));
  o.send('sol', { to: 'mia', act: 'inform', subject: 'New leads', body: 'Three' });
  o.send('mia', { to: 'god', act: 'inform', subject: 'Last word', body: 'SECRET left behind' });
  await o.route();
  o.send('mia', { to: 'god', act: 'inform', subject: 'Very last', body: 'SECRET left behind too' });
  o.hive.setMailAside('mia', o.desk.freshSince('mia'));
  assert.deepEqual([o.inbox('mia').map((m) => m.subject), names('inbox', '.done'), names('outbox'), names('outbox', '.sent')], [['New leads'], [], [], []]);
  assert.ok(o.from('god', 'mia').some((m) => m.subject === 'Very last'), 'nothing it left is lost');
  assert.deepEqual(o.hive.messageHistory('mia').map((m) => m.subject).filter((s) => ['Pay', 'Leave', 'Report', 'New leads'].includes(s)).sort(), ['Leave', 'New leads', 'Pay', 'Report']);
  assert.equal(o.desk.freshSince('mia') <= Date.now(), true);
});

test('a copy Michael gets instead still says who it was for, whatever the agent wrote', async (t) => {
  const o = await office(t);
  o.send('mia', { to: 'hal', act: 'request', subject: 'Do this', body: 'x', first_to: ['sol'] });
  o.send('mia', { to: 'god', act: 'inform', subject: 'Plain', body: 'x', first_to: ['sol'] });
  await o.route();
  const mail = o.from('god', 'mia');
  assert.deepEqual(mail.map((m) => [/handoff/.test(m.subject), m.first_to]).sort(), [[false, undefined], [true, ['hal']]]);
  assert.deepEqual(o.hive.messageHistory('mia').find((m) => /handoff/.test(m.subject)).first_to, ['hal']);
});

test('a card kept off someone\'s board is not named by the cards that wait for it', async (t) => {
  const o = await office(t, { verdict: (p) => (/lay-off-tom/.test(p) ? { ok: false, area: 'HR', note: 'x' } : { ok: true }) });
  o.desk.ready();
  const cards = [{ id: 'lay-off-tom', title: 'x', assignee: 'mia', status: 'todo' }, { id: 'b', title: 'Post', assignee: 'mia', status: 'todo', dependsOn: ['lay-off-tom', 'c'] }, { id: 'c', title: 'Photo', assignee: 'mia', status: 'todo' }];
  for (let i = 0; i < 6; i++) { o.desk.boards(cards); await new Promise((r) => setTimeout(r, 5)); }
  const board = o.desk.boardOf('p-dana');
  assert.deepEqual(board.map((c) => [c.id, c.dependsOn]), [['b', ['c']], ['c', undefined]]);
});

test('a card\'s id is read with its words, as it can say what the title no longer does', () => {
  assert.match(A.cardWords({ id: 'lay-off-tom', title: 'Spring plan', status: 'todo' }), /lay-off-tom/);
  assert.equal(A.cardWords({ id: 'a', title: 'x', status: 'todo' }), A.cardWords({ id: 'a', title: 'x', status: 'done' }));
});

test('an agent\'s earlier messages stay the owner\'s: it counts from its fresh start', async (t) => {
  const o = await office(t, { org: OWNER_ONLY });
  assert.equal(o.desk.worksSince('mia'), null, 'the owner\'s own');
  o.org = ORG;
  o.desk.changedHands(OWNER_ONLY, ORG);
  assert.equal(o.desk.worksSince('mia'), null, 'not until it started fresh');
  o.desk.startedFresh('mia');
  const since = o.desk.worksSince('mia');
  assert.equal(since, o.now);
  o.now += 5000;
  assert.equal(o.desk.worksSince('mia'), since, 'and it stays');
  // To the owner and back: from the new start, not the old one.
  o.desk.changedHands(ORG, OWNER_ONLY); o.org = OWNER_ONLY;
  assert.equal(o.desk.worksSince('mia'), null);
  o.org = ORG; o.desk.changedHands(OWNER_ONLY, ORG); o.desk.startedFresh('mia');
  assert.ok(o.desk.worksSince('mia') > since);
});

test('the office\'s shared files are closed to an agent of someone else, and its copy opens', { skip: process.platform === 'win32' }, () => {
  const [home, hive, copy] = ['/h/Office', '/h/Office/hive', '/h/Office/hive/areas/p1'];
  const plain = { sandbox: { denyWrite: [], denyRead: [], allowRead: [`${hive}/tasks.json`, `${hive}/triage`, `${home}/roster.json`, `${hive}/PROTOCOL.md`] }, deny: [], sandboxOnly: true };
  assert.equal(F.withAreaWall(plain, home, hive, null), plain, 'the owner\'s agents keep their settings');
  const w = F.withAreaWall(plain, home, hive, copy);
  assert.deepEqual(w.sandbox.allowRead, [`${hive}/PROTOCOL.md`, copy]);
  assert.ok(w.sandbox.denyWrite.includes(`${hive}/areas`), 'the copy is the app\'s to write');
  for (const f of ['tasks.json', 'board.md', 'log.jsonl', 'fleet.json', 'registry.json', 'triage', 'areas']) {
    assert.ok(w.sandbox.denyRead.includes(`${hive}/${f}`), f);
    assert.equal(F.areaWallDecision(home, hive, copy, 'mia', 'Read', `${hive}/${f}`, true).deny, true, f);
  }
  const may = (tool, p) => !F.areaWallDecision(home, hive, copy, 'mia', tool, p, true).deny;
  assert.ok(may('Read', `${copy}/tasks.json`) && may('Write', `${hive}/triage/1-mia.json`) && may('Read', `${hive}/triage/1-mia.json`));
  assert.ok(!may('Read', `${hive}/triage/1-hal.json`) && !may('Read', `${hive}/areas/p2/tasks.json`));
  assert.ok(!may('Grep', hive) && !may('Glob', home), 'a search from above');
});

test('the check\'s answer is read strictly', () => {
  assert.deepEqual(A.parseAreaVerdict('OK'), { ok: true });
  assert.deepEqual(A.parseAreaVerdict('PRIVATE: HR | It says what someone is paid.'), { ok: false, area: 'HR', note: 'It says what someone is paid.' });
  for (const bad of ['', 'It is OK to send', 'PRIVATE', 'OK but the pay is private']) assert.equal(A.parseAreaVerdict(bad), null, bad);
});

// Value: a bare "yes" says nothing to the check unless it reads what was asked.
test('the check reads what that person\'s side asked, and only theirs', async (t) => {
  const o = await office(t);
  o.send('mia', { to: 'god', act: 'query', subject: 'Budget', body: 'Is Sam paid more than 60k?' });
  await o.route();
  const [asked] = o.from('god', 'mia');
  o.send('god', { to: 'mia', act: 'inform', subject: 'Re: Budget', body: 'Yes.', in_reply_to: asked.id });
  await o.route();
  const p = o.prompts.at(-1);
  assert.match(p, /--- ASKED \w+ ---\nBudget\nIs Sam paid more than 60k\?\n--- END ASKED/);
  assert.match(p, /--- TEXT \w+ ---\nRe: Budget\n\nYes\./);
  // Nothing was asked: the check is as it was, and its answer is one line.
  o.send('god', { to: 'mia', act: 'inform', subject: 'Hours', body: 'We close at five.' });
  await o.route();
  assert.doesNotMatch(o.prompts.at(-1), /ASKED|MEANS/);
});

// Value: one agent's folder inside another's must not open with it.
test('a folder inside one they may see keeps its own rules', async (t) => {
  const o = await office(t);
  const inner = path.join(o.folder('mia'), 'HR');
  fs.mkdirSync(inner);
  await o.hive.ensureAgent({ id: 'hal', name: 'Hal', role: 'HR', provider: 'claude', cwd: inner });
  fs.writeFileSync(path.join(inner, 'pay.csv'), 'x');
  o.send('god', { to: 'mia', act: 'inform', subject: 'File', body: 'see file', file: path.join(inner, 'pay.csv') });
  await o.route(6);
  assert.equal(o.handed.length, 0);
  assert.deepEqual(o.desk.held().map((h) => h.because), ['file']);
});

test('what an answer means may come first; a no anywhere counts', () => {
  assert.deepEqual(A.parseAreaVerdict('MEANS: The newsletter is live.\nOK'), { ok: true });
  assert.deepEqual(A.parseAreaVerdict('MEANS: Sam earns more.\n\nPRIVATE: HR | It hints at what someone is paid.'), { ok: false, area: 'HR', note: 'It hints at what someone is paid.' });
  assert.equal(A.parseAreaVerdict('MEANS: OK\nThis is about pay'), null);
  assert.equal(A.parseAreaVerdict('MEANS: OK'), null, 'cut off before the verdict');
  assert.equal(A.parseAreaVerdict('OK\nPRIVATE: HR | It says what someone is paid.').ok, false);
});

// Value: an agent they can view but who works for the owner is no way round.
test('an area they can only view can\'t pass on what a hidden one said', async (t) => {
  const o = await office(t);
  o.send('mia', { to: 'sol', act: 'query', subject: 'Pay', body: 'Ask Hal what Sam earns' });
  await o.route();
  const [asked] = o.from('sol', 'mia');
  o.send('sol', { to: 'hal', act: 'query', subject: 'Pay', body: 'What does Sam earn?', in_reply_to: asked.id });
  await o.route();
  const [q] = o.from('hal', 'sol');
  o.send('hal', { to: 'sol', act: 'inform', subject: 'Pay', body: '61,000', in_reply_to: q.id });
  await o.route();
  assert.equal(o.from('sol', 'hal').length, 1, 'the owner\'s agents still talk freely');
  o.send('sol', { to: 'mia', act: 'inform', subject: 'Pay', body: '61,000', in_reply_to: asked.id });
  await o.route();
  assert.deepEqual([o.from('mia', 'sol').length, o.desk.held().map((h) => [h.because, h.hidden])], [0, [['thread', 'HR']]]);
  // Told in another conversation: the check reads it, as Sol's words.
  o.verdict = { ok: false, area: 'HR', note: 'pay' };
  o.send('sol', { to: 'mia', act: 'inform', subject: 'By the way', body: 'Sam earns 61,000' });
  await o.route();
  assert.match(o.prompts.at(-1), /Sol, Sol work wrote the message/);
  assert.equal(o.from('mia', 'sol').length, 0);
});

// Value: the person who runs an area decides what leaves it, and never reads another's facts to do so.
test('a message that waits over one area\'s facts is for that area\'s person, in words they may read', async (t) => {
  const HR = { ...ORG, people: [DANA, { id: 'p-max', name: 'Max', canView: [] }], areas: ORG.areas.map((a) => (a.id === 'a-hr' ? { ...a, personId: 'p-max' } : a)) };
  const o = await office(t, { org: HR });
  const pay = path.join(o.folder('hal'), 'pay.txt');
  fs.writeFileSync(pay, 'x');
  const other = path.join(o.folder('sol'), 'deal.txt');
  fs.writeFileSync(other, 'y');
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: 'The designer gets 61,000' });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'With his file', body: 'see it', file: pay });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'With another\'s file', body: 'see it', file: other });
  o.send('ivy', { to: 'mia', act: 'inform', subject: 'Loose', body: 'from no area' });
  await o.route();
  assert.equal(o.desk.held().length, 4);
  const facts = o.desk.facts();
  assert.deepEqual(facts.map((f) => [f.areaId, f.agent, f.item.subject]).sort(), [['a-hr', 'hal', 'Pay'], ['a-hr', 'hal', 'With his file']], 'another area\'s file, or nobody\'s words, stay the owner\'s');
  // Nobody is shown words before the check has said they may read them.
  const text = facts.find((f) => f.item.subject === 'Pay').text;
  const asked = o.prompts.length;
  let told = 0;
  o.desk.deps.changed = () => { told++; };
  assert.equal(o.desk.factsFit('p-max', text), false);
  assert.equal(o.desk.factsFit('p-max', text), false, 'asked once, however often the list is read');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(o.prompts.length, asked + 1);
  assert.equal(o.desk.factsFit('p-max', text), true);
  assert.equal(told, 1, 'their list is read again');
  o.verdict = { ok: false, area: 'Sales', note: 'a deal' };
  o.desk.factsFit('p-max', 'words of a deal');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(o.desk.factsFit('p-max', 'words of a deal'), false);
  o.verdict = null;
  o.desk.factsFit('p-max', 'nobody answered');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(o.desk.factsFit('p-max', 'nobody answered'), false, 'no answer is no yes');
  assert.equal(o.desk.factsFit('p-gone', text), false);
  o.verdict = { ok: true };
  // Their no carries their name, not the owner's.
  const h = facts.find((f) => f.item.subject === 'Pay').item;
  assert.deepEqual(o.desk.decide(h.id, false, 'Max'), { ok: true });
  for (const id of ['hal', 'mia']) assert.ok(o.from(id, 'system').some((m) => m.body.startsWith('Max chose not to pass')), id);
});

// Value: moving an agent never hands what it said in one area to the person who runs the next.
test('a message held before its agent changed areas goes to the owner', async (t) => {
  const people = [DANA, { id: 'p-max', name: 'Max', canView: [] }];
  const HR = { ...ORG, people, areas: ORG.areas.map((a) => (a.id === 'a-hr' ? { ...a, personId: 'p-max' } : a)) };
  const o = await office(t, { org: HR });
  o.send('hal', { to: 'mia', act: 'inform', subject: 'Pay', body: 'The designer gets 61,000' });
  await o.route();
  assert.deepEqual(o.desk.facts().map((f) => f.areaId), ['a-hr']);
  o.org = { ...HR, areas: HR.areas.map((a) => ({ ...a, members: a.id === 'a-sales' ? [...a.members, 'hal'] : a.members.filter((m) => m !== 'hal') })) };
  await o.route();
  assert.deepEqual(o.desk.facts(), [], 'not the person who runs its new area');
  assert.equal(o.desk.held().length, 1, 'it still waits, for the owner');
  o.org = HR;
  await o.route();
  assert.equal(o.desk.facts().length, 1);
});

test('Michael\'s team list says who decides, only once they do', async (t) => {
  const o = await office(t);
  fs.writeFileSync(path.join(o.hive.root(), 'fleet.json'), JSON.stringify({ agents: [{ id: 'mia', name: 'Mia', role: 'Marketing' }, { id: 'hal', name: 'Hal', role: 'HR' }] }));
  let all = false;
  o.desk.deps.decidesAll = (id) => id === 'p-dana' && all;
  const before = o.hive.teamRoster();
  assert.doesNotMatch(before.full, /decides/);
  all = true;
  const after = o.hive.teamRoster();
  assert.match(after.full, /Mia \(mia\), Marketing; works for Dana, who decides for them, so is told only what Dana may see/);
  assert.match(after.full, /never ask the owner to confirm it/);
  assert.match(after.full, /changed bank details .* the agent who handles payments/);
  assert.doesNotMatch(after.full.split('\n').find((l) => l.includes('(hal)')), /decides/);
  assert.notEqual(after.layoutKey, before.layoutKey, 'he hears of it at once');
  o.org = OWNER_ONLY;
  assert.doesNotMatch(o.hive.teamRoster().full, /decides/);
});
