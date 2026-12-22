'use strict';
/**
 * The stuck card (eng review 2026-12-16): the owner reads what a stuck member
 * was trying to do and that it is the app's fault (D1), "Try <name> again"
 * really restarts them through Michael (D2), and a member still stuck after
 * the app's restart is an automatic failure report (D3).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron, filename: electron, loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const { HiveManager } = loadTs('src/main/hive.ts');
const { HookServer } = loadTs('src/main/hooks.ts');
const { stuckCause, STUCK_TOOLS } = loadTs('src/shared/stuckCause.ts');
const S = loadTs('src/shared/failureReport.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

async function office(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-stuck-card-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', provider: 'claude', cwd: home });
  const server = new HookServer(hive, () => null, () => ({ notifications: false }), undefined, undefined);
  let clock = 1_000_000;
  server.now = () => clock;
  const restarts = [];
  let window = true;
  server.restartStuck = (id) => { restarts.push(id); return window; };
  const reports = [];
  server.onStuckReport = (id, facts) => reports.push({ id, ...facts });
  const changes = [];
  server.onStuckChange = (id) => changes.push(id);
  return {
    home, hive, server, restarts, reports, changes,
    tick: (ms) => { clock += ms; },
    noWindow: () => { window = false; },
    stuckAsks: () => hive.inbox('god').filter((m) => /^Pam is stuck$/.test(m.subject))
  };
}
const prompt = { agent_id: 'pam', session_id: 's', hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' };

/** Pam stops, the app restarts her, and she stops again: Michael heard she is stuck. */
async function stuckPam(o) {
  await o.server.handle(prompt);
  await o.server.handle({ agent_id: 'pam', session_id: 's2', hook_event_name: 'SessionStart', source: 'resume' });
  o.tick(10 * 60_000);
  await o.server.handle(prompt);
  assert.equal(o.server.isStuck('pam'), true);
}

test('a stopped request becomes plain words from a fixed list, never the session text', () => {
  // Value: protects=D1, the owner reads what the member was trying to do; fails_when=a tool maps to the wrong words, an unknown one leaks its name, or the report list drifts from this one; why_new=eng review 2026-12-16; seam=none
  const words = (message, type = 'permission_prompt') => stuckCause({ notification_type: type, message });
  assert.deepEqual(words('Claude needs your permission to use Bash'), { tool: 'bash', words: 'run a command on this computer' });
  assert.equal(words('Claude needs your permission to use Bash.').tool, 'bash');
  assert.equal(words('Claude needs your permission to use Write').words, 'save a file');
  assert.equal(words('Claude needs your permission to use Edit').tool, 'file-write');
  assert.equal(words('Claude needs your permission to use Read').words, 'read a file');
  assert.equal(words('Claude needs your permission to use WebFetch').words, 'look something up on the web');
  assert.equal(words('Claude needs your permission to use mcp__github__create_pull_request').words, 'use a connected service');
  assert.equal(words('Sign in to continue', 'elicitation_dialog').words, 'answer a question from a connected service, such as a sign in');
  assert.equal(stuckCause({ notificationType: 'elicitation_dialog' }).tool, 'question');
  const other = words('Claude needs your permission to use SecretTool');
  assert.deepEqual(other, { tool: 'other', words: 'do something the app does not let it do on its own' });
  assert.equal(stuckCause(null).tool, 'other');
  assert.equal(words('').tool, 'other');
  assert.deepEqual([...STUCK_TOOLS], [...S.STUCK_REPORT_TOOLS], 'the report schema lists the same tools');
});

