'use strict';
/** Updates install when the office closes (docs/designs/update-on-close.md): the rules. */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { startMemory, notOnClose, installsOnClose, cardDue, installFailedHere, openForAnotherUser } = loadTs('src/shared/updateOnClose.ts');

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const mem = (over = {}) => ({ ...startMemory(null, '0.8.0', '0.7.9', NOW), ...over });
const ready = (version = '0.8.1') => ({ state: 'downloaded', version });
const facts = (over = {}) => ({ platform: 'darwin', on: true, replaceable: true, version: '0.8.1', memory: mem(), ...over });

test('each condition alone stops the install at close', () => {
  assert.equal(notOnClose(facts()), null);
  assert.equal(notOnClose(facts({ platform: 'win32' })), 'system');
  assert.equal(notOnClose(facts({ platform: 'linux' })), 'system');
  assert.equal(notOnClose(facts({ on: false })), 'off');
  assert.equal(notOnClose(facts({ replaceable: false })), 'folder');
  assert.equal(notOnClose(facts({ memory: mem({ tries: { version: '0.8.1', n: 1 } }) })), null, 'one failure is tried again');
  assert.equal(notOnClose(facts({ memory: mem({ tries: { version: '0.8.1', n: 2 } }) })), 'failed');
  assert.equal(notOnClose(facts({ version: '0.8.2', memory: mem({ tries: { version: '0.8.1', n: 2 } }) })), null, 'a newer version gets its own tries');
});

test('the switch is on unless turned off, and the old one turned off still counts', () => {
  assert.equal(installsOnClose({}), true);
  assert.equal(installsOnClose({ autoUpdate: true }), true);
  assert.equal(installsOnClose({ autoUpdate: false }), false);
  assert.equal(installsOnClose({ autoUpdate: false, installOnClose: true }), true, 'turned on since');
  assert.equal(installsOnClose({ installOnClose: false }), false);
});

test('where closing installs, the card waits a week, across newer versions', () => {
  assert.equal(cardDue(mem({ since: NOW - 6 * DAY }), ready(), null, NOW), false);
  assert.equal(cardDue(mem({ since: NOW - 7 * DAY }), ready(), null, NOW), true);
  assert.equal(cardDue(mem({ since: NOW - 7 * DAY }), ready('0.8.5'), null, NOW), true);
  assert.equal(cardDue(mem({ quietFrom: NOW - 60 * DAY, since: NOW }), ready(), null, NOW), false, 'a new version after a quiet spell');
});

test('where a click is needed, the card comes once a week at most', () => {
  for (const why of ['system', 'off', 'folder']) {
    assert.equal(cardDue(mem({ since: NOW }), ready(), why, NOW), false, `${why}: updated today`);
    assert.equal(cardDue(mem({ quietFrom: NOW - 7 * DAY, since: NOW }), ready(), why, NOW), true, why);
  }
  const manual = { state: 'available-manual', version: '0.8.1', url: 'x' };
  assert.equal(cardDue(mem({ quietFrom: NOW - 7 * DAY, since: NOW }), manual, null, NOW), true, 'a download never installs at close');
  assert.equal(cardDue(mem({ quietFrom: NOW - 20 * DAY, later: NOW - 6 * DAY }), ready(), 'system', NOW), false, 'Later holds a week');
  assert.equal(cardDue(mem({ quietFrom: NOW - 20 * DAY, later: NOW - 7 * DAY }), ready(), 'system', NOW), true);
});

test('an install that did not take brings the card at once, until Later', () => {
  for (const over of [{ tries: { version: '0.8.1', n: 2 } }, { clicked: '0.8.1' }, { refused: { version: '0.8.1', reason: 'x' } }]) {
    const m = mem({ since: NOW, ...over });
    assert.equal(installFailedHere(m, '0.8.1'), true);
    assert.equal(cardDue(m, ready(), 'failed', NOW), true, JSON.stringify(over));
    assert.equal(cardDue({ ...m, later: NOW }, ready(), 'failed', NOW), false);
    assert.equal(cardDue(m, ready('0.8.2'), null, NOW), false, 'not for the next version');
  }
  assert.equal(installFailedHere(mem({ tries: { version: '0.8.1', n: 1 } }), '0.8.1'), false);
});

test('nothing waiting, no card', () => {
  const m = mem({ quietFrom: 0, since: 0 });
  for (const s of [null, { state: 'idle' }, { state: 'checking' }, { state: 'not-available' }, { state: 'available', version: '0.8.1' }, { state: 'error', message: 'x' }]) {
    assert.equal(cardDue(m, s, 'system', NOW), false);
  }
});

test('the memory lasts for the version it was kept for, and only then', () => {
  const kept = mem({ since: NOW - 3 * DAY, tries: { version: '0.8.1', n: 1 }, news: false });
  assert.deepEqual(startMemory(JSON.parse(JSON.stringify(kept)), '0.8.0', '0.8.0', NOW), kept);
  const after = startMemory(kept, '0.8.1', '0.8.0', NOW);
  assert.deepEqual([after.since, after.tries, after.quietFrom, after.news], [null, null, NOW, true], 'updated: a fresh start, with what is new');
  assert.equal(startMemory(null, '0.8.0', null, NOW).news, false, 'a first install has nothing new');
  assert.equal(startMemory(null, '0.8.0', '0.8.1', NOW).news, false, 'nor an older version put back');
  for (const broken of [null, 'x', [], { running: '0.8.0', since: 'soon', tries: 3, refused: 'y', quietFrom: NaN }]) {
    const m = startMemory(broken, '0.8.0', '0.8.0', NOW);
    assert.deepEqual([m.since, m.tries, m.refused, m.quietFrom], [null, null, null, NOW]);
  }
  assert.equal(startMemory({ running: '0.8.0', since: NOW + 90 * DAY }, '0.8.0', '0.8.0', NOW).since, NOW, 'a clock that was wrong');
});

test('another user of this computer with the same app open', () => {
  const app = "/Applications/Don't Be Michael.app/Contents/MacOS/Don't Be Michael";
  const ps = (uid, cmd = app) => `    0 /sbin/launchd\n  501 /usr/libexec/x\n  ${uid} ${cmd}\n`;
  assert.equal(openForAnotherUser(ps(502), app, 501), true);
  assert.equal(openForAnotherUser(ps(501), app, 501), false, 'my own');
  assert.equal(openForAnotherUser(ps(502, `${app} Helper`), app, 501), false);
  assert.equal(openForAnotherUser('', app, 501), false);
});
