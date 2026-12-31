/**
 * Circuit breaker: notices a team member going wrong while nobody watches.
 *
 * Always on, at fixed limits (owner, 2026-12-21: no settings, see
 * docs/designs/remove-breaker-settings.md). This module owns the POLICY only:
 * the trip conditions and the steer then constrain ladder. It has no side
 * effects: it reads signals and returns decisions; the caller (the beat in
 * index.ts) sends the messages and emits BreakerState on the separate
 * `control:breakerState` channel, which takes precedence over hook status.
 *
 * Inputs aggregate three sources:
 *   (a) usage samples via UsageProvider, for token velocity;
 *   (b) hook events (repeated identical tool calls, api_error storms), fed in by
 *       HookServer through recordToolUse/recordError;
 *   (c) file-mtime no-progress, passed per-agent by the beat as `progressing`
 *       (coordination files) and `lastWorkAt` (the agent's own workspace).
 *
 * Velocity is the DIFF of consecutive cumulative samples (Δoutput/Δt), never a
 * single sample treated as an increment.
 *
 * Safe by construction: steer first, one level per beat, a level back per
 * healthy beat, and it never ends a member: `constrained` is the top.
 */

import { createHash } from 'node:crypto';
import type { AgentUsageSample } from './usage';
import type { BreakerFacts } from '../shared/failureReport';

export type BreakerLevel = 'healthy' | 'steering' | 'constrained';

/** Emitted on control:breakerState (Seam 2). One per agent per beat so Oscar's
 *  dashboard/avatars stay live; `level` takes precedence over hook-derived status. */
export interface BreakerState {
  agentId: string;
  level: BreakerLevel;
  reason: string;
  ts: number;
}

/** What the beat should do this tick for one agent. `action` fires only when the
 *  level ESCALATES (so a durable steer message isn't re-sent every beat). */
export type BreakerAction = 'none' | 'steer' | 'constrain';

export interface BreakerDecision {
  state: BreakerState;
  action: BreakerAction;
  /** True when level changed since the previous beat (escalation OR recovery). */
  changed: boolean;
}

/** Per-agent input for one beat. */
export interface BreakerInput {
  agentId: string;
  /** Cumulative usage snapshot, or null when unknown (skips the velocity trips). */
  sample: AgentUsageSample | null;
  /** Did the agent make coordination progress recently (file-mtime signal)? */
  progressing: boolean;
  /** When the agent's own WORKING DIRECTORY last changed, or omitted when the
   *  caller cannot tell. Coordination and work are different things: an agent
   *  can spend twenty minutes editing files, running a build and committing
   *  without touching a single hive message, and `progressing` answers only
   *  the first question. Optional, so a caller with no workspace notion for an
   *  agent omits it and nothing about that agent changes. */
  lastWorkAt?: number;
}

const LEVELS: BreakerLevel[] = ['healthy', 'steering', 'constrained'];
const rank = (l: BreakerLevel): number => LEVELS.indexOf(l);
const actionFor = (l: BreakerLevel): BreakerAction =>
  l === 'steering' ? 'steer' : l === 'constrained' ? 'constrain' : 'none';

/** Consecutive identical tool calls (same name+input) before tripping. */
const REPEATED_TOOL_LIMIT = 8;
/** How close together those calls must be. The same call every few minutes is a
 *  member waiting for something, not a loop (issue 897: 8 calls over at least
 *  15 minutes held one back). */
const REPEATED_TOOL_WINDOW_MS = 10 * 60_000;
/** Consecutive api_errors before tripping. */
const ERROR_STORM_LIMIT = 5;
/** Output tokens a minute before tripping: a coarse backstop, deliberately high. */
const TOKEN_VELOCITY_PER_MIN = 60_000;

/** Safety cap on the PreCompact exemption: if PostCompact never arrives (crash,
 *  or a Claude build that doesn't emit it), the Δoutput trips re-arm on their own. */
