'use strict';
/**
 * Circuit-breaker policy tests. Self-contained, no test framework — run with
 * `node test/breaker.test.cjs` (mirrors test/agent-provider.test.cjs). breaker.ts
 * imports only node builtins (node:crypto), so it transpiles standalone with the
 * bundled `typescript` compiler and runs under plain node.
 *
 * Focus: the no-progress false-positive fixes (upstream issue #109 + fleet
 * evidence — compaction / inbox-ack bursts and background work tripping
 * "no-progress: generating tokens without coordinating"):
 *   1. compaction exemption — PreCompact→PostCompact (with safety cap) skips the
 *      Δoutput-based trips;
 *   2. recent DISTINCT tool activity counts as progress (an agent running varied
 *      tools is working — true loops are still caught by repeatedToolLimit);
 *   3. the no-progress arm requires 2 consecutive tripping beats (debounce) so a
 *      one-beat blip never fires a steer.
 * Plus regression guards for the pre-existing trips (loop, error storm, velocity).
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src', 'main', 'breaker.ts');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'breaker-'));
const js = ts.transpileModule(fs.readFileSync(SRC, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;
fs.writeFileSync(path.join(out, 'breaker.js'), js, 'utf8');
const { CircuitBreaker } = require(path.join(out, 'breaker.js'));

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (e) { failures++; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

function makeBreaker() { return new CircuitBreaker(); }

/** Cumulative sample helper. */
function sample(agentId, ts, output, input = 1000) {
  return { agentId, sessionId: 's1', ts, input, output, cacheRead: 0, cacheCreation: 0, model: 'm', usd: 0 };
}

const T0 = 1_000_000_000_000; // fixed epoch base so tests are deterministic
const BEAT = 30_000;

/** Run one beat for a single agent; returns its decision. */
function beat(b, id, s, progressing, now, lastWorkAt) {
  return b.tick([{ agentId: id, sample: s, progressing, lastWorkAt }], now)[0];
}

// ── regression: pre-existing trips still fire ────────────────────────────────

test('repeated identical tool calls trip the loop arm', () => {
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { cmd: 'same' });
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /looping/);
});

test('error storm trips', () => {
  const b = makeBreaker();
  for (let i = 0; i < 5; i++) b.recordError('a');
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /error storm/);
});

test('errors with no success between them still trip the storm', () => {
  const b = makeBreaker();
  for (let i = 0; i < 3; i++) b.recordError('a', 'repl_main_thread');
  b.recordApiSuccess('a', 'repl_main_thread'); // that turn recovered
  for (let i = 0; i < 5; i++) b.recordError('a', 'repl_main_thread');
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /error storm: 5 consecutive api errors$/);
});

test('a success from another query_source does not end the run of errors', () => {
  // An outage on the main model: each turn a side call gets through, then the
  // main request gives up. Only a main loop success shows the main loop recovered.
  const b = makeBreaker();
  for (let i = 0; i < 5; i++) {
    b.recordApiSuccess('a', 'compact');
    b.recordError('a', 'repl_main_thread');
  }
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /error storm: 5/);
  // A success from the main loop itself does end it.
  const c = makeBreaker();
  for (let i = 0; i < 5; i++) c.recordError('a', 'repl_main_thread');
  c.recordApiSuccess('a', 'repl_main_thread');
  assert.equal(beat(c, 'a', null, true, T0).state.level, 'healthy');
});

test('token velocity spike trips on the second sample when nothing else shows work', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  const d = beat(b, 'a', sample('a', T0 + BEAT, 40_000), false, T0 + BEAT); // 80k/min
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /velocity/);
});

// ── #770: speed alone is no loop ───────────────────────────────────────────
// Research read several web pages at once (Claude reads each with Haiku) and
// went past 60,000 output tokens a minute, mid task, with its last tool call
// minutes old. Each sign of work keeps the velocity arm quiet; with none of
// them it still trips.

