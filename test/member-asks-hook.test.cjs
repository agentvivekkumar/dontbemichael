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

test('PowerShell and Michael are held like anyone', async (t) => {
  // Value: protects=no way round the question by shell or role; fails_when=one of them is let through; why_new=E4; seam=none; no_claim=a real Windows machine
  const { store, pre } = await setup(t);
  assert.match(refused(pre('PowerShell', { command: 'Remove-Item -Recurse old' })), /^Held/);
  assert.match(refused(pre('Bash', RESET)), /^Held/);
  assert.match(refused(pre('Bash', RESET, { agent_id: 'god' })), /^Held/);
  assert.equal(store.waiting().length, 3);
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

// ─── Issue 895: the owner's yes, and a member that has moved to another folder ───

const cd = (cwd, id) => ({ cwd, ...(id ? { tool_use_id: id } : {}) });
const yes = (store) => { for (const a of store.waiting()) store.decide(a.id, 'allow'); };

test('a yes counts from any folder when the command names everything it would lose', async (t) => {
  // Value: protects=issue 895, one yes for one loss; fails_when=a full path, a leading cd or git -C is asked about again because the member moved, or the yes counts twice; why_new=owner 2026-12-30; seam=none; no_claim=none beyond protects
  for (const command of ['rm -rf /o/site/old', 'cd /o/site && rm -rf old', 'git -C /o/site reset --hard', 'rm -rf /o/a /o/b']) {
    const { store, told, pre, ask } = await setup(t);
    assert.match(refused(pre('Bash', { command }, cd('/w/a'))), /^Held/, command);
    assert.match(refused(pre('Bash', { command }, cd('/w/b'))), /^Held/, command);
    assert.equal(store.waiting().length, 1, `one card for one loss: ${command}`);
    yes(store);
    assert.doesNotMatch(told[0].body, /\/w\/a/, 'no folder to go back to');
    assert.equal(refused(pre('Bash', { command }, cd('/w/c', 'u1'))), null, command);
    assert.equal(decision(ask('Bash', { command }, cd('/w/c'))).behavior, 'allow', 'Claude\'s own ask on the same call');
    assert.match(refused(pre('Bash', { command }, cd('/w/a', 'u2'))), /^Held/, `once only: ${command}`);
  }
});

test('a yes for something that depends on the folder stays there, and the member is told where', async (t) => {
  // Value: protects=a yes never deletes something else, and the owner is not asked again by accident; fails_when=it runs in the other folder, a card is filed at the first try there, the text leaves out the folder, or the yes is used up; why_new=issue 895; seam=none; no_claim=the member following the text
  for (const command of ['rm -rf old', 'git reset --hard', 'rm -rf /o/a ../b', 'rm -rf "$X"', 'psql -c "drop table x"', 'rm -rf /o/a* ../o/b*', 'cd sub && rm -rf old']) {
    const { store, told, pre } = await setup(t);
    pre('Bash', { command }, cd('/w/a'));
    yes(store);
    assert.match(told[0].body, /\/w\/a/, 'the yes names its folder');
    const text = refused(pre('Bash', { command }, cd('/w/b')));
    assert.match(text, /\/w\/a/, command);
    assert.doesNotMatch(text, /^Held|[\u2013\u2014]| - /);
    assert.equal(store.waiting().length, 0, `no new card: ${command}`);
    assert.equal(refused(pre('Bash', { command }, cd('/w/a', 'u1'))), null, `the yes is still good: ${command}`);
    assert.match(refused(pre('Bash', { command }, cd('/w/a', 'u2'))), /^Held/);
  }
});

test('a member that means the other folder gets its card at the second try', async (t) => {
  // Value: protects=a yes in one folder never blocks a real ask in another; fails_when=the member is sent back every time; why_new=owner 2026-12-30; seam=none; no_claim=none beyond protects
  const { store, pre } = await setup(t);
  const command = 'git reset --hard';
  pre('Bash', { command }, cd('/w/a'));
  yes(store);
  assert.doesNotMatch(refused(pre('Bash', { command }, cd('/w/b'))), /^Held/);
  assert.match(refused(pre('Bash', { command }, cd('/w/b'))), /^Held/);
  assert.deepEqual(store.waiting().map((a) => a.cwd), ['/w/b']);
  yes(store);
  // Two yeses, one per folder.
  assert.equal(refused(pre('Bash', { command }, cd('/w/b', 'u1'))), null);
  assert.equal(refused(pre('Bash', { command }, cd('/w/a', 'u2'))), null);
  assert.match(refused(pre('Bash', { command }, cd('/w/a', 'u3'))), /^Held/);
});

test('a yes never reaches another member, another command, outside the walls, or past its day', async (t) => {
  // Value: protects=what one yes covers stays narrow; fails_when=any of these runs or is told of a yes that is not its own; why_new=issue 895 widens the folder only; seam=none; no_claim=none beyond protects
  let now = 1_000_000;
  const { hive, server, store, pre, ask } = await setup(t, { now: () => now });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', cwd: home });
  for (const command of ['rm -rf /o/site/old', 'rm -rf old']) {
    pre('Bash', { command }, cd('/w/a'));
    yes(store);
    const pam = server.handle({ hook_event_name: 'PreToolUse', agent_id: 'pam', tool_name: 'Bash', tool_input: { command }, cwd: '/w/b' });
    assert.match(refused(pam), /^Held/, 'another member');
    assert.match(refused(pre('Bash', { command: `${command}2` }, cd('/w/b'))), /^Held/, 'another command');
    assert.match(decision(ask('Bash', { command, dangerouslyDisableSandbox: true }, cd('/w/b'))).message, /^Held/, 'outside the walls');
    now += 25 * 60 * 60 * 1000;
    assert.match(refused(pre('Bash', { command }, cd('/w/b'))), /^Held/, 'a day later');
    for (const a of store.waiting()) store.decide(a.id, 'deny');
    assert.match(refused(pre('Bash', { command }, cd('/w/c'))), /^Held/, 'a no is no yes');
    for (const a of store.waiting()) store.decide(a.id, 'deny');
  }
});

test('a connector the owner allowed runs from any folder', async (t) => {
  // Value: protects=the same repeat for connectors, which have no folder; fails_when=a second card because the member moved; why_new=issue 895's cause reaches them too; seam=none; no_claim=none beyond protects
  const { store, ask } = await setup(t);
  const tool = 'mcp__claude_ai_Drive__create_file';
  assert.equal(decision(ask(tool, { name: 'x' }, cd('/w/a'))).behavior, 'deny');
  yes(store);
  assert.equal(decision(ask(tool, { name: 'y' }, cd('/w/b'))).behavior, 'deny', 'another input is another ask');
  assert.equal(decision(ask(tool, { name: 'x' }, cd('/w/b'))).behavior, 'allow');
});

test('a yes given before the update still counts in its own folder', async (t) => {
  // Value: protects=an unspent yes across the update; fails_when=the new key no longer finds it; why_new=the key changed; seam=the store file written by hand; no_claim=none beyond protects
  const file = path.join(home, 'old-asks.json');
  const { createHash } = require('node:crypto');
  const { keyText } = loadTs('src/shared/memberAsks.ts');
  const command = 'rm -rf /o/site/old';
  const digest = createHash('sha256').update(keyText('nick', '/w/a', 'Bash', { command })).digest('hex');
  const old = { id: 'ma-old', agentId: 'nick', tool: 'Bash', cwd: '/w/a', command, says: 'x', outside: false, losses: [{ kind: 'folder', where: '/o/site/old' }], state: 'approved', created: Date.now(), decided: Date.now(), key: digest };
  fs.writeFileSync(file, JSON.stringify({ asks: [old] }));
  const { pre } = await setup(t, { path: file });
  assert.equal(refused(pre('Bash', { command }, cd('/w/a', 'u1'))), null);
  assert.match(refused(pre('Bash', { command }, cd('/w/a', 'u2'))), /^Held/);
});
