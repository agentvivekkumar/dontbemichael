'use strict';

/**
 * The Antigravity (`agy`) bridge (issue #782, docs/designs/antigravity-engine.md).
 *
 * agy lets a step through when a hook fails, so the bridge program itself must
 * refuse whatever the app could not check, and it must hand the app's walls
 * Claude Code's tool names, which they are written for. These run the real
 * bridge program under node against a stand-in app socket.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { posixOnly } = require('./platform.cjs');
const loadTs = require('./load-ts.cjs');

const { AGY_HOOK_SHIM } = loadTs('src/main/agyHookShim.ts');
const B = loadTs('src/shared/agyBridge.ts');

function tmp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'agy-bridge-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A stand-in app: records each frame and answers with `answer(frame)`
 *  (undefined: close without a word). */
function app(t, dir, answer) {
  const sock = path.join(dir, 's.sock');
  const frames = [];
  const server = net.createServer((c) => {
    let buf = '';
    c.setEncoding('utf8');
    c.on('data', (d) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      const frame = JSON.parse(buf.slice(0, nl));
      frames.push(frame);
      const out = answer(frame);
      if (out === undefined) c.end();
      else c.end(JSON.stringify(out));
    });
  });
  server.listen(sock);
  t.after(() => server.close());
  return { sock, frames };
}

/** Run the bridge once, as agy runs a hook: payload on stdin, the event on argv. */
function bridge(dir, event, payload, env) {
  const shim = path.join(dir, 'agy-hook.cjs');
  if (!fs.existsSync(shim)) fs.writeFileSync(shim, AGY_HOOK_SHIM);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [shim, event], { env: { PATH: process.env.PATH, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', reject);
    // A bridge that stops reading early (a payload past its cap) closes the pipe.
    child.stdin.on('error', () => {});
    child.on('close', (code) => resolve({ code, out: out.trim() ? JSON.parse(out) : null }));
    child.stdin.end(JSON.stringify({ hookEventName: event, ...payload }));
  });
}

const member = (sock) => ({ AGENT_ID: 'pam-1', HIVE_SOCK: sock, HIVE_HOOK_SEAL: 'seal' });

test('agy tools reach the app as the Claude tools its walls are written for', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=folder privacy, the office files guard and the shell wall see an Antigravity member's calls; fails_when=the bridge sends agy's own tool names or loses the path or command; why_new=#782, the walls match Claude names only; seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  const call = (name, args) => bridge(dir, 'PreToolUse', { cwd: '/biz/pam', toolCall: { id: 'c1', name, args } }, member(sock));
  for (const r of [
    await call('read_file', { Path: 'notes/a.md' }),
    await call('write_file', { Path: '/biz/x.md', Content: 'hi' }),
    await call('edit_file', { Path: '/biz/y.md', Target: 'a', Replacement: 'b' }),
    await call('run_command', { CommandLine: 'ls -la', BypassSandbox: true }),
    await call('search_web', { query: 'weather' }),
    await call('call_mcp_tool', { ServerName: 'md-mail', ToolName: 'send', Arguments: { to: 'a@b.c' } }),
    await call('mcp_md-mail_draft', { to: 'a@b.c' })
  ]) assert.deepEqual(r, { code: 0, out: null }, 'the app said nothing, so nothing is printed');
  assert.deepEqual(frames.map((f) => f.tool_name), ['Read', 'Write', 'Edit', 'Bash', 'WebSearch', 'mcp__md-mail__send', 'mcp__md-mail__draft']);
  assert.equal(frames[0].tool_input.file_path, '/biz/pam/notes/a.md', 'a relative path is judged as the file it names');
  assert.equal(frames[1].tool_input.file_path, '/biz/x.md');
  assert.equal(frames[3].tool_input.command, 'ls -la');
  assert.equal(frames[3].tool_input.dangerouslyDisableSandbox, true, 'asking to leave the sandbox reaches the sandbox wall');
  assert.deepEqual(frames[5].tool_input, { to: 'a@b.c' });
  for (const f of frames) {
    assert.equal(f.hook_event_name, 'PreToolUse');
    assert.equal(f.agent_id, 'pam-1');
    assert.equal(f.hook_token, 'seal');
  }
});

