/**
 * The one Codex app server an office runs, and the line to it: JSON messages,
 * one per line, over its stdin and stdout (docs: learn.chatgpt.com/docs/app-server).
 *
 * It lives in the app's own Codex folder, never the owner's ~/.codex. It knows
 * nothing of members: codexMember.ts holds one conversation each through it.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hardKillTree } from './procKill';
import { wallCheckConfig } from './codexWallCheck';

/** Everything Codex can do besides run commands and edit files, off for every
 *  member. What a member may use comes only from the app (the design's table). */
const OFF = [
  'apps', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'computer_use', 'in_app_browser',
  'image_generation', 'view_image', 'memories', 'multi_agent', 'multi_agent_v2', 'plugins', 'plugin_sharing', 'remote_plugin',
  'hooks', 'goals', 'guardian_approval', 'skill_mcp_dependency_install', 'tool_suggest', 'network_proxy',
  'exec_permission_approvals', 'request_permissions_tool', 'standalone_web_search',
  // It runs the owner's own shell start up files outside the walls and hands
  // members what those set, keys included.
  'shell_snapshot'
];

/** The server's settings file, written whole at each start. */
export function codexServerConfig(platform: NodeJS.Platform, home?: string): string {
  return [
    '# Written by Don\'t Be Michael at each start. Changes here are not kept.',
    'web_search = "disabled"',
    'allow_login_shell = false',
    'check_for_update_on_startup = false',
    // A member's rules come from the app, never from a file it could write.
    'project_doc_max_bytes = 0',
    '',
    '[analytics]', 'enabled = false', '',
    '[feedback]', 'enabled = false', '',
    '[history]', 'persistence = "none"', '',
    '[shell_environment_policy]', 'inherit = "core"', '',
    // The strict setting: no other Windows wall keeps two members apart, and
    // with this one missing no command runs (docs/designs, 2027-01-01).
    ...(platform === 'win32' ? ['[windows]', 'sandbox = "mxc"', ''] : []),
    '[features]', ...OFF.map((f) => `${f} = false`), '',
    ...(home ? wallCheckConfig(home, platform) : [])
  ].join('\n');
}

/** What the server is started with: enough to run programs, none of the
 *  owner's keys or tokens, which any of its members' commands might inherit. */
const KEEP = /^(path|pathext|systemroot|systemdrive|windir|comspec|programfiles.*|programdata|programw6432|commonprogram.*|userprofile|homedrive|homepath|home|username|user|logname|userdomain|computername|localappdata|appdata|public|allusersprofile|os|processor_.*|number_of_processors|psmodulepath|shell|lang|lc_.*|temp|tmp|tmpdir|(https?|all|no)_proxy|ssl_cert_(file|dir))$/i;

export function codexServerEnv(env: NodeJS.ProcessEnv, home: string, path?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined && KEEP.test(k)) out[k] = v;
  if (path) {
    for (const k of Object.keys(out)) if (k.toLowerCase() === 'path') delete out[k];
    out.PATH = path;
  }
  out.CODEX_HOME = home;
  return out;
}

export class CodexError extends Error {
  constructor(message: string, readonly code?: number) { super(message); }
}

/** One conversation's end of the line. */
export interface CodexListener {
  notice(method: string, params: Record<string, unknown>): void;
  /** Codex asks before it does something. Nothing runs until this answers. */
  ask(method: string, params: Record<string, unknown>): Promise<unknown>;
  /** The server is gone, and every turn with it. */
  lost(why: string): void;
}

/** The parts of a child process used here, so a test can stand in for one. */
export interface CodexProcess {
  pid?: number;
  stdin: { write(s: string): unknown; end(): unknown; on(e: 'error', f: () => void): unknown } | null;
  stdout: { setEncoding(e: 'utf8'): unknown; on(e: 'data', f: (d: string) => void): unknown } | null;
  stderr: { setEncoding(e: 'utf8'): unknown; on(e: 'data', f: (d: string) => void): unknown } | null;
  on(e: 'error', f: (err: Error) => void): unknown;
  on(e: 'exit', f: (code: number | null, signal: string | null) => void): unknown;
}

