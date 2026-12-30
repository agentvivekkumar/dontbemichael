import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { OfficeAgent } from '@shared/officeDoor';
import type { OfficeDepartment } from '@shared/officeRoles';
import { PersonAvatar } from '@/scene/office/props';

/** Small pieces the employee's window shares (StaffApp.tsx). */

/** A word the department is read from, since only its id comes over. */
const DEPT_WORD: Record<OfficeDepartment, string> = { 'front-desk': 'front desk', support: 'support', sales: 'sales', finance: 'finance', marketing: 'marketing', people: 'HR', it: 'IT', operations: 'supply', contracts: 'contracts', team: '' };
export function Face({ agent, size }: { agent: Pick<OfficeAgent, 'id' | 'name' | 'character' | 'dept'>; size: number }) {
  return <PersonAvatar size={size} who={{ id: agent.id, name: agent.name, sourceCard: 'none', character: agent.character, description: DEPT_WORD[agent.dept as OfficeDepartment] ?? '' }} />;
}

// Text agents wrote: links open in the browser, and no picture is fetched.
const MD: Components = {
  a: ({ href, children }) => (/^https?:\/\//i.test(href ?? '') ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>),
  img: ({ alt }) => <span>{alt}</span>
};
export function Words({ text, page }: { text: string; page?: boolean }) {
  return <div className={page ? 'cth-md-preview' : 'cth-md-preview cth-md-card'} dir="auto" style={{ overflowWrap: 'anywhere', ...(page ? { padding: 0, maxWidth: 'none', margin: 0 } : {}) }}><ReactMarkdown remarkPlugins={[remarkGfm]} components={MD}>{text}</ReactMarkdown></div>;
}

export function useWhen(): (at: number | string) => string {
  const { i18n } = useTranslation();
  return (at) => {
    const d = new Date(at);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date().toDateString() === d.toDateString();
    return new Intl.DateTimeFormat(i18n.language, today ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' }).format(d);
  };
}

export function Empty({ children }: { children: ReactNode }) { return <p style={{ margin: 0, padding: '56px 0', textAlign: 'center', fontSize: 14, color: 'var(--cth-ink-3)' }}>{children}</p>; }

export const hint: CSSProperties = { fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-3)', overflowWrap: 'anywhere' };
export const problem: CSSProperties = { fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-coral-text)' };
export const card: CSSProperties = { background: 'var(--cth-card)', borderRadius: 'var(--cth-r-xl)', boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)' };
export const box: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: 'none', background: 'var(--cth-card)', fontFamily: 'var(--cth-font-ui)', fontSize: 13.5, lineHeight: '21px', color: 'var(--cth-ink)', outline: 'none', resize: 'vertical' };
