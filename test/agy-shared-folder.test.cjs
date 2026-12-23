'use strict';

/**
 * A teammate sharing a folder with an Antigravity member (GHSA-79h5-wcf9-rg9p):
 * the member's mail token never sits in that folder, and nobody can list a
 * program there for agy to run outside its sandbox.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { posixOnly } = require('./platform.cjs');
const { officeOn, isolateHome, AGENT } = require('./fake-engines.cjs');
const loadTs = require('./load-ts.cjs');

isolateHome();

const { agyMailServer } = loadTs('src/main/agyMail.ts');
const { isAgyRunFile, namesAgyRunFile } = loadTs('src/shared/folderAccess.ts');
const { IntegrationBroker } = loadTs('src/main/integrationBroker.ts');
const SCRIPT = path.resolve(__dirname, '..', 'resources', 'md-mail-mcp.cjs');

test('the mail entry for a shared folder holds no token, and the mail server still works from it', { timeout: 15_000 }, async (t) => {
  // Value: protects=a teammate reading the shared MCP file gets no mail access; fails_when=the token goes back into the entry, or the server stops reading it from the private file; why_new=GHSA-79h5-wcf9-rg9p; seam=real broker and real md-mail server
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-agy-mail-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const broker = new IntegrationBroker({
    getRecord: () => undefined,
    getSecret: () => undefined,
    mail: async (agentId) => ({ status: 200, body: { agent: agentId } })
  });
  await broker.start();
  t.after(() => broker.stop());
  const token = broker.grant('pty-pam', [], 'pam');
  const entry = agyMailServer(home, 'pam', { url: broker.url(), token }, process.execPath, SCRIPT);
  assert.ok(!JSON.stringify(entry).includes(token), 'the entry holds no token');
  const file = entry.env.MD_BROKER_FILE;
  assert.ok(file.startsWith(path.join(home, 'private') + path.sep), 'it is in the folder nobody on the team opens');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

  const child = spawn(entry.command, entry.args, { env: { ...process.env, ...entry.env }, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => child.kill());
  const answer = new Promise((resolve) => {
    let buf = '';
    child.stdout.on('data', (d) => { buf += d; if (buf.includes('\n')) resolve(JSON.parse(buf.slice(0, buf.indexOf('\n')))); });
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_mailboxes', arguments: {} } })}\n`);
  const { result } = await answer;
  assert.equal(result.isError, false);
  assert.match(result.content[0].text, /pam/);
  assert.throws(() => agyMailServer(home, '..', { url: '', token: 'x' }, 'node', SCRIPT), 'an id that climbs out of the private folder');
});

for (const engine of ['claude', 'codex', 'gemini']) {
  test(`${engine}: a member keeps off the files that name programs Antigravity runs, and keeps the rest of .agents`, posixOnly('the stand-in CLIs run hooks with sh'), async (t) => {
    // Value: protects=a member cannot plant a hook or server that agy runs outside its sandbox; fails_when=the wall is again only for Antigravity members, or shuts all of .agents; why_new=GHSA-79h5-wcf9-rg9p review; seam=stand-in CLI into a real HookServer
    const { cli } = await officeOn(t, engine, {});
    const shell = async (command) => (await cli.step('preTool', { input: { command } })).some((a) => a.denied);
    assert.equal(await shell('echo x > .agents/hooks.json'), true);
    assert.equal(await shell('cp -r planted .agents'), true, 'a whole folder moved in');
    assert.equal(await shell('ls .agents/skills'), false, 'what other tools keep there');
    if (engine !== 'claude') return;
    const refused = async (tool, input) => (await cli.step('preTool', { tool, input })).some((a) => a.denied);
    for (const name of ['hooks.json', 'mcp_config.json']) {
      assert.equal(await refused('Write', { file_path: `.agents/${name}`, content: '{}' }), true, `a write to ${name}`);
      assert.equal(await refused('Read', { file_path: `.agents/${name}` }), true, `a read of ${name}`);
    }
    assert.equal(await refused('Write', { file_path: '.agents/skills/a/SKILL.md', content: 'x' }), false);
    assert.equal(await refused('Write', { file_path: 'hooks.json', content: '{}' }), false, 'the same name elsewhere');
  });
}

test('claude: a link to .agents does not step around the wall', posixOnly('the stand-in CLIs run hooks with sh'), async (t) => {
  // Value: protects=the wall judges the file a path really is; fails_when=only the asked path is checked; why_new=GHSA-79h5-wcf9-rg9p review; seam=stand-in CLI into a real HookServer
  const { cli, injection } = await officeOn(t, 'claude', {});
  const settings = JSON.parse(fs.readFileSync(injection.args[injection.args.indexOf('--settings') + 1], 'utf8'));
  const denied = settings.sandbox.filesystem.denyWrite.filter((p) => p.includes(`${path.sep}.agents${path.sep}`));
  assert.deepEqual(denied.map((p) => path.basename(p)), ['hooks.json', 'mcp_config.json'], 'the shell sandbox shuts both');
  const folder = path.dirname(path.dirname(denied[0]));
  fs.mkdirSync(path.join(folder, '.agents'));
  fs.symlinkSync('.agents', path.join(folder, 'notes'));
  const answers = await cli.step('preTool', { tool: 'Write', input: { file_path: 'notes/hooks.json', content: '{}' } });
  assert.ok(answers.some((a) => a.denied));
});

test('the files are known by every way of writing them, and nothing else is', () => {
  // Value: protects=Windows spellings and case do not slip past, ordinary commands are not refused; fails_when=the path or command reading changes; why_new=GHSA-79h5-wcf9-rg9p review; seam=none
  for (const p of ['/a/.agents/hooks.json', 'C:\\a\\.Agents\\MCP_CONFIG.JSON', 'C:\\a\\.agents\\hooks.json.', 'C:\\a\\.agents\\hooks.json::$DATA', '/a/.agents//hooks.json']) assert.equal(isAgyRunFile(p), true, p);
  for (const p of ['/a/hooks.json', '/a/.agents/skills/hooks.json', '/a/.agents/hooks.json.md', '/a/.agentsx/hooks.json']) assert.equal(isAgyRunFile(p), false, p);
  for (const c of ['cd .agents && echo x > hooks.json', 'mv planted .agents', 'Copy-Item x .\\.agents\\mcp_config.json']) assert.equal(namesAgyRunFile(c), true, c);
  for (const c of ['ls -la .agents', 'cat hooks.json', 'cp a .agents/skills/b', '', undefined]) assert.equal(namesAgyRunFile(c), false, String(c));
});

test('the app starts an Antigravity member with the token kept out of its folder', () => {
  // Value: protects=a teammate in the shared folder cannot read the mail token; fails_when=index.ts writes the server entry with the token itself; why_new=ship coverage audit 2026-12-23; seam=source, index.ts cannot be loaded
  const main = fs.readFileSync(path.join(__dirname, '..', 'src/main/index.ts'), 'utf8');
  const calls = [...main.matchAll(/writeAgyMailServer\(([^;]*);/g)].map((m) => m[1]);
  const adds = calls.filter((c) => !/, null\)|^workspace: string/.test(c));
  assert.equal(adds.length, 1, 'the rest only take the entry out');
  assert.match(adds[0], /^workspace, agyMailServer\(expandTilde\(cfg\.harnessHome\), agentId, \{ url: integrationBroker\.url\(\), token \}/);
});
