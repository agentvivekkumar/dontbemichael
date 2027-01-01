/**
 * Updates that install as the office closes, as the window shows them
 * (docs/designs/update-on-close.md): the plan main keeps, the switch in
 * Settings, and the screen while the last step of closing runs.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { UpdatePlan } from '@shared/updateOnClose';
import { PixelButton } from './PixelButton';
import { fieldLabel, hint } from './fieldText';

/** Main's plan for the waiting update, kept current; null until it is read. */
export function useUpdatePlan(): UpdatePlan | null {
  const [plan, setPlan] = useState<UpdatePlan | null>(null);
  useEffect(() => {
    let pushed = false;
    const off = window.cth.onUpdatePlan?.((p) => { pushed = true; setPlan(p); });
    void window.cth.updatePlan?.().then((p) => { if (!pushed) setPlan(p); }).catch(() => { /* the push still works */ });
    return off;
  }, []);
  return plan;
}

/** The switch, for the whole app on this computer. Not shown where the system
 *  keeps the one click. Saved at once, like Open at login. */
export function InstallOnCloseSwitch() {
  const { t } = useTranslation();
  const plan = useUpdatePlan();
  if (!plan || plan.notOnClose === 'system') return null;
  const label = t('updateOnClose.switch');
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={fieldLabel}>{label}</span>
        {plan.notOnClose === 'folder' && <span style={hint}>{t('updateOnClose.folder')}</span>}
      </div>
      {plan.notOnClose !== 'folder' && (
        <PixelButton variant={plan.on ? 'primary' : 'secondary'} size="sm" ariaLabel={`${label}: ${plan.on ? t('common.on') : t('common.off')}`}
          onClick={() => { void window.cth.updateSetOnClose(!plan.on); }}>
          {plan.on ? t('common.on') : t('common.off')}
        </PixelButton>
      )}
    </div>
  );
}

/** Everything is stopped and the update is going in: this takes the whole
 *  window's place, so nothing behind it asks an office that is gone. */
export function InstallingGate({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<{ version: string; reopen: boolean } | null>(null);
  useEffect(() => window.cth.onUpdateInstalling?.(setNow), []);
  return now ? <Installing {...now} /> : children;
}

function Installing({ version, reopen }: { version: string; reopen: boolean }) {
  const { t } = useTranslation();
  const [skipped, setSkipped] = useState(false);
  return (
    <div className="cth-titlebar-drag" style={page}>
      <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
        <b style={{ fontSize: 16, lineHeight: '22px', fontWeight: 600 }}>{t('updateOnClose.installing', { version })}</b>
        <span style={{ fontSize: 13, lineHeight: '19px', color: 'var(--cth-ink-2)' }}>{t(reopen ? 'updateOnClose.reopens' : 'updateOnClose.closes')}</span>
      </div>
      <span aria-hidden="true" className="cth-installing-line" />
      <span className="cth-titlebar-nodrag">
        <PixelButton variant="secondary" size="sm" disabled={skipped} onClick={() => { setSkipped(true); void window.cth.updateSkipInstall(); }}>
          {t(reopen ? 'updateOnClose.reopenWithout' : 'updateOnClose.closeWithout')}
        </PixelButton>
      </span>
    </div>
  );
}

const page: CSSProperties = {
  minHeight: '100vh', boxSizing: 'border-box', padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
  background: 'var(--cth-bg)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)'
};