test("Michael's ask names the cause, says it is the app's fault, and offers only options that do something", async (t) => {
  // Value: protects=D1 and D2, the owner can act on the card; fails_when=the note hides the cause again, asks the owner to look into it, offers anything but Try again and Leave for now, or drops the 2026-10-15 rule; why_new=owner 2026-12-16 (Nick's card); seam=HookServer.relayStuckToMichael
  const o = await office(t);
  await stuckPam(o);
  const [ask] = o.stuckAsks();
  assert.ok(ask);
  assert.match(ask.body, /Pam was trying to run a command on this computer\./);
  assert.match(ask.body, /Say in plain words that Pam stopped while trying to run a command on this computer, that the app could not get Pam going again, and that this is a fault in the app, not something the owner did or has to fix\./);
  assert.match(ask.body, /Give exactly two options, "Try Pam again" and "Leave Pam for now", and never one that asks the owner to look into it or fix it\./);
  assert.match(ask.body, /When the owner picks "Try Pam again", write a message to "restart" with "restart": "pam"/);
  assert.match(ask.body, /never mention terminals, prompts or sessions/);
  assert.doesNotMatch(ask.body, /until it is looked into/);
  assert.doesNotMatch(ask.body, /[–—]| - /);
});

test('Try again restarts a stuck member once, and the same stop coming back is raised again', async (t) => {
  // Value: protects=D2, the owner's Try again changes something; fails_when=the request is ignored, restarts a member who is not stuck, leaves them marked stuck, or the repeat guard swallows the second stop; why_new=eng review 2026-12-16 (dedupe at hooks.ts relayStuckToMichael); seam=HookServer.restartRequested
  const o = await office(t);
  assert.match(o.server.restartRequested('pam'), /^Pam is not stuck now, so the app did not restart them\./);
  assert.deepEqual(o.restarts, []);
  await stuckPam(o);
  assert.deepEqual(o.restarts, ['pam']);
  o.changes.length = 0;
  assert.match(o.server.restartRequested('pam'), /^The app restarted Pam\./);
  assert.deepEqual(o.restarts, ['pam', 'pam']);
  assert.equal(o.server.isStuck('pam'), false, 'messages reach her and closing time waits on her again');
  assert.deepEqual(o.changes, ['pam']);
  assert.match(o.hive.inbox('pam').at(-1).body, /restart|carry on/i, 'woken to carry on');
  // A second request for the same raise does nothing.
  assert.match(o.server.restartRequested('pam'), /is not stuck now/);
  assert.equal(o.restarts.length, 2);
  // The same stop, two minutes later, well inside the relay's 10 minute guard.
  await o.server.handle({ agent_id: 'pam', session_id: 's3', hook_event_name: 'SessionStart', source: 'resume' });
  o.tick(2 * 60_000);
  await o.server.handle(prompt);
  assert.equal(o.stuckAsks().length, 2, 'Michael hears she is stuck once more');
  assert.match(o.stuckAsks()[1].body, /restarting Pam did not clear it/);
  assert.equal(o.server.isStuck('pam'), true);
  assert.equal(o.restarts.length, 2, 'no restart of its own');
});

test('with no window, Try again tells Michael it could not restart and the member stays stuck', async (t) => {
  // Value: protects=D2, Try again never goes silent; fails_when=a failed restart is reported as done or clears the stuck state; why_new=eng review 2026-12-16 (restartStuck false with no window); seam=HookServer.restartRequested
  const o = await office(t);
  await stuckPam(o);
  o.noWindow();
  assert.match(o.server.restartRequested('pam'), /^The app could not restart Pam: its window is not open\. Pam is still stuck/);
  assert.equal(o.server.isStuck('pam'), true);
  assert.match(o.server.restartRequested('god'), /for a team member/);
});

