/**
 * The words agents get about the KPIs (docs/designs/role-kpis.md, behavior
 * changes B1 to B7): what a member sends, what Michael hands on, and the notes
 * the app writes itself. Pure.
 */
import { FACTS_MAX, KNOWN_KINDS, PARTS_MAX, type Work } from './kpiFacts';

const kindLines = (works?: readonly Work[]): string => Object.entries(KNOWN_KINDS)
  .filter(([, k]) => !works?.length || works.includes(k.work)).map(([name, k]) => `- "${name}" (${k.work}): ${k.is}`).join('\n');

const FACT_EXAMPLE = '{ "to": "kpi", "act": "inform", "subject": "one line", "body": "one line", "kpi": { "facts": [ { "id": "<the row\'s own lasting id in your record>", "kind": "quote", "on": "2026-12-10", "state": "open", "amount": 3400, "who": "Patel", "source": "told" } ] } }';
const READING_EXAMPLE = '{ "kind": "sale", "system": "<its name>", "from": "2026-12-01", "to": "2026-12-31", "amount": 41200, "count": 96, "parts": [ { "name": "City Hospital", "amount": 9300, "on": "2026-12-22", "every": 14 } ] }';

/** What a message that can't be read gets back. */
export const KPI_FORMAT = `Send it like this: ${FACT_EXAMPLE}. PROTOCOL.md, "KPIs", has the rest.`;

/** The part of PROTOCOL.md every agent can look up. */
export const KPI_PROTOCOL = `## KPIs
\`kpi\` is the app too. The owner sees how the business is doing on the KPIs tab, and the app counts everything there from small facts members send. Your own record stays the record: a fact is only one row of it, in a form the app can count. Never send a sum you worked out yourself. The app answers only when something could not be kept.

\`\`\`json
${FACT_EXAMPLE}
\`\`\`
- **Facts**, at most ${FACTS_MAX} in one message. \`id\`, \`kind\` and \`on\` (the day it happened or began) are always there. The rest only when you know it: \`state\` (open, done, won or lost), \`amount\` (a plain number), \`currency\` (three letters, only when it is not the business's own), \`count\`, \`who\` (a customer, supplier or person), \`what\` (a few words), \`why\`, \`due\`, \`end\` (the day it was finished). Days are written 2026-12-31. Never guess one: leave it out.
- **The same thing keeps the same \`id\`.** When it changes, send the whole fact again with that id and it takes the old one's place. \`"remove": ["<id>"]\` takes back one that was wrong.
- **\`source\`** is \`told\` (the owner said it, through Michael; when it was someone else, \`from\` is their name), \`work\` (your own work showed it) or \`system\` (read in a connected system, \`from\` is its name).
- **One thing can be more than one fact**, each with its own id: a job finished or an order is a \`sale\`, what is still owed on it an \`invoice\`, and the payment \`money in\`. Send only those your own record keeps: whoever handles sales sends the sale, whoever handles the money the invoice and the payment, and someone who does both sends them all.
- **Kinds the app knows** are below. For anything else worth following, such as cakes ordered, use your own short plain name, the same one every time. Give \`state\` only to what can end: someone on a list is not "open". Say for a \`lead\` what brought them in \`what\`, when your record has it.
${kindLines()}

**Readings** are for a connected system that keeps the records itself, such as the books or the till. Send what it adds up to, never its rows: \`"readings": [ ${READING_EXAMPLE} ]\`. \`parts\` holds at most ${PARTS_MAX} of the biggest; \`on\` is that one's latest day (not the last row's) and \`every\` its usual days between two. For a level on one day, such as cash in the bank, give \`on\`, \`value\` and \`unit\` (money, percent or number) in place of the span and the amount. Do not send facts for what you send as a reading.

**Notes** are what you learned from the facts, or one thing the owner could do about them: \`"notes": [ { "type": "learned", "title": "Four customers asked for recycled paper", "text": "You don't stock it.", "facts": ["<id>", "<id>"] } ]\`. \`type\` is learned or tip. Each rests on facts you already sent, by id. Only what this office's own facts show: no averages from elsewhere, no guess at a cause, no link, no target. Most weeks there is none.
`;

