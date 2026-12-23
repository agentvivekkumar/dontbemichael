import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { industriesFor, industryId, type IndustryId } from '@shared/industries';

/** The standard industry names as a dropdown, for setup, Settings and the card
 *  on Needs you. "Pick one" goes once something is picked: an owner changes the
 *  answer, never empties it. */
export function IndustrySelect({ businessType, value, onPick, label, required, invalid, disabled, style }: {
  businessType?: string;
  value: IndustryId | undefined;
  onPick: (id: IndustryId) => void;
  /** Its spoken name, where no field label is around it. */
  label?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  return (
    <select value={value ?? ''} onChange={(e) => { const id = industryId(e.target.value); if (id) onPick(id); }}
      aria-label={label} aria-required={required} aria-invalid={invalid} disabled={disabled}
      className="cth-input" style={{ ...field, ...style }}>
      {!value && <option value="">{t('companyProfile.pickIndustry')}</option>}
      {industriesFor(businessType).map((i) => <option key={i.id} value={i.id}>{t(`companyProfile.industryName.${i.id}`)}</option>)}
    </select>
  );
}

/** The same field as the company profile's (CompanyProfileFields). */
const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  padding: '7px 10px', border: 'none', background: 'var(--cth-card)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 14, color: 'var(--cth-ink)',
  minWidth: 0
};
