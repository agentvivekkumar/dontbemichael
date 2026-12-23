/**
 * The Pi engine, exercised rather than described.
 *
 * The build that carried this engine before 2026-11-11 shipped a bridge written
 * from a guess at Pi's API — its own comment said "LIVE-UNVERIFIED" — and nothing
 * here could have told anyone it was wrong: the event names, the payload fields
 * and the block contract were all invented, so a Pi member ran with every office
 * gate silently inert. The point of this file is that the bridge is the real
 * artifact the spawn writes, loaded and driven, with a socket standing in for the
 * app and a stub standing in for Pi. No paid calls and no Pi process.
 *
 * What it holds:
 *   - a refusal from the app stops the call, with the app's own reason;
 *   - no answer from the app ALSO stops the call (fail closed): a call nobody
 *     checked is not a call that may run;
 *   - Pi's tool names arrive as the names every gate is written for;
 *   - the shell is wrapped off the network before anything is asked about it;
 *   - Stop is sent when Pi has settled, not when a run ends and may resume;
 *   - the owner's provider credentials never reach a member's config dir.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const loadTs = require('./load-ts.cjs');

const { HiveManager, stripPiCredentials, stripPiKeyRefs, shellSandbox } = loadTs('src/main/hive.ts');

const FAKE_HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-pi-home-')));
process.env.HOME = FAKE_HOME;
process.env.USERPROFILE = FAKE_HOME;
process.on('exit', () => fs.rmSync(FAKE_HOME, { recursive: true, force: true }));

/** The bridge file a real spawn writes, and the env that spawn sets. */
async function spawnPi(t) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-pi-')));
  const home = path.join(base, 'HarnessAgents');
  const business = path.join(base, 'Documents', 'Pho Bakery');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(business, { recursive: true });
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  const injection = await hive.ensureAgent(
    { id: 'pi-1', name: 'Worker', provider: 'pi', cwd: business, isGod: false },
    { businessFolder: business }
  );
  const dashE = injection.args.indexOf('-e');
  return { injection, bridge: injection.args[dashE + 1], base };
}

/** A stand-in for the app: answers every frame with `answer`, or stays silent
 *  when it is null, and keeps what it was sent. */
function fakeApp(t, answer) {
  const sock = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'md-pi-sock-')), 's');
  const frames = [];
  const server = net.createServer((conn) => {
    let buf = '';
    conn.setEncoding('utf8');
    conn.on('data', (d) => {
      buf += d;
      let cut = buf.indexOf('\n');
      while (cut >= 0) {
        try { frames.push(JSON.parse(buf.slice(0, cut))); } catch { /* a frame we cannot read is a frame the app drops */ }
        buf = buf.slice(cut + 1);
        cut = buf.indexOf('\n');
      }
      if (answer === null) conn.end();
      else conn.end(JSON.stringify(answer));
    });
    conn.on('error', () => { /* the bridge may hang up first */ });
  });
  return new Promise((resolve) => {
    server.listen(sock, () => {
      t.after(() => { try { server.close(); } catch { /* already down */ } });
      resolve({ sock, frames });
    });
  });
}

const DENY = (reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
const ALLOW = {};

let loads = 0;

/** Load the bridge with this env and collect what it subscribes to. Each load
 *  gets its own URL: the bridge reads its env once, at import. */
async function load(bridge, env) {
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const mod = await import(`${pathToFileURL(bridge).href}?v=${++loads}`);
  const handlers = new Map();
  mod.default({ on: (name, fn) => handlers.set(name, fn) });
  return handlers;
}

test('a refusal from the app stops the call, with the app\'s own reason', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, DENY('Research is the only one who uses the internet.'));
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'kelly', HIVE_HOOK_SEAL: 'seal-1', HIVE_PI_SHELL_WRAP: undefined });

  const out = await on.get('tool_call')({ toolName: 'read', toolCallId: 'c1', input: { path: '/tmp/x' } });
  assert.deepEqual(out, { block: true, reason: 'Research is the only one who uses the internet.' });

  const pre = frames.find((f) => f.hook_event_name === 'PreToolUse');
  assert.ok(pre, 'a PreToolUse frame must reach the app');
  assert.equal(pre.agent_id, 'kelly', 'the frame must say who is calling');
  assert.equal(pre.hook_token, 'seal-1', 'the frame must carry the spawn seal (issue #61)');
});