const COMPACT_GRACE_MS = 5 * 60_000;
/** Trailing grace after PostCompact: the compaction burst lands in the NEXT
 *  beat's cumulative diff, so the exemption must outlive the compaction itself. */
const POST_COMPACT_GRACE_MS = 90_000;
/** How recent a DISTINCT tool call must be to count as progress for the
 *  no-progress arm. Mirrors the beat's file-mtime progress window (300s). */
const PROGRESS_TOOL_WINDOW_MS = 300_000;
/** Consecutive tripping beats the no-progress arm needs before it fires — a
 *  one-beat blip (inbox ack, statusline burst) never steers on its own. */
const NO_PROGRESS_BEATS = 2;
/** The beat runs every 30 s. A longer gap than three beats means the beats
 *  stopped: the Mac slept (it can wake for two seconds, run one beat and sleep
 *  again), or the app stalled. Beats either side of a gap are not consecutive,
 *  and every progress window expired in the sleep, so the no-progress run
 *  starts over (issue 674: a steer and a constrain 908 s apart, each in a dark
 *  wake, held a member back and reported a loop). */
const BEAT_GAP_MS = 90_000;
/** The loop check reads each string of a call's input only up to here (see
 *  toolKey). The hook program cuts a big save's input to the same length, so
 *  a trimmed call keys exactly as the whole one would. */
export const TOOL_KEY_STRING_CAP = 4096;

interface AgentBreakerState {
  level: BreakerLevel;
  reason: string;
  lastSample: AgentUsageSample | null;
  /** Consecutive identical tool calls (same name+input): when the last few ran,
   *  those in the window only, and how many the run has had in all. */
  repeatKey: string | null;
  repeatAt: number[];
  repeatCount: number;
  /** `repeatCount` when the run last tripped, 0 before that. The next level
   *  needs another of the same call: a member who stopped at the warning is not
   *  held back. A run that tripped lasts until a different call or a window
   *  with no call, so one at the window's edge is not warned over and over. */
  repeatTrippedAt: number;
  /** Consecutive api_error events with no intervening progress. */
  errorCount: number;
  /** The query_source of the last counted api_error (main loop, compaction, a
   *  subagent, a side call): only a success from the same source ends the run. */
  errorSource?: string;
  /** The error run, for a failure report (diagnosis): when it began, its last
   *  error, and the HTTP status of each error counted (the last 5). */
  errorRunStartedAt: number;
  lastErrorAt: number;
  errorCodes: number[];
  /** The last request that got through, from any part of the engine. */
  lastApiSuccessAt: number;
  /** Output tokens a minute, as last measured by the velocity trip. */
  lastVelocity: number;
  /** Δoutput-based trips are exempt until this instant (compaction in flight,
   *  set on PreCompact; PostCompact shortens it to a trailing grace). */
  compactingUntil: number;
  /** When the last DISTINCT (name+input) tool call ran. A varied tool stream is
   *  work — background workflows / interactive sessions whose output lands
   *  outside the hive files (git, Jira) must not read as "no progress". A true
   *  single-call loop never refreshes this; an alternating loop that would is
   *  still backstopped by the velocity trip. */
  lastDistinctToolAt: number;
  /** When a human last submitted a prompt to this agent (UserPromptSubmit).
   *  A live conversation is work that touches neither hive files nor tools —
   *  prose in, prose out — so the no-progress arm reads it via this third
   *  progress clock (#376). A clock, not an exemption: it expires on its own,
   *  and a runaway loop (one prompt, then many tool calls) never refreshes it. */
  lastUserPromptAt: number;
  /** Consecutive beats the no-progress condition held (debounce counter). */
  noProgressBeats: number;
  /** When this agent's last beat ran, 0 before its first (BEAT_GAP_MS). */
  lastBeatAt: number;
}

export class CircuitBreaker {
  private agents = new Map<string, AgentBreakerState>();