export interface CodexServerOptions {
  /** The pinned Codex program. */
  program: () => string | null;
  /** The app's own Codex folder. */
  home: () => string;
  version: string;
  path?: () => string;
  platform?: NodeJS.Platform;
  launch?: (program: string, env: Record<string, string>, cwd: string) => CodexProcess;
  /** A notice that belongs to no conversation: sign in, limits. */
  onAccount?: (method: string, params: Record<string, unknown>) => void;
  onLost?: (why: string) => void;
  /** Only the lab, which also tries an older one, sets this. */
  oldest?: string;
}

/** The oldest Codex whose walls and questions were tested. One before it runs
 *  what it calls safe commands without asking the office. */
export const CODEX_OLDEST = '0.180.0';

/** Whether Codex, by what it calls itself ("dont_be_michael/0.180.0 (…)"), is new enough. */
export function codexNewEnough(userAgent: unknown, oldest: string): boolean {
  const v = /^[^/]*\/(\d+)\.(\d+)\.(\d+)/.exec(typeof userAgent === 'string' ? userAgent : '');
  if (!v) return false;
  const want = oldest.split('.').map(Number), have = v.slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (have[i] !== want[i]) return have[i] > want[i];
  return true;
}

/** A line longer than this is not Codex speaking. */
const MAX_LINE = 64 * 1024 * 1024;
const CALL_MS = 60_000;

interface Running {
  proc: CodexProcess;
  waiting: Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>;
  stderr: string;
  ended: boolean;
}

export class CodexServer {
  private running: Running | null = null;
  private starting: Promise<void> | null = null;
  private nextId = 0;
  private readonly listeners = new Map<string, CodexListener>();
  /** A conversation speaks before its start answers with its id. */
  private readonly early = new Map<string, Array<{ method: string; params: Record<string, unknown> }>>();

  constructor(private readonly opts: CodexServerOptions) {}

  get pid(): number | null { return this.running?.proc.pid ?? null; }

  /** Starts the server unless it runs. Callers at the same moment share one start. */
  start(): Promise<void> {
    if (this.running && !this.starting) return Promise.resolve();
    this.starting ??= this.open().finally(() => { this.starting = null; });
    return this.starting;
  }

