/**
 * The words agents get about the KPIs (docs/designs/role-kpis.md, behavior
 * changes B1 to B7): what a member sends, what Michael hands on, and the notes
 * the app writes itself. Pure.
 */
import { FACTS_MAX, KNOWN_KINDS, LEVELS, PARTS_MAX, WATCH_MAX, type Work } from './kpiFacts';
import type { Span } from './kpiPeriods';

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

**Readings** are for a connected system that keeps the records itself, such as the books or the till. Send what it adds up to, never its rows (only what is still open or lies ahead there may be a fact of its own, such as an email that waits for an answer or a meeting next week: who, a few words and the day, never the text): \`"readings": [ ${READING_EXAMPLE} ]\`. \`parts\` holds at most ${PARTS_MAX} of the biggest; \`on\` is that one's latest day (not the last row's) and \`every\` its usual days between two. For a level on one day, such as cash in the bank, give \`on\`, \`value\` and \`unit\` (money, percent or number) in place of the span and the amount; it needs no \`system\` when you or the owner counted it. Do not send facts for what you send as a reading. Send a total by the month, and for this month and the last one also by the week, Monday to Sunday and cut at the ends of the month (2026-12-01 to 2026-12-06, then 2026-12-07 to 2026-12-13), so the owner can see the weeks of a month. A week with nothing is sent too, as 0. \`parts\` belong to the month only.

**What you follow**: \`"watch": ["email", "meeting"]\`, at most ${WATCH_MAX} kinds, is the list of what is worth following in your work, from your own job. It takes the place of the one before. The owner sees which of them have nothing recorded yet.

**Notes** are what you learned from the facts, or one thing the owner could do about them: \`"notes": [ { "type": "learned", "title": "Four customers asked for recycled paper", "text": "You don't stock it.", "facts": ["<id>", "<id>"] } ]\`. \`type\` is learned or tip. Each rests on facts you already sent, by id. Only what this office's own facts show: no averages from elsewhere, no guess at a cause, no link, no target. Most weeks there is none.
`;

/** B1 and B7, in every member's instructions. */
export function kpiMemberRule(michael: string): string {
  return `KPIs: the owner sees how the business is doing on the KPIs tab, counted by the app from small facts you send. When you add or change a row in your own record that can be counted (something sold, quoted, owed, paid, asked, booked, due, broken or finished in your work, or anything else this business would want to follow), write your record first, then send that row (only what you keep, not what a teammate records) to "kpi": a message with "to": "kpi", "act": "inform" and "kpi": {"facts": [{"id": "<the row's lasting id>", "kind": "<sale, quote, invoice, request...>", "on": "<the day, like 2026-12-31>", ...what else you know}]}. PROTOCOL.md, "KPIs", has every field and kind: read it before your first one. Put several rows of one piece of work in one message. Send it again with the same id when the row changes. What the owner or someone who runs your area tells you happened is enough: write it in your record as told by them, and send it ("source": "told", and "from": their name when it was not the owner), even while you still have to check or match it. From a connected system that keeps the records itself, send only what it adds up to, as a "reading", never its rows. Leave out what you don't know and never guess: never ask the owner, ${michael} or a teammate for a fact only because a KPI is missing it. An email from a person that has to wait for your answer, and a meeting once it is set, are such rows too. It needs no reply and no mention in your report.`;
}

/** B2 and B3, in Michael's. */
export const KPI_MICHAEL_RULE = 'KPIs: the owner sees how the business is doing on the KPIs tab, counted by the app from facts the team sends to "kpi". When the owner mentions something that happened in the business in passing (a sale, a payment, a new or lost customer, a job finished, a price that changed), hand it to the member whose role keeps that record as an "inform" in the owner\'s own words, with the day, even when the owner asked for nothing: they write it in their record and send the app the fact. When someone who works here and runs an area tells you such a fact about it, choose "work" for that message: the app hands it over in their words. Say to the owner in one short line that it is noted and by whom. When nobody\'s role covers a plain fact like that, or you work alone, keep it in your own notes and send it to "kpi" yourself (PROTOCOL.md, "KPIs", has the format), and neither raise a card nor suggest hiring for it: that is for work nobody covers, not for a fact. Never ask the owner, or anyone, for a fact only because a KPI is missing it: a gap shows on the tab. When the owner says a number there is wrong, tell the member that keeps it what is right; they correct their record and send it again.';

