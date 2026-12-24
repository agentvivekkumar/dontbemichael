import { wordMatcher } from '@shared/ontologyWords';
import type { OntologyView } from '@shared/ontology';
import type { MarkWords } from '@/markdown/remarkWords';
import { useOntology } from './useNeedsYou';

let last: { key: string; words: MarkWords | null } = { key: '', words: null };

/** The words to mark, the same object until a term, its other words or the
 *  owner's choices change: the feed reads the dictionary again every minute,
 *  and a new object would draw every card again. */
export function markWordsOf(view: OntologyView | null): MarkWords | null {
  const terms = (view?.approved ?? []).filter((i) => i.kind === 'term');
  const key = JSON.stringify([terms.map((t) => [t.id, t.name, t.aliases ?? []]), view?.unmarked ?? []]);
  if (key !== last.key) {
    const matcher = wordMatcher(terms);
    last = { key, words: matcher && { matcher, skip: new Set(view?.unmarked ?? []) } };
  }
  return last.words;
}

export function useMarkWords(on: boolean): MarkWords | undefined {
  const view = useOntology();
  return (on && markWordsOf(view)) || undefined;
}