  private async open(): Promise<void> {
    const program = this.opts.program();
    if (!program) throw new CodexError('Codex is not installed');
    const home = this.opts.home();
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(join(home, 'config.toml'), codexServerConfig(this.opts.platform ?? process.platform, home), { mode: 0o600 });
    const env = codexServerEnv(process.env, home, this.opts.path?.());
    const proc = (this.opts.launch ?? launchCodex)(program, env, home);
    const r: Running = { proc, waiting: new Map(), stderr: '', ended: false };
    this.running = r;
    const end = (why: string) => this.ended(r, why);
    proc.on('error', (e) => end(e.message));
    proc.on('exit', (code, signal) => end(`Codex ended (${signal ?? code ?? 'unknown'})`));
    proc.stdin?.on('error', () => { /* its exit says so */ });
    proc.stderr?.setEncoding('utf8');
    proc.stderr?.on('data', (d) => { r.stderr = (r.stderr + d).slice(-4000); });
    let buf = '';
    proc.stdout?.setEncoding('utf8');
    proc.stdout?.on('data', (d) => {
      if (r.ended) return;
      buf += d;
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) this.line(r, line);
      }
      if (buf.length > MAX_LINE) { buf = ''; this.kill(r, 'Codex sent a line that never ended'); }
    });
    try {
      const hello = await this.send(r, 'initialize', {
        clientInfo: { name: 'dont_be_michael', title: 'Don\'t Be Michael', version: this.opts.version },
        capabilities: { experimentalApi: true }
      }, 30_000) as { userAgent?: unknown } | null;
      if (!codexNewEnough(hello?.userAgent, this.opts.oldest ?? CODEX_OLDEST)) throw new CodexError(`This Codex is too old. Don't Be Michael needs ${CODEX_OLDEST} or newer`);
      this.write(r, { method: 'initialized' });
    } catch (e) {
      this.kill(r, 'Codex did not start');
      throw e;
    }
  }

  private line(r: Running, line: string): void {
    let m: { id?: unknown; method?: unknown; params?: unknown; result?: unknown; error?: { message?: unknown; code?: unknown } };
    try { m = JSON.parse(line); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const params = (m.params && typeof m.params === 'object' ? m.params : {}) as Record<string, unknown>;
    if (typeof m.method === 'string') {
      if (m.id === undefined) this.notice(m.method, params);
      else void this.asked(r, m.id, m.method, params);
      return;
    }
    const w = typeof m.id === 'number' ? r.waiting.get(m.id) : undefined;
    if (!w) return;
    r.waiting.delete(m.id as number);
    if (m.error) w.no(new CodexError(String(m.error.message ?? 'Codex refused'), typeof m.error.code === 'number' ? m.error.code : undefined));
    else w.ok(m.result);
  }

  private notice(method: string, params: Record<string, unknown>): void {
    const id = typeof params.threadId === 'string' ? params.threadId : null;
    if (!id) { try { this.opts.onAccount?.(method, params); } catch (e) { console.error('[codex] notice', e); } return; }
    const l = this.listeners.get(id);
    if (l) { try { l.notice(method, params); } catch (e) { console.error('[codex] notice', e); } return; }
    const kept = this.early.get(id) ?? [];
    if (kept.length < 200 && (kept.length || this.early.size < 50)) this.early.set(id, [...kept, { method, params }]);
  }

  /** Codex asks the app something. No listener, or one that fails, is an
   *  error back, which Codex takes as no. */
  private async asked(r: Running, id: unknown, method: string, params: Record<string, unknown>): Promise<void> {
    const l = typeof params.threadId === 'string' ? this.listeners.get(params.threadId) : undefined;
    try {
      if (!l) throw new Error('nobody to ask');
      this.write(r, { id, result: await l.ask(method, params) });
    } catch (e) {
      this.write(r, { id, error: { code: -32000, message: e instanceof Error ? e.message : 'not allowed' } });
    }
  }

  private write(r: Running, o: unknown): void {
    if (r.ended) return;
    try { r.proc.stdin?.write(JSON.stringify(o) + '\n'); } catch { /* its exit says so */ }
  }

  private send(r: Running, method: string, params: unknown, ms: number): Promise<unknown> {
    if (r.ended) return Promise.reject(new CodexError('Codex is not running'));
    const id = ++this.nextId;
    return new Promise((ok, no) => {
      const timer = setTimeout(() => { r.waiting.delete(id); no(new CodexError(`Codex did not answer ${method}`)); }, ms);
      timer.unref?.();
      r.waiting.set(id, { ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } });
      this.write(r, { id, method, params });
    });
  }

  async call<T = Record<string, unknown>>(method: string, params: unknown, ms = CALL_MS): Promise<T> {
    await this.start();
    const r = this.running;
    if (!r) throw new CodexError('Codex is not running');
    return await this.send(r, method, params, ms) as T;
  }

  listen(threadId: string, l: CodexListener): void {
    this.listeners.set(threadId, l);
    const kept = this.early.get(threadId);
    this.early.delete(threadId);
    for (const k of kept ?? []) l.notice(k.method, k.params);
  }

  /** Stops listening, only if this is still the one listening. */
  forget(threadId: string, l: CodexListener): void {
    if (this.listeners.get(threadId) === l) this.listeners.delete(threadId);
  }

  private ended(r: Running, why: string): void {
    if (r.ended) return;
    r.ended = true;
    if (this.running === r) this.running = null;
    const tail = r.stderr.trim();
    if (tail) console.warn('[codex] said before it ended:', tail.slice(-1000));
    for (const w of r.waiting.values()) w.no(new CodexError(why));
    r.waiting.clear();
    this.early.clear();
    const all = [...this.listeners.values()];
    this.listeners.clear();
    for (const l of all) { try { l.lost(why); } catch (e) { console.error('[codex] lost', e); } }
    try { this.opts.onLost?.(why); } catch (e) { console.error('[codex] lost', e); }
  }

  private kill(r: Running, why: string): void {
    const pid = r.proc.pid;
    try { r.proc.stdin?.end(); } catch { /* gone */ }
    if (pid) hardKillTree(pid);
    this.ended(r, why);
  }

  /** Closes the server and everything its members were running. */
  stop(): void {
    if (this.running) this.kill(this.running, 'Codex was closed');
  }
}

function launchCodex(program: string, env: Record<string, string>, cwd: string): CodexProcess {
  // Its own process group on Mac and Linux, so stopping it takes its members'
  // commands along (hardKillTree).
  return spawn(program, ['app-server'], { env, cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' }) as unknown as CodexProcess;
}
