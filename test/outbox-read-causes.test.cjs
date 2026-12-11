'use strict';

/**
 * A member's outbox file the router could not read (issue 802). Before, every
 * cause (a link, a folder, a file too big, one that vanished, one held open by
 * another program for a moment, one with a second name) was logged as
 * outbox-not-a-file and the file set aside as bad, so a message caught by a
 * passing lock on Windows was never delivered and its sender never heard.
 * Now a failed open is tried again on the next tick, a vanished file is
 * skipped, and each cause has its own report word.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { HiveManager } = loadTs('src/main/hive.ts');
const R = loadTs('src/shared/failureReport.ts');

async function floor(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-outbox-read-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', provider: 'claude', cwd: home });
  return { hive };
}

const outbox = (hive) => path.join(hive.root(), 'agents', 'pam', 'outbox');
const send = (hive, msg, name = 'm1.json') => {
  fs.writeFileSync(path.join(outbox(hive), name), typeof msg === 'string' ? msg : JSON.stringify(msg));
  return path.join(outbox(hive), name);
};
const inbox = (hive, id) => {
  const dir = path.join(hive.root(), 'agents', id, 'inbox');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
};
const setAside = (hive) => {
  const dir = path.join(outbox(hive), '.sent');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith('bad-') || /-bad-/.test(f)) : [];
};
const drops = (hive) => hive.logTail(500).filter((e) => e.kind === 'drop');
const notDelivered = (hive) => inbox(hive, 'pam').filter((m) => m.subject === 'Message not delivered');

test('a message the router fails to open once is delivered on the next tick, not set aside (issue 802)', async (t) => {
  // Value: protects=a member's message caught by a passing lock (another program holding the new file on Windows) still reaches its reader; fails_when=one failed open sets the file aside as bad, as 0.5.6 did; why_new=issue 802, four outbox-not-a-file drops in one Windows office's first hour; seam=the router's outbox read, failing once with EBUSY; no_claim=that EBUSY is what that office hit (the report could not say)
  const { hive } = await floor(t);
  const file = send(hive, { to: 'god', act: 'inform', subject: 'Locked once', body: 'b' });
  const real = hive.outboxRead.bind(hive);
  let calls = 0;
  hive.outboxRead = (p) => (++calls === 1 ? { skip: 'failed', code: 'EBUSY' } : real(p));
  hive.routeOnce();
  assert.ok(fs.existsSync(file), 'left where it was');
  assert.deepEqual(setAside(hive), [], 'not set aside');
  assert.deepEqual(drops(hive), [], 'no drop logged for a try that may still work');
  hive.routeOnce();
  assert.equal(inbox(hive, 'god').filter((m) => m.subject === 'Locked once').length, 1, 'delivered on the next tick');
  assert.equal(notDelivered(hive).length, 0);
});

test('a message that stays unreadable is set aside once its wait is over, its sender is told, and the report names the code (issue 802)', async (t) => {
  // Value: protects=a file that never opens does not spin forever, its sender learns to write it again, and the report says which system error it was; fails_when=it is retried forever, set aside silently, or reported as outbox-not-a-file; why_new=issue 802; seam=the router's outbox read, always failing with EBUSY, and the wait set to zero
  const { hive } = await floor(t);
  const wait = HiveManager.OUTBOX_READ_RETRY_MS;
  HiveManager.OUTBOX_READ_RETRY_MS = 0;
  t.after(() => { HiveManager.OUTBOX_READ_RETRY_MS = wait; });
  send(hive, { to: 'god', act: 'inform', subject: 'Locked', body: 'b' });
  hive.outboxRead = () => ({ skip: 'failed', code: 'EBUSY' });
  hive.routeOnce(); // first failure, its time noted
  hive.routeOnce(); // past the wait
  assert.equal(setAside(hive).length, 1, 'set aside');
  const [d] = drops(hive);
  assert.deepEqual({ reason: d.reason, code: d.code }, { reason: 'outbox-read-failed', code: 'EBUSY' });
  assert.deepEqual(R.classifyLogEvent(d), { kind: 'outbox-bad', detail: 'outbox-read-failed:EBUSY' });
  const [note] = notDelivered(hive);
  assert.ok(note, 'the sender is told');
  assert.match(note.body, /m1\.json could not be read/);
  assert.doesNotMatch(note.body, /[\u2013\u2014]| - /, 'no dashes in text a member reads');
});

test('a file that vanished before it was read is skipped quietly (issue 802)', async (t) => {
  // Value: protects=a file the member removed or renamed between the listing and the read is neither reported nor set aside; fails_when=a vanished file is logged as a bad outbox file; why_new=issue 802 counted every read that gave nothing; seam=the router's outbox read, answering missing
  const { hive } = await floor(t);
  send(hive, { to: 'god', act: 'inform', subject: 'Gone', body: 'b' });
  let asked = 0;
  hive.outboxRead = () => { asked += 1; return { skip: 'missing' }; };
  hive.routeOnce();
  assert.equal(asked, 1, 'the router asked once');
  assert.equal(inbox(hive, 'god').filter((m) => m.subject === 'Gone').length, 0, 'nothing delivered');
  assert.deepEqual(drops(hive), []);
  assert.deepEqual(setAside(hive), []);
});

test('a file too big to be a message is set aside under its own word, and its sender is told (issue 802)', async (t) => {
  // Value: protects=a member that wrote a message over 4 MB learns why nobody got it, and the report says too big rather than not a file; fails_when=it is reported as outbox-not-a-file or set aside silently; why_new=issue 802; seam=none, a real file one byte over the cap
  const { hive } = await floor(t);
  const M = loadTs('src/main/messageFile.ts');
  send(hive, `{"to":"god","act":"inform","subject":"Big","body":"${'x'.repeat(M.MAX_MESSAGE_FILE_BYTES)}"}`);
  hive.routeOnce();
  assert.deepEqual(drops(hive).map((d) => d.reason), ['outbox-too-big']);
  assert.equal(setAside(hive).length, 1);
  assert.equal(inbox(hive, 'god').filter((m) => m.subject === 'Big').length, 0);
  assert.match(notDelivered(hive)[0]?.body ?? '', /too big/);
});

test('each outbox cause has its own report word, and an odd error code is left out (issue 802)', () => {
  // Value: protects=the next outbox report says which cause hit the office; fails_when=a cause goes unreported or a code that is not a plain system code reaches the report; why_new=issue 802 could not be traced; seam=none
  for (const reason of ['outbox-not-a-file', 'outbox-link', 'outbox-too-big', 'outbox-linked-twice', 'outbox-read-failed']) {
    assert.deepEqual(R.classifyLogEvent({ kind: 'drop', reason }), { kind: 'outbox-bad', detail: reason }, reason);
  }
  assert.deepEqual(R.classifyLogEvent({ kind: 'drop', reason: 'outbox-read-failed', code: 'EPERM' }), { kind: 'outbox-bad', detail: 'outbox-read-failed:EPERM' });
  assert.deepEqual(R.classifyLogEvent({ kind: 'drop', reason: 'outbox-read-failed', code: 'C:\\Users\\pam' }), { kind: 'outbox-bad', detail: 'outbox-read-failed' });
  const report = (detail) => ({
    kind: 'outbox-bad', detail, errorName: 'Error', frames: [], fingerprint: '0123456789ab', appVersion: '0.5.9',
    os: 'win32', osVersion: '10.0.26300', arch: 'x64', engine: 'claude', engineVersion: '2.1.341', count: 1
  });
  for (const d of ['outbox-link', 'outbox-too-big', 'outbox-linked-twice', 'outbox-read-failed', 'outbox-read-failed:EBUSY']) {
    assert.equal(R.validateReport(report(d)), null, d);
  }
  assert.equal(R.validateReport(report('outbox-read-failed:c:/x')), 'detail');
});
