'use strict';

/**
 * Every background check with no tools takes an early answer only once it
 * reads as one (issue 863). The reply check failed as answer-not-json 6 times
 * on one Mac running 0.6.9: Claude can write a sentence as its own block
 * before the answer, and the first block was taken as the whole answer. Work
 * style updates had the same cause (2026-12-17, hidden-answer-ready.test.cjs);
 * the hire check (#769) and the focus check (#786) have open reports of it.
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
const run = HM.runHiddenModel;
test.after(() => { HM.runHiddenModel = run; });

const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
const LEAD_IN = "I'll check this against the job before answering.";

/** Runs `call` with a fake model answering `answer`; returns its options. */
async function optsOf(call, answer) {
  let opts;
  HM.runHiddenModel = async (_prompt, o) => { opts = o; return { ok: true, text: answer }; };
  await call();
  return opts;
}

test('the verdict line checks wait past a sentence written first', async () => {
  // Value: protects=the standing send check, the file check and the focus check never take a lead in as their answer; fails_when=any of them takes the first text block again; why_new=issue 863 (same cause), #786 focus check answer-unparseable; seam=runHiddenModel; no_claim=how often Claude writes a lead in
  const quick = { cwd: () => os.tmpdir(), command: () => 'claude' };
  const { standingFitCheck } = loadTs('src/main/standingCheck.ts');
  const { fileFitCheck } = loadTs('src/main/fileFitCheck.ts');
  const { checkFocusArea } = loadTs('src/main/workStyleConvert.ts');
  const checks = [
    ['standing send', () => standingFitCheck(quick)('reply', { to: 'a@example.org', subject: 'Hi', body: 'Thanks.' }), 'fits', 'NO: it promises a refund'],
    ['file', () => fileFitCheck(quick)({ id: 'offer', name: 'menu.txt', text: 'Soup, bread.' }), 'fits', 'no: this is a bank statement'],
    ['focus', () => checkFocusArea({ name: 'Pam', job: 'Inbox', focus: 'orders', workStyle: 'Sorts mail.', others: [] }, { engine: 'claude', command: 'claude', cwd: os.tmpdir() }), 'OK', 'CONFLICT: Ryan covers orders']
  ];
  for (const [name, call, yes, no] of checks) {
    const opts = await optsOf(call, yes);
    assert.equal(typeof opts.answerReady, 'function', name);
    assert.equal(opts.answerReady(LEAD_IN), false, `${name}: a sentence first is not the answer`);
    assert.equal(opts.answerReady(yes), true, name);
    assert.equal(opts.answerReady(no), true, name);
  }
});

test('the JSON checks wait past a sentence written first, and an unreadable answer says how it was laid out', async () => {
  // Value: protects=the hire check and the run comparison take only a whole answer and report its layout; fails_when=either takes the first block again, or its log loses the reply shape; why_new=issue 863, #769 hire check answer-not-json; seam=runHiddenModel and the comparison's runModel; no_claim=what the reported hire answers held
  const K = loadTs('src/main/hireCheck.ts');
  const pam = { name: 'Pam', title: 'Admin', routing: 'Pam sorts the inbox.' };
  const erin = { name: 'Erin', title: 'Receptionist', routing: 'Erin answers the phone.' };
  const logs = [];
  const opts = await optsOf(() => K.checkDistinct(erin, [pam], { cwd: '/tmp', command: 'claude', log: (e) => logs.push(e) }), `${LEAD_IN}\n{"answer": 1}`);
  assert.equal(opts.answerReady(LEAD_IN), false);
  assert.equal(opts.answerReady('{"distinct": true, "overlapsWith": [], "why": ""}'), true);
  assert.deepEqual(logs[0].context, { reply: 'prose-first' });

  const runCompare = read('src/main/runCompare.ts');
  assert.match(runCompare, /this\.d\.runModel\(prompt, \(text\) => parseCompare\(extractJson\(text\)\) !== null\)/);
  assert.match(read('src/main/caseStudy.ts'), /this\.d\.runModel\(prompt, drafted\)/);
  assert.match(read('src/main/memoryTidy.ts'), /answerReady: \(text\) => extractJson\(text\) !== undefined/);
});

test('the trust check waits for a verdict, each way', () => {
  // Value: protects=a lead in never reaches the trust layer as its answer (it would deny a clean message); fails_when=the readiness is dropped between the layer and the runner; why_new=issue 863 (same runner); seam=source pins (the layer's run is main's runHiddenClaude); no_claim=a real denied message
  const layer = read('src/main/trustLayer.ts');
  assert.match(layer, /'in', \(text\) => parseInbound\(text\) !== null\)/);
  assert.match(layer, /'out', \(answer\) => parseOutbound\(answer\) !== null\)/);
  assert.match(layer, /deps\.run\(prompt, \{ way, \.\.\.\(ready \? \{ ready \} : \{\}\) \}\)/);
  const main = read('src/main/index.ts');
  assert.match(main, /\.\.\.\(info\?\.ready \? \{ answerReady: info\.ready \} : \{\}\),\s*model: TRUST_MODEL/);
  assert.equal((main.match(/\.\.\.\(ready \? \{ answerReady: ready \} : \{\}\)/g) ?? []).length, 2, 'the run comparison and the case study pass theirs');
});

test('a Work style rewrite in plain words waits for the end of the turn; instructions wait for the opening line', async () => {
  // Value: protects=a lead in is never saved as a member's Work style; fails_when=the plain rewrite takes the first block, or instructions are taken before the house opening; why_new=issue 863 (same runner); seam=runHiddenModel; no_claim=that a lead in was ever saved
  const W = loadTs('src/main/workStyleConvert.ts');
  const { instructionsOpening } = loadTs('src/shared/workStyleText.ts');
  const ctx = { name: 'Erin', title: 'Travel', business: { name: 'Test Business' } };
  const deps = { engine: 'claude', command: 'claude', cwd: os.tmpdir() };
  const plain = await optsOf(() => W.convertWorkStyle({ to: 'plain', text: 'Book travel.', ctx }, deps), 'Erin books travel.');
  assert.equal(plain.answerReady('Erin books travel.'), false, 'free text is taken once the turn is over');
  const opening = instructionsOpening(ctx.business);
  const instr = await optsOf(() => W.convertWorkStyle({ to: 'instructions', text: 'Book travel.', ctx }, deps), `${opening}\nBook travel.`);
  assert.equal(instr.answerReady(LEAD_IN), false);
  assert.equal(instr.answerReady(`${opening}\nBook travel.`), true);
});