test('a member still stuck after the restart is reported once, with fixed fields only', async (t) => {
  // Value: protects=D3, the app's fault reaches the people who fix it and nothing private leaves; fails_when=no report, one per prompt or per retry, Michael reported, or a detail the schema refuses; why_new=eng review 2026-12-16; seam=HookServer.onStuckReport
  const o = await office(t);
  await stuckPam(o);
  assert.deepEqual(o.reports, [{ id: 'pam', tool: 'bash', restarted: true, asked: 'Bash' }]);
  o.tick(60 * 60_000);
  await o.server.handle(prompt);
  o.server.restartRequested('pam');
  await o.server.handle({ agent_id: 'pam', session_id: 's3', hook_event_name: 'SessionStart', source: 'resume' });
  o.tick(2 * 60_000);
  await o.server.handle(prompt);
  assert.equal(o.reports.length, 1, 'one report while the episode and its retries last');

  // No window at all: reported as such.
  const n = await office(t);
  n.noWindow();
  await n.server.handle(prompt);
  assert.deepEqual(n.reports, [{ id: 'pam', tool: 'bash', restarted: false, asked: 'Bash' }]);

  const good = { kind: 'agent-stuck', detail: 'bash:restarted', errorName: 'Error', frames: [], fingerprint: '0123456789ab', appVersion: '0.6.4', os: 'darwin', osVersion: '15.1.0', arch: 'arm64', engine: 'claude', engineVersion: '2.1.309', count: 1 };
  assert.equal(S.validateReport(good), null);
  assert.equal(S.validateReport({ ...good, detail: 'question:no-window' }), null);
  assert.equal(S.validateReport({ ...good, detail: 'Claude needs your permission:restarted' }), 'detail');
  assert.equal(S.KIND_CLASS['agent-stuck'], 'repo');
  assert.match(read('src/main/index.ts'), /hookServer\.onStuckReport = \(agentId, facts\) =>\n  failures\.reportFailure\('agent-stuck', undefined, \{ agentId, detail: `\$\{facts\.tool\}:\$\{facts\.restarted \? 'restarted' : 'no-window'\}`, context: \{ asked: facts\.asked \} \}\);/);
});

test('the hive hands Michael\'s restart request to the app, answers him, and refuses anyone else', async (t) => {
  // Value: protects=D2's route; fails_when=the request is mailed, a member can restart a teammate, an unknown id reaches the app, or a plain reply bounces; why_new=eng review 2026-12-16; seam=HiveManager.onRestartRequest
  const o = await office(t);
  const outbox = (id) => path.join(o.home, 'hive', 'agents', id, 'outbox');
  const drop = (id, msg) => fs.writeFileSync(path.join(outbox(id), `m-${Date.now()}-${Math.random()}.json`), JSON.stringify(msg));
  const calls = [];
  o.hive.onRestartRequest((id) => { calls.push(id); return 'The app restarted Pam.'; });
  drop('god', { to: 'restart', act: 'request', subject: 'Try Pam again', body: 'The owner picked Try Pam again.', restart: 'pam' });
  o.hive.routeOnce();
  assert.deepEqual(calls, ['pam']);
  const reply = o.hive.inbox('god').find((m) => m.subject === 'Restart');
  assert.equal(reply.from, 'restart');
  assert.equal(reply.body, 'The app restarted Pam.');
  drop('pam', { to: 'restart', act: 'request', subject: 'r', body: '', restart: 'pam' });
  o.hive.routeOnce();
  assert.deepEqual(calls, ['pam'], 'a member cannot restart anyone');
  assert.match(o.hive.inbox('pam').at(-1).body, /Only Michael can ask the app to restart a team member/);
  drop('god', { to: 'restart', act: 'request', subject: 'r', body: '', restart: 'nobody' });
  o.hive.routeOnce();
  assert.deepEqual(calls, ['pam']);
  assert.match(o.hive.inbox('god').at(-1).body, /must be the id of a team member/);
  const before = o.hive.inbox('god').length;
  drop('god', { to: 'restart', act: 'inform', subject: 'Thanks', body: 'ok' });
  o.hive.routeOnce();
  assert.equal(o.hive.inbox('god').length, before, 'a plain reply is dropped quietly');
  assert.match(read('src/main/index.ts'), /hive\.onRestartRequest\(\(agentId\) => hookServer\.restartRequested\(agentId\)\);/);
});

