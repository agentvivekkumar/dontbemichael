'use strict';

/**
 * A job put into plain words shows how Claude is getting on (issue 804, owner
 * 2026-12-10: keep thinking, stream what happens). Claude Code never shows
 * its thinking, only "thinking" with the seconds, so the owner sees "Claude is
 * thinking (12 s)" and then the plain words as they are written.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const ptyPath = require.resolve('node-pty');
require.cache[ptyPath] = { id: ptyPath, filename: ptyPath, loaded: true, exports: { spawn() { throw new Error('no pty in tests'); } } };
const HC = loadTs('src/main/hiddenClaude.ts');
const C = loadTs('src/main/workStyleConvert.ts');
const SA = loadTs('src/main/screenAnswer.ts');
const realRun = HC.runHiddenClaude;
test.after(() => { HC.runHiddenClaude = realRun; });
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the screen says how long Claude has been thinking, read from its own status line', () => {
  // Value: protects=the thinking seconds come from Claude Code's status line, never a timer; fails_when=the line is missed or another status counts as thinking; why_new=issue 804; seam=none; no_claim=every Claude Code version's status words
  const at = (...lines) => SA.screenThinking(['', ...lines, '❯ ', '─────', '  ⏵⏵ bypass permissions on']);
  assert.equal(at('✻ Orchestrating… (0s · thinking)'), 0);
  assert.equal(at('✳ Orchestrating… (12s · ↓ 31 tokens · thinking)'), 12);
  assert.equal(at('· Pondering… (1m 5s · ↓ 300 tokens · thinking)'), 65);
  assert.equal(at('✻ Orchestrating… (3s · esc to interrupt)'), null);
  assert.equal(at('✻ Orchestrating…'), null);
  // An answer on screen means the thinking is over.
  assert.equal(at('⏺ The job', '✻ Orchestrating… (4s · thinking)'), null);
  // Words in the answer are not a status line.
  assert.equal(at('  The team member keeps thinking (5s · thinking) short'), null);
});

test('a plain words rewrite sends thinking seconds, then the words as written, and keeps thinking on', async () => {
  // Value: protects=the owner sees progress and the words while Haiku thinks, with thinking left on (owner 2026-12-10); fails_when=no progress is sent, the preview is not cleaned, or thinking is switched off; why_new=issue 804; seam=stubbed runHiddenClaude driving its two callbacks; no_claim=the real screen timing
  const calls = [];
  HC.runHiddenClaude = async (prompt, opts) => {
    calls.push(opts);
    opts.onThinking?.(0);
    opts.onThinking?.(7);
    opts.onScreenText?.('```\nErin answers the phone');
    return { ok: true, text: 'Erin answers the phone and books tables.' };
  };
  const seen = [];
  const out = await C.convertWorkStyle(
    { to: 'plain', text: 'You answer the phone.', ctx: { name: 'Erin' } },
    { cwd: '/tmp', command: 'claude', onProgress: (p) => seen.push(p) }
  );
  assert.deepEqual(out, { text: 'Erin answers the phone and books tables.', source: 'ai' });
  assert.deepEqual(seen, [{ stage: 'thinking', seconds: 0 }, { stage: 'thinking', seconds: 7 }, { stage: 'writing', preview: 'Erin answers the phone' }]);
  assert.notEqual(calls[0].thinking, false, 'thinking stays on');
  // With nobody listening, nothing is asked of the screen.
  calls.length = 0;
  await C.convertWorkStyle({ to: 'plain', text: 'You answer the phone.', ctx: { name: 'Erin' } }, { cwd: '/tmp', command: 'claude' });
  assert.equal(calls[0].onThinking, undefined);
  assert.equal(calls[0].onScreenText, undefined);
});

test('the plain words being written keep their parts apart, though the screen joins them', () => {
  // Value: protects=the live words show in their parts like the finished ones; fails_when=the screen's joined paragraph reads as one part; why_new=issue 804; seam=none
  const T = loadTs('src/shared/workStyleText.ts');
  const shown = 'The job: Erin answers the phone. How the work is done: Erin books tables, so the room fills. Asks the owner first: refunds.';
  assert.deepEqual(T.plainParts(T.plainPreview(shown)).map((p) => p.label), ['The job', 'How the work is done', 'Asks the owner first']);
  // A label word inside a sentence stays where it is.
  assert.equal(T.plainPreview('Erin explains how the work is done: carefully.'), 'Erin explains how the work is done: carefully.');
});

test('the request id rides the request, and progress goes to its own channel', () => {
  // Value: protects=the renderer hears only its own rewrite's progress; fails_when=the id is dropped or progress shares the revise channel shape; why_new=issue 804; seam=source text and the request parser; no_claim=Electron IPC delivery
  const req = C.readConvertRequest({ to: 'plain', text: 'x', ctx: { name: 'Erin' }, requestId: 'abc-1' });
  assert.equal(req.requestId, 'abc-1');
  assert.equal(C.readConvertRequest({ to: 'plain', text: 'x', ctx: { name: 'Erin' }, requestId: 5 }).requestId, undefined);
  assert.match(read('src/main/index.ts'), /workStyle:convertProgress:\$\{req\.requestId\}/);
  assert.match(read('src/preload/index.ts'), /onWorkStyleConvertProgress:/);
  for (const f of ['src/renderer/src/components/EditAgentModal.tsx', 'src/renderer/src/components/AddAgentModal.tsx']) {
    const src = read(f);
    assert.match(src, /onWorkStyleConvertProgress\?\.\(/, f);
    assert.match(src, /jobChange\.describingThinking/, f);
  }
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  assert.match(en.jobChange.describingThinking, /\{\{seconds\}\}/);
  assert.doesNotMatch(en.jobChange.describingThinking, /[–—]| - /, 'no dashes in copy');
});
