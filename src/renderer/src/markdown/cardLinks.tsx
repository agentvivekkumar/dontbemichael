/**
 * What a card's text may open, and the email addresses in it
 * (docs/designs/suspected-scam-cards.md).
 *
 * CardLinks is set around a card about someone the team suspects: only the
 * addresses its test accepts open, every other link is its words, and only
 * plain text files open. Unset (null), a card is as any other.
 *
 * No email address on any card starts an email (owner, 2026-12-22, replacing
 * named-links.md R2): a click copies it.
 */
import { createContext, Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const CardLinks = createContext<((url: string) => boolean) | null>(null);

export function CopyAddress({ address, children }: { address: string; children?: ReactNode }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (): Promise<void> => {
    let ok = false;
    try { ok = !!(await window.cth.copyToClipboard(address))?.ok; } catch { ok = false; }
    setState(ok ? 'done' : 'error');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };
  const said = state === 'done' ? t('markdown.addressCopied') : state === 'error' ? t('markdown.addressCopyFailed') : '';
  return (
    <>
      {/* Copying the card's text keeps the address (fileTabCopy.ts). */}
      <button type="button" className="cth-md-address" data-copy="words" onClick={() => void copy()}
        title={t('markdown.copyAddress', { address })} aria-label={t('markdown.copyAddress', { address })}>
        {children ?? <bdi dir="ltr">{address}</bdi>}
      </button>
      <span role="status" data-copy="skip" className="cth-md-linkhost">{said && ` ${said}`}</span>
    </>
  );
}

const ADDRESS = /([\w.+-]+@(?:[\w-]+\.)+[a-z]{2,})/i;

/** Plain words, never markdown, with each email address made copyable. */
export function PlainWords({ text }: { text: string }) {
  return <>{text.split(ADDRESS).map((s, i) => (i % 2 ? <CopyAddress key={i} address={s} /> : <Fragment key={i}>{s}</Fragment>))}</>;
}
