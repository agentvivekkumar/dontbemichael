import { useId, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '@/design/theme';
import { departmentInk, type DepartmentName } from '@/design/tokens';
import { family } from '@/scene/studio/theme';
import type { OntologyFields, OntologyKind } from '@shared/ontology';
import {
  PLAIN_STANCES, PLAIN_TOPICS, QUESTION_MAX, THEN_MAX, WHEN_MAX, cleanPlain, shortMax,
  type EntryPlain, type PlainStance, type PlainTopic
} from '@shared/ontologyPlain';
import { Icon, type IconName } from './Icon';

/**
 * How an entry's short lines look and are typed, wherever they show: the
 * Dictionary's easy screens, its one pass check and the approval card
 * (docs/designs/dictionary-screen.md, section 6).
 */

const TOPICS: Record<PlainTopic, { dept: DepartmentName; icon: IconName }> = {
  inbox: { dept: 'front-desk', icon: 'mail' }, money: { dept: 'finance', icon: 'money' }, customers: { dept: 'sales', icon: 'people' },
  work: { dept: 'support', icon: 'briefcase' }, public: { dept: 'marketing', icon: 'megaphone' }, hiring: { dept: 'people', icon: 'applicant' },
  safety: { dept: 'it', icon: 'shield' }, other: { dept: 'team', icon: 'book' }
};

export const topicDept = (topic: PlainTopic | undefined): DepartmentName => TOPICS[topic ?? 'other'].dept;

/** A topic's colors in this theme: `soft` ground, `main` page, `ink` on both. */
export function useTopicLook(): (topic: PlainTopic | undefined) => { soft: string; main: string; ink: string; icon: IconName } {
  const dark = useAppTheme() === 'dark';
  return (topic) => {
    const t = TOPICS[topic ?? 'other'];
    const f = family(t.dept, dark);
    return { soft: dark ? `color-mix(in srgb, ${f.l} 45%, var(--cth-card))` : f.l, main: f.m, ink: dark ? f.acc : departmentInk[t.dept], icon: t.icon };
  };
}

export function TopicDot({ topic, size = 44 }: { topic: PlainTopic | undefined; size?: number }) {
  const look = useTopicLook()(topic);
  return (
    <span aria-hidden style={{ width: size, height: size, flexShrink: 0, display: 'inline-grid', placeItems: 'center', borderRadius: 'var(--cth-r-pill)', background: look.soft, color: look.ink }}>
      <Icon name={look.icon} size={size / 36} />
    </span>
  );
}

const STANCES: Record<PlainStance, { icon: IconName; soft: string; ink: string }> = {
  ask: { icon: 'help', soft: 'var(--cth-amber-soft)', ink: 'var(--cth-amber-text)' },
  never: { icon: 'x', soft: 'var(--cth-neutral-soft)', ink: 'var(--cth-ink)' },
  always: { icon: 'check', soft: 'var(--cth-green-soft)', ink: 'var(--cth-green-text)' }
};
export const stanceLook = (s: PlainStance) => STANCES[s];

/** What the team does then: asks first, never, or always. The words carry it; the color helps. */
export function StanceTag({ stance, small = false, children }: { stance: PlainStance; small?: boolean; children: ReactNode }) {
  const s = STANCES[stance];
  return (
    <span className="cth-dict-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 'var(--cth-r-pill)', padding: small ? '3px 10px 3px 8px' : '6px 13px 6px 10px', fontSize: small ? 12 : 13, lineHeight: '18px', fontWeight: 600, background: s.soft, color: s.ink }}>
      <Icon name={s.icon} size={small ? 0.75 : 0.9} style={{ flexShrink: 0 }} /><span dir="auto">{children}</span>
    </span>
  );
}

/** The situation and what happens then, on one line. */
export function WhenThen({ plain }: { plain: EntryPlain }) {
  if (!plain.when || !plain.then) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 10px' }}>
      <span dir="auto" style={{ fontSize: 13, lineHeight: '19px', color: 'var(--cth-ink)' }}>{plain.when}</span>
      <StanceTag stance={plain.stance ?? 'always'} small>{plain.then}</StanceTag>
    </div>
  );
}

// ─── Typing them ─────────────────────────────────────────────────────────

