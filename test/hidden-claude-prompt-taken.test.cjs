'use strict';

// A hidden call whose session never takes the prompt (Claude signed out, or a
// trust screen waiting) gives up early, so the caller's fallback answers
// instead of the owner waiting out the timeout (TODOS: "End a hidden Claude
// call early when it can't answer"). Runs a fake `claude` in a real PTY.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const POSIX = process.platform !== 'win32';

// Transcripts live under ~/.claude/projects; keep this test's out of the real one.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-prompt-home-'));
process.env.HOME = home;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const { runHiddenClaude } = loadTs('src/main/hiddenClaude.ts');
const { projectDir } = loadTs('src/main/transcript.ts');
const { FIRST_DRAW } = loadTs('src/shared/failureReport.ts');
/** Every band for a session that did show something. */
const DREW = FIRST_DRAW.filter((b) => b !== 'never');

// The fake: "signin" shows a login screen and ignores input, noting any it
// gets in FAKE_INPUT. "unknown" does the same on a screen the app does not
// know. "slow" takes the prompt into its transcript at once and answers a
// while later. "booting" swallows the first Enter, as Claude Code still
// starting up does: the pasted question stays in its input box, unsent (seen
// live, 2026-10-15).
const FAKE = `
const fs = require('fs');
const path = require('path');
const id = process.argv[process.argv.indexOf('--session-id') + 1];
const line = (type, text) => JSON.stringify({ type, message: { content: [{ type: 'text', text }] } }) + '\\n';
let enters = 0;
if (process.env.FAKE_MODE === 'mute') {
  process.stdin.setRawMode(true);
  process.stdin.on('data', () => {});
} else if (process.env.FAKE_MODE === 'stalled') {
  setTimeout(() => {}, 60000);
} else if (process.env.FAKE_MODE === 'signin' || process.env.FAKE_MODE === 'unknown') {
  process.stdout.write(process.env.FAKE_MODE === 'signin' ? 'Select login method:\\r\\n' : 'Something new to choose\\r\\n');
  process.stdin.on('data', (d) => { if (process.env.FAKE_INPUT) fs.appendFileSync(process.env.FAKE_INPUT, d); });
} else {
  process.stdout.write('> ');
  process.stdin.on('data', (d) => {
    if (!/[\\r\\n]/.test(String(d))) return;
    if (process.env.FAKE_MODE === 'booting' && enters++ === 0) return;
    const dir = process.env.FAKE_PROJECT_DIR;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, id + '.jsonl');
    fs.writeFileSync(file, line('user', 'check'));
    // Claude Code retrying an overloaded API: the prompt is in, no answer comes.
    // Claude Code thinking: its status line, then the answer on screen and in the transcript.
    if (process.env.FAKE_MODE === 'thinker') {
      process.stdout.write('\\r\\n\u2733 Orchestrating\u2026 (1s \u00b7 thinking)\\r\\n');
      setTimeout(() => process.stdout.write('\\r\\n\u2733 Orchestrating\u2026 (2s \u00b7 \u2193 40 tokens \u00b7 thinking)\\r\\n'), 600);
      setTimeout(() => { process.stdout.write('\\r\\n\u23fa slow answer\\r\\n'); fs.appendFileSync(file, line('assistant', 'slow answer')); }, 1400);
      return;
    }
    // A long answer: its first line scrolls away and leaves what the app keeps.
    if (process.env.FAKE_MODE === 'long') {
      process.stdout.write('\\r\\n\u23fa The job\\r\\n');
      setTimeout(() => process.stdout.write('one more line of the job text that goes on\\r\\n'.repeat(900)), 2500);
      return;
    }
    if (process.env.FAKE_MODE === 'writer') { process.stdout.write('\\r\\n\u23fa The job: books\\r\\n'); return; }
    if (process.env.FAKE_MODE === 'overloaded') { process.stdout.write('\\r\\n  API Error (529 overloaded_error) \\u00b7 Retrying in 4 seconds (attempt 2/10)\\r\\n'); return; }
    setTimeout(() => fs.appendFileSync(file, line('assistant', 'slow answer')), Number(process.env.FAKE_ANSWER_MS));
  });
}
`;

function fakeClaude() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-prompt-bin-'));
  fs.writeFileSync(path.join(dir, 'fake.cjs'), FAKE);
  const bin = path.join(dir, 'claude');
  fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'fake.cjs')}" "$@"\n`, { mode: 0o755 });
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-prompt-cwd-'));
  return { bin, cwd };
}