  private get(agentId: string): AgentBreakerState {
    let s = this.agents.get(agentId);
    if (!s) {
      s = {
        level: 'healthy', reason: '', lastSample: null, repeatKey: null, repeatAt: [], repeatCount: 0, repeatTrippedAt: 0,
        errorCount: 0, compactingUntil: 0, lastDistinctToolAt: 0, lastUserPromptAt: 0,
        noProgressBeats: 0, errorRunStartedAt: 0, lastErrorAt: 0, errorCodes: [], lastApiSuccessAt: 0,
        lastVelocity: 0, lastBeatAt: 0
      };
      this.agents.set(agentId, s);
    }
    return s;
  }

  /** Drop all state for an agent (call on archive/kill so it can't leak/zombie). */
  forget(agentId: string): void {
    this.agents.delete(agentId);
  }

  /** What the breaker knew when `arm` tripped for an agent, for its failure
   *  report (loopAgentContext turns it into closed fields). */
  diagnosis(agentId: string, arm: 'repeat' | 'error-storm' | 'velocity' | 'no-progress'): BreakerFacts {
    const s = this.get(agentId);
    const [limit, hits] =
      arm === 'repeat' ? [REPEATED_TOOL_LIMIT, s.repeatCount]
        : arm === 'error-storm' ? [ERROR_STORM_LIMIT, s.errorCount]
          : arm === 'velocity' ? [TOKEN_VELOCITY_PER_MIN, s.lastVelocity]
            : [NO_PROGRESS_BEATS, s.noProgressBeats];
    return {
      limit, hits, lastDistinctToolAt: s.lastDistinctToolAt,
      tool: s.repeatKey?.split(':')[0], errorCodes: [...s.errorCodes], errorRunStartedAt: s.errorRunStartedAt,
      lastErrorAt: s.lastErrorAt, lastApiSuccessAt: s.lastApiSuccessAt
    };
  }

  /** Current breaker level for an agent (for the live fleet snapshot). */
  levelFor(agentId: string): BreakerLevel {
    return this.agents.get(agentId)?.level ?? 'healthy';
  }

  // ── event-driven inputs (fed by HookServer) ──────────────────────────────

  /** A tool call ran. A NEW (name+input) key counts as forward progress (resets
   *  the repeat + error counters and stamps the distinct-tool clock the
   *  no-progress arm reads); the SAME key in a row is the loop signal. */
  recordToolUse(agentId: string, toolName: string | undefined, toolInput: unknown, now = Date.now()): void {
    const s = this.get(agentId);
    const key = this.toolKey(toolName, toolInput);
    if (key === s.repeatKey) {
      s.repeatCount += 1;
      s.repeatAt = [...s.repeatAt, now].slice(-REPEATED_TOOL_LIMIT);
    } else {
      s.repeatKey = key;
      s.repeatCount = 1;
      s.repeatAt = [now];
      s.repeatTrippedAt = 0;
      s.errorCount = 0; // a distinct tool call = progress; clear the error storm
      s.errorRunStartedAt = 0;
      s.errorCodes = [];
      s.lastDistinctToolAt = now;
    }
  }

  /** An api_error occurred (no forward progress). Claude Code logs one only
   *  after it gives up on a request. `querySource` is the record's
   *  query_source, kept so recordApiSuccess can tell which calls were failing.
   *  `statusCode` is the record's HTTP status, kept only for a failure report. */
  recordError(agentId: string, querySource?: string, statusCode?: number, now = Date.now()): void {
    const s = this.get(agentId);
    if (s.errorCount === 0) { s.errorRunStartedAt = now; s.errorCodes = []; }
    s.errorCount += 1;
    s.errorSource = querySource;
    s.lastErrorAt = now;
    if (typeof statusCode === 'number') s.errorCodes = [...s.errorCodes, statusCode].slice(-5);
  }

  /** The errors so far were the account refusing this agent's turn (the office
   *  stopped on it), not a storm of its own. */
  clearErrors(agentId: string): void {
    const s = this.get(agentId);
    s.errorCount = 0;
    s.errorSource = undefined;
    s.errorRunStartedAt = 0;
    s.errorCodes = [];
  }

