import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTACT_EMAIL } from '@shared/appName';
import { cityLine, cleanCompanyProfile, officeMayOpen, type CompanyProfile } from '@shared/companyProfile';
import { placeVerdict } from '@shared/servedPlaces';
import type { HarnessConfig } from '@/store/config';
import { CompanyProfileFields } from './CompanyProfileFields';
import { PixelButton } from './PixelButton';

/**
 * The plain note for a business in a place under full US sanctions
 * (servedPlaces.ts, owner, 2026-12-30). Setup shows it on the Business step and
 * goes no further; an office already set up shows it instead of the office.
 */
export function NotServedNote({ setup = false }: { setup?: boolean }) {
  const { t } = useTranslation();
  return (
    <div role="alert" data-not-served style={{
      borderRadius: 'var(--cth-r-md)', padding: '10px 12px',
      background: 'var(--cth-coral-light)', boxShadow: 'inset 0 0 0 1px var(--cth-coral)',
      fontSize: 14, lineHeight: '20px', color: 'var(--cth-ink-900)', display: 'flex', flexDirection: 'column', gap: 6
    }}>
      <b>{t('notServed.title')}</b>
      <span>{t('notServed.body')}</span>
      {/* Setup has no Save and needs no new start (owner, 2026-12-31). */}
      {!setup && <span>{t('notServed.wrong')}</span>}
      <span>{t('notServed.questions', { email: CONTACT_EMAIL })}</span>
    </div>
  );
}

/**
 * In place of the office, for an office whose address is not served or still
 * needs an answer. The owner can correct the address and save; the office opens
 * after the app is opened again, because the team was never started (`held`).
 * A team already running when the address changed keeps going until the app is
 * closed, so the closing bar shows here too.
 */
export function NotServedScreen({ config, held, closingBar }: { config: HarnessConfig; held: boolean; closingBar?: ReactNode }) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<CompanyProfile>(() => cleanCompanyProfile(config.companyProfile));
  // Corrected and saved before this window loaded: only the new start is left.
  const [saved, setSaved] = useState(() => held && officeMayOpen(config));
  const [busy, setBusy] = useState(false);
  const verdict = placeVerdict(profile.address, profile.heldArea);
  const save = async () => {
    setBusy(true);
    const clean = cleanCompanyProfile(profile);
    await window.cth.updateConfig({ companyProfile: clean, businessCity: cityLine(clean.address) ?? config.businessCity });
    setBusy(false);
    setSaved(true);
  };
  return (
    <main style={{ minHeight: '100vh', background: 'var(--cth-cream-100)', display: 'flex', justifyContent: 'center', padding: '48px 16px' }}>
      <div style={{ width: 'min(640px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {verdict === 'not-served' && <NotServedNote />}
        {/* What the office waits for, or the owner sees only a form. */}
        {verdict === 'ask-region' && <b role="status" style={{ fontSize: 14, color: 'var(--cth-ink-900)' }}>{t('companyProfile.missing.region')}</b>}
        {verdict === 'ask-held-area' && <b role="status" style={{ fontSize: 14, color: 'var(--cth-ink-900)' }}>{t('companyProfile.missing.heldArea')}</b>}
        <CompanyProfileFields value={profile} onChange={(next) => { setProfile(next); setSaved(false); }} parts={['essentials']}
          missing={verdict === 'ask-region' ? ['region'] : verdict === 'ask-held-area' ? ['heldArea'] : []} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <PixelButton variant="primary" size="md" disabled={busy || verdict === 'ask-region' || verdict === 'ask-held-area'} onClick={() => void save()}>
            {t('notServed.save')}
          </PixelButton>
          {saved && <span role="status" style={{ fontSize: 13, color: 'var(--cth-ink-2)' }}>{t('notServed.saved')}</span>}
        </div>
        {closingBar}
      </div>
    </main>
  );
}
