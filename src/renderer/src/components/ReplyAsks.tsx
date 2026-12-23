import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { cardAsks, showsParts, type PartState, type ReplyPart } from '@shared/replyParts';
import { InfoTip } from './InfoTip';

/** State words carry the meaning; color only supports them (design D18). */
const STATE_COLOR: Record<PartState, string> = {
  answered: 'var(--cth-green-text)',
  'answered-before': 'var(--cth-green-text)',
  declined: 'var(--cth-green-text)',
  acknowledged: 'var(--cth-indigo-text)',
  no: 'var(--cth-coral-text)',
  'not-checked': 'var(--cth-amber-text)'
};

/**
 * The sender's asks under a reply waiting for the owner (docs/designs/
 * mixed-topic-messages.md, D18, D19): one line per ask, with how the reply
 * covers it. Shown on the open card only, when there is something to learn
 * (two or more asks, or one not simply answered). "Asks not checked" when the
 * check could not run. Once the owner edits the text the list greys out: it
 * judged the member's words, not the owner's, and the owner's are not checked.
 */
export function ReplyAsks({ parts, unchecked, edited, heading }: { parts?: ReplyPart[]; unchecked?: boolean; edited: boolean; heading: CSSProperties }) {
  const { t } = useTranslation();
  if (unchecked && !parts?.length) {
    return (
      <div data-reply-asks="unchecked" style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-amber-text)' }}>
        {t('askMe.asksNotChecked')}
        <InfoTip text={t('askMe.asksNotCheckedTip')} />
      </div>
    );
  }
  if (!showsParts(parts)) return null;
  const asks = cardAsks(parts);
  return (
    <div data-reply-asks={edited ? 'stale' : 'checked'} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span id="reply-asks-heading" style={{ ...heading, display: 'flex', alignItems: 'center', gap: 4 }}>
        {t('askMe.asks')}
        <InfoTip text={t('askMe.asksTip')} />
      </span>
      <ul aria-label={t('askMe.asks')} style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {asks.map((p, i) => (
          <li key={i} style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 6, fontSize: 12.5, lineHeight: '18px', color: edited ? 'var(--cth-ink-3)' : 'var(--cth-ink)' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: edited ? 'var(--cth-ink-3)' : STATE_COLOR[p.state] }}>{t(`askMe.askState.${p.state}`)}</span>
            <span dir="auto">{p.label}</span>
          </li>
        ))}
      </ul>
      {edited && <span style={{ fontSize: 11, color: 'var(--cth-ink-3)' }}>{t('askMe.asksBeforeEdit')}</span>}
    </div>
  );
}