test('a session stuck on a sign-in screen is given up on soon after the prompt', { skip: !POSIX }, async () => {
  const { bin, cwd } = fakeClaude();
  const t0 = Date.now();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 1000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'signin' }
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /never took the prompt/);
  assert.ok(Date.now() - t0 < 15_000, `gave up after ${Date.now() - t0} ms, not the 60 s timeout`);
});

test('a slow answer is still waited for once the prompt is in', { skip: !POSIX }, async () => {
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 1000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'slow', FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER_MS: '3000' }
  });
  assert.deepEqual(r, { ok: true, text: 'slow answer' });
});

test('an Enter swallowed while the session starts is pressed again, so the check still answers', { skip: !POSIX }, async () => {
  // Value: protects=the Research trust layer at app launch, when a dozen agents start at once and a check's Enter is lost while its session boots; fails_when=a lost Enter makes the call give up as "never took the prompt" (every launch time trust check denied after 23 s, seen live 2026-10-15); why_new=root cause of the trust layer's no-answer denials; seam=fake claude in a real PTY; no_claim=the real Claude Code boot timing
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 6000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'booting', FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER_MS: '200' }
  });
  assert.deepEqual(r, { ok: true, text: 'slow answer' });
});

test('a session that starts on the sign-in screen is given up on before anything is typed', { skip: !POSIX }, async () => {
  // Value: protects=a signed out owner waits about two seconds on "checking...", not promptTakenMs, and no Enter picks a way to sign in; fails_when=a known sign in screen waits for promptTakenMs again, or gets the prompt typed into it; why_new=TODOS "End a hidden Claude call early when it can't answer"; seam=fake claude in a real PTY; no_claim=the exact words every Claude Code version shows when signed out
  const { bin, cwd } = fakeClaude();
  const input = path.join(cwd, 'input.txt');
  const t0 = Date.now();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 20_000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'signin', FAKE_INPUT: input }
  });
  assert.deepEqual(r, { ok: false, error: 'hidden session never took the prompt (signed out, or a screen is waiting)', exitCause: 'signed-out', exitContext: { launch: 'direct', drew: r.exitContext.drew } });
  assert.ok(DREW.includes(r.exitContext.drew), r.exitContext.drew);
  assert.ok(Date.now() - t0 < 8_000, `gave up after ${Date.now() - t0} ms, not at promptTakenMs`);
  assert.equal(fs.existsSync(input), false, 'nothing was typed into the sign in screen');
});

test('a screen the app does not know is still given up on at promptTakenMs', { skip: !POSIX }, async () => {
  const { bin, cwd } = fakeClaude();
  const t0 = Date.now();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'unknown' }
  });
  assert.deepEqual(r, { ok: false, error: 'hidden session never took the prompt (signed out, or a screen is waiting)', exitContext: { launch: 'direct', drew: r.exitContext.drew, screen: 'unknown' } });
  assert.ok(DREW.includes(r.exitContext.drew), r.exitContext.drew);
  const took = Date.now() - t0;
  assert.ok(took >= 3000 && took < 15_000, `gave up after ${took} ms`);
});

test('a session that never showed anything says so in its report (issue 872)', { skip: !POSIX }, async () => {
  // Value: protects=the next blank screen report tells a slow start from a stuck one; fails_when=the first drawing is not timed, or a blank session gets a time; why_new=issue 872, a Windows check gave up on a blank screen with nothing to say which; seam=fake claude in a real PTY; no_claim=what real Claude draws on Windows
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, bootCapMs: 4000, promptTakenMs: 1000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'mute' }
  });
  assert.deepEqual(r, { ok: false, error: 'hidden session never took the prompt (signed out, or a screen is waiting)', exitCause: 'blank', exitContext: { launch: 'direct', drew: 'never' } });
});

test('our own question shown back by the terminal is not Claude drawing', { skip: !POSIX }, async () => {
  // Value: protects=a report on a Claude that never started says never, not the moment we typed; fails_when=the terminal's echo of the question counts; why_new=ship review 2026-12-23; seam=fake claude that never reads, in a real PTY
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Is this a distinct job?\nAnswer yes or no.', {
    model: 'haiku', cwd, command: bin, noTools: true, bootCapMs: 1500, promptTakenMs: 1000, timeoutMs: 60_000,
    env: { FAKE_MODE: 'stalled' }
  });
  assert.equal(r.ok, false);
  assert.equal(r.exitContext.drew, 'never');
  // The terminal keeps about 1,024 typed bytes, so its echo can stop inside the mark that ends a paste.
  for (const size of [1012, 1015]) {
    const cut = await runHiddenClaude('a'.repeat(size), {
      model: 'haiku', cwd, command: bin, noTools: true, bootCapMs: 1500, promptTakenMs: 1000, timeoutMs: 60_000,
      env: { FAKE_MODE: 'stalled' }
    });
    assert.equal(cut.exitContext.drew, 'never', String(size));
  }
});

