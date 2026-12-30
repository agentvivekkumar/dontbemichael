'use strict';
/** The office on an employee's computer: what its own screens call is answered
 *  from what the office sent (src/renderer/src/staff/bridge.ts; docs/designs/
 *  office-for-several-people.md, step 12). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const kept = new Map();
const sent = [];
let reply = { ok: true };
globalThis.window = globalThis;
globalThis.document = { addEventListener: () => undefined };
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
