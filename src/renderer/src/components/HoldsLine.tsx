import { useTranslation } from 'react-i18next';
import type { HeldKind } from '@shared/outgoingSecrets';

/** Why an email or invite waits for the owner whatever its member's Sending
 *  says: the kinds of thing it holds, never the value (outgoing-secrets.md). */
export function HoldsLine({ words, kinds }: { words: 'askMe.mailHolds' | 'calendarHeld.holds'; kinds?: readonly HeldKind[] }): JSX.Element | null {
  const { t, i18n } = useTranslation();
  if (!kinds?.length) return null;
  const what = new Intl.ListFormat(i18n.language || 'en', { type: 'conjunction' }).format(kinds.map((k) => t(`askMe.holds.${k}`)));
  return <WarnLine>{t(words, { what })}</WarnLine>;
}

/** One line of warning on a card, for whoever decides it. */
export function WarnLine({ children }: { children: string }): JSX.Element {
  return <div role="note" data-holds style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-coral-text)' }}>⚠ {children}</div>;
}
