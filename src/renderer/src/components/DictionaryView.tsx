import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import type { ApprovedItem, DraftItem, OntologyKind } from '@shared/ontology';
import { searchItems } from '@shared/ontologyWords';
import { InfoTip } from './InfoTip';
import { PixelButton } from './PixelButton';
import { hint } from './fieldText';
import { CandidateBlock, useDay } from './OntologyCard';
import {
  Actions, AddEntry, CloseX, DictionarySearch, Entry, Failed, WaitingPill, dictLink, dictSelect, entryBody, entryLine, oneLine,
  useDictionary, useDictionaryCall, useMemberName, useWaiting, useWhoSaid
} from './dictionaryParts';
import { Unsaved, useUnsaved } from './unsavedWords';

const KINDS: Array<{ kind: OntologyKind; key: 'terms' | 'rules' | 'relations' }> = [
  { kind: 'term', key: 'terms' },
  { kind: 'rule', key: 'rules' },
  { kind: 'relation', key: 'relations' }
];
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The business dictionary as a whole screen (docs/designs/dictionary-screen.md):
 * filters, one searchable list, and the entry beside it. It is a tab like the
 * case study's, stays mounted while open, and every edit applies at once: the
 * owner is the approver. Waiting lists every draft at once, with its card's own
 * buttons; the cards still come to Needs you, and one decided here leaves them.
 */
