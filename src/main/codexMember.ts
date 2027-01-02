/**
 * One team member on Codex: a conversation on the office's Codex server that
 * looks like a terminal to the rest of the app. What the app types becomes a
 * message, what Codex does is printed as lines, and every event goes to the
 * office the way a Claude member's hooks do (hooks.ts), so mail, idle checks,
 * the watchdog and the owner's questions need to know nothing about Codex.
 */
import { realpathSync } from 'node:fs';
import type { CodexListener } from './codexServer';
import { codexProfile, codexProfileName, type CodexWalls } from '../shared/codexPolicy';

/** The server as a member sees it. */
export interface CodexLine {
  call<T = Record<string, unknown>>(method: string, params: unknown, ms?: number): Promise<T>;
  listen(threadId: string, l: CodexListener): void;
  forget(threadId: string, l: CodexListener): void;
}

/** One event for the office, in the shape its hook handler takes. */
export type CodexEvent = { hook_event_name: string; agent_id: string } & Record<string, unknown>;

export interface CodexMemberOptions {
  agentId: string;
  name: string;
  cwd: string;
  /** Its rules, role and job: what Claude gets as its added system prompt. */
  instructions: string;
  walls: CodexWalls;
  caseInsensitive: boolean;
  /** Set for its commands only, never for the server. */
  env?: Record<string, string>;
  model?: string;
  effort?: string;
  /** The conversation to carry on with. */
  resume?: string;
  /** Its rules changed since that conversation last ran: Codex keeps the old
   *  ones until it is shortened (lab/codex-walls, 2027-01-01). */
  rulesChanged?: boolean;
  shell: 'Bash' | 'PowerShell';
  /** The office's answer to an event (HookServer). */
  office: (e: CodexEvent) => unknown;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? v as Obj : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Codex's reason for a failed turn, as the office knows it from Claude. */
export function codexStopError(info: unknown): string | null {
  const kind = typeof info === 'string' ? info : Object.keys(obj(info))[0];
  switch (kind) {
    case 'usageLimitExceeded': return 'rate_limit';
    case 'apiKeySpendLimitExceeded': case 'projectSpendLimitExceeded': case 'organizationSpendLimitExceeded': case 'gatewaySpendLimitExceeded': return 'billing_error';
    case 'unauthorized': return 'authentication_failed';
    default: return null;
  }
}

/**
 * Whether a command stays inside the member's walls. Codex's question to the
 * app does not say when a command asks to leave them, and a yes would let it,
 * so the call the model made is read instead. A call not seen, or one with a
 * setting this does not know, is a no.
 */
export function staysInside(args: unknown): boolean {
  let a: Obj;
  try { a = typeof args === 'string' ? obj(JSON.parse(args)) : obj(args); } catch { return false; }
  if (!Object.keys(a).length) return false;
  const level = a.sandbox_permissions;
  return (level === undefined || level === null || level === 'use_default')
    && (a.additional_permissions === undefined || a.additional_permissions === null)
    && (a.prefix_rule === undefined || a.prefix_rule === null);
}

/** What the office said no to, or null for a yes. */
function refusal(answer: unknown): string | null {
  const a = obj(answer);
  if (a.continue === false) return str(a.stopReason) || 'Stopped by the office.';
  const h = obj(a.hookSpecificOutput);
  if (h.permissionDecision === 'deny') return str(h.permissionDecisionReason) || 'The office did not allow this.';
  const d = obj(h.decision);
  if (d.behavior === 'deny') return str(d.message) || 'The office did not allow this.';
  return null;
}

const contextOf = (answer: unknown): string => str(obj(obj(answer).hookSpecificOutput).additionalContext);

/** Output is drawn on a terminal screen: no escape codes from a command or a
 *  model may reach it. */
// eslint-disable-next-line no-control-regex
const plain = (s: string): string => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x00-\x08\x0b-\x1f\x7f]/g, '');

const PASTE_START = '\x1b[200~', PASTE_END = '\x1b[201~';

