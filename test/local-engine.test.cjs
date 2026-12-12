'use strict';
/**
 * Running the office on a local model server (shared/localEngine.ts).
 *
 * The runtime is still Claude Code, so "local" is entirely an environment:
 * where the API is, which model to ask for, and how big its window is. These
 * tests pin the three things that decide whether a local turn works at all —
 * one model behind every id the CLI invents, an honest context window, and no
 * traffic to an Anthropic account that does not exist — plus the wiring that
 * makes a spawn actually receive them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const le = loadTs('src/shared/localEngine.ts');
const probe = loadTs('src/main/localEngineProbe.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const SERVER = { baseUrl: 'http://192.168.1.244:8087', model: 'qwen4-35b-a3b-balanced' };

test('every model id the CLI invents points at the one model the server has', () => {
  // Value: protects=a local turn never asks the server for a model it does not serve (the first background call would 404 and the agent would stall); fails_when=any of these env ids is dropped or left as a Claude one; why_new=local mode is new; seam=none
  const env = le.localEngineEnv(SERVER);
  for (const key of [
    'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
    'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL'
  ]) {
    assert.equal(env[key], SERVER.model, key);
  }
  assert.equal(env.ANTHROPIC_BASE_URL, SERVER.baseUrl);
  // A server that wants no token still gets a non-empty bearer: an empty one
  // makes the CLI fall back to a login.
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, le.LOCAL_TOKEN_PLACEHOLDER);
  assert.equal(env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, '1');
});

test('the context window is stated, not assumed to be 1M', () => {
  // Value: protects=the CLI compacts before the real window ends; fails_when=the default or the owner's window is not passed; why_new=an unknown id is assumed to have 1M tokens; seam=none
  assert.equal(le.localEngineEnv(SERVER).CLAUDE_CODE_MAX_CONTEXT_TOKENS, String(le.DEFAULT_LOCAL_CONTEXT));
  assert.equal(le.localEngineEnv({ ...SERVER, contextWindow: 32768 }).CLAUDE_CODE_MAX_CONTEXT_TOKENS, '32768');
  // Nonsense falls back to the default rather than sending 0.
  assert.equal(le.localEngineEnv({ ...SERVER, contextWindow: 0 }).CLAUDE_CODE_MAX_CONTEXT_TOKENS, String(le.DEFAULT_LOCAL_CONTEXT));
});

test('what an owner pastes from a browser bar is accepted', () => {
  // Value: protects=a trailing slash or /v1 does not become /v1/v1/messages; fails_when=the URL is not normalised or a non-http value is accepted; why_new=the address is typed by hand; seam=none
  assert.equal(le.normalizeLocalBaseUrl('http://192.168.1.244:8087/'), 'http://192.168.1.244:8087');
  assert.equal(le.normalizeLocalBaseUrl('http://192.168.1.244:8087/v1'), 'http://192.168.1.244:8087');
  assert.equal(le.normalizeLocalBaseUrl('  https://box.lan:8000/gw/v1/  '), 'https://box.lan:8000/gw');
  assert.equal(le.normalizeLocalBaseUrl('192.168.1.244:8087'), null, 'no scheme is not a URL');
  assert.equal(le.normalizeLocalBaseUrl('file:///etc/passwd'), null);
  assert.equal(le.normalizeLocalBaseUrl(''), null);
  // Half-filled settings must never break a spawn: no env, so the CLI behaves
  // exactly as it did before local mode existed.
  assert.deepEqual(le.localEngineEnv({ baseUrl: '', model: 'x' }), {});
  assert.deepEqual(le.localEngineEnv({ baseUrl: 'http://box:1', model: '  ' }), {});
  assert.equal(le.localEngineModel(undefined), undefined);
  assert.equal(le.localEngineModel(SERVER), SERVER.model);
});

test('Test connection answers in words, and never hangs', async () => {
  // Value: protects=a wrong address shows a sentence in Settings instead of a first turn that never answers; fails_when=the probe throws, hangs, or calls a reachable server broken; why_new=the panel is new; seam=none
  const okFetch = async () => ({
    ok: true, status: 200,
    json: async () => ({ object: 'list', data: [{ id: 'qwen4-35b-a3b-balanced' }, { id: 'other' }] })
  });
  const good = await probe.probeLocalEngine(SERVER, okFetch);
  assert.deepEqual(good, { ok: true, models: ['qwen4-35b-a3b-balanced', 'other'] });

  const missing = await probe.probeLocalEngine({ ...SERVER, model: 'nope' }, okFetch);
  assert.equal(missing.ok, true);
  assert.equal(missing.modelMissing, true, 'the model is not in the list, but the server is fine');

  const denied = await probe.probeLocalEngine(SERVER, async () => ({ ok: false, status: 401, json: async () => ({}) }));
  assert.equal(denied.ok, false);
  assert.match(denied.error, /token/i);

  const refused = await probe.probeLocalEngine(SERVER, async () => { throw new Error('ECONNREFUSED'); });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /could not reach/i);

  // A dead box: the abort path is the one that used to freeze Settings.
  const hang = await probe.probeLocalEngine(SERVER, (_url, init) => new Promise((_r, reject) => {
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }), 20);
  assert.equal(hang.ok, false);
  assert.match(hang.error, /did not answer in time/i);

  assert.equal((await probe.probeLocalEngine({ baseUrl: 'nonsense', model: 'x' }, okFetch)).ok, false);
  // Both shapes a compatible server may return.
  assert.deepEqual(probe.modelIdsFrom([{ id: 'a' }, { name: 'b' }, { id: 'a' }, {}]), ['a', 'b']);
  assert.deepEqual(probe.modelIdsFrom({ data: [{ id: 'c' }] }), ['c']);
  assert.deepEqual(probe.modelIdsFrom(null), []);
});

test('a local server needs no sign in, and every Claude spawn is pointed at it', async () => {
  // Value: protects=the office starts with no Claude account, and no spawn path (agents, hidden calls, status) silently talks to Anthropic; fails_when=the readiness gate still asks to sign in, or a spawn is missed; why_new=replaces the Claude connector entirely; seam=none
  const es = loadTs('src/main/engineSetup.ts');
  const status = await es.readEngineSetupStatus({
    isClaude: true,
    claudePath: '/usr/local/bin/claude',
    localEngine: true,
    hasKey: () => false,
    authStatus: async () => ({ signedIn: false })
  });
  assert.equal(status.needed, false, 'a local server means ready');
  assert.equal(status.signedIn, true);
  assert.equal(status.method, 'local');
  // Missing binary still blocks: the runtime is Claude Code either way.
  const missing = await es.readEngineSetupStatus({
    isClaude: true, claudePath: null, localEngine: true, hasKey: () => false,
    authStatus: async () => null
  });
  assert.equal(missing.needed, true);

  const index = read('src/main/index.ts');
  // One auth-env builder feeds agents AND hidden calls; it must hand back the
  // endpoint, not an Anthropic key, when local mode is on.
  assert.match(index, /const local = localEngineEnv\(cfg\.localEngine\);\n\s+if \(Object\.keys\(local\)\.length\) return local;/, 'claudeAuthEnv prefers the local server');
  assert.match(index, /if \(Object\.keys\(authEnv\)\.length\) opts\.env = \{ \.\.\.\(opts\.env \?\? \{\}\), \.\.\.authEnv \};/, 'the endpoint reaches every Claude spawn, not just a key');
  // The model flag is replaced, not merely defaulted: a renderer pick would
  // otherwise ask the server for a Claude id.
  assert.match(index, /const localModel = localEngineModel\(cfg\.localEngine\);/, 'the spawn knows the local model');
  assert.match(index, /else if \(args\[at\] === '--model'\) args\[at \+ 1\] = localModel;/, 'an existing --model value is replaced');
  assert.match(index, /if \(!localModel\) \{\n\s+const at = args\.findIndex/, 'the Claude version floor is skipped for a local id');
  assert.match(index, /localEngine: localEngineReady\(cfg\.localEngine\),/, 'readiness is told');
  // Settings must be able to set it, and the panel must replace the sign in.
  assert.match(read('src/renderer/src/components/SettingsModal.tsx'), /<LocalModelSettings cfg=\{config\} stage=\{stage\} \/>/);
  assert.match(read('src/renderer/src/components/SettingsModal.tsx'), /\{!config\.localEngine\?\.model && <ClaudeSignInSettings \/>\}/, 'the Claude sign in is replaced when local mode is on');
  assert.match(read('src/main/officeKeys.ts'), /'localEngine'/, 'the setting has a home (every field placed once)');
});
