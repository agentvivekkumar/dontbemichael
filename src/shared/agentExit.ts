/**
 * What a member's terminal said on its way out (owner, 2026-10-30): a first
 * time owner's Michael exited at once on an option his Claude Code did not
 * know, and nothing outside his Work tab said so. The line is shown on the
 * owner's own screen only; the failure report carries the closed cause alone.
 *
 * Plain TypeScript with no main or renderer imports, so the tests can run it.
 */

import { clipUnits } from './cutText';

/** Why an engine exited, as far as its last output tells. */
export const EXIT_CAUSES = ['unknown-option', 'signed-out', 'not-found', 'engine-crash', 'stopped', 'other'] as const;
export type ExitCause = (typeof EXIT_CAUSES)[number];

/** A member whose terminal ended by itself, until it starts again. */
export interface StoppedMember {
  agentId: string;
  isMichael: boolean;
  exitCode: number | null;
  signal: number | null;
  /** The line that says why, from its output; null when it printed nothing useful. */
  line: string | null;
  at: number;
}

/** Only the end of the tail: after a long session the rest is the member's
 *  own conversation, where any "error" or "can't" is business text. */
const LAST_LINES = 12;

/** Terminal output as plain lines: colour and cursor codes out. */
export function plainLines(tail: string | undefined): string[] {
  if (!tail) return [];
  return tail
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b[@-_]/g, '')
    .split(/\r?\n|\r/)
    // eslint-disable-next-line no-control-regex
    .map((l) => l.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim())
    .filter(Boolean);
}

const SAYS_WHY = /\b(error|unknown|not found|no such|failed|invalid|denied|cannot|can't|not logged in)\b/i;
/** Lines the app itself writes into a terminal, never the engine's reason. */
const OWN_LINE = /process exited/i;

/** The line that says why it stopped: the last one that reads like an error,
 *  else the last line it printed; at most 200 characters. */
export function exitLine(tail: string | undefined): string | null {
  const lines = plainLines(tail).filter((l) => !OWN_LINE.test(l)).slice(-LAST_LINES);
  const why = [...lines].reverse().find((l) => SAYS_WHY.test(l)) ?? lines[lines.length - 1];
  if (!why) return null;
  return why.length > 200 ? `${clipUnits(why, 199)}…` : why;
}

/** Claude's own goodbye when it shuts down cleanly. Claude Code may draw the
 *  words with cursor moves, so the spaces between them are not relied on. */
const GOODBYE = new RegExp([...'resumethissessionwith'].join('\\s*'), 'g');

/** The cause the words themselves name, else null. */
function namedCause(text: string): Exclude<ExitCause, 'stopped' | 'other'> | null {
  if (/unknown option|unknown argument|unrecognized option|unexpected argument/.test(text)) return 'unknown-option';
  if (/not logged in|please run \/login|invalid api key|authentication_error|oauth token has expired/.test(text)) return 'signed-out';
  if (/command not found|no such file or directory|enoent|is not recognized as an internal or external command/.test(text)) return 'not-found';
  // The engine itself crashed (#791): Bun, which builds the native Claude
  // binary, prints its panic banner and then ends with code 3 on Windows, so
  // the bare code could not tell a crash from a plain exit. Node's out of
  // memory death is the same kind. Only the banners' own words, never a
  // loose "crashed", which a member's last lines may say about anything.
  if (/bun has crashed|panic\((main thread|thread \d+)\)|bun\.report\/|javascript heap out of memory/.test(text)) return 'engine-crash';
  return null;
}

/** The closed cause a failure report may carry. */
export function exitCause(tail: string | undefined): ExitCause {
  const text = plainLines(tail).slice(-LAST_LINES).join('\n').toLowerCase();
  // Claude's goodbye: it was asked to stop (code 143 is SIGTERM) and shut down
  // cleanly, which is no crash (#771: a whole team stopped this way at once,
  // from outside the app). Where it sits decides: anything above the last
  // goodbye came from inside a session that then ended cleanly (a member's
  // build running out of memory, a missing file in its own tool), so only
  // what follows it can name another cause, such as a crash while shutting
  // down or a relaunch that failed.
  const goodbyes = [...text.matchAll(GOODBYE)];
  const last = goodbyes[goodbyes.length - 1];
  if (last?.index !== undefined) return namedCause(text.slice(last.index + last[0].length)) ?? 'stopped';
  return namedCause(text) ?? 'other';
}
