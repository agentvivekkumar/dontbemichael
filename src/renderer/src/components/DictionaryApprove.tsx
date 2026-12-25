import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import type { ApprovedItem, DraftItem, OntologyKind } from '@shared/ontology';
import { hint } from './fieldText';
import { CandidateBlock } from './OntologyCard';
import { dictLink, entryLine, oneLine, useDictionary, useMemberName, useWaiting } from './dictionaryParts';
import { Unsaved, type useUnsaved } from './unsavedWords';

const ORDER: OntologyKind[] = ['term', 'rule', 'relation'];

/**
 * The dictionary's "To approve" (docs/designs/dictionary-screen.md): every
 * draft that needs the owner, one at a time, with its card's own buttons. A
 * decision or Skip for now brings the next; skipped ones come round again at
 * the end. How far they got is kept only while this is on screen.
 */
export function DictionaryApprove({ unsaved }: { unsaved: ReturnType<typeof useUnsaved> }) {
  const { t } = useTranslation();
  const view = useOntology();
  const drafts = useWaiting();
  const { named } = useDictionary();
  const memberName = useMemberName();
  const agents = useStore((s) => s.agents);
  const [at, setAt] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState(0);

  // By kind, then by name, so two that say nearly the same follow each other.
  const wait = [...drafts].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || heading(a, named).localeCompare(heading(b, named)));
  const isSkipped = (d: DraftItem): boolean => skipped.includes(d.id);
  const draft = wait.find((d) => d.id === at) ?? wait.find((d) => !isSkipped(d)) ?? wait[0];
  const rest = wait.filter((d) => d !== draft);
  const next = rest.find((d) => !isSkipped(d)) ?? rest[0];
  const total = done + wait.length;
  const place = Math.min(total, done + rest.filter(isSkipped).length + 1);
  // One that arrives meanwhile never takes the place of the one being read.
  useEffect(() => { setAt(draft?.id ?? null); }, [draft?.id]);

  // The next one is read from its top; no button is focused for the owner.
  const top = useRef<HTMLHeadingElement & HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) { moved.current = false; top.current?.focus(); } }, [draft?.id]);
  const move = (skip: boolean): void => {
    const more = rest.some((d) => !isSkipped(d));
    setSkipped(!more ? [] : skip ? [...skipped, draft.id] : skipped);
    setAt(next?.id ?? null);
    moved.current = true;
  };

  if (!view || !draft) {
    return <div ref={top} tabIndex={-1} role="status" style={{ ...hint, flex: 1, padding: '34px 24px', textAlign: 'center', outline: 'none', background: 'var(--cth-bg)' }}>{t(view ? 'ontology.list.waitingNone' : 'ontology.card.loading')}</div>;
  }
  const term = draft.kind === 'term';
  return (
    <section data-dict-solo="" aria-label={t('ontology.list.waitingTab')} style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', overflowY: 'auto', padding: '34px 24px', background: 'var(--cth-bg)' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: 'var(--cth-ink)' }}>
          <span>{t('ontology.list.approveAt', { place, total })}</span>
          <div aria-hidden style={{ flex: 1, height: 5, borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-line-2)', overflow: 'hidden' }}>
            <div style={{ width: `${(place / total) * 100}%`, height: '100%', borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-indigo)' }} />
          </div>
        </div>
        <div style={{ boxSizing: 'border-box', minHeight: 330, display: 'flex', flexDirection: 'column', padding: '28px 32px', borderRadius: 'var(--cth-r-2xl)', background: 'var(--cth-card)', boxShadow: 'var(--cth-shadow-md)' }}>
          <h2 ref={top} tabIndex={-1} dir="auto" style={{ margin: '0 0 12px', outline: 'none', overflowWrap: 'anywhere', fontSize: term ? 26 : 19, lineHeight: term ? '33px' : '28px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--cth-ink)' }}>{heading(draft, named)}</h2>
          <Unsaved.Provider value={unsaved}>
            <CandidateBlock key={draft.id} page draft={draft} view={view} memberName={memberName} isMichael={(id) => !!agents.find((a) => a.id === id)?.isGod}
              onDecided={() => { setDone(done + 1); move(false); refreshOntology(); }} />
          </Unsaved.Provider>
        </div>
        {next && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 14 }}>
            <span dir="auto" style={{ ...hint, flex: 1, minWidth: 0, ...oneLine }}>{t('ontology.list.approveNext', { name: heading(next, named) })}</span>
            <button type="button" onClick={() => unsaved.leave(() => move(true))} style={{ ...dictLink, flexShrink: 0, fontSize: 13, fontWeight: 600 }}>{t('ontology.list.approveSkip')}</button>
          </div>
        )}
      </div>
    </section>
  );
}

/** A draft in one line: the entry it would add, or the one it would change or retire. */
const heading = (d: DraftItem, named: ApprovedItem[]): string => {
  const about = d.op === 'add' ? d : named.find((i) => i.id === d.target);
  return about ? entryLine(about, named) : d.name;
};
