/**
 * Search in a page shown in a locked frame: an email, or an HTML file
 * (docs/designs/find-in-file.md, rule 4). The page with its matches marked
 * takes the frame's place, and each step sends the frame to a match. A cleared
 * search keeps that page, its marks off, so the reader stays where they were.
 */
import { useEffect, useRef, useState } from 'react';
import { markEmail, type MarkedEmail } from './emailFind';

export function useFrameFind(srcDoc: string) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [words, setWords] = useState('');
  const [marked, setMarked] = useState<{ of: string; words: string; page: MarkedEmail | null } | null>(null);
  const [at, setAt] = useState(0);
  const inFrame = useRef<{ el: HTMLIFrameElement; doc: string } | null>(null);
  const goTo = (address: string | undefined): void => { if (address) frame.current?.contentWindow?.location.replace(address); };
  useEffect(() => {
    if (!words || !srcDoc) return;
    let page: MarkedEmail | null = null;
    try { page = markEmail(srcDoc, words); } catch (e) { console.warn('[find] frame', e); }
    if (!page) console.warn('[find] this page can not be marked');
    // The same words again after a clear: the frame has this page already, so
    // it does not load, and is sent to the first match here.
    if (page?.count && inFrame.current?.el === frame.current && page.doc === inFrame.current?.doc) goTo(page.target(0));
    setMarked({ of: srcDoc, words, page });
    setAt(0);
  }, [words, srcDoc]);
  const shownMarks = marked?.of === srcDoc ? marked.page : null;
  const goToMatch = (n: number): void => goTo(!words ? shownMarks?.off : shownMarks?.count ? shownMarks.target(n) : undefined);
  const search = (next: string): void => { setWords(next); if (!next) goTo(shownMarks?.off); };
  const step = (by: 1 | -1): void => {
    if (!shownMarks?.count) return;
    const n = (at + by + shownMarks.count) % shownMarks.count;
    setAt(n);
    goToMatch(n);
  };
  const answered = !!words && marked?.of === srcDoc && marked.words === words;
  const doc = shownMarks?.doc ?? srcDoc;
  return {
    search,
    step,
    found: answered && shownMarks ? { count: shownMarks.count, at, more: shownMarks.more } : null,
    /** The page could not be marked safely. */
    cantFind: answered && !shownMarks,
    frameProps: {
      ref: frame,
      srcDoc: doc,
      onLoad: (ev: React.SyntheticEvent<HTMLIFrameElement>): void => {
        // Going to a match counts as a load too: only a new page starts at its
        // match, or the frame would be sent back forever.
        const now = { el: ev.currentTarget, doc };
        if (inFrame.current?.el === now.el && inFrame.current.doc === now.doc) return;
        inFrame.current = now;
        goToMatch(at);
      }
    }
  };
}
