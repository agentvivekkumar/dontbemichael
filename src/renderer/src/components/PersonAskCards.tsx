import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { EMPLOYEE } from '@/shell/employee';
import { PixelButton } from './PixelButton';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import type { PersonAskAnswer, PersonAskHeld, PersonAskResult } from '@shared/personAsk';

/**
 * Something a person who works here asked Michael that needs the owner
 * (shared/personAsk.ts, owner 2026-12-27): their question, why it is here, and
 * the exact reply or the agent a yes sends it to. With no reply to show, the
 * owner writes it. Always allow is offered only for the files and cards named
 * on the card. When the reply uses something the person can't see, Reject is
 * the primary button, as on a message between areas.
 */
export function PersonAskCards({ held, refresh, hiddenIds, fold }: {
  held: PersonAskHeld[];
  refresh: () => void;
  hiddenIds?: ReadonlySet<string>;
  fold?: (id: string) => FoldControl;
}) {
  const { t } = useTranslation();
  const god = useResolvedGodName();
  const field = useId();
  const [busy, setBusy] = useState(false);
  const [own, setOwn] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<{ id: string; why: Extract<PersonAskResult, { ok: false }>['why'] | 'file' } | null>(null);

  const answer = async (id: string, what: PersonAskAnswer): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    try {
      const res = await window.cth.personAskAnswer(id, what, own[id]);
      if (!res.ok) setFailed({ id, why: res.why });
    } catch {
      setFailed({ id, why: 'failed' });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <>
      {held.map((h) => {
        const f = fold?.(h.id) ?? ALWAYS_OPEN;
        const title = t(h.agent ? 'askMe.personWork' : 'askMe.personTitle', { person: h.person, agent: h.agent?.name });
        const writes = !h.agent && h.answer === null;
        const outside = h.from.length > 0;
        const from = h.from.map((x) => (x.area ? t('askMe.personFromArea', { name: x.name, area: x.area }) : x.name)).join(', ');
        return (
          <section
            key={h.id}
            aria-label={title}
            data-askme-hidden={hiddenIds?.has(h.id) || undefined}
            className={foldCardClass(f.open)}
            style={foldCardStyle(f.open, !!hiddenIds?.has(h.id))}
          >
            <FoldHeader open={f.open} toggle={f.toggle} late={f.late} summary={h.question} title={
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
                <span aria-hidden="true" style={{ width: 17, height: 17, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 9.5, fontWeight: 600, background: 'var(--cth-indigo-soft)', color: 'var(--cth-indigo-text)' }}>{[...h.person][0]?.toUpperCase()}</span>
                <span dir="auto">{title}</span>
              </div>
            } />
            <FoldBody open={f.open} pin={f.pin}>
              <div dir="auto" style={{ maxHeight: 160, overflowY: 'auto', fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{h.question}</div>
              {!!h.files?.length && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {h.files.map((name, i) => (
                    <PixelButton key={i} variant="secondary" size="sm" style={{ height: 'auto', minHeight: 26, whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'start' }}
                      onClick={() => { setFailed(null); void window.cth.personAskOpenFile(h.id, i).then((r) => { if (!r.ok) setFailed({ id: h.id, why: 'file' }); }).catch(() => setFailed({ id: h.id, why: 'file' })); }}><span dir="auto">{name}</span></PixelButton>
                  ))}
                </div>
              )}
              <div dir="auto" style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>
                {h.advice ? t('askMe.personAdvice', { god, advice: h.advice }) : t(`askMe.personBecause.${h.because}`, { god, person: h.person })}
              </div>
              {h.answer !== null && (
                <div>
                  <div style={label}>{t('askMe.personReply')}</div>
                  <div dir="auto" style={{ maxHeight: 220, overflowY: 'auto', padding: '7px 9px', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-neutral-soft)', fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{h.answer}</div>
                </div>
              )}
              {outside && <div dir="auto" style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>{t('askMe.personFrom', { person: h.person, from })}</div>}
              {writes && (
                <div>
                  <label htmlFor={`${field}${h.id}`} style={label}>{t('askMe.partAnswer')}</label>
                  <textarea id={`${field}${h.id}`} className="cth-input" dir="auto" rows={3} value={own[h.id] ?? ''} onChange={(e) => { f.pin?.(); setOwn({ ...own, [h.id]: e.target.value }); }}
                    style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '7px 9px', background: 'var(--cth-card)', color: 'var(--cth-ink)', fontSize: 12.5, lineHeight: '18px', fontFamily: 'var(--cth-font-ui)' }} />
                </div>
              )}
              {failed?.id === h.id && <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t(`askMe.personFailed.${failed.why}`)}</div>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' }}>
                <PixelButton variant={outside ? 'primary' : 'secondary'} size="sm" disabled={busy} onClick={() => void answer(h.id, 'reject')}>{t('askMe.personReject')}</PixelButton>
                {outside && h.answer !== null && !EMPLOYEE && <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void answer(h.id, 'always')}>{t('askMe.personAlways')}</PixelButton>}
                <PixelButton variant={outside ? 'secondary' : 'primary'} size="sm" disabled={busy || (writes && !own[h.id]?.trim())} onClick={() => void answer(h.id, 'approve')}>{t(writes ? 'askMe.areaSend' : 'askMe.personApprove')}</PixelButton>
              </div>
            </FoldBody>
          </section>
        );
      })}
    </>
  );
}

const label = { display: 'block', marginBottom: 3, fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)' } as const;
