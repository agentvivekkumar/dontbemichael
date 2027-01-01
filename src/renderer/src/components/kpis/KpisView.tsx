/**
 * KPIs: how the business is doing, by department (docs/designs/role-kpis.md,
 * mockup role-kpis-mockup.html). Beside Pulse, which is about the team. Only to
 * look at: it raises nothing and asks nothing. The app counted every number
 * (shared/kpiCount.ts); this draws them.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { KpiCard, KpiPage, KpiSection, StoredNote } from '@shared/kpiCount';
import { KPI_LAST, KPI_PERIODS, isKpiPick, type KpiPick } from '@shared/kpiPeriods';
import { dayKey } from '@shared/teamPerformance';
import { useStore } from '@/store/store';
import { useAppTheme } from '@/design/theme';
import { family } from '@/scene/studio/theme';
import { roleOf } from '@/scene/studio/layout';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { EMPLOYEE } from '@/shell/employee';
import { AgentAvatar } from '../AgentAvatar';
import { InfoTip } from '../InfoTip';
import { PixelButton } from '../PixelButton';
import { Toggle } from '../triggers/ui';
import { KpiBoard } from './KpiBoard';
import { KnowTile, KpiTile } from './KpiCards';
import { apartNow, byDepartment, homeOf, isSentence, ownFirst, tilesOf } from './kpiTiles';
import { comparedDays, kpiWords, needLine, pickOf, shortName, sourceLine, type Words } from './kpiWords';

const LS_DEPT = 'cth.kpiDept';
const LS_WHO = 'cth.kpiWho';
const LS_PERIOD = 'cth.kpiPeriod';
const LS_COMPARE = 'cth.kpiCompare';
const saved = (k: string): string | null => { try { return window.localStorage.getItem(k); } catch { return null; } };
const save = (k: string, v: string): void => { try { window.localStorage.setItem(k, v); } catch { /* per computer nicety */ } };

function Tip({ note, w }: { note: StoredNote; w: Words }) {
  const { t } = useTranslation();
  return (
    <div className="cth-kpi-tip">
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="var(--cth-amber-text)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0 }}><path d="M7.5 15h5M8.5 17.5h3M10 2.5a5 5 0 0 0-3 9c.6.5 1 1 1 1.7V13h4c0-.7.4-1.2 1-1.7a5 5 0 0 0-3-8.8Z" /></svg>
      <div dir="auto" style={{ minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 14, lineHeight: '20px', fontWeight: 600 }}>{note.title}</b>
        <span style={{ display: 'block', color: 'var(--cth-ink-2)', maxWidth: '78ch' }}>{note.text}</span>
        {note.behind.length > 0 && <span style={{ fontSize: 12, color: 'var(--cth-ink-3)' }}>{t('kpis.behind', { names: w.list(note.behind) })}</span>}
      </div>
    </div>
  );
}

function Section({ s, page, w, dark, name, onHide }: { s: KpiSection; page: KpiPage; w: Words; dark: boolean; /** Its heading; none where the picked department already says it. */ name?: ReactNode; onHide: (id: string) => void }) {
  const { t } = useTranslation();
  const f = family(s.work, dark);
  const { own, now } = apartNow(s.cards);
  const tiles = (cards: KpiCard[], notes: boolean): ReactNode => (
      <div className="cth-kpi-grid">
        {tilesOf(cards, notes ? s.learned.length : 0).map((x, i) => x.is === 'tips' ? notes && s.tips.map((n) => <Tip key={n.id} note={n} w={w} />) : <div key={i} className={`cth-kpi-cell${x.span === 12 ? ' cth-kpi-cell-wide' : ''}`} style={{ '--span': x.span } as CSSProperties}>{x.items.map((y) => {
          if (y.is === 'card') return <KpiTile key={y.card.id} card={y.card} page={page} w={w} lead={y.lead} onHide={onHide} />;
          if (y.is === 'know') return <KnowTile key="know" cards={cards.filter(isSentence)} page={page} w={w} onHide={onHide} />;
          return (
            <article key="learned" className="cth-kpi-card">
              <h3>{t('kpis.learned')}</h3>
              {s.learned.map((n) => (
                <div key={n.id} dir="auto">
                  <b style={{ fontWeight: 600 }}>{n.title}</b>
                  <span style={{ display: 'block', color: 'var(--cth-ink-2)' }}>{n.text}</span>
                  {n.behind.length > 0 && <span style={{ fontSize: 12, color: 'var(--cth-ink-3)' }}>{t('kpis.behind', { names: w.list(n.behind) })}</span>}
                </div>
              ))}
            </article>
          );
        })}</div>)}
      </div>
  );
  return (
    <section aria-label={t(`studio.dept.${s.work}`)} style={{ '--k': f.acc, '--km': f.m, '--kw': f.wash } as CSSProperties}>
      {name}
      {!page.last && !page.compare ? tiles(s.cards, true) : <>
        {own.length ? tiles(own, false) : <p className="cth-kpi-nothing">{t('kpis.nothingThen')}</p>}
        {now.length > 0 && <h3 className="cth-kpi-now">{t('kpis.now')}</h3>}
        {(now.length > 0 || s.learned.length > 0 || s.tips.length > 0) && tiles(now, true)}
      </>}
    </section>
  );
}

