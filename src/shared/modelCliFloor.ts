/**
 * Claude models that need a minimum Claude Code version, and what to run instead
 * on an older one.
 *
 * Opus 5.6 and Sonnet 5.6 need Claude Code 2.1.354 or later (checked
 * 2026-12-21), Opus 5.5 2.1.280, Sonnet 5.5 2.1.284, Haiku 5.5 2.1.293 and
 * Fable 5.2 2.1.321 (Anthropic's model-config docs and the Claude Code
 * changelog, checked 2026-12-08 when those three joined the catalog). An
 * older CLI rejects the id (or, for the 5.6 models, runs it with a 200k window), and for Michael that is an office whose manager never
 * starts. The app installs the latest Claude Code on a new Mac, but an owner who
 * already had it may be behind, so every spawn checks: a model this CLI is too
 * old for is swapped for its fallback, and the swap is logged.
 *
 * Pure, so the renderer and tests share it with main.
 */
import { isNewer } from './updateState';

export interface CliFloor {
  /** Oldest Claude Code version that can run the model. */
  min: string;
  /** What runs instead on an older CLI: the model before it. It can have a
   *  floor of its own, which modelForCli checks next. */
  fallback: string;
}

export const CLAUDE_MODEL_CLI_FLOOR: Readonly<Record<string, CliFloor>> = {
  'claude-opus-5-6': { min: '2.1.354', fallback: 'claude-opus-5-5' },
  'claude-opus-5-6[1m]': { min: '2.1.354', fallback: 'claude-opus-5-5' },
  'claude-sonnet-5-6': { min: '2.1.354', fallback: 'claude-sonnet-5-5' },
  'claude-opus-5-5': { min: '2.1.280', fallback: 'claude-opus-5' },
  'claude-opus-5-5[1m]': { min: '2.1.280', fallback: 'claude-opus-5' },
  'claude-sonnet-5-5': { min: '2.1.284', fallback: 'claude-sonnet-5' },
  'claude-haiku-5-5': { min: '2.1.293', fallback: 'claude-haiku-4-5-20251001' },
  'claude-fable-5-2': { min: '2.1.321', fallback: 'claude-fable-5-1' }
};

export interface ModelForCli {
  model: string;
  /** Set when the requested model was swapped for its fallback. */
  downgraded?: { from: string; need: string; have: string };
}

/**
 * The model to actually launch with, given the installed Claude Code version.
 * An unknown version (the probe failed) keeps the requested model: the check is
 * a safety net, and guessing "too old" would quietly take Opus 5.6 away from
 * owners whose CLI is fine. The swap follows the chain until a model this CLI
 * runs (Opus 5.6, 5.5, 5): one step could land on another it refuses. The CLI still reports a bad id itself.
 */
export function modelForCli(model: string, cliVersion: string | null): ModelForCli {
  const first = CLAUDE_MODEL_CLI_FLOOR[model];
  if (!first || !cliVersion || !/\d+\.\d+\.\d+/.test(cliVersion)) return { model };
  let runs = model;
  const seen = new Set<string>();
  for (let floor: CliFloor | undefined = first; floor && !seen.has(runs) && isNewer(floor.min, cliVersion); floor = CLAUDE_MODEL_CLI_FLOOR[runs]) {
    seen.add(runs);
    runs = floor.fallback;
  }
  return runs === model ? { model } : { model: runs, downgraded: { from: model, need: first.min, have: cliVersion } };
}

/**
 * Hook events the app registers that an older Claude Code does not know, with
 * the first version that takes each. An older one refuses the WHOLE settings
 * file over a name it does not know: a Settings Error prompt, then no hooks, no
 * sandbox and no deny rules, or an agent that never starts (owner, 2026-10-30).
 * A hook new enough to be missing from a CLI still in use belongs in this list
 * (claude-hook-floor.test.cjs fails until it is).
 *
 * Newer ones still stop on a Settings Warning prompt until someone answers it.
 * PostToolBatch is in no changelog, so its floor is from the releases
 * themselves: 2.1.117 lacks it, 2.1.118 has it. The other two are from the
 * changelog.
 */
export const CLAUDE_HOOK_CLI_FLOOR: Readonly<Record<string, string>> = {
  PostCompact: '2.1.76',
  StopFailure: '2.1.78',
  PostToolBatch: '2.1.118',
  // The version the hold and allow answers were checked on, live
  // (docs/designs/member-asks-to-run.md): an older CLI asks in the terminal
  // as before.
  PermissionRequest: '2.1.353'
};

/** The first Claude Code known to take `permissions.blockWritesOutsideWorkingDirectories`
 *  (2.1.309 lacks it, 2.1.317 has it). An unknown key stops a start on a
 *  Settings Warning, so an older or unread version goes without it and the
 *  app's own folder rule holds the file tools alone. */
export const WRITE_BLOCK_CLI_FLOOR = '2.1.317';

/** The first Claude Code whose hooks take `onFailure: "block"`: a check that is
 *  cut off (the computer slept) refuses the step instead of letting it run
 *  (docs/designs/plain-member-asks.md, P6). An older one stops on a key it
 *  doesn't know, so it goes without. */
export const HOOK_BLOCK_CLI_FLOOR = '2.1.295';

/** Whether this Claude Code can refuse a step whose check never answered. */
export function takesHookBlock(cliVersion: string | null | undefined): boolean {
  return atLeast(cliVersion, HOOK_BLOCK_CLI_FLOOR);
}

function atLeast(cliVersion: string | null | undefined, floor: string): boolean {
  const have = cliVersion && /\d+\.\d+\.\d+/.test(cliVersion) ? cliVersion : null;
  return !!have && !isNewer(floor, have);
}

/** Whether this Claude Code takes the setting that keeps file tools to the
 *  agent's own folders. */
export function takesWriteBlock(cliVersion: string | null | undefined): boolean {
  return atLeast(cliVersion, WRITE_BLOCK_CLI_FLOOR);
}

/** The hooks this Claude Code takes, the rest left out. A version nobody could
 *  read leaves out every hook with a floor: a missing hook costs far less than
 *  a refused file. */
export function hooksForCli<T>(hooks: Record<string, T>, cliVersion: string | null | undefined): Record<string, T> {
  const have = cliVersion && /\d+\.\d+\.\d+/.test(cliVersion) ? cliVersion : null;
  return Object.fromEntries(Object.entries(hooks).filter(([event]) => {
    const min = CLAUDE_HOOK_CLI_FLOOR[event];
    return !min || (!!have && !isNewer(min, have));
  }));
}

/** The long options `claude --help` lists ("--remote-control-session-name-prefix <prefix>"). */
export function parseCliFlags(help: string): Set<string> {
  return new Set([...help.matchAll(/(?:^|[\s,])(--[a-zA-Z][a-zA-Z0-9-]*)/g)].map((m) => m[1]));
}

/** Pull `2.1.280` out of `claude --version` output ("2.1.280 (Claude Code)"). */
export function parseCliVersion(output: string): string | null {
  const m = /(\d+\.\d+\.\d+)/.exec(output);
  return m ? m[1] : null;
}
