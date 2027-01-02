'use strict';

/**
 * A new version reaches the owner as Michael's card on Ask me, not as a corner
 * popup with Later and Restart over the office (owner, 2026-11-04). The card is
 * the app's own (UpdateCard), like Get Michael ready: nothing in tasks.json,
 * so no agent can write, answer or restart through it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync, existsSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const root = path.resolve(__dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const { updateNeed, updateCardShown } = loadTs('src/shared/updateState.ts');

const downloaded = { state: 'downloaded', version: '0.3.6', notes: '- Faster mail' };
const manual = { state: 'available-manual', version: '0.3.6', url: 'https://github.com/x/y/releases/tag/v0.3.6' };

test('only a version the owner acts on makes the card, once main says it is due', () => {
  // Value: protects=the card shows for restart and download, never for a check or an error, and never before it is due; fails_when=another state makes a card, or a daily release brings one each time; why_new=new behavior; seam=none
  assert.equal(updateNeed(downloaded), downloaded);
  assert.equal(updateNeed(manual), manual);
  for (const s of [{ state: 'idle' }, { state: 'checking' }, { state: 'not-available' }, { state: 'available', version: '0.3.6' },
    { state: 'downloading', version: '0.3.6', percent: 40 }, { state: 'just-updated', version: '0.3.6' }, { state: 'error', message: 'x' }, null, undefined]) {
    assert.equal(updateNeed(s), null, JSON.stringify(s));
  }
  assert.equal(updateCardShown(downloaded, true), true);
  assert.equal(updateCardShown(downloaded, false), false, 'it waits for the next close');
  assert.equal(updateCardShown(null, true), false);
});

function runFeed(body) {
  const script = `
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    globalThis.document = { hidden: false };
    let push = null;
    let plan = null;
    const due = (cardDue) => ({ cardDue, notOnClose: 'system', on: true, failed: false, whatsNew: false });
    globalThis.window = { cth: {
      hiveTasks: () => Promise.resolve({ tasks: [] }),
      listScheduleRequests: () => Promise.resolve([]),
      onScheduleRequestsUpdated: () => () => {},
      onUpdateStatus: (cb) => { push = cb; return () => { push = null; }; },
      updateCurrent: () => Promise.resolve(globalThis.current ?? { state: 'idle' }),
      updatePlan: () => Promise.resolve(due(globalThis.cardDue ?? true)),
      onUpdatePlan: (cb) => { plan = cb; return () => { plan = null; }; },
      updateLater: () => { globalThis.put = true; return Promise.resolve(due(false)); }
    } };
    const feed = require(${JSON.stringify(path.join(__dirname, 'load-ts.cjs'))})('src/renderer/src/shell/useNeedsYou.ts');
    const tick = () => new Promise((r) => setImmediate(r));
    const out = {};
    (async () => { ${body}; process.stdout.write(JSON.stringify(out)); })().catch((e) => { console.error(e); process.exit(1); });`;
  return JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: root, encoding: 'utf8' }));
}

test('the update counts on Ask me while it is due, survives a re-check, and Later takes it off', () => {
  // Value: protects=the pill shows the update like an open ask, a 6h re-check never takes it away, and Later takes it off and is kept by main; fails_when=the update is not counted, a checking push clears it, or Later is forgotten; why_new=new behavior; seam=none
  const r = runFeed(`
    feed.subscribeNeedsYou(() => {});
    await tick(); await tick();
    out.none = feed.getNeedsYouFeed().count;
    push(${JSON.stringify(downloaded)});
    out.ready = [feed.getNeedsYouFeed().count, feed.getNeedsYouFeed().update?.version];
    push({ state: 'checking' });
    push({ state: 'not-available' });
    out.recheck = [feed.getNeedsYouFeed().count, feed.getNeedsYouFeed().update?.state];
    feed.putOffUpdate();
    out.later = [feed.getNeedsYouFeed().count, globalThis.put];
    push(${JSON.stringify({ ...downloaded, version: '0.3.7' })});
    out.newer = feed.getNeedsYouFeed().count;
    plan(due(true));
    out.due = feed.getNeedsYouFeed().count;
  `);
  assert.equal(r.none, 0);
  assert.deepEqual(r.ready, [1, '0.3.6'], 'one for the pill, like an open ask');
  assert.deepEqual(r.recheck, [1, 'downloaded'], 'a re-check keeps the card');
  assert.deepEqual(r.later, [0, true], 'Later takes it off Ask me, and main keeps it');
  assert.equal(r.newer, 0, 'the next version alone does not bring it back');
  assert.equal(r.due, 1, 'main does, when it is due again');
});

test('the update card does not count while a restart is under way', () => {
  // Value: protects=the pill and the strip count only the cards Ask me shows; fails_when=the count keeps the card a restart hides, or a called off restart leaves it out; why_new=the count ran one ahead (TODOS.md); seam=none
  const r = runFeed(`
    feed.subscribeNeedsYou(() => {});
    await tick(); await tick();
    push(${JSON.stringify(downloaded)});
    feed.setUpdateRestarting(true);
    out.restarting = feed.getNeedsYouFeed().count;
    feed.setUpdateRestarting(false);
    out.calledOff = feed.getNeedsYouFeed().count;
  `);
  assert.equal(r.restarting, 0, 'the card steps aside for the quit warning');
  assert.equal(r.calledOff, 1, 'a called off restart brings the card back');
});

test('a pending restart is not All clear on Ask me', () => {
  // Value: protects=the board does not say All clear while an update still waits behind the quit warning; fails_when=boardEmpty follows the restart aware check again; why_new=review on #725; seam=source pin; no_claim=the look (live check in the dev app)
  const ask = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(ask, /const updateWaiting = updateCardShown\(update, updateDue\);/);
  assert.doesNotMatch(ask, /updateShown/, 'the restart aware check lives in the count and the card');
  assert.match(ask, /const boardEmpty = !engineCard && !updateWaiting && /);
});

test('Cancel on the closing bar does not close the Ask me column', () => {
  // Value: protects=the click on Cancel during a restart is not taken as a click outside an empty column; fails_when=allClear forgets the pending restart; why_new=review on #725; seam=source pin; no_claim=the click itself (live check in the dev app)
  const app = read('src/renderer/src/App.tsx');
  assert.match(app, /const allClear = [^;]*feed\.count === 0 && !feed\.updateRestarting && !firstLook;/);
});

test('a status main already had when the window opened makes the card', () => {
  // Value: protects=an update found before the window listened still reaches Ask me; fails_when=the feed only follows pushes; why_new=new behavior; seam=none
  const r = runFeed(`
    globalThis.current = ${JSON.stringify(manual)};
    feed.subscribeNeedsYou(() => {});
    await tick(); await tick();
    out.got = [feed.getNeedsYouFeed().count, feed.getNeedsYouFeed().update?.state];
  `);
  assert.deepEqual(r.got, [1, 'available-manual']);
});

test('Ask me shows the card from Michael, and no popup offers Later or Restart over the office', () => {
  // Value: protects=the card is on the board under Michael's name, and the corner popup is gone; fails_when=the card is unmounted, loses Michael's chip, or a corner popup offers the restart again; why_new=new behavior; seam=source pin; no_claim=the look (live check in the dev app)
  const ask = read('src/renderer/src/components/AskMeTab.tsx');
  // Below the cards that hold the office, which come first (owner, 2026-12-01).
  assert.match(ask, /<SilentEngineCards \/>\s*<UpdateCard update=\{update\} due=\{updateDue\} \/>/);
  const card = read('src/renderer/src/components/UpdateCard.tsx');
  assert.match(card, /<AgentAvatar id=\{godId\} name=\{godName\} size=\{16\} \/>\{godName\}/, 'sent by Michael');
  assert.match(card, /onClick=\{putOffUpdate\}>\{t\('updateToast\.later'\)\}/);
  assert.match(card, /window\.cth\.updateRestartAndInstall\(\)/);
  assert.doesNotMatch(card, /hiveAddTask|hivePatchTask|hiveSend/, 'nothing goes in tasks.json or to an agent');
  assert.ok(!existsSync(path.join(root, 'src/renderer/src/components/UpdateToast.tsx')), 'no corner update popup');
  assert.doesNotMatch(read('src/renderer/src/App.tsx'), /UpdateToast/);
});

test('the words on the card have no dashes', () => {
  // Value: protects=the owner rule on dashes in what they read; fails_when=a card string gains a dash; why_new=the strings now sit on an Ask me card; seam=none
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).updateToast;
  for (const k of ['downloadedTitle', 'availableTitle', 'downloadedBody', 'onCloseBody', 'failedBody', 'manualBody', 'whatsNew', 'readMore', 'later', 'restart', 'download', 'openReleases']) {
    assert.ok(en[k], k);
    assert.doesNotMatch(en[k], /[–—]| - /, k);
  }
});
