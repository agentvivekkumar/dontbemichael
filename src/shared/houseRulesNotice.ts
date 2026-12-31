/**
 * House rules reach a resumed conversation (owner, 2026-10-11).
 *
 * The rules ride in each agent's start instructions, but the app resumes every
 * agent's old conversation, and an agent follows its own recent example over a
 * quiet new line (seen live: Nick had rule 7 and still copied the Sources list
 * of the report he was asked to extend). So when the rules change, an agent
 * that resumes gets one inbox note quoting the new or reworded rules.
 *
 * The same for an agent's own start instructions (owner, 2026-12-31): Claude
 * Code saves the instructions inside the conversation and a resumed one goes on
 * with the saved copy, whatever it is started with. Pete was started with the
 * way to hand over a file and still answered "I attach no files" from the copy
 * of two days before. So a paragraph of them that is new or reworded is told in
 * the same note, and everyone gets it, Research included.
 *
 * Each rule is remembered by its wording, so rewording a rule counts as a
 * change. No electron / node imports: tests load it directly.
 */

export const HOUSE_RULES_CHANGED_SUBJECT = 'House rules changed';

/** The short key the rules were recorded by before 0.1.9 (FNV-1a, 32 bit,
 *  hex), read once so an upgrade does not retell every rule. */
function legacyKey(rule: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < rule.length; i++) {
    h ^= rule.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The numbered rules, without the "HOUSE RULES." heading line. */
export function houseRuleLines(rules: string): string[] {
  return rules.split('\n').filter((l) => /^\d+\.\s/.test(l));
}

/**
 * What to tell an agent as it starts. `seen` is the rules recorded at its
 * last start, or undefined when nothing was recorded. A fresh conversation reads the
 * rules in its instructions, so it gets no note; a resumed one with no record
 * gets every rule once, since its habits predate any record.
 */
export function houseRulesToTell(rules: string, seen: string[] | undefined, resumed: boolean): { tell: string[]; keys: string[] } {
  const lines = houseRuleLines(rules);
  if (!resumed) return { tell: [], keys: lines };
  if (!seen) return { tell: lines, keys: lines };
  const known = new Set(seen);
  return { tell: lines.filter((l) => !known.has(l) && !known.has(legacyKey(l))), keys: lines };
}

/** The paragraphs of an agent's own start instructions. */
export function instructionLines(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean);
}

/** Which of them to tell it: none in a fresh conversation, all of them once
 *  when nothing was recorded, else the new and reworded ones. */
export function instructionsToTell(text: string, seen: string[] | undefined, resumed: boolean): { tell: string[]; keys: string[] } {
  const keys = instructionLines(text);
  if (!resumed) return { tell: [], keys };
  const known = new Set(seen ?? []);
  return { tell: keys.filter((l) => !known.has(l)), keys };
}

const RULES_OPENING = 'Your house rules changed. These are new or reworded:';
const JOB_OPENING = 'Your own instructions changed. These parts are new or reworded, and replace what your earlier instructions say about the same thing:';

/** True for a note the app built below: its subject and its first line. */
export function isRulesNote(subject: unknown, body: unknown): boolean {
  return subject === HOUSE_RULES_CHANGED_SUBJECT && typeof body === 'string' && (body.startsWith(`${RULES_OPENING}\n`) || body.startsWith(`${JOB_OPENING}\n`));
}

export function houseRulesNoticeBody(tell: string[], job: string[] = []): string {
  return [
    ...(tell.length ? [RULES_OPENING, '', ...tell, ''] : []),
    ...(job.length ? [JOB_OPENING, '', ...job, ''] : []),
    'When a note in your memory says otherwise, correct that note.',
    'They apply from now on to everything you write, including a file you extend or update: rewrite its earlier parts that break them. Do not reply to this message.'
  ].join('\n');
}
