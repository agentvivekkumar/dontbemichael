/**
 * Business dictionary words named in a card's text become marks the owner can
 * click for the meaning (docs/designs/dictionary-screen.md). Each word is marked
 * once in a text, where it is first named, so a card never fills with lines.
 * Text inside code or a link stays as it is: a mark is a button, and a button
 * never sits in a link.
 */
import { wordParts, type WordMatcher } from '../../../shared/ontologyWords';

export interface MarkWords {
  matcher: WordMatcher;
  /** Terms the owner asked not to have marked. They still claim their words, so
   *  an unmarked "former client" is not marked as "client". */
  skip: ReadonlySet<string>;
}

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: Record<string, unknown>;
}

function walk(node: MdNode, words: MarkWords, seen: Set<string>): void {
  if (!node.children) return;
  const out: MdNode[] = [];
  for (const child of node.children) {
    if (child.type === 'text') {
      for (const p of wordParts(child.value ?? '', words.matcher)) {
        const mark = !!p.id && !words.skip.has(p.id) && !seen.has(p.id);
        if (p.id && mark) {
          seen.add(p.id);
          out.push({ type: 'inlineCode', value: p.text, data: { hName: 'cth-word', hProperties: { dataTerm: p.id } } });
          continue;
        }
        const last = out[out.length - 1];
        // Unmarked words join the text before them, so a sentence stays one run.
        if (last?.type === 'text' && last !== child) last.value = `${last.value ?? ''}${p.text}`;
        else out.push({ type: 'text', value: p.text });
      }
      continue;
    }
    if (child.type !== 'link' && child.type !== 'linkReference') walk(child, words, seen);
    out.push(child);
  }
  node.children = out;
}

export function remarkWords(options: { words: MarkWords }) {
  return (tree: unknown): void => { walk(tree as MdNode, options.words, new Set()); };
}