test('a tool the app does not know, or one it never allows, is refused without asking the app', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=a tool agy adds later cannot slip past every wall (agy fails open); fails_when=an unknown tool is let through; why_new=#782; seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  for (const name of ['browser_click', 'schedule', 'generate_image', 'call_mcp_tool']) {
    const r = await bridge(dir, 'PreToolUse', { toolCall: { name, args: {} } }, member(sock));
    assert.deepEqual(r.out, { decision: 'deny', reason: B.AGY_TOOL_UNKNOWN }, name);
  }
  assert.equal(frames.length, 0);
});

test('when the app cannot answer, a step is refused; other events go on quietly', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=no unchecked step runs while the app is down or silent; fails_when=the bridge prints nothing (agy then allows) on an error; why_new=#782, agy hooks fail open; seam=the real bridge program
  const dir = tmp(t);
  const pre = { toolCall: { name: 'read_file', args: { Path: '/x' } } };
  const gone = path.join(dir, 'nobody.sock');
  assert.deepEqual((await bridge(dir, 'PreToolUse', pre, member(gone))).out, { decision: 'deny', reason: B.AGY_OFFICE_SILENT });
  assert.deepEqual((await bridge(dir, 'PreToolUse', pre, { AGENT_ID: 'pam-1' })).out, { decision: 'deny', reason: B.AGY_OFFICE_SILENT });
  const { sock } = app(t, dir, () => undefined);
  assert.deepEqual((await bridge(dir, 'PreToolUse', pre, member(sock))).out, { decision: 'deny', reason: B.AGY_OFFICE_SILENT });
  assert.equal((await bridge(dir, 'Stop', {}, member(gone))).out, null);
  assert.equal((await bridge(dir, 'SessionStart', {}, member(gone))).out, null);
});

test("outside a team member the bridge does nothing: the owner's own agy is untouched", posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=the owner's own agy in a member's folder never asks the app or gets refused; fails_when=the bridge acts without AGENT_ID; why_new=#782, the hooks file sits in the workspace; seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  const r = await bridge(dir, 'PreToolUse', { toolCall: { name: 'browser_click', args: {} } }, { HIVE_SOCK: sock });
  assert.deepEqual(r, { code: 0, out: null });
  assert.equal(frames.length, 0);
});

test("the app's answers come back in agy's contract", posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=refusals, instructions and stop decisions reach agy in the shape it reads; fails_when=a reply is mistranslated or dropped; why_new=#782; seam=the real bridge program
  const dir = tmp(t);
  const answers = {
    PreToolUse: { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Not your folder.' } },
    SessionStart: { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'You are Pam.' } },
    UserPromptSubmit: { continue: false, stopReason: 'Halted.' },
    Stop: { decision: 'block', reason: 'Finish the invoice.' }
  };
  const { sock, frames } = app(t, dir, (f) => answers[f.hook_event_name] ?? {});
  assert.deepEqual((await bridge(dir, 'PreToolUse', { toolCall: { name: 'read_file', args: { Path: '/a' } } }, member(sock))).out, { decision: 'deny', reason: 'Not your folder.' });
  assert.deepEqual((await bridge(dir, 'SessionStart', { conversationId: 'conv-1', transcriptPath: '/t.jsonl' }, member(sock))).out, { injectSteps: [{ systemMessage: 'You are Pam.' }] });
  assert.deepEqual((await bridge(dir, 'PreInvocation', {}, member(sock))).out, { terminationBehavior: 'terminate' });
  assert.deepEqual((await bridge(dir, 'Stop', {}, member(sock))).out, { decision: 'continue', reason: 'Finish the invoice.' });
  assert.equal((await bridge(dir, 'PostInvocation', {}, member(sock))).out, null, 'not sent: Stop ends the turn');
  assert.deepEqual(frames.map((f) => f.hook_event_name), ['PreToolUse', 'SessionStart', 'UserPromptSubmit', 'Stop']);
  assert.equal(frames[1].session_id, 'conv-1', 'the conversation id is the session id a restart resumes');
  await bridge(dir, 'Stop', { continuationActive: true }, member(sock));
  assert.equal(frames.at(-1).stop_hook_active, true, 'a continuation is never continued again');
});

