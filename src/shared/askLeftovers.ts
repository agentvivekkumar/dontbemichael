/**
 * Nothing the owner left open is ever just left (docs/designs/ask-me-leftovers.md,
 * owner 2026-11-05), and only the owner puts it off (owner 2026-12-24,
 * docs/designs/skipped-questions-come-back.md). A question the owner skipped,
 * or answered "Not yet", is a leftover with a recorded decision on the answered
 * question. A skipped one is asked again at once: "now" counts once the new
 * question is really there, and "later", "settled" and "dropped" only with the
 * owner's own words. The app never asks or moves a card itself; it lists every
 * leftover whose decision does not count to Michael until it has one that does,
 * and tells him when a later one comes due.
 */

import { cardText, isAnswered, isReport, isWithdrawn, ownerWordsOf, readAskShape, type AskOption } from './askMeRouting';
import { isNextAt } from './cardGuards';
import type { StuckCard } from './ownerRequests';

export const LEFTOVER_DECISIONS = ['dropped', 'settled', 'now', 'later'] as const;
export type LeftoverDecision = (typeof LEFTOVER_DECISIONS)[number];

/** One decision, as Michael records it on the answered question. `question`
 *  is the question's number on the card as the owner sees it: 1 for a single
 *  question, else its place among several. */
export interface LeftoverRecord {
  question: number; decision: LeftoverDecision; why: string; at?: string;
  /** The owner's own words the decision rests on, copied. */
  said?: string;
  /** The owner's message to Michael that holds them, when not this answer. */
  message?: string;
  /** Another card: where it was asked again, or where the owner said it. */
  card?: string;
}

/** A "Not yet" option: marked `later`, or labelled so, for asks already on the board. */
export function isLaterOption(o: Pick<AskOption, 'label' | 'later'> | undefined): boolean {
  return !!o && (o.later === true || /^not yet\b/i.test(o.label.trim()));
}

type Entry = {
  q?: unknown; a?: unknown; options?: unknown; parts?: unknown; picked?: unknown; partAnswers?: unknown;
  answeredAt?: unknown; kind?: unknown; leftovers?: unknown;
};

/**
 * The questions of an answered ask the owner did not settle, by their number
 * on the card. A single question is a leftover only when its pick was a Not
 * yet; one of several also when it was left unanswered.
 */
export function leftoversOf(e: Entry | null | undefined): number[] {
  if (!e || typeof e.a !== 'string' || !e.a.trim() || typeof e.answeredAt !== 'string') return [];
  if (e.kind === 'report' || e.kind === 'foundation') return [];
  const shape = readAskShape(e);
  if (shape.kind === 'choice') {
    const picked = typeof e.picked === 'number' && Number.isInteger(e.picked) ? shape.options[e.picked] : undefined;
    return isLaterOption(picked) ? [1] : [];
  }
  // An answer to several questions records each one; without that record
  // (an answer from before it was kept) nothing can be told apart.
  if (shape.kind !== 'parts' || !Array.isArray(e.partAnswers)) return [];
  const answers = e.partAnswers as unknown[];
  const out: number[] = [];
  shape.parts.forEach((p, i) => {
    const a = answers[i];
    if (typeof a !== 'string' || !a.trim()) { out.push(i + 1); return; }
    if (p.options?.some((o) => isLaterOption(o) && (a === o.label || a.startsWith(`${o.label} (`)))) out.push(i + 1);
  });
  return out;
}

/** The decisions recorded on an answered question that the app can act on:
 *  a known decision, a reason, and for "later" a time it can read. */
export function decisionsOf(e: Entry | null | undefined): Map<number, LeftoverRecord> {
  const out = new Map<number, LeftoverRecord>();
  if (!e || !Array.isArray(e.leftovers)) return out;
  for (const raw of e.leftovers as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as { question?: unknown; decision?: unknown; why?: unknown; at?: unknown; said?: unknown; message?: unknown; card?: unknown };
    if (typeof r.question !== 'number' || !Number.isInteger(r.question) || r.question < 1) continue;
    // The last record for a question wins. One the app can't read clears the
    // earlier one, so the question is listed instead of keeping a decision
    // Michael meant to change.
    out.delete(r.question);
    if (!LEFTOVER_DECISIONS.includes(r.decision as LeftoverDecision)) continue;
    if (typeof r.why !== 'string' || !r.why.trim()) continue;
    if (r.decision === 'later' && !isNextAt(r.at)) continue;
    out.set(r.question, {
      question: r.question, decision: r.decision as LeftoverDecision, why: r.why.trim(),
      ...(r.decision === 'later' ? { at: r.at as string } : {}),
      ...(typeof r.said === 'string' ? { said: r.said } : {}),
      ...(typeof r.message === 'string' ? { message: r.message } : {}),
      ...(typeof r.card === 'string' ? { card: r.card } : {})
    });
  }
  return out;
}