test('no answer from the app stops the call too', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock } = await fakeApp(t, null);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'kelly', HIVE_HOOK_SEAL: 'seal-1' });
  const out = await on.get('tool_call')({ toolName: 'write', toolCallId: 'c2', input: { path: '/tmp/x', content: 'hi' } });
  assert.equal(out && out.block, true, 'a call the app never judged must not run');
});

test('an allowed call runs, and arrives in the names the gates are written for', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick', HIVE_HOOK_SEAL: 'seal-2' });

  for (const [pi, claude] of [['read', 'Read'], ['write', 'Write'], ['edit', 'Edit'], ['ls', 'LS'], ['find', 'Glob'], ['grep', 'Grep'], ['bash', 'Bash'], ['powershell', 'Bash']]) {
    const out = await on.get('tool_call')({ toolName: pi, toolCallId: `c-${pi}`, input: { path: '/tmp/x', command: 'ls' } });
    assert.equal(out, undefined, `${pi}: an allowed call must not be blocked`);
    const frame = frames.find((f) => f.tool_use_id === `c-${pi}`);
    assert.equal(frame.tool_name, claude, `${pi} must reach the app as ${claude}`);
  }

  // A file call is judged by the path it names, under the field the rules read.
  const read = frames.find((f) => f.tool_use_id === 'c-read');
  assert.equal(read.tool_input.file_path, '/tmp/x', 'a path must arrive as file_path as well as path');

  // An MCP call keeps its own name: mail and connectors are gated on it, and Pi
  // spells it exactly as Claude does.
  await on.get('tool_call')({ toolName: 'mcp__md-mail__list_mailboxes', toolCallId: 'c-mail', input: {} });
  assert.equal(frames.find((f) => f.tool_use_id === 'c-mail').tool_name, 'mcp__md-mail__list_mailboxes');
});

test('codemode is refused: no sandbox and no shell wrapper reaches it', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick' });
  const out = await on.get('tool_call')({ toolName: 'codemode', toolCallId: 'c3', input: { code: 'require("net")' } });
  assert.equal(out && out.block, true, 'generated code must not run inside Pi itself');
});

test('the shell is wrapped off the network before the call is judged', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick', HIVE_PI_SHELL_WRAP: '/usr/bin/bwrap --unshare-net --dev-bind / / --proc /proc --' });

  const event = { toolName: 'bash', toolCallId: 'c4', input: { command: 'curl https://example.com' } };
  await on.get('tool_call')(event);
  assert.ok(event.input.command.startsWith('/usr/bin/bwrap --unshare-net'), 'the command Pi runs must be the wrapped one');
  assert.ok(event.input.command.includes('curl https://example.com'), 'the command itself must survive the wrapping');
  // Quoting is what breaks a wrapper, so the command goes in on stdin, verbatim.
  assert.ok(event.input.command.includes("bash -s <<'HIVE_PI_COMMAND_EOF'"), 'the command must ride a quoted heredoc, not the argv');

  // Wrapping twice would nest a sandbox inside a sandbox on a retried call.
  const again = { toolName: 'bash', toolCallId: 'c5', input: { command: event.input.command } };
  await on.get('tool_call')(again);
  assert.equal(again.input.command, event.input.command, 'an already wrapped command must be left alone');
});

test('with no wrapper the command is untouched, so the app can limit the member instead', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick', HIVE_PI_SHELL_WRAP: undefined });
  const event = { toolName: 'bash', toolCallId: 'c6', input: { command: 'ls' } };
  await on.get('tool_call')(event);
  assert.equal(event.input.command, 'ls', 'without a sandbox the bridge must not pretend there is one');
});

test('Stop is sent when Pi has settled, not when a run ends and may resume', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'pam', HIVE_HOOK_SEAL: 'seal-3' });

  // agent_end still auto-retries, auto-compacts and drains queued messages, so a
  // Stop there hands a working member its inbox (pi 1.5.2 docs/extensions.md).
  assert.equal(on.has('agent_end'), false, 'agent_end must not be what ends the turn');
  assert.equal(on.has('agent_settled'), true, 'agent_settled is the end of the work');

  await on.get('agent_settled')({ aborted: false });
  await new Promise((r) => setTimeout(r, 50));
  const stop = frames.find((f) => f.hook_event_name === 'Stop');
  assert.ok(stop, 'the app must be told the member is idle');
  assert.equal(stop.agent_id, 'pam');
  assert.equal(stop.hook_token, 'seal-3');
});