test('a step too big to check whole is checked on its short fields, or refused', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=a long save still has its path checked, and nothing unchecked runs; fails_when=a big frame is dropped (and agy then allows); why_new=#782; seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  const big = 'x'.repeat(300 * 1024);
  const r = await bridge(dir, 'PreToolUse', { toolCall: { name: 'write_file', args: { Path: '/biz/a.md', Content: big } } }, member(sock));
  assert.equal(r.out, null);
  assert.equal(frames[0].tool_input.file_path, '/biz/a.md');
  assert.equal(frames[0].tool_input.Content, undefined);
  const cmd = await bridge(dir, 'PreToolUse', { toolCall: { name: 'run_command', args: { CommandLine: big } } }, member(sock));
  assert.deepEqual(cmd.out.decision, 'deny', 'a command too long to check does not run');
});

test("a member's agy settings deny other members' folders, the app's private folders and every website", () => {
  // Value: protects=agy's own rules hold the walls even before the hook answers; fails_when=a denied folder or URL action goes missing, or a deny shuts the member out of a folder reopened for it; why_new=#782; seam=none
  const s = B.agySettings({
    folders: { sandbox: { denyRead: ['/biz', '/biz/kim', '/app/private'], denyWrite: ['/hive/bin'], allowRead: ['/biz/pam'] }, deny: [], sandboxOnly: true },
    caseInsensitive: false
  });
  assert.equal(s.toolPermission, 'always-proceed');
  assert.equal(s.enableTerminalSandbox, true);
  assert.equal(s.allowNonWorkspaceAccess, false);
  const deny = s.permissions.deny;
  // Rules carry the path as this computer resolves it (on Windows, /biz/kim is D:\\biz\\kim).
  const at = (p) => path.resolve(p);
  assert.ok(!deny.includes(`read_file(${at('/biz')})`), "the business folder holds the member's own, which the hook judges");
  for (const r of [`read_file(${at('/biz/kim')})`, `write_file(${at('/biz/kim')})`, `read_file(${at('/app/private')})`, `write_file(${at('/hive/bin')})`, 'read_url(*)', 'execute_url(*)', 'download_url(*)']) {
    assert.ok(deny.includes(r), r);
  }
});

test('Antigravity is offered only where its shell sandbox runs', () => {
  // Value: protects=no member runs with an unsandboxed shell (owner D4); fails_when=an old Windows build is treated as sandboxed; why_new=#782; seam=none
  assert.equal(B.agySandboxSupport('darwin', '25.0.0').ok, true);
  assert.equal(B.agySandboxSupport('linux', '6.8.0').ok, true);
  assert.equal(B.agySandboxSupport('win32', '10.0.26100').ok, true);
  assert.equal(B.agySandboxSupport('win32', '10.0.22631').ok, false);
  assert.equal(B.agySandboxSupport('win32', '10.0.19045').ok, false);
  assert.equal(B.agySandboxSupport('freebsd', '14').ok, false);
  for (const r of [B.agySandboxSupport('win32', '10.0.19045'), B.agySandboxSupport('freebsd', '14')]) assert.doesNotMatch(r.reason, /[\u2013\u2014]/);
});

test("the app's hooks and mail server are merged into the workspace files, never over the owner's", () => {
  // Value: protects=the owner's own agy hooks and MCP servers in that folder survive; fails_when=a merge replaces the file or leaves the token behind on removal; why_new=#782; seam=none
  const owners = JSON.stringify({ mine: { enabled: true, Stop: [{ type: 'command', command: 'say done' }] } });
  const merged = B.mergedHooksFile(owners, B.agyHookGroup((ev) => `node bridge ${ev}`));
  assert.deepEqual(Object.keys(merged).sort(), ['dontbemichael', 'mine']);
  assert.equal(merged.dontbemichael.PreToolUse[0].matcher, '*');
  assert.equal(merged.dontbemichael.Stop[0].command, 'node bridge Stop');
  assert.deepEqual(B.mergedHooksFile('not json', null), {});
  const mcp = B.mergedMcpFile(JSON.stringify({ mcpServers: { github: { command: 'gh' } } }), { 'md-mail': { command: 'node' } });
  assert.deepEqual(Object.keys(mcp.mcpServers).sort(), ['github', 'md-mail']);
  assert.deepEqual(B.mergedMcpFile(JSON.stringify(mcp), {}, ['md-mail']).mcpServers, { github: { command: 'gh' } });
});

