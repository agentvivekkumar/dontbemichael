/**
 * The owner's day on Needs you, the next event chip in the bottom bar, and
 * tomorrow's first events on the closing bar (docs/designs/today-calendar.md;
 * look 5A, chip P2, first read 2A, keyboard 6A; 3 events then "N more", owner 2026-12-16).
 * Refresh and Try again: docs/designs/today-calendar-refresh.md (D1, E1, E2, DR1 to DR3).
 *
 * Never counted in Needs you: the card only shows the day. Event text is plain
 * text from Google, never markdown or HTML.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  countdowns, dayStart, todayFold, TODAY_SHOWN, joinOpen, nextEvent, todaySections, waitingFor, countdown,
  refreshAge, todayCardShows, type Countdown, type RefreshAge, type TodayEvent, type WaitingHold, type WaitingMail
} from '@shared/todayEvents';
import { parsePlace } from '@shared/settingsPlaces';
import { openPlace } from '@/markdown/PlaceChip';
import { useStore } from '@/store/store';
import { pressToday, refreshToday, useToday } from '@/shell/useToday';
import { InfoTip } from './InfoTip';
import { hint, partLabel } from './fieldText';
import { clockParts } from '@shared/clockParts';

const clockTime = (t: number, lng: string): string => new Date(t).toLocaleTimeString(lng, { hour: 'numeric', minute: '2-digit' });
const dayLabel = (t: number, lng: string): string => new Date(t).toLocaleDateString(lng, { weekday: 'short', day: 'numeric', month: 'short' });
const titleOf = (e: TodayEvent, t: TFunction): string => e.title || t('today.noTitle');

function soonText(c: Countdown | undefined, t: TFunction): string {
  if (!c) return '';
  if (c.kind === 'now') return t('today.now');
  if (c.kind === 'min') return t('today.inMin', { count: c.n });
  return c.m ? t('today.inHourMin', { h: c.n, m: c.m }) : t('today.inHour', { h: c.n });
}
function spokenSoon(c: Countdown | undefined, t: TFunction): string {
  if (!c) return '';
  if (c.kind === 'now') return t('today.spokenNow');
  if (c.kind === 'min') return t('today.spokenMin', { count: c.n });
  const hours = t('today.spokenHour', { count: c.n });
  return c.m ? t('today.spokenHourMin', { count: c.m, hours }) : hours;
}

const open = (url: string | undefined): void => { if (url) void window.cth.openExternal(url); };

const ClockIcon = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  </svg>
);

const card: CSSProperties = {
  flexShrink: 0, background: 'var(--cth-card)', borderRadius: 'var(--cth-r-xl)', padding: '12px 14px 10px',
  boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)', fontFamily: 'var(--cth-font-ui)', color: 'var(--cth-ink)'
};
const linkBtn: CSSProperties = {
  border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', font: 'inherit',
  fontSize: 11, lineHeight: '15px', fontWeight: 600, color: 'var(--cth-indigo-text)', textDecoration: 'none'
};
/** The Needs you column root, where focus goes when a press hides the card (eng outside voice 8). */
export const NEEDS_YOU_COLUMN_ID = 'cth-needs-you-column';
const REFRESH_ID = 'cth-today-refresh';

function ageLabel(a: RefreshAge | null, t: TFunction): string {
  if (!a) return t('today.refresh');
  if (a.kind === 'now') return t('today.refreshAgeNow');
  return a.kind === 'min' ? t('today.refreshAgeMin', { count: a.n }) : t('today.refreshAgeHour', { count: a.n });
}

/** The Refresh button and Try again. After the press, focus goes where the
 *  owner can still act: the Needs you column when the card is gone, the
 *  Refresh button when the pressed Try again line is gone (OV3). */
async function pressAndFocus(from: 'refresh' | 'retry', accountId?: string): Promise<void> {
  await pressToday();
  const snap = useToday.peek();
  const cardShows = todayCardShows(snap.view, Date.now());
  if (!cardShows) { document.getElementById(NEEDS_YOU_COLUMN_ID)?.focus(); return; }
  if (from === 'retry' && accountId && !document.querySelector(`[data-today-retry="${CSS.escape(accountId)}"]`)) {
    document.getElementById(REFRESH_ID)?.focus();
  }
}

const quiet: CSSProperties = { fontSize: 12, lineHeight: '16.5px', color: 'var(--cth-ink-3)', padding: '4px 0' };

export interface TodayCardProps {
  /** The column is hidden: an opened "N more" folds back. */
  hidden: boolean;
  mail: readonly WaitingMail[];
  holds: readonly WaitingHold[];
  /** Opening or closing time: the waiting count shows but does not open. */
  locked: boolean;
  /** Opens the first card a "N waiting on you" counts (E4b). */
  onWaiting: (keys: string[]) => void;
}

