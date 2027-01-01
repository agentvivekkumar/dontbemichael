/**
 * One KPI as a picture (docs/designs/role-kpis-mockup.html, approved
 * 2026-12-31). A picture is drawn only when it says more than the number.
 * The strong color marks where to look first, never good or bad; coral stays
 * with Needs you.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { KpiCard, KpiPage, Money } from '@shared/kpiCount';
import type { KpiPeriod } from '@shared/kpiPeriods';
import { InfoTip } from '../InfoTip';
import { barsOf, capital, earlyLine, headline, howCounted, pickOf, type Words } from './kpiWords';

export interface CardProps { card: KpiCard; page: KpiPage; w: Words; lead?: boolean; onHide?: (id: string) => void }

const sub: CSSProperties = { fontSize: 12, lineHeight: '16px', color: 'var(--cth-ink-3)' };
const nums: CSSProperties = { fontVariantNumeric: 'tabular-nums' };
type T = ReturnType<typeof useTranslation>['t'];
/** A percent needs enough behind it: under 20 it is "2 of 7". */
const share = (n: number, of: number, w: Words, t: T): string => (of >= 20 ? w.percent(n, of) : t('kpis.ofTotal', { part: w.number(n), total: w.number(of) }));

function Details({ head, rows }: { head: string[]; rows: string[][] }) {
  const { t } = useTranslation();
  return (
    <details className="cth-kpi-details">
      <summary>{t('kpis.numbers')}</summary>
      <table>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} dir="auto">{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

/** Amounts over time: the picked period in the strong color, the rest beside it. */
function Columns({ cols, fmt, w, period, weekly, title }: { cols: NonNullable<Extract<KpiCard, { shape: 'total' }>['columns']>; fmt: (v: number) => string; w: Words; period: KpiPeriod; weekly?: boolean; title?: string }) {
  const { t } = useTranslation();
  const max = Math.max(...cols.map((c) => c.value ?? 0), 0);
  type Col = (typeof cols)[number];
  const quarters = !!cols[0].quarter, week = period === 'week' || period === 'month' || !!weekly;
  // Few enough for each to have its figure.
  const few = cols.length <= 6 && (quarters || period === 'month');
  const name = (c: Col): string => (quarters ? w.quarter(c, cols[cols.length - 1]) : week ? w.day(c.from) : w.month(c.from));
  const full = (c: Col): string => (quarters ? w.quarterMonths(c, name(c)) : period === 'month' ? w.spanOf(c) : week ? t('kpis.weekOf', { day: name(c) }) : name(c));
  const hot = cols.reduce((a, c, i) => (c.hot && c.value !== null && (a < 0 || c.value > (cols[a].value ?? 0)) ? i : a), -1);
  // Nothing yet in the picked period: the last one that has something.
  const best = hot >= 0 ? hot : cols.reduce((a, c, i) => (c.value !== null ? i : a), -1);
  // Two that are equal are both named; more would be a row of the same number.
  const tied = best >= 0 && cols.filter((c) => c.hot && c.value === cols[best].value).length === 2;
  return (
    <div className="cth-kpi-chart">
      {title && <span style={sub}>{title}</span>}
      <div role="img" aria-label={cols.map((c) => `${full(c)}: ${c.value === null ? '-' : fmt(c.value)}`).join(', ')} className="cth-kpi-plot">
        {cols.map((c, i) => (
          <div key={c.from} {...(c.value === null ? {} : { 'data-kpi-tip': `${full(c)}: ${fmt(c.value)}` })} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', minWidth: 0 }}>
            {c.value !== null && (few || i === best || (tied && c.hot && c.value === cols[best]?.value)) && <span style={{ ...nums, fontSize: 12, fontWeight: 600, marginBottom: 4, whiteSpace: 'nowrap' }}>{fmt(c.value)}</span>}
            {c.value !== null && <span className="cth-kpi-col" style={{ width: few ? 'min(72px, 64%)' : 'min(26px, 64%)', height: `${max ? Math.max(1, (c.value / max) * 80) : 1}%`, borderRadius: '5px 5px 0 0', background: c.hot ? 'var(--k)' : 'var(--km)' }} />}
          </div>
        ))}
      </div>
      <div aria-hidden style={{ display: 'flex' }}>{cols.map((c, i) => <span key={c.from} style={{ ...sub, fontSize: 11, color: 'var(--cth-ink-2)', flex: 1, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden' }}>{week && cols.length > 6 && i % 2 ? '' : name(c)}</span>)}</div>
      <Details head={[t('kpis.when'), t('kpis.howMuch')]} rows={cols.filter((c) => c.value !== null).map((c) => [full(c), fmt(c.value!)])} />
    </div>
  );
}

/** Names with a bar and a figure at the end. */
function Bars({ rows }: { rows: Array<{ name: string; value: number; text: string; sub?: string; strong?: boolean; /** Nothing known about these. */ faint?: boolean; tip?: string }> }) {
  // One bar has nothing to be longer than.
  if (rows.length === 1) return <Names rows={[[rows[0].name, [rows[0].sub, rows[0].text].filter(Boolean).join(', ')]]} />;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="cth-kpi-rows">
      {rows.map((r, i) => (
        <div key={`${r.name}${i}`} className="cth-kpi-row" data-kpi-tip={r.tip ?? `${r.name}: ${r.text}`}>
          <span dir="auto" style={{ overflowWrap: 'anywhere' }}>{capital(r.name)}{r.sub && <span style={{ ...sub, display: 'block' }}>{r.sub}</span>}</span>
          <span aria-hidden style={{ height: 8 }}><span className="cth-kpi-bar" style={{ display: 'block', height: '100%', width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.faint ? 'var(--cth-line)' : r.strong === false ? 'var(--km)' : 'var(--k)', borderRadius: 4 }} /></span>
          <span style={{ ...nums, fontSize: 13, fontWeight: 600, textAlign: 'end' }}>{r.text}</span>
        </div>
      ))}
    </div>
  );
}

const PART = ['var(--cth-kpi-1)', 'var(--cth-kpi-2)', 'var(--cth-kpi-3)'];
/** One bar split into what makes it up. The colors tell parts apart, no more. */
function Split({ parts, whole }: { parts: Array<{ name: string; value: number; text: string; rest?: boolean }>; whole: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div role="img" aria-label={parts.map((p) => `${p.name} ${p.text}`).join(', ')} style={{ display: 'flex', gap: 2, height: 56 }}>
        {parts.map((p, i) => <span key={p.name} data-kpi-tip={`${p.name}: ${p.text}`} style={{ width: `${(p.value / whole) * 100}%`, minWidth: 4, borderRadius: 6, background: p.rest ? 'var(--cth-line-2)' : PART[i] }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', gap: '6px 10px', alignItems: 'center' }}>
        {parts.map((p, i) => (
          <span key={p.name} style={{ display: 'contents' }}>
            <i aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: p.rest ? 'var(--cth-line-2)' : PART[i] }} />
            <span dir="auto" style={{ overflowWrap: 'anywhere' }}>{capital(p.name)}</span>
            <span style={{ ...nums, fontWeight: 600, textAlign: 'end' }}>{p.text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** A measure read again and again, with one thing that happened marked on it. */
function Line({ c, fmt, w }: { c: Extract<KpiCard, { shape: 'level' }>; fmt: (v: number) => string; w: Words }) {
  const { t } = useTranslation();
  const at = (d: string): number => Date.parse(`${d}T12:00:00Z`);
  const first = at(c.points[0].day), wide = at(c.points[c.points.length - 1].day) - first || 1;
  const lo = Math.min(...c.points.map((p) => p.value)), hi = Math.max(...c.points.map((p) => p.value)), pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  const x = (d: string): number => ((at(d) - first) / wide) * 100, y = (v: number): number => 100 - ((v - lo + pad) / (hi - lo + pad * 2)) * 100;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div role="img" aria-label={c.points.map((p) => `${w.day(p.day)}: ${fmt(p.value)}`).join(', ')} style={{ position: 'relative', height: 160, marginTop: c.event ? 20 : 4, marginInlineEnd: 6 }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
          {[y(hi), y(lo)].map((v) => <line key={v} x1="0" x2="100" y1={v} y2={v} stroke="var(--cth-line)" vectorEffect="non-scaling-stroke" />)}
          {c.event && <line x1={x(c.event.day)} x2={x(c.event.day)} y1="0" y2="100" stroke="var(--cth-ink-3)" vectorEffect="non-scaling-stroke" />}
          <polyline points={c.points.map((p) => `${x(p.day)},${y(p.value)}`).join(' ')} fill="none" stroke="var(--k)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {c.event && <span dir="auto" style={{ position: 'absolute', top: -20, ...(x(c.event.day) > 50 ? { right: `${100 - x(c.event.day)}%` } : { left: `${x(c.event.day)}%` }), fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap' }}>{c.event.text}, {w.day(c.event.day)}</span>}
        {c.points.map((p, i) => (
          <span key={p.day} data-kpi-tip={`${w.day(p.day)}: ${fmt(p.value)}`} style={{ position: 'absolute', left: `calc(${x(p.day)}% - 12px)`, top: 0, bottom: 0, width: 24 }}>
            <i aria-hidden style={{ position: 'absolute', left: i === c.points.length - 1 ? 6 : 8, top: `calc(${y(p.value)}% - ${i === c.points.length - 1 ? 6 : 4}px)`, width: i === c.points.length - 1 ? 12 : 8, height: i === c.points.length - 1 ? 12 : 8, borderRadius: '50%', background: 'var(--k)', boxShadow: '0 0 0 2px var(--cth-card)' }} />
          </span>
        ))}
      </div>
      <div aria-hidden style={{ ...sub, display: 'flex', justifyContent: 'space-between', direction: 'ltr' }}><span>{w.day(c.points[0].day)}</span><span>{w.day(c.day)}</span></div>
      <Details head={[t('kpis.when'), t('kpis.howMuch')]} rows={c.points.map((p) => [w.day(p.day), fmt(p.value)])} />
    </div>
  );
}

/** What comes next along a line, each on its day; as many heights as it takes
 *  for no name to sit on another, or under another's stem. */
function DateLine({ c, w }: { c: Extract<KpiCard, { shape: 'dates' }>; w: Words }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(([e]) => setWide(Math.round(e.contentRect.width)));
    seen.observe(box.current);
    setWide(box.current.clientWidth);
    return () => seen.disconnect();
  }, []);
  const rows = c.rows.filter((r) => !r.late);
  const more = (r: (typeof rows)[number]): string => [w.day(r.day!), r.more, r.money ? w.money(r.money) : ''].filter(Boolean).join(', ');
  const placed: Array<{ r: (typeof rows)[number]; x: number; back: boolean; from: number; to: number; level: number }> = [];
  for (const r of rows) {
    const x = Math.min(1, (r.days ?? 0) / c.days) * wide, long = 18 + Math.max([...r.name].length * 7.6, [...more(r)].length * 6.8), back = x + long > wide;
    const from = back ? x - long : x, to = back ? x : x + long;
    const level = from < 0 ? -1 : [0, 1, 2, 3].findIndex((l) => placed.every((p) => !(p.level === l && p.from < to && from < p.to) && !(p.level > l && p.from < x && x < p.to) && !(p.level < l && from < p.x && p.x < to)));
    placed.push({ r, x, back, from, to, level });
  }
  // One day, too crowded, or too narrow for a line: words say it better.
  const list = rows.length < 2 || (wide > 0 && placed.some((p) => p.level < 0));
  const h = Math.max(1, ...placed.map((p) => p.level + 1)) * 38;
  return (
    <div ref={box} style={{ marginInline: list ? 0 : 8 }}>
      {list ? <Names rows={rows.map((r) => [r.name, more(r)])} /> : wide > 0 && (
        <div role="img" aria-label={rows.map((r) => `${r.name}: ${more(r)}`).join('; ')} style={{ position: 'relative', height: h + 34 }}>
          <span aria-hidden style={{ position: 'absolute', insetInline: 0, top: h + 6, height: 2, background: 'var(--cth-line-2)' }} />
          {placed.map(({ r, x, back, level }, i) => (
            <span key={`${r.name}${i}`} aria-hidden data-kpi-tip={`${r.name}: ${more(r)}`} style={{ position: 'absolute', ...(back ? { insetInlineEnd: wide - x, borderInlineEnd: '2px solid var(--k)', paddingInlineEnd: 8, textAlign: 'end' } : { insetInlineStart: x, borderInlineStart: '2px solid var(--k)', paddingInlineStart: 8 }), top: level * 38, height: h - level * 38 + 7 }}>
              <span style={{ display: 'block', whiteSpace: 'nowrap', fontWeight: 600, lineHeight: '16px' }} dir="auto">{r.name}</span>
              <span style={{ ...sub, display: 'block', whiteSpace: 'nowrap', color: 'var(--cth-ink-2)' }} dir="auto">{more(r)}</span>
              <i style={{ position: 'absolute', bottom: -6, [back ? 'insetInlineEnd' : 'insetInlineStart']: -8, width: 14, height: 14, borderRadius: '50%', background: i ? 'var(--km)' : 'var(--k)', boxShadow: '0 0 0 2px var(--cth-card)' }} />
            </span>
          ))}
          <span aria-hidden style={{ ...sub, position: 'absolute', bottom: 0, insetInlineStart: 0 }}>{t('kpis.today')}</span>
        </div>
      )}
    </div>
  );
}

const Fact = ({ v, children }: { v: string; children: ReactNode }) => <span style={{ color: 'var(--cth-ink-2)' }}><b style={{ ...nums, fontWeight: 600, color: 'var(--cth-ink)' }}>{v}</b> {children}</span>;
const beside: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '4px 20px' };

function Body({ card: c, page, w, lead }: CardProps) {
  const { t } = useTranslation();
  const period = page.period, pick = pickOf(page), early = earlyLine(c, page, t, w);
  const amount = (v: number, unit: 'money' | 'count', currency = ''): string => (unit === 'money' ? w.money({ amount: v, currency }) : w.number(v));
  switch (c.shape) {
    case 'total': {
      const fmt = (v: number): string => amount(v, c.unit, c.currency);
      return (
        <div className="cth-kpi-lead">
          <div>
            {c.none ? <span className="cth-kpi-none">{t(page.last ? 'kpis.nothingRecorded' : 'kpis.nothingYet')}</span> : <span className={lead ? 'cth-kpi-big' : 'cth-kpi-mid'} style={nums}>{fmt(c.value)}</span>}
            <div style={beside}>
              {c.last && <span style={{ color: 'var(--cth-ink-2)' }}>{c.last.quarter ? t('kpis.quarterOf', { n: c.last.quarter, year: c.last.from.slice(0, 4) }) : period === 'week' ? t('kpis.weekOf', { day: w.day(c.last.from) }) : w.month(c.last.from)} <b style={{ ...nums, fontWeight: 600, color: 'var(--cth-ink)' }}>{fmt(c.last.value)}</b></span>}
              {c.second && <Fact v={w.money({ amount: c.second.value, currency: c.second.currency })}>{w.kind(c.second.kind).toLocaleLowerCase()}</Fact>}
              {c.average !== undefined && <span style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.average')} <b style={{ ...nums, fontWeight: 600, color: 'var(--cth-ink)' }}>{fmt(c.average)}</b></span>}
              {c.since && <span style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.sinceDay', { day: w.day(c.since) })}</span>}
              {c.before !== undefined && !c.columns?.[0].quarter && <span style={{ color: 'var(--cth-ink-2)' }}>{t(`kpis.before.${pick}`)} <b style={{ ...nums, fontWeight: 600, color: 'var(--cth-ink)' }}>{fmt(c.before)}</b></span>}
              {early && <span style={{ color: 'var(--cth-ink-2)' }}>{early}</span>}
              {c.also !== undefined && <span style={{ color: 'var(--cth-ink-2)' }}>{t([`kpis.also.${c.kind}`, 'kpis.also.any'], { count: c.also, n: w.number(c.also) })}</span>}
            </div>
            <Apart list={c.apart} w={w} />
          </div>
          {c.columns && <Columns cols={barsOf(c.columns, c.none)} fmt={fmt} w={w} period={period} weekly={c.weekly} title={c.weekly ? t('kpis.byWeek') : undefined} />}
        </div>
      );
    }
    case 'open': {
      const age = (r: (typeof c.rows)[number]): string => (r.days ? t('kpis.daysAgo', { count: r.days }) : t('kpis.today'));
      return (
      <>
        <Bars rows={c.rows.map((r) => ({ name: r.name, sub: [c.many ? age(r) : '', r.more, r.money ? w.money(r.money) : ''].filter(Boolean).join(', ') || undefined, value: c.many ? r.n ?? 1 : r.days ?? 0, text: c.many ? w.number(r.n ?? 1) : age(r), strong: c.late ? !!r.late : r === c.rows[0] }))} />
        {(c.late > 0 || c.more > 0) && <span style={sub}>{[c.late ? t('kpis.late', { count: c.late }) : '', c.more > 0 ? t('kpis.moreDates', { count: c.more }) : ''].filter(Boolean).join('. ')}</span>}
        <Apart list={c.apart} w={w} />
      </>
      );
    }
    case 'outcome': {
      const word = (k: 'yes' | 'no'): string => t([`kpis.${k}.${c.kind}`, `kpis.${k}.any`]);
      const text = (n: number, m?: Money): string => [share(n, c.yes + c.no, w, t), m ? w.money(m) : ''].filter(Boolean).join(', ');
      return (
        <>
          <Bars rows={[{ name: word('yes'), value: c.yes, text: text(c.yes, c.yesMoney), sub: c.yesNames.slice(0, 3).join(', ') || undefined }, { name: word('no'), value: c.no, text: text(c.no, c.noMoney), sub: c.noNames.slice(0, 3).join(', ') || undefined, strong: false }].filter((r) => r.value > 0)} />
          <Apart list={c.apart} w={w} />
        </>
      );
    }
    case 'top': {
      const parts = [...c.parts.map((p) => ({ ...p, text: amount(p.value, c.unit, c.currency) })), ...(c.others.value > 0 ? [{ name: t('kpis.others', { count: c.others.n }), value: c.others.value, text: amount(c.others.value, c.unit, c.currency), rest: true }] : [])];
      return <Split parts={parts} whole={c.total} />;
    }
    case 'rhythm': {
      const max = Math.max(...c.rows.map((r) => Math.max(r.since, r.usual)));
      return (
        <>
          <div className="cth-kpi-rows">
            {c.rows.map((r) => (
              <div key={r.name} className="cth-kpi-row" data-kpi-tip={t('kpis.rhythmTip', r)}>
                <span dir="auto" style={{ overflowWrap: 'anywhere' }}>{r.name}</span>
                <span aria-hidden style={{ position: 'relative', height: 8 }}>
                  <span className="cth-kpi-bar" style={{ position: 'absolute', insetBlock: 0, insetInlineStart: 0, width: `${(r.since / max) * 100}%`, borderRadius: 4, background: r.late ? 'var(--k)' : 'var(--km)' }} />
                  <span style={{ position: 'absolute', insetBlock: -4, insetInlineStart: `calc(${(r.usual / max) * 100}% - 1px)`, width: 2, background: 'var(--cth-ink)' }} />
                </span>
                <span style={{ ...nums, fontSize: 13, fontWeight: 600, textAlign: 'end' }}>{t('kpis.daysAgo', { count: r.since })}</span>
              </div>
            ))}
          </div>
          <div aria-hidden style={{ ...sub, display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            <span style={key}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--k)' }} />{t('kpis.since')}</span>
            <span style={key}><i style={{ width: 2, height: 12, background: 'var(--cth-ink)' }} />{t('kpis.usual')}</span>
          </div>
        </>
      );
    }
    case 'dates': {
      const past = c.rows.filter((r) => r.late);
      return (
        <>
          {c.rows.length > past.length && <DateLine c={c} w={w} />}
          {past.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{c.rows.length > past.length && <span style={sub}>{t('kpis.late', { count: c.past })}</span>}<Names rows={past.map((r) => [r.name, [r.more, w.day(r.day!)].filter(Boolean).join(', ')])} /></div>}
          {c.more > 0 && <span style={sub}>{t('kpis.moreDates', { count: c.more })}</span>}
        </>
      );
    }
    case 'by': return <Bars rows={[...c.rows.map((r, i) => ({ name: r.name, value: r.n, text: w.number(r.n), strong: i === 0 && r.n > (c.rows[1]?.n ?? 0) })), ...(c.others > 0 ? [{ name: t('kpis.others', { count: c.others }), value: c.others, text: w.number(c.others), strong: false }] : []), ...(c.none ? [{ name: t([`kpis.none.${c.field}.${c.kind}`, `kpis.none.${c.field}.any`]), value: c.none, text: w.number(c.none), faint: true }] : [])]} />;
    case 'time': return c.before === undefined ? null : <span style={{ color: 'var(--cth-ink-2)' }}>{t(`kpis.before.${pick}`)} <b style={{ fontWeight: 600, color: 'var(--cth-ink)' }}>{t('kpis.daysAgo', { count: Math.round(c.before) })}</b></span>;
    case 'share': return (
      <>
        <span aria-hidden style={{ display: 'flex', gap: c.total <= 24 ? 4 : 0, height: 18 }}>
          {c.total <= 24
            ? Array.from({ length: c.total }, (_, i) => <i key={i} style={{ flex: 1, borderRadius: 4, background: i < c.done ? 'var(--km)' : 'var(--k)' }} />)
            : [c.done, c.total - c.done].map((n, i) => <i key={i} style={{ width: `${(n / c.total) * 100}%`, background: i ? 'var(--k)' : 'var(--km)', borderRadius: 4 }} />)}
        </span>
        {c.missed && <span style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.missedLast', { day: w.day(c.missed) })}</span>}
        {c.missing.length > 0 && <span dir="auto" style={{ color: 'var(--cth-ink-2)' }}>{t([`kpis.missing.${c.kind}`, 'kpis.missing.any'], { names: w.list(c.missing) })}</span>}
      </>
    );
    case 'latest': return <span style={{ color: 'var(--cth-ink-2)' }}>{[c.what, w.day(c.day)].filter(Boolean).join(', ')}</span>;
    case 'level': {
      const fmt = (v: number): string => (c.unit === 'money' ? w.money({ amount: v, currency: c.currency ?? '' }) : c.unit === 'percent' ? w.percent(v, 100) : w.number(v));
      return <><span style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span className="cth-kpi-mid" style={nums}>{fmt(c.value)}</span><span style={sub}>{w.day(c.day)}</span></span>{c.points.length > 0 && <Line c={c} fmt={fmt} w={w} />}</>;
    }
    case 'running': {
      const week = period === 'week' || period === 'month' || !!c.weekly;
      // The number is today's, so who came and went says when.
      const during = (what: string): string => (page.last ? t('kpis.during', { what, period: t(`kpis.periods.${pick}`) }) : what).toLocaleLowerCase();
      return (
      <div className="cth-kpi-lead">
        <div>
        {!c.money && <span className={lead ? 'cth-kpi-big' : 'cth-kpi-mid'} style={nums}>{w.number(c.n)}</span>}
        {c.money && <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span className={lead ? 'cth-kpi-big' : 'cth-kpi-mid'} style={nums}>{w.money(c.money)}</span><span style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.perMonth')}</span></span>}
        <div style={beside}>{c.started > 0 && <Fact v={w.number(c.started)}>{during(t('kpis.started'))}</Fact>}{c.ended > 0 && <Fact v={w.number(c.ended)}>{during(t('kpis.ended'))}</Fact>}</div>
        {c.endedNames.length > 0 && <span dir="auto" style={{ color: 'var(--cth-ink-2)' }}>{t('kpis.left', { names: w.list(c.endedNames) })}</span>}
        <Apart list={c.apart} w={w} />
        </div>
        {c.columns && <Columns cols={c.columns} fmt={w.number} w={w} period={period} weekly={c.weekly} title={t(c.columns[0].quarter ? 'kpis.newByQuarter' : week ? 'kpis.newByWeek' : 'kpis.newByMonth')} />}
      </div>
      );
    }
    case 'mood': return (
      <>
        <Bars rows={[{ name: t('kpis.happy'), value: c.happy, text: w.number(c.happy), strong: false }, { name: t('kpis.unhappy'), value: c.unhappy, text: w.number(c.unhappy) }].filter((r) => r.value > 0)} />
        {c.rows.length > 0 && <Names rows={c.rows.map((r) => [r.name, [r.more, w.day(r.day!)].filter(Boolean).join(', ')])} />}
      </>
    );
    case 'since': return <Bars rows={c.rows.map((r, i) => ({ name: r.name, value: r.days, text: t('kpis.daysAgo', { count: r.days }), strong: i === 0 }))} />;
    case 'away': return <Names rows={c.rows.map((r) => [r.name, r.late ? t('kpis.until', { day: w.day(r.to!) }) : r.day === r.to ? w.day(r.day!) : t('kpis.fromTo', { from: w.day(r.day!), to: w.day(r.to!) })])} />;
    case 'again': return <Bars rows={c.rows.map((r, i) => ({ name: r.name, value: r.n, text: w.number(r.n), strong: i === 0 }))} />;
  }
}
const key: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };

function Names({ rows }: { rows: string[][] }) {
  return <div style={{ display: 'grid', gap: 6 }}>{rows.map(([n, more], i) => <span key={i} dir="auto" style={{ color: 'var(--cth-ink-2)' }}><b style={{ fontWeight: 600, color: 'var(--cth-ink)' }}>{capital(n)}</b> {more}</span>)}</div>;
}
function Apart({ list, w }: { list?: Money[]; w: Words }) {
  const { t } = useTranslation();
  return list?.length ? <span style={sub}>{t('kpis.apart', { list: w.list(list.map(w.money)) })}</span> : null;
}

/** The title, the (i) right after its last word, and Hide. */
function Title({ p, as: As = 'h3' }: { p: CardProps; as?: 'h3' | 'span' }) {
  const { t, i18n } = useTranslation();
  const title = headline(p.card, t, p.w, pickOf(p.page), i18n.language);
  return (
    <div className="cth-kpi-title">
      <div style={{ minWidth: 0 }}><As dir="auto">{title}</As>{'\u00A0'}<InfoTip text={howCounted(p.card, t)} />{As === 'span' && <Body {...p} />}</div>
      {p.onHide && <button type="button" className="cth-kpi-hide" aria-label={t('kpis.hideAria', { name: title })} onClick={() => p.onHide!(p.card.id)}>{t('kpis.hide')}</button>}
    </div>
  );
}

export function KpiTile(p: CardProps) {
  return (
    <article className={`cth-kpi-card${p.lead ? ' cth-kpi-card-lead' : ''}`}>
      <Title p={p} />
      <Body {...p} />
    </article>
  );
}

/** The KPIs that are only a sentence, together: a card each would stand empty. */
export function KnowTile({ cards, ...p }: Omit<CardProps, 'card' | 'lead'> & { cards: KpiCard[] }) {
  const { t } = useTranslation();
  return (
    <article className="cth-kpi-card">
      <h3>{t('kpis.goodToKnow')}</h3>
      <div className="cth-kpi-know">{cards.map((c) => <Title key={c.id} p={{ ...p, card: c }} as="span" />)}</div>
    </article>
  );
}
