'use strict';

/**
 * Changed tools reach a resumed conversation (src/shared/toolChanges.ts):
 * Claude Code keeps a conversation's first copy of a tool, so a member that
 * resumes after an update is told what its tools take now.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const ROOT = path.join(__dirname, '..');
const T = loadTs('src/shared/toolChanges.ts');
const script = (name) => path.join(ROOT, 'resources', `${name}-mcp.cjs`);
const SERVERS = ['md-git', 'md-google', 'md-integrations', 'md-mail', 'md-whatsapp'];
const id = (words) => words;

test('the app reads the same tools a member is given, without starting the server', () => {
  for (const s of SERVERS) {
    const r = spawnSync(process.execPath, [script(s)], { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`, encoding: 'utf8', timeout: 20_000 });
    assert.deepEqual(require(script(s)).TOOLS, JSON.parse(r.stdout.split('\n')[0]).result.tools, s);
  }
});

test('only a resumed conversation with an old copy is told, and only what changed', () => {
  const tool = (name, description) => ({ name, description, inputSchema: { type: 'object' } });
  const before = { 'md-mail': [tool('read', 'Read.'), tool('send', 'Send.')] };
  const first = T.toolsToTell(before, undefined, false, id);
  assert.deepEqual(first.tell, [], 'a fresh conversation loads them as they are');
  assert.deepEqual(T.toolsToTell(before, first.seen, true, id).tell, [], 'nothing changed');

  const after = { 'md-mail': [tool('read', 'Read.'), tool('send', 'Send, or schedule.'), tool('archive', 'Archive.')] };
  const told = T.toolsToTell(after, first.seen, true, id);
  assert.deepEqual(told.tell.map((t) => t.name), ['mcp__md-mail__send'], 'a tool it never had has no old copy');
  assert.deepEqual(T.toolsToTell(after, told.seen, true, id).tell, [], 'once');
  assert.deepEqual(T.toolsToTell(after, first.seen, false, id).tell, []);

  // Taken away, changed and given back in one conversation: the old copy is still there.
  const without = T.toolsToTell({ 'md-git': [tool('git_clone', 'Clone.')] }, first.seen, true, id);
  assert.deepEqual(T.toolsToTell(after, without.seen, true, id).tell.map((t) => t.name), ['mcp__md-mail__send']);
});

test('with no record yet, a resumed member hears of the calendar tools that changed before the record', () => {
  const google = { 'md-google': require(script('md-google')).TOOLS, 'md-mail': require(script('md-mail')).TOOLS };
  const { tell } = T.toolsToTell(google, undefined, true, id);
  assert.deepEqual(tell.map((t) => t.name), ['mcp__md-google__calendar_create_event', 'mcp__md-google__calendar_update_event', 'mcp__md-google__calendar_delete_event']);
  const body = T.toolsChangedBody(tell);
  assert.match(body, /every_2_weeks/);
  assert.match(body, /correct the note/);
  assert.doesNotMatch(body, /[–—]/, 'no dashes in agent text');
});

test('a member is told in its inbox as it resumes, recorded once delivered', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tool-changes-'));
  try {
    const { HiveManager } = loadTs('src/main/hive.ts');
    const hive = new HiveManager(() => home);
    for (const a of ['pam', 'nick']) await hive.ensureAgent({ id: a, name: a, provider: 'claude', cwd: home, role: 'Front desk' });
    const google = { 'md-google': script('md-google') };
    assert.deepEqual(hive.tellToolChanges('nick', false, google), []);
    assert.deepEqual(hive.tellToolChanges('nick', true, google), []);
    assert.deepEqual(hive.tellToolChanges('pam', true, {}), [], 'no tools of ours');
    const box = path.join(hive.root(), 'agents', 'pam', 'inbox');
    fs.renameSync(box, `${box}.away`);
    fs.writeFileSync(box, '');
    assert.deepEqual(hive.tellToolChanges('pam', true, google), [], 'nothing was delivered');
    fs.rmSync(box); fs.renameSync(`${box}.away`, box);
    assert.equal(hive.tellToolChanges('pam', true, google).length, 3, 'so it is told at the next start');
    const got = fs.readdirSync(box).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(box, f), 'utf8')));
    assert.deepEqual(got.map((m) => m.subject), [T.TOOLS_CHANGED_SUBJECT]);
    assert.match(got[0].body, /repeats/);
    assert.deepEqual(hive.tellToolChanges('pam', true, google), [], 'once');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('every member start runs the check with its real resume flag and tool servers', () => {
  const main = fs.readFileSync(path.join(ROOT, 'src/main/index.ts'), 'utf8');
  assert.match(main, /hive\.tellToolChanges\(opts\.hive\.id, didResume, ownToolServers\)/);
  // Each server of the app's own: one left out would never be checked.
  const own = main.match(/Object\.assign\(ownToolServers,[^;]+;/)[0];
  for (const name of ['mdMail', 'mdIntegrations', 'mdGit', 'mdWhatsApp', 'mdGoogle']) assert.ok(own.includes(`${name}ScriptPath()`), name);
});
