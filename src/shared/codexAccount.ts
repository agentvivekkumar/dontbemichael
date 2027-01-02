/** An office's OpenAI account as the app shows it (src/main/codexAccount.ts). */

export interface CodexAccountView {
  method: 'account' | 'apiKey';
  email?: string;
  /** The plan as OpenAI sells it ("Plus"). */
  plan?: string;
  workspace?: string;
}

export interface CodexModel { id: string; name: string; about: string; isDefault: boolean; efforts: string[] }

export interface CodexUsageWindow {
  /** How long the window is, in minutes, or null when OpenAI does not say. */
  minutes: number | null;
  used: number;
  /** When it starts again, in ms. */
  resetsAt: number | null;
}

export interface CodexUsage {
  windows: CodexUsageWindow[];
  /** Out of usage now, with when it ends when OpenAI says. */
  stopped: { until: number | null } | null;
}

const PLANS: Readonly<Record<string, string>> = {
  free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'Pro', promax: 'Pro', team: 'Business', business: 'Business',
  self_serve_business_prolite: 'Business', self_serve_business_usage_based: 'Business',
  enterprise: 'Enterprise', enterprise_cbp_automation: 'Enterprise', enterprise_cbp_usage_based: 'Enterprise', edu: 'Edu', edu_plus: 'Edu'
};

/** The plan's name, or null for one the app does not know, which is then left out. */
export function codexPlanName(plan: string): string | null {
  return Object.prototype.hasOwnProperty.call(PLANS, plan) ? PLANS[plan] : null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Codex's answer on plan use, read into what the app shows. Null when it says nothing. */
export function codexUsageWindows(answer: unknown): CodexUsage | null {
  const a = obj(answer);
  const s = obj(a.rateLimits);
  const windows = [s.primary, s.secondary].map(obj).flatMap((w): CodexUsageWindow[] => {
    const used = num(w.usedPercent);
    const at = num(w.resetsAt);
    return used === null ? [] : [{ minutes: num(w.windowDurationMins), used: Math.min(100, Math.max(0, used)), resetsAt: at === null ? null : at * 1000 }];
  });
  // OpenAI's own word first: a full window alone is not a stop, since bought
  // credit can carry on past it.
  const out = a.ordinaryUsageAllowed === false || (typeof s.rateLimitReachedType === 'string' && a.ordinaryUsageAllowed !== true);
  if (!windows.length && !out) return null;
  const full = windows.filter((w) => w.used >= 100).map((w) => w.resetsAt).filter((t): t is number => t !== null);
  return { windows, stopped: out ? { until: full.length ? Math.max(...full) : null } : null };
}
