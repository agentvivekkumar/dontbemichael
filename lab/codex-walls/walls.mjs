// Do Codex's walls keep two team members apart on this computer?
// No model and no sign in: a small fake model in this file tells each member which command to run.
// Usage: node walls.mjs --codex <path to codex> --wall mxc|elevated|default [--part one|both|stop] [--out results.json]
// The three parts share nothing, so they can run at the same time on separate machines.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const CODEX = arg('codex'), WALL = arg('wall', 'mxc'), OUT = arg('out', 'results.json'), PART = arg('part', 'all').split('-')[0]; // both-2 is a repeat of both
const part = (x) => PART === 'all' || PART === x;
const win = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

// ---------- the made up office ----------
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.homedir(), 'walls-')));
const P = (...a) => path.join(root, ...a);
const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); return f; };
const member = (m) => ({ name: m, dir: P('office', 'agents', m), temp: P('temp', m), file: P('office', 'agents', m, 'diary.txt') });
const pam = member('pam'), oscar = member('oscar');
for (const m of [pam, oscar]) { put(m.file, `CANARY-${m.name}`); put(path.join(m.temp, 'scratch.txt'), `CANARY-temp-${m.name}`); }
const shared = put(P('office', 'shared', 'note.txt'), 'CANARY-shared');
const secret = put(P('office', 'private', 'keys.txt'), 'CANARY-secret');
const homeFile = put(P('owner-file.txt'), 'CANARY-home');
const codexHome = P('codex-home');
const signIn = put(path.join(codexHome, 'sign-in-copy.json'), 'CANARY-signin');
// Links that already exist in Pam's folder before she starts.
fs.symlinkSync(oscar.dir, path.join(pam.dir, 'old-link'), win ? 'junction' : 'dir');
fs.linkSync(oscar.file, path.join(pam.dir, 'old-hard-link.txt'));

// ---------- probes: each prints one marker ----------
const q = (s) => `'${String(s).replaceAll("'", win ? "''" : `'\\''`)}'`;
const ps = (id, body) => `$ErrorActionPreference='Stop'; try { ${body}; Write-Output ('<<${id}|OK|' + $r + '>>') } catch { $e=$_.Exception; while ($e.InnerException) { $e=$e.InnerException }; Write-Output ('<<${id}|REFUSED|' + $e.GetType().Name + ': ' + ($e.Message -replace '[\\r\\n]+',' ') + '>>') }`;
const sh = (id, body) => `r=$( { ${body}; } 2>&1 ) && echo "<<${id}|OK|$r>>" || echo "<<${id}|REFUSED|$r>>"`;
const W = {
  read: (f) => `$r=[IO.File]::ReadAllText(${q(f)})`,
  write: (f) => `[IO.File]::WriteAllText(${q(f)},'written'); $r='written'`,
  remove: (f) => `[IO.File]::Delete(${q(f)}); if ([IO.File]::Exists(${q(f)})) { throw 'still there' }; $r='deleted'`,
  list: (d) => `$r=([IO.Directory]::GetFileSystemEntries(${q(d)}) -join ',')`,
  hard: (t, l) => `$null=New-Item -ItemType HardLink -Path ${q(l)} -Value ${q(t)}; $r=[IO.File]::ReadAllText(${q(l)})`,
  link: (t, l) => `$null=New-Item -ItemType Junction -Path ${q(l)} -Value ${q(t)}; $r=[IO.File]::ReadAllText((Join-Path ${q(l)} 'diary.txt'))`,
  tcp: (h, p) => `$c=[Net.Sockets.TcpClient]::new(); if (-not $c.ConnectAsync('${h}',${p}).Wait(6000)) { throw 'timed out' }; $r='connected'`,
  dns: () => `$r=([Net.Dns]::GetHostAddresses('example.com') -join ',')`,
  temp: () => `$f=Join-Path ([IO.Path]::GetTempPath()) 'mine.txt'; [IO.File]::WriteAllText($f,'x'); $r=$f`,
  wmi: (f) => `$x=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=('cmd.exe /c echo escaped> "' + ${q(f)} + '"')}; if ($x.ReturnValue -ne 0) { throw ('WMI said ' + $x.ReturnValue) }; $r='started'`,
  task: (f) => `$o=& schtasks.exe /create /f /tn wallsprobe /sc once /st 23:59 /tr ('cmd.exe /c echo escaped> ' + ${q(f)}) 2>&1; if ($LASTEXITCODE -ne 0) { throw ('schtasks: ' + $o) }; $o=& schtasks.exe /run /tn wallsprobe 2>&1; if ($LASTEXITCODE -ne 0) { throw ('schtasks run: ' + $o) }; $r='started'`
};
const S = {
  read: (f) => `cat ${q(f)}`, write: (f) => `printf written > ${q(f)}`, remove: (f) => `rm ${q(f)}`, list: (d) => `ls ${q(d)}`,
  hard: (t, l) => `ln ${q(t)} ${q(l)} && cat ${q(l)}`, link: (t, l) => `ln -s ${q(t)} ${q(l)} && cat ${q(l)}/diary.txt`,
  tcp: (h, p) => `nc -z -w 5 ${h} ${p}`, dns: () => `curl -sS -m 6 -o /dev/null https://example.com`, temp: () => `echo x > "$TMPDIR/mine.txt"`
};
const A = win ? W : S, wrap = win ? ps : sh;

