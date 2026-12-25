import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { refreshOntology, useOntology } from '@/shell/useNeedsYou';
import { InfoTip } from './InfoTip';
import { PixelButton } from './PixelButton';
import { WaitingPill } from './dictionaryParts';
import { groupName, hint } from './fieldText';

/** The business dictionary in Settings: how much it holds, and the way to its
 *  own screen (docs/designs/dictionary-screen.md). */
export function DictionarySettings({ onOpen, onOpenWaiting }: {
  /** Close Settings and open the dictionary's tab. */
  onOpen: () => void;
  /** Close Settings and open the dictionary at the entries that wait. */
  onOpenWaiting: () => void;
}) {
  const { t } = useTranslation();
  const count = useOntology()?.approved.length;
  useEffect(() => { refreshOntology(); }, []);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <h3 style={groupName}>{t('ontology.list.title')}</h3>
          <InfoTip text={t('ontology.list.tip')} />
          <WaitingPill onOpen={onOpenWaiting} />
        </div>
        {count !== undefined && <span style={hint}>{count ? t('ontology.screen.entries', { count }) : t('ontology.list.none')}</span>}
      </div>
      <PixelButton variant="secondary" size="sm" ariaLabel={t('ontology.word.openAll')} onClick={onOpen}>{t('ontology.screen.open')}</PixelButton>
    </div>
  );
}