test('the failure report follows Michael\'s note: never for Michael, not before the note goes, once on a restart that never started', async (t) => {
  // Value: protects=D3 reports only a team member Michael heard is stuck, once per episode, on every raise path; fails_when=Michael is reported, a failed note still reports, a retry reports twice, the timed out path skips it, or a throwing listener breaks the hook; why_new=existing D3 test walks only the restart then prompt again and no window paths; seam=none; no_claim=reports more than 30 minutes apart
  // Michael stopped twice: the owner gets his notice, and no failure report.
  const m = await office(t);
  const godPrompt = { ...prompt, agent_id: 'god' };
  await m.server.handle(godPrompt);
  await m.server.handle({ agent_id: 'god', session_id: 's2', hook_event_name: 'SessionStart', source: 'resume' });
  m.tick(10 * 60_000);
  await m.server.handle(godPrompt);
  assert.deepEqual(m.restarts, ['god']);
  assert.deepEqual(m.reports, [], 'Michael is never an automatic failure report');

  // The note to Michael could not go: no report until it does, then one.
  const f = await office(t);
  f.noWindow();
  const realSend = f.hive.send.bind(f.hive);
  let fail = true;
  f.hive.send = (...a) => { if (fail) { fail = false; throw new Error('inbox locked'); } return realSend(...a); };
  await f.server.handle(prompt);
  assert.equal(f.stuckAsks().length, 0);
  assert.deepEqual(f.reports, [], 'nothing reported while Michael has not heard');
  await f.server.handle(prompt);
  assert.equal(f.stuckAsks().length, 1);
  assert.deepEqual(f.reports, [{ id: 'pam', tool: 'bash', restarted: false, asked: 'Bash' }]);
  f.tick(10 * 60_000);
  await f.server.handle(prompt);
  assert.equal(f.reports.length, 1);

  // The app's restart ran but the new session never started: reported once,
  // and the owner's Try again that also never starts adds no second report.
  const o = await office(t);
  await o.server.handle(prompt);
  assert.deepEqual(o.restarts, ['pam']);
  o.tick(61_000);
  o.server.checkStuckRestarts();
  assert.equal(o.stuckAsks().length, 1);
  assert.equal(o.reports.length, 1);
  assert.equal(o.reports[0].id, 'pam');
  assert.equal(o.reports[0].tool, 'bash');
  assert.equal(o.reports[0].restarted, true, 'the restart ran, so it is never reported as no window');
  assert.match(o.server.restartRequested('pam'), /^The app restarted Pam\./);
  o.tick(61_000);
  o.server.checkStuckRestarts();
  assert.equal(o.stuckAsks().length, 2, 'Michael hears the Try again did not take either');
  assert.equal(o.reports.length, 1, 'one report for the episode');

  // A report listener that throws never stops Michael hearing it or the stuck mark.
  const x = await office(t);
  x.noWindow();
  x.server.onStuckReport = () => { throw new Error('reporter gone'); };
  const quiet = console.error;
  console.error = () => {};
  try { await x.server.handle(prompt); } finally { console.error = quiet; }
  assert.equal(x.stuckAsks().length, 1);
  assert.equal(x.server.isStuck('pam'), true);
  assert.deepEqual(x.changes, ['pam']);
});