/** B1 and B7, in every member's instructions. */
export function kpiMemberRule(michael: string): string {
  return `KPIs: the owner sees how the business is doing on the KPIs tab, counted by the app from small facts you send. When you add or change a row in your own record that can be counted (something sold, quoted, owed, paid, asked, booked, due, broken or finished in your work, or anything else this business would want to follow), write your record first, then send that row (only what you keep, not what a teammate records) to "kpi": a message with "to": "kpi", "act": "inform" and "kpi": {"facts": [{"id": "<the row's lasting id>", "kind": "<sale, quote, invoice, request...>", "on": "<the day, like 2026-12-31>", ...what else you know}]}. PROTOCOL.md, "KPIs", has every field and kind: read it before your first one. Put several rows of one piece of work in one message. Send it again with the same id when the row changes. What the owner or someone who runs your area tells you happened is enough: write it in your record as told by them, and send it ("source": "told", and "from": their name when it was not the owner), even while you still have to check or match it. From a connected system that keeps the records itself, send only what it adds up to, as a "reading", never its rows. Leave out what you don't know and never guess: never ask the owner, ${michael} or a teammate for a fact only because a KPI is missing it. It needs no reply and no mention in your report.`;
}

/** B2 and B3, in Michael's. */
export const KPI_MICHAEL_RULE = 'KPIs: the owner sees how the business is doing on the KPIs tab, counted by the app from facts the team sends to "kpi". When the owner mentions something that happened in the business in passing (a sale, a payment, a new or lost customer, a job finished, a price that changed), hand it to the member whose role keeps that record as an "inform" in the owner\'s own words, with the day, even when the owner asked for nothing: they write it in their record and send the app the fact. When someone who works here and runs an area tells you such a fact about it, choose "work" for that message: the app hands it over in their words. Say to the owner in one short line that it is noted and by whom. When nobody\'s role covers a plain fact like that, or you work alone, keep it in your own notes and send it to "kpi" yourself (PROTOCOL.md, "KPIs", has the format), and neither raise a card nor suggest hiring for it: that is for work nobody covers, not for a fact. Never ask the owner, or anyone, for a fact only because a KPI is missing it: a gap shows on the tab. When the owner says a number there is wrong, tell the member that keeps it what is right; they correct their record and send it again.';

const HOW = (works: readonly Work[]): string => `The format is in PROTOCOL.md, "KPIs". The kinds that fit your work:\n${kindLines(works)}\nAnything else this business would want to follow is welcome under your own short plain name.`;

/** B5: once for each member, after the update that brings the tab. It carries
 *  the rule itself: a running member has its old instructions until it restarts. */
export function firstCatchUpNote(works: readonly Work[], michael: string): { subject: string; body: string } {
  return {
    subject: 'KPIs: send what you already have, once',
    body: [
      'The owner now has a KPIs tab that shows how the business is doing, counted by the app from small facts you send. So that it does not start empty, go once through the records you already keep in your folder and your memory, and send "kpi" the rows from the last 12 months that have a day: one fact for each, with the row\'s own lasting id. Rows that are still open count whatever their age.',
      HOW(works),
      `If a connected system keeps the records itself, send what it adds up to for each of the last 12 months as readings, never its rows. Leave out what you don't know: never guess a day or an amount, and never ask the owner, ${michael} or a teammate for one. At most ${FACTS_MAX} facts in a message. If you keep no such record, do nothing.`,
      'From now on, do the same for each row you add or change, as part of the work that changes it. This needs no reply.'
    ].join('\n\n')
  };
}

/** B4: once a week, for a member that keeps facts here. */
export function weeklyNote(works: readonly Work[], systems: readonly string[], michael: string, heard: string | null = null): { subject: string; body: string } {
  return {
    subject: 'KPIs: weekly update',
    body: [
      'The weekly update of the KPIs tab. The app still has everything you sent "kpi" before, so never send it all again: send only the rows of your own record that are new, changed or were left out' + (heard ? ` since ${heard}, the day it last heard from you` : ' since the last time') + ', with the same ids.',
      ...(systems.length ? [`Read ${systems.join(' and ')} again and send new readings for this month and the last one, totals only.`] : []),
      'Then look at your facts of the last weeks. If they show something new that the owner would want to know, send one learned note; if there is one thing the owner could do about it, one tip. Rest each on the facts behind it. Send none when there is nothing new: that is the usual answer.',
      HOW(works),
      `Ask nobody for anything: not the owner, ${michael} or a teammate. This needs no reply and no report.`
    ].join('\n\n')
  };
}
