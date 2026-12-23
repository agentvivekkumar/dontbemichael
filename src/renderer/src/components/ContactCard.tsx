/**
 * "Confirm your contact details": Michael's card on Needs you for an office
 * set up before the app sent its owner's name and public email (owner,
 * 2026-12-23, docs/designs/which-businesses-run-the-office.md). Nothing about
 * the person is sent until Save. Once: Save or Not now ends it.
 *
 * The app makes this card, like the industry card: nothing goes in tasks.json,
 * so no agent can write it or answer it.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { PRIVACY_URL } from '@shared/appName';
import type { CompanyProfile } from '@shared/companyProfile';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import { Field } from './fieldText';
import { PixelButton } from './PixelButton';

type Answer = Pick<CompanyProfile, 'ownerContact' | 'ceo' | 'email'>;

/** False when it could not be saved. */
export async function answerContact(answer: Answer): Promise<boolean> {
  try {
    await window.cth.answerContact(answer);
    return true;
  } catch (e) {
    console.error('[contact card] The answer was not saved:', e);
    return false;
  }
}

export function ContactCard({ name: savedName, email: savedEmail }: { name?: string; email?: string }) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const agents = useStore((s) => s.agents);
  const [name, setName] = useState(savedName ?? '');
  const [email, setEmail] = useState(savedEmail ?? '');
  const [state, setState] = useState<'open' | 'saving' | 'failed'>('open');
  // A second click can land before the buttons turn off.
  const saving = useRef(false);
  const title = t('contactCard.title');

  const answer = async (a: Answer): Promise<void> => {
    if (saving.current) return;
    saving.current = true;
    setState('saving');
    // Saved, the config changes and the card goes (App.tsx).
    const ok = await answerContact(a);
    saving.current = false;
    setState(ok ? 'open' : 'failed');
  };

  return (
    <section aria-label={title} data-askme-id="contact" style={card}>
      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: '18px', letterSpacing: '-0.01em', color: 'var(--cth-ink)' }}>{title}</div>
      {/* From Michael, like every ask: only Michael speaks to the owner. */}
      <div style={{ marginTop: 6 }}>
        <span style={personChip}><AgentAvatar id={agents.find((a) => a.isGod)?.id} name={godName} size={16} />{godName}</span>
      </div>
      <p style={{ ...line, color: 'var(--cth-ink-2)' }}>
        {t('contactCard.body')}{' '}
        <button type="button" style={link} onClick={() => { void window.cth.openExternal(PRIVACY_URL); }}>{t('contactCard.policy')}</button>
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
        <Field label={t('companyProfile.ceo')}>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={state === 'saving'} className="cth-input" style={input} />
        </Field>
        <Field label={t('companyProfile.email')}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} disabled={state === 'saving'} className="cth-input" style={input} />
        </Field>
      </div>
      {/* Always there, so a screen reader hears the line when it fills. */}
      <div role="status" style={state === 'failed' ? { ...line, color: 'var(--cth-coral-text)' } : undefined}>
        {state === 'failed' && t('contactCard.failed')}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 12 }}>
        <PixelButton variant="secondary" size="sm" disabled={state === 'saving'} onClick={() => { void answer({ ownerContact: 'no' }); }}>{t('contactCard.notNow')}</PixelButton>
        <PixelButton variant="primary" size="sm" disabled={state === 'saving' || !name.trim()} onClick={() => { void answer({ ownerContact: 'yes', ceo: name, email }); }}>{t('contactCard.save')}</PixelButton>
      </div>
    </section>
  );
}

const card: CSSProperties = {
  position: 'relative', flexShrink: 0, padding: '13px 14px', borderRadius: 'var(--cth-r-xl)',
  background: 'var(--cth-card)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2), var(--cth-shadow-md)'
};
const personChip: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, height: 22, padding: '0 9px 0 3px', borderRadius: 'var(--cth-r-pill)',
  background: 'var(--cth-neutral-soft)', fontSize: 11.5, fontWeight: 600, color: 'var(--cth-ink-2)'
};
const line: CSSProperties = { margin: '8px 0 0', fontSize: 12, lineHeight: '17px' };
const link: CSSProperties = {
  border: 'none', padding: 0, background: 'transparent', cursor: 'pointer', font: 'inherit', fontWeight: 600,
  color: 'var(--cth-ink)', textDecoration: 'underline', textUnderlineOffset: 2
};
const input: CSSProperties = {
  padding: '7px 10px', border: 'none', background: 'var(--cth-card)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 13, color: 'var(--cth-ink)', minWidth: 0
};