export function KpisView() {
  const { t, i18n } = useTranslation();
  const agents = useStore((s) => s.agents);
  const god = useResolvedGodName();
  const dark = useAppTheme() === 'dark';
  const w = useMemo(() => kpiWords(t, i18n.language), [t, i18n.language]);
  const team = agents.filter((a) => !a.isGod && !a.isAssistant && a.id !== 'research');
  const lead = agents.find((a) => a.isGod);
  const depts = byDepartment(team);
  const [pickedDept, setPickedDept] = useState<string | null>(() => saved(LS_DEPT));
  const [picked, setPicked] = useState<string | null>(() => saved(LS_WHO));
  // A department nobody is in any more: the whole page. An agent who left it: all of it.
  const dept = depts.find((d) => d.dept === pickedDept) ?? null;
  const one = dept && dept.members.length > 1 ? dept.members.find((a) => a.id === picked) ?? null : null;
  const who = one ? one.id : dept ? dept.members.map((a) => a.id).join() : null;
  const pickDept = (d: string | null): void => { setPickedDept(d); save(LS_DEPT, d ?? ''); setPicked(null); save(LS_WHO, ''); };
  const pickOne = (id: string | null): void => { setPicked(id); save(LS_WHO, id ?? ''); };
  const [period, setPeriod] = useState<KpiPick>(() => { const v = saved(LS_PERIOD); return isKpiPick(v) ? v : 'quarter'; });
  const [compare, setCompare] = useState(() => saved(LS_COMPARE) === '1');
  const [got, setGot] = useState<{ key: string; page: KpiPage } | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = `${who ?? ''} ${period} ${compare}`;
  const wanted = useRef(key);
  wanted.current = key;

  const load = useCallback(async () => {
    const mine = `${who ?? ''} ${period} ${compare}`;
    try {
      const page = await window.cth.kpiPage(who?.split(',') ?? null, period, compare);
      // An answer for a page no longer picked is not shown.
      if (wanted.current === mine) { setGot({ key: mine, page }); setFailed(false); }
    } catch { if (wanted.current === mine) setFailed(true); }
  }, [who, period, compare]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => window.cth.onKpisUpdated(() => { void load(); }), [load]);
  useEffect(() => { setNotice(''); setHiddenOpen(false); }, [who]);
  // "3 days ago" and "this week" move at local midnight, with no message to say so.
  useEffect(() => {
    let day = dayKey(Date.now());
    const timer = setInterval(() => { const now = dayKey(Date.now()); if (now !== day) { day = now; void load(); } }, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  // Another period of the same page: what stands there stays until the new one is counted.
  const page = got && got.key.split(' ')[0] === (who ?? '') ? got.page : null;
  const hide = (id: string, hidden: boolean): void => { void window.cth.kpiHide(id, hidden).then(load, () => setFailed(true)); };
  const update = async (): Promise<void> => {
    setBusy(true);
    try { const n = await window.cth.kpiUpdate(who?.split(',') ?? null); setNotice(n ? t('kpis.updating', { count: n }) : t('kpis.updateNone')); } catch { setFailed(true); }
    setBusy(false);
  };
  const face = (id: string, name: string, on: boolean, pick: () => void, mark?: ReactNode, role?: string) => (
    <button key={id} type="button" className="cth-kpi-face" aria-pressed={on} title={role || undefined} onClick={pick}>
      {mark}
      <span dir="auto" style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
    </button>
  );
  // One agent: picked, or the only one in the department.
  const shownWho = one ?? (dept?.members.length === 1 ? dept.members[0] : undefined);
  const avatar = (a: { id: string; name: string }) => <AgentAvatar id={a.id} name={a.name} size={30} />;
  const nothing = !!page && page.sections.length === 0;
  const from = page && sourceLine(page.sources, t, w, god, !EMPLOYEE);
  const updated = page?.updatedAt ? (dayKey(page.updatedAt) === dayKey(Date.now()) ? t('kpis.updatedToday') : t('kpis.updated', { day: w.day(dayKey(page.updatedAt)) })) : null;

  const late = page?.collecting ?? [];
  const canAsk = !!page && !page.readOnly && (!!from || !!page.watching?.length || late.length > 0);
  // The company page has a row for each kind of work a department handles. What
  // nobody in one keeps, such as Michael's own, has no page to open: it is whole here.
  const board = page && !dept ? page.sections.filter((s) => s.row && homeOf(s, depts)) : [];
  const shown = page ? ownFirst(page.sections.filter((s) => !board.includes(s)), dept?.dept ?? null) : [];
  const heading = (work: string, a?: (typeof team)[number]): ReactNode => {
    const role = a && roleOf(a), name = t(`studio.dept.${work}`);
    return (
      <h2 className="cth-kpi-name">
        <i aria-hidden style={{ background: family(work as KpiSection['work'], dark).acc }} />{name}
        {a && <span dir="auto">{avatar(a)}{role && role !== name ? `${a.name}, ${role}` : a.name}</span>}
      </h2>
    );
  };

  return (
    <div role="region" aria-label={t('floorView.kpis')} className="cth-kpis">
      <Hover />
      <div className="cth-kpi-head">
        <h1>{t('floorView.kpis')}</h1>
        <span className="cth-kpi-period">
          <select aria-label={t('kpis.period')} value={period} onChange={(e) => { if (isKpiPick(e.target.value)) { setPeriod(e.target.value); save(LS_PERIOD, e.target.value); } }}>
            {[KPI_PERIODS, KPI_LAST].map((group, i) => <optgroup key={i} label={t(i ? 'kpis.pickLast' : 'kpis.pickThis')}>{group.map((p) => <option key={p} value={p}>{t(`kpis.periods.${p}`)}</option>)}</optgroup>)}
          </select>
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Toggle on={compare} onClick={() => { setCompare(!compare); save(LS_COMPARE, compare ? '0' : '1'); }} onLabel={t('kpis.compare')} offLabel={t('kpis.compare')} label={t('kpis.compareLabel')} />
          <InfoTip text={t('kpis.compareTip')} />
        </span>
        {page && (page.last || (page.compare && !page.compare.none)) && <span className="cth-kpi-days">{page.compare && !page.compare.none ? comparedDays(page, t, w) : w.days(page.span)}</span>}
        {page && <div className="cth-kpi-state">
          <span role="status">{notice}</span>
          {late.length > 0 && !nothing && <span dir="auto" className="cth-kpi-wait">{late.length > 2 ? t('kpis.collectingCount', { count: late.length }) : t('kpis.collectingFrom', { names: w.list(late) })}<InfoTip text={t('kpis.collectingTip')} align="end" /></span>}
          {updated && !notice && <span>{updated}</span>}
          {canAsk && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void update()}>{t('kpis.update')}</PixelButton><InfoTip text={t('kpis.updateTip')} align="end" /></span>}
        </div>}
      </div>
      {team.length > 0 && (
        <div role="group" aria-label={t('kpis.depts')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {face('', t(EMPLOYEE ? 'kpis.areas' : 'kpis.whole'), !dept, () => pickDept(null), !EMPLOYEE && lead ? avatar(lead) : undefined)}
          {depts.map((d) => face(d.dept, t(`studio.dept.${d.dept}`), dept?.dept === d.dept, () => pickDept(d.dept),
            <i aria-hidden style={{ width: 12, height: 12, margin: '0 2px 0 8px', borderRadius: 4, background: family(d.dept, dark).acc }} />))}
        </div>
      )}
      {dept && dept.members.length > 1 && (
        <div role="group" aria-label={t('kpis.people')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {face('', t('kpis.everyone'), !one, () => pickOne(null))}
          {dept.members.map((a) => face(a.id, a.name, one?.id === a.id, () => pickOne(a.id), avatar(a), roleOf(a)))}
        </div>
      )}
      {dept?.members.length === 1 && page && shown[0]?.work !== dept.dept && heading(dept.dept, shownWho)}
      {failed && <div role="alert" style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.failed')} <PixelButton variant="secondary" size="sm" onClick={() => void load()}>{t('kpis.retry')}</PixelButton></div>}
      {nothing && late.length > 0 && <p role="status" dir="auto" className="cth-kpi-nothing">{t('kpis.collectingNone', { names: late.length > 3 ? t('kpis.members', { count: late.length }) : w.list(late) })}</p>}
      {nothing && !page.hidden.length && !page.collecting?.length && (
        <p dir="auto" className="cth-kpi-nothing">
          {page.elsewhere ? t('kpis.emptyPeriod') : dept ? t('kpis.emptyMember', { name: shownWho?.name ?? t(`studio.dept.${dept.dept}`) }) : page.readOnly ? t('kpis.emptyView') : t('kpis.empty', { god })}
        </p>
      )}
      {page?.compare?.none && <p role="status" className="cth-kpi-nothing" style={{ marginBlock: 0 }}>{t('kpis.cmp.none', { what: t(`kpis.before.${pickOf(page)}`).toLocaleLowerCase() })}</p>}
      {page && board.length > 0 && <KpiBoard rows={board} page={page} w={w} dark={dark} onOpen={(s) => pickDept(homeOf(s, depts))} />}
      {page && board.some((s) => s.tips.length > 0) && <div className="cth-kpi-grid">{board.flatMap((s) => s.tips).map((n) => <Tip key={n.id} note={n} w={w} />)}</div>}
      {page && shown.map((s) => <Section key={`${who ?? ''}${s.work}`} s={s} page={page} w={w} dark={dark} onHide={(id) => hide(id, true)}
        name={shown.length > 1 || !dept || dept.members.length === 1 || s.work !== dept.dept ? heading(s.work, dept?.members.length === 1 && s.work === dept.dept ? shownWho : undefined) : undefined} />)}
      {page && (from || page.hidden.length > 0 || !!page.watching?.length) && (
        <footer style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px', fontSize: 12, lineHeight: '18px', color: 'var(--cth-ink-3)' }}>
          {from && <span dir="auto">{from}</span>}
          {!!page.watching?.length && <span dir="auto">{t('kpis.watching', { kinds: w.list(page.watching.map((k) => w.kind(k).toLocaleLowerCase())) })}</span>}
          {page.needs.length > 0 && <span dir="auto">{t('kpis.needs')} {page.needs.map((n) => needLine(n, t, w)).join('; ')}</span>}
          {page.hidden.length > 0 && <button type="button" className="cth-kpi-link" aria-expanded={hiddenOpen} onClick={() => setHiddenOpen(!hiddenOpen)}>{t('kpis.hidden', { count: page.hidden.length })}</button>}
          {hiddenOpen && (
            <div role="group" aria-label={t('kpis.hiddenList')} style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {page.hidden.map((h) => <span key={h.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{shortName(h.kind, h.shape, t, w)}<PixelButton variant="ghost" size="sm" onClick={() => hide(h.id, false)}>{t('kpis.show')}</PixelButton></span>)}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}

/** One bubble that follows the pointer over any mark with something to say. The
 *  same numbers are in the marks' labels and tables, so nothing is only here. */
function Hover() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent): void => {
      const el = box.current, mark = (e.target as Element | null)?.closest?.('[data-kpi-tip]');
      if (!el) return;
      el.style.opacity = mark ? '1' : '0';
      if (!mark) return;
      el.textContent = mark.getAttribute('data-kpi-tip');
      el.style.left = `${Math.max(8, Math.min(e.clientX + 12, window.innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${Math.min(e.clientY + 16, window.innerHeight - el.offsetHeight - 8)}px`;
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, []);
  return <div ref={box} aria-hidden dir="auto" className="cth-kpi-hover" />;
}
