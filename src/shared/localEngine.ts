/**
 * A local model server that speaks the Anthropic Messages API.
 *
 * The office's runtime is still Claude Code, but Claude Code only needs a URL
 * and a token: `ANTHROPIC_BASE_URL` points it at any server that answers
 * `POST <base>/v1/messages` in Anthropic's shape. Servers such as Strata,
 * LiteLLM and claude-code-router answer it, so the whole team can run on a
 * model on the LAN — no Anthropic account, no plan, no sign-in, nothing
 * leaving the building.
 *
 * Three details make or break it, and each is handled here:
 *
 * 1. ONE MODEL, MANY IDS. The CLI reaches for several model ids on its own:
 *    the session model, a small/fast model for background work, and a
 *    subagent model. A local server has one model, so every id is pointed at
 *    it. Without this the first background call asks for a model the server
 *    does not have and the agent stalls.
 * 2. THE CONTEXT WINDOW. An unknown model id is assumed to have a 1M window,
 *    so the CLI would never compact and every request past the real window
 *    fails. `CLAUDE_CODE_MAX_CONTEXT_TOKENS` tells it the truth.
 * 3. NOTHING GOES HOME. Nonessential traffic (update checks, telemetry to
 *    Anthropic) is off, since there is no Anthropic account behind this.
 *
 * Pure and Electron-free so it is testable from `node --test`.
 */

/** What the owner sets in Settings: where the model is, and which one. */
export interface LocalEngineConfig {
  /** Server origin, e.g. `http://192.168.1.244:8087`. A trailing slash or a
   *  trailing `/v1` is accepted and stripped: the CLI appends `/v1/messages`. */
  baseUrl: string;
  /** The model id the server serves, e.g. `qwen4-35b-a3b-balanced`. */
  model: string;
  /** The model's real context window, for CLAUDE_CODE_MAX_CONTEXT_TOKENS.
   *  Unset: DEFAULT_LOCAL_CONTEXT. */
  contextWindow?: number;
  /** Bearer token for the server. Local servers usually ignore it; unset
   *  sends LOCAL_TOKEN_PLACEHOLDER, because the CLI refuses an empty one. */
  apiToken?: string;
}

/** The context window assumed when the owner does not say. 131072 is what
 *  today's local coding models ship with. */
export const DEFAULT_LOCAL_CONTEXT = 131_072;

/** Stand-in bearer for a server that wants none: an empty Authorization value
 *  makes Claude Code skip the header entirely and fall back to a login. */
export const LOCAL_TOKEN_PLACEHOLDER = 'local';

/** True when this is configured well enough to run the office on it. */
export function localEngineReady(cfg: LocalEngineConfig | undefined | null): cfg is LocalEngineConfig {
  return !!cfg && !!normalizeLocalBaseUrl(cfg.baseUrl) && !!cfg.model?.trim();
}

/**
 * The server origin the CLI should use, or null when it is not a usable
 * http(s) URL. Accepts what an owner pastes from a browser bar: a trailing
 * slash, and a trailing `/v1` (which would otherwise become `/v1/v1/messages`).
 */
export function normalizeLocalBaseUrl(raw: string | undefined | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  // A base with a path is allowed (a gateway behind /llm), but a trailing
  // /v1 is not: the CLI appends its own /v1/messages.
  let path = url.pathname.replace(/\/+$/, '');
  path = path.replace(/\/v1$/i, '');
  return `${url.origin}${path}`;
}

/**
 * The environment every Claude Code spawn gets in local mode. Empty object
 * when no usable server is configured, so callers can merge it blindly and a
 * half-typed URL never breaks a spawn.
 */
export function localEngineEnv(cfg: LocalEngineConfig | undefined | null): Record<string, string> {
  if (!localEngineReady(cfg)) return {};
  const base = normalizeLocalBaseUrl(cfg.baseUrl);
  if (!base) return {};
  const model = cfg.model.trim();
  const context = Number.isFinite(cfg.contextWindow) && (cfg.contextWindow ?? 0) > 0
    ? Math.floor(cfg.contextWindow as number)
    : DEFAULT_LOCAL_CONTEXT;
  const token = cfg.apiToken?.trim() || LOCAL_TOKEN_PLACEHOLDER;
  return {
    ANTHROPIC_BASE_URL: base,
    ANTHROPIC_AUTH_TOKEN: token,
    ANTHROPIC_MODEL: model,
    // The CLI asks for several ids by itself (background work, subagents,
    // the picker's default tiers). The server has one model, so all of them
    // resolve to it; a missing id would be a 404 mid-turn.
    ANTHROPIC_SMALL_FAST_MODEL: model,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
    ANTHROPIC_DEFAULT_SONNET_MODEL: model,
    ANTHROPIC_DEFAULT_OPUS_MODEL: model,
    CLAUDE_CODE_SUBAGENT_MODEL: model,
    // Never assume the 1M window an unrecognized id gets by default.
    CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(context),
    // There is no Anthropic account behind this: no update pings, no usage
    // reports, no marketplace fetches.
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  };
}

/** What the model pickers and the spawn flags should use. Undefined in
 *  Anthropic mode, where the app's own model resolution applies. */
export function localEngineModel(cfg: LocalEngineConfig | undefined | null): string | undefined {
  return localEngineReady(cfg) ? cfg.model.trim() : undefined;
}
