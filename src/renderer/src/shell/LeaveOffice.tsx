import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelButton } from '@/components/PixelButton';

/** Leave this office, on an employee's computer. Asks first: coming back takes a new invite. */
export function LeaveOffice({ office }: { office: string }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <button type="button" className="cth-link" onClick={() => setAsking(true)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', textDecoration: 'underline', textUnderlineOffset: 2, alignSelf: 'flex-start' }}>{t('staff.leave')}</button>;
  }
  return (
    <div role="group" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={{ fontSize: 12.5, lineHeight: '18px' }}>{t('staff.leaveAsk', { office })}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <PixelButton variant="ghost" size="sm" autoFocus onClick={() => setAsking(false)}>{t('common.cancel')}</PixelButton>
        <PixelButton variant="destructive" size="sm" onClick={() => void window.staff.leave()}>{t('staff.leaveYes')}</PixelButton>
      </div>
    </div>
  );
}