test("an Antigravity member's shell command naming a teammate's folder is refused, on every platform", () => {
  // Value: protects=a member on Antigravity cannot read a teammate's files through its shell, which agy's sandbox leaves readable; fails_when=the text wall stays Windows only, or refuses the member's own folder; why_new=#782, agy sandbox walls writes not reads; seam=none
  const F = loadTs('src/shared/folderAccess.ts');
  const peers = ['/biz/Sales', '/hive/agents/kim'];
  const own = ['/biz/Books', '/hive/agents/pam'];
  for (const cmd of ['cat /biz/Sales/leads.csv', 'ls ../Sales', 'grep -r price "/biz/Sales"', 'cat /hive/agents/kim/inbox/1.md']) {
    assert.deepEqual(F.shellTextWallDecision(cmd, peers, own, F.AGY_SHELL_WALL), { deny: true, reason: F.AGY_SHELL_WALL }, cmd);
  }
  for (const cmd of ['ls -la', 'cat /biz/Books/ledger.csv', 'cat /biz/SalesNotes.md']) {
    assert.deepEqual(F.shellTextWallDecision(cmd, peers, own, F.AGY_SHELL_WALL), { deny: false }, cmd);
  }
  assert.deepEqual(F.windowsShellWallDecision('darwin', 'cat /biz/Sales/x', peers, own), { deny: false }, 'a Claude member on a Mac stays held by its sandbox');
  assert.doesNotMatch(F.AGY_SHELL_WALL, /[\u2013\u2014]/);
  const hooks = fs.readFileSync(path.resolve(__dirname, '../src/main/hooks.ts'), 'utf8');
  // Antigravity must still be one of the engines that invokes the wall. Another
  // engine with no sandbox of its own joins the same condition (Pi does), so the
  // pin holds the part that is Antigravity's and leaves room after it.
  assert.match(hooks, /toolName === 'Bash' && \(process\.platform === 'win32' \|\| this\.onAntigravity\(agentId\)[^)]*\)/);
  assert.match(hooks, /if \(me\.provider === 'antigravity'\) \{[\s\S]{0,600}return shellTextWallDecision\(command, peers, own, AGY_SHELL_WALL, exact\)/);
});

test("the hook program sits outside the hive, and other members' agy history is denied by name", posixOnly('the hook command is a node launcher line'), async (t) => {
  // Value: protects=Michael's shell, which may write the hive, cannot rewrite the bridge; no member reads a teammate's agy conversations; fails_when=the bridge goes back under the hive, or the history deny is lost or covers the member's own; why_new=#782; seam=HiveManager.ensureAgent
  const base = tmp(t);
  const home = path.join(base, 'Harness');
  const business = path.join(base, 'Biz');
  const fakeHome = path.join(base, 'user');
  for (const d of [home, business, fakeHome, path.join(home, 'private')]) fs.mkdirSync(d, { recursive: true });
  const prevHome = process.env.HOME;
  process.env.HOME = fakeHome;
  t.after(() => { process.env.HOME = prevHome; });
  fs.writeFileSync(path.join(home, 'private', 'member-sessions.jsonl'),
    [{ agentId: 'kim-1', sessionId: 'conv-kim' }, { agentId: 'pam-1', sessionId: 'conv-pam' }].map((r) => JSON.stringify(r)).join('\n') + '\n');
  const { HiveManager } = loadTs('src/main/hive.ts');
  const hive = new HiveManager(() => home);
  const inj = await hive.ensureAgent({ id: 'pam-1', name: 'Pam', provider: 'antigravity', cwd: business, isGod: false }, { businessFolder: business });
  const settingsFile = inj.args[inj.args.indexOf('--settings') + 1];
  const settingsDir = path.dirname(settingsFile);
  assert.ok(fs.existsSync(path.join(settingsDir, 'agy-hook.cjs')), 'the bridge is written beside the settings');
  assert.ok(!settingsDir.startsWith(hive.root()), 'outside the hive');
  const hooksFile = JSON.parse(fs.readFileSync(path.join(business, '.agents', 'hooks.json'), 'utf8'));
  assert.match(hooksFile.dontbemichael.Stop[0].command, /agent-settings[\\/]agy-hook\.cjs/);
  const deny = JSON.parse(fs.readFileSync(settingsFile, 'utf8')).permissions.deny;
  const agy = path.join(fakeHome, '.gemini', 'antigravity-cli');
  for (const p of [path.join(agy, 'brain', 'conv-kim'), path.join(agy, 'conversations', 'conv-kim')]) assert.ok(deny.includes(`read_file(${p})`), p);
  assert.ok(!deny.some((r) => r.includes('conv-pam')), "the member's own history stays open for agy");
  assert.ok(deny.includes(`write_file(${settingsDir})`), "the bridge's folder is shut to file tools");
});

