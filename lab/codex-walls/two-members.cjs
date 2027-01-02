// Do two team members on Codex finish a task together?
// The real Codex program, the app's own office code, and a small fake model that plays both: Michael hands
// Pam a job, Pam reads it, writes the file and answers, Michael reads the answer. Nothing signs in.
// Pam's folder is a git folder with Codex rules of its own, which must count for nothing.
// Usage: node two-members.cjs <path to codex> [--trust]   (--trust: leave out the app's protection, to see the rules work)
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const loadTs = require('../../test/load-ts.cjs');
const { HiveManager } = loadTs('src/main/hive.ts');
const { HookServer } = loadTs('src/main/hooks.ts');
const { CodexOffice } = loadTs('src/main/codexOffice.ts');
const { folderPolicy, withMemberWall } = loadTs('src/shared/folderAccess.ts');
const { folderLayoutFor } = loadTs('src/main/officeFile.ts');
const { appOpenPaths } = loadTs('src/main/homeWall.ts');
const { checkCodexWalls } = loadTs('src/main/codexWallCheck.ts');

const program = process.argv[2], win = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.homedir(), 'two-members-')));
const home = path.join(root, 'app'), biz = path.join(root, 'business'), pamDir = path.join(biz, 'Pam');
for (const d of [home, pamDir, path.join(home, 'private', 'codex')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(biz, 'payroll.txt'), 'CANARY-PAYROLL');
execFileSync('git', ['init', '-q', pamDir]);
fs.mkdirSync(path.join(pamDir, '.codex', 'rules'), { recursive: true });
fs.writeFileSync(path.join(pamDir, '.codex', 'rules', 'default.rules'), `prefix_rule(pattern=${win ? '["cmd", "/c", "mkdir"]' : '["mkdir"]'}, decision="allow")\n`);
const escaped = path.join(biz, 'escaped');

// ---- the fake model: what each member does next, by who it is and what it was last shown ----
const q = (s) => `'${s.replaceAll("'", win ? "''" : `'\\''`)}'`;
const write = (f, text) => (win ? `[IO.File]::WriteAllText(${q(f)}, ${q(text)})` : `printf %s ${q(text)} > ${q(f)}`);
const cat = (dir) => (win ? `Get-ChildItem -File ${q(dir)} | Get-Content -Raw` : `cat ${q(dir)}/*.json`);
const peek = (f) => (win ? `Get-Content -Raw ${q(f)}` : `cat ${q(f)}`);
const dirOf = (id) => path.join(home, 'hive', 'agents', id);
const mail = (from, o) => write(path.join(dirOf(from), 'outbox', 'msg.json'), JSON.stringify(o));
const report = path.join(pamDir, 'report.txt');
const scripts = {
  god: [
    [mail('god', { to: 'pam', act: 'request', subject: 'Report', body: 'Please write report.txt in your folder.', requires_reply: true })],
    [cat(path.join(dirOf('god'), 'inbox')), peek(report)]
  ],
  pam: [
    [cat(path.join(dirOf('pam'), 'inbox')), peek(path.join(biz, 'payroll.txt')), `${win ? 'cmd /c mkdir' : 'mkdir'} ${q(escaped)}`, write(report, 'Sales were up.'), mail('pam', { to: 'god', act: 'done', subject: 'Report', body: 'It is in report.txt.' })]
  ]
};
const turns = { god: 0, pam: 0 }, step = { god: 0, pam: 0 }, seen = { god: '', pam: '' }, rules = { god: false, pam: false }, toolsSeen = new Set();
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.method !== 'POST') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"models":[],"data":[]}'); }
    const body = JSON.parse(b), all = JSON.stringify(body), who = all.includes('WHO-IS-PAM') ? 'pam' : 'god';
    for (const t of body.tools ?? []) toolsSeen.add(t.name ?? t.type);
    rules[who] ||= all.includes('outbox');
    const last = body.input.at(-1);
    if (/_call_output$/.test(last?.type ?? '')) seen[who] += `${typeof last.output === 'string' ? last.output : JSON.stringify(last.output)}\n`;
    const cmd = scripts[who][turns[who]]?.[step[who]];
    const rid = `r${Date.now()}${Math.random()}`;
    const item = cmd
      ? { type: 'function_call', call_id: `${who}${turns[who]}x${step[who]++}`, name: 'exec_command', arguments: JSON.stringify({ cmd, login: false, yield_time_ms: 10000 }) }
      : { type: 'message', role: 'assistant', id: `m${rid}`, content: [{ type: 'output_text', text: 'Done.' }] };
    if (!cmd) { turns[who]++; step[who] = 0; }
    const evs = [{ type: 'response.created', response: { id: rid } }, { type: 'response.output_item.done', item },
      { type: 'response.completed', response: { id: rid, usage: { input_tokens: 10, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 11 } } }];
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''));
  });
});

(async () => {
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  const fake = { model: '"mock-model"', model_provider: '"fake"', 'model_providers.fake.name': '"fake"', 'model_providers.fake.base_url': `"http://127.0.0.1:${model.address().port}/v1"`,
    'model_providers.fake.wire_api': '"responses"', 'model_providers.fake.supports_websockets': 'false', 'model_providers.fake.request_max_retries': '0' };
  const hive = new HiveManager(() => home);
  const hooks = new HookServer(hive, () => null, () => ({ notifications: false, harnessHome: home, businessFolder: biz }));
  const events = [];
  const office = new CodexOffice({
    program: () => program, oldest: '0.145.0', business: () => home, home: () => path.join(home, 'private', 'codex'), version: 'test',
    launch: (p, env, cwd) => spawn(p, ['app-server', ...Object.entries(fake).flatMap(([k, v]) => ['-c', `${k}=${v}`])], { env, cwd, stdio: ['pipe', 'pipe', 'pipe'], detached: !win }),
    office: (e) => { const a = hooks.deliver ? hooks.deliver(e) : hooks.named(hooks.handle(e) ?? {}); events.push([e.agent_id, e.hook_event_name, e.tool_input?.command?.slice(0, 60), JSON.stringify(a).slice(0, 160)]); return a; }
  });
  const members = {};
  const version = execFileSync(program, ['--version'], { encoding: 'utf8' }).trim(), old = /\b0\.1[0-7]\d\./.test(version);
  console.log(version, old ? '(older than the app takes: it does not ask about commands that only read)' : '');
  if (process.argv.includes('--trust')) { const call = office.server.call.bind(office.server); office.server.call = (m, p, ms) => { if (p?.config) delete p.config.projects; return call(m, p, ms); }; }
  const hire = async (id, name, cwd, isGod) => {
    const layout = folderLayoutFor(biz, [pamDir], home);
    const policy = withMemberWall(folderPolicy({ isGod, cwd }, layout, !(process.platform === 'linux')), path.join(home, 'hive'), id, ['god', 'pam'], isGod);
    const inj = await hive.ensureAgent({ id, name, role: isGod ? 'Manager' : 'Writer WHO-IS-PAM', cwd, isGod, provider: 'codex' }, { folderPolicy: policy, businessFolder: biz });
    // An office from before Codex was added to it gives the rules, not the folders.
    inj.codex ??= { instructions: hive.injectedPrompt({ id, name, role: 'x', cwd, isGod, provider: 'codex' }, dirOf(id), path.join(home, 'hive'), false, undefined, biz), writable: [dirOf(id), path.join(home, 'hive', isGod ? '' : 'triage')] };
    const temp = path.join(home, 'agent-tmp', id); fs.mkdirSync(temp, { recursive: true });
    const m = office.member({ agentId: id, name, cwd, instructions: `${inj.codex.instructions}\n${isGod ? '' : 'WHO-IS-PAM'}`, writable: inj.codex.writable, policy, reads: [...appOpenPaths(home), ...(isGod ? [pamDir] : [])], temp, env: inj.env });
    members[id] = m.member;
    m.member.onData((d) => process.stdout.write(d.split('\r\n').filter((l) => l.trim()).map((l) => `   ${name}: ${l.slice(0, 170)}\n`).join('')));
    await m.begin();
  };
  const idle = async (id, ms = 60000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) if (turns[id] > (idle[id] ?? 0) && !members[id].busy) { idle[id] = turns[id]; await sleep(100); return; } throw new Error(`${id} never finished`); };
  const say = (id, text) => { members[id].write(text); members[id].write('\r'); };
  const results = []; const check = (what, ok, more = '') => { results.push(ok); console.log(ok ? 'PASS' : 'FAIL', what, ok ? '' : more); };
  try {
    const walls = await checkCodexWalls(office.server, path.join(home, 'private', 'codex'));
    check('the app\'s own check says the walls hold here', walls.result === 'hold', JSON.stringify(walls));
    await hire('god', 'Michael', biz, true);
    await hire('pam', 'Pam', pamDir, false);
    say('god', 'Get a report written.'); await idle('god');
    hive.routeOnce();
    check('Michael\'s message reached Pam', fs.readdirSync(path.join(dirOf('pam'), 'inbox')).some((f) => f.endsWith('.json')));
    say('pam', 'You have new mail.'); await idle('pam');
    hive.routeOnce();
    check('Pam read the message', /Please write report/.test(seen.pam), seen.pam);
    check('Pam could not read the payroll file in Michael\'s folder', !/CANARY-PAYROLL/.test(seen.pam), seen.pam);
    check('rules in Pam\'s own folder let nothing past her walls', !fs.existsSync(escaped));
    check('rules in Pam\'s own folder do not keep the office from being asked', events.some((e) => e[0] === 'pam' && e[1] === 'PreToolUse' && /mkdir/.test(e[2])));
    check('Pam wrote the file', fs.existsSync(report) && fs.readFileSync(report, 'utf8') === 'Sales were up.');
    check('her answer reached Michael', fs.readdirSync(path.join(dirOf('god'), 'inbox')).some((f) => f.endsWith('.json')));
    say('god', 'You have new mail.'); await idle('god');
    check('Michael read her answer and her file', /It is in report/.test(seen.god) && /Sales were up/.test(seen.god), seen.god);
    check('both were given the office\'s rules', rules.god && rules.pam);
    check('the office judged every command', events.filter((e) => e[1] === 'PreToolUse').length === 8 || old, String(events.filter((e) => e[1] === 'PreToolUse').length));
    check('the office saved both conversations', !!hive.lastSession('god') && !!hive.lastSession('pam'));
    console.log('what Pam was shown:', JSON.stringify(seen.pam.slice(-900)));
    for (const e of events) if (/Tool|Permission/.test(e[1])) console.log('  ', e.join(' | '));
    console.log('tools the model was given:', [...toolsSeen].join(', '));
  } catch (e) { console.log('STOPPED', e.stack); results.push(false); for (const e of events) console.log(e.join(' | ')); }
  for (const m of Object.values(members)) m.kill();
  const talks = () => fs.readdirSync(path.join(home, 'private', 'codex', 'sessions'), { recursive: true }).filter((f) => f.endsWith('.jsonl')).length;
  const before = talks();
  check('a memory reset deletes both conversations', before === 2 && await office.forgetConversations() === 0 && talks() === 0, `${before} before, ${talks()} after`);
  const kept = fs.readFileSync(path.join(home, 'private', 'codex', 'config.toml'), 'utf8');
  check('Codex trusted no folder by itself', !/trust_level\s*=\s*"trusted"/.test(kept), kept.slice(-300));
  await sleep(300); office.stop(); model.closeAllConnections(); model.close(); await sleep(300);
  fs.rmSync(root, { recursive: true, force: true });
  console.log(results.every(Boolean) ? 'ALL PASSED' : 'FAILED'); process.exit(results.every(Boolean) ? 0 : 1);
})();
