import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PixelButton } from './PixelButton';
import { AgentAvatar } from './AgentAvatar';
import { askHeadline } from './askHeadline';
import { DeptTag } from './MemberDept';
import { FoldBody, FoldHeader, foldCardClass, foldCardStyle, wideLine, type FoldControl } from './AskCardFold';
import { WideSlot } from '@/shell/wideCard';
import { JobChangeReview, type ReviseOk } from './JobChangeReview';
import { jobLinesView } from './WorkStyleUpdateCards';
import { useStore, type Agent } from '@/store/store';
import { useJobChange } from '@/shell/useJobChange';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';

/** Each worked out change, by card, member and job, for this app session:
 *  reopening the card never pays for the analysis again (as the pack card). */
const kept = new Map<string, { ok: ReviseOk; from: string }>();

/**
 * A job change ask on Needs you (docs/designs/job-change-after-assignment.md):
 * the owner gave a member standing work, and Michael asks to write it into
 * their job. Opening the card works the duty into the member's own job, the
 * way Edit agent does an owner's change (useJobChange, eng E1), and lists the
 * exact lines. Nothing saves before Use it; Not now keeps the job as it is and
 * makes the hand off a one time one (owner D1). Either way Michael gets the
 * answer as any Needs you answer.
 */
export function JobChangeAskCard({ rowKey, member, duty, q, hidden, fold, dept, onAnswer }: {
  rowKey: string;
  member: Agent;
  duty: string;
  /** Michael's bold sentence: what the member now does and when it was decided. */
  q: string;
  hidden: boolean;
  fold: FoldControl;
  dept?: string;
  /** Records the answer and tells Michael; false when it did not land. */
  onAnswer: (text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const job = useJobChange(member);
  const manager = useResolvedGodName();
  const name = useStore((s) => s.agents.find((a) => a.id === member.id)?.name) ?? member.name;
  const title = t('jobChange.askTitle', { name });
  const [busy, setBusy] = useState(false);
  // The answer that still has to reach Michael: the job saved, the answer did not (M10).
  const [unsent, setUnsent] = useState<string | null>(null);
  const [result, setResult] = useState<ReviseOk | null>(null);
  const opened = useRef(false);
  if (fold.open) opened.current = true;
  const [stopped, setStopped] = useState(false);
  const [run, setRun] = useState(0);
  const from = job.base();
  const keyOf = (at: string): string => `${rowKey}|${member.id}|${at}`;

  const answer = async (text: string): Promise<void> => {
    setBusy(true);
    const ok = await onAnswer(text).catch(() => false);
    setBusy(false);
    setUnsent(ok ? null : text);
  };
  const notNowText = t('jobChange.askNotNowAnswer', { name });
  const notNow = <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => void answer(notNowText)}>{t('jobChange.askNotNow')}</PixelButton>;
  // The job already covers it, or the duty is one time work (M6): one button.
  const shown = result ?? kept.get(keyOf(from))?.ok;
  const done = shown?.oneTimeTask
    ? <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void answer(t('jobChange.askOneTimeAnswer', { name }))}>{t('jobChange.askNotNow')}</PixelButton>
    : <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void answer(t('jobChange.askCoveredAnswer', { name }))}>{t('askMe.gotIt')}</PixelButton>;

  // Open wide (open-wide-everywhere.md, M8): the same card in the reading
  // layout; it is one node that moves, so a run in progress goes on.
  const wide = !!fold.wide?.on;
  return (
    <WideSlot wide={fold.wide} title={title} pin={fold.pin}>
    <section data-job-change-ask={member.id} data-askme-hidden={hidden || undefined}
      aria-label={dept ? `${title}, ${dept}` : title}
      className={foldCardClass(fold.open, wide)} style={foldCardStyle(fold.open, hidden, wide)}>
      <FoldHeader open={fold.open} toggle={fold.toggle} wide={fold.wide} head={{ photo: <AgentAvatar id={member.id} name={name} size={28} />, title, line: wideLine(name, dept) }} summary={askHeadline(q)} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={member.id} name={name} size={17} />
          <span>{title}<DeptTag dept={dept} /></span>
        </div>
      } />
      <FoldBody open={fold.open} pin={fold.pin} wide={wide}>
        <div style={{ fontSize: wide ? 14 : 12.5, fontWeight: 600, lineHeight: wide ? '22px' : '18px', color: 'var(--cth-ink)' }}>{askHeadline(q)}</div>
        {unsent !== null ? (
          // Saved, but Michael has not heard: the answer goes again, never a second save.
          <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-coral-text)' }}>
            <span style={{ marginInlineEnd: 'auto' }}>{t('jobChange.askAnswerFailed', { manager })}</span>
            <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void answer(unsent)}>{t('jobChange.askTryAgain')}</PixelButton>
          </div>
        ) : opened.current && !stopped ? (
          <JobChangeReview
            key={run}
            who={name}
            // The duty is the owner's change; Edit agent's run, never an app update (eng E1).
            run={(r) => job.run({ ...r, typed: duty })}
            checkOverlap={job.checkOverlap}
            nameOf={job.nameOf}
            homeChoices={job.homeChoices}
            previewTitle={t('jobChange.updateTitle', { name })}
            initialResult={kept.get(keyOf(from))}
            onResult={(ok, at) => { kept.set(keyOf(at), { ok, from: at }); setResult(ok); }}
            changesOf={(ok) => jobLinesView(job.current(), ok, name, t)}
            base={job.base}
            apply={async (ok, change, at) => {
              // The duty goes into the change history, so a later pack update keeps it.
              const r = await job.apply(ok, [duty, change].filter(Boolean).join(' '), at, { sendOneTime: false });
              if (r === 'applied') void answer(t('jobChange.askUsedAnswer', { name, summary: ok.summary?.[0] ?? duty }));
              return r;
            }}
            applyLabel={t('jobChange.useIt')}
            sendsTask={false}
            autoRun
            keep={notNow}
            done={done}
            onCancel={() => setStopped(true)}
          />
        ) : (
          <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', alignItems: 'center' }}>
            <span style={{ marginInlineEnd: 'auto', display: 'inline-flex' }}>{notNow}</span>
            {stopped && <PixelButton variant="primary" size="sm" onClick={() => { setStopped(false); setRun((n) => n + 1); }}>{t('jobChange.updateAgain')}</PixelButton>}
          </div>
        )}
      </FoldBody>
    </section>
    </WideSlot>
  );
}
