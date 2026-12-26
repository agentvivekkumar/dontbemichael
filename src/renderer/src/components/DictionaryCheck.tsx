import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PLAIN_TOPICS, type EntryPlain } from '@shared/ontologyPlain';
import type { ApprovedItem } from '@shared/ontology';
import { WayHead } from './DictionaryWays';
import { Failed, dictLink, entryLine, useDictionaryCall, type Dictionary } from './dictionaryParts';
import { hint } from './fieldText';
import { PixelButton } from './PixelButton';
import { PlainFields, StanceTag, TopicDot, WhenThen, plainForm, plainOf, type PlainForm } from './plainParts';
import { useKeep } from './unsavedWords';

/**
 * The owner's one pass over the short lines Michael wrote for entries that had
 * none (owner, 2026-12-25: never one card per entry). They show nowhere until
 * Approve all; the approved words themselves are not touched. Lines that come
 * in, or go, while this is read never change what the button approves.
 */
export function DictionaryCheck({ items, dict, onDone }: { items: ApprovedItem[]; dict: Dictionary; onDone: (count?: number) => void }) {
  const { t } = useTranslation();
  const [rows] = useState(() => items.map((i) => ({ item: i, plain: i.plainDraft! }))
    .sort((a, b) => PLAIN_TOPICS.indexOf(a.plain.topic) - PLAIN_TOPICS.indexOf(b.plain.topic) || a.item.kind.localeCompare(b.item.kind) * -1 || entryLine(a.item, dict.named).localeCompare(entryLine(b.item, dict.named))));
  const [open, setOpen] = useState<string | null>(null);
  const [fixed, setFixed] = useState<Record<string, PlainForm>>({});
  const { busy, error, run } = useDictionaryCall();
  const held = useKeep(Object.keys(fixed).length > 0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, []);
  const now = (r: typeof rows[number]): EntryPlain | undefined => (fixed[r.item.id] ? plainOf(r.item.kind, fixed[r.item.id]) : r.plain);
  const bad = rows.find((r) => !now(r));
  const approve = (): void => void run(
    () => window.cth.ontologyPlain(rows.map((r) => ({ id: r.item.id, version: r.item.version, plain: now(r)! }))),
    (r) => onDone((r as { count?: number }).count ?? rows.length)
  );
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <div ref={top} tabIndex={-1} data-dict-check="" style={{ flex: 1, minHeight: 0, overflowY: 'auto', outline: 'none' }}>
        <div className="cth-dict-way" style={{ maxWidth: 860 }}>
          <WayHead title={t('ontology.check.title', { count: rows.length })} lead={t('ontology.check.lead')} />
          <ul role="list" style={{ listStyle: 'none', margin: '18px 0 0', padding: 0 }}>
            {rows.map((r) => {
              const i = r.item;
              const p = now(r) ?? r.plain;
              const editing = open === i.id;
              const form = fixed[i.id] ?? plainForm(r.plain);
              return (
                <li key={i.id} className="cth-dict-checkrow">
                  <TopicDot topic={p.topic} size={36} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 10px' }}>
                      <b dir="auto" style={{ fontSize: 15, lineHeight: '21px', fontWeight: 600, letterSpacing: '-0.01em' }}>{i.kind === 'term' ? i.name : p.short}</b>
                      {i.kind === 'rule' && p.stance && <StanceTag stance={p.stance} small>{t(`ontology.stance.${p.stance}`)}</StanceTag>}
                    </div>
                    {i.kind === 'term' && <span dir="auto" style={{ fontSize: 13.5, lineHeight: '20px', color: 'var(--cth-ink-2)' }}>{p.short}</span>}
                    {!editing && <WhenThen plain={p} />}
                    {!editing && p.question && <span dir="auto" style={{ fontSize: 13, lineHeight: '19px', color: 'var(--cth-ink-2)' }}>{p.question} <b style={{ fontWeight: 600, color: 'var(--cth-ink)' }}>{t(`ontology.answer.${p.answer!}`)}</b></span>}
                    {editing && (
                      <div style={{ marginTop: 4 }}>
                        <div style={{ ...hint, marginBottom: 10 }}>{t('ontology.check.approved')} <span dir="auto">{i.kind === 'term' ? i.definition || i.name : i.text || i.name}</span></div>
                        <PlainFields kind={i.kind} values={form} disabled={busy} onChange={(v) => setFixed({ ...fixed, [i.id]: v })} />
                        {!plainOf(i.kind, form) && <Failed>{t('ontology.check.incomplete')}</Failed>}
                      </div>
                    )}
                  </div>
                  <button type="button" style={{ ...dictLink, flexShrink: 0 }} aria-expanded={editing} aria-label={t('ontology.list.editAria', { name: i.kind === 'term' ? i.name : p.short })} onClick={() => setOpen(editing ? null : i.id)}>{t(editing ? 'ontology.check.close' : 'ontology.list.edit')}</button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px', padding: '14px 26px', borderTop: '1px solid var(--cth-line)' }}>
        <PixelButton variant="primary" size="lg" disabled={busy || !!bad} onClick={approve}>{t('ontology.check.approve', { count: rows.length })}</PixelButton>
        <button type="button" disabled={busy} style={dictLink} onClick={() => onDone()}>{t(Object.keys(fixed).length ? 'ontology.list.cancel' : 'ontology.check.later')}</button>
        <Failed>{error ?? (held && t('ontology.list.saveFirst'))}</Failed>
      </div>
    </div>
  );
}
