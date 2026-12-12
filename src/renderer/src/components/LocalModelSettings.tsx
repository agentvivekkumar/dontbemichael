import { useState } from 'react';
import { fieldLabel, groupName, hint, panelStyle } from './fieldText';
import type { HarnessConfig } from '@/store/config';

/**
 * Settings > Agents > Local model.
 *
 * The office runs on a model on the LAN instead of a Claude account: Claude
 * Code is still the runtime, but it is pointed at a server that speaks the
 * Anthropic Messages API (shared/localEngine.ts explains the env it needs).
 *
 * The panel exists because the alternative — a JSON file — is not a setting.
 * Test connection is the same check main runs, so a typo shows up here, in
 * words, instead of as a first turn that never answers.
 */
export function LocalModelSettings({ cfg, stage }: {
  cfg: HarnessConfig;
  stage: (patch: Partial<HarnessConfig>) => void;
}) {
  const saved = cfg.localEngine;
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? '');
  const [model, setModel] = useState(saved?.model ?? '');
  const [context, setContext] = useState(saved?.contextWindow ? String(saved.contextWindow) : '');
  const [token, setToken] = useState(saved?.apiToken ?? '');
  const [probe, setProbe] = useState<{ ok: boolean; models: string[]; error?: string; modelMissing?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Every keystroke is staged like the rest of Settings: the footer Save writes
  // it, Cancel leaves it alone.
  const commit = (next: { baseUrl: string; model: string; context: string; token: string }): void => {
    const clean = next.baseUrl.trim();
    const modelId = next.model.trim();
    const window = Number(next.context.trim());
    stage({
      localEngine: clean && modelId
        ? {
            baseUrl: clean,
            model: modelId,
            ...(Number.isFinite(window) && window > 0 ? { contextWindow: Math.round(window) } : {}),
            ...(next.token.trim() ? { apiToken: next.token.trim() } : {})
          }
        : undefined
    });
  };
  const edit = (patch: Partial<{ baseUrl: string; model: string; context: string; token: string }>): void => {
    const next = { baseUrl, model, context, token, ...patch };
    if ('baseUrl' in patch) setBaseUrl(next.baseUrl);
    if ('model' in patch) setModel(next.model);
    if ('context' in patch) setContext(next.context);
    if ('token' in patch) setToken(next.token);
    setProbe(null);
    commit(next);
  };

  const test = async (): Promise<void> => {
    setBusy(true);
    setProbe(null);
    try {
      const res = await window.cth.probeLocalEngine({ baseUrl, model, apiToken: token || undefined });
      setProbe(res);
      // One model on the server: fill it in, since that is what the owner meant.
      if (res.ok && !model.trim() && res.models.length === 1) edit({ model: res.models[0] });
    } catch (e) {
      setProbe({ ok: false, models: [], error: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  };

  return (
    <div data-local-model="" style={group}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h3 style={groupName}>Local model</h3>
        <div style={hint}>
          Run the office on a model server on your network instead of a Claude account.
          It must speak the Anthropic Messages API (Strata, LiteLLM and claude-code-router do).
          When this is set, the Claude sign in is not used.
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label style={fieldLabel} htmlFor="local-engine-url">Address</label>
        <input
          id="local-engine-url" className="cth-input" value={baseUrl} placeholder="http://192.168.1.244:8087"
          onChange={(e) => edit({ baseUrl: e.target.value })}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label style={fieldLabel} htmlFor="local-engine-model">Model</label>
        <input
          id="local-engine-model" className="cth-input" value={model} placeholder="qwen4-35b-a3b-balanced"
          onChange={(e) => edit({ model: e.target.value })}
        />
        {probe?.ok && probe.models.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {probe.models.map((m) => (
              <button key={m} onClick={() => edit({ model: m })} style={{
                borderRadius: 'var(--cth-r-md)', padding: '3px 8px 1px', border: 'none', cursor: 'pointer',
                fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-900)',
                background: model === m ? 'var(--cth-sky-light)' : 'var(--cth-cream-100)',
                boxShadow: model === m ? 'inset 0 0 0 1.5px var(--cth-indigo)' : 'inset 0 0 0 1px var(--cth-ink-100)'
              }}>{m}</button>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={fieldLabel} htmlFor="local-engine-context">Context window (tokens)</label>
          <input
            id="local-engine-context" className="cth-input" value={context} placeholder="131072" inputMode="numeric"
            onChange={(e) => edit({ context: e.target.value })}
          />
        </div>
        <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={fieldLabel} htmlFor="local-engine-token">Token (if it needs one)</label>
          <input
            id="local-engine-token" className="cth-input" value={token} placeholder="leave empty"
            onChange={(e) => edit({ token: e.target.value })}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="cth-btn" disabled={busy || !baseUrl.trim()} onClick={() => void test()}>
          {busy ? 'Testing…' : 'Test connection'}
        </button>
        {probe?.ok && (
          <span style={{ ...hint, color: 'var(--cth-ink-900)' }}>
            Connected. {probe.models.length ? `Serves ${probe.models.join(', ')}` : 'No models listed.'}
            {probe.modelMissing ? ' The model above is not in that list.' : ''}
          </span>
        )}
        {probe && !probe.ok && <span style={{ ...hint, color: 'var(--cth-amber-text)' }}>{probe.error}</span>}
      </div>

      <div style={hint}>
        {saved?.model
          ? `Saving points every agent at ${saved.model}. Agents already running keep going until they restart.`
          : 'Leave the address empty to keep using the Claude sign in.'}
      </div>
    </div>
  );
}

const group = { ...panelStyle, gap: 10 } as const;
