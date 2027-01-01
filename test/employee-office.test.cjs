'use strict';
/** The office on an employee's computer: what its own screens call is answered
 *  from what the office sent (src/renderer/src/staff/bridge.ts; docs/designs/
 *  office-for-several-people.md, steps 12 and 13). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const kept = new Map();
const sent = [];
let reply = { ok: true };
globalThis.window = globalThis;
const heard = new Map();
globalThis.document = { addEventListener: () => undefined };
globalThis.addEventListener = (e, f) => heard.set(e, f);
Object.defineProperty(globalThis, 'navigator', { value: { platform: 'MacIntel' }, configurable: true });
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
globalThis.staff = { ask: async (act, args) => { sent.push([act, args]); return reply; }, get: async () => reply };
const E = loadTs('src/renderer/src/shell/employee.ts');
const B = loadTs('src/renderer/src/staff/bridge.ts');
const cth = globalThis.cth;

const ASK = { at: 3, q: 'Which photo?', askedAt: '2026-01-01', raisedBy: 'mia', options: [{ label: 'Tulips' }, { label: 'Greenhouse' }] };
const CARD = { id: 't-1', title: 'Newsletter', about: 'The spring one', agent: 'mia', status: 'blocked', waitingOn: null, result: null, at: '', createdAt: '2026-01-01', priority: 3, dependsOn: [], asks: [ASK] };
const NEED = { id: 't-1#3', kind: 'question', agent: 'mia', at: 1, about: 'Newsletter', question: { q: ASK.q, options: ['Tulips', 'Greenhouse'], mark: 'm'.repeat(24) }, choices: [] };
const MAIL = { id: 'm-1', kind: 'email', agent: 'mia', at: 1, about: 'Spring', item: { id: 'm-1', agentId: 'mia' }, choices: ['approve'] };
const TURN = { id: 'pa-1', at: 1, text: 'When does it go out?', state: 'answered', replies: [{ at: 2, text: 'Monday.' }], canAskOwner: false };
const show = (more = {}) => E.setEmployeeOffice({ view: { me: { business: 'Garden', michael: 'Michael', runs: true, mayAsk: true }, areas: [], agents: [], cards: [CARD], needs: [NEED, MAIL], turns: [TURN], ...more } });
const words = (id) => E.refusalWords(id, 'plain', (k) => k);
test.beforeEach(() => { sent.length = 0; reply = { ok: true }; show(); });

test('a call the page does not know does nothing, and never throws', async () => {
  assert.equal(typeof cth.onAnythingAtAll(() => undefined), 'function');
  assert.equal(await cth.deleteEverything('x'), null);
  assert.equal(cth.somethingSync(), null);
  assert.deepEqual(await cth.hiveMoveTask('t-1', 'done'), { ok: false });
  assert.deepEqual(await cth.hiveCloseTask('t-1'), { ok: false });
  assert.deepEqual(sent, []);
});

test('the board and the approvals are only what the office sent', async () => {
  const { tasks } = await cth.hiveTasks();
  assert.deepEqual(tasks.map((x) => [x.id, x.assignee, x.humanQA.length]), [['t-1', 'mia', 1]]);
  assert.equal('at' in tasks[0].humanQA[0], false);
  assert.deepEqual(await cth.listMailProposals(), [MAIL.item]);
  assert.deepEqual(await cth.listGitHubHeld(), []);
  E.setEmployeeOffice({ view: null });
  assert.deepEqual((await cth.hiveTasks()).tasks, []);
  assert.deepEqual(await cth.listMailProposals(), []);
});

test('an answer goes to the question they read, with the place it has at the office', async () => {
  const { at: _at, ...q } = ASK;
  assert.deepEqual(await cth.hivePatchTask('t-1', { humanQA: [{ ...q, a: 'Neither' }] }, 0), { ok: true, landed: true });
  assert.deepEqual(sent.pop(), ['answer', { id: 't-1#3', mark: NEED.question.mark, text: 'Neither' }]);
  await cth.hivePatchTask('t-1', { humanQA: [{ ...q, a: 'Picked: Greenhouse. Note: the wide one', picked: 1 }] }, 0);
  assert.deepEqual(sent.pop(), ['answer', { id: 't-1#3', mark: NEED.question.mark, text: 'the wide one', picked: 1 }]);
  await cth.hivePatchTask('t-1', { humanQA: [{ ...q, a: 'Greenhouse', picked: 1 }] }, 0);
  assert.deepEqual(sent.pop()[1].picked, 1);
});

test('a question that changed or went away meanwhile is not answered', async () => {
  const { at: _at, ...q } = ASK;
  for (const said of [{ ...q, q: 'Which file?', a: 'x' }, { ...q, options: [{ label: 'Other' }], a: 'x', picked: 0 }]) {
    assert.equal((await cth.hivePatchTask('t-1', { humanQA: [said] }, 0)).ok, false);
  }
  show({ needs: [] });
  assert.equal((await cth.hivePatchTask('t-1', { humanQA: [{ ...q, a: 'x' }] }, 0)).ok, false);
  assert.deepEqual(sent, []);
  assert.equal(words('t-1'), 'staff.needFailed.gone');
});

test('a decision says which one and why it was refused', async () => {
  await cth.decideMailProposal('m-1', 'approve', { subject: 'New' });
  assert.deepEqual(sent.pop(), ['decide', { kind: 'email', id: 'm-1', choice: 'approve', subject: 'New' }]);
  reply = { ok: false, why: 'money' };
  assert.equal((await cth.decideMailProposal('m-1', 'approve', {})).ok, false);
  assert.equal(words('m-1'), 'staff.needFailed.money');
  sent.length = 0;
  assert.equal((await cth.decideMailProposal('m-1', 'always', {})).ok, false, 'Always allow is the owner\'s');
  assert.deepEqual(sent, []);
});

test('the conversation reads as Michael\'s own, and a reply is unread once', async () => {
  let dock = await cth.ownerConversation();
  assert.deepEqual(dock.items.map((i) => [i.kind, i.text]), [['owner', TURN.text], ['michael', 'Monday.']]);
  assert.equal(dock.unread, 1);
  await cth.ownerRead(['pa-1']);
  dock = await cth.ownerConversation();
  assert.equal(dock.unread, 0);
  show({ turns: [{ ...TURN, replies: [...TURN.replies, { at: 3, text: 'At nine.' }] }] });
  assert.equal((await cth.ownerConversation()).unread, 1);
});

test('a chosen file is held here until it is sent', () => {
  const file = { name: 'hours.txt', size: 3 };
  const held = E.holdFile(file);
  assert.equal(held.name, 'hours.txt');
  assert.equal(E.heldFile(held.path), file);
  E.dropFiles([held.path]);
  assert.equal(E.heldFile(held.path), undefined);
  assert.equal(typeof B.officeChanged, 'function');
});

test('a file opens by whose folder it is in, as the office\'s own file tab takes it', async () => {
  const id = E.officeFileId({ agent: 'mia', path: 'drafts/roses.md' });
  assert.deepEqual(E.officeFile(id), { agent: 'mia', path: 'drafts/roses.md' });
  assert.equal(E.officeFile('/Users/x/roses.md'), null);
  reply = { ok: true, file: { ok: true, kind: 'markdown', text: '# Roses', cut: true } };
  assert.deepEqual(await cth.readAskFile(id), { ok: true, place: 'mia', folder: ['drafts'], text: '# Roses', size: 7, cut: true, kind: 'markdown' });
  assert.deepEqual(sent.pop(), ['file', { agent: 'mia', path: 'drafts/roses.md' }]);
  reply = { ok: true, file: { ok: true, kind: 'text', text: 'a,b', cut: false } };
  assert.equal((await cth.readAskFile(E.officeFileId({ agent: 'mia', path: 'a.csv' }))).kind, 'csv');
  reply = { ok: true, file: { ok: true, kind: 'image', data: 'AQI=', type: 'image/png' } };
  assert.deepEqual((await cth.readAskFile(E.officeFileId({ agent: 'mia', path: 'a.png' }))).bytes, [1, 2]);
  for (const [why, error] of [['gone', 'not found'], ['tooBig', 'too large'], ['kind', 'unreadable']]) {
    reply = { ok: true, file: { ok: false, why } };
    assert.deepEqual(await cth.readAskFile(id), { ok: false, error });
  }
  reply = { ok: false, why: 'no' };
  assert.equal((await cth.readAskFile(id)).ok, false);
  sent.length = 0;
  assert.deepEqual(await cth.readAskFile('/etc/hosts'), { ok: false, error: 'not found' });
  assert.deepEqual(sent, [], 'a place on this computer is never asked for');
});

test('a file named on a card is a tab only where the office says it is theirs', async () => {
  reply = { ok: true, found: [{ agent: 'mia', path: 'post.md' }, null] };
  assert.deepEqual(await cth.askFiles(['post.md', 'ty/servers.md'], { raisedBy: 'mia' }), [
    { verdict: 'open', tab: true, path: 'mia:/post.md' }, { verdict: 'missing', tab: false, path: 'ty/servers.md' }]);
  assert.deepEqual(sent.pop(), ['find', { paths: ['post.md', 'ty/servers.md'], first: ['mia'] }]);
  reply = { ok: false, why: 'away' };
  assert.deepEqual((await cth.askFiles(['post.md'], {})).map((x) => x.verdict), ['missing']);
});

test('messages come again only when something is new, and stay on a mark alone', async () => {
  reply = { ok: true, mark: 'a', messages: [{ id: '1' }] };
  assert.deepEqual(await cth.hiveHistory('mia'), [{ id: '1' }]);
  reply = { ok: true, mark: 'a' };
  assert.deepEqual(await cth.hiveHistory('mia'), [{ id: '1' }]);
  assert.deepEqual(sent.pop(), ['messages', { agent: 'mia', mark: 'a' }]);
  assert.deepEqual(await cth.hiveHistory('max'), [], 'never another agent\'s');
  reply = { ok: false, why: 'no' };
  await assert.rejects(cth.hiveHistory('mia'));
});

test('Pulse keeps the last figures while the office is away, each period its own', async () => {
  const week = { available: true };
  reply = { ok: true, pulse: week };
  assert.equal(await cth.pulseSnapshot('this-week', false), week);
  reply = { ok: false, why: 'away' };
  assert.equal(await cth.pulseSnapshot('this-week', false), week);
  await assert.rejects(cth.pulseSnapshot('today', false));
});

test('KPIs keep the last numbers while the office is away, each page its own', async () => {
  const page = { period: 'quarter', sections: [] };
  reply = { ok: true, kpis: page };
  assert.equal(await cth.kpiPage(['mia'], 'quarter'), page);
  assert.deepEqual(sent.pop(), ['kpis', { who: ['mia'], period: 'quarter' }]);
  reply = { ok: false, why: 'away' };
  await assert.rejects(cth.kpiPage(null, 'quarter'));
  assert.equal(await cth.kpiPage(['mia'], 'quarter'), page);
  await assert.rejects(cth.kpiPage(['mia'], 'quarter', true), 'one without Compare is never shown as compared');
  assert.deepEqual(sent.pop(), ['kpis', { who: ['mia'], period: 'quarter', compare: true }]);
  await assert.rejects(cth.kpiHide('sales:sale:total', true));
  reply = { ok: true, asked: 2 };
  assert.equal(await cth.kpiUpdate(null), 2);
  assert.deepEqual(sent.pop(), ['kpiUpdate', {}]);
});

test('the schedule is the jobs the office sent, told of every change', async () => {
  show({ jobs: [{ id: 'j-1', label: 'Newsletter', to: 'mia' }] });
  assert.deepEqual((await cth.listMissions()).map((j) => j.id), ['j-1']);
  let told = 0;
  const off = cth.onMissionsUpdated(() => { told++; });
  B.officeChanged(); off(); B.officeChanged();
  assert.equal(told, 1);
  E.setEmployeeOffice({ view: null });
  assert.deepEqual(await cth.listMissions(), []);
});

test('an open file is read again when the window comes to the front, not while the office is away', async () => {
  const seen = [];
  const off = cth.onAskFileChanged((id) => seen.push(id));
  await cth.watchAskFile('mia:/post.md');
  E.setEmployeeOffice({ state: { status: 'away' } });
  heard.get('focus')();
  assert.deepEqual(seen, []);
  E.setEmployeeOffice({ state: { status: 'in' } });
  assert.deepEqual(seen, ['mia:/post.md'], 'and once when the office is back');
  heard.get('focus')();
  await cth.unwatchAskFile('mia:/post.md');
  heard.get('focus')(); off();
  assert.equal(seen.length, 2);
});

test('an employee gets Messages only where they run the area, and never notes or working text', () => {
  const view = { areas: [{ id: 'm', runs: true }, { id: 's', runs: false }], agents: [{ id: 'mia', areaId: 'm' }, { id: 'sol', areaId: 's' }] };
  assert.equal(E.runsAgent(view, 'mia'), true);
  assert.equal(E.runsAgent(view, 'sol'), false);
  assert.equal(E.runsAgent(view, 'ty'), false);
  assert.equal(E.runsAgent(null, 'mia'), false);
  const tabs = require('node:fs').readFileSync('src/renderer/src/components/SidebarTabs.tsx', 'utf8').match(/export const employeeTabs = [^\n]+/)[0];
  assert.match(tabs, /runs \? \['messages' as const\] : \[\]/);
  assert.doesNotMatch(tabs, /memory|terminal/);
});

test('a word between backticks on a card never asks the page for more than it has', async () => {
  assert.deepEqual(await cth.askFileNames(['spring newsletter']), {});
  assert.deepEqual(sent, []);
});

test('settings, hiring, an agent\'s job and its folder are words, not buttons', (t) => {
  const Module = require('node:module');
  const path = require('node:path');
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (req, ...rest) { return req === '@/shell/employee' ? path.join(__dirname, '../src/renderer/src/shell/employee.ts') : req === '@/store/store' ? 'stub:store' : req.startsWith('@/') ? 'stub:parts' : resolve.call(this, req, ...rest); };
  t.after(() => { Module._resolveFilename = resolve; });
  const team = { agents: [{ id: 'mia', name: 'Mia' }], restorableAgents: [], archivedAgents: [] };
  require.cache['stub:parts'] = { id: 'stub:parts', filename: 'stub:parts', loaded: true, exports: new Proxy({}, { get: () => () => null }) };
  require.cache['stub:store'] = { id: 'stub:store', filename: 'stub:store', loaded: true, exports: { useStore: Object.assign((f) => f(team), { getState: () => team }) } };
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { MarkdownPreview } = loadTs('src/renderer/src/markdown/MarkdownPreview.tsx');
  const html = (source, more = {}) => renderToStaticMarkup(createElement(MarkdownPreview, { source, variant: 'card', placeLinks: true, ...more }));
  for (const to of ['settings/connections', 'hire', 'member/mia/job']) assert.doesNotMatch(html(`[Go](dbm:${to})`), /<button/, to);
  assert.match(html('[Go](dbm:member/mia/access)'), /<button/);
  assert.doesNotMatch(html("It is in Mia's folder.", { folderTeam: [{ id: 'mia', name: 'Mia' }] }), /<button/);
  assert.match(html('[my bank.com](https://evil.example/q) and [https://bank.example](https://evil.example/q)', { variant: 'document' }), /\(evil\.example\)/);
});

test('what would run on their computer is not saved', () => {
  const { wouldRun } = loadTs('src/main/fromElsewhere.ts');
  for (const n of ['a.msixbundle', 'a.search-ms', 'a.wsb', 'a.pyz', 'a.ftploc', 'a.sparseimage', 'a.AppImage', 'a.deb', 'a.exe.']) assert.equal(wouldRun(n), true, n);
  for (const n of ['a.md', 'a.csv', 'a.pdf', 'a.docx', 'a.png']) assert.equal(wouldRun(n), false, n);
});

test('quotes and lists thousands deep are plain text, and ordinary ones are not', () => {
  const { chipPaths, tooDeep } = loadTs('src/renderer/src/markdown/chipPaths.ts');
  for (const n of [100, 2000, 200000]) for (const mark of ['>', '> ', '- ', '1. ']) {
    assert.equal(tooDeep(`Hello\n${mark.repeat(n)}hi`), true, `${mark}${n}`);
    assert.deepEqual(chipPaths(mark.repeat(n) + '`/a/b.md`'), []);
  }
  for (const text of ['> > > quoted three times', '- a\n  - b\n    - c', '-'.repeat(300), '* * *', '='.repeat(500), '1. one\n2. two']) assert.equal(tooDeep(text), false, text);
});

test('Report a problem is asked of this computer, never of the office', async () => {
  globalThis.staff.report = async () => ({ ok: true });
  assert.deepEqual(await cth.reportProblem(), { ok: true });
  assert.deepEqual(sent, []);
});

test('a department\'s own facts, and an email a card passes on, are decided and opened through the office', async () => {
  const HELD = { id: 'h-1', fromName: 'Mia', person: 'Lee', subject: 'Budget', body: '$240', toNames: ['Wes'], files: [] };
  const ASKED = { id: 'pa-9', person: 'Lee', question: 'Budget?', answer: '$240', from: [] };
  show({ needs: [{ id: 'h-1', kind: 'areaHeld', agent: 'mia', at: 1, about: '', item: HELD, choices: [] }, { id: 'pa-9', kind: 'personAsk', agent: '', at: 1, about: '', item: ASKED, choices: [] }] });
  assert.deepEqual([await cth.areaHeld(), await cth.personAsksHeld()], [[HELD], [ASKED]]);
  assert.deepEqual(await cth.areaHeldDecide('h-1', true), { ok: true });
  assert.deepEqual(sent.pop(), ['decide', { kind: 'areaHeld', id: 'h-1', choice: 'approve' }]);
  for (const how of ['reject', 'always']) { await cth.personAskAnswer('pa-9', how); assert.equal(sent.pop()[1].choice, 'decline', 'Always allow is the owner\'s'); }
  reply = { ok: false, why: 'gone' };
  assert.deepEqual(await cth.areaHeldDecide('h-1', true), { ok: false, why: 'missing' });
  // The card's own link, as the office writes it (main/doorDesk.ts passedRefFor).
  const { emailHref } = loadTs('src/shared/emailLink.ts');
  const href = emailHref({ mailbox: 'passed-on', messageId: '<mp-20270101.a-b.2@passed-on.office>' });
  reply = { ok: true, email: { subject: 'Plan' } };
  sent.length = 0;
  assert.deepEqual(await cth.mailOriginal(href), { ok: true, email: { subject: 'Plan' }, gmailUrl: null });
  assert.deepEqual(sent, [['passedOn', { id: 'mp-20270101.a-b', index: 2 }]]);
  sent.length = 0;
  assert.equal((await cth.mailOriginal(emailHref({ mailbox: 'hello', messageId: '<a@b.example>' }))).ok, false, 'no other email opens');
  assert.equal((await cth.mailOpenAttachment(emailHref({ mailbox: 'hello', messageId: '<a@b.example>' }), 0)).ok, false);
  assert.deepEqual(sent, []);
  reply = { ok: false, why: 'runs' };
  assert.equal((await cth.mailOpenAttachment(href, 0)).reason, 'kind');
});