/** The Today card at the top of Needs you. */
export function TodayCard({ hidden, mail, holds, locked, onWaiting }: TodayCardProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const { view, now, pressing } = useToday();
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState(false);
  useEffect(() => { if (hidden) setExpanded(false); }, [hidden]);
  const s = useMemo(() => (view ? todaySections(view, now) : null), [view, now]);
  const soon = useMemo(() => (s ? countdowns(s.today, now) : new Map<number, Countdown>()), [s, now]);
  if (!s || s.state === 'none') return null;
  // Nothing to show and nothing failed: no card at all (owner, 2026-12-16).
  if (s.state === 'ready' && !s.today.length && !s.tomorrow?.length && !s.failures.length) return null;
  const fold = todayFold(s.today, s.tomorrow, expanded);
  // The next calendar day, not 24 hours on: a clock change day is 23 or 25 hours long.
  const tomorrowAt = dayStart(now, 1);

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <ClockIcon />
      <span style={{ fontSize: 13, lineHeight: '18px', fontWeight: 600 }}>{t('today.title')}</span>
      <span style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-ink-3)' }}>{dayLabel(now, lng)}</span>
      <span style={{ marginInlineStart: 'auto', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        {(() => {
          // DR1 (owner 2026-12-17): while a press reads the arrow spins until the read
          // ends and presses are ignored; it never looks switched off. Never the disabled
          // attribute, so keyboard focus stays (DR3: -5 px keeps the row 18 px).
          const label = pressing ? t('today.refreshing') : ageLabel(refreshAge(view, now), t);
          return (
            <button
              type="button" id={REFRESH_ID} title={label} aria-label={label}
              aria-disabled={pressing ? 'true' : undefined} aria-busy={pressing ? 'true' : undefined}
              onClick={() => { if (!pressing) void pressAndFocus('refresh'); }}
              onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
              className="cth-today-refresh"
              style={{
                width: 28, height: 28, marginBlock: -5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                border: 'none', borderRadius: 'var(--cth-r-sm)', padding: 0,
                background: hover && !pressing ? 'var(--cth-card-2)' : 'transparent',
                color: 'var(--cth-ink-3)', cursor: pressing ? 'progress' : 'pointer'
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={pressing ? 'cth-today-refresh-spin' : undefined}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg>
            </button>
          );
        })()}
        <InfoTip text={t('today.info')} align="end" />
      </span>
    </div>
  );

  const row = (e: TodayEvent, c: Countdown | undefined, key: string) => {
    const title = titleOf(e, t);
    const when = e.allDay ? t('today.allDay') : clockTime(e.start, lng);
    const spoken = spokenSoon(c, t);
    const label = t(e.open ? 'today.rowLabel' : 'today.rowLabelPlain', { when, title, soon: spoken ? `, ${spoken}` : '' });
    const join = joinOpen(e, now) ? e.join : undefined;
    const waits = waitingFor(e, mail, holds);
    const timeStyle: CSSProperties = e.allDay
      ? { fontSize: 11, lineHeight: '15px', color: 'var(--cth-ink-3)' }
      : { fontFamily: 'var(--cth-font-mono)', fontSize: 12, fontWeight: 600, color: 'var(--cth-ink)' };
    const main = (
      <>
        <span style={{ width: 64, flexShrink: 0, ...timeStyle }}>{when}</span>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, lineHeight: '18px', color: 'var(--cth-ink)' }}>{title}</span>
      </>
    );
    const mainStyle: CSSProperties = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, minHeight: 28, padding: 0, border: 'none', background: 'transparent', textAlign: 'start', font: 'inherit', color: 'inherit' };
    return (
      <div key={key} className="cth-today-row" style={{ margin: '0 -6px', padding: '1px 6px', borderRadius: 'var(--cth-r-sm)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 30 }}>
          {e.open
            ? <button type="button" title={title} aria-label={label} onClick={() => open(e.open)} style={{ ...mainStyle, cursor: 'pointer' }}>{main}</button>
            : <div title={title} style={mainStyle}>{main}</div>}
          {c && (c.kind === 'now'
            ? <span aria-hidden="true" style={{ fontSize: 10, lineHeight: '13px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--cth-green-text)', background: 'var(--cth-green-soft)', borderRadius: 'var(--cth-r-pill)', padding: '2px 7px', whiteSpace: 'nowrap' }}>{soonText(c, t)}</span>
            : <span aria-hidden="true" style={{ fontSize: 11, lineHeight: '15px', fontWeight: 600, color: 'var(--cth-indigo-text)', whiteSpace: 'nowrap' }}>{soonText(c, t)}</span>)}
          {join && (
            <span style={{ height: 28, display: 'inline-flex', alignItems: 'center' }}>
              <button type="button" onClick={() => open(join)} aria-label={t('today.joinLabel', { title })} title={t('today.joinHost', { host: hostOf(join) })}
                style={{ height: 26, padding: '0 10px', border: 'none', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-indigo)', color: 'var(--cth-on-indigo)', font: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {t('today.join')}
              </button>
            </span>
          )}
        </div>
        {waits.length > 0 && (
          <div style={{ paddingInlineStart: 72, marginTop: -4, paddingBottom: 2 }}>
            <button type="button" disabled={locked} onClick={() => onWaiting(waits)} aria-label={t('today.waitingLabel', { count: waits.length, title })}
              style={{ ...linkBtn, color: 'var(--cth-coral-text)', cursor: locked ? 'default' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--cth-coral-base)' }} />
              {t('today.waiting', { count: waits.length })}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <section role="region" aria-label={t('today.title')} data-today-card="" tabIndex={-1} style={card}>
      {header}
      {s.state === 'reading' ? (
        <div style={quiet}>{t('today.reading')}</div>
      ) : (<>
        {fold.today.map((e, i) => row(e, soon.get(i), `${e.accountId}|${e.calendarId}|${e.eventId}`))}
        {fold.tomorrow.length > 0 && (<>
          <div style={{ ...partLabel, display: 'flex', alignItems: 'center', gap: 8, margin: fold.today.length ? '8px 0 2px' : '0 0 2px' }}>
            {t('today.tomorrow', { date: dayLabel(tomorrowAt, lng) })}
            <span aria-hidden="true" style={{ flex: 1, height: 1, background: 'var(--cth-line)' }} />
          </div>
          {fold.tomorrow.map((e) => row(e, undefined, `${e.accountId}|${e.calendarId}|${e.eventId}`))}
        </>)}
        {fold.rest > 0 && <button type="button" onClick={() => setExpanded(true)} style={{ ...linkBtn, padding: '4px 0 2px' }}>{t('today.more', { count: fold.rest })}</button>}
        {expanded && s.today.length + (s.tomorrow?.length ?? 0) > TODAY_SHOWN && <button type="button" onClick={() => setExpanded(false)} style={{ ...linkBtn, padding: '4px 0 2px' }}>{t('today.showLess')}</button>}
        {s.cutShort && <div style={{ ...quiet, fontSize: 11 }}>{t('today.cutShort')}</div>}
      </>)}
      {s.failures.map((f) => (
        <div key={f.accountId} role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11, lineHeight: '15px', color: 'var(--cth-amber-text)', background: 'var(--cth-amber-soft)', borderRadius: 'var(--cth-r-sm)', padding: '5px 8px', marginTop: 6 }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}>
            <path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
          </svg>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t('today.failed', { email: f.email })}</span>
          {f.signIn && (
            <button type="button" onClick={() => { const p = parsePlace('dbm:settings/connections/google'); if (p) openPlace(p); }}
              style={{ ...linkBtn, marginInlineStart: 'auto', whiteSpace: 'nowrap' }}>{t('today.signIn')}</button>
          )}
          {f.retry && !f.signIn && (
            // E1: only a connected account whose read failed; the same read as Refresh (R2: dims as it does).
            <button type="button" data-today-retry={f.accountId}
              aria-disabled={pressing ? 'true' : undefined} aria-busy={pressing ? 'true' : undefined}
              onClick={() => { if (!pressing) void pressAndFocus('retry', f.accountId); }}
              style={{ ...linkBtn, marginInlineStart: 'auto', whiteSpace: 'nowrap', cursor: pressing ? 'progress' : 'pointer' }}>{t('today.tryAgain')}</button>
          )}
        </div>
      ))}
    </section>
  );
}

function hostOf(url: string): string {
  try { return new URL(url).hostname; } catch { return ''; }
}

/** The next event chip in the bottom bar (P2): its own look beside Next job. */
export function NextEventChip() {
  const { t, i18n } = useTranslation();
  const { view, now } = useToday();
  const s = useMemo(() => (view ? todaySections(view, now) : null), [view, now]);
  if (!s || s.state !== 'ready') return null;
  const next = nextEvent(s.today, now);
  const openToday = () => useStore.getState().openNeedsYou({ focus: 'today' });
  const chip: CSSProperties = {
    pointerEvents: 'auto', height: 40, padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: 8,
    maxWidth: 300, border: 'none', borderRadius: 'var(--cth-r-lg)', cursor: 'pointer',
    background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)',
    fontFamily: 'var(--cth-font-ui)', fontSize: 11.5, color: 'var(--cth-ink-2)', whiteSpace: 'nowrap'
  };
  if (!next) {
    // Every account failed and nothing was ever read: say so, nothing else.
    const neverRead = view!.accounts.every((a) => !a.covered) && s.failures.length === view!.accounts.length;
    if (!neverRead) return null;
    return (
      <button type="button" data-today-chip="" onClick={openToday} aria-label={t('today.notReadLabel')} style={chip}>
        <ClockIcon /><span style={{ color: 'var(--cth-amber-text)', fontWeight: 600 }}>{t('today.notRead')}</span>
      </button>
    );
  }
  const c = countdown(next, now);
  const lead = !c ? '' : c.kind === 'now' ? t('today.chipNow') : c.kind === 'min' ? t('today.chipInMin', { count: c.n }) : c.m ? t('today.chipInHourMin', { h: c.n, m: c.m }) : t('today.chipInHour', { h: c.n });
  const title = titleOf(next, t);
  const label = t('today.chipLabel', { title, time: clockTime(next.start, i18n.language), soon: spokenSoon(c ?? undefined, t) });
  return (
    <button type="button" data-today-chip="" onClick={openToday} aria-label={label} title={label} style={chip}>
      <ClockIcon />
      <span style={{ color: 'var(--cth-indigo-text)', fontWeight: 600 }}>{lead}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--cth-ink)' }}>{title}</span>
    </button>
  );
}

/** Tomorrow's first events on the closing bar (E5): the cache at once, a fresh read if it lands. */
export function ClosingTomorrow() {
  const { t, i18n } = useTranslation();
  const { view } = useToday();
  const [at] = useState(() => Date.now());
  // A fresh read each time closing shows (E3), with 5 seconds to land; closing never waits on it.
  useEffect(() => { void refreshToday({ maxAgeMs: 0, wait: true, waitMs: 5_000 }); }, []);
  const s = useMemo(() => (view ? todaySections(view, at) : null), [view, at]);
  if (!s || s.state !== 'ready') return null;
  // Tomorrow's first events whatever today holds: the owner is leaving.
  const t1 = new Date(at); const start = new Date(t1.getFullYear(), t1.getMonth(), t1.getDate() + 1).getTime();
  const end = new Date(t1.getFullYear(), t1.getMonth(), t1.getDate() + 2).getTime();
  const tomorrow = (view ? todaySections(view, start).today : []).filter((e) => e.allDay || e.start < end).slice(0, 3);
  if (!tomorrow.length) return null;
  // A quiet footer under the closing bar (design review 2026-12-16): a tinted
  // strip starting at the bar's text column (14 + 32 moon + 12), the shared grey
  // hint as its label, one line that never wraps. A time's digits are mono and never break;
  // its AM or PM is small; a long title stops at 210 px so short ones stay whole.
  return (
    <div role="group" aria-label={t('today.closingTomorrow')} style={{ display: 'flex', alignItems: 'baseline', gap: 16, minWidth: 0, overflow: 'hidden', background: 'var(--cth-card-2)', borderTop: '1px solid var(--cth-line)', padding: '9px 14px 10px 58px', fontSize: 12, lineHeight: '16px', color: 'var(--cth-ink-2)' }}>
      <span style={{ ...hint, lineHeight: '16px', flexShrink: 0 }}>{t('today.closingTomorrow')}</span>
      {tomorrow.map((e) => (
        <span key={`${e.accountId}|${e.eventId}`} style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, flex: '0 1 auto', minWidth: 0 }}>
          {e.allDay
            ? <span style={{ flexShrink: 0, whiteSpace: 'nowrap', fontWeight: 500, color: 'var(--cth-ink)' }}>{t('today.allDay')}</span>
            : (
              <span style={{ flexShrink: 0, whiteSpace: 'nowrap', color: 'var(--cth-ink)' }}>
                {clockParts(e.start, i18n.language).map((p, i) => p.period
                  ? <small key={i} style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--cth-ink-3)', margin: '0 2px' }}>{p.text}</small>
                  : <span key={i} style={{ fontFamily: 'var(--cth-font-mono)', fontWeight: 500 }}>{p.text}</span>)}
              </span>
            )}
          <span style={{ minWidth: 0, maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{titleOf(e, t)}</span>
        </span>
      ))}
    </div>
  );
}

/** The column's spoken answer to a press (DR2, R1): mounted with the column,
 *  never in the card, which renders nothing once a press leaves it empty. */
export function TodayPressStatus() {
  const { t } = useTranslation();
  const { pressResult } = useToday();
  const text = pressResult === 'done' ? t('today.refreshDone') : pressResult === 'failed' ? t('today.refreshFailed') : '';
  return <div role="status" className="cth-sr-only" data-today-press-status="">{text}</div>;
}
