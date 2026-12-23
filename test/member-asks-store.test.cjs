'use strict';

/**
 * A member's held asks (docs/designs/member-asks-to-run.md, owner 2026-12-21):
 * hold, decide, run once, give back, recheck, expiry, and a member let go.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { MemberAskStore } = loadTs('src/main/memberAsks.ts');

function store(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asks-'));
  let now = 1_000_000;
  const told = [];
  const counts = [];
  const filed = [];
  let changed = 0;
  const s = new MemberAskStore({
    path: path.join(dir, 'member-asks.json'),
    tell: (to, msg, fromOwner) => told.push({ to, ...msg, fromOwner }),
    changed: () => { changed++; },
    filed: (a) => filed.push(a),
    count: (agentId, tool, outcome) => counts.push(outcome),
    now: () => now,
    ...extra
  });
  return { s, told, counts, filed, dir, tick: (ms) => { now += ms; }, changes: () => changed };
}

const lost = [{ kind: 'unsaved', where: '/IT/site' }];
const call = (agentId, tool, input, cwd, losses = lost, useId) => ({ agentId, tool, input, cwd, losses, useId });

const reset = { command: 'cd /IT/site && git reset -q --hard abc', description: 'Hard reset the site' };

test('an ask is held on one card; the same ask again shares it', () => {
  // Value: protects=one card per distinct ask, filed with Claude's words and the folder; fails_when=a repeat files a second card or the folder is lost; why_new=new store; seam=none; no_claim=none beyond protects
  const { s, filed, counts } = store();
  const v1 = s.answer(call('nick', 'Bash', reset, '/IT'));
  assert.equal(v1.kind, 'held');
  assert.equal(v1.fresh, true);
  assert.equal(v1.ask.says, 'Hard reset the site');
  assert.deepEqual(v1.ask.losses, lost);
  const v2 = s.answer(call('nick', 'Bash', { ...reset, description: 'Reset again' }, '/IT'));
  assert.equal(v2.kind, 'held');
  assert.equal(v2.fresh, false);
  assert.equal(s.waiting().length, 1);
  assert.equal(filed.length, 1);
  assert.deepEqual(counts, ['asked']);
});

test('Allow lets the exact call run once, then it asks again', () => {
  // Value: protects=an approval is spent on the first matching rerun; fails_when=it runs twice or never; why_new=no tool_use_id, spent at once; seam=none; no_claim=none beyond protects
  const { s, told } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  assert.equal(s.decide(ask.id, 'allow'), true);
  assert.equal(s.decide(ask.id, 'allow'), false, 'a second click is refused');
  assert.equal(told[0].fromOwner, true);
  assert.match(told[0].body, /git reset -q --hard abc$/);
  assert.equal(s.answer(call('nick', 'Bash', { ...reset, description: 'x' }, '/IT')).kind, 'allow');
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT')).kind, 'held');
  assert.equal(s.answer(call('pam', 'Bash', reset, '/IT')).kind, 'held', 'another member is never covered');
});

test('Don\'t allow, with or without words, reaches the member from the owner', () => {
  // Value: protects=a no and the owner's words reach the member as an ordinary message; fails_when=words are lost or the call later runs; why_new=new store; seam=none; no_claim=none beyond protects
  const { s, told } = store();
  const { ask } = s.answer(call('nick', 'Write', { file_path: '/desk/x.md', content: 'hi' }, '/desk'));
  assert.equal(s.decide(ask.id, 'deny', 'Put it in the shared folder'), true);
  assert.equal(told[0].act, 'request');
  assert.match(told[0].body, /"Put it in the shared folder"/);
  const again = s.answer(call('nick', 'Write', { file_path: '/desk/x.md', content: 'hi' }, '/desk'));
  assert.equal(again.kind, 'held');
  assert.equal(again.fresh, true, 'a declined call asks again on a new card');
});

test('a waiting or unused ask lapses after a day and the member is told', () => {
  // Value: protects=no stale approval runs later and members hear of a lapse; fails_when=expiry is skipped; why_new=new store; seam=none; no_claim=clock mocked
  const { s, told, tick } = store();
  const a = s.answer(call('nick', 'Bash', reset, '/IT')).ask;
  const b = s.answer(call('nick', 'Bash', { command: 'git checkout --theirs .' }, '/IT')).ask;
  s.decide(b.id, 'allow');
  tick(25 * 60 * 60 * 1000);
  s.sweep();
  assert.equal(s.waiting().length, 0);
  assert.equal(s.answer(call('nick', 'Bash', { command: 'git checkout --theirs .' }, '/IT')).kind, 'held');
  const subjects = told.map((t) => t.subject);
  assert.ok(subjects.includes('Ask lapsed'));
  assert.ok(subjects.includes('Allowed once, lapsed'));
  assert.equal(told.filter((t) => t.subject.includes('lapsed')).every((t) => t.fromOwner === false), true);
  void a;
});

test('a reworded rerun says a similar command was allowed', () => {
  // Value: protects=the owner sees an approval was not used as sent; fails_when=the similar note is missing; why_new=2a; seam=none; no_claim=none beyond protects
  const { s } = store();
  const first = s.answer(call('nick', 'Bash', { command: 'git reset --hard abc' }, '/IT')).ask;
  s.decide(first.id, 'allow');
  const second = s.answer(call('nick', 'Bash', { command: 'git reset -q --hard abc' }, '/IT')).ask;
  assert.equal(second.similar.command, 'git reset --hard abc');
});

test('the plain words fill a waiting card only', () => {
  // Value: protects=D1 line reaches the card; fails_when=a decided card is rewritten; why_new=new store; seam=none; no_claim=none beyond protects
  const { s } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  s.setWords(ask.id, 'Throws away unsaved changes in the website copy');
  assert.equal(s.waiting()[0].plain, 'Throws away unsaved changes in the website copy');
});

test('a member let go takes its asks and cards with it', () => {
  // Value: protects=a later hire with the same id inherits nothing; fails_when=cards or a yes survive the member; why_new=2a; seam=none; no_claim=none beyond protects
  const { s } = store();
  const a = s.answer(call('nick', 'Bash', reset, '/IT')).ask;
  s.decide(a.id, 'allow');
  s.answer(call('nick', 'Bash', { command: 'git checkout x' }, '/IT'));
  s.answer(call('pam', 'Bash', { command: 'git checkout x' }, '/P'));
  s.dropMember('nick');
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT')).kind, 'held', 'the yes is gone too');
  s.dropMember('nick');
  assert.deepEqual(s.waiting().map((x) => x.agentId), ['pam']);
});

test('the store is the app\'s file, 0600, and survives a restart', () => {
  // Value: protects=an approval survives an app restart and agents cannot read the file; fails_when=mode or reload breaks; why_new=new file; seam=none; no_claim=Windows file modes
  const { s, dir } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  s.decide(ask.id, 'allow');
  const file = path.join(dir, 'member-asks.json');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const again = new MemberAskStore({ path: file, tell: () => {}, changed: () => {}, now: () => 1_000_001 });
  assert.equal(again.answer(call('nick', 'Bash', reset, '/IT')).kind, 'allow');
});

test('a store that cannot be saved throws, so the hook refuses', () => {
  // Value: protects=fail closed, never an allow by accident; fails_when=a failed save is swallowed and the call runs; why_new=new store; seam=none; no_claim=none beyond protects
  const { s } = store({ path: path.join(os.tmpdir(), 'no-such-dir-asks', 'x', 'member-asks.json') });
  assert.throws(() => s.answer(call('nick', 'Bash', reset, '/IT')));
});

test('an answer that cannot be saved changes nothing, and the owner can answer again', { skip: process.platform === 'win32' }, () => {
  // Value: protects=no approval is live unless it was saved and the owner saw it work; fails_when=a failed save leaves the yes in force, or the card is gone with the member never told; why_new=0.7.0 ship review (coverage audit); seam=none; no_claim=a disk that fails between the write and the rename
  const { s, told, dir } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  fs.chmodSync(dir, 0o500);
  try {
    assert.throws(() => s.decide(ask.id, 'allow'));
    assert.throws(() => s.decide(ask.id, 'deny', 'Not today'));
  } finally { fs.chmodSync(dir, 0o700); }
  assert.equal(told.length, 0);
  assert.equal(s.waiting().length, 1, 'the card still waits');
  assert.equal(s.waiting()[0].note, undefined);
  assert.equal(s.answer(call('nick', 'Bash', { command: 'git reset --hard other' }, '/IT')).kind, 'held');
  assert.equal(s.decide(ask.id, 'deny', 'Not today'), true);
  assert.match(told[0].body, /Not today/);
});

test('a yes is used up by a call that ran, and given back when another check refused it', () => {
  // Value: protects=the owner never says yes twice for one run; fails_when=a refusal by the owner's own hook spends the yes, or a call that ran leaves it live; why_new=E8; seam=none; no_claim=engines that send no batch end
  const { s } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  s.decide(ask.id, 'allow');
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT', lost, 'u1')).kind, 'allow');
  assert.equal(s.hasPassed(call('nick', 'Bash', reset, '/IT')), true);
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT', lost, 'u2')).kind, 'held', 'the same call twice at once');
  s.batchEnded(['u1', 'u2']);
  assert.equal(s.hasPassed(call('nick', 'Bash', reset, '/IT')), false);
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT', lost, 'u3')).kind, 'allow', 'given back');
  s.callEnded('u3');
  s.batchEnded(['u3']);
  assert.equal(s.answer(call('nick', 'Bash', reset, '/IT', lost, 'u4')).kind, 'held', 'it ran, so it is spent');
});

test('cards from before the short list leave when nothing would be lost', () => {
  // Value: protects=the harmless cards already on the owner's screen go, and a member waiting on one carries on; fails_when=a real loss is cleared, an unreadable one is, or a card leaves though its member was never told; why_new=owner 2026-12-22; seam=none; no_claim=none beyond protects
  let down = true;
  const told = [];
  const { s, dir } = store({ tell: (to, m) => { if (down) throw new Error('no mail'); told.push({ to, ...m }); } });
  const old = (command) => s.answer(call('nick', 'Bash', { command }, '/IT', []));
  for (const c of ['ls', 'loss', 'odd']) old(c);
  const read = (a) => ({ losses: a.command === 'loss' ? lost : [], unread: a.command === 'odd' });
  s.recheck(read);
  assert.equal(s.waiting().length, 3, 'the message failed, so the card stays');
  down = false;
  s.recheck(read);
  assert.deepEqual(s.waiting().map((a) => [a.command, a.losses?.length ?? 0]), [['loss', 1], ['odd', 0]]);
  assert.match(told[0].body, /^No need to ask for this\. Run it again\./);
  assert.equal(told.length, 1);
  // Always allow rules an older version saved are not kept.
  const file = path.join(dir, 'member-asks.json');
  fs.writeFileSync(file, JSON.stringify({ asks: [], rules: [{ agentId: 'nick', words: 'git reset', created: 1 }] }));
  const again = new MemberAskStore({ path: file, tell: () => {}, changed: () => {}, now: () => 1 });
  assert.equal(again.answer(call('nick', 'Bash', reset, '/IT')).kind, 'held');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).rules, undefined);
});

test('the plain line is asked for three times at most', () => {
  // Value: protects=a failed check gets another go and never loops; fails_when=no retry, no stop, or a try after the card is answered; why_new=Use Bash on the owner's card; seam=none; no_claim=none beyond protects
  const { s, filed } = store();
  const { ask } = s.answer(call('nick', 'Bash', reset, '/IT'));
  for (let i = 0; i < 5; i++) s.retryWords();
  assert.equal(filed.length, 3);
  const b = s.answer(call('nick', 'Bash', { command: 'rm -rf b' }, '/IT')).ask;
  s.decide(b.id, 'deny');
  s.retryWords();
  assert.equal(filed.length, 4);
  void ask;
});

test('the app clears harmless older cards at start and on its timer, and leaves any ask it cannot read', () => {
  // Value: protects=0.7.0 cards leave and a connector's ask is never cleared as harmless; fails_when=the call is dropped, or an unknown tool counts as no loss; why_new=ship coverage audit 2026-12-23; seam=source, index.ts cannot be loaded
  const main = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src/main/index.ts'), 'utf8');
  assert.match(main, /memberAsks\.recheck\(\(a\) => \(SHELL_TOOLS\.has\(a\.tool\) \? hookServer\.readLoss\(a\.agentId, a\.tool, a\.command, a\.cwd\)\s*: FOLDER_READ_TOOLS\.has\(a\.tool\) \|\| FOLDER_WRITE_TOOLS\.has\(a\.tool\) \? \{ losses: \[\], unread: false \} : null\)\);/);
  assert.match(main, /memberAsks\.sweep\(\); recheckMemberAsks\(\);/);
  assert.match(main, /setTimeout\(\(\) => \{ try \{ recheckMemberAsks\(\); \}/);
});
