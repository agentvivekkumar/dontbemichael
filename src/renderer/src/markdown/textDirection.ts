/**
 * Which way text reads, and the parts of it that keep their own order
 * (issue 882). The app's own words are English; a report, a card or a reply can
 * be in Arabic, Hebrew, Persian or Urdu whatever the office speaks, so this
 * looks only at the text.
 */
export type Dir = 'ltr' | 'rtl';

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const WORD = /\p{L}[\p{L}\p{M}]*/gu;

/** Whether any of it reads right to left. Without that nothing here applies. */
export const hasRtl = (text: string): boolean => RTL.test(text);

// ─── Parts that keep their own order ─────────────────────────────────────────

const END = '\\s`"«»“”<>|';
// Every length is bounded, so a very long line is still cut quickly.
const PIECES: RegExp[] = [
  // A path between backticks shown as text: a Word file's own marks.
  /(?<=`)(?=\S)[^`\n\\/]{0,120}[\\/][^`\n]{0,300}(?<=\S)(?=`)/u,
  /(?:https?:\/\/|www\.)[^\s`"«»“”<>،؛]+/iu,
  /[\w.%+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,6}/u,
  // C:\Office\Market study.docx or \\server\share\x: a folder may hold spaces,
  // the last part only up to its ending.
  /(?:(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\)(?:[^\\/\n`"«»“”<>|:]+[\\/])*(?:[^\\/\n`"«»“”<>|:]{1,120}?\.[A-Za-z0-9]{2,5}(?![\p{L}\p{N}])|[^\\/\s`"«»“”<>|:]*)/u,
  new RegExp(`(?<![\\p{L}\\p{N}/.~])(?:~|\\.{1,2})?/(?:[^${END}/]{1,120}/){1,24}[^${END}/]{0,120}`, 'u'),
  new RegExp(`(?<![\\p{L}\\p{N}/])(?:[\\p{L}\\p{N}_.-]{1,120}/){1,12}[^${END}/]{1,120}\\.[A-Za-z0-9]{2,5}(?![\\p{L}\\p{N}])`, 'u'),
  // Phone numbers, then dates and other numbers joined by hyphens. A pair such
  // as 10-20 is a range, which reads right to left like the words around it.
  /\+\d[\d ()-]{5,}\d/u,
  /(?<![A-Za-z\d.,-])\d{4}-\d{2}-\d{2}T[\d:.]+Z?/u,
  /(?<![A-Za-z\d.,-])(?:\d+(?:-\d+){2,}|\d{4}-(?:0[1-9]|1[0-2]))(?![\d-])/u,
  // A number with its sign, currency or percent.
  /(?<![A-Za-z\d.,])(?:[-+−±][$€£¥]?|[$€£¥])\d+(?:[.,]\d+)*%?/u,
  /(?<![A-Za-z\d.,])\d+(?:[.,]\d+)*[%$€£¥]/u
];
const PIECE = new RegExp(PIECES.map((p) => `(?:${p.source})`).join('|'), 'giu');
/** Punctuation that ends the sentence, not the address or path before it. */
const TRAIL = /[.,;:!?،؛؟)\]]+$/u;

export interface Piece { text: string; own: boolean }

/** The text cut into plain runs and parts that keep their own left to right
 *  order: links, addresses, paths, dates, phone numbers and signed numbers. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(PIECE)) {
    const own = m[0].replace(TRAIL, '');
    if (!own) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index), own: false });
    out.push({ text: own, own: true });
    at = m.index + own.length;
  }
  if (at < text.length) out.push({ text: text.slice(at), own: false });
  return out;
}

// ─── Direction ───────────────────────────────────────────────────────────────

/** Each word's direction, by its first letter: an Arabic "and" joined to an
 *  English name is Arabic. Addresses, paths and numbers are no language. */
function words(text: string): Dir[] {
  const plain = pieces(text).map((p) => (p.own ? ' ' : p.text)).join('');
  return (plain.match(WORD) ?? []).map((w) => (RTL.test(w[0]) ? 'rtl' : 'ltr'));
}

/** The direction of a whole text by its main language. Below half still counts:
 *  names and product terms stay English in an Arabic report. */
export function mainDir(text: string): Dir {
  const all = words(text);
  return all.filter((d) => d === 'rtl').length > all.length * 0.4 ? 'rtl' : 'ltr';
}

/** One block inside that text. It follows the whole, so a sentence that only
 *  starts with an English name stays with its report; it turns only when it
 *  starts, ends and mostly runs in the other direction. */
export function blockDir(text: string, whole: Dir): Dir {
  const all = words(text);
  if (!all.length || all[0] === whole || all[all.length - 1] === whole) return whole;
  const other = all.filter((d) => d !== whole).length;
  return other > all.length * 0.6 ? all[0] : whole;
}
