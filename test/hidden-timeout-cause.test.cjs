'use strict';

/**
 * A background check that times out says what Claude's screen showed (issue
 * 803): a Windows hire check timed out on 0.5.8 and the report could not tell
 * Claude Code retrying an overloaded or limited API from a slow answer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const HC = loadTs('src/main/hiddenClaude.ts');
const R = loadTs('src/shared/failureReport.ts');

test('the screen check names a retry, an overloaded API and a rate limit (issue 803)', () => {
  // Value: protects=a timed out check's screen is read into a fixed word; fails_when=Claude Code's retry lines read as other; why_new=issue 803; seam=none; no_claim=every Claude Code version's exact words
  const cases = [
    ['  API Error (529 {"type":"error","error":{"type":"overloaded_error"}}) · Retrying in 4 seconds… (attempt 2/10)', 'overloaded'],
    ['  API Error (429 {"type":"error","error":{"type":"rate_limit_error"}}) · Retrying in 3 seconds… (attempt 1/10)', 'rate-limited'],
    ['  Claude usage limit reached. Your limit will reset at 5pm', 'rate-limited'],
    ['  API Error (Connection error.) · Retrying in 1 seconds… (attempt 1/10)', 'retrying'],
    // Claude Code draws words with cursor moves.
    ['  Retrying\x1b[1Cin\x1b[1C8\x1b[1Cseconds', 'retrying'],
    ['> Is this a distinct job?\r\n✻ Thinking…', 'other']
  ];
  for (const [screen, cause] of cases) assert.equal(HC.hiddenExitCause(screen), cause, screen);
});

test('a timed out check logs its screen word with the timeout, and nothing else changes (issue 803)', () => {
  // Value: protects=callers log the timeout with what the screen showed, while every other error is logged as before; fails_when=the cause is dropped or another error's text changes; why_new=issue 803; seam=none
  assert.equal(R.hiddenFailReason({ ok: false, error: 'hidden session timed out', exitCause: 'overloaded' }), 'hidden session timed out: overloaded');
  assert.equal(R.hiddenFailReason({ ok: false, error: 'hidden session timed out', exitCause: 'other' }), 'hidden session timed out');
  assert.equal(R.hiddenFailReason({ ok: false, error: 'hidden session timed out' }), 'hidden session timed out');
  assert.equal(R.hiddenFailReason({ ok: false, error: 'engine unavailable', exitCause: 'overloaded' }), 'engine unavailable');
  assert.equal(R.hiddenFailReason({ ok: false }), 'failed');
});

test('a Windows timeout report carries the screen word; a rate limit stays the owner\'s (issue 803)', () => {
  // Value: protects=the next Windows report says timed-out-overloaded or timed-out-retrying, a usage limit is never a report, and elsewhere a stall stays unreported; fails_when=the word is lost, a limit is reported, or a Mac timeout starts reporting; why_new=issue 803; seam=none
  const ev = (reason) => R.classifyLogEvent({ kind: 'hire-check-fallback', reason }, undefined, 'win32');
  assert.deepEqual(ev('hidden session timed out: overloaded'), { kind: 'hidden-call-failed', detail: 'hire-check-fallback:timed-out-overloaded' });
  assert.deepEqual(ev('hidden session timed out: retrying'), { kind: 'hidden-call-failed', detail: 'hire-check-fallback:timed-out-retrying' });
  assert.deepEqual(ev('hidden session timed out'), { kind: 'hidden-call-failed', detail: 'hire-check-fallback:timed-out' });
  assert.equal(ev('hidden session timed out: rate-limited'), null);
  assert.equal(ev('hidden session timed out: signed-out'), null);
  assert.equal(R.classifyLogEvent({ kind: 'hire-check-fallback', reason: 'hidden session timed out: overloaded' }, undefined, 'darwin'), null);
  const report = (detail) => ({
    kind: 'hidden-call-failed', detail, errorName: 'Error', frames: [], fingerprint: '0123456789ab', appVersion: '0.5.9',
    os: 'win32', osVersion: '10.0.26300', arch: 'x64', engine: 'claude', engineVersion: '2.1.341', count: 1
  });
  assert.equal(R.validateReport(report('hire-check-fallback:timed-out-overloaded')), null);
  assert.equal(R.validateReport(report('hire-check-fallback:timed-out-retrying')), null);
});

test('every background check caller logs the timeout through hiddenFailReason (issue 803)', () => {
  // Value: protects=each reported background check carries the screen word, not only the hire check; fails_when=a caller logs result.error directly again; why_new=issue 803; seam=source text; no_claim=the callers' runtime paths (covered by their own tests)
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['src/main/hireCheck.ts', 'src/main/workStyleConvert.ts', 'src/main/standingCheck.ts', 'src/main/fileFitCheck.ts', 'src/main/runCompare.ts']) {
    const src = read(f);
    assert.doesNotMatch(src, /reason: [^,}]*result\.error \?\? 'failed'/, f);
    assert.match(src, /hiddenFailReason\(result\)/, f);
  }
});