type Card = { id?: unknown; title?: unknown; assignee?: unknown; status?: unknown; humanQA?: unknown; closedBy?: unknown; closedAt?: unknown };

/** What the check on decisions reads. */
export interface LeftoverRule {
  /** When this office first ran with the check: a decision on an older answer
   *  stands as it was made, except a "later" still ahead. */
  since: number;
  now: number;
  /** The text of a message the owner sent Michael, by its id, or null. */
  ownerMessage: (id: string) => string | null;
}

const evened = (s: string): string => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim()
  .replace(/^["'.,;:!?\s]+|["'.,;:!?\s]+$/g, '').toLowerCase();

/** Whether `said` is in the owner's words. One word counts only as a whole
 *  answer or note ("Later"), since any word can be found somewhere. */
function quoted(said: string | undefined, words: readonly string[]): boolean {
  const q = evened(said ?? '');
  if (!q) return false;
  return words.some((w) => { const t = evened(w); return t === q || (q.includes(' ') && ` ${t} `.includes(q)); });
}

const entriesOf = (c: Card): Entry[] => (Array.isArray(c.humanQA) ? (c.humanQA as unknown[]).filter((x): x is Entry => !!x && typeof x === 'object') : []);

/** Whether an entry is a question the owner sees or has dealt with. One an
 *  agent withdrew is not; one that left because the owner closed the card, or
 *  deleted the member who asked it, is. */
function isAsked(x: Entry & { dismissedBy?: unknown }): boolean {
  if (typeof x.q !== 'string' || isReport(x) || x.kind === 'foundation') return false;
  return !isWithdrawn(x) || x.dismissedBy === 'card-closed' || x.dismissedBy === 'member-deleted';
}

/** Whether a question marked "now" was really asked again: a newer entry on
 *  the card, by its place in the list (agents write "askedAt" by hand, often
 *  wrong), or one on the card the decision names. */
function askedAgain(card: Card, e: Entry, r: LeftoverRecord, cards: readonly Card[]): boolean {
  if (r.card && r.card !== card.id) {
    return cards.some((c) => c?.id === r.card && entriesOf(c).some((x) => isAsked(x) && (!isAnswered(x) || String(x.answeredAt ?? '') > String(e.answeredAt))));
  }
  const all = entriesOf(card);
  return all.slice(all.indexOf(e) + 1).some(isAsked);
}

/** Whether the owner's own words are behind a decision. */
function ownerSaidIt(e: Entry, r: LeftoverRecord, cards: readonly Card[], rule: LeftoverRule): boolean {
  if (quoted(r.said, ownerWordsOf(e))) return true;
  if (!evened(r.said ?? '')) return false;
  if (r.message) { const t = rule.ownerMessage(r.message); if (t && quoted(r.said, [t])) return true; }
  return !!r.card && cards.some((c) => c?.id === r.card && entriesOf(c).some((x) => isAnswered(x) && quoted(r.said, ownerWordsOf(x))));
}

/** Why a leftover is still open, '' when nothing was decided, or null when its
 *  decision counts. */
function openReason(card: Card, e: Entry, n: number, r: LeftoverRecord | undefined, cards: readonly Card[], rule: LeftoverRule): string | null {
  if (!r) return '';
  const old = !(Date.parse(String(e.answeredAt)) >= rule.since);
  // Answered with a pick means "Not yet": the owner asked for the wait.
  const skipped = readAskShape(e).kind === 'parts' && !(Array.isArray(e.partAnswers) && typeof e.partAnswers[n - 1] === 'string' && (e.partAnswers[n - 1] as string).trim());
  if (r.decision === 'later') {
    if (Date.parse(r.at ?? '') <= rule.now) return old ? null : 'its time has come, ask it now';
    return !skipped || ownerSaidIt(e, r, cards, rule) ? null : 'put off without the owner\'s words in "said"';
  }
  if (old) return null;
  if (r.decision === 'now') return askedAgain(card, e, r, cards) ? null : 'marked "now", but no new question is there; if you asked it on another card, name that card in "card"';
  return ownerSaidIt(e, r, cards, rule) ? null : `${r.decision} without the owner's words in "said"`;
}

/**
 * Cards whose answered questions hold leftovers still open, for Michael's list
 * each turn: with no decision, or one that does not count. Only answers since
 * `sinceMs` count, so the answers given before leftovers existed are not
 * brought back. A card the owner closed after answering is settled.
 */
export function leftoversToDecide(cards: readonly Card[], sinceMs: number, rule: LeftoverRule): StuckCard[] {
  const out: StuckCard[] = [];
  for (const c of cards) {
    if (!c || typeof c.id !== 'string' || !Array.isArray(c.humanQA)) continue;
    const open: string[] = [];
    for (const e of entriesOf(c)) {
      if (typeof e.answeredAt !== 'string' || !(Date.parse(e.answeredAt) >= sinceMs)) continue;
      if (c.closedBy === 'owner' && typeof c.closedAt === 'string' && c.closedAt >= e.answeredAt) continue;
      const decided = decisionsOf(e);
      const byReason = new Map<string, number[]>();
      for (const n of leftoversOf(e)) {
        const why = openReason(c, e, n, decided.get(n), cards, rule);
        if (why !== null) byReason.set(why, [...(byReason.get(why) ?? []), n]);
      }
      for (const [why, left] of byReason) open.push(`question${left.length === 1 ? '' : 's'} ${left.join(', ')} of the answer at ${e.answeredAt}${why ? ` (${why})` : ''}`);
    }
    if (!open.length) continue;
    out.push({
      id: c.id,
      title: (typeof c.title === 'string' && c.title.trim()) || c.id,
      ...(typeof c.assignee === 'string' && c.assignee ? { assignee: c.assignee } : {}),
      issue: 'leftovers',
      leftovers: open.join('; ')
    });
  }
  return out;
}

/** A "later" leftover whose time has come. */
export interface DueLeftover { key: string; taskId: string; title: string; question: number; q: string; why: string; at: string; done: boolean }

/** The question's own words: the part's for one of several, else the ask's. */
function questionText(e: Entry, n: number): string {
  const shape = readAskShape(e);
  if (shape.kind === 'parts') return shape.parts[n - 1]?.q ?? '';
  return typeof e.q === 'string' ? e.q : '';
}

/**
 * Every "later" leftover whose time has come, on any card, a Done card
 * included, that Michael was not told about yet. The key holds the time, so a
 * revised time is a new reminder.
 */
export function dueLeftovers(cards: readonly Card[], now: number, told: ReadonlySet<string>): DueLeftover[] {
  const out: DueLeftover[] = [];
  for (const c of cards) {
    if (!c || typeof c.id !== 'string' || !Array.isArray(c.humanQA)) continue;
    (c.humanQA as Entry[]).forEach((e, index) => {
      for (const r of decisionsOf(e).values()) {
        if (r.decision !== 'later' || !r.at || Date.parse(r.at) > now) continue;
        const key = `${c.id}|${index}|${r.question}|${r.at}`;
        if (told.has(key)) continue;
        out.push({ key, taskId: c.id as string, title: (typeof c.title === 'string' && c.title.trim()) || (c.id as string), question: r.question, q: questionText(e, r.question), why: r.why, at: r.at, done: c.status === 'done' });
      }
    });
  }
  return out;
}

/** The note Michael gets when a later leftover comes due. */
export function leftoverDueNote(d: DueLeftover): { subject: string; body: string } {
  return {
    subject: `Leftover question due: card ${cardText(d.taskId, 60)}`,
    body: `A question the owner did not settle on card ${cardText(d.taskId, 60)} ("${cardText(d.title)}") was kept for ${d.at}, and that time has come. The question: "${cardText(d.q, 400)}". Why it was kept for later: ${cardText(d.why, 300)}. Ask it again now, ${d.done
      // A Done card stays done (the board guard puts it back), so the question goes on a new card.
      ? 'on a new card, since that card is done (a "blocked" card holding the ask, assigned to the team member who asked it; give the new card\'s id in "card")'
      : 'on the same card (move the card to "blocked" with the ask)'}, reworded to what the office knows now, and record "now" for it on that answered question. Put it off again, drop it or settle it only when the owner has said so since, with their words in "said" and the id of the message that holds them in "message".`
  };
}
