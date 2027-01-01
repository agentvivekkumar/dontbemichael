/**
 * The whole company on one screen (docs/designs/role-kpis.md, page design,
 * second round): one row for each kind of work, with its main number, how it
 * went on months every row shares, and what is open now. A row opens the
 * department, where every card is.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { KpiCard, KpiPage, KpiSection } from '@shared/kpiCount';
import { family } from '@/scene/studio/theme';
import { earlyLine, firstOpen, headline, pickOf, type Words } from './kpiWords';

/** The number a row leads with; null for a card that is only a sentence. */
function numberOf(c: KpiCard, w: Words): string | null {
  switch (c.shape) {
    case 'total': return c.none ? null : c.unit === 'money' ? w.money({ amount: c.value, currency: c.currency ?? '' }) : w.number(c.value);
    case 'running': return c.money ? w.money(c.money) : w.number(c.n);
    case 'level': return c.unit === 'money' ? w.money({ amount: c.value, currency: c.currency ?? '' }) : c.unit === 'percent' ? w.percent(c.value, 100) : w.number(c.value);
    default: return null;
  }
}

export function KpiBoard({ rows, page, w, dark, onOpen }: { rows: KpiSection[]; page: KpiPage; w: Words; dark: boolean; onOpen: (s: KpiSection) => void }) {
  const { t } = useTranslation();
  const pick = pickOf(page), empty = t(page.last ? 'kpis.nothingRecorded' : 'kpis.nothingYet');
  const axis = page.axis ?? { spans: [], weeks: false };
  const name = (i: number): string => (axis.spans[i].quarter ? w.quarter(axis.spans[i], axis.spans[axis.spans.length - 1]) : axis.weeks ? w.day(axis.spans[i].from) : w.month(axis.spans[i].from));
  // One column has nothing to be taller than.
  const drawn = rows.some((s) => s.row!.cols.filter((v) => v !== null).length > 1);
  return (
    <div role="group" aria-label={t('kpis.board')} className={`cth-kpi-board${drawn ? '' : ' cth-kpi-board-plain'}`}>
      <div aria-hidden className="cth-kpi-line cth-kpi-axis">
        <span /><span />
        {drawn && <span className="cth-kpi-months">{axis.spans.map((s, i) => <span key={s.from}>{axis.weeks && axis.spans.length > 6 && i % 2 ? '' : name(i)}</span>)}</span>}
        <span>{t('kpis.openNow')}</span><span />
      </div>
      {rows.map((s) => {
        const f = family(s.work, dark), { main, open, cols } = s.row!;
        const number = main ? numberOf(main, w) : null, title = main ? headline(main, t, w, pick) : '', early = main ? earlyLine(main, page, t, w) : '';
        const waits = open ? headline(open, t, w, pick) : '', first = open ? firstOpen(open, t, w) : '';
        const money = main?.shape === 'total' && main.unit === 'money' ? main.currency ?? '' : null;
        const say = (v: number): string => (money === null ? w.number(v) : w.money({ amount: v, currency: money }));
        const max = Math.max(0, ...cols.map((v) => v ?? 0)), none = main?.shape === 'total' && !!main.none;
        // The strong color is the picked period, as the number beside it is.
        const hot = (i: number): boolean => axis.spans[i].to >= page.span.from && axis.spans[i].from <= page.span.to;
        const dept = t(`studio.dept.${s.work}`);
        return (
          <button key={s.work} type="button" className="cth-kpi-line cth-kpi-dept" onClick={() => onOpen(s)} style={{ '--k': f.acc, '--km': f.m, '--kw': f.wash } as CSSProperties}
            aria-label={[dept, none ? `${title}: ${empty}` : [number, title].filter(Boolean).join(' '), early, waits, first, t('kpis.row.open', { name: dept })].filter(Boolean).join('. ')}>
            <span className="cth-kpi-dept-name"><i aria-hidden />{dept}</span>
            <span dir="auto" className="cth-kpi-dept-main">{none ? <b className="cth-kpi-none">{empty}</b> : number !== null && <b>{number}</b>}<span className={number === null && !none ? 'cth-kpi-says' : undefined}>{title}</span>{early && <span>{early}</span>}</span>
            {drawn && (
              <span className="cth-kpi-dept-cols">
                {cols.map((v, i) => <span key={axis.spans[i].from} {...(v === null ? {} : { 'data-kpi-tip': `${axis.spans[i].quarter ? w.quarterMonths(axis.spans[i], name(i)) : page.period === 'month' ? w.spanOf(axis.spans[i]) : axis.weeks ? t('kpis.weekOf', { day: name(i) }) : name(i)}: ${say(v)}` })}>
                  {v !== null && <i className="cth-kpi-col" style={{ height: `${max > 0 ? Math.max(5, (v / max) * 100) : 5}%`, background: hot(i) && !none ? 'var(--k)' : 'var(--km)' }} />}
                </span>)}
              </span>
            )}
            <span dir="auto" className="cth-kpi-dept-open">{waits && <b>{waits}</b>}{first && <span>{first}</span>}</span>
            <svg className="cth-kpi-go" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 3.5 10.5 8 6 12.5" /></svg>
          </button>
        );
      })}
    </div>
  );
}