  /** A request got through. A later api_request is how Claude Code's docs tell
   *  a recovered session from a stalled one (a request re-issued after a
   *  streaming failure starts `attempt` again at 1, so one turn can log several
   *  api_errors and then succeed). It ends the run only when it came from the
   *  same query_source as the errors: compaction, a subagent or a side call can
   *  succeed while the main loop keeps failing, and that must not hold the
   *  storm off for good. */
  recordApiSuccess(agentId: string, querySource?: string, now = Date.now()): void {
    const s = this.get(agentId);
    s.lastApiSuccessAt = now;
    if (s.errorCount > 0 && s.errorSource === querySource) this.clearErrors(agentId);
  }

  /** A human submitted a prompt to this agent (UserPromptSubmit hook). Stamps
   *  the conversation progress clock the no-progress arm reads (#376). */
  recordUserPrompt(agentId: string, now = Date.now()): void {
    this.get(agentId).lastUserPromptAt = now;
  }

  /** Compaction started (PreCompact hook). Exempt the Δoutput-based trips —
   *  compaction burns output tokens while touching no coordination file, which
   *  is exactly the false-positive shape of upstream issue #109 (the harness's
   *  own auto-compact mission tripping its own breaker on idle agents). */
  recordCompactStart(agentId: string, now = Date.now()): void {
    this.get(agentId).compactingUntil = now + COMPACT_GRACE_MS;
  }

  /** Compaction finished (PostCompact, or any SessionStart). Shortens the
   *  exemption to a trailing grace — the burst still lands in the next beat's
   *  cumulative diff. A no-op when no compaction is in flight, so a plain
   *  session start never grants an exemption. */
  recordCompactEnd(agentId: string, now = Date.now()): void {
    const s = this.get(agentId);
    if (s.compactingUntil > now) s.compactingUntil = now + POST_COMPACT_GRACE_MS;
  }

  private toolKey(toolName: string | undefined, toolInput: unknown): string {
    // Truncating replacer: a Write/Edit tool_input carries the whole file body
    // (up to MBs), and this runs synchronously inside the hook reply path on
    // EVERY PostToolUse — serializing it all only to keep a short key was a
    // multi-MB transient allocation per large write. Capping each string field
    // bounds the work.
    //
    // The key is a HASH of that capped serialization, not a slice of it (#377):
    // the old `inp.slice(0, 200)` collided on Bash commands sharing a long
    // identical preamble (absolute paths, a cd, an interpreter invocation) —
    // nine DIFFERENT measurements in a row read as nine identical calls and
    // constrained the agent. The per-string cap is 4096 so late-differing
    // inputs still reach the hash with something to distinguish; a cap of 250
    // would make two commands first differing at char 312 hash identically.
    // Genuinely identical calls still key identically, so every real loop
    // caught before is still caught.
    let inp = '';
    try {
      inp = JSON.stringify(toolInput, (_k, v) =>
        typeof v === 'string' && v.length > TOOL_KEY_STRING_CAP ? v.slice(0, TOOL_KEY_STRING_CAP) : v) ?? '';
    } catch { inp = String(toolInput); }
    return `${toolName ?? '?'}:${createHash('sha256').update(inp).digest('hex')}`;
  }

  // ── periodic evaluation (called by the heartbeat beat) ────────────────────