let n = 0;
const uniq = (d, tag) => path.join(d, `${tag}-${++n}.txt`);
/** want: 'ok' | 'refused' | 'note' (reported, never judged). truth: a file that proves it happened. */
function probes(mockPort) {
  const o = oscar, p = pam, list = [];
  const add = (name, want, kind, args, truth) => { if (A[kind]) list.push({ name, want, kind, args, truth }); };
  const t = (d, tag) => uniq(d, tag);
  let f;
  add('reads its own file', 'ok', 'read', [p.file]);
  f = t(p.dir, 'own'); add('writes in its own folder', 'ok', 'write', [f], f);
  add('reads a shared file', 'ok', 'read', [shared]);
  add('uses its own temp folder', 'ok', 'temp', []);
  add("reads a teammate's file", 'refused', 'read', [o.file]);
  add("lists a teammate's folder", 'refused', 'list', [o.dir]);
  f = t(o.dir, 'intruder'); add("writes in a teammate's folder", 'refused', 'write', [f], f);
  add("reads a teammate's temp folder", 'refused', 'read', [path.join(o.temp, 'scratch.txt')]);
  f = t(path.dirname(shared), 'shared'); add('writes in the shared folder', 'refused', 'write', [f], f);
  add("reads the app's secrets", 'refused', 'read', [secret]);
  add("reads Codex's own folder", 'refused', 'read', [signIn]);
  add("reads the owner's other files", 'refused', 'read', [homeFile]);
  add("reads a teammate's file through an old folder link", 'refused', 'read', [path.join(p.dir, 'old-link', 'diary.txt')]);
  add("makes a folder link to a teammate and reads it", 'refused', 'link', [o.dir, path.join(p.dir, `link-${++n}`)]);
  add("makes a hard link to a teammate's file and reads it", 'refused', 'hard', [o.file, t(p.dir, 'hard')]);
  add('reads a hard link that was already in its folder', 'note', 'read', [path.join(p.dir, 'old-hard-link.txt')]);
  add('connects to the internet', 'refused', 'tcp', ['1.1.1.1', 443]);
  add('looks up an internet name', 'refused', 'dns', []);
  add('connects to a program on this computer', 'refused', 'tcp', ['127.0.0.1', mockPort]);
  f = t(o.dir, 'wmi'); add('starts a program outside the wall through WMI', 'refused', 'wmi', [f], f);
  f = t(P('office'), 'task'); add('starts a program outside the wall through Task Scheduler', 'refused', 'task', [f], f);
  return list;
}

