'use strict';

/**
 * A member's own oversized results (issue 867): Claude Code saves them beside
 * the team's conversations, which nobody opens, so the app hands the member a
 * copy. Everyone else's results and every conversation stay shut. Also: picking
 * a repo restarts a running member, since its git tools load at start.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const electron = require.resolve('electron');
require.cache[electron] ??= { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
const loadTs = require('./load-ts.cjs');

const { HiveManager } = loadTs('src/main/hive.ts');
const { HookServer } = loadTs('src/main/hooks.ts');
const { projectDir } = loadTs('src/main/transcript.ts');

async function office(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-saved-')));
  const before = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = path.join(base, 'claude');
  t.after(() => { if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = before; fs.rmSync(base, { recursive: true, force: true }); });
  const home = path.join(base, 'home');
  const work = path.join(base, 'Development');
  for (const d of [home, work]) fs.mkdirSync(d, { recursive: true });
  const hive = new HiveManager(() => home);
  // Two members sharing a folder, the hardest case to tell apart.
  for (const id of ['nick', 'pam']) {
    await hive.ensureAgent({ id, name: id, provider: 'claude', cwd: work });
    fs.mkdirSync(path.join(home, 'agent-tmp', id), { recursive: true });
  }
  const server = new HookServer(hive, () => ({ send() {} }), () => ({ harnessHome: home }));
  const saved = (session, name = 'mcp-github.txt', text = 'the whole file') => {
    const dir = path.join(projectDir(work), session, 'tool-results');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
    return path.join(dir, name);
  };
  const call = async (agent_id, session_id, tool_name, tool_input) => {
    const r = await server.handle({ agent_id, session_id, hook_event_name: 'PreToolUse', tool_name, tool_input, cwd: work, transcript_path: path.join(projectDir(work), `${session_id}.jsonl`) });
    const out = r?.hookSpecificOutput;
    return out?.permissionDecision === 'deny' ? out.permissionDecisionReason : null;
  };
  return { home, work, saved, call };
}
const copyIn = (reason) => /Your copy is at (.+?\.txt)\. /.exec(reason ?? '')?.[1];

test('a member gets a copy of its own saved result, by file tool or shell, and may open the copy', async (t) => {
  // Value: protects=a member can read a long file GitHub sent; fails_when=the copy is dropped, lands where it can't be opened, or the shell is not told; why_new=issue 867; seam=real HookServer
  const o = await office(t);
  const file = o.saved('s-nick');
  const copy = copyIn(await o.call('nick', 's-nick', 'Read', { file_path: file }));
  assert.ok(copy, 'told where the copy is');
  assert.equal(path.dirname(copy), path.join(o.home, 'agent-tmp', 'nick'));
  assert.equal(fs.readFileSync(copy, 'utf8'), 'the whole file');
  assert.equal(await o.call('nick', 's-nick', 'Read', { file_path: copy, limit: 100 }), null, 'the copy opens');
  assert.equal(copyIn(await o.call('nick', 's-nick', 'Bash', { command: `grep -n price "${file}" | head` })), copy, 'the same copy again');
  assert.equal(copyIn(await o.call('nick', 's-after-a-clear', 'Read', { file_path: file })), copy, 'an earlier conversation of its own');
});

test('nobody gets a teammate\'s saved result or any conversation', async (t) => {
  // Value: protects=conversations and teammates' results stay private; fails_when=ownership is judged by folder alone, or a path climbs out of tool-results; why_new=issue 867; seam=real HookServer
  const o = await office(t);
  const file = o.saved('s-nick');
  await o.call('nick', 's-nick', 'Read', { file_path: 'notes.md' });
  await o.call('pam', 's-pam', 'Read', { file_path: 'notes.md' });
  const talk = path.join(projectDir(o.work), 's-nick.jsonl');
  fs.writeFileSync(talk, '{}');
  const never = async (who, session, tool, input) => assert.equal(copyIn(await o.call(who, session, tool, input)), undefined, JSON.stringify(input));
  await never('pam', 's-pam', 'Read', { file_path: file });
  await never('pam', 's-pam', 'Bash', { command: `cat ${file}` });
  await never('nick', 's-nick', 'Read', { file_path: talk });
  await never('nick', 's-nick', 'Read', { file_path: path.dirname(file) });
  await never('nick', 's-nick', 'Bash', { command: `cat ${path.dirname(file)}/../../s-nick.jsonl` });
  await never('nick', 's-nick', 'Read', { file_path: o.saved('s-owner') });
  assert.deepEqual(fs.readdirSync(path.join(o.home, 'agent-tmp', 'pam')), []);
});

test('a link is never copied, and never written through', { skip: process.platform === 'win32' && 'links need rights on Windows' }, async (t) => {
  // Value: protects=a planted link cannot make the app read or write another file; fails_when=links are followed on either side; why_new=issue 867; seam=real files
  const { copySavedResult } = loadTs('src/main/savedResults.ts');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-saved-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'a.txt'); fs.writeFileSync(file, 'mine');
  fs.symlinkSync(file, path.join(dir, 'link.txt'));
  assert.equal(copySavedResult(path.join(dir, 'link.txt'), dir), null);
  const out = copySavedResult(file, dir);
  fs.rmSync(out);
  const target = path.join(dir, 'other'); fs.writeFileSync(target, 'keep');
  fs.symlinkSync(target, out);
  assert.equal(copySavedResult(file, dir), null);
  assert.equal(fs.readFileSync(target, 'utf8'), 'keep');
});

test('a change to a member\'s repos counts as a change that needs a restart', () => {
  // Value: protects=a repo picked after GitHub is on brings the working copy tools; fails_when=the start plan forgets the repos again; why_new=issue 867; seam=source text, index.ts cannot be loaded; no_claim=the restart itself, covered by restart-cancel
  const main = fs.readFileSync(path.join(__dirname, '..', 'src/main/index.ts'), 'utf8');
  const body = /function connectorStart\([\s\S]*?\n}\n/.exec(main)[0];
  assert.match(body, /wantsLocalGit\(agentId, cfg\) \?[^;]*\.repos\.map/);
  assert.match(body, /#\$\{mcp\}#\$\{git\}/);
});
