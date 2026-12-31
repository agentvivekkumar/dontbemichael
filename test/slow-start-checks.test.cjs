'use strict';

// Background checks on a busy computer, where Claude needs about half a minute
// before it takes a question (failure reports of 2026-12-31: two checks on one
// Windows computer gave up at 20 and 27 seconds, just before Claude was ready).
// Runs the real checks against a fake `claude` in a real PTY, with their own
// limits, so this file takes that half minute too.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const POSIX = process.platform !== 'win32';

// Transcripts live under ~/.claude/projects; keep this test's out of the real one.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'slow-start-home-'));
process.env.HOME = home;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const { plainWordsCheck } = loadTs('src/main/memberAskWords.ts');
const { ReplyChecker } = loadTs('src/main/replyCheck.ts');
const { projectDir } = loadTs('src/main/transcript.ts');

/** It draws after a while, reads its input ten seconds later, and answers. */
const FAKE = `
const fs = require('fs');
const path = require('path');
const id = process.argv[process.argv.indexOf('--session-id') + 1];
const own = process.env.FAKE_PROJECT_DIR;
// An isolated check keeps its transcripts in its own settings folder.
const dir = process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', path.basename(own)) : own;
const line = (type, text) => JSON.stringify({ type, message: { content: [{ type: 'text', text }] } }) + '\\n';
setTimeout(() => process.stdout.write('Welcome\\r\\n> '), 19000);
setTimeout(() => {
  process.stdin.setRawMode(true);
  let taken = false;
  process.stdin.on('data', (d) => {
    if (taken || !/[\\r\\n]/.test(String(d))) return;
    taken = true;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, id + '.jsonl'), line('user', 'q') + line('assistant', process.env.FAKE_ANSWER));
  });
}, 29000);
`;

function slowClaude(answer) {
  const dir = fs.mkdtempSync(path.join(home, 'bin-'));
  fs.writeFileSync(path.join(dir, 'fake.cjs'), FAKE);
  const bin = path.join(dir, 'claude');
  fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'fake.cjs')}" "$@"\n`, { mode: 0o755 });
  const cwd = fs.mkdtempSync(path.join(home, 'cwd-'));
  const log = [];
  return { log, deps: { cwd: () => cwd, command: () => bin, env: () => ({ FAKE_PROJECT_DIR: projectDir(cwd), FAKE_ANSWER: answer }), log: (e) => log.push(e) } };
}

test('a Claude that needs half a minute to start still answers', { skip: !POSIX, concurrency: true, timeout: 90_000 }, async (t) => {
  await Promise.all([
    t.test('the plain words on a card that asks to run a command', async () => {
      const slow = slowClaude('DOES: Throws away unsaved changes');
      const words = await plainWordsCheck(slow.deps)({ key: 'k1', tool: 'Bash', command: 'git reset --hard', says: '', name: 'Nick' });
      assert.deepEqual([words, slow.log], ['Throws away unsaved changes', []]);
    }),
    t.test('the check that a reply covers every part, with the shared limits', async () => {
      const part = { part: 'opening hours', words: 'When do you open?', wants_reply: true, state: 'answered' };
      const slow = slowClaude(JSON.stringify({ parts: [part] }));
      const r = await new ReplyChecker(slow.deps).parts({ text: 'We open at nine.' }, [{ from: 'ann@example.com', text: 'When do you open?' }]);
      assert.deepEqual([r.failed, slow.log], [undefined, []]);
    })
  ]);
});