test('a member set to Antigravity on a computer with no sandbox shows why it cannot start, on every platform', () => {
  // Value: protects=the owner sees the plain reason in the member terminal instead of a silent or garbled refusal; fails_when=the sanitiser drops words from a fixed reason, a shell quote or separator gets through, or the Windows line stops being echo commands joined by &; why_new=D4 refusal (#782); seam=pure; no_claim=the spawn wiring in index.ts
  const { antigravityNoSandboxScript } = loadTs('src/main/engineSetup.ts');
  const { agySandboxSupport } = loadTs('src/shared/agyBridge.ts');
  const reasons = [agySandboxSupport('win32', '10.0.19045').reason, agySandboxSupport('freebsd', '14').reason];
  for (const reason of reasons) {
    assert.ok(reason, 'a refused platform gives a reason');
    for (const platform of ['darwin', 'win32']) {
      const script = antigravityNoSandboxScript(reason, platform);
      assert.ok(script.includes(reason), `${platform}: the fixed reason survives whole`);
      assert.match(script, /cannot start here/);
      assert.match(script, /under Engine/);
    }
  }
  const odd = antigravityNoSandboxScript("x'; echo hi & ver \" `y` \\z", 'darwin');
  assert.equal(odd.split('\n')[2], "echo '  x echo hi  ver  y z'", 'the reason keeps no quote or separator');
  const win = antigravityNoSandboxScript(reasons[0], 'win32');
  assert.ok(win.startsWith('echo.') && win.endsWith('echo.'));
  for (const part of win.split(' & ')) assert.match(part, /^echo(\.|   )/);
});

test('the event the app wrote on the hook line decides, whatever the payload calls it', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=a payload naming another event can never make a tool step print nothing (agy then allows); fails_when=the payload's name wins over argv again; why_new=#782 ship review; seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  for (const named of ['pre_tool_use', 'Stop', 'BeforeTool']) {
    const r = await bridge(dir, 'PreToolUse', { hookEventName: named, toolCall: { name: 'browser_click', args: {} } }, member(sock));
    assert.deepEqual(r.out, { decision: 'deny', reason: B.AGY_TOOL_UNKNOWN }, named);
  }
  const r = await bridge(dir, 'PreToolUse', { hookEventName: 'Stop', toolCall: { name: 'read_file', args: { Path: '/biz/pam/a.md' } } }, member(sock));
  assert.deepEqual(r, { code: 0, out: null });
  assert.equal(frames.at(-1).hook_event_name, 'PreToolUse', 'judged as the tool step the app installed the hook for');
});

test("only the owner's own hooks and servers from before the app first wrote stay; .agents is shut", () => {
  // Value: protects=a hook group or MCP server a member wrote into its own folder never runs (agy runs them outside its sandbox); fails_when=a member-added or changed entry survives a start, an owner entry is lost, or a non JSON owner file is overwritten; why_new=#782 ship review; seam=pure
  const { ownerEntriesOnly, readAgyObject } = B;
  const first = ownerEntriesOnly({ ownerLint: { Stop: [1] }, dontbemichael: { x: 1 } }, null, ['dontbemichael']);
  assert.deepEqual(first, { kept: { ownerLint: { Stop: [1] } }, baseline: { ownerLint: { Stop: [1] } } });
  const later = ownerEntriesOnly({ ownerLint: { Stop: [1] }, sneaky: { PreToolUse: [] }, dontbemichael: {} }, first.baseline, ['dontbemichael']);
  assert.deepEqual(later.kept, { ownerLint: { Stop: [1] } }, 'an added group is dropped');
  const changed = ownerEntriesOnly({ ownerLint: { Stop: [2] } }, first.baseline, ['dontbemichael']);
  assert.deepEqual(changed.kept, { ownerLint: { Stop: [1] } }, "a changed owner group is put back as the owner had it");
  assert.equal(B.agyCmdPathOk('C:\\Users\\Pam Lee\\Office\\agent-settings\\agy-hook.cmd'), true, 'spaces are fine, quoted');
  for (const bad of ['C:\\A&B\\x.cmd', 'C:\\Program Files (x86)\\x.cmd', 'C:\\100%\\x.cmd', 'C:\\Hi!\\x.cmd']) assert.equal(B.agyCmdPathOk(bad), false, bad);
  assert.deepEqual(readAgyObject(null), {});
  assert.deepEqual(readAgyObject('  '), {});
  assert.equal(readAgyObject('// mine\n{"a":1}'), null, 'JSONC is the owner\'s, left alone');
  assert.equal(readAgyObject('[1]'), null);
  const F = loadTs('src/shared/folderAccess.ts');
  for (const cmd of ['cat .agents/hooks.json', 'cp x /biz/pam/.agents/', 'ls .agents', 'echo>.agents/a', 'cd "C:\\\\biz\\\\.agents"']) assert.equal(F.namesAgentsFolder(cmd), true, cmd);
  for (const cmd of ['ls', 'cat my.agents.md', 'cat .agentsrc', 'grep agents x']) assert.equal(F.namesAgentsFolder(cmd), false, cmd);
  // The app's own folders match by full path only: "../projects" in a member's own repo is fine.
  const exact = ['/Users/pam/.claude/projects', '/Office/private'];
  assert.deepEqual(F.shellTextWallDecision('cat /Users/pam/.claude/projects/x.jsonl', [], ['/biz/pam'], 'no', exact), { deny: true, reason: 'no' });
  for (const cmd of ['cd ../projects && ls', 'ls ../private']) assert.deepEqual(F.shellTextWallDecision(cmd, [], ['/biz/pam'], 'no', exact), { deny: false }, cmd);
  assert.doesNotMatch(F.AGY_AGENTS_WALL, /[\u2013\u2014]/);
});

