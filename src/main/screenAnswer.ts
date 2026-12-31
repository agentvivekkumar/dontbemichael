import type { ANSWER_REACHED, WAITING_SCREEN } from '../shared/failureReport';

/**
 * The answer a hidden Claude session is writing, read off its rendered screen
 * while it streams (owner, 2026-10-03: "Suggest me" sat on "Writing..." with no
 * sign of life). The transcript only gets the answer once it is complete, so
 * the screen is the only live source. This is a preview: the final text still
 * comes from the transcript. Pure: the lines come from a headless terminal.
 */

/** The marker Claude Code puts before an assistant message. */
export const ANSWER_MARK = '⏺';
/** A line that ends the message: the spinner and status lines (including
 *  "● high · /effort"), the prompt, a rule. */
const AFTER_ANSWER = /^\s*([✻✶✳✢✽·*●]\s|❯|─{3,}|⏵)/;

/**
 * The text after the last answer marker, up to the status line. The terminal
 * wraps long sentences short of its full width, so lines are joined back into
 * paragraphs; a blank line keeps the paragraph break. Empty while nothing is
 * written yet.
 */
export function screenAnswer(lines: string[]): string {
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].includes(ANSWER_MARK)) { start = i; break; }
  }
  if (start < 0) return '';
  const paragraphs: string[] = [];
  let current: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const raw = i === start ? lines[i].slice(lines[i].indexOf(ANSWER_MARK) + ANSWER_MARK.length) : lines[i];
    if (i > start && AFTER_ANSWER.test(raw)) break;
    const line = raw.trim();
    if (line) { current.push(line); continue; }
    if (current.length) { paragraphs.push(current.join(' ')); current = []; }
  }
  if (current.length) paragraphs.push(current.join(' '));
  return paragraphs.join('\n\n').trim();
}

/** Claude Code's spinner line while it thinks: "✻ Orchestrating… (12s · ↓ 31
 *  tokens · thinking)". It never shows the thinking itself (checked live with
 *  2.1.345, issue 804), only that it is thinking and for how long. */
const THINKING_LINE = /^\s*[✻✶✳✢✽·*]\s.*\((?:(\d+)m\s*)?(\d+)s\b[^)]*\bthinking\)\s*$/;

/** How many seconds Claude has been thinking, from its status line, or null
 *  when it is not thinking or has started its answer. */
export function screenThinking(lines: string[]): number | null {
  if (lines.some((l) => l.includes(ANSWER_MARK))) return null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = THINKING_LINE.exec(lines[i]);
    if (m) return Number(m[1] ?? 0) * 60 + Number(m[2]);
  }
  return null;
}

/** Claude Code's spinner line while it works: "✻ Orchestrating…". */
const WORKING_LINE = /^\s*[✻✶✳✢✽·*]\s.*…/;
/** The answer's mark where Claude Code draws ● instead (Windows, Linux), and
 *  not its status line, "● high · /effort". */
const OTHER_MARK = /^\s*●\s(?!.*\/effort)/;

/** How far the answer got on the rendered screen, for a timeout's failure report
 *  (issue 896). `typed` is what the app typed: the question shown back can hold
 *  the same marks. */
export function screenReached(lines: readonly string[], typed = ''): (typeof ANSWER_REACHED)[number] {
  const bare = (t: string): string => t.replace(/[^\p{L}\p{N}]/gu, '');
  const own = bare(typed);
  const theirs = lines.filter((l) => { const b = bare(l); return !b || !own.includes(b); });
  if (theirs.some((l) => l.includes(ANSWER_MARK) || OTHER_MARK.test(l))) return 'writing';
  return theirs.some((l) => WORKING_LINE.test(l)) ? 'working' : 'nothing';
}

/** What a session that never took its question shows, as one fixed word for a
 *  failure report (issue 873). `lines` are the rendered screen's, `typed` what
 *  the app typed: only text of ours in the box counts as the question, so the
 *  hint Claude shows in an empty box does not. */
export function waitingScreen(lines: readonly string[], typed: string): (typeof WAITING_SCREEN)[number] {
  const bare = (t: string): string => t.replace(/[^\p{L}\p{N}]/gu, '');
  const own = bare(typed);
  const ours = (t: string, least: number): boolean => { const b = bare(t).slice(0, 60); return b.length >= least && own.includes(b); };
  const shown = lines.map((l) => l.trim()).filter(Boolean);
  const rule = (l: string | undefined): boolean => /^\u2500{10}/.test(l ?? '');
  // The last box: a rule, what is in it, a rule.
  let top = shown.length - 3;
  while (top >= 0 && !(rule(shown[top]) && !rule(shown[top + 1]) && shown.slice(top + 2).some(rule))) top--;
  if (top >= 0) {
    const inBox = shown[top + 1].replace(/^\u276f\s*/, '');
    // A list to choose from is drawn with the same marks.
    if (/^\d+\./.test(inBox)) return 'unknown';
    if (/^\[Pasted text/.test(inBox) || ours(inBox, 4)) return 'typed';
    return shown[top + 1].startsWith('\u276f') ? 'empty-box' : 'unknown';
  }
  // No box yet: only Claude's name, or our own typing shown back.
  return shown.every((l) => ours(l, 1) || !bare(l) || /Claude\s?Code\s?v\d/.test(l)) ? 'starting' : 'unknown';
}
