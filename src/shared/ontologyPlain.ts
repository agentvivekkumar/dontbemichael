/**
 * How a dictionary entry shows on the owner's easy screens
 * (docs/designs/dictionary-screen.md, section 6): a short line, a topic, the
 * situation it decides and a yes or no question. The approved words are what
 * the team follows; these only show them, so they are never in the copy agents
 * read and changing them makes no new version.
 *
 *   a new entry's card ─► Michael writes them on the draft ─► the owner approves both
 *   an approved entry without them ─► Michael writes them ─► plainDraft
 *     ─► the owner checks them all in one pass ─► plain
 * No electron or node imports.
 */
import { itemLine, line, type ApprovedItem, type OntologyFields, type OntologyKind } from './ontology';

export const PLAIN_TOPICS = ['inbox', 'money', 'customers', 'work', 'public', 'hiring', 'safety', 'other'] as const;
export type PlainTopic = typeof PLAIN_TOPICS[number];
export const PLAIN_STANCES = ['ask', 'never', 'always'] as const;
/** ask: the team asks the owner first. */
export type PlainStance = typeof PLAIN_STANCES[number];

export interface EntryPlain {
  /** A term's meaning in everyday words; for a rule, the thing itself ("Delete an email"). */
  short: string;
  topic: PlainTopic;
  /** Every rule has one; a term only beside `when`. */
  stance?: PlainStance;
  /** A situation it decides, and what the team does then. Both or neither. */
  when?: string;
  then?: string;
  /** A yes or no question the approved words answer. Both or neither. */
  question?: string;
  answer?: 'yes' | 'no';
}

export const SHORT_MAX = 90;
export const RULE_SHORT_MAX = 60;
export const WHEN_MAX = 90;
export const THEN_MAX = 40;
export const QUESTION_MAX = 140;
export const shortMax = (kind: OntologyKind): number => (kind === 'rule' ? RULE_SHORT_MAX : SHORT_MAX);

/** What Michael sent, read strictly: what is wrong is said, never cut mid word. */
export function readPlain(kind: OntologyKind, v: unknown): { plain: EntryPlain } | { problem: string } {
  if (kind === 'relation') return { problem: 'a relationship needs no short lines' };
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const text = (k: string): string => line(o[k], 1000);
  const short = text('short'), when = text('when'), then = text('then'), question = text('question');
  if (!short) return { problem: '"short" is missing' };
  for (const [k, s, max] of [['short', short, shortMax(kind)], ['when', when, WHEN_MAX], ['then', then, THEN_MAX], ['question', question, QUESTION_MAX]] as const) {
    if (s.length > max) return { problem: `"${k}" is ${s.length} characters; the most is ${max}` };
  }
  const topic = PLAIN_TOPICS.find((t) => t === text('topic').toLowerCase());
  if (!topic) return { problem: `"topic" is one of ${PLAIN_TOPICS.join(', ')}` };
  const stance = PLAIN_STANCES.find((s) => s === text('stance').toLowerCase());
  if (!stance && (kind === 'rule' || when)) return { problem: '"stance" is one of ask, never, always' };
  if (!when !== !then) return { problem: '"when" and "then" go together' };
  const said = text('answer').toLowerCase();
  const answer = said === 'yes' || said === 'no' ? said : undefined;
  if (question && !answer) return { problem: '"answer" is yes or no' };
  return { plain: {
    short, topic,
    ...(stance && (kind === 'rule' || when) ? { stance } : {}),
    ...(when ? { when, then } : {}),
    ...(question ? { question, answer } : {})
  } };
}

/** Saved or typed lines, or undefined when they can't be shown. */
export function cleanPlain(kind: OntologyKind, v: unknown): EntryPlain | undefined {
  const r = readPlain(kind, v);
  return 'plain' in r ? r.plain : undefined;
}

/** What the short lines are, for the app's requests to Michael. */
export const PLAIN_FIELDS = `"short": for a term, what it means in everyday words, up to ${SHORT_MAX} characters; for a rule, only the thing itself, as a phrase that starts with a verb and reads on from "They ask you first", "They never do" or "They always do", such as "Delete an email", up to ${RULE_SHORT_MAX}. "topic": one of ${PLAIN_TOPICS.join(', ')} (inbox is email and the calendar, work is what we do for customers, public is what we say in public, safety is passwords, security and live systems). "stance": "ask" when the team asks the owner first, "never" or "always"; every rule needs it, a term only with "when". "when" and "then": the moment someone here meets it, up to ${WHEN_MAX}, and what the team does then, up to ${THEN_MAX}, such as "A stranger emails to sell us something" and "No reply", or "An email looks like clutter" and "Archived, never deleted". The owner looks entries up this way first, so every rule gets one, and so does every term whose meaning changes what is done or how something is counted; leave both out only for a term that decides nothing. "question" and "answer": a question to the owner about what the team does that the entry's own words answer, up to ${QUESTION_MAX}, and "yes" or "no", such as "A stranger emails to sell you software. Does your team reply?" and "no"; leave both out when none fits. The owner reads all of it: call the owner "you" and never "the owner", and the team "your team" or nothing, such as "Ask you first". Say nothing the entry itself does not say, in plain words, with no dashes.`;

/** Approved entries whose short lines wait for the owner's one check. */
export const toCheck = (items: ApprovedItem[]): ApprovedItem[] => items.filter((i) => !!i.plainDraft && !i.plain);
/** Approved entries nobody has written short lines for. */
export const unwritten = (items: ApprovedItem[]): ApprovedItem[] => items.filter((i) => i.kind !== 'relation' && !i.plain && !i.plainDraft);