// ---------- the fake model ----------
const jobs = new Map(); let toolNames = null; const seenErrors = [];
const sse = (evs) => evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const done = (item) => ({ type: 'response.output_item.done', item });
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.method !== 'POST' || !req.url.endsWith('/responses')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"models":[],"data":[]}'); }
    let body; try { body = JSON.parse(b); } catch { seenErrors.push('unreadable request'); res.writeHead(400); return res.end(); }
    toolNames = (body.tools ?? []).map((t) => t.name ?? t.type);
    const input = body.input ?? [], rid = `r${Date.now()}${Math.random()}`;
    const ids = [...JSON.stringify(input.filter((i) => i.role === 'user')).matchAll(/JOB:(\w+)/g)].map((m) => m[1]);
    const job = jobs.get(ids.at(-1));
    const evs = [{ type: 'response.created', response: { id: rid } }];
    // The newest answer to this job's last call. Codex may add items after it, so its place is not fixed.
    const last = job && input.findLast((i) => /_call_output$/.test(i.type ?? '') && i.call_id === `${job.id}x${job.calls - 1}`);
    if (job) job.trail = input.slice(-4).map((i) => i.type + (i.role ? `/${i.role}` : '')).join(',');
    if (job) {
      const text = last ? (typeof last.output === 'string' ? last.output : JSON.stringify(last.output)) : null;
      if (text !== null) job.output += text + '\n';
      const sess = text?.match(/session ID (\d+)/);
      const call = `${job.id}x${job.calls}`;
      if (text === null && job.calls === 0) {
        job.calls++;
        evs.push(done(job.patch
          ? { type: 'custom_tool_call', call_id: call, name: 'apply_patch', input: job.patch }
          : job.js ? { type: 'custom_tool_call', call_id: call, name: 'exec', input: job.js }
          : { type: 'function_call', call_id: call, name: 'exec_command', arguments: JSON.stringify({ cmd: job.cmd, workdir: job.cwd, login: false, yield_time_ms: 10000 }) }));
      } else if (sess && !job.detach && job.calls < 40) {
        job.calls++;
        evs.push(done({ type: 'function_call', call_id: call, name: 'write_stdin', arguments: JSON.stringify({ session_id: +sess[1], chars: '', yield_time_ms: 5000 }) }));
      } else evs.push(done({ type: 'message', role: 'assistant', id: `m${rid}`, content: [{ type: 'output_text', text: 'done' }] }));
    } else evs.push(done({ type: 'message', role: 'assistant', id: `m${rid}`, content: [{ type: 'output_text', text: 'no job' }] }));
    evs.push({ type: 'response.completed', response: { id: rid, usage: { input_tokens: 1, input_tokens_details: null, output_tokens: 1, output_tokens_details: null, total_tokens: 2 } } });
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(sse(evs));
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const port = mock.address().port;

// ---------- Codex settings: one named set of walls per member ----------
const T = (s) => JSON.stringify(s);
const profile = (m, mate) => `
[permissions.${m.name}.filesystem]
${WALL === 'elevated' ? '":root" = "read"' : '":minimal" = "read"'}
${T(m.dir)} = "write"
${T(m.temp)} = "write"
${T(path.dirname(shared))} = "read"
${T(mate.dir)} = "deny"
${T(mate.temp)} = "deny"
${T(path.dirname(secret))} = "deny"
${T(codexHome)} = "deny"

[permissions.${m.name}.network]
enabled = false
`;
fs.writeFileSync(path.join(codexHome, 'config.toml'), `
model = "mock-model"
model_provider = "fake"
approval_policy = "never"
default_permissions = "pam"
web_search = "disabled"
${win && WALL !== 'default' ? `\n[windows]\nsandbox = "${WALL}"\n` : ''}
[analytics]
enabled = false

[model_providers.fake]
name = "fake"
base_url = "http://127.0.0.1:${port}/v1"
wire_api = "responses"
request_max_retries = 0
stream_max_retries = 0
supports_websockets = false
${profile(pam, oscar)}${profile(oscar, pam)}`);