/** Marks a folder untrusted, by the name given and the one it really has. */
function untrusted(cwd: string): Record<string, { trust_level: 'untrusted' }> {
  const names = [cwd];
  try { names.push(realpathSync.native(cwd)); } catch { /* not there: Codex says so */ }
  return Object.fromEntries(names.map((n) => [n, { trust_level: 'untrusted' as const }]));
}

export class CodexMember implements CodexListener {
  /** No process of its own: nothing may be signalled for it (pty.ts). */
  readonly pid = undefined;
  cols = 100;
  rows = 30;
  private threadId: string | null = null;
  private turnId: string | null = null;
  private closed = false;
  private typed = '';
  private pasting = false;
  /** Messages go in one at a time, in order. */
  private queue: Promise<void> = Promise.resolve();
  /** Told to the member at the start of its next turn. */
  private startContext = '';
  /** The calls the model made, by their id, until they are judged. */
  private readonly calls = new Map<string, string>();
  private readonly edits = new Map<string, string[]>();
  private readonly dataTo: Array<(d: string) => void> = [];
  private readonly exitTo: Array<(e: { exitCode: number; signal?: number }) => void> = [];
  private screen = '';

  constructor(private readonly line: CodexLine, private readonly opts: CodexMemberOptions) {}

  get thread(): string | null { return this.threadId; }
  get busy(): boolean { return this.turnId !== null; }

  // ---- what the app sees of a terminal ----

  onData(f: (d: string) => void): { dispose(): void } {
    this.dataTo.push(f);
    return { dispose: () => { const i = this.dataTo.indexOf(f); if (i >= 0) this.dataTo.splice(i, 1); } };
  }

  onExit(f: (e: { exitCode: number; signal?: number }) => void): { dispose(): void } {
    this.exitTo.push(f);
    return { dispose: () => { const i = this.exitTo.indexOf(f); if (i >= 0) this.exitTo.splice(i, 1); } };
  }

  /** A terminal is asked to draw itself again by giving it its own size. */
  resize(cols: number, rows: number): void {
    const again = cols === this.cols && rows === this.rows;
    this.cols = cols;
    this.rows = rows;
    if (again && this.screen) this.emit(`\x1b[2J\x1b[H${this.screen}`);
  }

