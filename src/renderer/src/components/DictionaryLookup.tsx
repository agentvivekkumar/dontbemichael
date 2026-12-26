import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { useMarkWords } from '@/shell/dictionaryWords';
import { WordMark } from '@/markdown/WordMark';
import { searchItems, termsIn } from '@shared/ontologyWords';
import { Icon } from './Icon';
import { fieldLabel, hint } from './fieldText';
import { DictionarySearch, dictLink, entryBody, entryLine, oneLine, useDictionary } from './dictionaryParts';

const HITS = 6;
const NEWEST = 4;
const WIDTH = 340;

/**
 * "What do we mean by…" behind the top bar's book button: any entry's meaning
 * from any view, and the way to the whole dictionary (owner, 2026-12-24;
 * docs/designs/dictionary-screen.md). Nothing until there is an entry.
 */
export function DictionaryLookup() {
  const { t } = useTranslation();
  const dict = useDictionary();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const wrap = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const key = useId();
  const close = (refocus: boolean): void => {
    setOpen(false);
    setQ('');
    if (refocus) button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector('input')?.focus();
    const outside = (e: MouseEvent): void => { if (!wrap.current?.contains(e.target as Node)) close(false); };
    window.addEventListener('mousedown', outside);
    return () => window.removeEventListener('mousedown', outside);
  }, [open]);
  const newest = useMemo(() => dict.items.filter((i) => i.kind === 'term').sort((a, b) => b.approvedAt.localeCompare(a.approvedAt)).slice(0, NEWEST), [dict.items]);
  if (!dict.items.length) return null;

  const asked = q.trim() !== '';
  const shown = asked ? searchItems(dict.items, q, dict.named).slice(0, HITS) : newest;
  const toggle = (): void => {
    if (open) { close(false); return; }
    // A meaning still open here holds words being typed: they are saved or cancelled first.
    if (!useStore.getState().wordPop) setOpen(true);
  };
  // The meaning takes the panel's place, and Esc there comes back to the button.
  const show = (id: string): void => {
    const r = panel.current?.getBoundingClientRect();
    close(true);
    if (r) useStore.getState().setWordPop({ id, key: `${key}${id}`, at: { left: r.left + 12, top: r.top, bottom: r.top - 8 } });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.nativeEvent.isComposing) return;
    const field = e.target instanceof HTMLInputElement;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'Enter' && field && asked && shown[0]) { e.preventDefault(); show(shown[0].id); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const stops = [...(panel.current?.querySelectorAll<HTMLElement>('input, li button') ?? [])];
    stops[stops.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };
  return (
    <span ref={wrap} className="cth-titlebar-nodrag" style={{ position: 'relative', display: 'inline-flex' }}
      onBlur={(e) => { if (open && e.relatedTarget && !wrap.current?.contains(e.relatedTarget)) close(false); }}>
      <button ref={button} type="button" className="cth-settings-btn cth-tip" data-tip={open ? undefined : t('ontology.word.button')} aria-label={t('ontology.word.button')} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, padding: 0, border: 'none', borderRadius: 'var(--cth-r-md)', background: open ? 'var(--cth-neutral-soft)' : 'transparent', color: 'var(--cth-ink-2)', cursor: 'pointer' }}>
        {/* The bar's other icons are 18 px with a lighter line. */}
        <Icon name="book" size={1.125} style={{ strokeWidth: 1.75 }} />
      </button>
      {open && (
        // Under the bar, whose empty parts drag the window.
        <div ref={panel} role="dialog" aria-label={t('ontology.word.button')} tabIndex={-1} onKeyDown={onKeyDown} style={{
          position: 'absolute', zIndex: 400, top: 'calc(100% + 14px)', insetInlineEnd: 0, width: WIDTH, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxSizing: 'border-box', padding: 10, outline: 'none',
          borderRadius: 'var(--cth-r-xl)', background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-lg)', fontFamily: 'var(--cth-font-ui)'
        }}>
          <div style={{ display: 'flex' }}><DictionarySearch value={q} onChange={setQ} label={t('ontology.word.lookup')} /></div>
          {!asked && shown.length > 0 && <div style={{ ...fieldLabel, padding: '12px 9px 3px' }}>{t('ontology.word.newest')}</div>}
          {shown.length > 0 && (
            <ul role="list" style={{ listStyle: 'none', margin: asked ? '7px 0 0' : 0, padding: 0 }}>
              {shown.map((i) => (
                <li key={i.id}>
                  <button type="button" className="cth-dict-item" onClick={() => show(i.id)} style={{ ...entryBody, display: 'block', width: '100%', padding: '6px 9px', border: 'none', borderRadius: 'var(--cth-r-sm)', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
                    <span dir="auto" style={{ display: 'block', fontWeight: i.kind === 'term' ? 600 : 400 }}>{entryLine(i, dict.named)}</span>
                    {i.kind === 'term' && i.definition && <span dir="auto" style={{ ...hint, ...oneLine, display: 'block' }}>{i.definition}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {asked && !shown.length && <div role="status" style={{ ...hint, padding: '10px 9px 2px' }}>{t('ontology.word.nothing')}</div>}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 8, padding: '9px 9px 2px', borderTop: '1px solid var(--cth-line)' }}>
            <button type="button" style={dictLink} onClick={() => { close(false); useStore.getState().openDictionary(); }}>{t('ontology.word.openTab')}</button>
            <span style={hint}>{t('ontology.screen.entries', { count: dict.items.length })}</span>
          </div>
        </div>
      )}
    </span>
  );
}

const WORDS_HERE = 8;

/** The dictionary's words an email uses, listed beside it: a received email is
 *  drawn in a sealed frame and a draft is a field, so neither can be marked.
 *  `row` lays it out as one more line of the email's own rows. */
export function WordsHere({ text, row }: { text: string; row?: { label: CSSProperties; value: CSSProperties } }) {
  const { t } = useTranslation();
  const words = useMarkWords(true);
  const dict = useDictionary();
  const ids = words ? termsIn(text, words.matcher).filter((id) => !words.skip.has(id)).slice(0, WORDS_HERE) : [];
  const terms = ids.flatMap((id) => dict.items.find((i) => i.id === id) ?? []);
  if (!terms.length) return null;
  const marks = terms.map((i) => <span key={i.id} dir="auto"><WordMark id={i.id}>{entryLine(i, dict.named)}</WordMark></span>);
  const line: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '2px 10px' };
  if (row) return <><dt style={row.label}>{t('ontology.word.here')}</dt><dd style={{ ...row.value, ...line }}>{marks}</dd></>;
  return <div style={{ ...hint, ...line, marginTop: 6 }}><span>{t('ontology.word.here')}</span>{marks}</div>;
}