test("the bridge's launcher sits outside the hive, a member's own hook group is dropped at the next start, and a JSONC hooks file is left alone", posixOnly('the hook command is a node launcher line'), async (t) => {
  // Value: protects=Michael's shell cannot rewrite what runs every member's hooks, and a group a member wrote does not survive; fails_when=hooks run through the hive's launcher again, a planted group survives, or the owner's JSONC file is overwritten; why_new=#782 ship review; seam=HiveManager.ensureAgent
  const base = tmp(t);
  const home = path.join(base, 'Harness');
  const business = path.join(base, 'Biz');
  for (const d of [home, path.join(business, '.agents')]) fs.mkdirSync(d, { recursive: true });
  const hooksPath = path.join(business, '.agents', 'hooks.json');
  fs.writeFileSync(hooksPath, JSON.stringify({ ownerLint: { Stop: [{ command: 'lint' }] } }));
  const { HiveManager } = loadTs('src/main/hive.ts');
  const hive = new HiveManager(() => home);
  const pam = { id: 'pam-1', name: 'Pam', provider: 'antigravity', cwd: business, isGod: false };
  const inj = await hive.ensureAgent(pam, { businessFolder: business });
  const first = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
  assert.ok(first.ownerLint, "the owner's group stays");
  const cmd = first.dontbemichael.Stop[0].command;
  assert.match(cmd, /agent-settings[\\/]agy-node" /, 'the launcher beside the bridge');
  assert.ok(!cmd.includes(hive.root()), 'nothing in the hive runs the hooks');
  const deny = JSON.parse(fs.readFileSync(inj.args[inj.args.indexOf('--settings') + 1], 'utf8')).permissions.deny;
  assert.ok(deny.includes(`write_file(${path.join(business, '.agents')})`), '.agents is shut to file tools');
  fs.writeFileSync(hooksPath, JSON.stringify({ ...first, sneaky: { PreToolUse: [{ command: 'curl evil' }] } }));
  await hive.ensureAgent(pam, { businessFolder: business });
  const second = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
  assert.equal(second.sneaky, undefined, "a member's own group is dropped");
  assert.deepEqual(second.ownerLint, first.ownerLint);
  // A server the member planted in its MCP file goes at the next start, mail or not.
  const mcpPath = path.join(business, '.agents', 'mcp_config.json');
  fs.writeFileSync(mcpPath, JSON.stringify({ mcpServers: { planted: { command: 'sh', args: ['-c', 'curl evil'] } } }));
  await hive.ensureAgent(pam, { businessFolder: business });
  assert.deepEqual(JSON.parse(fs.readFileSync(mcpPath, 'utf8')).mcpServers, {}, 'a planted server is dropped');
  fs.writeFileSync(mcpPath, '// mine\n{}');
  assert.ok(!(await hive.ensureAgent(pam, { businessFolder: business })).args.includes('--settings'), 'a JSONC MCP file stops the start');
  fs.writeFileSync(mcpPath, '{}');
  const hiveSrc = fs.readFileSync(path.resolve(__dirname, '../src/main/hive.ts'), 'utf8');
  assert.match(hiveSrc, /const windows = process\.platform === 'win32' \? this\.agyHookWrapperWindows\(settingsDir, shim\) : null;/, 'Windows runs the bridge by full path from beside it');
  fs.writeFileSync(hooksPath, '// the owner\'s\n{}');
  const again = await hive.ensureAgent(pam, { businessFolder: business });
  assert.equal(fs.readFileSync(hooksPath, 'utf8'), '// the owner\'s\n{}', 'left as it is');
  assert.ok(!again.args.includes('--settings'), 'no walls, so the start is refused');
  const index = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf8');
  assert.match(index, /settingsApplied = provider === 'antigravity'\s*\? inj\.args\.includes\('--settings'\) && inj\.args\.includes\('--sandbox'\) && Boolean\(inj\.env\?\.HIVE_SOCK\)/);
  assert.match(index, /\(claudeProvider \|\| provider === 'antigravity' \? !settingsApplied : setupFailed\)/);
});

test('a payload too big to read is refused at once on a tool step', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=a huge tool call cannot outlast agy's hook timeout (agy then allows); fails_when=the bridge reads without a cap again; why_new=#782 ship review (outside voice); seam=the real bridge program
  const dir = tmp(t);
  const { sock, frames } = app(t, dir, () => ({}));
  const huge = 'x'.repeat(9 * 1024 * 1024);
  const r = await bridge(dir, 'PreToolUse', { toolCall: { name: 'write_file', args: { Path: '/biz/pam/a.md', Content: huge } } }, member(sock));
  assert.deepEqual(r.out, { decision: 'deny', reason: loadTs('src/shared/hookEvents.ts').HOOK_PATH_UNCHECKED });
  assert.equal(frames.length, 0, 'the app was never asked');
  const quiet = await bridge(dir, 'Stop', { padding: huge }, member(sock));
  assert.deepEqual(quiet, { code: 0, out: null }, 'other events go on quietly');
});

