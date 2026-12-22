'use strict';

/**
 * The PermissionRequest hook (docs/designs/member-asks-to-run.md, owner
 * 2026-12-21): the app answers a member's "may I run this?" so it never stalls
 * on a terminal question the owner can't see.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-asks-hook-')));
process.env.CLAUDE_CONFIG_DIR = path.join(home, '.claude');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron, filename: electron, loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const { HookServer } = loadTs('src/main/hooks.ts');
const { HiveManager } = loadTs('src/main/hive.ts');
const { MemberAskStore } = loadTs('src/main/memberAsks.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

let cfg = { harnessHome: home };
async function setup(t, extra = {}) {
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'nick', name: 'Nick', cwd: home });
  const server = new HookServer(hive, () => null, () => cfg);
  t.after(() => server.stop());
  const told = [];
  const store = new MemberAskStore({ path: path.join(home, `asks-${Math.random()}.json`), tell: (to, m) => told.push({ to, ...m }), changed: () => {}, ...extra });
  server.memberAsks = store;
  const ask = (tool, input, more = {}) => server.handle({ hook_event_name: 'PermissionRequest', agent_id: 'nick', tool_name: tool, tool_input: input, cwd: '/w', ...more });
  const pre = (tool, input, more = {}) => server.handle({ hook_event_name: 'PreToolUse', agent_id: 'nick', tool_name: tool, tool_input: input, cwd: '/w', ...more });
  return { hive, server, store, told, ask, pre };
}

const decision = (r) => r && r.hookSpecificOutput && r.hookSpecificOutput.decision;

const refused = (r) => r?.hookSpecificOutput?.permissionDecision === 'deny' ? r.hookSpecificOutput.permissionDecisionReason : null;
const RESET = { command: 'git reset --hard abc', description: 'Reset' };
const logged = (hive) => fs.readFileSync(path.join(hive.root(), 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('a loss waits for the owner before it runs, then runs once', async (t) => {
  // Value: protects=every install asks before work is lost, with no hook of the owner's own; fails_when=the command runs unasked, twice, or never after Allow; why_new=CEO D3; seam=none; no_claim=Claude Code reading the answer (live run)
  const { store, pre } = await setup(t);
  assert.match(refused(pre('Bash', RESET, { tool_use_id: 'u1' })), /^Held for the owner/);
  assert.deepEqual(store.waiting()[0].losses, [{ kind: 'unsaved', where: '/w' }]);
  store.decide(store.waiting()[0].id, 'allow');
  assert.equal(refused(pre('Bash', { ...RESET, description: 'Again' }, { tool_use_id: 'u2' })), null);
  assert.match(refused(pre('Bash', RESET, { tool_use_id: 'u3' })), /^Held/);
});

test('ordinary commands, a cut down frame and other tools pass the first check', async (t) => {
  // Value: protects=members keep working; fails_when=a harmless or unreadable command is refused, or an unread one leaves no trace; why_new=new check; seam=none; no_claim=none beyond protects
  const { hive, store, pre } = await setup(t);
  assert.equal(refused(pre('Bash', { command: 'git status' })), null);
  assert.equal(refused(pre('Bash', { description: 'x' }, { tool_input_trimmed: true })), null);
  assert.equal(store.waiting().length, 0);
  assert.equal(logged(hive).filter((e) => e.kind === 'loss-unread').length, 1);
});

test('PowerShell, Michael and a member in 1:1 are held like anyone', async (t) => {
  // Value: protects=no way round the question by shell, role or 1:1 (P7); fails_when=one of them is let through; why_new=E4 and P7; seam=none; no_claim=a real Windows machine
  const { hive, store, pre } = await setup(t);
  assert.match(refused(pre('PowerShell', { command: 'Remove-Item -Recurse old' })), /^Held/);
  hive.setAgentHold('nick', true);
  assert.match(refused(pre('Bash', RESET)), /^Held/);
  assert.match(refused(pre('Bash', RESET, { agent_id: 'god' })), /^Held/);
  assert.equal(store.waiting().length, 3);
  hive.setAgentHold('nick', false);
});

test('Claude\'s own ask is answered yes for work that loses nothing', async (t) => {
  // Value: protects=the owner's complaint: a cut off or cautious hook never makes a card for harmless work; fails_when=such an ask is held; why_new=owner 2026-12-22; seam=none; no_claim=Claude Code reading the answer (live run)
  const { hive, store, ask } = await setup(t);
  assert.equal(decision(ask('Bash', { command: 'grep -r "git reset --hard" .' })).behavior, 'allow');
  assert.equal(decision(ask('Write', { file_path: '/w/a.md', content: 'x' })).behavior, 'allow');
  assert.equal(decision(ask('mcp__md-mail__read_mail', { mailbox: 'hello' })).behavior, 'allow');
  assert.equal(store.waiting().length, 0);
  assert.equal(logged(hive).filter((e) => e.outcome === 'ran-unasked').length, 2);
});

test('Claude\'s own ask about a loss needs the same yes, once', async (t) => {
  // Value: protects=an owner's own hook on top of the list never makes a second card or a second question; fails_when=a passed call is held again, or a loss with no yes runs; why_new=one yes, two hooks; seam=none; no_claim=none beyond protects
  const { server, store, pre, ask } = await setup(t);
  assert.match(decision(ask('Bash', RESET)).message, /^Held/, 'the first check was cut off');
  store.decide(store.waiting()[0].id, 'allow');
  assert.equal(refused(pre('Bash', RESET, { tool_use_id: 'u1' })), null);
  assert.equal(decision(ask('Bash', RESET)).behavior, 'allow');
  // The owner's own hook refused it after all: the yes is still good.
  server.handle({ hook_event_name: 'PostToolBatch', agent_id: 'nick', tool_calls: [{ tool_use_id: 'u1' }], cwd: '/w' });
  assert.equal(refused(pre('Bash', RESET, { tool_use_id: 'u2' })), null);
  server.handle({ hook_event_name: 'PostToolUse', agent_id: 'nick', tool_name: 'Bash', tool_input: RESET, tool_use_id: 'u2', cwd: '/w' });
  server.handle({ hook_event_name: 'PostToolBatch', agent_id: 'nick', tool_calls: [{ tool_use_id: 'u2' }], cwd: '/w' });
  assert.match(decision(ask('Bash', RESET)).message, /^Held/);
});

test('outside the walls and connectors keep their card; question tools and cut down asks keep the prompt', async (t) => {
  // Value: protects=the default yes never opens the walls or a connected service; fails_when=either runs unasked, or a question tool is answered by the app; why_new=the default is now yes; seam=none; no_claim=none beyond protects
  const { store, ask } = await setup(t);
  assert.equal(decision(ask('Bash', { command: 'ls', dangerouslyDisableSandbox: true })).behavior, 'deny');
  assert.equal(store.waiting()[0].outside, true);
  assert.equal(decision(ask('mcp__claude_ai_Drive__create_file', { name: 'x' })).behavior, 'deny');
  assert.equal(store.waiting().length, 2);
  assert.deepEqual(ask('AskUserQuestion', { questions: [] }), {});
  assert.deepEqual(ask('ExitPlanMode', {}), {});
  assert.deepEqual(ask('Bash', RESET, { cwd: '' }), {});
  assert.deepEqual(ask('Bash', RESET, { tool_input_trimmed: true }), {});
});

test('Michael is held as any member is, even where an older version left auto mode off', async (t) => {
  // Value: protects=Michael never stops in his terminal on a question; fails_when=a stored autoMode: false is read again and his asks go unanswered; why_new=owner 2026-12-21, the Autonomy setting is gone; seam=none; no_claim=none beyond protects
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', cwd: home, isGod: true });
  const server = new HookServer(hive, () => null, () => cfg);
  t.after(() => server.stop());
  server.memberAsks = new MemberAskStore({ path: path.join(home, 'asks-god.json'), tell: () => {}, changed: () => {} });
  const ask = () => server.handle({ hook_event_name: 'PermissionRequest', agent_id: 'god', tool_name: 'Bash', tool_input: { command: 'git reset --hard' }, cwd: home });
  cfg = { harnessHome: home, autoMode: false };
  assert.equal(decision(ask()).behavior, 'deny');
  cfg = { harnessHome: home };
  assert.equal(decision(ask()).behavior, 'deny');
});

test('a store that cannot save refuses, naming Michael', async (t) => {
  // Value: protects=fail closed: a broken store never lets a call run; fails_when=the error escapes or becomes allow; why_new=new hook; seam=none; no_claim=none beyond protects
  const { server } = await setup(t);
  server.memberAsks = new MemberAskStore({ path: path.join(home, 'no', 'such', 'dir', 'asks.json'), tell: () => {}, changed: () => {} });
  const r = server.handle({ hook_event_name: 'PermissionRequest', agent_id: 'nick', tool_name: 'Bash', tool_input: { command: 'git reset --hard' }, cwd: home });
  assert.equal(decision(r).behavior, 'deny');
  assert.match(decision(r).message, /could not ask the owner/);
});

test('every member session installs the hook, and old Claude Code skips it', () => {
  // Value: protects=the hook reaches members and an old CLI still starts; fails_when=the hook is left out or has no floor; why_new=new hook; seam=none; no_claim=none beyond protects
  assert.match(read('src/main/hive.ts'), /PermissionRequest: \[entry\('\*'\)\]/);
  assert.match(read('src/shared/modelCliFloor.ts'), /PermissionRequest: '2\.1\.353'/);
});
