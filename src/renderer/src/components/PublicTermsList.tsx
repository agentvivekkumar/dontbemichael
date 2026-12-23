import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from './InfoTip';
import { groupName, hint, panelStyle } from './fieldText';
import { MAX_PUBLIC_TERMS, PUBLIC_TERM_MAX, cleanPublicTerms, countsAsShared } from '@shared/publicTerms';

/**
 * Settings, Research & privacy, Always share (owner, 2026-11-20;
 * shared/publicTerms.ts): names and addresses the privacy check always keeps
 * as written. Company profile's public details are shared too
 * (owner, 2026-11-26) and shown under the list, changed in Company profile.
 * Staged for the footer Save like the choices above it.
 */
export function PublicTermsList({ value, fromProfile, onChange }: {
  value: string[] | undefined;
  /** Company profile's public details not on the list (publicSuggestions). */
  fromProfile: string[];
  onChange: (terms: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <div style={{ ...panelStyle, gap: 0 }}>
      <h3 style={{ ...groupName, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
        {t('research.publicTitle')}
        <InfoTip label={t('research.publicTitle')} text={t('research.publicTip')} />
      </h3>
      <TermRows value={cleanPublicTerms(value)} clean={cleanPublicTerms} max={MAX_PUBLIC_TERMS} maxLength={PUBLIC_TERM_MAX}
        title={t('research.publicTitle')} placeholder={t('research.publicPlaceholder')} onChange={onChange}
        note={(term) => (term && !countsAsShared(term) ? t('research.publicSentence') : null)} />
      {fromProfile.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ ...hint, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {t('research.publicFromProfile')}
            <InfoTip label={t('research.publicFromProfile')} text={t('research.publicFromProfileTip')} />
          </span>
          <ul aria-label={t('research.publicFromProfile')} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'contents' }}>
            {fromProfile.map((s) => <li key={s} style={chip} title={s}>{s}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A list the owner types, one field per entry with a remove button on each:
 *  Always share, and Also keep these private. */
export function TermRows({ value, clean, max, maxLength, title, placeholder, onChange, note }: {
  /** The entries as saved, cleaned. */
  value: string[];
  clean: (rows: string[]) => string[];
  max: number;
  maxLength: number;
  title: string;
  placeholder: string;
  onChange: (terms: string[]) => void;
  /** A line under an entry that needs one. */
  note?: (term: string) => string | null;
}) {
  const { t } = useTranslation();
  // Rows being edited, an empty one included, so a new row stays while typed in.
  const [rows, setRows] = useState<string[]>(() => (value.length ? value : ['']));
  useEffect(() => {
    if (rows.filter((r) => r.trim()).join('\n') !== value.join('\n')) setRows(value.length ? value : ['']);
    // diff-guard-ok: rows are compared here on purpose; only a change to the saved list resets them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.join('\n')]);
  const save = (next: string[]): void => { setRows(next); onChange(clean(next)); };
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map((term, i) => {
          const line = note?.(term);
          return (
            <div key={i}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  value={term}
                  maxLength={maxLength}
                  onChange={(e) => save(rows.map((r, j) => (j === i ? e.target.value : r)))}
                  placeholder={placeholder}
                  aria-label={`${title} ${i + 1}`}
                  autoComplete="off"
                  spellCheck={false}
                  className="cth-input"
                  style={{ flex: 1, minWidth: 0, height: 32, padding: '0 10px', border: 'none', fontSize: 13, background: 'var(--cth-card)' }}
                />
                {(rows.length > 1 || term) && (
                  <button type="button" onClick={() => save(rows.length > 1 ? rows.filter((_, j) => j !== i) : [''])}
                    aria-label={t('research.publicRemove', { term: term || i + 1 })} title={t('research.publicRemoveShort')} style={iconButton}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                )}
              </div>
              {line && <div style={{ ...hint, marginTop: 3 }}>{line}</div>}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {value.length >= max ? (
          <span style={hint}>{t('research.publicMax', { count: max })}</span>
        ) : (
          <button type="button" onClick={() => setRows([...rows.filter((r) => r.trim()), ''])} style={addButton}>
            <span aria-hidden="true">+</span> {t('research.publicAdd')}
          </button>
        )}
      </div>
    </>
  );
}

const iconButton: CSSProperties = {
  width: 28, height: 28, flexShrink: 0, display: 'grid', placeItems: 'center', border: 'none', borderRadius: 'var(--cth-r-md)',
  background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer'
};
const addButton: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, height: 26, padding: '0 8px', border: 'none', borderRadius: 'var(--cth-r-md)',
  background: 'transparent', color: 'var(--cth-ink-2)', cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, fontWeight: 500
};
const chip: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', height: 24, maxWidth: 260, padding: '0 10px', borderRadius: 'var(--cth-r-pill)',
  background: 'var(--cth-neutral-soft)', color: 'var(--cth-ink-2)', fontFamily: 'var(--cth-font-ui)', fontSize: 12,
  overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis'
};
