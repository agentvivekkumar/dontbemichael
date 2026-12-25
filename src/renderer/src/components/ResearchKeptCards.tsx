import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelButton } from './PixelButton';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import { useResearchName } from '@/shell/research';
import type { KeptAction, KeptResult, ResearchKept } from '@shared/researchKept';

/**
 * A question to Research that needs the owner's yes (owner, 2026-12-22,
 * docs/designs/privacy-card-that-explains-itself.md; shared/researchKept.ts).
 * It shows why the member is stuck, the exact words that would go with the
 * private ones marked, and what they would show a stranger. Share once covers
 * this question only; Always share comes only with a company's name. Keep
 * private is the primary button: doing nothing risky is the easy choice.
 */
export function ResearchKeptCards({ kept, refresh, look, hiddenIds, fold }: {
  kept: ResearchKept[];
  refresh: () => void;
  look?: (agentId: string) => MemberLook | undefined;
  hiddenIds?: ReadonlySet<string>;
  fold?: (id: string) => FoldControl;
}) {
  const { t } = useTranslation();
  const research = useResearchName();
  const agents = useStore((s) => s.agents);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; why: Extract<KeptResult, { ok: false }>['why'] } | null>(null);

  const decide = async (id: string, action: KeptAction): Promise<void> => {
    if (busy !== null) return;
    setBusy(id);
    setFailed(null);
    try {
      const res = await window.cth.researchKeptDecide(id, action);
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
      {kept.map((k) => {
        const name = k.fromName ?? agents.find((a) => a.id === k.from)?.name ?? k.from;
        const lk = look?.(k.from);
        const hide = !!hiddenIds?.has(k.id);
        const f = fold?.(k.id) ?? ALWAYS_OPEN;
        // A name the owner keeps in, or a private fact about someone.
        const named = k.nameKept === true;
        const title = t(`askMe.keptTitle.${named ? (k.who === 'company' ? 'company' : 'name') : 'fact'}`, { name });
        const reason = t(`askMe.keptReason.${named ? 'name' : 'fact'}.${k.who}`);
        const text = [k.subject.trim(), k.body.trim()].filter(Boolean).join('\n');
        return (
          <section
            key={k.id}
            aria-label={lk ? `${title}, ${lk.dept}` : title}
            data-askme-hidden={hide || undefined}
            className={foldCardClass(f.open)}
            style={foldCardStyle(f.open, hide)}
          >
            <FoldHeader open={f.open} toggle={f.toggle} summary={k.shows ?? k.subject} title={
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
                <AgentAvatar id={k.from} name={name} size={17} />
                <span>{title}<DeptTag dept={lk?.dept} /></span>
              </div>
            } />
            <FoldBody open={f.open} pin={f.pin}>
              <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', overflowWrap: 'anywhere' }}>
                {k.why ? t('askMe.keptShort', { name, research, why: k.why }) : t('askMe.keptStopped', { research })}{' '}{reason}
              </div>
              <div style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-ink-3)', marginBottom: -4 }}>{t('askMe.keptWould')}</div>
              <div dir="auto" style={{ maxHeight: 220, overflowY: 'auto', padding: '7px 9px', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-neutral-soft)', fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {marked(text, k.parts)}
              </div>
              {k.shows && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere' }}>{t('askMe.keptShows', { shows: k.shows })}</div>}
              {k.gone && <div style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)' }}>{t('askMe.keptGone', { name })}</div>}
              {failed?.id === k.id && (
                <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t(`askMe.keptFailed.${failed.why}`, { name, research })}</div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' }}>
                {!k.gone && k.always && (
                  <PixelButton variant="secondary" size="sm" disabled={busy !== null} title={t('askMe.keptAlwaysTip', { term: k.always })} onClick={() => void decide(k.id, 'always')}>
                    {t('askMe.keptAlways')}
                  </PixelButton>
                )}
                {!k.gone && (
                  <PixelButton variant="secondary" size="sm" disabled={busy !== null} onClick={() => void decide(k.id, 'share')}>
                    {t('askMe.keptOnce')}
                  </PixelButton>
                )}
                <PixelButton variant="primary" size="sm" disabled={busy !== null} onClick={() => void decide(k.id, 'keep')}>
                  {k.gone ? t('askMe.keptClose') : t('askMe.keptKeep')}
                </PixelButton>
              </div>
            </FoldBody>
          </section>
        );
      })}
    </>
  );
}

/** The text with each private part marked, wherever it stands. */
function marked(text: string, parts: readonly string[]): ReactNode[] {
  const out: ReactNode[] = [];
  const low = text.toLowerCase();
  const find = parts.map((p) => p.toLowerCase()).filter((p) => p.length > 0).sort((a, b) => b.length - a.length);
  let at = 0;
  while (at < text.length) {
    let next = -1;
    let len = 0;
    for (const p of find) {
      const i = low.indexOf(p, at);
      if (i >= 0 && (next < 0 || i < next)) { next = i; len = p.length; }
    }
    if (next < 0) break;
    if (next > at) out.push(text.slice(at, next));
    out.push(<mark key={next} style={{ background: 'var(--cth-amber-soft)', color: 'var(--cth-ink)', borderRadius: 4, padding: '0 3px', fontWeight: 600 }}>{text.slice(next, next + len)}</mark>);
    at = next + len;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
