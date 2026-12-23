import { useTranslation } from 'react-i18next';
import { InfoTip } from './InfoTip';
import { CARE_GROUPS, type CareGroup } from '@shared/privacyRule';

/**
 * "Do you look after any of these?" (docs/designs/privacy-card-that-explains-itself.md):
 * asked in setup and in Settings, Research & privacy. A business with patients
 * or legal clients owes them privacy by law, so any answer but None keeps that
 * group's names off the internet, with no switch.
 */
export function CareQuestion({ value, onChange }: {
  /** Undefined until it is answered; empty for None. */
  value: CareGroup[] | undefined;
  onChange: (next: CareGroup[]) => void;
}) {
  const { t } = useTranslation();
  const chip = (key: string, label: string, on: boolean, press: () => void) => (
    <button key={key} type="button" aria-pressed={on} onClick={press} className={on ? 'cth-askme-chip is-on' : 'cth-askme-chip'}>{label}</button>
  );
  return (
    <div>
      <div id="care-question" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, lineHeight: '20px', color: 'var(--cth-ink-900)', marginBottom: 6 }}>
        {t('research.care.title')}<InfoTip label={t('research.care.title')} text={t('research.care.tip')} />
      </div>
      <div role="group" aria-labelledby="care-question" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {CARE_GROUPS.map((g) => chip(g, t(`research.care.${g}`), !!value?.includes(g), () => {
          const now = value ?? [];
          onChange(CARE_GROUPS.filter((x) => (x === g ? !now.includes(g) : now.includes(x))));
        }))}
        {chip('none', t('research.care.none'), value?.length === 0, () => onChange([]))}
      </div>
    </div>
  );
}
