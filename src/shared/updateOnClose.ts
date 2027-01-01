/**
 * When a downloaded update installs as the office closes, and when Michael's
 * update card is on Needs you (docs/designs/update-on-close.md; owner,
 * 2027-01-01). Electron free: main (updater.ts) brings the facts.
 */
import { isNewer, type UpdateStatus } from './updateState';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** After this many installs at close that did not take, closing stops trying. */
const TRIES = 2;

/** What the updater remembers across starts (userData/update-wait.json). */
export interface UpdateMemory {
  /** The version this was kept for; another one running starts afresh. */
  running: string;
  /** When this version first ran: where a click is needed, the card keeps quiet for a week from here. */
  quietFrom: number;
  /** Since when an update has been waiting, whichever version it is by now. */
  since: number | null;
  /** When the card was last put off. */
  later: number | null;
  /** Installs of this version as the office closed. Each one ends the app, so still being here means it did not take. */
  tries: { version: string; n: number } | null;
  /** The version the one click last tried. Still being here means the same. */
  clicked: string | null;
  /** A version this install can never apply (its signature is refused): only the download works. */
  refused: { version: string; reason: string } | null;
  /** What's new waits in the top bar, until it is opened once. */
  news: boolean;
}

const time = (v: unknown, now: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(v, now) : null);
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** The memory for this start. `saved` is whatever the file held; `previous` the
 *  version that ran last (null on a first install, which has nothing new). */
export function startMemory(saved: unknown, running: string, previous: string | null, now: number): UpdateMemory {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  if (s.running !== running) {
    return { running, quietFrom: now, since: null, later: null, tries: null, clicked: null, refused: null,
      news: previous !== null && previous !== running && !isNewer(previous, running) };
  }
  const tries = s.tries as { version?: unknown; n?: unknown } | null | undefined;
  const refused = s.refused as { version?: unknown; reason?: unknown } | null | undefined;
  return {
    running,
    quietFrom: time(s.quietFrom, now) ?? now,
    since: time(s.since, now),
    later: time(s.later, now),
    tries: text(tries?.version) && typeof tries?.n === 'number' ? { version: String(tries.version), n: tries.n } : null,
    clicked: text(s.clicked),
    refused: text(refused?.version) ? { version: String(refused?.version), reason: text(refused?.reason) ?? '' } : null,
    news: s.news === true
  };
}

/** Why closing does not install, or null when it does. `system`: this system
 *  keeps the one click; `folder`: replacing the app would ask for a password or
 *  could not put the old one back; `failed`: it has not taken here twice. */
export type NotOnClose = 'system' | 'off' | 'folder' | 'failed';

/** What can be said before the office closes. Whether the release is still the
 *  newest, a shutdown and another user's open app are looked at while closing. */
export function notOnClose(f: { platform: string; on: boolean; replaceable: boolean; version: string | null; memory: UpdateMemory }): NotOnClose | null {
  if (f.platform !== 'darwin') return 'system';
  if (!f.replaceable) return 'folder';
  if (!f.on) return 'off';
  const t = f.memory.tries;
  return f.version && t?.version === f.version && t.n >= TRIES ? 'failed' : null;
}

/** The switch, on unless turned off. Someone who had turned off the old update
 *  switch, which is gone, starts with this one off. */
export function installsOnClose(cfg: { installOnClose?: boolean; autoUpdate?: boolean }): boolean {
  return cfg.installOnClose ?? cfg.autoUpdate !== false;
}

/** An install of this version was tried and did not take. */
export function installFailedHere(m: UpdateMemory, version: string): boolean {
  return m.clicked === version || m.refused?.version === version || (m.tries?.version === version && m.tries.n >= TRIES);
}

/** Whether the card is on Needs you. Where closing installs it, only after a
 *  week of waiting; where the owner has to click, once a week at most; at once
 *  after an install that did not take. Later keeps it away for a week. */
export function cardDue(m: UpdateMemory, status: UpdateStatus | null, closes: NotOnClose | null, now: number): boolean {
  if (status?.state !== 'downloaded' && status?.state !== 'available-manual') return false;
  if (m.later !== null && now - m.later < WEEK_MS) return false;
  if (installFailedHere(m, status.version)) return true;
  const from = closes === null && status.state === 'downloaded' ? m.since ?? now : m.quietFrom;
  return now - from >= WEEK_MS;
}

/** Whether another user of this computer has this same app open, from
 *  `ps -axo uid=,comm=`. */
export function openForAnotherUser(ps: string, app: string, me: number | undefined): boolean {
  return ps.split('\n').some((line) => {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line);
    return !!m && m[2] === app && Number(m[1]) !== me;
  });
}

/** What the window shows about it. */
export interface UpdatePlan {
  cardDue: boolean;
  /** Why closing does not install, or null when it does. */
  notOnClose: NotOnClose | null;
  /** The switch. */
  on: boolean;
  failed: boolean;
  whatsNew: boolean;
}
