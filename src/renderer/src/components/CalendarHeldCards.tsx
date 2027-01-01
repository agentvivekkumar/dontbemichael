import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { dayIn, isDay, momentOf, parseRepeat, weekdayIn } from '@shared/calendarRepeat';
import { asksNewTime, type HeldCalendarChange } from '@shared/google';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import { GrowingTextarea } from './GrowingTextarea';
import { HoldsLine } from './HoldsLine';
import { blankHeld } from '@shared/outgoingSecrets';
import { PixelButton } from './PixelButton';
import { EMPLOYEE, refusalWords } from '@/shell/employee';

/**
 * A calendar change held for the owner (owner, 2026-12-11): a member whose
 * email is set to Send on approval asked to change, cancel or invite people
 * outside the business to an event. The card shows exactly what changes and
 * whether Google emails the guests; Approve has the app make it at Google, and
 * Ask for changes sends the member the owner's own words.
 */
export function CalendarHeldCards({ held, refresh, look, hiddenIds, fold }: {
  held: HeldCalendarChange[];
  refresh: () => void;
  look?: (agentId: string) => MemberLook | undefined;
  hiddenIds?: ReadonlySet<string>;
  fold?: (id: string) => FoldControl;
}) {
  return <>{held.map((h) => <HeldCard key={h.id} h={h} refresh={refresh} look={look?.(h.agentId)} hide={!!hiddenIds?.has(h.id)} fold={fold?.(h.id) ?? ALWAYS_OPEN} />)}</>;
}

