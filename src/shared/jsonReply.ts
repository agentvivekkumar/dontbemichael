/**
 * A hidden model call's JSON answer, read the forgiving way (issues 676, 677):
 * the whole span between the first "{" and the last "}", then the first whole
 * object alone (a note after it may hold braces of its own), each as written
 * and then with raw line breaks inside its strings escaped. Pure: main, the
 * renderer and the tests share it.
 */

/** The first whole JSON object in a reply, read with string awareness, so a
 *  note after it with braces of its own does not break it. */
function firstObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** Raw line breaks and tabs inside JSON strings, escaped: a model writing a
 *  long job sometimes leaves them raw, which JSON.parse refuses. */
function escapeRawControls(json: string): string {
  let out = '', inString = false, escaped = false;
  for (const ch of json) {
    if (inString) {
      if (escaped) { escaped = false; out += ch; continue; }
      if (ch === '\\') { escaped = true; out += ch; continue; }
      if (ch === '"') inString = false;
      out += ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t' : ch;
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}

/** The reply as an object: the whole span, then the first object, each as
 *  written and then with raw line breaks escaped. */
export function readObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const spans = [end > start && start >= 0 ? text.slice(start, end + 1) : null, firstObject(text)].filter((x): x is string => !!x);
  for (const span of spans) {
    for (const candidate of [span, escapeRawControls(span)]) {
      try {
        const o = JSON.parse(candidate) as unknown;
        if (o && typeof o === 'object' && !Array.isArray(o)) return o as Record<string, unknown>;
      } catch { /* the next form */ }
    }
  }
  return null;
}

/** A whole JSON object or list found in a reply, and where it stands. */
export interface ReplyValue { value: unknown; start: number; end: number }

/** Where the object or list opening at `start` closes, or -1 when it never
 *  does or its brackets do not match. */
function closesAt(text: string, start: number): number {
  const open: string[] = [];
  let inString = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') open.push(ch);
    else if (ch === '}' || ch === ']') {
      if (open.pop() !== (ch === '}' ? '{' : '[')) return -1;
      if (!open.length) return i;
    }
  }
  return -1;
}

/** Every whole object and list in a reply, outermost only, in order (issue
 *  883). Brackets in a sentence ("{thanks}", "[see below]") are passed over.
 *  Null when one is cut off or holds quoted text that does not parse: part of
 *  an answer must never read as all of it. */
export function readValues(text: string): ReplyValue[] | null {
  const out: ReplyValue[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    const end = closesAt(text, i);
    if (end < 0) return null;
    const span = text.slice(i, end + 1);
    let value: unknown;
    for (const candidate of [span, escapeRawControls(span)]) {
      try { value = JSON.parse(candidate); break; } catch { /* the next form */ }
    }
    if (value !== undefined) out.push({ value, start: i, end: end + 1 });
    else if (span.includes('"')) return null;
    i = end;
  }
  return out;
}

/** A reply's shape in fixed words, for a failure report: no text, no JSON
 *  object in it, words before the object, or the object first (fences
 *  allowed). A sentence before the answer was how a Work style update card's
 *  unreadable answers began (2026-12-17). A list with no object around it is
 *  its own shape: it used to report as words first (issue 883). */
export const REPLY_SHAPES = ['empty', 'no-json', 'prose-first', 'json', 'list', 'list-after-words'] as const;
export type ReplyShape = typeof REPLY_SHAPES[number];
export function replyShape(text: string): ReplyShape {
  const t = text.trim().replace(/^```[a-z]*\s*/i, '');
  if (!text.trim()) return 'empty';
  const first = readValues(t)?.[0];
  if (first && Array.isArray(first.value) && (first.value.some((x) => x && typeof x === 'object') || (!first.value.length && first.start === 0))) {
    return first.start === 0 ? 'list' : 'list-after-words';
  }
  if (!readObject(t)) return 'no-json';
  return t.startsWith('{') ? 'json' : 'prose-first';
}