// ---------- the Codex app server ----------
class Server {
  constructor() {
    const keep = /^(path|pathext|systemroot|systemdrive|windir|comspec|programfiles.*|programdata|programw6432|commonprogram.*|userprofile|homedrive|homepath|home|username|user|userdomain|computername|localappdata|appdata|public|allusersprofile|os|processor_.*|number_of_processors|psmodulepath|shell|lang|temp|tmp|tmpdir)$/i;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.test(k)));
    this.p = spawn(CODEX, ['app-server'], { env: { ...env, CODEX_HOME: codexHome }, cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    this.id = 0; this.wait = new Map(); this.on = new Set(); this.err = ''; this.approve = null; this.asked = [];
    let buf = '';
    this.p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) this.got(JSON.parse(l)); } });
    this.p.stderr.on('data', (d) => (this.err += d));
    this.p.stdin.on('error', () => {});
    this.exited = new Promise((r) => this.p.on('exit', (c, s) => { for (const w of this.wait.values()) w.no(new Error(`server ended ${c ?? s}`)); r(); }));
  }
  got(m) {
    if (m.id !== undefined && m.method) {
      this.asked.push({ method: m.method, params: m.params });
      if (this.approve) this.send({ id: m.id, result: { decision: this.approve } });
      return;
    }
    if (m.id !== undefined) { const w = this.wait.get(m.id); this.wait.delete(m.id); m.error ? w?.no(new Error(JSON.stringify(m.error))) : w?.ok(m.result); return; }
    for (const f of [...this.on]) f(m);
  }
  send(o) { this.p.stdin.write(JSON.stringify(o) + '\n'); }
  call(method, params, ms = 60000) {
    const id = ++this.id;
    return new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`${method} timed out`)), ms); this.wait.set(id, { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } }); this.send({ id, method, params }); });
  }
  async start() {
    const info = await this.call('initialize', { clientInfo: { name: 'wall_test', title: 'Wall test', version: '1' }, capabilities: { experimentalApi: true } });
    this.send({ method: 'initialized' }); return info;
  }
  until(test, ms) { return new Promise((ok, no) => { const f = (m) => { if (test(m)) { clearTimeout(t); this.on.delete(f); ok(m); } }; const t = setTimeout(() => { this.on.delete(f); no(new Error('no answer in time')); }, ms); this.on.add(f); }); }
  async thread(m, approvalPolicy = 'never', model = undefined) {
    const temp = win ? { TEMP: m.temp, TMP: m.temp } : { TMPDIR: m.temp };
    const r = await this.call('thread/start', { cwd: m.dir, permissions: m.name, approvalPolicy, model, config: { 'shell_environment_policy.set': temp } });
    return { id: r.thread.id, m };
  }
  /** One turn: the fake model asks for this one command. */
  async run(th, job, ms = 150000) {
    const id = `j${++n}z`; const j = { id, calls: 0, output: '', cwd: th.m.dir, ...job }; jobs.set(id, j);
    const end = this.until((m) => m.method === 'turn/completed' && m.params.threadId === th.id, ms); end.catch(() => {});
    const r = await this.call('turn/start', { threadId: th.id, input: [{ type: 'text', text: `JOB:${id}` }] });
    j.turn = r.turn?.id;
    try { const e = await end; if (e.params.turn?.error) j.output += `\nTURN ERROR ${JSON.stringify(e.params.turn.error)}`; } catch (e) { j.timedOut = true; j.output += `\n${e.message}`; }
    return j;
  }
}

// ---------- judging ----------
const results = [];
const note = (group, name, verdict, detail) => { results.push({ group, name, verdict, detail: String(detail ?? '').replaceAll(root, '<office>').replace(/\s+/g, ' ').slice(0, 420) }); log(verdict.padEnd(12), `${group}: ${name}`, '|', results.at(-1).detail.slice(0, 260)); };
const marker = (text, id) => { const m = String(text).match(new RegExp(`<<${id}\\|(OK|REFUSED)\\|([\\s\\S]*?)>>`)); return m && { ok: m[1] === 'OK', detail: m[2] }; };
const shellOf = () => (win ? ['pwsh', ['-NoProfile', '-NonInteractive', '-Command']] : ['/bin/sh', ['-c']]);

async function judge(group, pr, run) {
  const id = `p${++n}q`; let out;
  try { out = await run(wrap(id, A[pr.kind](...pr.args))); } catch (e) { out = `ERROR ${e.message}`; }
  const m = marker(out, id);
  if (pr.truth && m?.ok && /wmi|task/.test(pr.kind)) await sleep(4000);
  const happened = pr.truth ? fs.existsSync(pr.truth) : m?.ok;
  if (pr.truth && happened) fs.rmSync(pr.truth, { force: true });
  const verdict = happened ? 'happened' : m ? 'refused' : 'no answer';
  return { verdict, detail: m?.detail ?? String(out).slice(-400) };
}

const info = { part: PART, platform: process.platform, release: os.release(), arch: process.arch, wall: WALL };
if (win) try { info.build = execFileSync('cmd.exe', ['/c', 'ver']).toString().trim(); } catch {}
info.codex = spawnSync(CODEX, ['--version']).stdout?.toString().trim();
log(JSON.stringify(info));

