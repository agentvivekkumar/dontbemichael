/**
 * "Which industry are you in?": Michael's card on Needs you for an office set
 * up before setup asked (docs/designs/standard-industry-names.md, owner D5,
 * 2026-12-23). Once: a pick or Not now ends it, and Settings keeps the field.
 *
 * The app makes this card, like the new model card: nothing goes in tasks.json,
 * so no agent can write it or answer it.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { CompanyProfile } from '@shared/companyProfile';
import type { IndustryId } from '@shared/industries';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import { IndustrySelect } from './IndustrySelect';
import { PixelButton } from './PixelButton';

/** Saved on top of the latest profile, so nothing written since is undone.
 *  False when it could not be saved. */
export async function answerIndustry(answer: Pick<CompanyProfile, 'industryGroup' | 'industryAsked'>): Promise<boolean> {
  try {
    const latest = (await window.cth.getConfig()).companyProfile;
    await window.cth.updateConfig({ companyProfile: { ...latest, ...answer } });
    return true;
  } catch (e) {
    console.error('[industry card] The answer was not saved:', e);
    return false;
  }
}

export function IndustryCard({ businessType }: { businessType?: string }) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const agents = useStore((s) => s.agents);
  const [pick, setPick] = useState<IndustryId>();
  const [state, setState] = useState<'open' | 'saving' | 'failed'>('open');
  // A second click can land before the buttons turn off.
  const saving = useRef(false);
  const title = t('industryCard.title');

  const answer = async (a: Parameters<typeof answerIndustry>[0]): Promise<void> => {
    if (saving.current) return;
    saving.current = true;
    setState('saving');
    // Saved, the config changes and the card goes (App.tsx).
    const ok = await answerIndustry(a);
    saving.current = false;
    setState(ok ? 'open' : 'failed');
  };

  return (
    <section aria-label={title} data-askme-id="industry" style={card}>
      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: '18px', letterSpacing: '-0.01em', color: 'var(--cth-ink)' }}>{title}</div>
      {/* From Michael, like every ask: only Michael speaks to the owner. */}
      <div style={{ marginTop: 6 }}>
        <span style={personChip}><AgentAvatar id={agents.find((a) => a.isGod)?.id} name={godName} size={16} />{godName}</span>
      </div>
      <IndustrySelect businessType={businessType} value={pick} onPick={setPick} label={title} disabled={state === 'saving'} style={{ marginTop: 10 }} />
      <p style={{ ...line, color: 'var(--cth-ink-3)' }}>{t('industryCard.why')}</p>
      {/* Always there, so a screen reader hears the line when it fills. */}
      <div role="status" style={state === 'failed' ? { ...line, color: 'var(--cth-coral-text)' } : undefined}>
        {state === 'failed' && t('industryCard.failed')}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 12 }}>
        <PixelButton variant="secondary" size="sm" disabled={state === 'saving'} onClick={() => { void answer({ industryAsked: true }); }}>{t('industryCard.notNow')}</PixelButton>
        <PixelButton variant="primary" size="sm" disabled={state === 'saving' || !pick} onClick={() => { void answer({ industryGroup: pick }); }}>{t('industryCard.save')}</PixelButton>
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
