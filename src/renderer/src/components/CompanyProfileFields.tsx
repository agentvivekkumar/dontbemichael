import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Field as SharedField, Panel, requiredMark } from './fieldText';
import { IndustrySelect } from './IndustrySelect';
import { InfoTip } from './InfoTip';
import { PixelButton } from './PixelButton';
import { StreetField } from './StreetField';
import { SocialLinks } from './SocialLinks';
import { HoursPicker } from './HoursPicker';
import { LanguagesPicker } from './LanguagesPicker';
import { currencyOptions } from '@shared/currencies';
import { CONTACT_EMAIL } from '@shared/appName';
import type { IndustryAsk } from '@shared/industries';
import { asksToShare, shareAnswer, tickedBefore } from '@shared/shareInfo';
import { asksHeldArea, placeVerdict } from '@shared/servedPlaces';
import {
  ENTITY_TYPES, SERVICE_AREAS,
  type CompanyAddress, type CompanyProfile, type RequiredProfileField
} from '@shared/companyProfile';

/**
 * The company profile's fields (src/shared/companyProfile.ts), shared by setup
 * (essentials on step 1, details on step 2) and Settings (all of it). Every
 * field has a short, definite answer; anything longer belongs in Memory &
 * Knowledge, which the hint at the bottom points to.
 */

type Part = 'essentials' | 'details' | 'hint';

export interface CompanyProfileFieldsProps {
  value: CompanyProfile;
  onChange: (next: CompanyProfile) => void;
  parts: Part[];
  /** Which industry lines this office is asked for (industries.ts). */
  asks?: IndustryAsk;
  /** Say that the owner's name and public email go to the makers of the app:
   *  in setup, and in Settings once that is so (ownerContact). */
  contact?: boolean;
  /** Setup only: in the countries that need the owner's yes, ask for it under
   *  the country (shareInfo.ts). Settings shows the box to an office that has
   *  an answer, whatever its country is now. */
  askShare?: boolean;
  /** Setup only: it does not go on without the public email. */
  emailRequired?: boolean;
  /** The business type, for the order of the industry list. */
  businessType?: string;
  /** Setup only: a team made for the picked industry, one click away. */
  teamOffer?: { name: string; onUse: () => void };
  /** Required fields to ring as missing. */
  missing?: RequiredProfileField[];
  /** Settings passes a way to jump to Memory & Knowledge; setup doesn't. */
  onOpenKnowledge?: () => void;
  /** Settings only: the business name, first in the essentials panel. */
  businessName?: { value: string; onChange: (v: string) => void };
  /** Told while the country is being typed, and when the field is left. */
  onTypingCountry?: (typing: boolean) => void;
}

/** The Mac's time zone, to prefill a new profile. */
export function localTimeZone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

/** A likely currency from the Mac's region, to prefill a new profile. Only the
 *  common ones; the owner picks anything else from the list. */
export function localCurrency(): string | undefined {
  const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'];
  const BY_REGION: Record<string, string> = {
    US: 'USD', CA: 'CAD', GB: 'GBP', AU: 'AUD', NZ: 'NZD', IN: 'INR', JP: 'JPY', CN: 'CNY', HK: 'HKD',
    SG: 'SGD', AE: 'AED', SA: 'SAR', EG: 'EGP', MX: 'MXN', BR: 'BRL', ZA: 'ZAR', CH: 'CHF', SE: 'SEK',
    NO: 'NOK', DK: 'DKK', PL: 'PLN', KR: 'KRW', TW: 'TWD', IL: 'ILS', TR: 'TRY', PH: 'PHP', ID: 'IDR',
    AZ: 'AZN', IR: 'IRR', PK: 'PKR', BD: 'BDT', UA: 'UAH', MY: 'MYR', TH: 'THB', VN: 'VND'
  };
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (!region) return undefined;
    return EURO.includes(region) ? 'EUR' : BY_REGION[region];
  } catch { return undefined; }
}

function supported(kind: 'timeZone' | 'currency'): string[] {
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    return f ? f(kind) : [];
  } catch { return []; }
}

