'use strict';

/**
 * Who may use WhatsApp (docs/designs/whatsapp-channel.md): one rule,
 * whatsappAccess, applied by the PreToolUse hook and the broker. Only the
 * member who holds "Can check WhatsApp", while the office has an account, and
 * only while no second member holds it too. md-whatsapp passes the connector
 * gate as one of the app's own servers.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const shared = loadTs('src/shared/whatsapp.ts');
const { connectorAccess, mcpTarget } = loadTs('src/shared/claudeConnectors.ts');
const { HookServer } = loadTs('src/main/hooks.ts');
const { HiveManager } = loadTs('src/main/hive.ts');

const account = { id: 'w1', provider: 'bird', region: 'us1', status: 'connected', createdAt: 1, updatedAt: 1 };
const office = (caps, wa = account) => ({ whatsapp: wa, agentCapabilities: caps });

test('the access rule: the holder only, with an account, and one holder', () => {
  const cfg = office({ ana: { whatsapp: { enabled: true } }, bo: {} });
  assert.deepEqual(shared.whatsappAccess(cfg, 'ana', 'read'), { ok: true });
  assert.deepEqual(shared.whatsappAccess(cfg, 'ana', 'suggest'), { ok: true });
  assert.equal(shared.whatsappAccess(cfg, 'bo', 'read').ok, false);
  assert.equal(shared.whatsappAccess(cfg, 'ana', undefined).ok, false);
  assert.match(shared.whatsappAccess(office({ ana: { whatsapp: { enabled: true } } }, null), 'ana', 'read').reason, /removed in Settings/);
  const two = office({ ana: { whatsapp: { enabled: true } }, bo: { whatsapp: { enabled: true } } });
  assert.match(shared.whatsappAccess(two, 'ana', 'read').reason, /pick one/);
  assert.equal(shared.WHATSAPP_TOOL_OPS.constructor, undefined, 'no prototype names');
  assert.equal(shared.whatsappHolder(cfg.agentCapabilities), 'ana');
  assert.equal(shared.whatsappHolder(cfg.agentCapabilities, 'ana'), undefined);
});

test('small helpers: region, window, contact key, masking and chat links', () => {
  assert.equal(shared.birdRegionOf('bk_us1_abc'), 'us1');
  assert.equal(shared.birdRegionOf(' bm_eu1_Z9 '), 'eu1');
  assert.equal(shared.birdRegionOf('sk_live_x'), null);
  assert.equal(shared.windowOpen(1000, 1000 + shared.SERVICE_WINDOW_MS - 1), true);
  assert.equal(shared.windowOpen(1000, 1000 + shared.SERVICE_WINDOW_MS), false);
  assert.equal(shared.windowOpen(undefined, 0), false);
  assert.equal(shared.contactKey({ phone_number: '+15551112222', bsuid: 'x' }), '+15551112222');
  assert.equal(shared.contactKey({ phone_number: '5551112222', bsuid: ' US.123 ' }), 'bsuid:US.123');
  assert.equal(shared.contactKey({}), null);
  assert.equal(shared.maskPhone('+15551112222'), '…2222');
  assert.equal(shared.maskPhone('bsuid:US.1'), 'WhatsApp user');
  assert.deepEqual(shared.whatsappChatLink('+15551112222', 'See you at 3 & bring it'), {
    app: 'whatsapp://send?phone=15551112222&text=See%20you%20at%203%20%26%20bring%20it',
    web: 'https://wa.me/15551112222?text=See%20you%20at%203%20%26%20bring%20it'
  });
  assert.equal(shared.whatsappChatLink('bsuid:US.1', 'x'), null);
});

test('md-whatsapp is one of the app\'s own servers to the connector gate, with no resources', () => {
  assert.equal(mcpTarget({}, 'mcp__md-whatsapp__list_chats', {}).kind, 'app');
  assert.deepEqual(connectorAccess({}, 'ana', 'mcp__md-whatsapp__list_chats', {}, false), { ok: true });
  assert.equal(connectorAccess({}, 'ana', 'ReadMcpResourceTool', { server: 'md-whatsapp' }, false).ok, false);
});

test('the hook refuses md-whatsapp to anyone but the holder, before the broker', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-wa-hook-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  for (const id of ['ana', 'bo']) await hive.ensureAgent({ id, name: id, provider: 'claude', cwd: home });
  let cfg = office({ ana: { whatsapp: { enabled: true } }, bo: {} });
  const hook = new HookServer(hive, () => null, () => ({ harnessHome: home, ...cfg }));
  const call = (agent, tool) => hook.handle({ agent_id: agent, session_id: 's1', hook_event_name: 'PreToolUse', tool_name: `mcp__md-whatsapp__${tool}`, tool_input: { contact: '+15551112222' }, cwd: home });
  const denied = (r) => r?.hookSpecificOutput?.permissionDecision === 'deny';
  assert.ok(!denied(await call('ana', 'read_chat')));
  assert.ok(!denied(await call('ana', 'suggest_reply')));
  const bo = await call('bo', 'read_chat');
  assert.ok(denied(bo));
  assert.match(bo.hookSpecificOutput.permissionDecisionReason, /Capabilities/);
  assert.ok(denied(await call('ana', 'send')), 'a tool with no access rule is refused');
  cfg = office({ ana: { whatsapp: { enabled: true } } }, null);
  assert.ok(denied(await call('ana', 'list_chats')), 'a removed account is refused on the next call');
});

test('index.ts starts the poller with the hive, stops it on quit, reset and office switch, and checks again on wake', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.ts'), 'utf8');
  const body = (name) => {
    const at = src.indexOf(`function ${name}(`);
    assert.ok(at >= 0, `${name} exists`);
    const next = src.indexOf('\nfunction ', at + 10);
    return src.slice(at, next < 0 ? undefined : next);
  };
  assert.match(body('bootstrapHiveServices'), /if \(SHOW_WHATSAPP\) whatsappService\.start\(\)/);
  for (const fn of ['stopTheOffice', 'stopForReset', 'switchOffice']) assert.match(body(fn), /whatsappService\.stop\(\)/, fn);
  assert.match(body('onSystemResume'), /whatsappService\.poke\(\)/);
  assert.match(src, /\[WHATSAPP_MCP_SERVER\]: \{ command: hive\.nodeCommand\(\), args: \[mdWhatsAppScriptPath\(\)\], env \}/, 'the holder gets md-whatsapp at spawn');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8'), /from: resources\/md-whatsapp-mcp\.cjs/, 'the server is packaged');
});
