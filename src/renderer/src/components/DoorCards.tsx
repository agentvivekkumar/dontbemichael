import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DoorState, JoinWaiting, OthersWaiting } from '@shared/officeDoor';
import { PixelButton } from './PixelButton';
import { foldCardStyle } from './AskCardFold';
import { WAITING_PERSON_ATTR } from './useHeldPlace';

/** Someone's computer asks to join (main/doorDesk.ts): the owner compares the
 *  number with the one on their screen, then lets it in. They wait at their
 *  screen and it needs nothing from the team, so the card never folds and never
 *  waits behind another one, not even a stop (owner, 2026-12-29). Not the
 *  board's open card, so it carries no `cth-askme-card`. */
export function JoinCards({ joining, refresh }: { joining: JoinWaiting[]; refresh: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const decide = async (id: string, ok: boolean): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const r = await window.cth.doorLetIn(id, ok).catch(() => ({ ok: false }));
    setFailed(r.ok ? null : id);
    setBusy(false);
    refresh();
  };
  return (
    <>
      {joining.map((w) => {
        const title = t('askMe.joinTitle', { person: w.person });
        return (
          <section key={w.id} aria-label={title} {...{ [WAITING_PERSON_ATTR]: '' }} style={foldCardStyle(true, false)}>
            <div dir="auto" style={{ fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>{title}</div>
            <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>{t('askMe.joinCheck', { person: w.person, computer: w.computer })}</div>
            <div style={{ padding: '8px 0', textAlign: 'center', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-indigo-soft)', color: 'var(--cth-indigo-text)', fontFamily: 'var(--cth-font-mono)', fontSize: 22, lineHeight: '28px', fontWeight: 600 }}>{w.check}</div>
            {w.replaces && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>{t('askMe.joinReplaces', { computer: w.replaces })}</div>}
            {failed === w.id && <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t('askMe.joinFailed')}</div>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' }}>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void decide(w.id, false)}>{t('askMe.joinNo')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide(w.id, true)}>{t('askMe.joinYes')}</PixelButton>
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Once, for people who had joined while money still waited for the owner
 *  (owner, 2026-12-31): from OK on, each decides everything in their
 *  departments. Until then their sensitive cards stay the owner's. */
export function RuleCard({ rule, refresh }: { rule: DoorState['rule']; refresh: () => void }) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  if (!rule.length) return null;
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  const title = t('askMe.ruleTitle');
  const ok = async (): Promise<void> => {
    if (state === 'busy') return;
    setState('busy');
    // Only who the card names: someone could be added while it is read.
    const r = await window.cth.doorRule(rule.map((x) => x.personId)).catch(() => ({ ok: false }));
    setState(r.ok ? 'idle' : 'failed');
    refresh();
  };
  return (
    <section aria-label={title} style={foldCardStyle(true, false)}>
      <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>{title}</div>
      {rule.map((x) => <div key={x.personId} dir="auto" style={{ fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>{t('askMe.ruleLine', { person: x.person, areas: list.format(x.areas) })}</div>)}
      <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)' }}>{t('askMe.ruleStays')}</div>
      {state === 'failed' && <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t('askMe.joinFailed')}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' }}>
        <PixelButton variant="secondary" size="sm" disabled={state === 'busy'} onClick={() => window.dispatchEvent(new CustomEvent('cth:open-settings', { detail: { section: 'People' } }))}>{t('askMe.ruleChange')}</PixelButton>
        <PixelButton variant="primary" size="sm" disabled={state === 'busy'} onClick={() => void ok()}>{t('askMe.ruleOk')}</PixelButton>
      </div>
    </section>
  );
}

/** One line for each person whose cards wait for them and not for the owner,
 *  who can still open and answer them. */
export function OthersLine({ others, refresh }: { others: OthersWaiting[]; refresh: () => void }) {
  const { t, i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  return (
    <>
      {others.map((o) => (
        <div key={o.personId} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', padding: '0 2px' }}>
          <span dir="auto" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{t('askMe.others', { count: o.count, person: o.person, areas: list.format(o.areas) })}</span>
          <PixelButton variant="ghost" size="sm" ariaLabel={t(o.shown ? 'askMe.othersHideFor' : 'askMe.othersOpenFor', { person: o.person })} onClick={() => void window.cth.doorShow(o.personId, !o.shown).then(refresh)}>{t(o.shown ? 'askMe.othersHide' : 'askMe.othersOpen')}</PixelButton>
        </div>
      ))}
    </>
  );
}
