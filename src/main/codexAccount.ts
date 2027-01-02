/**
 * The OpenAI account an office's Codex runs on: signing in, who is signed in,
 * how much of the plan is used and which models it may use. All of it is asked
 * of the app's own Codex server; the key or sign in is kept by Codex in the
 * app's Codex folder, which no member may open, and is never shown again.
 */
import type { CodexServer } from './codexServer';
import { codexPlanName, codexUsageWindows, type CodexAccountView, type CodexModel, type CodexUsage } from '../shared/codexAccount';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Signing in waits on a person in a browser. */
const SIGN_IN_MS = 10 * 60_000;

export type CodexSignIn = { ok: true } | { ok: false; reason: 'cancelled' | 'timeout' | 'failed'; detail?: string };

export class CodexAccount {
  private waiting: { id: string; done: (r: CodexSignIn) => void } | null = null;
  /** Its end can be told before the start has answered with its id. */
  private readonly told = new Map<string, CodexSignIn>();

  constructor(private readonly server: Pick<CodexServer, 'call'>, private readonly opts: {
    /** Opens the sign in page in the owner's browser. */
    open: (url: string) => unknown;
    /** Something about the account changed: read it again. */
    changed?: () => void;
    signInMs?: number;
  }) {}

  /** From the server's notices that belong to no conversation. */
  notice(method: string, params: Obj): void {
    if (method === 'account/login/completed') {
      const id = str(params.loginId);
      const r: CodexSignIn = params.success === true ? { ok: true } : { ok: false, reason: 'failed', detail: str(params.error) || undefined };
      if (this.waiting?.id === id) this.settle(r);
      else if (id) { this.told.clear(); this.told.set(id, r); }
    }
    if (method === 'account/login/completed' || method === 'account/updated' || method === 'account/rateLimits/updated') this.opts.changed?.();
  }

  private settle(r: CodexSignIn): void { const w = this.waiting; this.waiting = null; w?.done(r); }

  /** Who is signed in. Null when nobody is. */
  async read(): Promise<CodexAccountView | null> {
    const a = obj(obj(await this.server.call('account/read', {})).account);
    if (a.type === 'apiKey') return { method: 'apiKey' };
    if (a.type !== 'chatgpt') return null;
    const plan = str(a.planType);
    return { method: 'account', ...(str(a.email) ? { email: str(a.email) } : {}), ...(codexPlanName(plan) ? { plan: codexPlanName(plan)! } : {}), ...(str(a.workspaceName) ? { workspace: str(a.workspaceName) } : {}) };
  }

  /** Signs in with a ChatGPT plan, in the owner's own browser. A second try
   *  takes the place of one still waiting. */
  async signIn(): Promise<CodexSignIn> {
    await this.cancel();
    const r = obj(await this.server.call('account/login/start', { type: 'chatgpt' }));
    const id = str(r.loginId), url = str(r.authUrl);
    // Only OpenAI's own page: this link came from a program, and it is about
    // to open in the owner's browser.
    if (!id || !isOpenAiSignIn(url)) return { ok: false, reason: 'failed', detail: 'Codex gave no sign in page' };
    const early = this.told.get(id);
    this.told.delete(id);
    if (early) return early;
    return await new Promise<CodexSignIn>((done) => {
      const timer = setTimeout(() => {
        if (this.waiting?.id !== id) return;
        this.settle({ ok: false, reason: 'timeout' });
        void this.server.call('account/login/cancel', { loginId: id }).catch(() => { /* it ends with the server */ });
      }, this.opts.signInMs ?? SIGN_IN_MS);
      timer.unref?.();
      this.waiting = { id, done: (x) => { clearTimeout(timer); done(x); } };
      this.opts.open(url);
    });
  }

  async cancel(): Promise<void> {
    const w = this.waiting;
    if (!w) return;
    this.settle({ ok: false, reason: 'cancelled' });
    try { await this.server.call('account/login/cancel', { loginId: w.id }); } catch { /* already over */ }
  }

  /** Signs in with an OpenAI API key. Codex keeps it without trying it, so the
   *  app checks it first (checkOpenAiKey). */
  async useKey(key: string): Promise<void> {
    await this.cancel();
    await this.server.call('account/login/start', { type: 'apiKey', apiKey: key });
  }

  async signOut(): Promise<void> {
    await this.cancel();
    await this.server.call('account/logout', undefined);
  }

  /** How much of the plan is used. Null with an API key, or when OpenAI does
   *  not say. */
  async usage(): Promise<CodexUsage | null> {
    try { return codexUsageWindows(await this.server.call('account/rateLimits/read', undefined)); } catch { return null; }
  }

  async models(): Promise<CodexModel[]> {
    const out: CodexModel[] = [];
    let cursor: string | undefined;
    // A list that never ends is not waited for.
    for (let page = 0; page < 10; page++) {
      const r = obj(await this.server.call('model/list', { limit: 100, ...(cursor ? { cursor } : {}) }));
      for (const m of Array.isArray(r.data) ? r.data.map(obj) : []) {
        if (m.hidden === true || !str(m.model)) continue;
        out.push({
          id: str(m.model), name: str(m.displayName) || str(m.model), about: str(m.description), isDefault: m.isDefault === true,
          efforts: (Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts : []).map((e) => str(obj(e).reasoningEffort)).filter(Boolean)
        });
      }
      cursor = str(r.nextCursor) || undefined;
      if (!cursor) break;
    }
    return out;
  }
}

function isOpenAiSignIn(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)(openai|chatgpt)\.com$/.test(u.hostname); } catch { return false; }
}

export type OpenAiKeyVerdict = 'ok' | 'rejected' | 'busy' | 'unreachable';

/** Asks OpenAI whether a key works, without using any of its credit. */
export async function checkOpenAiKey(key: string, fetchFn: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number }> = fetch, timeoutMs = 10_000): Promise<OpenAiKeyVerdict> {
  try {
    const { status } = await fetchFn('https://api.openai.com/v1/models', { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (status >= 200 && status < 300) return 'ok';
    // A 403 is a key OpenAI knows that may not list models: still a key, but
    // not one to promise works.
    if (status === 401 || status === 403) return 'rejected';
    return status === 408 || status === 429 || status >= 500 ? 'busy' : 'unreachable';
  } catch { return 'unreachable'; }
}
