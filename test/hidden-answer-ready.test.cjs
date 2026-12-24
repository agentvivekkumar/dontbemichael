'use strict';

/**
 * A no tools call takes its answer the moment it lands in the transcript. A
 * model can write a sentence first, as its own block ("I'll check whether the
 * new testimonial duty conflicts with the current job before drafting the
 * plan."), and that sentence was taken as the whole answer: the Work style
 * update card said the answer came back with a part missing (2026-12-17, the
 * dev office: 2 of 4 tries; reproduced 1 in 6). The rewrite now takes an
 * early answer only once it reads as one, and a failed one logs how the
 * reply was laid out.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const HM = loadTs('src/main/hiddenModel.ts');
const W = loadTs('src/main/workStyleConvert.ts');
const { instructionsOpening } = loadTs('src/shared/workStyleText.ts');
const { REPLY_SHAPES, replyShape } = loadTs('src/shared/jsonReply.ts');
const { cleanContext } = loadTs('src/shared/failureReport.ts');
const run = HM.runHiddenModel;
test.after(() => { HM.runHiddenModel = run; });

const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
const ctx = { name: 'Erin', title: 'Travel', business: { name: 'Test Business' } };
const req = { ctx, current: { instructions: 'old', handles: 'Books travel.' }, changes: ['Also hotels'], update: true };
const deps = { engine: 'claude', command: 'claude', cwd: os.tmpdir() };
const NARRATION = "I'll check whether the new duty conflicts with the current job before drafting the plan.";
const ANSWER = JSON.stringify({ kind: 'ok', summary: ['Erin will book hotels.'], plain: 'The job: Books travel and hotels.', handles: null, instructions: `${instructionsOpening(ctx.business)}\n\n### The job\nBook travel and hotels.`, oneTimeTask: null });

test('the rewrite takes an early answer only once it reads as an answer', async () => {
  let opts;
  HM.runHiddenModel = async (_prompt, o) => { opts = o; return { ok: true, text: ANSWER }; };
  assert.equal((await W.reviseWorkStyle(req, deps)).kind, 'ok');
  assert.equal(typeof opts.answerReady, 'function');
  assert.equal(opts.answerReady(NARRATION), false, 'a sentence before the answer is not the answer');
  assert.equal(opts.answerReady('Let me look.\n\n{"label": "Keep the current job"}'), false, 'nor a draft choice inside it');
  assert.equal(opts.answerReady(ANSWER), true);
  assert.equal(opts.answerReady(`${NARRATION}\n\n\`\`\`json\n${ANSWER}\n\`\`\``), true, 'words and then the answer read as the answer');
});

test('the runner waits past a text the caller says is not the answer yet', () => {
  const src = read('src/main/hiddenClaude.ts');
  assert.match(src, /answerReady\?: \(text: string\) => boolean;/);
  assert.match(src, /if \(text && \(opts\.answerReady\?\.\(text\) \?\? true\)\) finish\(\{ ok: true, text \}\);/);
  // The quiet screen after the turn still takes the last text as it is.
  assert.match(src, /const text = ownAnswer\(\);\s*if \(text\) \{ finish\(\{ ok: true, text \}\); return; \}/);
});

test('a failed rewrite logs how the reply was laid out, in fixed words', async () => {
  const logs = [];
  HM.runHiddenModel = async () => ({ ok: true, text: NARRATION });
  assert.deepEqual(await W.reviseWorkStyle(req, { ...deps, log: (e) => logs.push(e) }), { kind: 'error', reason: 'unreadable' });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].kind, 'work-style-revise-failed');
  assert.equal(logs[0].reason, 'unreadable: json');
  assert.deepEqual(logs[0].context, { reply: 'no-json' });
  logs.length = 0;
  HM.runHiddenModel = async () => ({ ok: true, text: 'Let me look.\n\n{"label": "Keep the current job"}' });
  await W.reviseWorkStyle(req, { ...deps, log: (e) => logs.push(e) });
  assert.equal(logs[0].reason, 'unreadable: no-kind');
  assert.deepEqual(logs[0].context, { reply: 'prose-first' });
  // The report keeps the word and nothing else.
  assert.deepEqual(cleanContext('hidden-call-failed', { reply: 'prose-first' }), { reply: 'prose-first' });
  assert.deepEqual(cleanContext('hidden-call-failed', { reply: NARRATION }), {});
});

test('replyShape names each layout, and the report takes every one', () => {
  assert.equal(replyShape('  '), 'empty');
  assert.equal(replyShape(NARRATION), 'no-json');
  assert.equal(replyShape(`${NARRATION}\n${ANSWER}`), 'prose-first');
  assert.equal(replyShape(ANSWER), 'json');
  assert.equal(replyShape(`\`\`\`json\n${ANSWER}\n\`\`\``), 'json');
  // A list with no object around it used to report as words first (issue 883).
  assert.equal(replyShape(`[${ANSWER}]`), 'list');
  assert.equal(replyShape(`\`\`\`json\n[${ANSWER}]\n\`\`\``), 'list');
  assert.equal(replyShape('[]'), 'list');
  assert.equal(replyShape(`Here it is:\n[${ANSWER}]`), 'list-after-words');
  assert.equal(replyShape(`As in [1]:\n${ANSWER}`), 'prose-first', 'a footnote mark is not the answer');
  for (const reply of REPLY_SHAPES) assert.deepEqual(cleanContext('hidden-call-failed', { reply }), { reply });
});