test('every finalized call is reported, failures as failures', async (t) => {
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick' });

  await on.get('tool_execution_end')({ toolName: 'bash', toolCallId: 'c7', isError: false });
  await on.get('tool_execution_end')({ toolName: 'bash', toolCallId: 'c8', isError: true });
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(frames.some((f) => f.hook_event_name === 'PostToolUse' && f.tool_use_id === 'c7'));
  assert.ok(frames.some((f) => f.hook_event_name === 'PostToolUseFailure' && f.tool_use_id === 'c8'));
});

test('a member\'s config dir carries the office\'s bridge and nothing of the owner\'s', async (t) => {
  const { injection } = await spawnPi(t);
  const home = injection.env.PI_CODING_AGENT_DIR;
  // It is the app's folder, not the member's: the bridge is code that runs at
  // the next start, and a member that could rewrite it could take its gates off.
  assert.equal(path.basename(path.dirname(home)), 'agent-settings');
  const settings = JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8'));
  assert.deepEqual(settings.packages, [], 'none of the owner\'s global Pi packages load into a worker');
  // The member can write its own cwd, so a project-local .pi would be its own
  // code running outside every gate at the next start.
  assert.equal(settings.defaultProjectTrust, 'never');
  assert.ok(settings.extensions.some((e) => e.endsWith('hive-bridge.js')), 'the bridge is declared, not only discovered');
});

test('a literal provider key becomes an environment reference, never a copy', () => {
  const models = JSON.stringify({
    providers: {
      'beellama': { baseUrl: 'http://localhost:8080/v1', api: 'openai', apiKey: 'sk-live-do-not-copy-me', models: [{ id: 'q27b', contextWindow: 98304 }] },
      'vllm-coder390': { baseUrl: 'http://localhost:8080/v1', apiKey: '$MY_OWN_VAR' },
      'from-command': { apiKey: '!pass show openai' }
    }
  });
  const held = stripPiCredentials(models);
  const doc = JSON.parse(held.json);

  // The file a member reads carries a reference; the value goes to Pi's process.
  assert.equal(doc.providers.beellama.apiKey, '$PI_KEY_BEELLAMA');
  assert.equal(held.env.PI_KEY_BEELLAMA, 'sk-live-do-not-copy-me');
  assert.ok(!held.json.includes('sk-live-do-not-copy-me'), 'no literal key in the file');

  // Deleting the field instead would leave a provider that cannot authenticate,
  // which on a machine whose models are all local is a member that cannot work
  // (verified live: "No API key found for the selected model").
  assert.equal(doc.providers.beellama.baseUrl, 'http://localhost:8080/v1');
  assert.equal(doc.providers.beellama.models[0].id, 'q27b');

  // A value that is already a reference holds no secret: it is left alone and
  // nothing is added to the environment for it.
  assert.equal(doc.providers['vllm-coder390'].apiKey, '$MY_OWN_VAR');
  assert.equal(doc.providers['from-command'].apiKey, '!pass show openai');
  assert.deepEqual(Object.keys(held.env), ['PI_KEY_BEELLAMA']);

  // A file we cannot read is not a file we may hand over.
  assert.deepEqual(stripPiCredentials('{not json'), { json: '{}', env: {} });
});

test('a credential-shaped field with no reference form is dropped', () => {
  const held = stripPiCredentials(JSON.stringify({ providers: { x: { apiKey: 'k', headers: { authorization: 'Bearer abc' } } } }));
  assert.ok(!held.json.includes('Bearer abc'), 'only apiKey has a documented reference form');
  assert.ok(!held.json.includes('"authorization"'));
});

test('the shell sandbox is an absolute path, or nothing', () => {
  const found = (p) => p === '/usr/bin/bwrap';
  const wrap = shellSandbox([], [], [], 'linux', '/home/x/bin:/usr/bin', found);
  assert.ok(wrap.startsWith("'/usr/bin/bwrap' "), 'a member must never resolve the wrapper from its own PATH');
  assert.ok(wrap.includes('--unshare-net'), 'no network');
  assert.ok(wrap.includes('--ro-bind / /'), 'the disk is read only but for what the member may write');
  assert.equal(shellSandbox([], [], [], 'linux', '/home/x/bin', found), null, 'no bubblewrap means no pretending');
  assert.equal(shellSandbox([], [], [], 'darwin', '/usr/bin', found), null, 'Claude Code brings its own sandbox on a Mac');
  assert.equal(shellSandbox([], [], [], 'win32', '/usr/bin', found), null, 'Windows has no shell sandbox (#187)');
});

