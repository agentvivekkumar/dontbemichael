/**
 * Whether a terminal shows a question only a person can answer, read from its
 * text (docs/designs/remove-one-to-one.md, R4). Claude Code says so itself
 * with a Notification hook; an engine that does not is read here.
 */

/** Words of a question on screen. Shared with the window's status line. */
export const PROMPT_HINTS: readonly RegExp[] = [
  /Do you want to proceed/i,
  /❯\s*\d+\.\s*Yes/i,            // numbered approval menu, cursor on "1. Yes"
  /Yes, and don't ask again/i,
  /\(y\/n\)/i,
  /\[y\/n\]/i
];

/** A question counts only once nothing was printed for this long: a member
 *  that merely printed those words keeps printing, or finishes its turn. */
export const PROMPT_STILL_MS = 2 * 60_000;

/** `text` is terminal output with its escape codes removed. Only the end
 *  counts: a question further up was answered. */
export function asksAPerson(text: string): boolean {
  const end = text.slice(-400);
  return PROMPT_HINTS.some((re) => re.test(end));
}

/** A member on an engine that sends no notice of its questions, sitting on one.
 *  `text` is read only when everything else fits. */
export function leftOnPrompt(m: { running: boolean; reports: boolean; statusTicks: boolean; isMichael: boolean; hasOutput: boolean; lastOutputAt: number }, now: number, text: () => string): boolean {
  if (!m.running || !m.reports || m.statusTicks || m.isMichael || !m.hasOutput) return false;
  return now - m.lastOutputAt >= PROMPT_STILL_MS && asksAPerson(text());
}
