import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { useDialog } from '@/shell/useDialog';
import { hint } from './fieldText';
import { CloseX, EntryForm, Failed, dictLink, entryBody, entryLine, useDictionary, useDictionaryCall } from './dictionaryParts';
import { Unsaved, useUnsaved } from './unsavedWords';

const WIDTH = 340;
const RULES_SHOWN = 2;
const NOTICE_MS = 10_000;

/**
 * What a marked word means, beside the word (docs/designs/dictionary-screen.md):
 * its meaning, the rules on it, and the owner's fix, without leaving the card.
 * One for the whole window; WordMark and the lookup open it.
 */
export function WordPop() {
  const { t } = useTranslation();
  const pop = useStore((s) => s.wordPop);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const { busy, error, run } = useDictionaryCall();
  useEffect(() => {
    if (!undo || busy || error) return;
    const timer = setTimeout(() => setUndo(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [undo, busy, error]);
  return createPortal(
    <>
      {pop && <Meaning key={pop.key} pop={pop} onUnmarked={setUndo} />}
      {undo && (
        <div role="status" style={{ position: 'fixed', zIndex: 500, bottom: 104, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 12, maxWidth: 'calc(100vw - 48px)', padding: '9px 14px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-ink)', color: 'var(--cth-bg)', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5 }}>
          <span>{error ?? t('ontology.word.unmarked', { name: undo.name })}</span>
          <button type="button" disabled={busy} style={{ ...dictLink, color: 'inherit', textDecoration: 'underline' }} onClick={() => void run(() => window.cth.ontologyMark(undo.id, true), () => setUndo(null))}>{t('ontology.word.undo')}</button>
        </div>
      )}
    </>,
    document.body
  );
}

type Pop = NonNullable<ReturnType<typeof useStore.getState>['wordPop']>;

function Meaning({ pop, onUnmarked }: { pop: Pop; onUnmarked: (word: { id: string; name: string }) => void }) {
  const { t } = useTranslation();
  const dict = useDictionary();
  const item = dict.items.find((i) => i.id === pop.id);
  const box = useRef<HTMLDivElement>(null);
  const [edit, setEdit] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({ opacity: 0, top: 0, left: 0 });
  const { busy, error, run } = useDictionaryCall();
  const close = (): void => useStore.getState().setWordPop(null);
  const unsaved = useUnsaved();
  useDialog(box, close, !!item);
  // Under the word, or over it when there is no room below.
  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 0;
    const below = pop.at.bottom + 8;
    // Opacity, not visibility: the dialog takes the keyboard's place before this settles.
    setPos({
      left: Math.max(12, Math.min(pop.at.left - 12, window.innerWidth - WIDTH - 12)),
      top: below + h <= window.innerHeight - 12 ? below : Math.max(12, pop.at.top - 8 - h)
    });
  }, [pop, edit, item]);
  useEffect(() => {
    if (!item) close();
  }, [item]);
  useEffect(() => {
    const outside = (e: Event): void => {
      const el = e.target as Element | null;
      // Words being typed stay through a stray click. The word itself closes it with its own click.
      if (edit || box.current?.contains(el) || el?.closest?.('.cth-word[aria-expanded="true"]')) return;
      close();
    };
    // The word moved away under it.
    const moved = (e: Event): void => { if (!edit && !box.current?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', moved);
    };
  }, [edit]);
  // Another word's click would take this form's place, and what was typed with it.
  useEffect(() => {
    const word = (e: Event): void => {
      if (!(e.target as Element | null)?.closest?.('.cth-word')) return;
      let free = false;
      unsaved.leave(() => { free = true; });
      if (!free) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener('click', word, true);
    return () => document.removeEventListener('click', word, true);
  }, []);
  if (!item) return null;
  const rules = dict.rules.get(item.id) ?? [];
  const more = rules.length - RULES_SHOWN;
  const title = entryLine(item, dict.named);
  const open = (): void => useStore.getState().openDictionary(item.id);
  return (
    <div ref={box} role="dialog" aria-label={title} style={{
      position: 'fixed', zIndex: 500, width: WIDTH, maxHeight: 'calc(100vh - 24px)', boxSizing: 'border-box', overflowY: 'auto', padding: '14px 16px 13px', borderRadius: 'var(--cth-r-xl)',
      background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-lg)', fontFamily: 'var(--cth-font-ui)', ...pos
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div dir="auto" style={{ ...entryBody, flex: 1, fontSize: item.kind === 'term' ? 15 : 13.5, lineHeight: '22px', fontWeight: 600 }}>{title}</div>
        <CloseX onClick={close} />
      </div>
      {edit ? <div style={{ marginTop: 8 }}><Unsaved.Provider value={unsaved}><EntryForm item={item} onDone={() => setEdit(false)} /></Unsaved.Provider></div> : <>
        {item.kind === 'term' && item.definition && <div dir="auto" style={{ ...entryBody, marginTop: 3, color: 'var(--cth-ink-2)' }}>{item.definition}</div>}
        {!!item.aliases?.length && <div style={{ ...hint, marginTop: 4 }}>{t('ontology.word.also', { words: item.aliases.join(', ') })}</div>}
        {item.kind === 'term' && rules.length > 0 && (
          <ul role="list" aria-label={t('ontology.list.rules')} style={{ listStyle: 'none', margin: '10px 0 0', padding: '8px 11px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-bg)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {rules.slice(0, RULES_SHOWN).map((r) => <li key={r.id} dir="auto" style={{ ...entryBody, fontSize: 12.5, lineHeight: '18px' }}>{r.text || r.name}</li>)}
            {more > 0 && <li><button type="button" style={dictLink} onClick={open}>{t('ontology.word.moreRules', { count: more })}</button></li>}
          </ul>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 11 }}>
          <button type="button" style={dictLink} onClick={() => setEdit(true)}>{t('ontology.list.edit')}</button>
          <button type="button" style={dictLink} onClick={open}>{t('ontology.word.open')}</button>
          {item.kind === 'term' && !dict.unmarked.has(item.id) && (
            <button type="button" disabled={busy} style={dictLink} onClick={() => void run(() => window.cth.ontologyMark(item.id, false), () => { onUnmarked({ id: item.id, name: item.name }); close(); })}>{t('ontology.word.unmark')}</button>
          )}
        </div>
        <Failed>{error}</Failed>
      </>}
    </div>
  );
}