test('the restart route survives a failing app, trims the id, refuses a non text id, and Research is never named restart', async (t) => {
  // Value: protects=D2's route answers Michael on every input and never throws out of the router; fails_when=a throwing handler escapes routeOnce or leaves Michael unanswered, a padded id is refused, a number reaches the app, or Research is named Restart; why_new=route test covers only success, non Michael, unknown id and plain reply; seam=none; no_claim=a crash replay of a delivered request (journal path)
  const o = await office(t);
  const outbox = (id) => path.join(o.home, 'hive', 'agents', id, 'outbox');
  const drop = (id, msg) => fs.writeFileSync(path.join(outbox(id), `m-${Date.now()}-${Math.random()}.json`), JSON.stringify(msg));
  const calls = [];
  let boom = true;
  o.hive.onRestartRequest((id) => { calls.push(id); if (boom) throw new Error('window gone'); return 'The app restarted Pam.'; });
  const quiet = console.error;
  console.error = () => {};
  try {
    drop('god', { to: 'restart', act: 'request', subject: 'Try Pam again', body: 'The owner picked Try Pam again.', restart: 'pam' });
    o.hive.routeOnce();
  } finally { console.error = quiet; }
  assert.deepEqual(calls, ['pam']);
  assert.equal(o.hive.inbox('god').at(-1).body, 'Not restarted: the app hit an error. Try again later.');
  boom = false;
  drop('god', { to: 'restart', act: 'request', subject: 'Try Pam again', body: '', restart: '  pam ' });
  o.hive.routeOnce();
  assert.deepEqual(calls, ['pam', 'pam'], 'the id is trimmed');
  assert.equal(o.hive.inbox('god').at(-1).body, 'The app restarted Pam.');
  drop('god', { to: 'restart', act: 'request', subject: 'r', body: '', restart: 42 });
  o.hive.routeOnce();
  assert.deepEqual(calls, ['pam', 'pam'], 'a number never reaches the app');
  assert.match(o.hive.inbox('god').at(-1).body, /must be the id of a team member/);
  const { cleanResearchName } = loadTs('src/shared/research.ts');
  assert.equal(cleanResearchName('Restart'), undefined);
  assert.equal(cleanResearchName('restart'), undefined);
});

test('one report per incident even when the wake note ends the episode, and outside names never find Object members', async (t) => {
  // Value: protects=D3 one report per stuck incident and the ownValue rule for text from hooks and outboxes; fails_when=the report window lives only on the episode (the wake note's UserPromptSubmit ends it), or TOOL_OF or the member check use a plain index; why_new=earlier tests never send the wake prompt and never use Object member names; seam=none; no_claim=reports more than 30 minutes apart
  const o = await office(t);
  await stuckPam(o);
  assert.equal(o.reports.length, 1);
  assert.match(o.server.restartRequested('pam'), /^The app restarted Pam\./);
  await o.server.handle({ agent_id: 'pam', session_id: 's3', hook_event_name: 'SessionStart', source: 'resume' });
  await o.server.handle({ agent_id: 'pam', session_id: 's3', hook_event_name: 'UserPromptSubmit', prompt: 'inbox' });
  o.tick(2 * 60_000);
  await o.server.handle(prompt);
  assert.equal(o.server.isStuck('pam'), true, 'Michael hears the Try again did not take');
  assert.equal(o.reports.length, 1, 'the same incident is not reported twice');

  for (const n of ['constructor', '__proto__', 'toString']) {
    const c = stuckCause({ notification_type: 'permission_prompt', message: `Claude needs your permission to use ${n}` });
    assert.equal(c.tool, 'other');
    assert.equal(typeof c.words, 'string');
  }
  const outbox = path.join(o.home, 'hive', 'agents', 'god', 'outbox');
  const calls = [];
  o.hive.onRestartRequest((id) => { calls.push(id); return 'ok'; });
  fs.writeFileSync(path.join(outbox, `m-${Date.now()}.json`), JSON.stringify({ to: 'restart', act: 'request', subject: 'r', body: '', restart: 'constructor' }));
  o.hive.routeOnce();
  assert.deepEqual(calls, [], 'an Object member name never reaches the app');
  assert.match(o.hive.inbox('god').at(-1).body, /must be the id of a team member/);
});