export function DictionaryView() {
  const { t } = useTranslation();
  const day = useDay();
  const who = useWhoSaid();
  const dict = useDictionary();
  const view = useOntology();
  const loaded = view !== null;
  const drafts = useWaiting();
  const memberName = useMemberName();
  const agents = useStore((s) => s.agents);
  const ask = useStore((s) => s.dictionaryAsk);
  const [kind, setKind] = useState<OntologyKind>('term');
  /** Showing the drafts that wait instead of one kind of entry. */
  const [waiting, setWaiting] = useState(false);
  const [by, setBy] = useState<string | null>(null);
  const [only, setOnly] = useState<'new' | 'unused' | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'name' | 'date'>('name');
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'retire' | 'merge' | null>(null);
  const bulk = useDictionaryCall();
  const unsaved = useUnsaved();
  const { leave } = unsaved;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { refreshOntology(); }, []);

  const { items, named, rules } = dict;
  const said = (i: ApprovedItem): string => who(i.evidence[i.evidence.length - 1]);
  const since = new Date(Date.now() - MONTH_MS).toISOString();
  const isNew = (i: ApprovedItem): boolean => i.approvedAt >= since;
  const unused = (i: ApprovedItem): boolean => i.kind === 'term' && !rules.get(i.id)?.length;
  const found = useMemo(() => searchItems(items, q, named), [items, named, q]);
  const hits = found.filter((i) => (!by || said(i) === by) && (only !== 'new' || isNew(i)) && (only !== 'unused' || unused(i)));
  const searching = q.trim() !== '';
  // A search looks at every kind at once; without one, the list shows one kind.
  const rows = searching ? [...hits] : hits.filter((i) => i.kind === kind);
  if (sort === 'date') rows.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  else if (!searching) rows.sort((a, b) => entryLine(a, named).localeCompare(entryLine(b, named)));
  // By kind, then by name, so two that say nearly the same sit together.
  const wait = searchItems(drafts, q, named);
  if (sort === 'date') wait.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else wait.sort((a, b) => KINDS.findIndex((k) => k.kind === a.kind) - KINDS.findIndex((k) => k.kind === b.kind) || heading(a, named).localeCompare(heading(b, named)));
  const listed: Array<{ id: string }> = waiting ? wait : rows;
  const people = [...new Set(items.map(said))].filter(Boolean).sort((a, b) => (a === t('ontology.you') ? -1 : b === t('ontology.you') ? 1 : a.localeCompare(b)));
  const item = waiting ? undefined : items.find((i) => i.id === sel);
  const draft = waiting ? drafts.find((d) => d.id === sel) : undefined;
  const side = !!item || !!draft || adding;
  const title = draft ? heading(draft, named) : item ? entryLine(item, named) : t('ontology.screen.addTitle');
  const long = (draft ?? item ?? { kind: 'term' }).kind !== 'term';
  // An entry retired elsewhere since is no longer picked.
  const chosen = items.filter((i) => picked.includes(i.id));
  const twoTerms = chosen.length === 2 && chosen.every((i) => i.kind === 'term');

  const toRow = (focus = false): void => {
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>('[data-on="true"]');
      scrollIn(list.current, row);
      if (focus) row?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  };
  /** Show an entry with its row in the list, whatever was filtered before. */
  const show = (id: string, of: OntologyKind): void => {
    setAdding(false);
    setWaiting(false);
    setSel(id);
    setQ(''); setBy(null); setOnly(null);
    setKind(of);
    toRow();
  };
  const go = (id: string): void => {
    const to = items.find((i) => i.id === id);
    if (to) leave(() => show(id, to.kind));
  };
  const showWaiting = (): void => leave(() => { setWaiting(true); setQ(''); setBy(null); setOnly(null); closeSide(); clear(); });
  /** Decided: it leaves the list, and the one after it opens. */
  const decidedOne = (id: string): void => {
    const at = wait.findIndex((d) => d.id === id);
    setSel((wait[at + 1] ?? wait[at - 1])?.id ?? null);
    moved.current = true;
    refreshOntology();
  };
  // After the next one is drawn: a frame asked for sooner can come before it.
  const moved = useRef(false);
  useEffect(() => { if (moved.current) { moved.current = false; toRow(true); } }, [sel]);
  // Asked from a marked word, the lookup or Settings; the entries may load after it.
  const asked = useRef(0);
  useEffect(() => {
    if (!ask || asked.current === ask.seq || !loaded) return;
    asked.current = ask.seq;
    if (ask.waiting) showWaiting(); else if (ask.id) go(ask.id);
  }, [ask, loaded]);

  const clear = (): void => { setPicked([]); setConfirm(null); bulk.clear(); };
  const closeSide = (): void => { setSel(null); setAdding(false); };
  // Asked before the change, not after: the entry being edited may be the one that goes.
  const retireAll = (): void => leave(() => {
    void bulk.run(async () => {
      for (const i of chosen) {
        const r = await window.cth.ontologyRetire(i.id);
        // A relationship already went with its term.
        if (!r.ok && r.error !== 'gone') return r;
      }
      return { ok: true };
    }, clear);
  });
  const mergeInto = (stays: ApprovedItem): void => leave(() => {
    const goes = chosen.find((i) => i.id !== stays.id);
    if (goes) void bulk.run(() => window.cth.ontologyMerge(goes.id, stays.id), () => { clear(); setAdding(false); setSel(stays.id); });
  });

  const onKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement;
    if (e.key === 'Escape' && side && !el.matches('input, textarea, select, [data-infotip]')) {
      e.preventDefault();
      closeSide();
      return;
    }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !el.closest('[data-dict-list]')) return;
    e.preventDefault();
    const at = listed.findIndex((r) => r.id === sel);
    const next = listed[Math.min(listed.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) leave(() => { setAdding(false); setSel(next.id); toRow(true); });
  };

  // These narrow the approved entries, so they leave Waiting first.
  const narrow = (go: () => void): void => {
    const apply = (): void => { setWaiting(false); go(); clear(); };
    if (waiting) leave(apply); else apply();
  };
  const filter = (key: string, on: boolean, label: string, count: number, click: () => void): ReactNode => (
    <button key={key} type="button" className="cth-dict-item" aria-pressed={on} onClick={click} style={{
      display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '6px 10px', border: 'none', borderRadius: 'var(--cth-r-md)', cursor: 'pointer', textAlign: 'start',
      fontFamily: 'var(--cth-font-ui)', fontSize: 13, lineHeight: '18px',
      background: on ? 'var(--cth-ink)' : 'transparent', color: on ? 'var(--cth-bg)' : 'var(--cth-ink-2)'
    }}>
      <span dir="auto" style={{ flex: 1, minWidth: 0, ...oneLine }}>{label}</span>
      <span style={{ fontSize: 12, opacity: 0.75 }}>{count}</span>
    </button>
  );

  return (
    <div role="region" aria-label={t('ontology.list.title')} onKeyDown={onKey} style={{ flex: 1, minHeight: 0, display: 'flex', background: 'var(--cth-card)' }}>
      <nav aria-label={t('ontology.screen.filters')} style={{ width: 196, flexShrink: 0, boxSizing: 'border-box', overflowY: 'auto', padding: '16px 10px', borderInlineEnd: '1px solid var(--cth-line)', background: 'var(--cth-card-2)' }}>
        {(drafts.length > 0 || waiting) && <div style={{ marginBottom: 10 }}>{filter('waiting', waiting, t('ontology.list.waitingTab'), wait.length, showWaiting)}</div>}
        {KINDS.map((k) => filter(k.kind, !waiting && !searching && kind === k.kind, t(`ontology.list.${k.key}`), hits.filter((i) => i.kind === k.kind).length, () => leave(() => { setWaiting(false); setKind(k.kind); setQ(''); if (only === 'unused' && k.kind !== 'term') setOnly(null); closeSide(); clear(); })))}
        {items.length > 0 && <>
          <Head>{t('ontology.screen.narrow')}</Head>
          {filter('new', only === 'new', t('ontology.screen.isNew'), items.filter(isNew).length, () => narrow(() => setOnly(only === 'new' ? null : 'new')))}
          {filter('unused', only === 'unused', t('ontology.screen.unused'), items.filter(unused).length, () => narrow(() => { setOnly(only === 'unused' ? null : 'unused'); setKind('term'); }))}
          <Head>{t('ontology.screen.whoSaid')}</Head>
          {people.map((p) => filter(`by:${p}`, by === p, p, items.filter((i) => said(i) === p).length, () => narrow(() => setBy(by === p ? null : p))))}
        </>}
      </nav>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Search keeps its room when the entry is open: the rest moves to a second line. */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', padding: '14px 18px 12px' }}>
          <div style={{ flex: '1 1 240px', maxWidth: 460, display: 'flex' }}>
            <DictionarySearch big value={q} onChange={(v) => { setQ(v); clear(); }} label={t('ontology.screen.search')} />
          </div>
          <InfoTip text={t('ontology.list.tip')} />
          {!waiting && <WaitingPill onOpen={showWaiting} />}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginInlineStart: 'auto' }}>
            <select className="cth-input" aria-label={t('ontology.screen.sort')} value={sort} onChange={(e) => setSort(e.target.value === 'date' ? 'date' : 'name')} style={{ ...dictSelect, height: 32 }}>
              <option value="name">{t('ontology.screen.byName')}</option>
              <option value="date">{t('ontology.screen.byDate')}</option>
            </select>
            <PixelButton variant="primary" size="md" onClick={() => leave(() => { setSel(null); setAdding(true); })}>{t('ontology.list.addButton')}</PixelButton>
          </div>
        </div>
        {chosen.length > 0 && (
          <div role="group" aria-label={t('ontology.screen.picked', { count: chosen.length })} style={{ margin: '0 18px 10px', padding: '8px 12px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-bg)', fontSize: 12.5, color: 'var(--cth-ink)' }}>
            <Actions top={0}>
              {confirm === 'merge' && twoTerms ? <>
                <span>{t('ontology.screen.whichStays')}</span>
                {chosen.map((c) => <PixelButton key={c.id} variant="secondary" size="sm" disabled={bulk.busy} onClick={() => mergeInto(c)}>{c.name}</PixelButton>)}
              </> : confirm === 'retire' ? <>
                <span>{t('ontology.screen.retireMany', { count: chosen.length })}</span>
                {chosen.some((i) => i.kind === 'term') && <InfoTip text={t('ontology.list.retireTermTip')} />}
                <PixelButton variant="destructive" size="sm" disabled={bulk.busy} onClick={retireAll}>{t('ontology.list.retireYes')}</PixelButton>
              </> : <>
                <span role="status">{t('ontology.screen.picked', { count: chosen.length })}</span>
                {twoTerms && <PixelButton variant="secondary" size="sm" onClick={() => setConfirm('merge')}>{t('ontology.card.merge')}</PixelButton>}
                <PixelButton variant="secondary" size="sm" onClick={() => setConfirm('retire')}>{t('ontology.list.retire')}</PixelButton>
              </>}
              <button type="button" disabled={bulk.busy} style={dictLink} onClick={() => (confirm ? (setConfirm(null), bulk.clear()) : clear())}>{t(confirm ? 'ontology.list.cancel' : 'ontology.screen.clear')}</button>
            </Actions>
            <Failed>{bulk.error}</Failed>
          </div>
        )}
        <div ref={list} data-dict-list="" style={{ flex: 1, minHeight: 0, overflowY: 'auto', borderTop: '1px solid var(--cth-line)' }}>
          {waiting && wait.map((d) => (
            <div key={d.id} className="cth-dict-line" data-on={d.id === sel} style={{ borderBottom: '1px solid var(--cth-line)' }}>
              <button type="button" aria-expanded={d.id === sel} onClick={() => leave(() => { setAdding(false); setSel(d.id === sel ? null : d.id); })} style={{ width: '100%', display: 'flex', alignItems: 'baseline', gap: 16, padding: '10px 18px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
                <span dir="auto" style={{ ...entryBody, ...(d.kind === 'term' ? { fontWeight: 600, width: side ? 140 : 190, flexShrink: 0 } : { flex: 1, minWidth: 0 }) }}>{heading(d, named)}</span>
                {d.kind === 'term' && <span dir="auto" style={{ ...entryBody, color: 'var(--cth-ink-2)', flex: 1, minWidth: 0, ...(side ? oneLine : {}) }}>{d.definition}</span>}
                <span style={{ ...hint, flexShrink: 0, ...(side ? {} : { width: 78 }) }}>{t(d.op === 'add' ? `ontology.kind.${d.kind}` : `ontology.card.op.${d.op}`)}</span>
                {!side && <>
                  <span dir="auto" style={{ ...hint, width: 62, flexShrink: 0, ...oneLine }}>{who(d.evidence[d.evidence.length - 1])}</span>
                  <span style={{ ...hint, width: 88, flexShrink: 0, textAlign: 'end' }}>{day(d.createdAt)}</span>
                </>}
              </button>
            </div>
          ))}
          {!waiting && rows.map((i) => {
            const on = i.id === sel;
            const uses = rules.get(i.id)?.length ?? 0;
            const line = entryLine(i, named);
            return (
              <div key={i.id} className="cth-dict-line" data-on={on} style={{ display: 'flex', alignItems: 'flex-start', gap: 4, paddingInlineStart: 14, borderBottom: '1px solid var(--cth-line)' }}>
                <label style={{ display: 'grid', placeItems: 'center', width: 28, height: 40, flexShrink: 0, cursor: 'pointer' }}>
                  <input type="checkbox" aria-label={t('ontology.screen.pick', { name: line })} checked={picked.includes(i.id)} disabled={bulk.busy}
                    onChange={() => { setConfirm(null); bulk.clear(); setPicked((p) => (p.includes(i.id) ? p.filter((x) => x !== i.id) : [...p, i.id])); }}
                    style={{ width: 15, height: 15, margin: 0, accentColor: 'var(--cth-indigo)' }} />
                </label>
                <button type="button" aria-expanded={on} onClick={() => leave(() => { setAdding(false); setSel(on ? null : i.id); })} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 16, padding: '10px 18px 10px 4px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
                  {i.kind === 'term' ? <>
                    <span dir="auto" style={{ ...entryBody, fontWeight: 600, width: side ? 140 : 190, flexShrink: 0 }}>{i.name}</span>
                    <span dir="auto" style={{ ...entryBody, color: 'var(--cth-ink-2)', flex: 1, minWidth: 0, ...(side ? oneLine : {}) }}>{i.definition}</span>
                  </> : <span dir="auto" style={{ ...entryBody, flex: 1, minWidth: 0 }}>{line}</span>}
                  {searching && i.kind !== 'term' && <span style={{ ...hint, flexShrink: 0 }}>{t(`ontology.kind.${i.kind}`)}</span>}
                  {!side && <>
                    <span style={{ ...hint, width: 54, flexShrink: 0 }}>{uses > 0 ? t('ontology.screen.rules', { count: uses }) : ''}</span>
                    <span dir="auto" style={{ ...hint, width: 62, flexShrink: 0, ...oneLine }}>{said(i)}</span>
                    <span style={{ ...hint, width: 88, flexShrink: 0, textAlign: 'end' }}>{day(i.approvedAt)}</span>
                  </>}
                </button>
              </div>
            );
          })}
          {!listed.length && <div role={waiting ? 'status' : undefined} style={{ ...hint, padding: '18px 20px' }}>{t(!loaded ? 'ontology.card.loading' : waiting && !searching ? 'ontology.list.waitingNone' : searching || by || only ? 'ontology.word.nothing' : 'ontology.list.none')}</div>}
        </div>
      </div>
      {side && (
        <aside aria-label={title} style={{ width: 'min(400px, 38%)', flexShrink: 0, boxSizing: 'border-box', overflowY: 'auto', borderInlineStart: '1px solid var(--cth-line)', padding: '18px 22px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
            <h2 dir="auto" style={{ flex: 1, minWidth: 0, margin: 0, overflowWrap: 'anywhere', fontSize: long ? 16 : 20, lineHeight: long ? '23px' : '26px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--cth-ink)' }}>
              {title}
            </h2>
            <CloseX onClick={closeSide} />
          </div>
          <Unsaved.Provider value={unsaved}>{draft && view
            ? <CandidateBlock key={draft.id} page draft={draft} view={view} memberName={memberName} isMichael={(id) => !!agents.find((a) => a.id === id)?.isGod} onDecided={() => decidedOne(draft.id)} />
            : item
            ? <Entry key={item.id} item={item} dict={dict} onOpen={go} onGone={(next) => setSel(next ?? null)} />
            : <AddEntry kind={kind} terms={items.filter((i) => i.kind === 'term')} onDone={(added) => { if (added?.id) show(added.id, added.kind); else setAdding(false); }} />}</Unsaved.Provider>
        </aside>
      )}
    </div>
  );
}

/** A draft in one line: the entry it would add, or the one it would change or retire. */
const heading = (d: DraftItem, named: ApprovedItem[]): string => {
  const about = d.op === 'add' ? d : named.find((i) => i.id === d.target);
  return about ? entryLine(about, named) : d.name;
};

const Head = ({ children }: { children: ReactNode }) => <div style={{ ...hint, fontWeight: 600, padding: '18px 10px 5px' }}>{children}</div>;

/** Scroll the list to a row and nothing else: scrollIntoView moves the whole window. */
function scrollIn(box: HTMLElement | null, el: HTMLElement | null | undefined): void {
  if (!box || !el) return;
  const b = box.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const by = r.top < b.top ? r.top - b.top : r.bottom > b.bottom ? r.bottom - b.bottom : 0;
  if (by) box.scrollBy({ top: by });
}
