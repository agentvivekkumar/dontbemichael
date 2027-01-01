import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldLabel } from '@/components/fieldText';
import { PixelButton } from '@/components/PixelButton';
import { InstallOnCloseSwitch } from '@/components/updatePlan';
import { RadioRows } from '@/components/CapabilitiesTab';
import { setAppTheme, useAppTheme } from '@/design/theme';
import { Dialog } from '@/shell/Dialog';
import { LeaveOffice } from '@/shell/LeaveOffice';
import { keepTheme, useEmployeeOffice, useOfficeAway } from '@/shell/employee';
import { useStore } from '@/store/store';

/** Settings for someone who works in the office: what is theirs on this
 *  computer. Everything about the office itself is the owner's. */
export function StaffSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const here = !useOfficeAway();
  const { view } = useEmployeeOffice();
  if (!view) return null;
  const row = (label: string, children: ReactNode): ReactNode => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={fieldLabel}>{label}</span>{children}</div>
  );
  const openAgent = (id: string): void => { onClose(); useStore.getState().select(id); };
  return (
    <Dialog title={t('shell.settings')} onClose={onClose} width={440} bodyStyle={{ gap: 18 }}>
      {row(t('staff.name'), <span dir="auto" style={{ fontSize: 14, lineHeight: '20px', overflowWrap: 'anywhere' }}>{view.me.name}</span>)}
      {view.areas.length > 0 && row(t('staff.agents'), (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {view.areas.map((area) => (
            <div key={area.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 10px', fontSize: 13, lineHeight: '19px' }}>
              <span dir="auto" style={{ color: 'var(--cth-ink-3)', overflowWrap: 'anywhere' }}>{area.runs ? area.name : t('staff.viewOnly', { area: area.name })}</span>
              {view.agents.filter((a) => a.areaId === area.id).map((a) => (
                <button key={a.id} type="button" className="cth-link" onClick={() => openAgent(a.id)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 13, color: 'var(--cth-ink)', textDecoration: 'underline', textUnderlineOffset: 2 }}>
                  {a.name}{a.now === 'away' && <span style={{ color: 'var(--cth-ink-3)' }}> ({t('staff.now.away')})</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      ))}
      {row(t('staff.look'), <div><RadioRows inline value={theme} label={t('staff.look')} options={[{ value: 'light', label: t('staff.light') }, { value: 'dark', label: t('staff.dark') }]} onChange={(v) => { setAppTheme(v === 'dark' ? 'dark' : 'light'); keepTheme(); }} /></div>)}
      {row(view.me.business, (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: '20px' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: here ? 'var(--cth-green)' : 'var(--cth-amber)' }} />
          {t(here ? 'staff.connected' : 'staff.notConnected')}
          {!here && <PixelButton variant="secondary" size="sm" onClick={() => void window.staff.again()}>{t('staff.tryNow')}</PixelButton>}
        </div>
      ))}
      <InstallOnCloseSwitch />
      <LeaveOffice office={view.me.business} />
    </Dialog>
  );
}