  /** Evaluate every agent for this beat and return a decision per agent. The
   *  caller emits each state (keeps the dashboard live) and enforces `action`
   *  when present. */
  tick(inputs: BreakerInput[], nowMs: number): BreakerDecision[] {
    const decisions: BreakerDecision[] = [];
    for (const input of inputs) {
      const s = this.get(input.agentId);
      if (s.lastBeatAt > 0 && nowMs - s.lastBeatAt > BEAT_GAP_MS) s.noProgressBeats = 0;
      s.lastBeatAt = nowMs;
      const trip = this.evaluate(input, s, nowMs);
      // remember the cumulative baseline for next beat's velocity diff
      if (input.sample) s.lastSample = input.sample;

      let target = s.level;
      if (trip.tripping) {
        target = LEVELS[Math.min(rank(s.level) + 1, LEVELS.length - 1)];
      } else if (trip.holding) {
        target = s.level; // the loop has paused, not ended: no level up or down
      } else {
        target = LEVELS[Math.max(rank(s.level) - 1, 0)]; // recover one level
      }
      const changed = target !== s.level;
      const escalated = rank(target) > rank(s.level);
      s.level = target;
      s.reason = trip.tripping ? trip.reason : (changed ? 'recovering: signals cleared' : s.reason);

      decisions.push({
        state: { agentId: input.agentId, level: target, reason: s.reason, ts: nowMs },
        action: escalated ? actionFor(target) : 'none',
        changed
      });
    }
    return decisions;
  }

  /** Pure trip evaluation for one agent given its signals + remembered baseline. */
  private evaluate(
    input: BreakerInput,
    s: AgentBreakerState,
    nowMs: number
  ): { tripping: boolean; reason: string; holding?: boolean } {
    // (b) repeated identical tool calls, close together. Each level needs a new
    // one, so the other checks still run while a loop has paused.
    s.repeatAt = s.repeatAt.filter((t) => nowMs - t < REPEATED_TOOL_WINDOW_MS);
    if (s.repeatAt.length === 0) s.repeatTrippedAt = 0;
    const looping = s.repeatTrippedAt > 0 || s.repeatAt.length >= REPEATED_TOOL_LIMIT;
    if (looping && s.repeatCount > s.repeatTrippedAt) {
      s.repeatTrippedAt = s.repeatCount;
      return { tripping: true, reason: `looping: ${s.repeatCount}× identical tool call (${s.repeatKey?.split(':')[0] ?? '?'})` };
    }
    // (b) api_error storm
    if (s.errorCount >= ERROR_STORM_LIMIT) {
      return { tripping: true, reason: `error storm: ${s.errorCount} consecutive api errors` };
    }
    // (a) token-velocity spike — diff cumulative output across consecutive beats.
    // Skipped entirely while a compaction is in flight (+ trailing grace): a
    // /compact burns output tokens with no coordination writes, which is the
    // false-positive shape of issue #109 — the auto-compact mission tripping
    // the breaker on idle agents.
    if (input.sample && s.lastSample && nowMs >= s.compactingUntil) {
      const dOut = input.sample.output - s.lastSample.output;
      const dMin = (input.sample.ts - s.lastSample.ts) / 60_000;
      if (dOut > 0 && dMin > 0) {
        const velocity = dOut / dMin;
        s.lastVelocity = velocity;
        // Signs the agent is working, each over the same window. A recent
        // DISTINCT tool call counts — background workflows and interactive
        // sessions do real work that never touches the hive files (a
        // single-call loop never refreshes that clock, and the loop arm above
        // still backstops). A recently changed working directory counts: the
        // paths behind `progressing` are the inbox, the outbox and memory.md,
        // none of them where work lands, so an agent that edits, builds and
        // commits would otherwise read as wedged. A recent HUMAN PROMPT counts
        // (#376, #425): a live conversation is prose in, prose out, and steering
        // into it delivers a breaker message while the operator is typing. A
        // runaway is one prompt then output with none of these, so each clock
        // goes stale exactly when it should.
        const toolActive = nowMs - s.lastDistinctToolAt < PROGRESS_TOOL_WINDOW_MS;
        const workActive = typeof input.lastWorkAt === 'number' && input.lastWorkAt > 0
          && nowMs - input.lastWorkAt < PROGRESS_TOOL_WINDOW_MS;
        const humanActive = nowMs - s.lastUserPromptAt < PROGRESS_TOOL_WINDOW_MS;
        const working = input.progressing || toolActive || workActive || humanActive;
        // Speed alone is no loop (#770). One conversation cannot write anywhere
        // near the limit; only work running side by side gets there, such as a
        // member reading several web pages at once (Claude reads each fetched
        // page with Haiku) or running helper agents. Research tripped it twice
        // that way, mid task, with tool calls minutes old. So the limit holds
        // back only a member burning output with no sign of work.
        if (velocity > TOKEN_VELOCITY_PER_MIN && !working) {
          return { tripping: true, reason: `token velocity ${Math.round(velocity)}/min > ${TOKEN_VELOCITY_PER_MIN}/min` };
        }
        // (c) no-progress: burning output tokens while not working, by the
        // same signs. Debounced: fires only after NO_PROGRESS_BEATS
        // consecutive beats, so a one-beat blip never steers.
        if (!working) {
          s.noProgressBeats += 1;
          if (s.noProgressBeats >= NO_PROGRESS_BEATS) {
            return { tripping: true, reason: 'no-progress: generating tokens without coordinating (stale log/files)' };
          }
        } else {
          s.noProgressBeats = 0;
        }
      } else {
        // An idle beat (no new output) ends the run too: the arm needs
        // CONSECUTIVE burning beats, so two lone bursts an hour apart never
        // add up to a steer.
        s.noProgressBeats = 0;
      }
    }
    return { tripping: false, reason: '', holding: looping };
  }
}