test('the shell cannot read the seal, the socket or a provider key', () => {
  const found = (p) => p === '/usr/bin/bwrap';
  const wrap = shellSandbox([], [], ['PI_KEY_BEELLAMA'], 'linux', '/usr/bin', found);
  // A command that could read the seal could write the app a frame of its own.
  assert.ok(wrap.includes('--unsetenv HIVE_HOOK_SEAL'), wrap);
  assert.ok(wrap.includes('--unsetenv HIVE_SOCK'), wrap);
  assert.ok(wrap.includes('--unsetenv PI_KEY_BEELLAMA'), wrap);
  // A name that is not a name cannot become a flag.
  assert.ok(!shellSandbox([], [], ['not a var; rm -rf /'], 'linux', '/usr/bin', found).includes('rm -rf'));
});

test('a writable folder with a space in it stays one argument', () => {
  const found = (p) => p === '/usr/bin/bwrap';
  const wrap = shellSandbox(['/home/x/Documents/Pho Bakery', '/home/x/HarnessAgents/hive/agents/kelly'], [], [], 'linux', '/usr/bin', found);
  // The business folder is the business's own name, so a space is the normal
  // case, not the odd one. Unquoted it becomes two arguments and bubblewrap
  // either refuses to start or binds the wrong folder.
  assert.ok(wrap.includes(`--bind '/home/x/Documents/Pho Bakery' '/home/x/Documents/Pho Bakery'`), wrap);
  assert.ok(wrap.includes(`--bind '/home/x/HarnessAgents/hive/agents/kelly'`), wrap);
  // A folder named with a quote cannot be allowed to end the quoting.
  const odd = shellSandbox([`/home/x/Bob's Diner`], [], [], 'linux', '/usr/bin', found);
  assert.ok(odd.includes(`'/home/x/Bob'\\''s Diner'`), odd);
});

test('the member\'s own folders are writable inside the sandbox, its bridge is not', async (t) => {
  const { injection } = await spawnPi(t);
  const wrap = injection.env.HIVE_PI_SHELL_WRAP;
  if (!wrap) return; // no bubblewrap on this machine: the member is limited instead
  const home = injection.env.PI_CODING_AGENT_DIR;
  assert.ok(!wrap.includes(`--bind '${home}'`), 'the config dir must never be bound writable');
  assert.ok(wrap.includes('--bind '), 'the member must be able to write its own folders');
});

// ─── The four the review asked for (#853) ────────────────────────────────────

