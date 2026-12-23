'use strict';

/**
 * God has to know the LIVE floor across its own restarts — a roster it read once
 * goes stale, and it then messages agents that were archived or killed. So the
 * roster is PUSHED into god's context (SessionStart + every prompt) rather than
 * pulled.
 *
 * Only one `additionalContext` may be returned per hook, so the roster and the
 * operator-steer path must MERGE — otherwise they silently displace each other.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

// hooks.ts pulls Notification from electron; outside Electron that resolve gives
// a path string, so seed the cache with the surface the server actually touches.
const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron,
  filename: electron,
  loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const { HiveManager } = loadTs('src/main/hive.ts');
const { HookServer } = loadTs('src/main/hooks.ts');

const CONFIG = { notifications: false };

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'md-roster-inj-'));
}

async function floor(t, { steer } = {}) {
  const home = tmpHome();
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god-1', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'jim-1', name: 'Jim', provider: 'claude', cwd: home });

  const control = steer
    ? { takeSteer: (id) => (id === 'god-1' ? steer : null), shouldHalt: () => false, toolDecision: () => ({ deny: false }) }
    : undefined;
  const server = new HookServer(hive, () => null, () => CONFIG, control, undefined);
  const fire = (agent_id, hook_event_name, extra = {}) => server.handle({ agent_id, hook_event_name, session_id: 's1', ...extra });
  return { home, hive, server, fire };
}

function snapshot(hive) {
  hive.writeFleetSnapshot({
    ts: Date.now() - 4000,
    agents: [
      { id: 'god-1', name: 'Michael', role: 'orchestrator', isGod: true, breaker: 'ok', tokens: 812_400, usd: 4.2199, lastActiveSecAgo: 6, inboxBacklog: 2 },
      { id: 'jim-1', name: 'Jim', role: 'agent', breaker: 'warn', tokens: 120_401, usd: 1.0231, lastActiveSecAgo: 240, inboxBacklog: 0 },
      { id: 'pam-1', name: 'Pam', role: 'agent', breaker: 'ok', tokens: 0, usd: 0, lastActiveSecAgo: null, inboxBacklog: 0 }
    ]
  });
}

const context = (res) => res?.hookSpecificOutput?.additionalContext ?? '';

test('the roster line carries the whole floor and its state', async (t) => {
  const { hive } = await floor(t);
  assert.equal(hive.rosterContext(), null, 'no snapshot yet — inject nothing rather than noise');

  snapshot(hive);
  const line = hive.rosterContext();

  assert.ok(!line.includes('\n'), 'must stay a single compact line');
  for (const id of ['god-1', 'jim-1', 'pam-1']) assert.ok(line.includes(id), `missing ${id}`);
  assert.match(line, /812k tok/);
  assert.match(line, /\$4\.22/);
  assert.match(line, /inbox 2/);
  assert.match(line, /breaker warn/);
  assert.match(line, /god-1[^;]*you/, 'god has to be able to spot itself');
  assert.match(line, /no activity yet/, 'an agent that never ran must not read as "active never"');
  assert.match(line, /SUPERSEDES/, 'the point is to override what god remembers');
  assert.ok(line.length < 1200, `too long for a 3-agent floor: ${line.length} chars`);
});

test('each agent line carries its live context-window occupancy (ctx NN%)', async (t) => {
  const { hive, fire } = await floor(t);
  snapshot(hive);

  // No Status tick yet — a bare direct call (no callback) must not add ctx.
  assert.ok(!hive.rosterContext().includes('ctx '), 'no occupancy when no statusLine tick has fired');

  // Seed live context-window accounting through the statusLine shim path.
  // god-1: 62% of a 200k window; jim-1: 99% (near-full, the routing signal).
  await fire('god-1', 'Status', { context_window: { total_input_tokens: 124000, context_window_size: 200000 } });
  await fire('jim-1', 'Status', { context_window: { total_input_tokens: 99000, context_window_size: 100000 } });

  // Read the roster the way god actually receives it: injected on a prompt,
  // which is where HookServer layers the LIVE occupancy onto the disk snapshot.
  const line = context(await fire('god-1', 'UserPromptSubmit'));
  assert.ok(line.includes('LIVE ROSTER'), 'roster injected on prompt');
  assert.match(line, /god-1[^;]*ctx 62%/, 'god line shows its own occupancy');
  assert.match(line, /jim-1[^;]*ctx 99%/, 'a near-full agent is flagged to god');
  // pam-1 never fired a Status tick — its line must NOT get ctx.
  assert.match(line, /pam-1[^;]*\(agent, no activity yet\)/, 'no ctx for an agent with no Status data');
  assert.ok(!line.includes('\n'), 'still a single compact line');
});

test('renaming changes only the display name and reaches god immediately', async (t) => {
  const { home, hive } = await floor(t);
  snapshot(hive);
  const agentDir = path.join(home, 'hive', 'agents', 'jim-1');
  const before = hive.registry().agents['jim-1'];

  const result = hive.renameAgent('jim-1', '  Kevin  ');

  assert.deepEqual(result, { ok: true, name: 'Kevin' });
  assert.deepEqual(hive.registry().agents['jim-1'], { ...before, name: 'Kevin' },
    'registry metadata must be unchanged apart from the display name');
  assert.equal(fs.existsSync(agentDir), true, 'the id-derived agent directory must not move');
  assert.match(hive.rosterContext(), /jim-1 "Kevin"/);
  assert.doesNotMatch(hive.rosterContext(), /jim-1 "Jim"/);
});

test('rename rejects empty and unknown agents without changing the registry', async (t) => {
  const { hive } = await floor(t);

  assert.equal(hive.renameAgent('jim-1', '   ').ok, false);
  assert.equal(hive.renameAgent('missing', 'Kevin').ok, false);
  assert.equal(hive.registry().agents['jim-1'].name, 'Jim');
});

test('god gets the roster on SessionStart and on every prompt — nobody else does', async (t) => {
  const { hive, fire } = await floor(t);
  snapshot(hive);

  const start = await fire('god-1', 'SessionStart');
  assert.match(context(start), /LIVE ROSTER/);
  assert.equal(start.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(context(await fire('god-1', 'UserPromptSubmit')), /LIVE ROSTER/);

  assert.doesNotMatch(context(await fire('jim-1', 'SessionStart')), /LIVE ROSTER/);
  assert.doesNotMatch(context(await fire('jim-1', 'UserPromptSubmit')), /LIVE ROSTER/);
  assert.doesNotMatch(context(await fire('god-1', 'PostToolUse')), /LIVE ROSTER/,
    'prompt boundaries only — not once per tool call');
});

test('a queued operator steer is not swallowed by the roster', async (t) => {
  const steer = 'OPERATOR: stop and summarize.';
  const { hive, fire } = await floor(t, { steer });
  snapshot(hive);

  const ctx = context(await fire('god-1', 'UserPromptSubmit'));
  assert.match(ctx, /LIVE ROSTER/);
  assert.ok(ctx.includes(steer), 'only one additionalContext exists — the two must merge, not race');
});

test('a corrupt fleet.json degrades to no injection instead of throwing into a hook', async (t) => {
  const { home, hive, fire } = await floor(t);
  snapshot(hive);
  fs.writeFileSync(path.join(home, 'hive', 'fleet.json'), '{ not json');

  assert.equal(hive.rosterContext(), null);
  const res = await fire('god-1', 'SessionStart');
  assert.doesNotMatch(context(res), /LIVE ROSTER/);
});

// --- 1:1 is gone (docs/designs/remove-one-to-one.md) ------------------------

test('a member an older version left in 1:1 is released at launch, and Michael sees them as free', async (t) => {
  // Value: protects=a member held by an older version gets work again; fails_when=the old flag survives a launch or the roster still marks it; why_new=R3, nothing can end a hold any more; seam=none
  const { home, hive } = await floor(t);
  const file = path.join(home, 'hive', 'registry.json');
  const reg = JSON.parse(fs.readFileSync(file, 'utf8'));
  reg.agents['jim-1'].onHold = true;
  fs.writeFileSync(file, JSON.stringify(reg));
  hive.ensureHive();
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(!('onHold' in after.agents['jim-1']));
  assert.deepEqual(Object.keys(after.agents), Object.keys(reg.agents), 'nobody is lost');
  snapshot(hive);
  assert.doesNotMatch(hive.rosterContext(), /hold/i);

  const before = fs.statSync(file).mtimeMs;
  hive.ensureHive();
  assert.equal(fs.statSync(file).mtimeMs, before, 'nothing is saved when nobody is held');
  fs.writeFileSync(file, '{ torn "onHold": true');
  hive.ensureHive();
  assert.equal(fs.readFileSync(file, 'utf8'), '{ torn "onHold": true', 'an unreadable roster is left alone');
});