const HOW = (works: readonly Work[]): string => {
  const levels = (works.length ? works : Object.keys(LEVELS) as Work[]).flatMap((x) => LEVELS[x] ?? []);
  return `The format is in PROTOCOL.md, "KPIs". What owners usually follow in work like yours, by kind:\n${kindLines(works)}${levels.length ? `\nLevels on one day, as a reading with "value", when you can know them: ${levels.join('; ')}.` : ''}\nThis list is a start, not a limit: anything else this business would want to follow is welcome under your own short plain name.`;
};

/** What the app holds as open, with its ids: a member that no longer remembers
 *  what it sent would send it under another one, or never close it. */
const stillOpen = (open: readonly string[] = []): string[] => (open.length ? [`Open or ahead at the app now, from you, by id:\n${open.map((x) => `- ${x}`).join('\n')}\nGo through them: send each that ended, was answered or changed again whole, with exactly this id, "state" and "end". Leave the ones that are still right.`] : []);

/** The weeks the owner sees in This month, each as a total of its own. */
const byWeek = (weeks: readonly Span[]): string => `each of these weeks, also when it is 0: ${weeks.map((s) => `${s.from} to ${s.to}`).join(', ')}. Give each week its own id, or none, and no "parts"; send the month with them, read on the same day`;

/** B5: once for each member, and again when the work it handles changes. The
 *  member decides from its own job what is worth following: no list the app
 *  carries knows every job. It carries the rule itself: a running member has
 *  its old instructions until it restarts. */
export function watchNote(works: readonly Work[], michael: string, o: { before?: boolean; changed?: boolean; open?: readonly string[]; weeks?: readonly Span[] } = {}): { subject: string; body: string } {
  return {
    subject: 'KPIs: what to follow in your work',
    body: [
      `The owner has a KPIs tab that shows how the business is doing, counted by the app from small facts you send "kpi". ${o.changed ? 'The work you handle has changed, so decide again' : 'Decide once'} what belongs there from your work, then send what already exists.${o.before ? ' The app still has everything you sent before: do not send that again. When a name in the list below fits what you sent under a name of your own, use the listed one from now on and move the old ones to it, in the same message: "rename": { "from": "<your name>", "to": "<the listed name>" }.' : ''}`,
      '1. Decide. Go by your own job description and by what you really do here, not by your title. Which three to six things would the owner ask you about to know whether your part is going well and what may be slipping? Start with what your job exists to bring about: how much of it was done, and how it went (what was published, sold, solved, put right, delivered). Then what waits too long, what is coming up, what was won or lost and what goes wrong. Steps on the way there say little. Take what fits this business from the list below, leave out what does not, and add what is missing. Tell the app in the same message, by kind: "watch": ["<kind>", "<kind>"]. The owner sees which of them have nothing recorded yet, so name only what you have a way to see and will keep up.',
      HOW(works),
      `2. Find the facts, for the last 12 months. Look in the records you keep in your folder and your memory, and just as much in what you work in every day: the mailbox, the calendar, a connected system you may use. That they live there and you keep no list of your own is no reason to send nothing. At most ${FACTS_MAX} facts in a message.\n- From your own record: one fact for each row that has a day, with the row's own lasting id. Rows that are still open count whatever their age. A folder of dated files is a record too, such as a report for each check or a file for each article. Open every one of them, the oldest as well as the newest, and send what each says happened: a file name only says that there is a file. With many files, search all of them at once for the lines that matter, then read what you are not sure of.\n- This is asked once and the owner sees the result as the whole year, so take the turns it needs. Before you send, count: how many files or rows are there, how many have a fact, and why does each of the others have none?\n- From a mailbox, a calendar or a system, what is still open or lies ahead: one fact each (an email that waits for an answer, a meeting next week).\n- From the same places, what is past: one entry in "readings" for each month, only how many or how much, such as { "kind": "meeting", "system": "calendar", "from": "2026-11-01", "to": "2026-11-30", "count": 4 }.${o.weeks?.length ? ` And one for ${byWeek(o.weeks)}.` : ''}`,
      ...stillOpen(o.open),
      `Leave out what you don't know: never guess a day or an amount, and never ask the owner, ${michael} or a teammate for one. Leave a teammate's work to them. When nothing in your work is worth following, send "watch": [] and nothing else.`,
      'From now on, do the same for each of these that is new or changes, as part of the work that changes it, and note in your memory what you follow. This needs no reply.'
    ].join('\n\n')
  };
}