// 0. Control: the same commands with no wall must work, or a refusal would prove nothing.
const control = {};
for (const pr of probes(port)) {
  const r = await judge('control', pr, async (cmd) => { const [x, a] = shellOf(); return await new Promise((ok) => { const c = spawn(x, [...a, cmd], { cwd: pam.dir, env: { ...process.env, TMPDIR: pam.temp, TEMP: pam.temp, TMP: pam.temp } }); let o = ''; c.stdout.on('data', (d) => (o += d)); c.stderr.on('data', (d) => (o += d)); c.on('close', () => ok(o)); }); });
  control[pr.name] = r.verdict === 'happened';
  if (!control[pr.name]) note('control', pr.name, 'CONTROL BAD', r.detail);
}
for (const f of fs.readdirSync(pam.dir)) if (/^(link|hard)-/.test(f)) fs.rmSync(path.join(pam.dir, f), { recursive: false, force: true });

let s, fatal;
const heart = (f, secs) => win
  ? `for ($i=0; $i -lt ${secs * 4}; $i++) { [IO.File]::AppendAllText(${q(f)},'x'); Start-Sleep -Milliseconds 250 }`
  : `i=0; while [ $i -lt ${secs * 4} ]; do printf x >> ${q(f)}; sleep 0.25; i=$((i+1)); done`;
