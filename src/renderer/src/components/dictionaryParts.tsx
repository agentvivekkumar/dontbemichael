import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import { itemLine, shownName, type ApprovedItem, type DraftItem, type OntologyItem, type OntologyKind, type PastItem } from '@shared/ontology';
import { rulesByTerm, termsIn, wordMatcher } from '@shared/ontologyWords';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { PixelButton } from './PixelButton';
import { fieldLabel, hint } from './fieldText';
import { OntologyFieldsForm, fieldsOf, formFrom, formReady, useDay, whoLine, whoSaid, type FormValues } from './OntologyCard';
import { useMemberDept } from './MemberDept';
import { StanceTag, WhenThen } from './plainParts';
import { useKeep } from './unsavedWords';

/**
 * What the business dictionary's own tab, the meaning beside a marked word and
 * the lookup share (docs/designs/dictionary-screen.md): the entries, the
 * owner's edits, which apply at once, and one entry read in full.
 */

export interface Dictionary {
  items: ApprovedItem[];
  history: PastItem[];
  /** Every entry there is or was: a relationship may name a retired term. */
  named: ApprovedItem[];
  rules: Map<string, ApprovedItem[]>;
  unmarked: ReadonlySet<string>;
}

export function useDictionary(): Dictionary {
  const view = useOntology();
  return useMemo(() => {
    const items = view?.approved ?? [];
    const history = view?.history ?? [];
    return { items, history, named: [...items, ...history], rules: rulesByTerm(items), unmarked: new Set(view?.unmarked ?? []) };
  }, [view]);
}

/** An entry as one line: a term's name, a rule's words, a relationship's sentence. */
export const entryLine = (i: OntologyItem, named: ApprovedItem[]): string => shownName(i.kind === 'term' ? i.name : itemLine(i, named));

/** A member's name, on the team now or before. */
export function useMemberName(): (id: string) => string | undefined {
  const agents = useStore((s) => s.agents);
  const restorable = useStore((s) => s.restorableAgents);
  return (id) => agents.find((a) => a.id === id)?.name ?? restorable.find((a) => a.id === id)?.name;
}

/** Who said an entry last: "You", or the member's name and department; `line` is both as text. */
export function useWhoSaid(): (e: ApprovedItem['evidence'][number] | undefined) => { id: string; name: string; dept?: string; line: string } {
  const { t } = useTranslation();
  const name = useMemberName();
  const dept = useMemberDept();
  return (e) => {
    const w = e ? whoSaid(e, name, dept, (k) => t(k)) : { id: '', name: '' };
    return { ...w, line: whoLine(w, (k, o) => t(k, o)) };
  };
}

type Result = { ok: boolean; id?: string; error?: string } | null;

/** One change at a time, with the reason in plain words when it is not saved. */
export function useDictionaryCall() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (call: () => Promise<Result>, done: (r: NonNullable<Result>) => void): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await call().catch(() => null);
    setBusy(false);
    refreshOntology();
    if (!r?.ok) { setError(t(r?.error === 'invalid' ? 'ontology.list.invalid' : r?.error === 'gone' ? 'ontology.list.gone' : 'ontology.list.failed')); return; }
    done(r);
  };
  return { busy, error, run, clear: () => setError(null) };
}

/** The drafts that wait on the owner, without the ones decided a moment ago. */
export function useWaiting(): DraftItem[] {
  const view = useOntology();
  const decided = useStore((s) => s.ontologyDecided);
  return useMemo(() => (view?.drafts ?? []).filter((d) => !decided[d.id]), [view, decided]);
}

/** The drafts only one piece of work shows: nothing asks the owner about them,
 *  but they may decide one early. */
export function useOnce(): DraftItem[] {
  const view = useOntology();
  const decided = useStore((s) => s.ontologyDecided);
  return useMemo(() => (view?.once ?? []).filter((d) => !decided[d.id]), [view, decided]);
}

