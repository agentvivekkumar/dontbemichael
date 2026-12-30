import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

/** Small pieces the employee's window shares (StaffApp.tsx). */

export function useWhen(): (at: number | string) => string {
  const { i18n } = useTranslation();
  return (at) => {
    const d = new Date(at);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date().toDateString() === d.toDateString();
    return new Intl.DateTimeFormat(i18n.language, today ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' }).format(d);
  };
}

export const hint: CSSProperties = { fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', overflowWrap: 'anywhere' };
export const problem: CSSProperties = { fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-coral-text)' };
export const box: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: 'none', background: 'var(--cth-card)', fontFamily: 'var(--cth-font-ui)', fontSize: 13.5, lineHeight: '21px', color: 'var(--cth-ink)', outline: 'none', resize: 'vertical' };
