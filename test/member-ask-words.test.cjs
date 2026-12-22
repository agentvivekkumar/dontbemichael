'use strict';

/**
 * The plain words on a member's ask (docs/designs/member-asks-to-run.md, D1):
 * Haiku with thinking off, no tools and no hooks, through the app's runner;
 * cached per ask; a failure keeps the app's own words and logs fixed words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const ptyPath = require.resolve('node-pty');
require.cache[ptyPath] = { id: ptyPath, filename: ptyPath, loaded: true, exports: { spawn() { throw new Error('no real pty in tests'); } } };
const HM = loadTs('src/main/hiddenModel.ts');
const { plainWordsCheck } = loadTs('src/main/memberAskWords.ts');
const F = loadTs('src/shared/failureReport.ts');
const run = HM.runHiddenModel;
test.after(() => { HM.runHiddenModel = run; });

const ask = { key: 'k1', tool: 'Bash', command: 'git reset --hard abc', says: 'Hard reset', name: 'Nick' };

test('the check runs Haiku, thinking off, no tools, nothing kept, and is cached per ask', async () => {
  // Value: protects=D1 runs like the other checks (owner rule: thinking off) and once per ask; fails_when=thinking or tools turn on, or a repeat calls again; why_new=new check; seam=runHiddenModel stub; no_claim=the model's real wording (live sample)
  const calls = [];
  HM.runHiddenModel = async (prompt, opts) => { calls.push({ prompt, opts }); return { ok: true, text: 'DOES: Throws away unsaved changes' }; };
  const check = plainWordsCheck({ cwd: () => os.tmpdir(), command: () => 'claude' });
  assert.equal(await check(ask), 'Throws away unsaved changes');
  assert.equal(await check({ ...ask, says: 'Reworded' }), 'Throws away unsaved changes');
  assert.equal(calls.length, 1);
  const o = calls[0].opts;
  assert.equal(o.model, 'claude-haiku-4-5');
  assert.equal(o.thinking, false);
  assert.equal(o.noTools, true);
  assert.equal(o.dropTranscript, true);
  assert.equal(o.isolateConfig, true);
  assert.equal(JSON.parse(o.settingsJson).disableAllHooks, true);
  assert.equal(o.answerReady('DOES: x'), true);
  assert.equal(o.answerReady('It does x'), false);
});

test('a failed or unreadable check keeps the app\'s words and logs why in fixed words', async () => {
  // Value: protects=the card still shows and a bad answer is reported as a code side failure; fails_when=a failure throws or logs free text; why_new=new check; seam=runHiddenModel stub; no_claim=none beyond protects
  const logs = [];
  HM.runHiddenModel = async () => ({ ok: true, text: 'Sure! It resets things.' });
  const check = plainWordsCheck({ cwd: () => os.tmpdir(), command: () => 'claude', log: (e) => logs.push(e) });
  assert.equal(await check(ask), null);
  assert.equal(logs[0].kind, 'member-ask-words-unread');
  assert.equal(logs[0].reason, 'unreadable');
  assert.ok(F.HIDDEN_CALL_KINDS.includes('member-ask-words-unread'));
  HM.runHiddenModel = async () => { throw new Error('boom'); };
  assert.equal(await plainWordsCheck({ cwd: () => os.tmpdir(), command: () => 'claude', log: (e) => logs.push(e) })({ ...ask, key: 'k2' }), null);
});

test('the app takes the check\'s engine from Michael and fills the card when it answers', () => {
  // Value: protects=the check follows Michael's engine and its answer reaches the card; fails_when=wiring drifts; why_new=new check; seam=source read; no_claim=runtime wiring (live check T9)
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.ts'), 'utf8');
  assert.match(src, /const askWords = plainWordsCheck\(\{[^]*?modelEngine: \(\) => \{\s*const cfg = readConfig\(\);\s*return \{ engine: cfg\.godProvider \?\? 'claude', engineModel: cfg\.godModel \};/);
  assert.match(src, /\.then\(\(w\) => \{ if \(w\) memberAsks\.setWords\(ask\.id, w\); \}\)/);
});