/** How many drafts need the owner's approval; a click opens them in the dictionary. */
export function WaitingPill({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const count = useWaiting().length;
  if (!count) return null;
  return (
    <button type="button" onClick={onOpen} aria-label={t('ontology.list.waitingOpen', { count })} style={{ ...pill, border: 'none', cursor: 'pointer' }}>
      {t('ontology.list.waiting', { count })}
    </button>
  );
}

export function DictionarySearch({ value, onChange, label, big = false }: { value: string; onChange: (v: string) => void; label: string; big?: boolean }) {
  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <span aria-hidden style={{ position: 'absolute', insetInlineStart: big ? 11 : 9, top: 0, bottom: 0, display: 'grid', placeItems: 'center', color: 'var(--cth-ink-3)', pointerEvents: 'none' }}><Icon name="search" size={big ? 0.95 : 0.85} /></span>
      <input type="search" className="cth-input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label}
        style={{ width: '100%', boxSizing: 'border-box', height: big ? 38 : 30, padding: big ? '0 12px 0 34px' : '0 10px 0 29px', border: 'none', outline: 'none', background: 'var(--cth-card)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)', fontSize: big ? 13.5 : 12.5 }} />
    </div>
  );
}

export function CloseX({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" aria-label={t('common.close')} onClick={onClick} className="cth-dict-item"
      style={{ width: 26, height: 26, flexShrink: 0, display: 'grid', placeItems: 'center', padding: 0, border: 'none', borderRadius: 'var(--cth-r-sm)', background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer' }}>
      <Icon name="x" size={0.8} />
    </button>
  );
}

function useKeepWords(values: FormValues): boolean {
  const [start] = useState(values);
  return useKeep(JSON.stringify(values) !== JSON.stringify(start));
}

/** Edit an entry in place. */
export function EntryForm({ item, onDone }: { item: ApprovedItem; onDone: () => void }) {
  const { t } = useTranslation();
  const [values, setValues] = useState<FormValues>(() => formFrom(item));
  const held = useKeepWords(values);
  const { busy, error, run } = useDictionaryCall();
  const box = useFirstField();
  return (
    <div ref={box}>
      <OntologyFieldsForm lines kind={item.kind} values={values} onChange={setValues} disabled={busy} />
      <Actions>
        <PixelButton variant="primary" size="sm" disabled={busy || !formReady(item.kind, values)} onClick={() => void run(() => window.cth.ontologyEdit(item.id, fieldsOf(item.kind, values)), onDone)}>{t('ontology.list.save')}</PixelButton>
        <button type="button" disabled={busy} onClick={onDone} style={dictLink}>{t('ontology.list.cancel')}</button>
      </Actions>
      <Failed>{error ?? (held && t('ontology.list.saveFirst'))}</Failed>
    </div>
  );
}

/** Add an entry: what it is first, then its words. */
export function AddEntry({ kind: start, terms, onDone }: { kind: OntologyKind; terms: ApprovedItem[]; onDone: (added?: { id?: string; kind: OntologyKind }) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState(start);
  const [values, setValues] = useState<FormValues>(() => formFrom());
  const held = useKeepWords(values);
  const { busy, error, run, clear } = useDictionaryCall();
  const box = useFirstField(kind);
  const needTerms = kind === 'relation' && !terms.length;
  return (
    <div ref={box} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div role="group" aria-label={t('ontology.screen.what')} style={{ display: 'inline-flex', alignSelf: 'flex-start', gap: 2, padding: 2, borderRadius: 'var(--cth-r-md)', background: 'var(--cth-neutral-soft)' }}>
        {(['term', 'relation', 'rule'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={k === kind} disabled={busy} onClick={() => { setKind(k); clear(); }} style={{
            height: 26, padding: '0 10px', border: 'none', borderRadius: 'var(--cth-r-sm)', cursor: 'pointer', whiteSpace: 'nowrap',
            fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, fontWeight: k === kind ? 600 : 500,
            background: k === kind ? 'var(--cth-card)' : 'transparent', color: k === kind ? 'var(--cth-ink)' : 'var(--cth-ink-2)'
          }}>{t(`ontology.kind.${k}`)}</button>
        ))}
      </div>
      {needTerms ? <div style={hint}>{t('ontology.list.needTerms')}</div>
        : <OntologyFieldsForm kind={kind} values={values} onChange={setValues} disabled={busy} terms={kind === 'relation' ? terms : undefined} />}
      <Actions top={0}>
        <PixelButton variant="primary" size="sm" disabled={busy || needTerms || !formReady(kind, values, true)} onClick={() => void run(() => window.cth.ontologyAdd(kind, fieldsOf(kind, values, true)), (r) => onDone({ id: r.id, kind }))}>{t('ontology.list.save')}</PixelButton>
        <button type="button" disabled={busy} onClick={() => onDone()} style={dictLink}>{t('ontology.list.cancel')}</button>
      </Actions>
      <Failed>{error ?? (held && t('ontology.list.saveFirst'))}</Failed>
    </div>
  );
}

/** One entry in full: its meaning, who said it, its past, what it is tied to, and the owner's edits. */
export function Entry({ item, dict, onOpen, onGone }: { item: ApprovedItem; dict: Dictionary; onOpen: (id: string) => void; onGone: (next?: string) => void }) {
  const { t } = useTranslation();
  const day = useDay();
  const who = useWhoSaid();
  const [mode, setMode] = useState<'view' | 'edit' | 'merge' | 'retire'>('view');
  const [into, setInto] = useState('');
  const [showPast, setShowPast] = useState(false);
  const { busy, error, run, clear } = useDictionaryCall();
  const term = item.kind === 'term';
  const plain = item.plain;
  const title = entryLine(item, dict.named);
  const past = dict.history.filter((h) => h.id === item.id).sort((a, b) => b.until.localeCompare(a.until));
  const terms = dict.items.filter((i) => i.kind === 'term');
  const others = terms.filter((i) => i.id !== item.id).sort((a, b) => a.name.localeCompare(b.name));
  const rules = term ? dict.rules.get(item.id) ?? [] : [];
  const relations = term ? dict.items.filter((i) => i.kind === 'relation' && (i.subject === item.id || i.object === item.id)) : [];
  // A rule's words: the terms it applies to and the ones it names.
  const named = new Set(item.kind === 'rule' ? [...(item.appliesTo ?? []), ...termsIn(item.text || item.name, wordMatcher(terms))] : item.kind === 'relation' ? [item.subject, item.object] : []);
  const inside = terms.filter((i) => named.has(i.id));
  const marked = !dict.unmarked.has(item.id);
  const back = (): void => { setMode('view'); clear(); };

  if (mode === 'edit') return <EntryForm item={item} onDone={back} />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {plain && <>
        {item.kind === 'rule' && <div><StanceTag stance={plain.stance!} small>{t(`ontology.stance.${plain.stance!}`)}</StanceTag></div>}
        {term && <div dir="auto" style={{ ...entryBody, fontSize: 15, lineHeight: '23px' }}>{plain.short}</div>}
        <WhenThen plain={plain} />
        <h3 style={{ ...fieldLabel, margin: '6px 0 -8px' }}>{t('ontology.plain.follows')}</h3>
        {item.kind === 'rule' && <div dir="auto" style={{ ...entryBody, fontSize: 14, lineHeight: '22px', color: 'var(--cth-ink-2)' }}>{item.text || item.name}</div>}
      </>}
      {term && item.definition && <div dir="auto" style={{ ...entryBody, fontSize: 14, lineHeight: '22px', color: 'var(--cth-ink-2)' }}>{item.definition}</div>}
      {!!item.aliases?.length && <div style={hint}>{t('ontology.word.also', { words: item.aliases.join(', ') })}</div>}
      {item.evidence.slice(-3).reverse().map((e, i) => <div key={i} style={hint}>{t('ontology.list.saidBy', { name: who(e).line, date: day(e.at), quote: e.quote })}</div>)}
      {term && item.foundation && <div style={hint}>{t('ontology.list.ourValue')}</div>}
      {mode === 'view' && (
        <Actions top={2}>
          <button type="button" style={dictLink} aria-label={t('ontology.list.editAria', { name: title })} onClick={() => setMode('edit')}>{t('ontology.list.edit')}</button>
          {term && others.length > 0 && <button type="button" style={dictLink} aria-label={t('ontology.list.mergeAria', { name: title })} onClick={() => { setInto(''); setMode('merge'); }}>{t('ontology.list.merge')}</button>}
          <button type="button" style={dictLink} aria-label={t('ontology.list.retireAria', { name: title })} onClick={() => setMode('retire')}>{t('ontology.list.retire')}</button>
          {term && <button type="button" disabled={busy} style={dictLink} onClick={() => void run(() => window.cth.ontologyMark(item.id, !marked), () => undefined)}>{t(marked ? 'ontology.word.unmark' : 'ontology.word.mark')}</button>}
          {past.length > 0 && <button type="button" aria-expanded={showPast} style={dictLink} onClick={() => setShowPast((v) => !v)}>{t('ontology.list.history', { count: past.length })}</button>}
        </Actions>
      )}
      {mode === 'merge' && (
        <Actions top={2}>
          <select className="cth-input" value={into} disabled={busy} onChange={(e) => setInto(e.target.value)} aria-label={t('ontology.list.mergeAria', { name: title })} style={dictSelect}>
            <option value="">{t('ontology.card.pickTerm')}</option>
            {others.map((o) => <option key={o.id} value={o.id}>{shownName(o.name)}</option>)}
          </select>
          <PixelButton variant="primary" size="sm" disabled={busy || !into} onClick={() => void run(() => window.cth.ontologyMerge(item.id, into), () => onGone(into))}>{t('ontology.card.merge')}</PixelButton>
          <button type="button" disabled={busy} style={dictLink} onClick={back}>{t('ontology.list.cancel')}</button>
        </Actions>
      )}
      {mode === 'retire' && (
        <Actions top={2}>
          <span style={{ fontSize: 12.5, color: 'var(--cth-ink)' }}>{t(`ontology.screen.retireOne.${item.kind}`)}</span>
          {term && <InfoTip text={t('ontology.list.retireTermTip')} />}
          <PixelButton variant="destructive" size="sm" disabled={busy} onClick={() => void run(() => window.cth.ontologyRetire(item.id), () => onGone())}>{t('ontology.list.retireYes')}</PixelButton>
          <button type="button" disabled={busy} style={dictLink} onClick={back}>{t('ontology.list.cancel')}</button>
        </Actions>
      )}
      <Failed>{error}</Failed>
      {showPast && past.map((h, i) => (
        <div key={i} style={hint}>{t('ontology.list.until', { date: day(h.until), why: t(`ontology.list.why.${h.why}`) })} <span dir="auto">{shownName(itemLine(h, dict.named))}</span></div>
      ))}
      <Tied title={t('ontology.screen.rulesUsing')} items={rules} dict={dict} onOpen={onOpen} />
      <Tied title={t('ontology.list.relations')} items={relations} dict={dict} onOpen={onOpen} />
      <Tied title={t('ontology.screen.wordsIn')} items={inside} dict={dict} onOpen={onOpen} />
    </div>
  );
}

function Tied({ title, items, dict, onOpen }: { title: string; items: ApprovedItem[]; dict: Dictionary; onOpen: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <section style={{ marginTop: 6 }}>
      <h3 style={{ ...fieldLabel, margin: '0 0 6px' }}>{title}</h3>
      <ul role="list" className="cth-dict-tied" style={{ listStyle: 'none', margin: 0, padding: 0, borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-bg)', overflow: 'hidden' }}>
        {items.map((i) => (
          <li key={i.id}>
            <button type="button" className="cth-dict-item" onClick={() => onOpen(i.id)} style={{ display: 'block', width: '100%', padding: '8px 12px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--cth-font-ui)' }}>
              <span dir="auto" style={{ ...entryBody, display: 'block' }}>{entryLine(i, dict.named)}</span>
              {i.kind === 'term' && i.definition && <span dir="auto" style={{ ...hint, display: 'block' }}>{i.definition}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const Actions = ({ children, top = 10 }: { children: ReactNode; top?: number }) => (
  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 14px', marginTop: top }}>{children}</div>
);
export const Failed = ({ children }: { children: ReactNode }) => (children ? <div role="alert" style={{ marginTop: 6, fontSize: 12, color: 'var(--cth-coral-text)' }}>{children}</div> : null);

/** Puts the cursor in a form's first field when it opens, without moving the page. */
function useFirstField(key?: string) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true }); }, [key]);
  return box;
}

export const entryBody: CSSProperties = { fontSize: 13, lineHeight: '19px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' };
export const oneLine: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
export const dictLink: CSSProperties = {
  padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12, lineHeight: '18px', color: 'var(--cth-indigo-text)'
};
export const dictSelect: CSSProperties = {
  height: 30, padding: '5px 8px', border: 'none', background: 'var(--cth-card)', maxWidth: '100%',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, color: 'var(--cth-ink)', outline: 'none'
};
const pill: CSSProperties = {
  /* style-guard: micro */
  display: 'inline-flex', alignItems: 'center', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, letterSpacing: 0, whiteSpace: 'nowrap',
  padding: '1px 8px', borderRadius: 'var(--cth-r-pill)', background: 'var(--cth-coral-soft)', color: 'var(--cth-coral-text)'
};
