/**
 * Where an owner's Ask me answer goes (owner, 2026-09-25). Ask me is how the
 * office reaches the owner when it can't decide or do something itself.
 * The owner only talks to Michael (owner, 2026-10-04): the answer goes to him
 * as a request to route the follow-up, and into the memory notes of the agent
 * that raised it. When Michael raised it himself (a job no one fits, a
 * technical failure), both are Michael.
 */

import { clipUnits } from './cutText';

export const MICHAEL_ID = 'god';

/**
 * The agent that raised a question: its recorded `raisedBy`, else the card's
 * assignee, else Michael. Only an agent this office knows counts, so a stale
 * or mistyped id falls through instead of sending the answer nowhere.
 */
export function raiserOf(
  entry: { raisedBy?: string },
  task: { assignee?: string },
  knownIds: ReadonlySet<string>
): string {
  for (const id of [entry.raisedBy, task.assignee]) {
    if (id && (id === MICHAEL_ID || knownIds.has(id))) return id;
  }
  return MICHAEL_ID;
}

/** The conversation an owner's answer opens with Michael for a card, so his
 *  reply (in_reply_to) and the card can always be matched up. */
export function cardConversation(taskId: string): string {
  return `card:${taskId}`;
}

/** The card a conversation is about, if it is one opened by cardConversation. */
export function cardOfConversation(conversation: string | undefined): string | undefined {
  return conversation?.startsWith('card:') ? conversation.slice(5) || undefined : undefined;
}

/** One message an answer sends. */
export interface AnswerMessage {
  to: string;
  act: 'request' | 'inform';
  subject: string;
  body: string;
  conversation?: string;
  requires_reply?: boolean;
}

/** Card text an agent wrote, as one short line: it goes into messages that
 *  come from the owner and into Michael's context, so it can never pass for a
 *  new line of instructions. */