test('#770: a distinct tool call in the last 5 minutes exempts the velocity trip', () => {
  const b = makeBreaker();
  b.recordToolUse('a', 'WebFetch', { url: 'https://example.com/a' }, T0 - 3 * 60_000);
  beat(b, 'a', sample('a', T0, 0), false, T0);
  const d = beat(b, 'a', sample('a', T0 + BEAT, 34_000), false, T0 + BEAT); // 68k/min
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
  const d2 = beat(b, 'a', sample('a', T0 + 2 * BEAT, 68_000), false, T0 + 2 * BEAT);
  assert.equal(d2.state.level, 'healthy', 'two fast beats in a row are still work');
});

test('#770: hive messages or memory, a changed work folder, or the owner talking each exempt it', () => {
  const run = (setup, progressing, lastWorkAt) => {
    const b = makeBreaker();
    setup(b);
    beat(b, 'a', sample('a', T0, 0), progressing, T0, lastWorkAt);
    return beat(b, 'a', sample('a', T0 + BEAT, 40_000), progressing, T0 + BEAT, lastWorkAt).state.level;
  };
  assert.equal(run(() => {}, true, undefined), 'healthy', 'progressing');
  assert.equal(run(() => {}, false, T0 + BEAT - 60_000), 'healthy', 'work folder changed');
  assert.equal(run((b) => b.recordUserPrompt('a', T0 - 1000), false, undefined), 'healthy', 'owner prompt');
});

test('#770: a tool call older than 5 minutes no longer exempts it', () => {
  const b = makeBreaker();
  b.recordToolUse('a', 'WebFetch', { url: 'https://example.com/a' }, T0 - 6 * 60_000);
  beat(b, 'a', sample('a', T0, 0), false, T0);
  const d = beat(b, 'a', sample('a', T0 + BEAT, 40_000), false, T0 + BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /velocity/);
});

// ── fix 3: no-progress needs 2 consecutive tripping beats ───────────────────

test('no-progress does NOT trip on a single beat (debounce)', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  const d = beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('sustained no-progress still trips (second consecutive beat)', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 1000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /no-progress/);
});

test('a progressing beat resets the no-progress debounce', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);       // count 1
  beat(b, 'a', sample('a', T0 + 2 * BEAT, 600), true, T0 + 2 * BEAT); // reset
  const d = beat(b, 'a', sample('a', T0 + 3 * BEAT, 1100), false, T0 + 3 * BEAT); // count 1 again
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('an idle beat resets the no-progress debounce: lone bursts never add up', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);         // a lone burst: count 1
  beat(b, 'a', sample('a', T0 + 2 * BEAT, 500), false, T0 + 2 * BEAT); // idle, no new output
  const d = beat(b, 'a', sample('a', T0 + 3 * BEAT, 900), false, T0 + 3 * BEAT); // another lone burst
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
  // And so on all afternoon: idle, burst, idle, burst. Each burst stands alone.
  let out = 900;
  for (let i = 4; i < 12; i += 2) {
    beat(b, 'a', sample('a', T0 + i * BEAT, out), false, T0 + i * BEAT);
    out += 400;
    const burst = beat(b, 'a', sample('a', T0 + (i + 1) * BEAT, out), false, T0 + (i + 1) * BEAT);
    assert.equal(burst.state.level, 'healthy', `burst at beat ${i + 1}: ${burst.state.reason}`);
  }
});

// ── fix 1: compaction exemption ──────────────────────────────────────────────

test('compaction exempts the no-progress trip', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordCompactStart('a', T0 + 1);
  // Two beats of token burst with stale coordination — would trip without the fix.
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('compaction exempts the velocity trip', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), true, T0);
  b.recordCompactStart('a', T0 + 1);
  const d = beat(b, 'a', sample('a', T0 + BEAT, 40_000), true, T0 + BEAT); // 80k/min burst
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('trips resume after compaction end + trailing grace', () => {
  const b = makeBreaker();
  const GRACE = 120_000; // must cover POST_COMPACT_GRACE_MS
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordCompactStart('a', T0 + 1);
  b.recordCompactEnd('a', T0 + 2);
  const t1 = T0 + GRACE + BEAT;
  const t2 = t1 + BEAT;
  beat(b, 'a', sample('a', t1, 5000), false, t1);
  const d = beat(b, 'a', sample('a', t2, 6000), false, t2);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
});