const isolate = (s: string): string => `⁨${s}⁩`;
const meta: CSSProperties = { fontSize: 11.5, lineHeight: '17px', color: 'var(--cth-ink-2)', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px' };
const label: CSSProperties = { color: 'var(--cth-ink-3)' };
const value: CSSProperties = { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' };
const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: 'none', outline: 'none',
  background: 'var(--cth-card)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px'
};
const textButton: CSSProperties = { border: 0, background: 'transparent', padding: 0, cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--cth-indigo-text)' };

const DAY_ONE_SUNDAY = Date.UTC(2023, 0, 1);

/** How a series repeats, in one line: "Every Wednesday, until 31 Mar 2027".
 *  Null when it does not repeat. */
export function repeatText(recurrence: string[] | undefined, start: string | undefined, timeZone: string | undefined, t: (key: string, v?: Record<string, unknown>) => string): string | null {
  if (!recurrence?.length) return null;
  const r = parseRepeat(recurrence);
  const own = t('calendarHeld.ownPattern');
  if (!r || r.other || !start || Number.isNaN(momentOf(start, timeZone).getTime())) return own;
  const day = (v: string, o: Intl.DateTimeFormatOptions): string => new Date(`${dayIn(v, timeZone)}T12:00:00Z`).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' });
  const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const named = r.days.map((d) => weekdays.indexOf(d));
  // "The second Wednesday" and the like: Google Calendar says it better.
  if (r.days.length && (r.freq !== 'WEEKLY' || named.includes(-1))) return own;
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[r.freq];
  if (!unit) return own;
  const on = unit === 'week' ? (named.length ? named : [weekdayIn(start, timeZone)]).map((i) => new Date(DAY_ONE_SUNDAY + i * 86_400_000).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' })).join(', ')
    : unit === 'month' ? String(Number(dayIn(start, timeZone).slice(8)))
      : unit === 'year' ? day(start, { day: 'numeric', month: 'short' }) : '';
  const every = t(`calendarHeld.every.${unit}${r.interval > 1 ? 's' : ''}`, { n: r.interval, on });
  return r.count ? t('calendarHeld.ends.count', { every, n: r.count })
    : r.until ? t('calendarHeld.ends.until', { every, day: day(r.until, { day: 'numeric', month: 'short', year: 'numeric' }) })
      : t('calendarHeld.ends.never', { every });
}

/** The year, only when it isn't this one: a series can have begun long ago. */
const yearOf = (v: string, timeZone?: string): { year?: 'numeric' } => (dayOf(v, timeZone).slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' });

/** A start or end as the owner reads it: in the event's time zone when it gave one. */
export function calendarWhen(v: string, timeZone?: string, zoneOnly?: string): string {
  if (isDay(v)) {
    const d = new Date(`${v}T12:00:00`);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...yearOf(v) });
  }
  // zoneOnly: shown in that zone, without naming it.
  const zone = timeZone ?? zoneOnly;
  const d = momentOf(v, zone);
  if (Number.isNaN(d.getTime())) return v;
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', ...yearOf(v, zone), hour: 'numeric', minute: '2-digit', timeZoneName: timeZone ? 'short' : undefined };
  try { return d.toLocaleString(undefined, { ...opts, ...(zone ? { timeZone: zone } : {}) }); } catch { return d.toLocaleString(undefined, { ...opts, timeZoneName: undefined }); }
}

/** The day a start or end falls on, in the event's time zone. */
function dayOf(v: string, timeZone?: string): string {
  if (isDay(v)) return v;
  const d = momentOf(v, timeZone);
  if (Number.isNaN(d.getTime())) return v;
  try { return d.toLocaleDateString('en-CA', timeZone ? { timeZone } : {}); } catch { return d.toLocaleDateString('en-CA'); }
}

/** The end of a range: only its time when it ends the day it starts. */
export function calendarEnd(start: string, end: string, timeZone?: string): string {
  if (isDay(end) || dayOf(start, timeZone) !== dayOf(end, timeZone)) return calendarWhen(end, timeZone);
  const d = momentOf(end, timeZone);
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZoneName: timeZone ? 'short' : undefined };
  try { return d.toLocaleTimeString(undefined, { ...opts, ...(timeZone ? { timeZone } : {}) }); } catch { return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
}

/** An event's start and end in one line, or null when it gives neither. */
export function calendarRange(w: { start?: string; end?: string; timeZone?: string }, range: (from: string, to: string) => string): string | null {
  const { start, timeZone } = w;
  let end = w.end;
  // An all day event ends the day before the date Google gives as its end.
  if (end && isDay(end)) { const d = new Date(`${end}T12:00:00Z`); if (!Number.isNaN(d.getTime())) { d.setUTCDate(d.getUTCDate() - 1); end = d.toISOString().slice(0, 10); } }
  if (!start || !end || (isDay(end) && end === start)) return start ? calendarWhen(start, timeZone) : end ? calendarWhen(end, timeZone) : null;
  // The start without its zone when the end on the same day carries it.
  const sameDay = !isDay(end) && dayOf(start, timeZone) === dayOf(end, timeZone);
  return range(sameDay ? calendarWhen(start, undefined, timeZone) : calendarWhen(start, timeZone), calendarEnd(start, end, timeZone));
}

function HeldCard({ h, refresh, look: lk, hide, fold: f }: { h: HeldCalendarChange; refresh: () => void; look?: MemberLook; hide: boolean; fold: FoldControl }) {
  const { t } = useTranslation();
  const name = useStore((s) => s.agents.find((a) => a.id === h.agentId)?.name) ?? h.agentId;
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const title = t(h.kind === 'cancel' ? 'calendarHeld.cancelTitle' : h.kind === 'invite' ? 'calendarHeld.inviteTitle' : 'calendarHeld.cardTitle', { name });
  const w = h.what;

  const decide = async (decision: 'approve' | 'decline' | 'retime' | 'changes'): Promise<void> => {
    setBusy(true);
    setFailed(null);
    try {
      const res = await window.cth.decideCalendarHeld(h.id, decision, decision === 'changes' ? note : undefined);
      if (!res.ok) setFailed(res.reason ? t('calendarHeld.failed', { reason: res.reason }) : refusalWords(h.id, t('calendarHeld.failedPlain'), t));
    } catch {
      setFailed(t('calendarHeld.failedPlain'));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const range = (from: string, to: string): string => t('calendarHeld.range', { from, to });
  const ev = h.event ?? {};
  const at = calendarRange(ev, range);
  const next = calendarRange(w, range);
  const pattern = repeatText(ev.recurrence, ev.start, ev.timeZone, t);
  // A move to another day changes the pattern's words too.
  const nextPattern = repeatText(w.recurrence ?? ev.recurrence, w.start ?? ev.start, w.start ? w.timeZone ?? ev.timeZone : ev.timeZone, t);
  const when = [next ?? at, nextPattern].filter(Boolean).join(', ');
  const series = !!(ev.recurrence ?? w.recurrence);
  const times: Array<[string, string]> = [
    ...(at ? [[t(next ? 'calendarHeld.was' : series ? 'calendarHeld.first' : 'calendarHeld.at'), at] as [string, string]] : []),
    ...(next ? [[t('calendarHeld.when'), next] as [string, string]] : []),
    ...(pattern && pattern !== nextPattern ? [[t('calendarHeld.wasRepeats'), pattern] as [string, string]] : []),
    ...(nextPattern ? [[t(pattern && pattern !== nextPattern ? 'calendarHeld.newRepeats' : 'calendarHeld.repeats'), nextPattern] as [string, string]] : []),
    ...(ev.oneDate ? [[t('calendarHeld.repeats'), t('calendarHeld.oneDate')] as [string, string]] : []),
    // Said either way: a missing line read as "maybe it does" (owner,
    // 2026-12-24). Not said when Google could not be asked.
    ...(ev.start && !nextPattern && !ev.oneDate ? [[t('calendarHeld.repeats'), t('calendarHeld.noRepeat')] as [string, string]] : [])
  ];
  const rows: Array<[string, string]> = [
    // An invited guest sees where it is too.
    ...(h.kind === 'invite' && ev.location ? [[t('calendarHeld.where'), ev.location] as [string, string]] : []),
    ...(h.kind === 'invite' && ev.meet ? [[t('calendarHeld.video'), t('calendarHeld.videoMeet')] as [string, string]] : []),
    ...(w.title !== undefined ? [[t('calendarHeld.title'), w.title] as [string, string]] : []),
    ...(w.location !== undefined ? [[t('calendarHeld.place'), w.location] as [string, string]] : []),
    ...(w.description !== undefined ? [[t('calendarHeld.notes'), w.description] as [string, string]] : []),
    ...(h.says ? [[t('calendarHeld.says'), h.says] as [string, string]] : []),
    ...(w.invite?.length ? [[t('calendarHeld.invite'), w.invite.join(', ')] as [string, string]] : []),
    ...(w.remove?.length ? [[t('calendarHeld.remove'), w.remove.join(', ')] as [string, string]] : [])
  ];

  const show = (list: Array<[string, string]>): JSX.Element[] => list.map(([k, v]) => (
    <span key={k} style={{ display: 'contents' }}>
      <span style={label}>{k}</span>
      <span style={{ ...value, color: 'var(--cth-ink)' }} dir="auto">{v}</span>
    </span>
  ));

  return (
    <section
      data-calendar-held={h.id}
      aria-label={lk ? `${title}, ${lk.dept}` : title}
      data-askme-hidden={hide || undefined}
      className={foldCardClass(f.open)}
      style={foldCardStyle(f.open, hide)}
    >
      <FoldHeader open={f.open} toggle={f.toggle} late={f.late} summary={<>{isolate(blankHeld(h.title) || h.account)}{when ? <><br />{when}</> : null}</>} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={h.agentId} name={name} size={17} />
          <span>{title}<DeptTag dept={lk?.dept} /></span>
        </div>
      } />
      <FoldBody open={f.open} pin={f.pin}>
        <HoldsLine words="calendarHeld.holds" kinds={h.holds} />
        <div style={meta}>
          <span style={label}>{t('calendarHeld.event')}</span>
          <span style={{ ...value, fontWeight: 600, color: 'var(--cth-ink)' }} dir="auto">{h.title}</span>
          {show(times)}
          <span style={label}>{t('calendarHeld.calendar')}</span>
          <span style={value}>{h.account}</span>
          {show(rows)}
        </div>
        {(h.kind === 'cancel' || w.meet) && (
          <div style={{ fontSize: 12, lineHeight: '17px', fontWeight: 600, color: h.kind === 'cancel' ? 'var(--cth-coral-text)' : 'var(--cth-ink)' }}>
            {h.kind === 'cancel' ? t(ev.recurrence ? 'calendarHeld.cancelsAll' : ev.oneDate ? 'calendarHeld.cancelsOne' : 'calendarHeld.cancels') : t('calendarHeld.meet')}
          </div>
        )}
        <div style={{ fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)' }}>{h.notify ? t('calendarHeld.notify') : t('calendarHeld.quiet')}</div>
        {asking && (
          <GrowingTextarea className="cth-input" autoFocus value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} dir="auto"
            placeholder={t('calendarHeld.note')} aria-label={t('calendarHeld.note')} style={field} />
        )}
        {failed && <div role="alert" style={{ fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-coral-text)', overflowWrap: 'anywhere' }}>{failed}</div>}
        {(h.link || (asksNewTime(h) && !EMPLOYEE)) && (
          <div style={{ display: 'flex', gap: '4px 16px', flexWrap: 'wrap' }}>
            {h.link && <button type="button" onClick={() => { void window.cth.openExternal(h.link!); }} style={textButton}>{t('calendarHeld.open')}</button>}
            {!EMPLOYEE && asksNewTime(h) && !asking && <button type="button" disabled={busy} onClick={() => void decide('retime')} style={textButton}>{t('calendarHeld.retime')}</button>}
          </div>
        )}
        <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {asking ? (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking(false)}>{t('calendarHeld.cancel')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy || !note.trim()} onClick={() => void decide('changes')}>{t('calendarHeld.sendNote')}</PixelButton>
            </>
          ) : (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void decide('decline')}>{t('calendarHeld.decline')}</PixelButton>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setAsking(true)}>{t('calendarHeld.changes')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('approve')}>{t('calendarHeld.approve')}</PixelButton>
            </>
          )}
        </div>
      </FoldBody>
    </section>
  );
}
