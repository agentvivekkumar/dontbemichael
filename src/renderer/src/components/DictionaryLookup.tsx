import { useId, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { useMarkWords } from '@/shell/dictionaryWords';
import { WordMark } from '@/markdown/WordMark';
import { searchItems, termsIn } from '@shared/ontologyWords';
import { Icon } from './Icon';
import { hint } from './fieldText';
import { DictionarySearch, entryBody, entryLine, useDictionary } from './dictionaryParts';

const HITS = 5;

/** "What do we mean by…" over Needs you: any entry's meaning without leaving
 *  the card (docs/designs/dictionary-screen.md). Nothing until there is one. */
export function DictionaryLookup() {
  const { t } = useTranslation();
  const dict = useDictionary();
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const key = useId();
  if (!dict.items.length) return null;
  const asked = q.trim() !== '';
  const hits = asked ? searchItems(dict.items, q, dict.named).slice(0, HITS) : [];
  const show = (id: string): void => {
    const r = box.current?.getBoundingClientRect();
    setQ('');
    if (r) useStore.getState().setWordPop({ id, key: `${key}${id}`, at: { left: r.left + 12, top: r.top, bottom: r.bottom } });
  };
  return (
    <div ref={box} style={{ position: 'relative', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6 }}
      onKeyDown={(e) => { if (e.key === 'Escape' && asked) { e.preventDefault(); e.stopPropagation(); setQ(''); } }}>
      <DictionarySearch value={q} onChange={setQ} label={t('ontology.word.lookup')} />
      <button type="button" className="cth-dict-item" onClick={() => useStore.getState().openDictionary()} aria-label={t('ontology.word.openAll')} title={t('ontology.word.openAll')}
        style={{ width: 30, height: 30, flexShrink: 0, display: 'grid', placeItems: 'center', padding: 0, border: 'none', borderRadius: 'var(--cth-r-md)', background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer' }}>
        <Icon name="book" size={0.95} />
      </button>
      {asked && (
        <div style={{ position: 'absolute', zIndex: 5, top: 36, insetInline: 0, padding: 5, borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-lg)' }}>
          {hits.length ? (
            <ul role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {hits.map((i) => (
                <li key={i.id}>
                  <button type="button" className="cth-dict-item" onClick={() => show(i.id)} style={{ ...entryBody, width: '100%', padding: '6px 9px', border: 'none', borderRadius: 'var(--cth-r-sm)', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
                    <span dir="auto">{entryLine(i, dict.named)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <div role="status" style={{ ...hint, padding: '6px 9px' }}>{t('ontology.word.nothing')}</div>}
        </div>
      )}
    </div>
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
  const marks = terms.map((i) => <span key={i.id} dir="auto"><WordMark id={i.id}>{i.name}</WordMark></span>);
  const line: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '2px 10px' };
  if (row) return <><dt style={row.label}>{t('ontology.word.here')}</dt><dd style={{ ...row.value, ...line }}>{marks}</dd></>;
  return <div style={{ ...hint, ...line, marginTop: 6 }}><span>{t('ontology.word.here')}</span>{marks}</div>;
}