export function cardText(s: string | undefined, max = 120): string {
  // C1 controls fold too (a NEL reads as a new line), and format characters
  // such as a right to left override are dropped, as in toolLine.
  const one = (s ?? '').replace(/\p{Cf}+/gu, '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return one.length > max ? `${clipUnits(one, max - 1)}…` : one;
}

/** What Michael does with the questions an answer left open, in his request. */
const ASK_SKIPPED_AGAIN = 'Ask the owner any question left unanswered again now, on this card (on a new card when this one is done), as a new entry after the answered one, reworded if the answer changes it, with "Not yet" ("later": true) among its options when it is a choice. Keep the card "blocked" while it is open, and hand the answered part on at once. Never put a question off, drop it or settle it yourself: only the owner\'s own words do that. Record each on the answered question, in its "leftovers" list: {"question": <its number, 1 for a single question>, "decision": "now" | "later" | "settled" | "dropped", "why": "<a short reason>", "said": "<those words, copied; not for one you asked again>", "message": "<the id of the owner\'s message that holds them, when they are not in this answer>", "card": "<the other card\'s id, when you asked it again or they said it there>", "at": "<ISO date and time with its offset, for later>"}. "Not yet" comes back later, at a time you choose.';

/** Most of a question kept in Michael's request; the card has all of it. */
const QUESTION_MAX = 2000;

/**
 * The messages an answer sends (docs/designs/card-lifecycle.md): one, a REQUEST
 * to Michael about the card, so the answer is his open work until he closes it
 * with done; it used to be an inform, a note he could read and set aside, and
 * answered cards stalled in Blocked (owner, 2026-10-02). The team member who
 * raised the question used to get the answer straight from the owner too; now
 * Michael routes the follow-up, to them or someone else (owner, 2026-10-04:
 * the owner only talks to Michael).
 */
export function answerMessages(p: {
  raiser: string;
  raiserName: string;
  taskId: string;
  title: string;
  q: string;
  a: string;
  /** When the owner answered; named on the last line (answeredAtOf). */
  answeredAt?: string;
}): AnswerMessage[] {
  const title = cardText(p.title);
  // The card id comes from the ledger agents write, so it is cleaned like the title.
  const id = cardText(p.taskId, 60);
  // The question is the raiser's text, so it is folded to one labelled line
  // like the title. The answer is the owner's own words and stays as written.
  const qa = [`Q (as written on the card): ${cardText(p.q, QUESTION_MAX)}`, `A: ${p.a}`];
  const forMichael: AnswerMessage = {
    to: MICHAEL_ID,
    act: 'request',
    requires_reply: true,
    conversation: cardConversation(p.taskId),
    subject: `OWNER ANSWER on card ${id}: ${title}`.slice(0, 200),
    body: [
      p.raiser === MICHAEL_ID
        ? `The owner answered the question you raised on card ${id} ("${title}"):`
        : `The owner answered the question ${p.raiserName} raised on card ${id} ("${title}"):`,
      ...qa,
      p.raiser === MICHAEL_ID
        ? 'It is on the card and in your memory notes.'
        : `It is in ${p.raiserName}'s memory notes.`,
      'Route the follow-up: hand the card to the same team member or another, or ask the owner again. Then close this request with a "done" reply (in_reply_to this message). It stays open until you do.',
      // The owner may skip any question of an ask; it comes straight back, and
      // only the owner puts it off (owner, 2026-12-24,
      // docs/designs/skipped-questions-come-back.md).
      p.raiser === MICHAEL_ID
        ? `Check each question of the ask against the answer. ${ASK_SKIPPED_AGAIN}`
        : `Check each question of the ask against the answer. ${ASK_SKIPPED_AGAIN} Then tell ${p.raiserName} what the owner answered and what you asked again.`,
      ...(p.answeredAt ? [`Answered at ${p.answeredAt}.`] : [])
    ].join('\n')
  };
  return [forMichael];
}

/** The last line of an answer's request to Michael: which answer it carries,
 *  so the launch catch-up matches each request to its own answer. */
const ANSWERED_AT_LINE = /\nAnswered at (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\.$/;

/** The answer time a request to Michael names, if it names one. */
export function answeredAtOf(body: unknown): string | undefined {
  return typeof body === 'string' ? ANSWERED_AT_LINE.exec(body)?.[1] : undefined;
}

/**
 * An open ask stays open until the owner answers it or Michael withdraws it
 * ("dismissedAt"), whatever the card's status and however many asks follow it
 * (owner, 2026-10-04: an open question must never vanish). It used to be only
 * the card's newest ask, so a second, different question on a card silently
 * withdrew the first, and a card moved out of Blocked hid its ask; replaying
 * the ledger found six questions lost that way.
 */
export interface AskEntry { q?: unknown; a?: unknown; dismissedAt?: unknown; kind?: unknown }

/** A report Michael put on Ask me (docs/designs/michael-replies.md, 14A): an
 *  outcome to read, not a question. It never turns the pill coral, never needs
 *  the card Blocked, and "Got it" clears it. */
export const isReport = (e: AskEntry | null | undefined): boolean => !!e && e.kind === 'report';

/** Whether an ask carries a real answer or a real withdrawal: text, never a
 *  blank or a stray value, so a worker writing " " into tasks.json cannot hide
 *  a question from the owner (Codex adversarial review, 2026-10-05). */
const filled = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
export const isAnswered = (e: AskEntry | null | undefined): boolean => !!e && filled(e.a);
export const isWithdrawn = (e: AskEntry | null | undefined): boolean => !!e && filled(e.dismissedAt);

/** Indexes of a card's open entries of one kind (asks or reports), oldest first. */
function openIndexes(qa: readonly (AskEntry | null | undefined)[] | undefined, reports: boolean): number[] {
  if (!Array.isArray(qa)) return [];
  const out: number[] = [];
  qa.forEach((e, i) => { if (e && typeof e.q === 'string' && isReport(e) === reports && !isAnswered(e) && !isWithdrawn(e)) out.push(i); });
  return out;
}

/** Indexes of the card's open asks, oldest first. Reports are not asks. */
export function openAskIndexes(qa: readonly (AskEntry | null | undefined)[] | undefined): number[] {
  return openIndexes(qa, false);
}

/** Indexes of the card's open reports (not yet read with "Got it" or answered). */
export function openReportIndexes(qa: readonly (AskEntry | null | undefined)[] | undefined): number[] {
  return openIndexes(qa, true);
}

/** The renderer's humanQA merged onto the card's list on disk. The renderer
 *  can only add an answer: the list stays the disk's, entry for entry, and a
 *  slot takes the renderer's "a" and "answeredAt" only while the question is
 *  the same and still open on disk. Its list is a few seconds old, so a
 *  withdrawal (dismissedAt) Michael wrote since, a slot whose question changed
 *  and an entry added on disk all stand (pre-landing review, 2026-10-05).
 *  `only`: the one slot being answered; no other slot takes an answer, so a
 *  stale answer in the list never lands on a question asked again since.
 *  `added`: the slots that took an answer. */
export function mergeHumanQA(onDisk: unknown[], incoming: unknown[], only?: number): { humanQA: unknown[]; added: number[] } {
  const added: number[] = [];
  const humanQA = onDisk.map((d, i) => {
    if (only !== undefined && i !== only) return d;
    const e = incoming[i];
    if (!d || typeof d !== 'object' || !e || typeof e !== 'object') return d;
    const disk = d as AskEntry;
    const next = e as AskEntry & { answeredAt?: unknown };
    if (typeof disk.q !== 'string' || disk.q !== next.q || isAnswered(disk) || isWithdrawn(disk)) return d;
    if (typeof next.a !== 'string' || !next.a.trim()) return d;
    added.push(i);
    // Which option and which parts ride along only with the owner's own answer,
    // so text an agent wrote into an open ask never counts (eng review R2).
    const extra = answerDetail(d as AskEntry & AskShapeFields, next as { picked?: unknown; partAnswers?: unknown });
    // Drop any the agent left on the open ask, so only the owner's own survive.
    const { picked: _p, partAnswers: _pa, ...base } = d as AskEntry & { picked?: unknown; partAnswers?: unknown };
    return { ...base, a: next.a, ...(typeof next.answeredAt === 'string' ? { answeredAt: next.answeredAt } : {}), ...extra };
  });
  return { humanQA, added };
}

/* ───────────────── Options and several questions (ask-me-options.md) ───────────────── */

/** One option Michael wrote on an ask. `note` is set on an option that needs
 *  the owner's own words ("Change it, show me again"): a short question the box
 *  asks once it is picked, and Reply waits for an answer to it. */
export interface AskOption {
  label: string; recommended?: boolean; note?: string;
  /** A "Not yet": picking it leaves the question to come back (askLeftovers.ts). */
  later?: boolean;
}

/** How much of an option's question the box shows. */
const OPTION_NOTE_MAX = 120;
/** One question of an ask with several; it may carry its own options (a mixed ask). */
export interface AskPart { q: string; options?: AskOption[] }
/** The fields that give an ask its shape. An entry has one or the other. */
export interface AskShapeFields { options?: unknown; parts?: unknown }

/** What the card shows for an ask: a choice, several questions, or today's
 *  plain card. Michael writes these fields by hand, so anything the app can't
 *  read falls back to the plain card; there are no count or length limits
 *  (owner, eng review D2). */
export type AskShape =
  | { kind: 'plain' }
  | { kind: 'choice'; options: AskOption[] }
  | { kind: 'parts'; parts: AskPart[] };

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

function readOptions(v: unknown): AskOption[] | null {
  if (!Array.isArray(v) || !v.length) return null;
  const out: AskOption[] = [];
  for (const o of v) {
    const label = o && typeof o === 'object' ? text((o as { label?: unknown }).label) : null;
    if (!label) return null;
    const note = text((o as { note?: unknown }).note)?.replace(/\s+/g, ' ').slice(0, OPTION_NOTE_MAX);
    out.push({ label, ...((o as { recommended?: unknown }).recommended === true ? { recommended: true } : {}), ...(note ? { note } : {}), ...((o as { later?: unknown }).later === true ? { later: true } : {}) });
  }
  return out;
}

export function readAskShape(entry: AskShapeFields | null | undefined): AskShape {
  if (!entry) return { kind: 'plain' };
  const hasOptions = entry.options !== undefined;
  const hasParts = entry.parts !== undefined;
  if (hasOptions === hasParts) return { kind: 'plain' };
  if (hasOptions) {
    const options = readOptions(entry.options);
    return options ? { kind: 'choice', options } : { kind: 'plain' };
  }
  if (!Array.isArray(entry.parts) || !entry.parts.length) return { kind: 'plain' };
  const parts: AskPart[] = [];
  for (const raw of entry.parts) {
    const q = raw && typeof raw === 'object' ? text((raw as { q?: unknown }).q) : null;
    if (!q) return { kind: 'plain' };
    const opts = (raw as { options?: unknown }).options;
    if (opts === undefined) { parts.push({ q }); continue; }
    const options = readOptions(opts);
    if (!options) return { kind: 'plain' };
    parts.push({ q, options });
  }
  return { kind: 'parts', parts };
}

/** The owner's answer to one question of several: a chip, typed text, or both. */
export interface PartAnswer { chip?: number; text?: string }

/** One part's answer as words, or null when it was left unanswered. */
export function partAnswerText(part: AskPart, ans: PartAnswer | undefined): string | null {
  const chip = ans?.chip !== undefined ? part.options?.[ans.chip]?.label : undefined;
  const typed = ans?.text?.trim() ?? '';
  if (chip) return typed ? `${chip} (${typed})` : chip;
  return typed || null;
}

/**
 * The owner's answer in words (decision 5A): the option's own words, never a
 * bare number, so Michael, memory notes and Task detail read it on their own.
 * Several questions name the ones left unanswered, which Michael asks again
 * (docs/designs/skipped-questions-come-back.md). Empty when there is nothing to send.
 */
export function labeledAnswer(shape: AskShape, d: { pick?: number; note?: string; parts?: (PartAnswer | undefined)[] }): string {
  const note = d.note?.trim() ?? '';
  if (shape.kind === 'choice') {
    const label = d.pick !== undefined ? shape.options[d.pick]?.label : undefined;
    if (!label) return note;
    return note ? `Picked: ${label}. Note: ${note}` : `Picked: ${label}`;
  }
  if (shape.kind === 'parts') {
    const lines: string[] = [];
    const missing: number[] = [];
    shape.parts.forEach((part, i) => {
      const a = partAnswerText(part, d.parts?.[i]);
      if (a) lines.push(`${i + 1}: ${a}`); else missing.push(i + 1);
    });
    if (!lines.length && !note) return '';
    if (missing.length) lines.push(`Not answered: ${missing.join(', ')}`);
    if (note) lines.push(`Also: ${note}`);
    return lines.join('. ');
  }
  return note;
}

/**
 * The owner's own words in an answer: each pick and typed text, and the note,
 * without what labeledAnswer adds ("Not answered: 1, 3", "Also:", the numbers).
 * An agent's quote of the owner is looked up in these (askLeftovers.ts).
 */
export function ownerWordsOf(e: AskShapeFields & { a?: unknown; picked?: unknown; partAnswers?: unknown }): string[] {
  if (typeof e.a !== 'string') return [];
  const a = (e.a.split(/(?:^|\n\n)Attached files:\n/)[0] ?? '').trim();
  const shape = readAskShape(e);
  // What the app wrote before the note, rebuilt from what it recorded.
  let words: string[] = [];
  let head = '';
  if (shape.kind === 'choice' && typeof e.picked === 'number') {
    const label = shape.options[e.picked]?.label;
    if (label) { words = [label]; head = `Picked: ${label}`; }
  } else if (shape.kind === 'parts' && Array.isArray(e.partAnswers)) {
    const answers = shape.parts.map((_, i) => { const x = (e.partAnswers as unknown[])[i]; return typeof x === 'string' && x.trim() ? x : null; });
    words = answers.filter((x): x is string => x !== null);
    const missing = answers.flatMap((x, i) => (x === null ? [i + 1] : []));
    head = [...answers.flatMap((x, i) => (x === null ? [] : [`${i + 1}: ${x}`])), ...(missing.length ? [`Not answered: ${missing.join(', ')}`] : [])].join('. ');
  }
  if (!head) return a ? [a] : [];
  const note = a.startsWith(head) ? a.slice(head.length).replace(/^\.\s*(?:Also|Note):\s*/, '').trim() : '';
  return note ? [...words, note] : words;
}

/** The ask as plain text for Michael and memory notes: the question, then its
 *  options or numbered questions, since those no longer sit in the text. */
export function askAsText(q: string, shape: AskShape): string {
  if (shape.kind === 'choice') {
    return [q, ...shape.options.map((o, i) => `${i + 1}. ${o.label}${o.recommended ? ' (recommended)' : ''}`)].join('\n');
  }
  if (shape.kind === 'parts') {
    return [q, ...shape.parts.map((p, i) => `${i + 1}. ${p.q}${p.options ? ` (${p.options.map((o) => o.label).join(' / ')})` : ''}`)].join('\n');
  }
  return q;
}

/** The picked option and each part's answer, kept on the entry beside its
 *  answer, only when they fit the ask on disk. */
function answerDetail(disk: AskShapeFields, incoming: { picked?: unknown; partAnswers?: unknown }): { picked?: number; partAnswers?: (string | null)[] } {
  const shape = readAskShape(disk);
  const out: { picked?: number; partAnswers?: (string | null)[] } = {};
  if (shape.kind === 'choice' && Number.isInteger(incoming.picked) && (incoming.picked as number) >= 0 && (incoming.picked as number) < shape.options.length) {
    out.picked = incoming.picked as number;
  }
  if (shape.kind === 'parts' && Array.isArray(incoming.partAnswers) && incoming.partAnswers.length === shape.parts.length
    && incoming.partAnswers.every((x) => x === null || typeof x === 'string')) {
    out.partAnswers = incoming.partAnswers as (string | null)[];
  }
  return out;
}

/**
 * A job change ask (docs/designs/job-change-after-assignment.md): after the
 * owner gives a member standing work, Michael raises one so the member's job
 * says so. The card shows the change worked into the member's own job; the
 * owner uses it or not. These checks decide which asks become that card; any
 * other is shown as an ordinary question and Michael is told why, once.
 */
export const JOB_CHANGE_DUTY_MIN = 10;
export const JOB_CHANGE_DUTY_MAX = 600;

export interface JobChangeAsk { member: string; duty: string }
export interface JobChangeMember { id: string; name?: string; isGod?: boolean; isAssistant?: boolean }
export type JobChangeProblem = 'unknown-member' | 'lead' | 'duty-short' | 'duty-long' | 'names-someone' | 'second-ask';

/** The member and duty of a job change ask, or null for any other entry. */
export function jobChangeAsk(e: { kind?: unknown; member?: unknown; duty?: unknown } | null | undefined): JobChangeAsk | null {
  if (!e || e.kind !== 'job-change' || typeof e.member !== 'string' || typeof e.duty !== 'string') return null;
  return { member: e.member.trim(), duty: e.duty.trim() };
}

const escapeName = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Why an ask cannot be drawn as a job change card, or null when it can.
 *  `team` is the members on the floor now (an archived one is not there). */
export function jobChangeProblem(ask: JobChangeAsk, team: readonly JobChangeMember[]): JobChangeProblem | null {
  const member = team.find((m) => m.id === ask.member);
  if (!member) return 'unknown-member';
  if (member.isGod || member.isAssistant) return 'lead';
  if (ask.duty.length < JOB_CHANGE_DUTY_MIN) return 'duty-short';
  if (ask.duty.length > JOB_CHANGE_DUTY_MAX) return 'duty-long';
  // Jobs name roles, never teammates: a name goes stale on a rename. The
  // manager's name is how jobs say who to tell, so it may stay (plan, The ask).
  for (const m of team) {
    if (m.isGod) continue;
    const name = m.name?.trim();
    if (name && name.length >= 3 && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeName(name)}($|[^\\p{L}\\p{N}])`, 'u').test(ask.duty)) return 'names-someone';
  }
  return null;
}

/** The open job change asks split into cards (the oldest valid one per
 *  member) and the rest, which are shown as ordinary questions with why. */
export function sortJobChangeAsks<R extends { ask: { kind?: unknown; member?: unknown; duty?: unknown; askedAt?: unknown } }>(
  rows: readonly R[],
  team: readonly JobChangeMember[]
): { cards: R[]; questions: Array<{ row: R; reason: JobChangeProblem }> } {
  const at = (r: R): number => (typeof r.ask.askedAt === 'string' ? Date.parse(r.ask.askedAt) : NaN) || 0;
  const cards: R[] = [];
  const questions: Array<{ row: R; reason: JobChangeProblem }> = [];
  const taken = new Set<string>();
  for (const row of [...rows].sort((a, b) => at(a) - at(b))) {
    const ask = jobChangeAsk(row.ask);
    if (!ask) continue;
    const problem = jobChangeProblem(ask, team) ?? (taken.has(ask.member) ? 'second-ask' : null);
    if (problem) { questions.push({ row, reason: problem }); continue; }
    taken.add(ask.member);
    cards.push(row);
  }
  return { cards, questions };
}

const JOB_CHANGE_WHY: Record<JobChangeProblem, (name: string) => string> = {
  'unknown-member': () => 'its "member" is not anyone on the team now',
  lead: () => 'job change asks are for team members, never for you or your assistant',
  'duty-short': () => `its "duty" is shorter than ${JOB_CHANGE_DUTY_MIN} characters`,
  'duty-long': () => `its "duty" is longer than ${JOB_CHANGE_DUTY_MAX} characters`,
  'names-someone': () => 'its "duty" names a teammate; jobs name roles, never teammates',
  'second-ask': (name) => `${name} already has an open job change ask; add this duty to that one`
};

/** Notes for Michael about job change asks shown as ordinary questions, one
 *  per ask (`told` holds the keys already sent), oldest first. */
export function jobChangeAskNotes(
  cards: ReadonlyArray<{ id?: unknown; title?: unknown; humanQA?: unknown }>,
  team: readonly JobChangeMember[],
  told: ReadonlySet<string>
): Array<{ key: string; taskId: string; reason: JobChangeProblem; subject: string; body: string }> {
  const rows: Array<{ key: string; taskId: string; title: string; ask: Record<string, unknown> }> = [];
  for (const c of cards) {
    if (!c || typeof c.id !== 'string' || !Array.isArray(c.humanQA)) continue;
    const qa = c.humanQA as (AskEntry | null | undefined)[];
    for (const i of openAskIndexes(qa)) rows.push({ key: `${c.id}#${i}`, taskId: c.id, title: typeof c.title === 'string' ? c.title : c.id, ask: qa[i] as Record<string, unknown> });
  }
  return sortJobChangeAsks(rows, team).questions
    .filter((q) => !told.has(q.row.key))
    .map(({ row, reason }) => {
      const member = jobChangeAsk(row.ask)?.member ?? '';
      const name = team.find((m) => m.id === member)?.name ?? member;
      return {
        key: row.key,
        taskId: row.taskId,
        reason,
        subject: `Job change ask shown as a question: ${cardText(row.title)}`,
        body: `Your job change ask on "${cardText(row.title)}" can't be shown as a job change card: ${JOB_CHANGE_WHY[reason](name)}. The owner sees it as an ordinary question. Withdraw it and raise it again the way When no one fits says, or leave it if the owner's answer to the question is enough.`
      };
    });
}
