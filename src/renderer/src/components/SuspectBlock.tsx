/**
 * What an ask about someone the team suspects shows under its question
 * (docs/designs/suspected-scam-cards.md, D1 and D4): why, their own words, who
 * to check with, and the record. This is the one kind of card that shows its
 * sources on its face; every other keeps them under See full context.
 * The stranger's words are plain text, never markdown.
 */
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { SAID_SHOWN, suspectOf } from '@shared/suspect';
import { PlainWords } from '@/markdown/cardLinks';
import { fieldLabel } from '@/components/fieldText';
import { SourceRow } from './SourceRow';

const head: CSSProperties = { ...fieldLabel, marginBottom: 2, overflowWrap: 'anywhere' };

export function SuspectBlock({ entry, who }: { entry: unknown; who: { raisedBy?: string; assignee?: string } }) {
  const { t } = useTranslation();
  const s = suspectOf(entry);
  if (!s) return null;
  const said = s.said.length > SAID_SHOWN ? `${s.said.slice(0, SAID_SHOWN).trimEnd()}…` : s.said;
  return (
    <div data-suspect style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '0 0 12px', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>
      {(s.why.length > 0 || s.who) && (
        <div>
          <div style={head}>{t('askMe.suspectWhy')}{s.who && <> <span dir="auto" style={{ fontWeight: 400 }}><PlainWords text={s.who} /></span></>}</div>
          {s.why.length > 0 && <ul style={{ margin: 0, paddingInlineStart: 16, listStyle: 'disc' }}>{s.why.map((w, i) => <li key={i} dir="auto"><PlainWords text={w} /></li>)}</ul>}
        </div>
      )}
      {said && (
        <div>
          <div style={head}>{t('askMe.suspectSaid')}</div>
          <div dir="auto" style={{ padding: '8px 10px', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-neutral-soft)', color: 'var(--cth-ink-2)', whiteSpace: 'pre-wrap' }}>{said}</div>
        </div>
      )}
      {s.confirm && (
        <div>
          <div style={head}>{t('askMe.suspectConfirm')}</div>
          <div dir="auto"><PlainWords text={s.confirm} /></div>
        </div>
      )}
      <SourceRow entry={entry} who={who} margin="0" />
    </div>
  );
}
