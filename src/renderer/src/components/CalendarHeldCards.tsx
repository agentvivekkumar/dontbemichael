import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { HeldCalendarChange } from '@shared/google';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import { PixelButton } from './PixelButton';

/**
 * A calendar change held for the owner (owner, 2026-12-11): a member whose
 * email is set to Send on approval asked to change, cancel or invite people
 * outside the business to an event. The card shows exactly what changes and
 * whether Google emails the guests; Approve has the app make it at Google.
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

/** A start or end as the owner reads it: in the event's time zone when it gave one. */
export function calendarWhen(v: string, timeZone?: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T12:00:00`);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: timeZone ? 'short' : undefined };
  try { return d.toLocaleString(undefined, { ...opts, ...(timeZone ? { timeZone } : {}) }); } catch { return d.toLocaleString(undefined, { ...opts, timeZoneName: undefined }); }
}

function HeldCard({ h, refresh, look: lk, hide, fold: f }: { h: HeldCalendarChange; refresh: () => void; look?: MemberLook; hide: boolean; fold: FoldControl }) {
  const { t } = useTranslation();
  const name = useStore((s) => s.agents.find((a) => a.id === h.agentId)?.name) ?? h.agentId;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const title = t(h.kind === 'cancel' ? 'calendarHeld.cancelTitle' : h.kind === 'invite' ? 'calendarHeld.inviteTitle' : 'calendarHeld.cardTitle', { name });
  const w = h.what;

  const decide = async (decision: 'approve' | 'decline'): Promise<void> => {
    setBusy(true);
    setFailed(null);
    try {
      const res = await window.cth.decideCalendarHeld(h.id, decision);
      if (!res.ok) setFailed(res.reason ? t('calendarHeld.failed', { reason: res.reason }) : t('calendarHeld.failedPlain'));
    } catch {
      setFailed(t('calendarHeld.failedPlain'));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const when = w.start && w.end
    ? t('calendarHeld.range', { from: calendarWhen(w.start, w.timeZone), to: calendarWhen(w.end, w.timeZone) })
    : w.start ? calendarWhen(w.start, w.timeZone) : w.end ? calendarWhen(w.end, w.timeZone) : null;
  const rows: Array<[string, string]> = [
    ...(when ? [[t('calendarHeld.when'), when] as [string, string]] : []),
    ...(w.title !== undefined ? [[t('calendarHeld.title'), w.title] as [string, string]] : []),
    ...(w.location !== undefined ? [[t('calendarHeld.place'), w.location] as [string, string]] : []),
    ...(w.description !== undefined ? [[t('calendarHeld.notes'), w.description] as [string, string]] : []),
    ...(w.invite?.length ? [[t('calendarHeld.invite'), w.invite.join(', ')] as [string, string]] : []),
    ...(w.remove?.length ? [[t('calendarHeld.remove'), w.remove.join(', ')] as [string, string]] : [])
  ];

  return (
    <section
      data-calendar-held={h.id}
      aria-label={lk ? `${title}, ${lk.dept}` : title}
      data-askme-hidden={hide || undefined}
      className={foldCardClass(f.open)}
      style={foldCardStyle(f.open, hide)}
    >
      <FoldHeader open={f.open} toggle={f.toggle} summary={<>{isolate(h.title || h.account)}{when ? <><br />{when}</> : null}</>} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={h.agentId} name={name} size={17} />
          {title}
        </div>
      } />
      <FoldBody open={f.open} pin={f.pin}>
        <div style={meta}>
          <span style={label}>{t('calendarHeld.event')}</span>
          <span style={{ ...value, fontWeight: 600, color: 'var(--cth-ink)' }} dir="auto">{h.title}</span>
          <span style={label}>{t('calendarHeld.calendar')}</span>
          <span style={value}>{h.account}</span>
          {rows.map(([k, v]) => (
            <span key={k} style={{ display: 'contents' }}>
              <span style={label}>{k}</span>
              <span style={{ ...value, color: 'var(--cth-ink)' }} dir="auto">{v}</span>
            </span>
          ))}
        </div>
        {(h.kind === 'cancel' || w.meet) && (
          <div style={{ fontSize: 12, lineHeight: '17px', fontWeight: 600, color: h.kind === 'cancel' ? 'var(--cth-coral-text)' : 'var(--cth-ink)' }}>
            {h.kind === 'cancel' ? t('calendarHeld.cancels') : t('calendarHeld.meet')}
          </div>
        )}
        <div style={{ fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)' }}>{h.notify ? t('calendarHeld.notify') : t('calendarHeld.quiet')}</div>
        {failed && <div role="alert" style={{ fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-coral-text)', overflowWrap: 'anywhere' }}>{failed}</div>}
        <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
          {h.link && (
            <button type="button" onClick={() => { void window.cth.openExternal(h.link!); }}
              style={{ marginInlineEnd: 'auto', border: 0, background: 'transparent', padding: 0, cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
              {t('calendarHeld.open')}
            </button>
          )}
          <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void decide('decline')}>{t('calendarHeld.decline')}</PixelButton>
          <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('approve')}>{t('calendarHeld.approve')}</PixelButton>
        </div>
      </FoldBody>
    </section>
  );
}
