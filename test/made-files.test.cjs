'use strict';

/**
 * A member clears out files it just made without asking (owner, 2026-12-31);
 * anything older, anyone else's, or that the app can't prove still asks.
 * Real files and a real shell: the proof is the file system's own times.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
const { HookServer } = loadTs('src/main/hooks.ts');
const { HiveManager } = loadTs('src/main/hive.ts');
const { MemberAskStore } = loadTs('src/main/memberAsks.ts');

const posix = { skip: process.platform !== 'darwin' && 'the shell and creation times of a Mac' };
const wait = (ms = 15) => new Promise((r) => setTimeout(r, ms));

async function office(t) {
  // Outside the temp folders: those are the member's own and never ask.
  const home = fs.mkdtempSync(path.join(__dirname, '..', '.made-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'nick', name: 'Nick', cwd: home });
  const server = new HookServer(hive, () => null, () => ({ harnessHome: home }));
  t.after(() => server.stop());
  const store = new MemberAskStore({ path: path.join(home, 'asks.json'), tell() {}, changed() {} });
  server.memberAsks = store;
  const biz = path.join(home, 'biz');
  fs.mkdirSync(biz);
  await wait();
  let n = 0;
  const hook = (event, command, id, agent) => server.handle({ hook_event_name: event, agent_id: agent, tool_name: 'Bash', tool_input: { command }, cwd: biz, tool_use_id: id });
  /** Runs a command as a member would; false when it was held for the owner. */
  const run = async (command, agent = 'nick') => {
    const id = `u${++n}`;
    if (hook('PreToolUse', command, id, agent)?.hookSpecificOutput?.permissionDecision === 'deny') return false;
    spawnSync('/bin/bash', ['-c', command], { cwd: biz });
    hook('PostToolUse', command, id, agent);
    await wait();
    return true;
  };
  const clears = (dir = 'run/results') => server.made.madeAll('nick', path.join(biz, dir), `rm ${dir}/*`);
  return { home, biz, server, store, run, hook, clears };
}

const MAKE = 'mkdir -p run/results && echo a > run/results/a.json && echo b > run/results/b.json';

test('a member clears out results it just made, with no card', posix, async (t) => {
  const o = await office(t);
  assert.ok(await o.run(MAKE));
  // As it was seen live: names set in the command, a copy, and a run after it.
  assert.ok(await o.run(`N="${o.biz}/run"; cp -R "$N/results/a.json" "$N/copy.json"; cmp "$N/results/a.json" "$N/copy.json" && rm "$N"/results/*.json; cd "$N"; ls`));
  assert.deepEqual(fs.readdirSync(path.join(o.biz, 'run/results')), []);
  assert.ok(await o.run('echo c > run/results/c.json'));
  assert.ok(await o.run('find run/results -name "*.json" -delete'));
  assert.equal(o.store.waiting().length, 0);
});

test('files someone else made, changed or put there still ask', posix, async (t) => {
  const o = await office(t);
  const asks = async (why, before, command = 'rm run/results/*') => {
    fs.rmSync(path.join(o.biz, 'run'), { recursive: true, force: true });
    await o.run(MAKE);
    assert.ok(o.clears(), 'control: untouched, it would not ask');
    await before();
    await wait();
    assert.equal(await o.run(command), false, why);
  };
  await asks('the owner added a file', () => fs.writeFileSync(path.join(o.biz, 'run/results/mine.txt'), 'x'));
  await asks('the owner changed a file', () => fs.appendFileSync(path.join(o.biz, 'run/results/a.json'), 'x'));
  await asks('a teammate added a file', () => o.run('echo t > run/results/t.json', 'pam'));
  await asks('a file from before was moved in', async () => {
    fs.writeFileSync(path.join(o.biz, 'plan.txt'), 'x');
    await wait();
    await o.run('mv plan.txt run/results/');
  });
  await asks('moved in, then rewritten', async () => {
    fs.writeFileSync(path.join(o.biz, 'plan.txt'), 'x');
    await wait();
    await o.run('mv plan.txt run/results/');
    await o.run("sed -i '' s/x/y/ run/results/plan.txt");
  });
  await asks('a link inside', () => o.run('python3 -c "import os; os.sym" ; ln -s /etc run/results/etc'));
});

test('an older folder, and a folder made by the owner, still ask', posix, async (t) => {
  const o = await office(t);
  fs.mkdirSync(path.join(o.biz, 'docs'));
  await wait();
  await o.run('echo a > docs/a.txt');
  assert.equal(await o.run('rm docs/*'), false);
});

test('a command that could reach outside the folder still asks', posix, async (t) => {
  const o = await office(t);
  fs.mkdirSync(path.join(o.biz, 'docs'));
  fs.writeFileSync(path.join(o.biz, 'docs/plan.txt'), 'x');
  await wait();
  await o.run(MAKE);
  assert.ok(o.clears(), 'control');
  for (const c of [
    'mv docs/plan.txt run/results/ && rm run/results/*',
    'rm run/results/*/../../../docs/*',
    'rm run/results/{*,../../docs/*}',
    'rm run/results/.*/*',
    'rm run/results/* docs/*',
    'cd nowhere; rm run/results/*',
    'ls docs/* | xargs rm run/results/*',
    'find run/results -name "*.json" -exec rm {} docs/plan.txt \\;',
    'rm run/results/*; git reset --hard',
    'rm -rf run/results',
    'rm "$X"/*'
  ]) assert.equal(await o.run(c), false, c);
  assert.ok(fs.existsSync(path.join(o.biz, 'docs/plan.txt')));
  assert.equal(fs.readdirSync(path.join(o.biz, 'run/results')).length, 2);
});

test('what the app put there, and what was made long ago or before a restart, still asks', posix, async (t) => {
  const o = await office(t);
  await o.run('mkdir -p "From teammates/results" && echo a > "From teammates/results/a"');
  assert.equal(o.clears('From teammates/results'), false);
  assert.equal(await o.run('rm "From teammates/results/"*'), false);
  await o.run(MAKE);
  const { MadeFiles, MADE_KEEP_MS } = loadTs('src/main/madeFiles.ts');
  assert.equal(new MadeFiles().madeAll('nick', path.join(o.biz, 'run/results'), 'rm run/results/*'), false, 'after a restart');
  let at = Date.now();
  const m = new MadeFiles(() => at);
  m.started('nick', 'a', 'mkdir later');
  fs.mkdirSync(path.join(o.biz, 'later'));
  await wait();
  at = Date.now(); m.ended('a');
  assert.equal(m.madeAll('nick', path.join(o.biz, 'later'), 'rm later/*'), true);
  at += MADE_KEEP_MS + 1000;
  m.started('nick', 'b', 'ls');
  assert.equal(m.madeAll('nick', path.join(o.biz, 'later'), 'rm later/*'), false, 'too long ago');
});
