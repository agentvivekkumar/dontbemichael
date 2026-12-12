/**
 * Does the local model server actually answer?
 *
 * Settings asks before it saves, and the owner gets a plain answer instead of
 * discovering the problem when Michael's first turn hangs. The check is the
 * smallest real one: `GET <base>/v1/models`, the endpoint every
 * OpenAI-compatible and Anthropic-compatible server publishes, which also
 * tells us the exact model ids to offer in the picker.
 *
 * Nothing here throws: a wrong URL, a refused connection, a server that speaks
 * something else — each becomes a sentence the owner can act on.
 */
import { normalizeLocalBaseUrl, type LocalEngineConfig } from '../shared/localEngine';

export interface LocalEngineProbe {
  ok: boolean;
  /** Model ids the server lists, in its own order. */
  models: string[];
  /** Plain-language reason when `ok` is false. */
  error?: string;
  /** True when the configured model is not among the ids the server lists. */
  modelMissing?: boolean;
}

type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/** Ids from either shape a compatible server may return: OpenAI's
 *  `{data:[{id}]}` or a bare array. Anything else is "no models listed". */
export function modelIdsFrom(body: unknown): string[] {
  const rows = Array.isArray(body) ? body : (body && typeof body === 'object' && Array.isArray((body as { data?: unknown }).data) ? (body as { data: unknown[] }).data : []);
  const ids: string[] = [];
  for (const row of rows) {
    const id = row && typeof row === 'object' ? (row as { id?: unknown; name?: unknown }).id ?? (row as { name?: unknown }).name : null;
    if (typeof id === 'string' && id.trim()) ids.push(id.trim());
  }
  return Array.from(new Set(ids));
}

/** Probe the server behind `cfg`. `timeoutMs` keeps a dead box from freezing
 *  Settings: a LAN address that is off answers with nothing at all. */
export async function probeLocalEngine(
  cfg: Pick<LocalEngineConfig, 'baseUrl' | 'model' | 'apiToken'>,
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
  timeoutMs = 5000
): Promise<LocalEngineProbe> {
  const base = normalizeLocalBaseUrl(cfg.baseUrl);
  if (!base) return { ok: false, models: [], error: 'That is not a web address. Use something like http://192.168.1.244:8087' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${base}/v1/models`, {
      signal: controller.signal,
      headers: cfg.apiToken?.trim() ? { Authorization: `Bearer ${cfg.apiToken.trim()}` } : {}
    });
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        error: res.status === 401 || res.status === 403
          ? 'The server refused the token. Check the token in its settings, or leave it empty if it wants none.'
          : `The server answered ${res.status}. Check the address and that its model is loaded.`
      };
    }
    let body: unknown;
    try { body = await res.json(); } catch { body = null; }
    const models = modelIdsFrom(body);
    const wanted = cfg.model?.trim();
    return { ok: true, models, ...(wanted && models.length && !models.includes(wanted) ? { modelMissing: true } : {}) };
  } catch (e) {
    const aborted = e instanceof Error && (e.name === 'AbortError' || /abort/i.test(e.message));
    return {
      ok: false,
      models: [],
      error: aborted
        ? 'The server did not answer in time. Is it running, and on the same network?'
        : 'Could not reach that address. Check the server is running and the address is right.'
    };
  } finally {
    clearTimeout(timer);
  }
}