  write(data: string): void {
    if (this.closed) throw new Error('this member is not running');
    let i = 0;
    while (i < data.length) {
      if (data.startsWith(PASTE_START, i)) { this.pasting = true; i += PASTE_START.length; continue; }
      if (data.startsWith(PASTE_END, i)) { this.pasting = false; i += PASTE_END.length; continue; }
      const c = data[i];
      if (this.pasting) { this.typed += c; i++; continue; }
      if (c === '\x1b') {
        // eslint-disable-next-line no-control-regex
        const key = /^\x1b(?:\[[0-9;?]*[ -/]*[@-~]|O.)/.exec(data.slice(i));
        if (key) { i += key[0].length; continue; } // an arrow or a function key
        this.interrupt();
      } else if (c === '\r') {
        const text = this.typed;
        this.typed = '';
        this.submit(text);
      } else if (c === '\x15') this.typed = '';
      else if (c === '\x03') { if (this.typed) this.typed = ''; else this.interrupt(); }
      else if (c === '\x7f' || c === '\b') this.typed = this.typed.slice(0, -1);
      else if (c === '\n' || c === '\t' || c >= ' ') this.typed += c;
      i++;
    }
  }

  kill(): void {
    if (this.closed) return;
    const { threadId, turnId } = this;
    this.close();
    // Told afterwards, as a real program's end is: by then the app has let go
    // of this session and takes it for a stop, not a crash.
    queueMicrotask(() => this.exited(0));
    if (!threadId) return;
    // Its commands stop too, and the server lets go of the conversation.
    void (async () => {
      try { if (turnId) await this.line.call('turn/interrupt', { threadId, turnId }, 5000); } catch { /* it had ended */ }
      try { await this.line.call('thread/backgroundTerminals/clean', { threadId }, 5000); } catch { /* none left */ }
      try { await this.line.call('thread/unsubscribe', { threadId }, 5000); } catch { /* the server is gone */ }
    })();
  }

  // ---- starting ----

  /** What is typed before it has started waits for it. */
  start(): Promise<{ resumed: boolean }> {
    const starting = this.open();
    this.queue = starting.then(() => {}, () => {});
    return starting;
  }

  private async open(): Promise<{ resumed: boolean }> {
    const o = this.opts;
    const name = codexProfileName(o.agentId);
    const shared = {
      cwd: o.cwd,
      model: o.model || undefined,
      // Every command and every edit is asked about first, so the office
      // judges each one. What a yes may open is settled in `judge`.
      approvalPolicy: 'untrusted',
      approvalsReviewer: 'user',
      permissions: name,
      developerInstructions: o.instructions,
      experimentalRawEvents: true,
      config: {
        permissions: { [name]: codexProfile(o.walls, o.caseInsensitive) },
        default_permissions: name,
        // Codex trusts a git folder it may write to by itself, and then takes
        // rules from it that run a command without asking the office.
        projects: untrusted(o.cwd),
        ...(o.effort ? { model_reasoning_effort: o.effort } : {}),
        ...(o.env && Object.keys(o.env).length ? { 'shell_environment_policy.set': o.env } : {})
      }
    };
    let resumed = false;
    let r: Obj | null = null;
    if (o.resume) {
      try {
        r = await this.line.call<Obj>('thread/resume', { ...shared, threadId: o.resume, excludeTurns: true });
        resumed = true;
      } catch (e) {
        // Gone, or from another computer: a new one, as on Claude.
        console.warn(`[codex] ${o.agentId}: its conversation could not be opened again, starting a new one:`, e instanceof Error ? e.message : e);
      }
    }
    r ??= await this.line.call<Obj>('thread/start', shared);
    const id = str(obj(r.thread).id);
    if (!id) throw new Error('Codex started no conversation');
    if (this.closed) return { resumed };
    this.threadId = id;
    this.line.listen(id, this);
    this.print(`${o.name} is on Codex${str(r.model) ? `, ${str(r.model)}` : ''}.`);
    this.startContext = contextOf(await this.tell('SessionStart', { source: resumed ? 'resume' : 'startup' }));
    // Before anything typed meanwhile, which waits in the queue for this.
    if (resumed && o.rulesChanged) await this.line.call('thread/compact/start', { threadId: id });
    return { resumed };
  }

  // ---- messages in ----

  private submit(text: string): void {
    const t = text.trim();
    if (!t) return;
    if (/^\/compact\b/.test(t)) { this.compact(); return; }
    this.inOrder(() => this.say(text));
  }

  private inOrder(f: () => Promise<void>): void {
    this.queue = this.queue.then(async () => {
      if (this.closed) return;
      try { await f(); } catch (e) { if (!this.closed) this.print(`Codex did not take that: ${e instanceof Error ? e.message : String(e)}`); }
    });
  }

  private compact(): void {
    this.inOrder(async () => { await this.line.call('thread/compact/start', { threadId: this.threadId }); });
  }

  private async say(text: string): Promise<void> {
    const answer = await this.tell('UserPromptSubmit', { prompt: text });
    const no = refusal(answer);
    if (no) { this.print(no); return; }
    this.print(`\n> ${text}`);
    const before = [this.startContext, contextOf(answer)].filter(Boolean).join('\n\n');
    this.startContext = '';
    await this.send(before ? `${text}\n\n<office>\n${before}\n</office>` : text);
  }

  private async send(text: string): Promise<void> {
    const threadId = this.threadId;
    const input = [{ type: 'text', text }];
    if (this.turnId) {
      try { await this.line.call('turn/steer', { threadId, input, expectedTurnId: this.turnId }); return; }
      // It ended meanwhile, or takes no more (Codex is shortening the
      // conversation): a new turn, once this one is over.
      catch { await this.turnOver(); }
      if (this.closed) return;
    }
    const r = await this.line.call<Obj>('turn/start', { threadId, input });
    const id = str(obj(r.turn).id);
    // A short turn can be over before its start is answered.
    if (id && id !== this.lastEnded) this.turnId = id;
  }
  private lastEnded = '';
  private waiters: Array<() => void> = [];
  private turnOver(): Promise<void> {
    return this.turnId && !this.closed ? new Promise((r) => this.waiters.push(r)) : Promise.resolve();
  }
  private letGo(): void { const w = this.waiters; this.waiters = []; for (const f of w) f(); }

  private interrupt(): void {
    const { threadId, turnId } = this;
    if (threadId && turnId) void this.line.call('turn/interrupt', { threadId, turnId }).catch(() => { /* it had ended */ });
  }

  // ---- what Codex says ----

  notice(method: string, p: Obj): void {
    if (this.closed) return;
    switch (method) {
      case 'turn/started': this.turnId = str(obj(p.turn).id) || this.turnId; break;
      case 'turn/completed': void this.turnDone(obj(p.turn)); break;
      case 'rawResponseItem/completed': {
        const it = obj(p.item);
        const id = str(it.call_id), args = str(it.arguments);
        if (id && args) this.calls.set(id, args);
        break;
      }
      case 'item/started': this.itemStarted(obj(p.item)); break;
      case 'item/completed': void this.itemDone(obj(p.item)); break;
      case 'thread/tokenUsage/updated': {
        const u = obj(p.tokenUsage);
        const used = obj(u.last).totalTokens, size = u.modelContextWindow;
        if (typeof used === 'number' && typeof size === 'number') void this.tell('Status', { context_window: { total_input_tokens: used, context_window_size: size } });
        break;
      }
      case 'error': if (p.willRetry !== true) this.print(`Codex: ${str(obj(p.error).message)}`); break;
    }
  }

  private itemStarted(it: Obj): void {
    const id = str(it.id);
    if (it.type === 'commandExecution') this.print(`\n$ ${this.asWritten(id) || str(it.command)}`);
    else if (it.type === 'fileChange') this.edits.set(id, this.changed(it));
    else if (it.type === 'contextCompaction') void this.tell('PreCompact', { trigger: 'auto' });
  }

  /** A command as the model wrote it, without the shell Codex runs it in. */
  private asWritten(id: string): string {
    try { return str(obj(JSON.parse(this.calls.get(id) ?? '')).cmd); } catch { return ''; }
  }

  private changed(it: Obj): string[] {
    return (Array.isArray(it.changes) ? it.changes : []).flatMap((c) => {
      const moved = str(obj(obj(c).kind).move_path ?? obj(obj(c).kind).movePath);
      return [str(obj(c).path), moved].filter(Boolean);
    });
  }

  private async itemDone(it: Obj): Promise<void> {
    const id = str(it.id);
    if (it.type === 'agentMessage') this.print(`\n${str(it.text)}`);
    else if (it.type === 'commandExecution') {
      const command = this.asWritten(id) || str(it.command);
      this.calls.delete(id);
      const out = plain(str(it.aggregatedOutput)).trimEnd();
      if (out) this.print(out.length > 4000 ? `${out.slice(0, 4000)}\n(more not shown)` : out);
      if (it.status === 'declined') return; // it never ran
      await this.tell('PostToolUse', { tool_name: this.opts.shell, tool_input: { command }, tool_use_id: id, tool_is_error: it.status !== 'completed' });
    } else if (it.type === 'fileChange') {
      this.edits.delete(id);
      if (it.status === 'declined') return;
      for (const f of this.changed(it)) {
        this.print(`\nChanged ${f}`);
        await this.tell('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: f }, tool_use_id: id, tool_is_error: it.status !== 'completed' });
      }
    } else if (it.type === 'contextCompaction') await this.tell('PostCompact', {});
  }

  private async turnDone(turn: Obj): Promise<void> {
    this.lastEnded = str(turn.id);
    this.turnId = null;
    this.letGo();
    this.calls.clear();
    this.edits.clear();
    if (turn.status === 'completed') { await this.tell('Stop', {}); return; }
    const error = obj(turn.error);
    if (turn.status === 'failed') {
      this.print(`\nCodex stopped: ${str(error.message) || 'no reason given'}`);
      const why = codexStopError(error.codexErrorInfo);
      if (why) await this.tell('StopFailure', { error: why });
    } else this.print('\nStopped.');
    // The turn is over, but no work was finished: idle, and nothing more.
    await this.tell('Stop', { stop_hook_active: true });
  }

  // ---- what Codex asks ----

  async ask(method: string, p: Obj): Promise<unknown> {
    const no = this.closed ? 'This member is stopping.' : await this.judge(method, p);
    if (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') {
      if (no === null) return { decision: 'accept' };
      this.print(`Not allowed: ${no}`);
      // Codex tells the model only that it was refused: the reason says what
      // to do instead.
      this.inOrder(async () => { if (this.turnId) await this.send(`<office>\nThat did not run. ${no}\n</office>`); });
      return { decision: 'decline' };
    }
    throw new Error('not allowed');
  }

  /** Null for a yes, or why not. */
  private async judge(method: string, p: Obj): Promise<string | null> {
    const id = str(p.itemId);
    const shell = this.opts.shell;
    if (method === 'item/commandExecution/requestApproval') {
      const typing = p.kind === 'writeStdin';
      // A second question about one command is Codex offering to run it again
      // without the wall that stopped it.
      if (!typing && p.approvalId) return 'Your own folders are all you can work in.';
      if (p.networkApprovalContext || p.additionalPermissions) return 'Your commands do not use the internet. Ask the team member who does.';
      const args = this.calls.get(id);
      if (!staysInside(args)) return 'Commands run inside your own folders only. Run it again without asking for more.';
      const command = typing ? str(obj(JSON.parse(args!)).chars) : str(obj(JSON.parse(args!)).cmd) || str(p.command);
      if (!command) return typing ? null : 'The command could not be read.';
      return this.officeSays(shell, { command }, id);
    }
    if (method === 'item/fileChange/requestApproval') {
      if (p.grantRoot) return 'Your own folders are all you can work in.';
      const files = this.edits.get(id);
      if (!files?.length) return 'The files to change could not be read.';
      for (const f of files) {
        const no = await this.officeSays('Edit', { file_path: f }, id);
        if (no) return no;
      }
      return null;
    }
    return 'not allowed';
  }

  /** Both of the office's checks, in the order Claude asks them. */
  private async officeSays(tool: string, input: Obj, id: string): Promise<string | null> {
    const call = { tool_name: tool, tool_input: input, tool_use_id: id };
    return refusal(await this.tell('PreToolUse', call, true)) ?? refusal(await this.tell('PermissionRequest', call, true));
  }

  /** Hands the office an event. `must`: a check that fails is a no. */
  private async tell(event: string, more: Obj, must = false): Promise<unknown> {
    try {
      return await this.opts.office({ hook_event_name: event, agent_id: this.opts.agentId, session_id: this.threadId ?? undefined, cwd: this.opts.cwd, ...more });
    } catch (e) {
      console.error(`[codex] ${this.opts.agentId} ${event}`, e);
      return must ? { continue: false, stopReason: 'The office could not check this. Try again.' } : {};
    }
  }

  // ---- the end ----

  lost(why: string): void {
    if (this.closed) return;
    this.print(`\n${why}`);
    this.close();
    this.exited(1);
  }

  private close(): void {
    this.closed = true;
    this.turnId = null;
    this.letGo();
    if (this.threadId) this.line.forget(this.threadId, this);
  }

  private exited(exitCode: number): void {
    for (const f of [...this.exitTo]) f({ exitCode });
  }

  private print(text: string): void {
    const s = `${plain(text).replace(/\r?\n/g, '\r\n')}\r\n`;
    this.screen = (this.screen + s).slice(-64_000);
    this.emit(s);
  }

  private emit(s: string): void { for (const f of [...this.dataTo]) f(s); }
}
