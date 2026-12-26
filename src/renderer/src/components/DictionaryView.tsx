import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import type { ApprovedItem, OntologyKind } from '@shared/ontology';
import { plainTitle, toCheck } from '@shared/ontologyPlain';
import { searchItems } from '@shared/ontologyWords';
import { InfoTip } from './InfoTip';
import { PixelButton } from './PixelButton';
import { hint } from './fieldText';
import { useDay } from './OntologyCard';
import { DictionaryApprove } from './DictionaryApprove';
import { DictionaryCheck } from './DictionaryCheck';
import { HandbookWay } from './DictionaryHandbook';
import { RulesWay, WhenWay } from './DictionaryWays';
import { DeptTag } from './MemberDept';
import {
  Actions, AddEntry, CloseX, DictionarySearch, Entry, Failed, WaitingPill, dictLink, dictSelect, entryBody, entryLine, oneLine,
  useDictionary, useDictionaryCall, useOnce, useWaiting, useWhoSaid
} from './dictionaryParts';
import { Unsaved, useUnsaved } from './unsavedWords';

const KINDS: Array<{ kind: OntologyKind; key: 'terms' | 'rules' | 'relations' }> = [
  { kind: 'term', key: 'terms' },
  { kind: 'rule', key: 'rules' },
  { kind: 'relation', key: 'relations' }
];
/** The ways to read it: three easy screens, then every entry with its filters. */
const WAYS = ['when', 'rules', 'book', 'all'] as const;
type Way = typeof WAYS[number];
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The business dictionary as a whole screen (docs/designs/dictionary-screen.md):
 * four easy ways to read it (section 6), then filters and one searchable list
 * of every entry, with the entry beside whichever is open. It is a tab like the
 * case study's, stays mounted while open, and every edit applies at once: the
 * owner is the approver. What still needs their approval is under To approve
 * (DictionaryApprove); the cards still come to Needs you.
 */
