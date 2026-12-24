/**
 * The business dictionary's words, found in text (docs/designs/dictionary-screen.md):
 * which approved terms a card, a task or an email names, which rules use a term,
 * and the dictionary's search. One matcher for all of them, so a word marked on a
 * card and a rule listed under a term never disagree.
 * No electron or node imports.
 */
import { itemLine, type ApprovedItem, type OntologyFields } from './ontology';

type Named = OntologyFields & { id: string };

export interface WordMatcher {
  re: RegExp;
  /** By the word in lower case; `exact` for one in capitals only ("IT" is not "it"). */
  byWord: Map<string, { id: string; exact?: string }>;
}

export type WordPart = { text: string; id?: undefined } | { text: string; id: string };

const plain = (s: string): string => s.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const capitalsOnly = (s: string): boolean => /\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s);

function patternOf(word: string): string {
  const w = escaped(word).replace(/ /g, '\\s+').replace(/'/g, "['’]");
  // "Delivery" is also "deliveries"; the rest take s or es.
  return /[^aeiou\W]y$/.test(word) ? `${w.slice(0, -1)}(?:y|ies)` : `${w}(?:s|es)?`;
}

/** A matcher for these items' terms, by name and by their other words; null with none. */
export function wordMatcher(items: readonly Named[]): WordMatcher | null {
  const byWord: WordMatcher['byWord'] = new Map();
  const add = (id: string, written: string): void => {
    const key = plain(written);
    if (key.length < 2 || byWord.has(key)) return;
    byWord.set(key, { id, ...(capitalsOnly(written) ? { exact: written.trim() } : {}) });
  };
  const terms = items.filter((i) => i.kind === 'term');
  // Every name first: a term's own name wins over another term's other word.
  for (const t of terms) add(t.id, t.name);
  for (const t of terms) for (const a of t.aliases ?? []) add(t.id, a);
  if (!byWord.size) return null;
  // Longest first, so "former client" is found whole and not as "client".
  const words = [...byWord.keys()].sort((a, b) => b.length - a.length).map(patternOf);
  // A word inside a longer one, an address or a path is not the word.
  return { re: new RegExp(`(?<![\\p{L}\\p{N}_@/\\\\-])(?:${words.join('|')})(?![\\p{L}\\p{N}_@/\\\\-]|\\.\\p{L})`, 'giu'), byWord };
}

function termOf(m: WordMatcher, found: string): string | undefined {
  const k = plain(found);
  for (const [key, cut] of [[k, 0], [k.slice(0, -1), 1], [k.slice(0, -2), 2], [`${k.slice(0, -3)}y`, 3]] as const) {
    if (cut === 1 && !k.endsWith('s')) continue;
    if (cut === 2 && !k.endsWith('es')) continue;
    if (cut === 3 && !k.endsWith('ies')) continue;
    const hit = m.byWord.get(key);
    if (hit) return !hit.exact || found.startsWith(hit.exact) ? hit.id : undefined;
  }
  return undefined;
}

/** The text split around the terms it names, each with the term's id. */
export function wordParts(text: string, m: WordMatcher | null): WordPart[] {
  if (!m || !text) return [{ text }];
  const out: WordPart[] = [];
  let at = 0;
  for (const found of text.matchAll(m.re)) {
    const id = termOf(m, found[0]);
    if (!id) continue;
    if (found.index > at) out.push({ text: text.slice(at, found.index) });
    out.push({ text: found[0], id });
    at = found.index + found[0].length;
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at) });
  return out;
}

/** The ids of the terms a text names, in the order it first names them. */
export function termsIn(text: string, m: WordMatcher | null): string[] {
  return [...new Set(wordParts(text, m).flatMap((p) => (p.id ? [p.id] : [])))];
}

/** Each term's rules: the ones that say they apply to it, and the ones whose words name it. */
export function rulesByTerm(items: readonly ApprovedItem[], m: WordMatcher | null = wordMatcher(items)): Map<string, ApprovedItem[]> {
  const out = new Map<string, ApprovedItem[]>();
  for (const r of items) {
    if (r.kind !== 'rule') continue;
    for (const id of new Set([...(r.appliesTo ?? []), ...termsIn(r.text || r.name, m)])) out.set(id, [...(out.get(id) ?? []), r]);
  }
  return out;
}

/** Items whose words hold every word asked for: a term's own name first, then
 *  the rest in the order given. `named` also names terms retired since. */
export function searchItems<T extends Named>(items: readonly T[], q: string, named: readonly Named[]): T[] {
  const asked = plain(q).split(' ').filter(Boolean);
  if (!asked.length) return [...items];
  const whole = asked.join(' ');
  const rank = (i: T): number => {
    if (i.kind !== 'term') return 3;
    const n = plain(i.name);
    return n.startsWith(whole) ? 0 : n.includes(whole) || (i.aliases ?? []).some((a) => plain(a).startsWith(whole)) ? 1 : 2;
  };
  return items
    .filter((i) => {
      const words = plain([itemLine(i, [...named]), ...(i.aliases ?? [])].join(' '));
      return asked.every((w) => words.includes(w));
    })
    .map((i, at) => ({ i, at, r: rank(i) }))
    .sort((a, b) => a.r - b.r || a.at - b.at)
    .map((x) => x.i);
}