test('a screen with no name says which kind it was, never its text (issue 873)', () => {
  // Value: protects=the next report like 873 tells a slow start, a lost question, an Enter that did nothing and a new Claude screen apart; fails_when=Claude's own hint reads as our question, a list reads as the box, or our typing shown back reads as a new screen; why_new=issue 873 said only that something was on screen; seam=lines as Claude Code 2.1.357 draws them; no_claim=what Windows draws
  const { waitingScreen } = loadTs('src/main/screenAnswer.ts');
  const rule = '\u2500'.repeat(60);
  const typed = JSON.stringify('Judge this text about a supplier.\nThe supplier wrote about prices.');
  const box = (inside) => ['Claude Code v2.1.357', 'Haiku', rule, ...inside, rule, '  bypass permissions on (shift+tab to cycle)'];
  assert.equal(waitingScreen(box(['\u276f ']), typed), 'empty-box');
  assert.equal(waitingScreen(box(['\u276f Try "fix typecheck errors"']), typed), 'empty-box', 'the hint is not our question');
  assert.equal(waitingScreen(box(['\u276f "Judge this text about a sup', '  plier.\\nThe supplier wrote']), typed), 'typed');
  assert.equal(waitingScreen(box(['  supplier wrote about pri', '  ces."']), typed), 'typed', 'a long question scrolled in its box');
  assert.equal(waitingScreen(box(['\u276f [Pasted text #1 +40 lines]']), typed), 'typed');
  assert.equal(waitingScreen(box(['\u276f 1. Yes, go on', '  2. No']), typed), 'unknown');
  assert.equal(waitingScreen(['Choose the text style that looks best'], typed), 'unknown');
  assert.equal(waitingScreen(['"Judge this text about', '', ' a supplier.'], typed), 'starting', 'our typing shown back before Claude draws');
  assert.equal(waitingScreen(['Claude Code v2.1.357'], typed), 'starting');
});

test('promptWait gives up at once only on a sign-in screen, and on slowness only at promptTakenMs', () => {
  const { promptWait } = loadTs('src/main/hiddenClaude.ts');
  const at = (bootScreen, waitedMs, taken = false) => promptWait({ taken, bootScreen, waitedMs, promptTakenMs: 20_000 });
  // Words drawn with cursor moves, as Claude Code draws them.
  assert.deepEqual(at('Select\x1b[1Clogin\x1b[1Cmethod:\r\n❯ 1. Claude account with subscription', 0), { verdict: 'give-up', exitCause: 'signed-out' });
  assert.deepEqual(at('> \r\n  Not logged in · Run /login', 0), { verdict: 'give-up', exitCause: 'signed-out' });
  // A slow start is waited for; the transcript showing the prompt ends the wait.
  assert.deepEqual(at('> ', 0), { verdict: 'wait' });
  assert.deepEqual(at('> ', 19_999), { verdict: 'wait' });
  assert.deepEqual(at('> ', 30_000, true), { verdict: 'taken' });
  // No transcript by promptTakenMs: something is waiting, with no screen to name.
  assert.deepEqual(at('> ', 20_000), { verdict: 'give-up' });
  // Trust and bypass questions end the session themselves on the Enter.
  assert.deepEqual(at('Quick\x1b[1Csafety\x1b[1Ccheck\n❯ No,\x1b[1Cexit\n  Yes,\x1b[1CI\x1b[1Ctrust\x1b[1Cthis\x1b[1Cfolder', 0), { verdict: 'wait' });
});

test('a check that times out says what its screen showed (issue 803)', { skip: !POSIX }, async () => {
  // Value: protects=the next timed out background check report says whether Claude was retrying an overloaded or limited API or showed nothing; fails_when=a timeout carries no cause, as on 0.5.8; why_new=issue 803, a Windows hire check timed out with no way to tell why; seam=fake claude in a real PTY that takes the prompt and shows Claude Code's retry line; no_claim=the exact retry words of every Claude Code version
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs: 4000,
    env: { FAKE_MODE: 'overloaded', FAKE_PROJECT_DIR: projectDir(cwd) }
  });
  assert.deepEqual(r, { ok: false, error: 'hidden session timed out', exitCause: 'overloaded', exitContext: { launch: 'direct', drew: r.exitContext.drew, reached: 'nothing', paused: 'no' } });
  assert.ok(DREW.includes(r.exitContext.drew), r.exitContext.drew);
});