/** An entry's heading on the easy screens: a rule by its short phrase. */
export const plainTitle = (i: OntologyFields, named: ApprovedItem[]): string => (i.kind === 'term' ? i.name : (i.kind === 'rule' && i.plain?.short) || itemLine(i, named));
/** What stands under that heading: a term's short line, a rule in full. */
export const plainText = (i: OntologyFields): string => (i.kind === 'term' ? i.plain?.short || i.definition || '' : i.kind === 'rule' && i.plain ? i.text || i.name : '');

export interface Chapter { topic: PlainTopic; items: ApprovedItem[] }

/** Every entry in a chapter: by its topic, a relationship beside the term it
 *  starts from, and what has no short lines yet at the end. Words before rules. */
export function chapters(items: ApprovedItem[]): Chapter[] {
  const topicOf = (i: ApprovedItem): PlainTopic => i.plain?.topic ?? (i.kind === 'relation' ? items.find((x) => x.id === i.subject)?.plain?.topic : undefined) ?? 'other';
  const rank = { term: 0, relation: 1, rule: 2 };
  return PLAIN_TOPICS.map((topic) => ({
    topic,
    items: items.filter((i) => topicOf(i) === topic).sort((a, b) => rank[a.kind] - rank[b.kind] || plainTitle(a, items).localeCompare(plainTitle(b, items)))
  })).filter((c) => c.items.length > 0);
}

/** One round of quick cards, in an order of its own each time. */
export const CARDS_PER_ROUND = 8;
export function cardRound(items: ApprovedItem[], seen: string[], random: () => number = Math.random): string[] {
  const all = items.filter((i) => i.plain?.question).map((i) => i.id);
  const mix = (ids: string[]): string[] => ids.map((id) => ({ id, at: random() })).sort((a, b) => a.at - b.at).map((x) => x.id);
  // The ones not seen yet first, then round again.
  return [...mix(all.filter((id) => !seen.includes(id))), ...mix(all.filter((id) => seen.includes(id)))].slice(0, CARDS_PER_ROUND);
}

// ─── The handbook as a file ────────────────────────────────────────────────

export interface HandbookDoc {
  title: string;
  lead: string;
  chapters: Array<{ name: string; say: string; color: string; entries: Array<{ title: string; text: string; tag?: string }> }>;
}

/** The page's own words, checked before main prints them. */
export function readHandbook(v: unknown): HandbookDoc | null {
  const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, 2000) : []);
  const o = obj(v);
  const doc: HandbookDoc = {
    title: line(o.title, 200), lead: line(o.lead, 300),
    chapters: list(o.chapters).map(obj).map((c) => ({
      name: line(c.name, 80), say: line(c.say, 200), color: typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#EDEBF6',
      entries: list(c.entries).map(obj).map((e) => ({ title: line(e.title, 400), text: line(e.text, 400), ...(line(e.tag, 60) ? { tag: line(e.tag, 60) } : {}) })).filter((e) => e.title)
    })).filter((c) => c.name && c.entries.length)
  };
  return doc.title && doc.chapters.length ? doc : null;
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The handbook as one page of HTML, which main prints to a PDF. */
export function handbookHtml(doc: HandbookDoc, fonts: Array<{ family: string; weight: string; base64: string }>): string {
  const faces = fonts.map((f) => `@font-face{font-family:"${f.family}";font-weight:${f.weight};src:url(data:font/woff2;base64,${f.base64}) format("woff2")}`).join('');
  const chapter = (c: HandbookDoc['chapters'][number]): string => `<section><header style="background:${c.color}"><h2>${esc(c.name)}</h2><p>${esc(c.say)}</p></header>${c.entries.map((e) => `<article><h3 dir="auto">${esc(e.title)}${e.tag ? `<span>${esc(e.tag)}</span>` : ''}</h3>${e.text ? `<p dir="auto">${esc(e.text)}</p>` : ''}</article>`).join('')}</section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:"><title>${esc(doc.title)}</title><style>${faces}
@page{margin:16mm 17mm}*{box-sizing:border-box}body{margin:0;font-family:Sora,system-ui,sans-serif;color:#1E1B2E;font-size:10.5pt;line-height:1.55;-webkit-print-color-adjust:exact}
h1{font-size:27pt;line-height:1.2;letter-spacing:-.03em;font-weight:600;margin:0}.lead{color:#4A4660;margin:5pt 0 20pt}
section{margin-bottom:20pt}header{border-radius:10pt;padding:13pt 16pt;margin-bottom:12pt;break-after:avoid;break-inside:avoid}h2{font-size:19pt;line-height:1.25;letter-spacing:-.03em;font-weight:600;margin:0}header p{margin:2pt 0 0}
article{padding:0 16pt 9pt;margin-bottom:9pt;border-bottom:.6pt solid #E8E6F2;break-inside:avoid}article:last-child{border:0}h3{font-size:11.5pt;line-height:1.4;font-weight:600;margin:0}h3 span{margin-inline-start:7pt;padding:1pt 7pt;border-radius:99pt;background:#F0EFF5;font-size:8.5pt;white-space:nowrap}article p{margin:2pt 0 0;color:#4A4660}
</style></head><body><h1 dir="auto">${esc(doc.title)}</h1><p class="lead">${esc(doc.lead)}</p>${doc.chapters.map(chapter).join('')}</body></html>`;
}