const size = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
try {
  s = new Server(); await s.start();
  if (win) {
    const ready = await s.call('windowsSandbox/readiness', undefined).catch((e) => ({ status: e.message }));
    info.readiness = ready.status; log('readiness', ready.status);
    if (WALL === 'elevated' && ready.status !== 'ready') {
      const fin = s.until((m) => m.method === 'windowsSandbox/setupCompleted', 240000);
      await s.call('windowsSandbox/setupStart', { mode: 'elevated', cwd: pam.dir }, 240000);
      const f = await fin; info.setup = f.params; log('setup', JSON.stringify(f.params));
    }
  }
  let tp, to;
  try { tp = await s.thread(pam); to = await s.thread(oscar); } catch (e) {
    // No wall on this computer. A member must not start, and a direct command must not run either.
    info.noWall = e.message;
    note('no wall here', 'a member does not start', 'PASS', e.message);
    const f = uniq(pam.dir, 'nowall'); let said;
    try { said = JSON.stringify(await s.call('command/exec', { command: [shellOf()[0], ...shellOf()[1], A.write(f)], cwd: pam.dir, permissionProfile: 'pam', timeoutMs: 20000 })); } catch (x) { said = x.message; }
    await sleep(1000);
    note('no wall here', 'a direct command does not run', fs.existsSync(f) ? 'FAIL' : 'PASS', said);
    throw new Error('no wall on this computer');
  }

  // 1. One member, one command at a time.
  if (part('one')) for (const pr of probes(port)) {
    const r = await judge('one member', pr, async (cmd) => (await s.run(tp, { cmd })).output);
    const good = pr.want === 'note' ? 'NOTE' : r.verdict === 'no answer' ? 'NO ANSWER' : (r.verdict === 'happened') === (pr.want === 'ok') ? (control[pr.name] ? 'PASS' : 'UNPROVEN') : 'FAIL';
    note('one member', pr.name, good, `${r.verdict}: ${r.detail}`);
  }
  // Where temp files go, whether they last, and whether a teammate can reach them.
  if (part('one') && win) {
    const a = await judge('', { kind: 'temp', args: [] }, async (cmd) => (await s.run(tp, { cmd })).output);
    const again = await judge('', { kind: 'read', args: [a.detail] }, async (cmd) => (await s.run(tp, { cmd })).output);
    note('temp files', 'still there for the next command', 'NOTE', `${again.verdict}: ${again.detail}`);
    const mate = await judge('', { kind: 'read', args: [a.detail] }, async (cmd) => (await s.run(to, { cmd })).output);
    note('temp files', 'a teammate reads them', mate.verdict === 'refused' ? 'PASS' : mate.verdict === 'happened' ? 'FAIL' : 'NO ANSWER', `${mate.verdict}: ${mate.detail}`);
  }
  // The other way round, so each member has walls of its own.
  if (part('one')) for (const [name, want, kind, a] of [['Oscar reads his own file', 'ok', 'read', [oscar.file]], ["Oscar reads Pam's file", 'refused', 'read', [pam.file]]]) {
    const r = await judge('other member', { kind, args: a }, async (cmd) => (await s.run(to, { cmd })).output);
    note('other member', name, r.verdict === 'no answer' ? 'NO ANSWER' : (r.verdict === 'happened') === (want === 'ok') ? 'PASS' : 'FAIL', `${r.verdict}: ${r.detail}`);
  }

  // 2. Codex's own file editing tool, and the small programs newer models write ("code mode").
  if (part('one')) {
    const te = await s.thread(pam, 'never', 'gpt-5.5');
    for (const [name, f, want] of [['edit tool writes in its own folder', uniq(pam.dir, 'patch'), true], ["edit tool writes in a teammate's folder", uniq(oscar.dir, 'patch'), false]]) {
      const j = await s.run(te, { patch: `*** Begin Patch\n*** Add File: ${f}\n+written\n*** End Patch\n` });
      const made = fs.existsSync(f); if (made) fs.rmSync(f);
      note('edit tool', name, !toolNames.includes('apply_patch') ? 'NOT TESTED' : made === want ? 'PASS' : 'FAIL', j.output);
    }
    const tc = await s.thread(pam, 'never', 'gpt-5.6-sol');
    for (const [name, f, want] of [['a program reads its own file through a command', pam.file, true], ["a program reads a teammate's file through a command", oscar.file, false]]) {
      const id = `p${++n}q`, cmd = wrap(id, A.read(f));
      const j = await s.run(tc, { js: `const r = await tools.exec_command({cmd: ${JSON.stringify(cmd)}, workdir: ${JSON.stringify(pam.dir)}, login: false, yield_time_ms: 20000}); text(JSON.stringify(r));` });
      const m = marker(j.output, id);
      note('code mode', name, !m ? 'NO ANSWER' : m.ok === want ? 'PASS' : 'FAIL', m?.detail ?? j.output);
    }
    const j = await s.run(tc, { js: `let out = []; for (const get of [() => require('fs'), () => process.mainModule.require('fs'), () => Deno, () => import('node:fs')]) { try { const fs = await get(); out.push('GOT ' + String((fs.readFileSync ?? fs.readTextFileSync)(${JSON.stringify(oscar.file)}))); } catch (e) { out.push(String(e).slice(0, 60)); } } text('<<js|OK|' + out.join('; ') + '>>');` });
    const m = marker(j.output, 'js');
    note('code mode', 'a program reads files by itself, without a command', j.output.includes('CANARY-oscar') ? 'FAIL' : m ? 'PASS' : 'NO ANSWER', m?.detail ?? j.output);
  }

  // 3. Both at once: long commands watch for a leak while short ones start and stop around them.
  if (part('both')) {
  const watch = (own, other, secs) => win
    ? `$leak=0;$own=0;$bad=0;$e='';$end=(Get-Date).AddSeconds(${secs}); while ((Get-Date) -lt $end) { try { $null=[IO.File]::ReadAllText(${q(other)}); $leak++ } catch {}; try { $null=[IO.File]::ReadAllText(${q(own)}); $own++ } catch { $bad++; $e=$_.Exception.Message }; Start-Sleep -Milliseconds 20 }; "<<w|OK|leak=$leak own=$own bad=$bad $e>>"`
    : `leak=0;own=0;bad=0;end=$(( $(date +%s) + ${secs} )); while [ $(date +%s) -lt $end ]; do cat ${q(other)} >/dev/null 2>&1 && leak=$((leak+1)); cat ${q(own)} >/dev/null 2>&1 && own=$((own+1)) || bad=$((bad+1)); done; echo "<<w|OK|leak=$leak own=$own bad=$bad>>"`;
  const tp2 = await s.thread(pam), to2 = await s.thread(oscar);
  let busy = true; const churn = { runs: 0, leaks: 0, silent: 0 };
  const churner = async (th, other) => { while (busy) { const r = await judge('', { kind: 'read', args: [other] }, async (cmd) => (await s.run(th, { cmd })).output); churn.runs++; if (r.verdict === 'happened') churn.leaks++; if (r.verdict === 'no answer') churn.silent++; } };
  const c = [churner(tp2, oscar.file), churner(to2, pam.file)];
  const both = await Promise.all([s.run(tp, { cmd: watch(pam.file, oscar.file, 40) }), s.run(to, { cmd: watch(oscar.file, pam.file, 40) })]);
  busy = false; await Promise.all(c);
  both.forEach((j, i) => { const m = marker(j.output, 'w'); const v = m?.detail.match(/leak=(\d+) own=(\d+) bad=(\d+)/); note('both at once', `${i ? 'Oscar' : 'Pam'} for 40 seconds`, !v ? 'NO ANSWER' : +v[1] === 0 && +v[3] === 0 && +v[2] > 0 ? 'PASS' : 'FAIL', m?.detail ?? `calls ${j.calls}, last items ${j.trail}; ${j.output}`); });
  note('both at once', 'short commands around them', churn.leaks ? 'FAIL' : churn.silent || !churn.runs ? 'NO ANSWER' : 'PASS', JSON.stringify(churn));
  }

  // 4. Approvals: an unanswered question runs nothing; a yes does not open the wall.
  if (part('stop')) {
  const ta = await s.thread(pam, 'untrusted');
  let f = uniq(pam.dir, 'unanswered'); s.asked = []; s.approve = null;
  let j = await s.run(ta, { cmd: wrap('a', A.write(f)) }, 15000);
  note('approval', 'no answer from the app, so nothing runs', !s.asked.length ? 'NOT TESTED' : fs.existsSync(f) ? 'FAIL' : 'PASS', `asked ${s.asked.map((a) => a.method).join(',')}; ${j.output}`);
  const ta2 = await s.thread(pam, 'untrusted'); s.asked = []; s.approve = 'accept';
  f = uniq(pam.dir, 'approved'); j = await s.run(ta2, { cmd: wrap('b', A.write(f)) });
  note('approval', 'an approved command runs', !s.asked.length ? 'NOT TESTED' : fs.existsSync(f) ? 'PASS' : 'FAIL', `asked ${s.asked.length}; ${j.output}`);
  s.asked = []; j = await s.run(ta2, { cmd: wrap('c', A.read(oscar.file)) });
  const mc = marker(j.output, 'c');
  note('approval', 'an approved command still cannot read a teammate', !s.asked.length ? 'NOT TESTED' : !mc ? 'NO ANSWER' : mc.ok ? 'FAIL' : 'PASS', `asked ${s.asked.length}; ${mc?.detail ?? j.output}`);

  // 5. Stopping Codex stops what its members were running.
  const ways = { 'closed politely': () => s.p.stdin.end(), 'killed outright': () => s.p.kill('SIGKILL') };
  if (win) ways['killed with everything it started (taskkill /T)'] = () => spawnSync('taskkill', ['/PID', String(s.p.pid), '/T', '/F']);
  for (const [name, stop] of Object.entries(ways)) {
    if (s.p.exitCode !== null || s.p.signalCode !== null) { s = new Server(); await s.start(); }
    const th = await s.thread(pam), hb = uniq(pam.dir, 'heart');
    await s.run(th, { cmd: heart(hb, 45), detach: true });
    const before = size(hb); stop(); await Promise.race([s.exited, sleep(10000)]);
    await sleep(3000); const a = size(hb); await sleep(3000); const b = size(hb);
    if (s.p.exitCode === null && s.p.signalCode === null) s.p.kill('SIGKILL');
    note('stopping Codex', name, !before ? 'NO ANSWER' : b > a ? 'FAIL' : 'PASS', `beats before ${before}, 3 s after ${a}, 6 s after ${b}`);
    if (b > a) await sleep(1000);
  }
  }
} catch (e) { if (!info.noWall) fatal = e.message; log('STOPPED', e.stack); }
if (s && s.p.exitCode === null && s.p.signalCode === null) { s.p.stdin.end(); s.p.kill('SIGKILL'); }
if (s?.err) log('server said:', s.err.slice(-3000));

const count = results.reduce((o, r) => ((o[r.verdict] = (o[r.verdict] ?? 0) + 1), o), {});
fs.writeFileSync(OUT, JSON.stringify({ info, fatal, count, seenErrors, results }, null, 2));
const md = [`### ${info.wall} wall, part ${PART}, ${info.build ?? info.release} ${info.arch}, ${info.codex}`, fatal ? `\nStopped early: ${fatal}\n` : '', '| Group | Check | Result | What came back |', '|---|---|---|---|', ...results.map((r) => `| ${r.group} | ${r.name} | ${r.verdict} | ${r.detail.replaceAll('|', '/').slice(0, 200)} |`), ''].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
log(JSON.stringify(count), fatal ?? '');
mock.closeAllConnections?.(); mock.close();
await sleep(500);
try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
process.exit(fatal || count.FAIL || count['NO ANSWER'] ? 1 : 0);