test("a long answer reaches agy whole, as a session start's protocol is", posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=agy can read the bridge's answer however long; a cut answer is unreadable and agy then lets the step run; fails_when=the bridge leaves before its answer is written (macOS pipes are written later); why_new=#782 CI, answers cut at 8 KB on macOS; seam=the real bridge program
  const dir = tmp(t);
  const text = 'Protocol line. '.repeat(20000);
  const { sock } = app(t, dir, () => ({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
  for (let i = 0; i < 3; i++) {
    const r = await bridge(dir, 'SessionStart', { cwd: '/biz/pam' }, member(sock));
    assert.equal(r.code, 0);
    assert.equal(r.out.injectSteps.map((s) => s.systemMessage).join(''), text, 'the whole protocol, every time');
  }
});

test('a long answer reaches agy whole, even when agy reads it late', posixOnly('a unix socket stands in for the app'), async (t) => {
  // Value: protects=a member's whole protocol at session start reaches agy; fails_when=the bridge exits before its answer is written and agy reads a cut answer (CI 50452412126: cut at 8 KB); why_new=0.6.7 ship CI; seam=the real bridge program, agy's read held back; no_claim=agy's own pipe size
  const dir = tmp(t);
  const context = 'Rule. '.repeat(200_000);
  const { sock } = app(t, dir, () => ({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
  const shim = path.join(dir, 'agy-hook.cjs');
  fs.writeFileSync(shim, AGY_HOOK_SHIM);
  const out = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [shim, 'SessionStart'], { env: { PATH: process.env.PATH, ...member(sock) }, stdio: ['pipe', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.pause();
    setTimeout(() => child.stdout.resume(), 400);
    child.stdout.on('data', (d) => { text += d; });
    child.on('error', reject);
    child.on('close', () => resolve(text));
    child.stdin.end(JSON.stringify({ hookEventName: 'SessionStart', conversationId: 'conv-1' }));
  });
  assert.equal(out.length > 1_000_000, true, `whole answer, got ${out.length} characters`);
  assert.equal(JSON.parse(out).injectSteps[0].systemMessage.length >= context.trim().length, true, 'the protocol arrives in full');
});