test('review 1: a Pi member is walled on every platform, not only where it can be sandboxed', () => {
  // Value: protects=a Pi member off Linux cannot read other members' memory, the app's own folder or the owner's Pi keys; fails_when=the wall stops covering Pi, or stops being invoked for it; seam=source pins + the pure decision; no_claim=a live macOS run
  const F = loadTs('src/shared/folderAccess.ts');
  const peers = ['/biz/Sales', '/HarnessAgents/hive/agents/dwight'];
  const own = ['/biz/Support', '/HarnessAgents/hive/agents/kelly'];
  for (const cmd of ['cat /biz/Sales/notes.md', 'grep x /HarnessAgents/hive/agents/dwight/memory.md', 'cat ../Sales/x']) {
    assert.deepEqual(F.shellTextWallDecision(cmd, peers, own, F.PI_SHELL_WALL), { deny: true, reason: F.PI_SHELL_WALL }, cmd);
  }
  for (const cmd of ['ls -la', 'cat /biz/Support/case-12.md']) {
    assert.deepEqual(F.shellTextWallDecision(cmd, peers, own, F.PI_SHELL_WALL), { deny: false }, cmd);
  }
  // The app's own folders match by full path only, as Antigravity's do.
  const exact = ['/home/x/.pi', '/HarnessAgents/agent-settings', '/HarnessAgents/private'];
  for (const cmd of ['cat /home/x/.pi/agent/models.json', 'cat /HarnessAgents/agent-settings/kelly.pi/settings.json', 'ls /HarnessAgents/private']) {
    assert.deepEqual(F.shellTextWallDecision(cmd, [], own, F.PI_SHELL_WALL, exact), { deny: true, reason: F.PI_SHELL_WALL }, cmd);
  }
  assert.doesNotMatch(F.PI_SHELL_WALL, /[\u2013\u2014]/, 'the owner reads this: no dashes');

  // Wired in, not only written: the wall must be INVOKED for Pi, on every
  // platform, and its own branch must be the one that answers.
  const hooks = fs.readFileSync(path.resolve(__dirname, '../src/main/hooks.ts'), 'utf8');
  assert.match(hooks, /toolName === 'Bash' && \(process\.platform === 'win32' \|\| this\.onAntigravity\(agentId\) \|\| this\.onPi\(agentId\)\)/);
  assert.match(hooks, /if \(me\.provider === 'pi'\) \{[\s\S]{0,800}return shellTextWallDecision\(command, peers, own, PI_SHELL_WALL, exact\)/);
  // A wall that could not judge refuses for Pi, as it does for Antigravity.
  assert.match(hooks, /this\.onAntigravity\(agentId\) \|\| this\.onPi\(agentId\) \? \{ deny: true/);
});

test('review 2: a command carrying the marker is refused, never run unwrapped', async (t) => {
  // Value: protects=one word in a comment cannot turn the sandbox off; fails_when=such a command runs at all, wrapped or not; seam=the bridge itself; no_claim=what the model then does
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, ALLOW);
  const framesOf = () => frames;
  const wrap = "'/usr/bin/bwrap' --unshare-net --unshare-pid --ro-bind / / --";
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick', HIVE_PI_SHELL_WRAP: wrap });

  const sneaky = { toolName: 'bash', toolCallId: 'm1', input: { command: 'echo hi # HIVE_PI_COMMAND_EOF' } };
  const out = await on.get('tool_call')(sneaky);
  assert.equal(out && out.block, true, 'a command that cannot be wrapped must not run');
  assert.equal(sneaky.input.command, 'echo hi # HIVE_PI_COMMAND_EOF', 'and must not be rewritten either');
  // The office still sees the attempt: a refusal the bridge makes on its own
  // would otherwise be invisible to the app that is supposed to be watching.
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(framesOf().some((f) => f.hook_event_name === 'PreToolUse' && f.tool_use_id === 'm1'), 'the attempt must reach the app');

  // A command already wrapped (a retry) is left alone, not wrapped twice.
  const retried = { toolName: 'bash', toolCallId: 'm2', input: { command: wrap + " bash -s <<'HIVE_PI_COMMAND_EOF'\nls\nHIVE_PI_COMMAND_EOF" } };
  const kept = retried.input.command;
  assert.equal(await on.get('tool_call')(retried), undefined, 'an already wrapped command is not refused');
  assert.equal(retried.input.command, kept, 'nor wrapped a second time');

  // Pi's powershell tool is not wrapped: it exists on Windows, where there is no
  // sandbox to wrap it in, and PowerShell would not run a bash heredoc.
  const ps = { toolName: 'powershell', toolCallId: 'm3', input: { command: 'Get-ChildItem' } };
  await on.get('tool_call')(ps);
  assert.equal(ps.input.command, 'Get-ChildItem');
});

test('review 3: the keys and the owner\'s own Pi folder are out of the shell\'s reach', async (t) => {
  // Value: protects=a Pi member's shell reads neither the owner's literal provider keys nor another member's memory, and cannot read the seal back; fails_when=a hidden path or an unset name is dropped; seam=the sandbox string; no_claim=bubblewrap's own behaviour (checked live)
  const found = (p) => p === '/usr/bin/bwrap';
  const wrap = shellSandbox(
    ['/HarnessAgents/hive/agents/kelly'],
    ['/home/x/.pi', '/HarnessAgents/agent-settings', '/HarnessAgents/private', '/HarnessAgents/hive/agents'],
    ['PI_KEY_BEELLAMA'],
    'linux', '/usr/bin', found
  );
  // `--ro-bind / /` alone would leave the owner's own models.json readable.
  assert.ok(wrap.includes(`--tmpfs '/home/x/.pi'`), wrap);
  assert.ok(wrap.includes(`--tmpfs '/HarnessAgents/agent-settings'`), 'the member must not read its own bridge either');
  assert.ok(wrap.includes(`--tmpfs '/HarnessAgents/private'`));
  // Hidden parent, own folder bound back after it, in that order.
  assert.ok(wrap.indexOf(`--tmpfs '/HarnessAgents/hive/agents'`) < wrap.indexOf(`--bind '/HarnessAgents/hive/agents/kelly'`), wrap);
  // A separate PID namespace: nothing of Pi's own process, nor of other members'.
  assert.ok(wrap.includes('--unshare-pid'), wrap);
  assert.ok(wrap.includes('--unsetenv PI_KEY_BEELLAMA') && wrap.includes('--unsetenv HIVE_HOOK_SEAL'));
});

test('review 3b: where the shell cannot be held, the key is not handed over at all', async (t) => {
  // Value: protects=the office never puts a provider key where a member's shell can read it; fails_when=a $PI_KEY_ reference is written with no sandbox to unset it; seam=stripPiKeyRefs; no_claim=the spawn branch's own choice (its own assertion below)
  const withKey = stripPiCredentials(JSON.stringify({ providers: { beellama: { baseUrl: 'http://x', apiKey: 'sk-live' } } }));
  assert.equal(JSON.parse(withKey.json).providers.beellama.apiKey, '$PI_KEY_BEELLAMA');
  const without = JSON.parse(stripPiKeyRefs(withKey.json));
  assert.equal(without.providers.beellama.apiKey, undefined, 'no reference where nothing will set it');
  assert.equal(without.providers.beellama.baseUrl, 'http://x', 'the provider itself stays');
  // A reference the OWNER wrote names their own variable and is theirs to keep.
  const theirs = stripPiKeyRefs(JSON.stringify({ providers: { x: { apiKey: '$MY_OWN_VAR' } } }));
  assert.equal(JSON.parse(theirs).providers.x.apiKey, '$MY_OWN_VAR');
  // And the spawn asks for one only when it has walls to put it behind.
  const hive = fs.readFileSync(path.resolve(__dirname, '../src/main/hive.ts'), 'utf8');
  assert.ok(hive.includes('this.installPiHooks(dir, prompt, !!wrap)'), 'the spawn passes whether it has walls');
  assert.ok(hive.includes('holdsShell ? held.json : stripPiKeyRefs(held.json)'), 'and the installer acts on it');
});

test('review 4: a finished call carries its input, so the loop breaker can tell two apart', async (t) => {
  // Value: protects=a Pi member is not stopped as looping after eight different bash calls; fails_when=PostToolUse goes without its input, or with it uncut; seam=the bridge + the breaker's own key; no_claim=the breaker's threshold
  const { bridge } = await spawnPi(t);
  const { sock, frames } = await fakeApp(t, ALLOW);
  const on = await load(bridge, { HIVE_SOCK: sock, AGENT_ID: 'nick' });

  await on.get('tool_execution_end')({ toolName: 'bash', toolCallId: 'b1', input: { command: 'ls one' } });
  await on.get('tool_execution_end')({ toolName: 'bash', toolCallId: 'b2', input: { command: 'ls two' } });
  await new Promise((r) => setTimeout(r, 60));

  const one = frames.find((f) => f.tool_use_id === 'b1');
  const two = frames.find((f) => f.tool_use_id === 'b2');
  assert.equal(one.tool_input.command, 'ls one', 'the input must ride the frame');
  // Through the breaker itself, as its own tests drive it: eight different calls
  // must not read as one call repeated, which is what stops a member as looping.
  const { CircuitBreaker } = loadTs('src/main/breaker.ts');
  const breaker = new CircuitBreaker(() => ({ enabled: true, hardStop: false, repeatedToolLimit: 8, errorStormLimit: 5, tokenVelocityPerMin: 60000 }));
  const T0 = 1_000_000_000_000;
  for (const f of [one, two, one, two, one, two, one, two]) breaker.recordToolUse('nick', f.tool_name, f.tool_input);
  assert.equal(breaker.tick([{ agentId: 'nick', sample: null, progressing: true, lastWorkAt: T0 }], T0)[0].state.level, 'healthy',
    'alternating bash calls must not read as a loop');
  // ...and a real loop still trips, so the frames did not simply stop mattering.
  for (let i = 0; i < 8; i++) breaker.recordToolUse('pam', one.tool_name, one.tool_input);
  assert.match(breaker.tick([{ agentId: 'pam', sample: null, progressing: true, lastWorkAt: T0 }], T0)[0].state.reason, /looping/);

  // A long string is cut where cth-hook cuts it, so the same call keys the same
  // on either engine.
  const { TOOL_KEY_STRING_CAP } = loadTs('src/main/breaker.ts');
  await on.get('tool_execution_end')({ toolName: 'bash', toolCallId: 'b3', input: { command: 'x'.repeat(TOOL_KEY_STRING_CAP + 500) } });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(frames.find((f) => f.tool_use_id === 'b3').tool_input.command.length, TOOL_KEY_STRING_CAP);
});
