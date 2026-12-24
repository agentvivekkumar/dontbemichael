/**
 * Gives rendered markdown its reading direction (issue 882). The whole text's
 * main language decides; each paragraph, heading, list and table then carries a
 * `dir`, which its markers, columns, alignment and closing punctuation follow.
 *
 * - A list or table keeps one side: an item in the other language keeps its
 *   place, with its words in their own order (`bdi`).
 * - Links, paths, dates and signed numbers keep their own order (textDirection).
 * - Code is left alone: global.css keeps it left to right.
 *
 * Only for text with right to left letters (MarkdownPreview checks), so English
 * renders exactly as it did. `dir` is set on every block, not left to a host's
 * own `dir="auto"`, which goes by the first word alone.
 */
import { blockDir, hasRtl, mainDir, pieces, type Dir } from './textDirection';

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

const OWN = new Set(['code', 'pre', 'cth-file']);
const LINES = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const LISTS = new Set(['ul', 'ol']);
const BLOCKS = new Set([...LINES, ...LISTS, 'table', 'blockquote', 'pre', 'section', 'div', 'hr']);

const tag = (n: Node): string => (n.type === 'element' ? n.tagName ?? '' : '');

/** The words that say what language it is: no code, no file names. */
function prose(n: Node): string {
  if (n.type === 'text') return n.value ?? '';
  if (OWN.has(tag(n))) return ' ';
  const inner = (n.children ?? []).map(prose).join('');
  return BLOCKS.has(tag(n)) || ['li', 'td', 'th', 'br'].includes(tag(n)) ? ` ${inner} ` : inner;
}

const bdi = (children: Node[], dir?: Dir): Node => ({ type: 'element', tagName: 'bdi', properties: dir ? { dir } : {}, children });

/** Links and the parts that keep their own order, however deep in the line. */
function isolate(nodes: Node[]): Node[] {
  return nodes.flatMap((n) => {
    if (n.type === 'text') {
      const cut = pieces(n.value ?? '');
      return cut.some((p) => p.own)
        ? cut.map((p): Node => (p.own ? bdi([{ type: 'text', value: p.text }], 'ltr') : { type: 'text', value: p.text }))
        : [n];
    }
    if (OWN.has(tag(n)) || !n.children) return [n];
    // Its words choose their direction; an address has none, so it is left to right.
    if (tag(n) === 'a') return [bdi([n], hasRtl(prose(n)) ? undefined : 'ltr')];
    return [{ ...n, children: isolate(n.children) }];
  });
}

/** A line inside a list or table: it keeps the side, its words their order. */
function line(nodes: Node[], side: Dir): Node[] {
  const own = blockDir(nodes.map(prose).join(''), side);
  const inner = isolate(nodes);
  if (own === side) return inner;
  // A task's box is a marker, not words: it stays outside.
  const box = inner.findIndex((n) => tag(n) !== 'input' && !(n.type === 'text' && !n.value?.trim()));
  return box < 0 ? inner : [...inner.slice(0, box), bdi(inner.slice(box), own)];
}

function item(n: Node, side: Dir): void {
  const out: Node[] = [];
  let run: Node[] = [];
  const end = () => { if (run.length) out.push(...line(run, side)); run = []; };
  for (const c of n.children ?? []) {
    if (!BLOCKS.has(tag(c))) { run.push(c); continue; }
    end();
    if (LINES.has(tag(c))) c.children = line(c.children ?? [], side);
    else if (LISTS.has(tag(c))) items(c, side);
    else flow({ type: 'root', children: [c] }, side);
    out.push(c);
  }
  end();
  n.children = out;
}

/** Every item of a list, or cell of a table. */
function items(n: Node, side: Dir): void {
  for (const c of n.children ?? []) {
    if (['li', 'td', 'th'].includes(tag(c))) item(c, side);
    else items(c, side);
  }
}

function flow(parent: Node, whole: Dir): void {
  for (const n of parent.children ?? []) {
    const t = tag(n);
    if (t === 'section' || t === 'div') { flow(n, whole); continue; }
    if (!BLOCKS.has(t) || t === 'pre' || t === 'hr') continue;
    const dir = blockDir(prose(n), whole);
    n.properties = { ...n.properties, dir };
    if (LINES.has(t)) n.children = isolate(n.children ?? []);
    else if (t === 'blockquote') flow(n, dir);
    else items(n, dir);
  }
}

export function rehypeDirection() {
  return (tree: unknown): void => { flow(tree as Node, mainDir(prose(tree as Node))); };
}