export function CompanyProfileFields({ value, onChange, parts, asks = 'nothing', contact = false, askShare = false, emailRequired = false, businessType, teamOffer, missing = [], onOpenKnowledge, onTypingCountry, businessName }: CompanyProfileFieldsProps) {
  const { t, i18n } = useTranslation();
  const timeZones = useMemo(() => supported('timeZone'), []);
  const currencies = useMemo(() => supported('currency'), []);
  const currencyList = useMemo(() => currencyOptions(currencies, i18n.language), [currencies, i18n.language]);
  const months = useMemo(() => {
    try {
      const f = new Intl.DateTimeFormat(i18n.language, { month: 'long' });
      return Array.from({ length: 12 }, (_, i) => f.format(new Date(2026, i, 1)));
    } catch {
      return Array.from({ length: 12 }, (_, i) => String(i + 1));
    }
  }, [i18n.language]);

  const set = (patch: Partial<CompanyProfile>) => onChange({ ...value, ...patch });
  const setAddress = (patch: Partial<CompanyAddress>) => set({ address: { ...(value.address ?? {}), ...patch } });
  const miss = (f: RequiredProfileField) => missing.includes(f);
  const text = (v: string | undefined) => v ?? '';
  const orUndefined = (v: string) => (v.trim() ? v : undefined);
  // True while the country is typed: two letters are no code yet, so the box
  // never flashes on the way to "Denmark".
  const [typingCountry, setTypingCountry] = useState(false);
  const share = askShare ? asksToShare(value.address?.country, typingCountry) : value.shareInfo !== undefined;
  const agreed = value.shareInfo === 'yes';
  // A tick is only as good as the words it was put under, so those stay.
  const shareWords = tickedBefore(value) ? 'companyProfile.shareInfoBefore' : 'companyProfile.shareInfo';
  const shareTip = t(tickedBefore(value) ? 'companyProfile.shareInfoTipBefore' : 'companyProfile.shareInfoTip', { email: CONTACT_EMAIL });
  // Where the app is offered (servedPlaces.ts): a region for Ukraine, and the
  // held area question for the Donetsk and Luhansk regions.
  const regionNeeded = placeVerdict({ ...value.address, region: undefined }) === 'ask-region' || miss('region');
  const heldAsked = asksHeldArea(value.address);
  const told = !contact ? {}
    : share ? { hint: t(agreed ? 'companyProfile.contactNote' : 'companyProfile.contactNoteAsk'), info: shareTip }
      : { hint: t('companyProfile.contactNote'), info: t('companyProfile.contactInfo', { email: CONTACT_EMAIL }) };

  // Words once here stay in view until the page closes, so none are ever saved
  // unseen: after another tile is picked, or while they are typed again.
  const [hadWords, setHadWords] = useState(!!value.industry);
  if (value.industry && !hadWords) setHadWords(true);
  const wordsNeeded = asks === 'pick and words';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {parts.includes('essentials') && (
        <>
          <Panel>
          {businessName && (
            <Field label={t('onboarding.business.nameLabel')} required info={share ? shareTip : t('onboarding.business.countInfo', { email: CONTACT_EMAIL })}>
              <input value={businessName.value} onChange={(e) => businessName.onChange(e.target.value)}
                aria-required className="cth-input" style={fieldStyle} />
            </Field>
          )}
          <div style={grid2}>
            <Field label={t('companyProfile.ceo')} required {...told}>
              <input value={text(value.ceo)} onChange={(e) => set({ ceo: orUndefined(e.target.value) })}
                placeholder={t('companyProfile.ceoPlaceholder')} aria-required aria-invalid={miss('ceo')} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.website')}>
              <input value={text(value.website)} onChange={(e) => set({ website: orUndefined(e.target.value) })}
                placeholder="www.example.com" className="cth-input" style={fieldStyle} />
            </Field>
          </div>
          {asks !== 'nothing' && (
            <Field label={t('companyProfile.industry')} required>
              <IndustrySelect businessType={businessType} value={value.industryGroup} onPick={(industryGroup) => set({ industryGroup })}
                required invalid={miss('industryGroup')} />
            </Field>
          )}
          {/* Outside the label, so pressing the button never opens the list. */}
          <div role="status" style={teamOffer ? { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: -6 } : { display: 'contents' }}>
            {teamOffer && (
              <>
                <span style={{ fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-2)' }}>{t('companyProfile.teamFits', { team: teamOffer.name })}</span>
                <PixelButton variant="secondary" size="sm" onClick={teamOffer.onUse}>{t('companyProfile.useTeam', { team: teamOffer.name })}</PixelButton>
              </>
            )}
          </div>
          {(wordsNeeded || hadWords) && (
            <Field label={t('companyProfile.whatYouDo')} required={wordsNeeded}>
              <input value={text(value.industry)} onChange={(e) => set({ industry: orUndefined(e.target.value) })}
                placeholder={t('companyProfile.whatYouDoPlaceholder')} aria-required={wordsNeeded} aria-invalid={miss('industry')} className="cth-input" style={fieldStyle} />
            </Field>
          )}
          </Panel>
          <Panel title={t('companyProfile.addressHead')}>
          <Field label={t('companyProfile.street')} required>
            {/* Address suggestions as the street is typed (OpenStreetMap, free, no
                key); a pick fills the rest of the address, all still editable. */}
            <StreetField value={text(value.address?.street)} onType={(v) => setAddress({ street: orUndefined(v) })}
              onPick={(a) => set({ address: { ...(value.address ?? {}), ...a } })}
              placeholder={t('companyProfile.streetPlaceholder')} invalid={miss('street')} className="cth-input" style={fieldStyle} />
          </Field>
          <div style={grid2}>
            <Field label={t('companyProfile.city')} required>
              <input value={text(value.address?.city)} onChange={(e) => setAddress({ city: orUndefined(e.target.value) })}
                aria-required aria-invalid={miss('city')} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.region')} required={regionNeeded}>
              <input value={text(value.address?.region)} onChange={(e) => setAddress({ region: orUndefined(e.target.value) })}
                aria-required={regionNeeded} aria-invalid={miss('region')} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.postalCode')}>
              <input value={text(value.address?.postalCode)} onChange={(e) => setAddress({ postalCode: orUndefined(e.target.value) })} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.country')} required>
              <input value={text(value.address?.country)} onChange={(e) => { setTypingCountry(true); onTypingCountry?.(true); setAddress({ country: orUndefined(e.target.value) }); }}
                onBlur={() => { setTypingCountry(false); onTypingCountry?.(false); }}
                aria-required aria-invalid={miss('country')} className="cth-input" style={fieldStyle} />
            </Field>
          </div>
          {/* Said aloud when it appears: the country above brings it. */}
          <div role="status" style={share ? { display: 'flex', alignItems: 'flex-start', gap: 6 } : { display: 'contents' }}>
            {share && (
              <>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, cursor: 'pointer', fontSize: 13, lineHeight: '20px', color: 'var(--cth-ink-2)' }}>
                  <input type="checkbox" checked={agreed} onChange={(e) => onChange(shareAnswer(value, e.target.checked))}
                    style={{ width: 18, height: 18, flexShrink: 0, margin: '1px 0 0', accentColor: 'var(--cth-ink)' }} />
                  <span>{t(shareWords, { email: CONTACT_EMAIL })}</span>
                </label>
                <InfoTip text={shareTip} label={t('companyProfile.shareInfoTipLabel')} align="end" />
              </>
            )}
          </div>
          {/* Said aloud when it appears: the region above brings it. */}
          <div role="status" style={heldAsked ? { display: 'flex', flexDirection: 'column', gap: 6 } : { display: 'contents' }}>
            {heldAsked && (
              <fieldset aria-invalid={miss('heldArea')} style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <legend style={{ fontSize: 13, lineHeight: '20px', color: 'var(--cth-ink)', padding: 0 }}>{t('companyProfile.heldArea')}{' '}<span style={requiredMark}>{t('companyProfile.required')}</span></legend>
                <div style={{ display: 'flex', gap: 16 }}>
                  {(['yes', 'no'] as const).map((v) => (
                    <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13, color: 'var(--cth-ink-2)' }}>
                      <input type="radio" name="heldArea" checked={value.heldArea === v} onChange={() => set({ heldArea: v })}
                        style={{ accentColor: 'var(--cth-ink)' }} />
                      {t(v === 'yes' ? 'companyProfile.heldAreaYes' : 'companyProfile.heldAreaNo')}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
          </Panel>
        </>
      )}

      {parts.includes('details') && (
        <>
          <Panel title={t('companyProfile.contactHead')}>
          <div style={grid2}>
            <Field label={t('companyProfile.legalName')}>
              <input value={text(value.legalName)} onChange={(e) => set({ legalName: orUndefined(e.target.value) })}
                placeholder={t('companyProfile.legalNamePlaceholder')} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.entityType')}>
              <select value={value.entityType ?? ''} onChange={(e) => set({ entityType: (e.target.value || undefined) as CompanyProfile['entityType'] })} className="cth-input" style={fieldStyle}>
                <option value="">{t('companyProfile.notSet')}</option>
                {ENTITY_TYPES.map((k) => <option key={k} value={k}>{t(`companyProfile.entity.${k}`)}</option>)}
              </select>
            </Field>
            <Field label={t('companyProfile.phone')}>
              <input value={text(value.phone)} onChange={(e) => set({ phone: orUndefined(e.target.value) })} className="cth-input" style={fieldStyle} />
            </Field>
            <Field label={t('companyProfile.email')} required={emailRequired} {...told}>
              <input value={text(value.email)} onChange={(e) => set({ email: orUndefined(e.target.value) })}
                data-profile-email aria-required={emailRequired} aria-invalid={miss('email')} className="cth-input" style={fieldStyle} />
            </Field>
          </div>
          {/* A group, not a <label>: a label passes a click on a button that goes
              away (Remove, Set by day) to its first button. */}
          <Field label={t('companyProfile.social')} group>
            {/* One field per link, the site named beside it (owner, 2026-11-19). */}
            <SocialLinks value={value.social} onChange={(social) => set({ social })} inputClassName="cth-input" inputStyle={fieldStyle} />
          </Field>
          </Panel>

          <Panel title={t('companyProfile.operateHead')}>
          {/* Set by day; saved as the one line agents read (owner, 2026-11-19). */}
          <Field label={t('companyProfile.hours')} group>
            <HoursPicker value={value.hours} onChange={(hours) => set({ hours })} inputClassName="cth-input" inputStyle={fieldStyle} />
          </Field>
          <div style={grid2}>
            <Field label={t('companyProfile.timeZone')}>
              <select value={value.timeZone ?? ''} onChange={(e) => set({ timeZone: e.target.value || undefined })} className="cth-input" style={fieldStyle}>
                <option value="">{t('companyProfile.notSet')}</option>
                {value.timeZone && !timeZones.includes(value.timeZone) && <option value={value.timeZone}>{value.timeZone}</option>}
                {timeZones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </select>
            </Field>
            <Field label={t('companyProfile.serviceArea')}>
              <select value={value.serviceArea ?? ''} onChange={(e) => set({ serviceArea: (e.target.value || undefined) as CompanyProfile['serviceArea'] })} className="cth-input" style={fieldStyle}>
                <option value="">{t('companyProfile.notSet')}</option>
                {SERVICE_AREAS.map((k) => <option key={k} value={k}>{t(`companyProfile.area.${k}`)}</option>)}
              </select>
            </Field>
          </div>
          {/* One chip per language, suggested as typed (owner, 2026-11-19). */}
          <Field label={t('companyProfile.languages')} group>
            <LanguagesPicker value={value.languages} onChange={(languages) => set({ languages })} inputClassName="cth-input" inputStyle={fieldStyle} />
          </Field>
          </Panel>

          <Panel title={t('companyProfile.moneyHead')}>
          <div style={grid2}>
            <Field label={t('companyProfile.currency')}>
              <select value={value.currency ?? ''} onChange={(e) => set({ currency: e.target.value || undefined })} className="cth-input" style={fieldStyle}>
                <option value="">{t('companyProfile.notSet')}</option>
                {value.currency && !currencies.includes(value.currency) && <option value={value.currency}>{value.currency}</option>}
                {/* Named, common ones first (owner, 2026-11-19); the code is what is saved. */}
                <optgroup label={t('companyProfile.currencyCommon')}>
                  {currencyList.common.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </optgroup>
                <optgroup label={t('companyProfile.currencyAll')}>
                  {currencyList.rest.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </optgroup>
              </select>
            </Field>
            <Field label={t('companyProfile.fiscalMonth')}>
              <select value={value.fiscalYearStartMonth ?? ''} onChange={(e) => set({ fiscalYearStartMonth: e.target.value ? Number(e.target.value) : undefined })} className="cth-input" style={fieldStyle}>
                <option value="">{t('companyProfile.notSet')}</option>
                {months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
          </div>
          </Panel>
        </>
      )}

      {parts.includes('hint') && (
        <div style={{
          borderRadius: 'var(--cth-r-md)',
          display: 'flex', flexDirection: 'column', gap: 6, padding: 10,
          background: 'var(--cth-sky-light)'
        }}>
          <span style={{ fontSize: 14, lineHeight: '19px', color: 'var(--cth-ink-900)' }}>{t('companyProfile.knowledgeHead')}</span>
          <span style={{ fontSize: 14, lineHeight: '19px', color: 'var(--cth-ink-700)' }}>{t('companyProfile.knowledgeBody')}</span>
          {onOpenKnowledge && (
            <button type="button" onClick={onOpenKnowledge} style={{
              borderRadius: 'var(--cth-r-md)',
              alignSelf: 'flex-start', padding: '4px 10px 2px', border: 'none', cursor: 'pointer',
              background: 'var(--cth-cream-100)', boxShadow: 'inset 0 0 0 1px var(--cth-line-2)',
              fontFamily: 'var(--cth-font-ui)', fontSize: 14, color: 'var(--cth-ink-900)'
            }}>
              {t('companyProfile.knowledgeOpen')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** A field in the app's style (fieldText): its label, then the control, then
 *  any hint; a required one says so beside its label. */
function Field({ label, required, hint, info, group, children }: { label: string; required?: boolean; hint?: string; info?: string; group?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <SharedField
      label={required ? <>{label}{' '}<span style={requiredMark}>{t('companyProfile.required')}</span></> : label}
      note={hint}
      info={info}
      read={group}
    >{children}</SharedField>
  );
}

const grid2: CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 };

/** The v2 field (DESIGN.md 7.9). Its ring, focus ring and the coral ring for a
 *  missing required answer (aria-invalid) come from the `cth-input` class. */
const fieldStyle: CSSProperties = {
  padding: '7px 10px', border: 'none', background: 'var(--cth-card)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 14, color: 'var(--cth-ink)',
  minWidth: 0
};