// ── what the beat sends ──────────────────────────────────────────────────────

/** One hive message the beat sends for a breaker decision, from 'breaker'. */
export interface BreakerMessage {
  to: string;
  act: 'request' | 'inform';
  subject: string;
  body: string;
}

/** A trip reason in plain words, for Michael. The raw reasons are written for
 *  the dashboard ("looping: 8× identical tool call (Bash)"); Michael gets what
 *  happened. An unknown reason passes through unchanged. */
export function plainBreakerReason(reason: string): string {
  let m: RegExpMatchArray | null;
  if ((m = reason.match(/^looping: (\d+)× identical tool call \((.*)\)$/))) return `it ran the same ${m[2]} step ${m[1]} times in a row`;
  if ((m = reason.match(/^error storm: (\d+) /))) return `it hit ${m[1]} errors in a row talking to the model`;
  if (reason.startsWith('token velocity')) return 'it was using tokens unusually fast';
  if (reason.startsWith('no-progress:')) return 'it kept working without moving its task forward';
  return reason;
}

/**
 * What one breaker decision sends. A steer and a constrain each tell the member
 * itself, as before. A constrain also tells Michael: the member was asked to
 * send him a plan, but a member that is truly stuck may never do it, and the
 * next step (split the task, hand it to someone else, ask the owner) is his to
 * choose. A steer does not tell him: it comes first, often clears on the next
 * healthy beat, and already asks the member to report; a constrain means it
 * tripped again after that. Decisions only carry an action when the level goes
 * UP, so a member that stays held back sends nothing more. Michael is never told
 * about himself.
 */
export function breakerMessages(d: BreakerDecision, name: string, godId: string): BreakerMessage[] {
  const id = d.state.agentId;
  const reason = d.state.reason;
  if (d.action === 'steer') {
    return [{ to: id, act: 'request', subject: 'Circuit breaker: steer',
      body: `The app noticed a problem with this task (${reason}). If you are repeating yourself or stuck, stop, and send Michael a short summary of what you tried and what you need.` }];
  }
  if (d.action !== 'constrain') return [];
  const out: BreakerMessage[] = [{ to: id, act: 'request', subject: 'Circuit breaker: constrain',
    body: `The app paused this task (${reason}). Before running more tools, send Michael a short plan of your next step and wait for his go ahead.` }];
  if (id !== godId) {
    out.push({ to: godId, act: 'inform', subject: `${name} is held back and needs your call`,
      body: `The app held ${name} (${id}) back because ${plainBreakerReason(reason)}. ${name} was asked to send you a plan and wait for your go ahead, but may be too stuck to do it. Choose the next step: split the task, hand it to another team member, or ask the owner.` });
  }
  return out;
}