test('while Claude thinks, its seconds are read off the screen (issue 804)', { skip: !POSIX }, async () => {
  // Value: protects=the plain words rewrite can say "Claude is thinking (2 s)" from Claude Code's own status line; fails_when=no screen is read without onScreenText, or the status line is missed; why_new=issue 804, owner 2026-12-10; seam=fake claude in a real PTY; no_claim=the real Claude Code's timing
  const { bin, cwd } = fakeClaude();
  const seconds = [];
  const r = await runHiddenClaude('Put this job in plain words', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs: 20_000,
    env: { FAKE_MODE: 'thinker', FAKE_PROJECT_DIR: projectDir(cwd) },
    onThinking: (s) => seconds.push(s)
  });
  assert.deepEqual(r, { ok: true, text: 'slow answer' });
  assert.ok(seconds.includes(1) || seconds.includes(2), `seconds seen: ${seconds}`);
});

test('a timeout says how far the answer got, and whether the computer stood still (issue 896)', { skip: !POSIX }, async () => {
  // Value: protects=a timed out report tells a slow answer from one never started and from a sleeping computer; fails_when=either word is missing or wrong; why_new=issue 896 could not be diagnosed; seam=fake claude in a real PTY, a blocked event loop stands in for sleep; no_claim=a real sleep on Windows
  const run = (mode, timeoutMs) => {
    const { bin, cwd } = fakeClaude();
    return runHiddenClaude('Rewrite this job', { model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs, env: { FAKE_MODE: mode, FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER_MS: '60000' } });
  };
  const writing = await run('writer', 4000);
  assert.equal(writing.error, 'hidden session timed out');
  assert.deepEqual([writing.exitContext.reached, writing.exitContext.paused], ['writing', 'no']);
  const long = await run('long', 5000);
  assert.equal(long.exitContext.reached, 'writing', 'its start has scrolled away');
  const asleep = run('slow', 9000);
  await new Promise((r) => setTimeout(r, 3000));
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5500);
  const r = await asleep;
  assert.equal(r.error, 'hidden session timed out');
  assert.deepEqual([r.exitContext.reached, r.exitContext.paused], ['nothing', '5-30s']);
});

test('an answer is found when the folder is reached through a link (issue 896)', { skip: !POSIX }, async () => {
  // Value: protects=every background check in an office folder behind a link; fails_when=the answer is looked for under the link's name only, or its transcript is left behind; why_new=8 of 8 real calls failed; seam=fake claude that writes under the real folder, as Claude Code does; no_claim=Windows junctions
  const { bin, cwd } = fakeClaude();
  const real = fs.realpathSync.native(cwd);
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-link-')), 'office');
  fs.symlinkSync(real, link);
  const where = projectDir(real);
  const r = await runHiddenClaude('Is this a distinct job?', {
    model: 'haiku', cwd: link, command: bin, noTools: true, promptTakenMs: 2000, timeoutMs: 20_000, dropTranscript: true,
    env: { FAKE_MODE: 'slow', FAKE_PROJECT_DIR: where, FAKE_ANSWER_MS: '200' }
  });
  assert.deepEqual(r, { ok: true, text: 'slow answer' });
  assert.deepEqual(fs.readdirSync(where), [], 'its transcript is removed there too');
});

test('an answer that is ready as time runs out is used (issue 896)', { skip: !POSIX }, async () => {
  // Value: protects=an answer that lands between the last look and the time limit; fails_when=a finished answer in the transcript is thrown away as a timeout; why_new=issue 896; seam=fake claude, answerReady says yes only once time is up; no_claim=calls with tools, whose last text may not be the answer
  const { bin, cwd } = fakeClaude();
  const t0 = Date.now();
  const r = await runHiddenClaude('Rewrite this job', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs: 3500, idleMs: 60_000,
    env: { FAKE_MODE: 'slow', FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER_MS: '100' },
    answerReady: () => Date.now() - t0 >= 3500
  });
  assert.deepEqual(r, { ok: true, text: 'slow answer' });
});

test('text that was not the answer yet is reported as written, never used (issue 896)', { skip: !POSIX }, async () => {
  // Value: protects=a sentence before the answer is never taken as the answer at the time limit; fails_when=the time limit skips answerReady; why_new=issue 896; seam=fake claude; no_claim=none
  const { bin, cwd } = fakeClaude();
  const r = await runHiddenClaude('Rewrite this job', {
    model: 'haiku', cwd, command: bin, noTools: true, promptTakenMs: 3000, timeoutMs: 3500, idleMs: 60_000,
    env: { FAKE_MODE: 'slow', FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER_MS: '100' },
    answerReady: () => false
  });
  assert.equal(r.error, 'hidden session timed out');
  assert.equal(r.exitContext.reached, 'wrote');
});