export type PlainForm = Record<'short' | 'topic' | 'stance' | 'when' | 'then' | 'question' | 'answer', string>;
export const plainForm = (p?: EntryPlain): PlainForm => ({
  short: p?.short ?? '', topic: p?.topic ?? 'other', stance: p?.stance ?? 'always', when: p?.when ?? '', then: p?.then ?? '', question: p?.question ?? '', answer: p?.answer ?? 'yes'
});
/** What the fields say, or undefined while they can't be saved. */
export const plainOf = (kind: OntologyKind, v: PlainForm): EntryPlain | undefined => cleanPlain(kind, v);
const blank = (v: PlainForm): boolean => ![v.short, v.when, v.then, v.question].some((s) => s.trim());
/** Whether the fields can be saved: filled in properly, or left empty altogether. */
export const plainReady = (kind: OntologyKind, v: PlainForm): boolean => kind === 'relation' || blank(v) || !!plainOf(kind, v);
/** The value an edit sends: the lines, null once they were emptied, nothing when there never were any. */
export const plainSent = (kind: OntologyKind, v: PlainForm, had: boolean): { plain?: EntryPlain | null } => {
  if (kind === 'relation') return {};
  if (blank(v)) return had ? { plain: null } : {};
  return { plain: plainOf(kind, v) };
};

export function PlainFields({ kind, values, onChange, disabled }: { kind: OntologyKind; values: PlainForm; onChange: (v: PlainForm) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const set = (k: keyof PlainForm) => (e: { target: { value: string } }): void => onChange({ ...values, [k]: e.target.value });
  const field = (k: keyof PlainForm, label: string, control: ReactNode, grow = '1 1 100%'): ReactNode => (
    <div style={{ flex: grow, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <label htmlFor={`${id}-${k}`} style={{ fontSize: 12, lineHeight: '16px', color: 'var(--cth-ink-2)' }}>{label}</label>{control}
    </div>
  );
  const text = (k: keyof PlainForm, max: number): ReactNode => <input id={`${id}-${k}`} className="cth-input" value={values[k]} disabled={disabled} maxLength={max} onChange={set(k)} style={input} />;
  const pick = (k: keyof PlainForm, options: readonly string[], name: string): ReactNode => (
    <select id={`${id}-${k}`} className="cth-input" value={values[k]} disabled={disabled} onChange={set(k)} style={input}>
      {options.map((o) => <option key={o} value={o}>{t(`ontology.${name}.${o}`)}</option>)}
    </select>
  );
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 10px' }}>
      {field('short', t(kind === 'rule' ? 'ontology.plain.shortRule' : 'ontology.plain.short'), text('short', shortMax(kind)))}
      {field('topic', t('ontology.plain.topic'), pick('topic', PLAIN_TOPICS, 'topic'), '1 1 200px')}
      {field('stance', t('ontology.plain.stance'), pick('stance', PLAIN_STANCES, 'stance'), '1 1 200px')}
      {field('when', t('ontology.plain.when'), text('when', WHEN_MAX), '3 1 280px')}
      {field('then', t('ontology.plain.then'), text('then', THEN_MAX), '2 1 190px')}
      {field('question', t('ontology.plain.question'), text('question', QUESTION_MAX), '3 1 200px')}
      {field('answer', t('ontology.plain.answer'), pick('answer', ['yes', 'no'], 'answer'), '0 1 80px')}
    </div>
  );
}

/** On the approval card: the few words the Dictionary will use for this entry. */
export function PlainPreview({ item }: { item: OntologyFields }) {
  const { t } = useTranslation();
  const p = item.plain;
  if (!p) return null;
  return (
    <div data-dict-plain="" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-neutral-soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 12, lineHeight: '16px', color: 'var(--cth-ink-3)' }}>{t('ontology.plain.shows', { topic: t(`ontology.topic.${p.topic}`) })}</div>
      <div dir="auto" style={{ fontSize: 13, lineHeight: '19px', fontWeight: 600, color: 'var(--cth-ink)' }}>
        {item.kind === 'rule' && p.stance ? t(`ontology.plain.rule.${p.stance}`, { what: p.short }) : p.short}
      </div>
      <WhenThen plain={p} />
      {p.question && <div dir="auto" style={{ fontSize: 13, lineHeight: '19px', color: 'var(--cth-ink-2)' }}>{p.question} <b style={{ fontWeight: 600, color: 'var(--cth-ink)' }}>{t(`ontology.answer.${p.answer!}`)}</b></div>}
    </div>
  );
}

const input: CSSProperties = {
  width: '100%', boxSizing: 'border-box', height: 30, padding: '5px 8px', border: 'none', background: 'var(--cth-card)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)', outline: 'none'
};