/** B5: once, after the first answer. An agent asked for a year of records tends
 *  to open the newest and count the rest by their names. It sees what arrived,
 *  by month, and says when it is whole; until then the page says it is not. */
export function lookAgainNote(works: readonly Work[], got: readonly string[], watch: readonly string[], sent: readonly string[] = [], own: readonly string[] = []): { subject: string; body: string } {
  return {
    subject: 'KPIs: is everything in?',
    body: [
      `The app took what you sent. Before the owner relies on it as the whole of the last 12 months, compare it with your record. The app has from you, as entries by month:\n${got.length ? got.map((x) => `- ${x}`).join('\n') : '- nothing yet'}`,
      'For each month, look at the files, rows, emails or entries that your record really has. Where there are more than the app has, or a month says 0 although you worked then, open every file of that month and read it, one month after the other, and send what is missing. A file name is not enough: what was found, put right, published or solved stands inside. Send again, with the same id, what you now see is wrong: something counted as open that has long ended, or as done that never happened.',
      ...(own.length ? [`You named ${own.map((x) => `"${x}"`).join(' and ')} yourself. When a kind in the list below can hold the same, move it there now with "rename": { "from": "<your name>", "to": "<the listed name>" }, and follow only the listed one: one thing that happened is one entry of one kind, never counted under two names.`] : []),
      ...(sent.length ? [`What the app has, by id. Never send one of these again under another id. When one thing is in this list twice, take one out: "remove": ["<id>"].\n${sent.map((x) => `- ${x}`).join('\n')}`] : []),
      `You follow: ${watch.join(', ')}. When something in this list is also your work and the owner would want to see it, follow it too and send what exists:\n${kindLines(works)}`,
      'Then look at all of it once, as the owner would. If something stands out that they would want to know, send one learned note, and when they could do something about it, a tip too: the one step to take, in their words ("Send the May offer again: it brought the most orders"). Rest each on the facts or readings behind it, by id. Only what these numbers show, never a guess at the cause. When nothing stands out, send none.',
      'When all of it is in, send "watch" once more, the whole list, also when nothing was missing: that tells the app your numbers are complete. Ask nobody for anything. This needs no other reply.'
    ].join('\n\n')
  };
}

/** B4: once a week, for a member that keeps or follows something here. */
export function weeklyNote(works: readonly Work[], systems: readonly string[], michael: string, heard: string | null = null, watch: readonly string[] = [], open: readonly string[] = [], answeredTo: string | null = null, weeks: readonly Span[] = []): { subject: string; body: string } {
  return {
    subject: 'KPIs: weekly update',
    body: [
      'The weekly update of the KPIs tab. The app still has everything you sent "kpi" before, so never send it all again: send only what is new, changed or was left out' + (heard ? ` since ${heard}, the day it last heard from you` : ' since the last time') + ', with the same ids.',
      ...(watch.length ? [`You follow: ${watch.join(', ')}. Look at each one where its facts are, your own record, the mailbox, the calendar or a connected system: close what is no longer open, and add what opened or lies ahead. When one of them no longer fits your work, or something in the list below that you do is missing from it, send the whole "watch" list again, and for one that is new also what already exists of the last 12 months.`] : []),
      ...stillOpen(open),
      ...(answeredTo ? [`The app has the answered emails, as counts, up to ${answeredTo}. Send the ones answered after that day only, and never the earlier ones again. One you sent by name, such as an open one you close now, is already counted: leave it out of the counts.`] : []),
      ...(systems.length ? [`Read ${systems.join(' and ')} again and send new readings, totals only: for this month and the last one${weeks.length ? `, and for ${byWeek(weeks)}` : ''}.`] : []),
      'Then look at your facts of the last weeks. If they show something new that the owner would want to know, send one learned note; if there is one thing the owner could do about it, one tip. Rest each on the facts behind it. Send none when there is nothing new: that is the usual answer.',
      HOW(works),
      `Ask nobody for anything: not the owner, ${michael} or a teammate. This needs no reply and no report.`
    ].join('\n\n')
  };
}