test('compaction safety cap: exemption expires even without PostCompact', () => {
  const b = makeBreaker();
  const CAP = 10 * 60_000; // must exceed COMPACT_GRACE_MS
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordCompactStart('a', T0 + 1); // PostCompact never arrives
  const t1 = T0 + CAP + BEAT;
  const t2 = t1 + BEAT;
  beat(b, 'a', sample('a', t1, 5000), false, t1);
  const d = beat(b, 'a', sample('a', t2, 6000), false, t2);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
});

test('recordCompactEnd without a compaction in flight is a no-op', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordCompactEnd('a', T0 + 1); // e.g. SessionStart on a fresh session
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 1000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`); // still trips normally
});

// ── fix 2: recent distinct tool activity counts as progress ─────────────────

test('recent distinct tool calls exempt the no-progress trip', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  // Varied tool stream (background workflow / interactive work) right before each beat.
  b.recordToolUse('a', 'Read', { file: 'x' }, T0 + BEAT - 1000);
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT);
  b.recordToolUse('a', 'Read', { file: 'y' }, T0 + 2 * BEAT - 1000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

// -- fix 4: the agent's own working directory counts as progress ------------
//
// `progressing` is computed from coordination files only - inbox, outbox and
// memory.md. An agent editing, building and committing touches none of them,
// so a working agent read as wedged. These three pin the whole behaviour: it
// counts, staleness still trips, and a caller that reports nothing is
// unaffected.

test('a recently changed working directory counts as progress', () => {
  const b = makeBreaker();
  // No coordination, no tool events - only the workspace moving. This is the
  // shape that misfired: real work, invisible to every signal the arm had.
  beat(b, 'a', sample('a', T0, 0), false, T0, T0 - 1000);
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT, T0 + BEAT - 1000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT, T0 + 2 * BEAT - 1000);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('a STALE working directory still trips the no-progress arm', () => {
  const b = makeBreaker();
  const stale = T0 - 10 * 60_000; // older than PROGRESS_TOOL_WINDOW_MS
  beat(b, 'a', sample('a', T0, 0), false, T0, stale);
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT, stale);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT, stale);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /no-progress/);
});

test('an ABSENT lastWorkAt behaves exactly as before', () => {
  const b = makeBreaker();
  // A caller with no workspace notion for this agent omits the field entirely.
  // Nothing about that agent may change, or the fix would alter behaviour for
  // every provider that reports nothing.
  beat(b, 'a', sample('a', T0, 0), false, T0);
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /no-progress/);
});

test('REPEATED identical tool calls do not count as progress', () => {
  const b = makeBreaker();
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 - 10 * 60_000); // distinct stamp long ago
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 + BEAT - 1000); // repeat — no fresh stamp
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 + 2 * BEAT - 1000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 1000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /no-progress/);
});

// ── toolKey stays cheap AND discriminating on huge inputs ────────────────────

test('huge identical Write inputs still register as repeats (loop arm)', () => {
  const b = makeBreaker();
  const huge = { file_path: '/x.txt', content: 'A'.repeat(1_000_000) };
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Write', huge);
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /looping/);
});

test('huge inputs differing early still count as distinct calls', () => {
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) {
    b.recordToolUse('a', 'Write', { file_path: `/f${i}.txt`, content: 'A'.repeat(500_000) });
  }
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

// #377: Bash commands routinely open with a long identical preamble (absolute
// paths, a cd, an interpreter invocation). Under the old `slice(0, 200)` key,
// commands first differing past that horizon collided, and nine DIFFERENT
// measurements in a row constrained the agent doing the most careful work.
test('inputs differing LATE (past the old 200-char horizon) count as distinct calls', () => {
  const b = makeBreaker();
  // ~310-char shared preamble, in the shape of the reported repro
  const preamble = 'SP=/private/tmp/claude-501/-Users-me-Documents-Projects/0000000-0000-0000-0000-000000000000/scratchpad\n'
    + "python3 - <<'PY'\nimport json\n"
    + 'SP="/private/tmp/claude-501/-Users-me-Documents-Projects/0000000-0000-0000-0000-000000000000/scratchpad"\n'
    + 'doc = json.load(open(SP + "/edit.otio"))\n';
  for (let i = 0; i < 9; i++) {
    b.recordToolUse('a', 'Bash', { command: `${preamble}print(measure_${i}(doc))\nPY` });
  }
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('identical long-preamble calls still trip the loop arm (no strictness lost)', () => {
  const b = makeBreaker();
  const cmd = 'SP=/private/tmp/claude-501/very/long/identical/path\n' + 'x'.repeat(400);
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { command: cmd });
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
});

test('strings capped at 4096 still key equal when they differ only past the cap', () => {
  // The cap bounds serialization work on the hook reply path; inputs that
  // differ only beyond it are indistinguishable BY DESIGN (bounded work wins
  // at that size), and must at least behave consistently: same key, counted
  // as repeats — never a crash or a flapping key.
  const b = makeBreaker();
  const head = 'y'.repeat(5000);
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { command: head + `tail_${i}` });
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
});

// ── recovery still works ─────────────────────────────────────────────────────

test('a healthy beat de-escalates one level', () => {
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { cmd: 'same' });
  beat(b, 'a', null, true, T0);                       // → steering
  b.recordToolUse('a', 'Read', { file: 'new' });       // distinct call clears the loop
  const d = beat(b, 'a', null, true, T0 + BEAT);
  assert.equal(d.state.level, 'healthy');
});

// ── #376: a live human conversation counts as progress ──────────────────────
// A conversation is prose in, prose out — no hive files, no tool spans — and
// the measured incidents fired 19s and 30s after an operator prompt, while the
// file-based progress signal had been stale for over an hour.

test('a recent human prompt exempts the no-progress trip (mid-conversation)', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  // The incident shape: operator prompts ~30s before each beat; the agent
  // answers in prose (Δoutput > 0) and touches nothing else.
  b.recordUserPrompt('a', T0 + BEAT - 30_000);
  beat(b, 'a', sample('a', T0 + BEAT, 800), false, T0 + BEAT);
  b.recordUserPrompt('a', T0 + 2 * BEAT - 19_000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 1600), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('one prompt covers a long answer for the whole progress window', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordUserPrompt('a', T0 + 1000); // one question, then a long prose answer
  for (let i = 1; i <= 9; i++) { // 9 beats = 4.5 min, inside the 300s window
    const t = T0 + i * BEAT;
    const d = beat(b, 'a', sample('a', t, i * 700), false, t);
    assert.equal(d.state.level, 'healthy', `beat ${i}: ${d.state.reason}`);
  }
});

test('the conversation clock EXPIRES: a stale prompt does not blind the arm', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordUserPrompt('a', T0); // one prompt, then the agent burns tokens alone
  const t1 = T0 + 320_000;     // past the 300s window
  const t2 = t1 + BEAT;
  beat(b, 'a', sample('a', t1, 5000), false, t1);
  const d = beat(b, 'a', sample('a', t2, 6000), false, t2);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
});

test('a human prompt does not exempt the loop or error-storm arms', () => {
  const b = makeBreaker();
  b.recordUserPrompt('a', T0 - 1000);
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { cmd: 'same' });
  assert.equal(beat(b, 'a', null, true, T0).state.level, 'steering'); // loop still trips
  // The velocity arm is exempt since #770: a live conversation is a sign of work.
});

// ── fix 2: recent distinct tool activity counts as progress ─────────────────

test('recent distinct tool calls exempt the no-progress trip', () => {
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  // Varied tool stream (background workflow / interactive work) right before each beat.
  b.recordToolUse('a', 'Read', { file: 'x' }, T0 + BEAT - 1000);
  beat(b, 'a', sample('a', T0 + BEAT, 5000), false, T0 + BEAT);
  b.recordToolUse('a', 'Read', { file: 'y' }, T0 + 2 * BEAT - 1000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 9000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

test('REPEATED identical tool calls do not count as progress', () => {
  const b = makeBreaker();
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 - 10 * 60_000); // distinct stamp long ago
  beat(b, 'a', sample('a', T0, 0), false, T0);
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 + BEAT - 1000); // repeat — no fresh stamp
  beat(b, 'a', sample('a', T0 + BEAT, 500), false, T0 + BEAT);
  b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 + 2 * BEAT - 1000);
  const d = beat(b, 'a', sample('a', T0 + 2 * BEAT, 1000), false, T0 + 2 * BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /no-progress/);
});

// ── toolKey stays cheap AND discriminating on huge inputs ────────────────────

test('huge identical Write inputs still register as repeats (loop arm)', () => {
  const b = makeBreaker();
  const huge = { file_path: '/x.txt', content: 'A'.repeat(1_000_000) };
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Write', huge);
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'steering');
  assert.match(d.state.reason, /looping/);
});

test('huge inputs differing early still count as distinct calls', () => {
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) {
    b.recordToolUse('a', 'Write', { file_path: `/f${i}.txt`, content: 'A'.repeat(500_000) });
  }
  const d = beat(b, 'a', null, true, T0);
  assert.equal(d.state.level, 'healthy', `reason: ${d.state.reason}`);
});

// ── recovery still works ─────────────────────────────────────────────────────

test('a healthy beat de-escalates one level', () => {
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { cmd: 'same' });
  beat(b, 'a', null, true, T0);                       // → steering
  b.recordToolUse('a', 'Read', { file: 'new' });       // distinct call clears the loop
  const d = beat(b, 'a', null, true, T0 + BEAT);
  assert.equal(d.state.level, 'healthy');
});

// ── no settings (owner, 2026-12-21) ─────────────────────────────────────────

test('a member that keeps looping is held at constrained, never ended', () => {
  // Value: protects=the guard never ends a member, whatever an older version saved ("Stop at once"); fails_when=the ladder climbs past constrained or a beat acts again on a held member; why_new=the hard stop setting is gone; seam=none
  const b = makeBreaker();
  for (let i = 0; i < 8; i++) b.recordToolUse('a', 'Bash', { cmd: 'same' });
  const seen = [];
  for (let i = 0; i < 6; i++) {
    b.recordToolUse('a', 'Bash', { cmd: 'same' }, T0 + i * BEAT);
    const d = beat(b, 'a', null, true, T0 + i * BEAT);
    seen.push(`${d.state.level}:${d.action}`);
  }
  assert.deepEqual(seen, ['steering:steer', 'constrained:constrain', 'constrained:none', 'constrained:none', 'constrained:none', 'constrained:none']);
});

test('the app starts the guard with no settings, so a saved Off or limit is ignored', () => {
  // Value: protects=an office that had switched the guard off or set its own limits gets it back at the defaults; fails_when=the breaker reads the saved config again; why_new=the settings are gone but old values stay in config.json; seam=source pin, index.ts needs Electron
  const index = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.ts'), 'utf8');
  assert.match(index, /const breaker = new CircuitBreaker\(\);/);
  assert.equal(CircuitBreaker.length, 0, 'it takes no config');
});

test('a trip hands the report what the breaker knew: the limit and the error run', () => {
  // Value: protects=an error storm report tells a run that never cleared from a real storm (issue 661); fails_when=diagnosis loses the limit, the statuses or the run's times, or a distinct tool call leaves an old run behind; why_new=issue 661; seam=none
  const b = makeBreaker();
  b.recordToolUse('a', 'Bash', { cmd: 'ls' }, T0);
  b.recordApiSuccess('a', 'compact', T0 + 1_000);
  b.recordError('a', 'repl_main_thread', 529, T0 + 10_000);
  b.recordError('a', 'repl_main_thread', undefined, T0 + 20_000);
  for (let i = 0; i < 6; i++) b.recordError('a', 'repl_main_thread', 500, T0 + 30_000 + i);
  b.recordApiSuccess('a', 'compact', T0 + 40_000); // a side call got through; the run goes on
  const d = b.diagnosis('a', 'error-storm');
  assert.deepEqual(
    { limit: d.limit, hits: d.hits, codes: d.errorCodes, start: d.errorRunStartedAt, last: d.lastErrorAt, ok: d.lastApiSuccessAt, tool: d.lastDistinctToolAt },
    { limit: 5, hits: 8, codes: [500, 500, 500, 500, 500], start: T0 + 10_000, last: T0 + 30_005, ok: T0 + 40_000, tool: T0 }
  );
  assert.equal(b.diagnosis('a', 'repeat').limit, 8);
  b.recordToolUse('a', 'Read', { file: 'x' }, T0 + 50_000);
  const after = b.diagnosis('a', 'error-storm');
  assert.deepEqual([after.hits, after.errorCodes, after.errorRunStartedAt], [0, [], 0], 'a distinct tool call ends the run and its details');
  b.recordToolUse('a', 'Read', { file: 'x' }, T0 + 60_000);
  assert.equal(b.diagnosis('a', 'repeat').tool, 'Read');
});

// ── issue 674: beats the Mac's sleep spread apart are not consecutive ───────

test('a sleeping Mac waking for a moment every 15 minutes never steers or holds a member', () => {
  // Value: protects=a member is not held back, and no loop-agent report is sent, because the Mac slept; fails_when=beats far apart count as consecutive; why_new=issue 674: the steer and the constrain each ran in a 2 second dark wake, 908 s apart (pmset log, 2026-11-01); seam=none
  const b = makeBreaker();
  const NAP = 15 * 60_000;
  let out = 0;
  for (let i = 0; i < 6; i++) {
    const now = T0 + i * NAP;
    // Each wake finds output written since the last one, and every progress clock stale.
    const d = beat(b, 'pam', sample('pam', now, out), false, now);
    out += 800;
    assert.equal(d.state.level, 'healthy', `wake ${i}: ${d.state.reason}`);
    assert.equal(d.action, 'none');
  }
});

test('after a gap, a member still burning tokens with no progress trips once beats run again', () => {
  // Value: protects=the gap only starts the run over, so a member truly stuck after the Mac wakes is still caught; fails_when=a gap blinds the arm; why_new=issue 674; seam=none
  const b = makeBreaker();
  beat(b, 'a', sample('a', T0, 0), false, T0);
  const woke = T0 + 20 * 60_000;
  assert.equal(beat(b, 'a', sample('a', woke, 500), false, woke).state.level, 'healthy', 'the beat after the gap starts a new run');
  const d = beat(b, 'a', sample('a', woke + BEAT, 1000), false, woke + BEAT);
  assert.equal(d.state.level, 'steering', `reason: ${d.state.reason}`);
  assert.match(d.state.reason, /no-progress/);
});

// ── issue 897: a slow repeat is waiting, not a loop ─────────────────────────

const MIN = 60_000;
/** The same call `n` times, `gap` apart from `from`; returns the last one's time. */
function same(b, n, gap, from = T0) {
  for (let i = 0; i < n; i++) b.recordToolUse('a', 'ScheduleWakeup', { delaySeconds: 60 }, from + i * gap);
  return from + (n - 1) * gap;
}

test('the same call minutes apart is waiting, not a loop', () => {
  // Value: protects=a member checking on something every few minutes is not held back mid task; fails_when=repeats count however far apart; why_new=issue 897, 8 calls over at least 15 minutes; seam=none
  for (const gap of [2 * MIN, 60 * MIN]) {
    const b = makeBreaker();
    for (let i = 0; i < 20; i++) {
      const at = same(b, 1, 0, T0 + i * gap);
      assert.equal(beat(b, 'a', null, true, at + 1_000).state.level, 'healthy', `call ${i + 1}, ${gap / MIN} min apart`);
    }
  }
});

test('eight in ten minutes is a loop, one second more is not', () => {
  // Value: protects=the edge of the window; fails_when=it moves by accident; why_new=issue 897; seam=none
  const loop = makeBreaker();
  const at = same(loop, 8, 85_000); // 9 min 55 s
  assert.equal(beat(loop, 'a', null, true, at).state.level, 'steering');
  const wait = makeBreaker();
  same(wait, 8, 86_000); // 10 min 2 s
  assert.equal(beat(wait, 'a', null, true, T0 + 7 * 86_000).state.level, 'healthy');
});

test('a member who stops after the warning is never held back, and is well again when the loop is ten minutes old', () => {
  // Value: protects=the warning is a real chance to stop; fails_when=the same eight calls trip a second beat; why_new=issue 897, held back at exactly 8; seam=none
  const b = makeBreaker();
  const at = same(b, 8, 1_000);
  const first = beat(b, 'a', null, true, at + BEAT);
  assert.deepEqual([first.state.level, first.action], ['steering', 'steer']);
  let said = 0;
  for (let t = at + 2 * BEAT; t < at + 9 * MIN; t += BEAT) {
    const d = beat(b, 'a', null, true, t);
    assert.equal(d.state.level, 'steering', 'not held back, nor told it is over yet');
    if (d.action !== 'none') said += 1;
  }
  assert.equal(said, 0, 'warned once');
  assert.equal(beat(b, 'a', null, true, at + 10 * MIN + BEAT).state.level, 'healthy');
});

test('one more of the same call after the warning holds the member back', () => {
  // Value: protects=a real loop is still held back; fails_when=the wait for a new repeat never ends; why_new=issue 897; seam=none
  const b = makeBreaker();
  const at = same(b, 8, 1_000);
  assert.equal(beat(b, 'a', null, true, at + BEAT).action, 'steer');
  same(b, 1, 0, at + BEAT + 5_000);
  const d = beat(b, 'a', null, true, at + 2 * BEAT);
  assert.deepEqual([d.state.level, d.action], ['constrained', 'constrain']);
  assert.match(d.state.reason, /looping: 9× identical tool call \(ScheduleWakeup\)/);
  assert.equal(b.diagnosis('a', 'repeat').hits, 9, 'the report counts what tripped it');
  // Another step is the end of it, one level a beat, as before.
  b.recordToolUse('a', 'Read', { file: 'inbox' }, at + 2 * BEAT + 1_000);
  assert.equal(beat(b, 'a', null, true, at + 3 * BEAT).state.level, 'steering');
  assert.equal(beat(b, 'a', null, true, at + 4 * BEAT).state.level, 'healthy');
});

test('a repeat that has stopped never hides another problem', () => {
  // Value: protects=an error storm during the wait after a warning still counts; fails_when=the repeat check returns early; why_new=issue 897; seam=none
  const b = makeBreaker();
  const at = same(b, 8, 1_000);
  beat(b, 'a', null, true, at + BEAT);
  for (let i = 0; i < 5; i++) b.recordError('a', 'repl_main_thread', 500, at + BEAT + i);
  const d = beat(b, 'a', null, true, at + 2 * BEAT);
  assert.equal(d.state.level, 'constrained');
  assert.match(d.state.reason, /error storm/);
});

test('a loop right at the edge of the window is warned once and then held, never warned over and over', () => {
  // Value: protects=a member and Michael are not sent the same warning all day; fails_when=a run that was warned falls out of the window between two calls and starts again; why_new=issue 897, a call every 80 to 85 s sent up to 357 messages in 8 hours; seam=none
  for (const gap of [80_000, 84_000, 85_000]) {
    const b = makeBreaker();
    const actions = [];
    let next = T0;
    for (let t = T0; t < T0 + 120 * MIN; t += BEAT) {
      for (; next <= t; next += gap) same(b, 1, 0, next);
      const d = beat(b, 'a', null, true, t);
      if (d.action !== 'none') actions.push(d.action);
    }
    assert.deepEqual(actions, ['steer', 'constrain'], `a call every ${gap / 1000} s`);
  }
});

test('ten quiet minutes end a run: the next repeat starts a new count', () => {
  // Value: protects=one check long after a warning does not hold a member back; fails_when=a warned run never ends; why_new=issue 897; seam=none
  const b = makeBreaker();
  const at = same(b, 8, 1_000);
  assert.equal(beat(b, 'a', null, true, at + BEAT).action, 'steer');
  assert.equal(beat(b, 'a', null, true, at + 11 * MIN).state.level, 'healthy');
  same(b, 1, 0, at + 12 * MIN);
  assert.equal(beat(b, 'a', null, true, at + 12 * MIN + BEAT).state.level, 'healthy');
});

process.exit(failures ? 1 : 0);