export function DictionaryView() {
  const { t } = useTranslation();
  const day = useDay();
  const who = useWhoSaid();
  const dict = useDictionary();
  const loaded = useOntology() !== null;
  const drafts = useWaiting();
  const once = useOnce();
  const ask = useStore((s) => s.dictionaryAsk);
  const [way, setWay] = useState<Way>('when');
  /** Reading the short lines that wait for the owner's one check. */
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(0);
  const [kind, setKind] = useState<OntologyKind>('term');
  /** Showing To approve, or the drafts seen once, instead of the entries. */
  const [waiting, setWaiting] = useState<false | 'approve' | 'once'>(false);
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
  const asked = useRef(0);
  const ready = toCheck(items);
  // An office whose entries have no short lines yet starts on the list.
  const opened = useRef(false);
  useEffect(() => {
    if (!loaded || opened.current) return;
    opened.current = true;
    if (items.length && !ready.length && !items.some((i) => i.plain?.when) && !asked.current) setWay('all');
  }, [loaded]);
  const said = (i: ApprovedItem) => who(i.evidence[i.evidence.length - 1]);
  const since = new Date(Date.now() - MONTH_MS).toISOString();
  const isNew = (i: ApprovedItem): boolean => i.approvedAt >= since;
  const unused = (i: ApprovedItem): boolean => i.kind === 'term' && !rules.get(i.id)?.length;
  const found = useMemo(() => searchItems(items, q, named), [items, named, q]);
  const hits = found.filter((i) => (!by || said(i).id === by) && (only !== 'new' || isNew(i)) && (only !== 'unused' || unused(i)));
  const searching = q.trim() !== '';
  // A search looks at every kind at once; without one, the list shows one kind.
  const rows = searching ? [...hits] : hits.filter((i) => i.kind === kind);
  if (sort === 'date') rows.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  else if (!searching) rows.sort((a, b) => entryLine(a, named).localeCompare(entryLine(b, named)));
  const people = [...new Map(items.map((i) => [said(i).id, said(i)])).values()].filter((p) => p.name).sort((a, b) => (a.id === 'owner' ? -1 : b.id === 'owner' ? 1 : a.line.localeCompare(b.line)));
  const item = waiting || checking ? undefined : items.find((i) => i.id === sel);
  const side = !!item || adding;
  const title = item ? plainTitle(item, named) : t('ontology.screen.addTitle');
  const long = !!item && item.kind !== 'term' && !item.plain;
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
    setWaiting(false); setChecking(false);
    setWay('all');
    setSel(id);
    setQ(''); setBy(null); setOnly(null);
    setKind(of);
    toRow();
  };
  const go = (id: string): void => {
    const to = items.find((i) => i.id === id);
    if (to) leave(() => show(id, to.kind));
  };
  /** An entry beside an easy screen: that screen stays. */
  const open = (id: string): void => leave(() => { setAdding(false); setSel(id === sel ? null : id); });
  const goWay = (to: Way): void => { if (to === way && !waiting && !checking) return; leave(() => { setWay(to); setWaiting(false); setChecking(false); setChecked(0); closeSide(); clear(); }); };
  const showWaiting = (which: 'approve' | 'once' = 'approve'): void => leave(() => { if (waiting === which) return; setWay('all'); setChecking(false); setWaiting(which); setQ(''); setBy(null); setOnly(null); closeSide(); clear(); });
  // Asked from a marked word, the lookup or Settings; the entries may load after it.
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

  const page = { dict, sel, onOpen: open, onAll: () => goWay('all') };
  const onKey = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement;
    if (e.key === 'Escape' && side && !el.matches('input, textarea, select, [data-infotip]')) {
      e.preventDefault();
      closeSide();
      return;
    }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !el.closest('[data-dict-list]')) return;
    e.preventDefault();
    const at = rows.findIndex((r) => r.id === sel);
    const next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (next) leave(() => { setAdding(false); setSel(next.id); toRow(true); });
  };

  // These narrow the approved entries, so they leave To approve first.
  const narrow = (go: () => void): void => {
    const apply = (): void => { setWaiting(false); go(); clear(); };
    if (waiting) leave(apply); else apply();
  };
  const filter = (key: string, on: boolean, label: string, count: number, click: () => void, { mine = false, dept }: { mine?: boolean; dept?: string } = {}): ReactNode => (
    <button key={key} type="button" className="cth-dict-item" aria-pressed={on} onClick={click} style={{
      display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '6px 10px', border: 'none', borderRadius: 'var(--cth-r-md)', cursor: 'pointer', textAlign: 'start',
      fontFamily: 'var(--cth-font-ui)', fontSize: 13, lineHeight: '18px',
      background: on ? 'var(--cth-ink)' : 'transparent', color: on ? 'var(--cth-bg)' : 'var(--cth-ink-2)'
    }}>
      <span dir="auto" title={dept ? `${label}, ${dept}` : undefined} style={{ flex: 1, minWidth: 0, ...oneLine }}>{label}<DeptTag dept={dept} on={on} /></span>
      <span style={mine && count ? needsOwner : { fontSize: 12, opacity: 0.75 }}>{count}</span>
    </button>
  );

  return (
    <div role="region" aria-label={t('ontology.list.title')} onKeyDown={onKey} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--cth-card)' }}>
      <div className="cth-dict-ways">
        <div role="group" aria-label={t('ontology.ways.label')}>
          {WAYS.map((w) => <button key={w} type="button" data-dict-way={w} aria-pressed={way === w && !checking} onClick={() => goWay(w)}>{t(`ontology.ways.${w}`, { count: items.length })}</button>)}
        </div>
        <InfoTip text={t('ontology.list.tip')} />
        <WaitingPill onOpen={() => showWaiting()} />
        <PixelButton variant={way === 'all' ? 'primary' : 'secondary'} size="md" style={{ marginInlineStart: 'auto' }} onClick={() => leave(() => { setWaiting(false); setChecking(false); setSel(null); setAdding(true); })}>{t('ontology.list.addButton')}</PixelButton>
      </div>
      {!checking && (ready.length > 0 || checked > 0) && !waiting && (
        <div role="status" className="cth-dict-ready" data-done={!ready.length}>
          <span>{ready.length ? t('ontology.check.ready', { count: ready.length }) : t('ontology.check.done', { count: checked })}</span>
          {ready.length > 0 && <PixelButton variant="primary" size="sm" onClick={() => leave(() => { closeSide(); clear(); setChecking(true); })}>{t('ontology.check.open')}</PixelButton>}
        </div>
      )}
      {/* Nothing approved yet is not nothing at all: say what the team has so far. */}
      {!items.length && once.length > 0 && !waiting && !checking && (
        <div role="status" className="cth-dict-ready" data-quiet="">
          <span>{t('ontology.list.onceReady', { count: once.length })}</span>
          <PixelButton variant="secondary" size="sm" onClick={() => showWaiting('once')}>{t('ontology.list.onceOpen')}</PixelButton>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      {checking && <Unsaved.Provider value={unsaved}><DictionaryCheck items={ready} dict={dict} onDone={(count) => { setChecking(false); if (count) { setChecked(count); setWay('when'); } }} /></Unsaved.Provider>}
      {!checking && way !== 'all' && (
        <div key={way} data-dict-page={way} style={{ flex: 1, minWidth: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          {!loaded ? <div style={{ ...hint, padding: '18px 26px' }}>{t('ontology.card.loading')}</div>
            : way === 'when' ? <WhenWay {...page} /> : way === 'rules' ? <RulesWay {...page} /> : <HandbookWay {...page} />}
        </div>
      )}
      {!checking && way === 'all' && <>
      <nav aria-label={t('ontology.screen.filters')} style={{ width: 196, flexShrink: 0, boxSizing: 'border-box', overflowY: 'auto', padding: '16px 10px', borderInlineEnd: '1px solid var(--cth-line)', background: 'var(--cth-card-2)' }}>
        {(drafts.length > 0 || waiting === 'approve') && <div style={{ marginBottom: 10 }}>{filter('waiting', waiting === 'approve', t('ontology.list.waitingTab'), drafts.length, () => showWaiting(), { mine: true })}</div>}
        {KINDS.map((k) => filter(k.kind, !waiting && !searching && kind === k.kind, t(`ontology.list.${k.key}`), hits.filter((i) => i.kind === k.kind).length, () => leave(() => { setWaiting(false); setKind(k.kind); setQ(''); if (only === 'unused' && k.kind !== 'term') setOnly(null); closeSide(); clear(); })))}
        {(once.length > 0 || waiting === 'once') && <div style={{ marginTop: 10 }}>{filter('once', waiting === 'once', t('ontology.list.onceTab'), once.length, () => showWaiting('once'))}</div>}
        {items.length > 0 && <>
          <Head>{t('ontology.screen.narrow')}</Head>
          {filter('new', only === 'new', t('ontology.screen.isNew'), items.filter(isNew).length, () => narrow(() => setOnly(only === 'new' ? null : 'new')))}
          {filter('unused', only === 'unused', t('ontology.screen.unused'), items.filter(unused).length, () => narrow(() => { setOnly(only === 'unused' ? null : 'unused'); setKind('term'); }))}
          <Head>{t('ontology.screen.whoSaid')}</Head>
          {people.map((p) => filter(`by:${p.id}`, by === p.id, p.name, items.filter((i) => said(i).id === p.id).length, () => narrow(() => setBy(by === p.id ? null : p.id)), { dept: p.dept }))}
        </>}
      </nav>
      {waiting ? <DictionaryApprove key={waiting} once={waiting === 'once'} unsaved={unsaved} /> : <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Search keeps its room when the entry is open: the rest moves to a second line. */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', padding: '14px 18px 12px' }}>
          <div style={{ flex: '1 1 240px', maxWidth: 460, display: 'flex' }}>
            <DictionarySearch big value={q} onChange={(v) => { setQ(v); clear(); }} label={t('ontology.screen.search')} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginInlineStart: 'auto' }}>
            <select className="cth-input" aria-label={t('ontology.screen.sort')} value={sort} onChange={(e) => setSort(e.target.value === 'date' ? 'date' : 'name')} style={{ ...dictSelect, height: 32 }}>
              <option value="name">{t('ontology.screen.byName')}</option>
              <option value="date">{t('ontology.screen.byDate')}</option>
            </select>
          </div>
        </div>
        {chosen.length > 0 && (
          <div role="group" aria-label={t('ontology.screen.picked', { count: chosen.length })} style={{ margin: '0 18px 10px', padding: '8px 12px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-bg)', fontSize: 12.5, color: 'var(--cth-ink)' }}>
            <Actions top={0}>
              {confirm === 'merge' && twoTerms ? <>
                <span>{t('ontology.screen.whichStays')}</span>
                {chosen.map((c) => <PixelButton key={c.id} variant="secondary" size="sm" disabled={bulk.busy} onClick={() => mergeInto(c)}>{entryLine(c, named)}</PixelButton>)}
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
          {rows.map((i) => {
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
                <button type="button" aria-expanded={on} onClick={() => open(i.id)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 16, padding: '10px 18px 10px 4px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
                  {i.kind === 'term' ? <>
                    <span dir="auto" style={{ ...entryBody, fontWeight: 600, width: side ? 140 : 190, flexShrink: 0 }}>{line}</span>
                    <span dir="auto" style={{ ...entryBody, color: 'var(--cth-ink-2)', flex: 1, minWidth: 0, ...(side ? oneLine : {}) }}>{i.definition}</span>
                  </> : <span dir="auto" style={{ ...entryBody, flex: 1, minWidth: 0 }}>{line}</span>}
                  {searching && i.kind !== 'term' && <span style={{ ...hint, flexShrink: 0 }}>{t(`ontology.kind.${i.kind}`)}</span>}
                  {!side && <>
                    <span style={{ ...hint, width: 54, flexShrink: 0 }}>{uses > 0 ? t('ontology.screen.rules', { count: uses }) : ''}</span>
                    <span dir="auto" title={said(i).line} style={{ ...hint, width: 122, flexShrink: 0, ...oneLine }}>{said(i).name}<DeptTag dept={said(i).dept} /></span>
                    <span style={{ ...hint, width: 88, flexShrink: 0, textAlign: 'end' }}>{day(i.approvedAt)}</span>
                  </>}
                </button>
              </div>
            );
          })}
          {!rows.length && <div style={{ ...hint, padding: '18px 20px' }}>{t(!loaded ? 'ontology.card.loading' : searching || by || only ? 'ontology.word.nothing' : 'ontology.list.none')}</div>}
        </div>
      </div>}
      </>}
      {side && (
        <aside aria-label={title} style={{ width: 'min(400px, 38%)', flexShrink: 0, boxSizing: 'border-box', overflowY: 'auto', borderInlineStart: '1px solid var(--cth-line)', padding: '18px 22px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
            <h2 dir="auto" style={{ flex: 1, minWidth: 0, margin: 0, overflowWrap: 'anywhere', fontSize: long ? 16 : 20, lineHeight: long ? '23px' : '26px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--cth-ink)' }}>
              {title}
            </h2>
            <CloseX onClick={closeSide} />
          </div>
          <Unsaved.Provider value={unsaved}>{item
            ? <Entry key={item.id} item={item} dict={dict} onOpen={way === 'all' ? go : open} onGone={(next) => setSel(next ?? null)} />
            : <AddEntry kind={kind} terms={items.filter((i) => i.kind === 'term')} onDone={(added) => { if (!added?.id) setAdding(false); else if (way === 'all') show(added.id, added.kind); else { setAdding(false); setSel(added.id); } }} />}</Unsaved.Provider>
        </aside>
      )}
      </div>
    </div>
  );
}

const needsOwner: CSSProperties = {
  minWidth: 20, boxSizing: 'border-box', padding: '1px 6px', borderRadius: 'var(--cth-r-pill)', textAlign: 'center',
  background: 'var(--cth-coral-strong)', color: 'var(--cth-on-coral)', fontFamily: 'var(--cth-font-mono)', fontSize: 11, fontWeight: 600, lineHeight: '16px'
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
