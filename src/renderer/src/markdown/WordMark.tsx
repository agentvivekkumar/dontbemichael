import { useId, type ReactNode } from 'react';
import { useStore } from '@/store/store';

/** One dictionary word in a text: a dotted line under it, and a click shows
 *  what it means here (components/WordPop.tsx). */
export function WordMark({ id, children }: { id: string; children: ReactNode }) {
  const key = useId();
  const on = useStore((s) => s.wordPop?.key === key);
  return (
    <button
      type="button" className="cth-word" data-copy="words" aria-haspopup="dialog" aria-expanded={on}
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        useStore.getState().setWordPop(on ? null : { id, key, at: { left: r.left, top: r.top, bottom: r.bottom } });
      }}
    >{children}</button>
  );
}
