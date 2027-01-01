import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelButton } from './PixelButton';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import type { AreaHeld, AreaHeldResult } from '@shared/areaCheck';

/**
 * A message on its way to an agent whose person may not see where it comes
 * from (shared/areaCheck.ts, owner 2026-12-27). It shows why it waits and the
 * exact words and files that would go. Don't send is the primary button: the
 * app stopped it for a reason, so letting it through is the deliberate choice.
 */
export function AreaHeldCards({ held, refresh, look, hiddenIds, fold }: {
  held: AreaHeld[];
  refresh: () => void;
  look?: (agentId: string) => MemberLook | undefined;
  hiddenIds?: ReadonlySet<string>;
  fold?: (id: string) => FoldControl;
}) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; why: Extract<AreaHeldResult, { ok: false }>['why'] } | null>(null);

  const decide = async (id: string, send: boolean): Promise<void> => {
    if (busy !== null) return;
    setBusy(id);
    setFailed(null);
    try {
      const res = await window.cth.areaHeldDecide(id, send);
      if (!res.ok) setFailed({ id, why: res.why });
    } catch {
      setFailed({ id, why: 'failed' });
    } finally {
      setBusy(null);
      refresh();
    }
  };

  return (
    <>
      {held.map((h) => {
        const to = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(h.toNames);
        const lk = look?.(h.from);
        const f = fold?.(h.id) ?? ALWAYS_OPEN;
        const title = t('askMe.areaTitle', { from: h.fromName, to });
        const words = { from: h.fromName, to, person: h.person, hidden: h.hidden ?? h.fromName, count: h.toNames.length };
        const text = [h.subject.trim(), h.body.trim()].filter(Boolean).join('\n');
        return (
          <section
            key={h.id}
            aria-label={lk ? `${title}, ${lk.dept}` : title}
            data-askme-hidden={hiddenIds?.has(h.id) || undefined}
            className={foldCardClass(f.open)}
            style={foldCardStyle(f.open, !!hiddenIds?.has(h.id))}
          >
            <FoldHeader open={f.open} toggle={f.toggle} late={f.late} summary={h.subject || h.body} title={
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
                <AgentAvatar id={h.from} name={h.fromName} size={17} />
                <span>{title}<DeptTag dept={lk?.dept} /></span>
              </div>
            } />
            <FoldBody open={f.open} pin={f.pin}>
              <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>
                {t('askMe.areaWorksFor', words)}{' '}{t(`askMe.areaBecause.${h.because}`, words)}
              </div>
              {h.note && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>{h.note}</div>}
              <div dir="auto" style={{ maxHeight: 220, overflowY: 'auto', padding: '7px 9px', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-neutral-soft)', fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {text}
              </div>
              {h.files.length > 0 && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>{t('askMe.areaFiles', { count: h.files.length, files: h.files.join(', ') })}</div>}
              {h.gone && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)' }}>{t('askMe.areaFailed.gone', words)}</div>}
              {failed?.id === h.id && (
                <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t(`askMe.areaFailed.${failed.why}`, words)}</div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' }}>
                {!h.gone && (
                  <PixelButton variant="secondary" size="sm" disabled={busy !== null} onClick={() => void decide(h.id, true)}>
                    {t('askMe.areaSend')}
                  </PixelButton>
                )}
                <PixelButton variant="primary" size="sm" disabled={busy !== null} onClick={() => void decide(h.id, false)}>
                  {h.gone ? t('askMe.keptClose') : t('askMe.areaDrop')}
                </PixelButton>
              </div>
            </FoldBody>
          </section>
        );
      })}
    </>
  );
}
