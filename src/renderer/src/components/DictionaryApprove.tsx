import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import { shownName, type ApprovedItem, type DraftItem, type OntologyKind, type OntologyView } from '@shared/ontology';
import { hint } from './fieldText';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { CandidateBlock } from './OntologyCard';
import { dictLink, entryLine, oneLine, useDictionary, useMemberName, useOnce, useWaiting } from './dictionaryParts';
import { Unsaved, type useUnsaved } from './unsavedWords';

/** How long a decided entry stays, saying what was chosen, before the next. */
const SHOWN_MS = 800;
const ORDER: OntologyKind[] = ['term', 'rule', 'relation'];

/**
 * The dictionary's "To approve" (docs/designs/dictionary-screen.md): every
 * draft that needs the owner, one at a time, with its card's own buttons. What
 * was chosen shows where the buttons were (owner, 2026-12-25: a blink hid it),
 * then the next slides in. Skip for now moves on without deciding; skipped ones come round again at
 * the end. How far they got is kept only while this is on screen.
 * With `once`, the same for the drafts only one piece of work shows.
 */
export function DictionaryApprove({ unsaved, once = false }: { unsaved: ReturnType<typeof useUnsaved>; once?: boolean }) {
  const { t } = useTranslation();
  const view = useOntology();
  const waiting = useWaiting();
  const seenOnce = useOnce();
  const drafts = once ? seenOnce : waiting;
  const { named } = useDictionary();
  const memberName = useMemberName();
  const agents = useStore((s) => s.agents);
  const [at, setAt] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState(0);
  /** What the last decision was, over the one being read. */
  const [last, setLast] = useState<{ how: string; words: string } | null>(null);
  const decided = useStore((s) => s.ontologyDecided);

  // By kind, then by name, so two that say nearly the same follow each other.
  const wait = [...drafts].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || heading(a, named).localeCompare(heading(b, named)));
  const isSkipped = (d: DraftItem): boolean => skipped.includes(d.id);
  // The one on screen as it was read: decided, it is no longer a draft, and
  // stays on screen until the next takes its place.
  const read = useRef<{ draft: DraftItem; title: string; view: OntologyView } | null>(null);
  const outcome = at && read.current?.draft.id === at ? decided[at] : undefined;
  // One that a second piece of work raises while it is being read stays too.
  const draft = outcome ? read.current!.draft : wait.find((d) => d.id === at) ?? (once ? waiting.find((d) => d.id === at) : undefined) ?? wait.find((d) => !isSkipped(d)) ?? wait[0];
  if (draft && view && !outcome) read.current = { draft, title: heading(draft, named), view };
  const rest = wait.filter((d) => d !== draft);
  const next = rest.find((d) => !isSkipped(d)) ?? rest[0];
  const total = done + rest.length + 1;
  const place = Math.min(total, done + rest.filter(isSkipped).length + 1);
  // One that arrives meanwhile never takes the place of the one being read.
  useEffect(() => { setAt(draft?.id ?? null); }, [draft?.id]);

  // The next one is read from its top; no button is focused for the owner.
  const page = useRef<HTMLElement>(null);
  const top = useRef<HTMLHeadingElement & HTMLDivElement>(null);
  const moved = useRef(false);
  const turned = useRef(false);
  useEffect(() => { if (moved.current) { moved.current = false; top.current?.focus(); page.current?.scrollTo(0, 0); } }, [draft?.id]);
  const move = (skip: boolean): void => {
    const more = rest.some((d) => !isSkipped(d));
    setSkipped(!more ? [] : skip ? [...skipped, draft.id] : skipped);
    setAt(next?.id ?? null);
    moved.current = turned.current = true;
  };
  const words = !outcome ? '' : outcome.how === 'merged' ? t('ontology.card.answer.merged', { name: read.current!.title, into: outcome.into }) : t(`ontology.card.answer.${outcome.how}`, { name: read.current!.title });
  const goOn = useRef(() => {});
  goOn.current = () => { setLast({ how: outcome!.how, words }); setDone(done + 1); move(false); };
  useEffect(() => {
    if (!outcome) return;
    const timer = setTimeout(() => goOn.current(), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [outcome]);
  const before = last && !outcome && (
    <div data-dict-last="" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: tone(last.how).ink }}>
      <Icon name={tone(last.how).icon} size={0.9} /><span dir="auto" style={{ minWidth: 0, ...oneLine }}>{last.words}</span>
    </div>
  );

  if (!view || !draft) {
    return (
      <div ref={top} tabIndex={-1} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '34px 24px', outline: 'none', background: 'var(--cth-bg)' }}>
        {before && <div style={{ maxWidth: '100%', marginBottom: 12 }}>{before}</div>}
        <div role="status" style={hint}>{t(!view ? 'ontology.card.loading' : once ? 'ontology.list.onceNone' : 'ontology.list.waitingNone')}</div>
      </div>
    );
  }
  const term = draft.kind === 'term';
  const look = outcome && tone(outcome.how);
  return (
    <section ref={page} data-dict-solo="" aria-label={t(once ? 'ontology.list.onceTab' : 'ontology.list.waitingTab')} style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', overflowY: 'auto', padding: '34px 24px', background: 'var(--cth-bg)' }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 10, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: 'var(--cth-ink)' }}>
          <span>{t(once ? 'ontology.list.onceAt' : 'ontology.list.approveAt', { place, total })}{once && <>{' '}<InfoTip text={t('ontology.list.onceTip')} /></>}</span>
          <div aria-hidden style={{ flex: 1, height: 5, borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-line-2)', overflow: 'hidden' }}>
            <div style={{ width: `${(place / total) * 100}%`, height: '100%', borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-indigo)', transition: 'width var(--cth-dur-base) var(--cth-ease)' }} />
          </div>
        </div>
        {/* Its place is kept, so the card and its buttons never jump. */}
        <div style={{ height: 18, marginBottom: 10 }}>{before}</div>
        <div key={draft.id} className={turned.current ? 'cth-dict-next' : undefined} style={{ boxSizing: 'border-box', minHeight: 330, display: 'flex', flexDirection: 'column', padding: '28px 32px', borderRadius: 'var(--cth-r-2xl)', background: 'var(--cth-card)', boxShadow: look ? `0 0 0 2px ${look.line}, var(--cth-shadow-md)` : 'var(--cth-shadow-md)' }}>
          <h2 ref={top} tabIndex={-1} dir="auto" style={{ margin: '0 0 12px', outline: 'none', overflowWrap: 'anywhere', fontSize: term ? 26 : 19, lineHeight: term ? '33px' : '28px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--cth-ink)' }}>{read.current!.title}</h2>
          <Unsaved.Provider value={unsaved}>
            <CandidateBlock key={draft.id} page draft={draft} view={read.current!.view} memberName={memberName} isMichael={(id) => !!agents.find((a) => a.id === id)?.isGod}
              onDecided={refreshOntology}
              result={look && (
                <div role="status" className="cth-dict-nod" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 16px', borderRadius: 'var(--cth-r-lg)', background: look.soft, color: look.ink, fontSize: 15, fontWeight: 600 }}>
                  <Icon name={look.icon} size={1.1} />{outcome!.how === 'merged' ? t('ontology.list.approveNod.merged', { into: outcome!.into }) : t(`ontology.list.approveNod.${outcome!.how}`)}
                </div>
              )} />
          </Unsaved.Provider>
        </div>
        {next && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 14, visibility: outcome ? 'hidden' : undefined }}>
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
  return about ? entryLine(about, named) : shownName(d.name);
};

/** Green for what went in, plain for what did not. */
const tone = (how: string): { icon: 'check' | 'x'; ink: string; soft: string; line: string } => (how === 'approved' || how === 'merged'
  ? { icon: 'check', ink: 'var(--cth-green-text)', soft: 'var(--cth-green-soft)', line: 'var(--cth-green)' }
  : { icon: how === 'rejected' ? 'x' : 'check', ink: 'var(--cth-ink-2)', soft: 'var(--cth-neutral-soft)', line: 'var(--cth-ink-3)' });