test('a timed out restart whose note could not go is tried again, approval prompts are read, and report details have exactly two parts', async (t) => {
  // Value: protects=the owner hears about a member whose restarted session never started even when the first note fails; approval worded prompts get their real cause; agent-stuck details stay two fixed fields; fails_when=checkStuckRestarts does not re-arm after a failed note, the cause regex reads only "permission", or the validator ignores trailing parts; why_new=timeout path was only tested with a working inbox; seam=none; no_claim=how many retries run before Michael's inbox recovers
  const o = await office(t);
  await o.server.handle(prompt);
  const realSend = o.hive.send.bind(o.hive);
  let fail = true;
  o.hive.send = (...a) => { if (fail && a[0] && a[0].to === 'god') throw new Error('inbox locked'); return realSend(...a); };
  const timers = [];
  const realSet = global.setTimeout;
  global.setTimeout = (fn, ms) => { timers.push(fn); return { unref() {} }; };
  try {
    o.tick(61_000);
    o.server.checkStuckRestarts();
    assert.equal(o.stuckAsks().length, 0);
    assert.equal(timers.length, 1, 'a failed note arms another check');
    fail = false;
    o.tick(61_000);
    timers[0]();
    assert.equal(o.stuckAsks().length, 1, 'Michael hears it on the retry');
    assert.equal(o.reports.length, 1);
    assert.equal(timers.length, 1, 'no further check once the note went');
  } finally { global.setTimeout = realSet; }

  assert.equal(stuckCause({ notification_type: 'permission_prompt', message: 'Claude needs your approval to use Bash' }).tool, 'bash');
  const { validateReport } = loadTs('src/shared/failureReport.ts');
  const report = (detail) => validateReport({ kind: 'agent-stuck', detail, errorName: 'Error', frames: [], fingerprint: '0123456789ab', appVersion: '0.6.4', os: 'darwin', osVersion: '15.0.0', arch: 'arm64', engine: 'claude', engineVersion: 'unknown', count: 1 });
  assert.equal(report('bash:restarted'), null);
  assert.equal(report('other:no-window'), null);
  for (const bad of ['bash:restarted:extra', 'bash', 'rm:restarted', 'bash:timed-out', '']) assert.equal(report(bad), 'detail', bad);
});

test('a stuck report names the tool the prompt asked for, as a fixed word only (issue 849)', async (t) => {
  // Value: protects=the next stuck report says which tool stopped the member, never the prompt text; fails_when=a known tool reports as other, an unknown name or a path leaks into the report, or a prompt with no tool is not told apart; why_new=issue 849 (Research stuck on Windows, report said only other); seam=promptToolName and askedTool, the schema, and HookServer's report
  const { promptToolName } = loadTs('src/shared/stuckCause.ts');
  const { askedTool, validateReport } = loadTs('src/shared/failureReport.ts');
  assert.equal(promptToolName('Claude needs your permission to use Skill'), 'Skill');
  assert.equal(promptToolName('Claude needs your permission to use Bash.'), 'Bash');
  assert.equal(promptToolName('Claude is waiting for your input'), null);
  assert.equal(askedTool('Skill'), 'Skill', 'a newer Claude Code tool is named');
  assert.equal(askedTool('PowerShell'), 'PowerShell');
  assert.equal(askedTool('mcp__github__create_issue'), 'mcp', 'a connector tool is never named');
  assert.equal(askedTool('C:/Users/someone/secret'), 'other', 'anything else is other');
  assert.equal(askedTool('constructor'), 'other');
  assert.equal(askedTool(null), 'none', 'a prompt that names no tool');
  const good = { kind: 'agent-stuck', detail: 'other:restarted', errorName: 'Error', frames: [], fingerprint: '0123456789ab', appVersion: '0.6.5', os: 'win32', osVersion: '10.0.26300', arch: 'x64', engine: 'claude', engineVersion: '2.1.351', count: 1 };
  for (const asked of ['Skill', 'mcp', 'other', 'none']) assert.equal(validateReport({ ...good, context: { asked } }), null, asked);
  assert.notEqual(validateReport({ ...good, context: { asked: 'SecretTool' } }), null, 'an unlisted name is refused');
  // Through the hook: a member stuck on a newer tool is reported by its name.
  const o = await office(t);
  const skill = { ...prompt, message: 'Claude needs your permission to use Skill' };
  await o.server.handle(skill);
  await o.server.handle({ agent_id: 'pam', session_id: 's2', hook_event_name: 'SessionStart', source: 'resume' });
  o.tick(2 * 60_000);
  await o.server.handle(skill);
  assert.deepEqual(o.reports, [{ id: 'pam', tool: 'other', restarted: true, asked: 'Skill' }]);
});
