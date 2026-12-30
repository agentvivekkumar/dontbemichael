/**
 * Sends the open office's record to the developer's PostHog project
 * (docs/designs/which-businesses-run-the-office.md). Rules live in
 * src/shared/officeCount.ts; this file reads, times and sends.
 *
 *   start ─5 min─▶ check ─every 6 h─▶ check
 *   config saved (same office) ─▶ check
 *   check: said no to sharing? ─ yes ─▶ the anonymous count, once a week
 *            │ no                        { since, week } saved after a 2xx
 *          record? ─ no ─▶ nothing
 *            │ yes
 *          due? (fingerprint, ISO week) ─ no ─▶ nothing
 *            │ yes
 *          POST ─ 2xx ─▶ save { fingerprint, week }
 *            └─ fail ─▶ log fixed words, try at the next check
 *
 * No key (every build but a tagged release) means it never starts. The one
 * choice is the share box, in the countries that have it (shared/shareInfo.ts,
 * owner, 2026-12-26). No other switch, and DO_NOT_TRACK does not apply (owner
 * D2). Failure reports have their own sender and never read the box.
 */
import { randomUUID } from 'node:crypto';
import {
  COUNT_URL, anonymousEvent, countEvent, countFingerprint, countId, countRecord, isDue, isoWeek, monthOf, parseAnonymous, parseState,
  type AnonymousState, type CountSource, type CountState
} from '../shared/officeCount';
import { saidNo } from '../shared/shareInfo';

export const FIRST_CHECK_MS = 5 * 60_000;
export const CHECK_EVERY_MS = 6 * 3600_000;
export const REQUEST_TIMEOUT_MS = 10_000;

export interface OfficeCountDeps {
  key: string;
  /** The open office's settings, read fresh at each check. */
  readConfig: () => CountSource & { harnessHome?: string | null };
  /** The open office's own random id, or null when none is open. */
  officeId: () => string | null;
  /** Where this office keeps its state (officeDataPath('office-count.json')). */
  statePath: () => string;
  readFile: (path: string) => string | null;
  /** Writes the file, making its folder first. */
  writeFile: (path: string, data: string) => void;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number }>;
  now: () => number;
  /** One line in the office log, fixed words only. */
  log: (event: Record<string, unknown>) => void;
  timeout?: (ms: number) => AbortSignal | undefined;
  setTimeout?: (fn: () => void, ms: number) => { unref?: () => unknown };
  setInterval?: (fn: () => void, ms: number) => { unref?: () => unknown };
  clearTimer?: (t: unknown) => void;
}

export type CheckOutcome = 'off' | 'no-office' | 'no-name' | 'not-due' | 'sent' | 'failed' | 'stopped';

export function createOfficeCountSender(deps: OfficeCountDeps) {
  let inFlight: Promise<CheckOutcome> | null = null;
  let again = false;
  let stopped = false;
  let home: string | null | undefined;
  const timers: unknown[] = [];
  /** This week's id for the anonymous count, reused on every try: a new one
   *  after a lost answer would count the office twice. Never written down. */
  let anonymous: { week: string; id: string } | null = null;

  const note = (what: string, extra: Record<string, unknown> = {}): void => {
    try { deps.log({ kind: 'office-count', what, ...extra }); } catch { /* best-effort */ }
  };

  async function once(): Promise<CheckOutcome> {
    if (!deps.key) return 'off';
    if (stopped) return 'stopped';
    const officeId = deps.officeId();
    if (!officeId) return 'no-office';
    const config = deps.readConfig();
    const now = deps.now();
    const week = isoWeek(now);
    const path = deps.statePath();
    let raw: string | null = null;
    try { raw = deps.readFile(path); } catch { raw = null; }
    if (saidNo(config.companyProfile)) {
      const named = parseState(raw);
      const before = parseAnonymous(raw);
      // An office that agreed and took it back waits for the next week, and is
      // not a new one (owner D9).
      if ((named ?? before)?.week === week) return 'not-due';
      const since = before?.since ?? monthOf(now);
      if (anonymous?.week !== week) anonymous = { week, id: randomUUID() };
      return send(anonymousEvent(deps.key, anonymous.id, { since, week, first: !named && !before }), path, { since, week });
    }
    const record = countRecord(config);
    if (!record) return 'no-name';
    const fingerprint = countFingerprint(record);
    if (!isDue(parseState(raw), fingerprint, week)) return 'not-due';
    return send(countEvent(deps.key, countId(officeId), record, week), path, { fingerprint, week });
  }

  /** One request, and what to remember once PostHog has it. */
  async function send(body: Record<string, unknown>, path: string, state: CountState | AnonymousState): Promise<CheckOutcome> {
    let status = 0;
    try {
      const res = await deps.fetch(COUNT_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: deps.timeout?.(REQUEST_TIMEOUT_MS)
      });
      status = res.status;
    } catch (e) {
      note((e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError' ? 'timeout' : 'network');
      return 'failed';
    }
    if (status < 200 || status >= 300) {
      note(status === 401 || status === 403 ? 'key refused' : 'status', { status });
      return 'failed';
    }
    // A reset may have run while the request was out: write nothing then.
    if (stopped) return 'stopped';
    try {
      deps.writeFile(path, JSON.stringify(state));
    } catch {
      note('state not saved');
    }
    return 'sent';
  }

  /** One check at a time. A check asked for while one runs waits for it, then
   *  runs once more, so a record saved mid-send is still sent (eng Section 4). */
  function check(): Promise<CheckOutcome> {
    if (inFlight) {
      again = true;
      return inFlight;
    }
    inFlight = (async () => {
      let out: CheckOutcome;
      do {
        again = false;
        out = await once();
      } while (again && !stopped);
      return out;
    })().finally(() => { inFlight = null; });
    return inFlight;
  }

  return {
    check,
    /** Begins the checks for this process's office. */
    start(): void {
      if (!deps.key || stopped || timers.length) return;
      home = deps.readConfig().harnessHome;
      const st = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
      const si = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
      const a = st(() => { void check(); }, FIRST_CHECK_MS);
      const b = si(() => { void check(); }, CHECK_EVERY_MS);
      a.unref?.();
      b.unref?.();
      timers.push(a, b);
    },
    /** A saved setting. A business switch writes a new harnessHome and the app
     *  restarts at once, which would cut a send short: those writes are left to
     *  the relaunched app (outside voice 7). A first setup is not a switch: the
     *  app started with no home, setup names one and the app goes on, so that
     *  home becomes this process's and the new office is counted now. */
    configWritten(next: { harnessHome?: string | null }): void {
      if (!deps.key || stopped || !timers.length) return;
      if (!home && next.harnessHome) home = next.harnessHome;
      if (next.harnessHome !== home) return;
      void check();
    },
    /** Quit, switch or reset: no more checks, and no state write after this. */
    stop(): void {
      stopped = true;
      const clear = deps.clearTimer ?? ((t: unknown) => { clearTimeout(t as ReturnType<typeof setTimeout>); clearInterval(t as ReturnType<typeof setInterval>); });
      for (const t of timers.splice(0)) clear(t);
    }
  };
}
