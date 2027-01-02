/**
 * Codex for one office: the server its members share, and what each needs to
 * start. The app's own Codex folder holds the sign in and every member's
 * conversation, so no member may open it. It is the app's, not a business's:
 * all of them use one OpenAI account, as with Claude, and setup signs in
 * before the business has a folder.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CodexAccount } from './codexAccount';
import { CodexMember, type CodexEvent } from './codexMember';
import { CodexServer, type CodexServerOptions } from './codexServer';
import { codexWalls, type CodexWalls } from '../shared/codexPolicy';
import type { AgentFolderPolicy } from '../shared/folderAccess';

export interface CodexStart {
  agentId: string;
  name: string;
  cwd: string;
  instructions: string;
  writable: string[];
  policy?: AgentFolderPolicy;
  reads: string[];
  /** Its own scratch folder. */
  temp: string;
  env?: Record<string, string>;
  model?: string;
  effort?: string;
  resume?: string;
}

/** A folder by the name it was given and by the one it really has: a business
 *  folder is often reached through a link (~/Dropbox), and the wall of one
 *  name is not the wall of the other. */
function bothNames(paths: string[]): string[] {
  return Array.from(new Set(paths.flatMap((p) => {
    try { return [p, realpathSync.native(p)]; } catch { return [p]; }
  })));
}

export class CodexOffice {
  readonly server: CodexServer;
  readonly account: CodexAccount;
  private readonly platform: NodeJS.Platform;

  constructor(private readonly opts: CodexServerOptions & {
    office: (e: CodexEvent) => unknown;
    /** The open business, so each keeps its own members' conversations. */
    business: () => string;
    /** Opens OpenAI's sign in page in the owner's browser. */
    openSignIn?: (url: string) => unknown;
    accountChanged?: () => void;
  }) {
    this.server = new CodexServer({ ...opts, onAccount: (m, p) => { this.account.notice(m, p); opts.onAccount?.(m, p); } });
    this.account = new CodexAccount(this.server, { open: (u) => opts.openSignIn?.(u), changed: opts.accountChanged });
    this.platform = opts.platform ?? process.platform;
  }

  walls(s: Pick<CodexStart, 'cwd' | 'writable' | 'policy' | 'reads' | 'temp'>): CodexWalls {
    const w = codexWalls({ cwd: s.cwd, writable: [...s.writable, s.temp], policy: s.policy, reads: s.reads, closed: [this.opts.home()] });
    // A folder that is not there opens nothing, and Codex may refuse to start
    // over it. One that is blocked stays named, since it can still appear.
    const there = (l: string[]) => bothNames(l.filter((p) => existsSync(p)));
    return { write: there(w.write), read: there(w.read), deny: bothNames(w.deny), keep: bothNames(w.keep) };
  }

  /** The member, not started yet: the app gives it a terminal first, so its
   *  first lines are seen, then calls `begin`. */
  member(s: CodexStart): { member: CodexMember; begin: () => Promise<{ resumed: boolean }> } {
    const rules = createHash('sha256').update(s.instructions).digest('hex');
    const had = readNote(this.noteFile(s.agentId));
    const member = new CodexMember(this.server, {
      agentId: s.agentId,
      name: s.name,
      cwd: s.cwd,
      instructions: s.instructions,
      walls: this.walls(s),
      caseInsensitive: this.platform !== 'linux',
      env: { ...s.env, ...(this.platform === 'win32' ? { TEMP: s.temp, TMP: s.temp } : { TMPDIR: s.temp }) },
      model: s.model,
      effort: s.effort,
      resume: s.resume,
      // Not known to be the same is taken as changed: shortening loses little,
      // working by old rules can do harm.
      rulesChanged: !(had && had.threads.at(-1) === s.resume && had.rules === rules),
      shell: this.platform === 'win32' ? 'PowerShell' : 'Bash',
      office: this.opts.office
    });
    return {
      member,
      begin: async () => {
        const r = await member.start();
        if (member.thread) this.note(s.agentId, member.thread, rules);
        return r;
      }
    };
  }

  stop(): void { this.server.stop(); }

  /** Deletes this business's conversations (memory reset), and no other's.
   *  Returns how many could not be. */
  async forgetConversations(): Promise<number> {
    const dir = this.notesDir();
    let files: string[];
    try { files = readdirSync(dir); } catch { return 0; }
    let failed = 0;
    for (const f of files) {
      const left: string[] = [];
      for (const threadId of readNote(join(dir, f))?.threads ?? []) {
        try { await this.server.call('thread/delete', { threadId }, 20_000); } catch (e) {
          // One Codex no longer has is as good as deleted.
          if (!/not found|no rollout/i.test(e instanceof Error ? e.message : '')) { failed++; left.push(threadId); }
        }
      }
      if (left.length) writeFileSync(join(dir, f), JSON.stringify({ rules: '', threads: left }), { mode: 0o600 });
      else rmSync(join(dir, f), { force: true });
    }
    return failed;
  }

  // Each member's conversations, newest last, and the rules the newest last
  // ran with. Kept beside them, where no member can change it.
  private notesDir(): string { return join(this.opts.home(), 'members', short(this.opts.business())); }
  private noteFile(agentId: string): string { return join(this.notesDir(), `${short(agentId)}.json`); }

  private note(agentId: string, thread: string, rules: string): void {
    try {
      const f = this.noteFile(agentId);
      mkdirSync(this.notesDir(), { recursive: true, mode: 0o700 });
      const threads = [...(readNote(f)?.threads ?? []).filter((t) => t !== thread), thread];
      writeFileSync(`${f}.new`, JSON.stringify({ rules, threads }), { mode: 0o600 });
      renameSync(`${f}.new`, f);
    } catch (e) { console.error('[codex] rules note', e); }
  }
}

const short = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 32);

function readNote(file: string): { rules: string; threads: string[] } | null {
  try {
    const n = JSON.parse(readFileSync(file, 'utf8')) as { rules?: unknown; threads?: unknown };
    return { rules: typeof n.rules === 'string' ? n.rules : '', threads: Array.isArray(n.threads) ? n.threads.filter((t): t is string => typeof t === 'string') : [] };
  } catch { return null; }
}
