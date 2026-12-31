import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { PixelButton } from './PixelButton';
import { fieldLabel } from './fieldText';
import { useStore, type Agent } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, wideLine, type FoldControl } from './AskCardFold';
import { WideSlot } from '@/shell/wideCard';
import { splitAgentRole } from '@shared/agentRole';
import { jobBase } from '@shared/jobChange';
import { lineChanges, noLineChanges, roleLabel, roleLineChange, sentenceParts, sentences, updateCardFacts, wordDiff, type WordPart } from '@shared/workStyleText';
import { effectiveWorkStyle } from '@shared/michaelWorkStyle';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { decisionId, withUpdateRouting, type WorkStyleOffer } from '@shared/workStyleUpdates';
import { decideWorkStyleOffer, adoptWorkStyleOffer } from '@/shell/workStyleOffers';
import { memberWhenListed } from '@/shell/memberWhenListed';
import { refreshNeedsYou } from '@/shell/useNeedsYou';
import { JobChangeReview, type ReviseOk, type ReviseResult, type ReviseRun } from './JobChangeReview';

/** Each update's worked out result, by its updates, member and job, for this
 *  app session: reopening the card never pays for the analysis again
 *  (eng review E5). */
const kept = new Map<string, { ok: ReviseOk; from: string }>();
const keptKey = (offer: WorkStyleOffer, from: string): string => `${(offer.keys ?? [offer.key]).join(',')}|${offer.agentId}|${from}`;

/** The folded card's line: the first clause of each duty it brings. */
export function dutyHeadline(duties: readonly string[]): string {
  return duties.map((d) => d.split(/[:.]/)[0].trim()).filter(Boolean).join('; ');
}

/**
 * An update to the job of someone already hired (shared/workStyleUpdates.ts;
 * docs/designs/work-style-update-card-clarity.md): when the card is first
 * opened, the update's duties are worked into the member's own current job by
 * the same analysis an owner's job change gets, and the card lists exactly
 * what is added, changed and no longer in it, or asks when the duty clashes
 * (owner, CEO review D2 to D4, 2026-11-07). Nothing saves before Use it; Keep
 * mine is on the card in every state.
 */
export function WorkStyleUpdateCards({ offers, look, hiddenIds, fold }: {
  offers: WorkStyleOffer[];
  /** Each member's department look (docs/designs/ask-me-department-colors.md). */
  look?: (agentId: string) => MemberLook | undefined;
  /** Offers (by decision id) the board's department filter hides: kept mounted, drawn nowhere. */
  hiddenIds?: ReadonlySet<string>;
  /** Folding under the board's one open card rule; open when not given. */
  fold?: (id: string) => FoldControl;
}) {
  const { t } = useTranslation();
  const agents = useStore((s) => s.agents);
  const godName = useResolvedGodName();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const keep = async (offer: WorkStyleOffer) => {
    const id = decisionId(offer.key, offer.agentId);
    setBusy(id);
    setFailed(null);
    try { await decideWorkStyleOffer(offer, 'keep'); } catch { setFailed(id); }
    setBusy(null);
    refreshNeedsYou();
  };

  /** The analysis: the update's duties worked into the member's own job. */
  const analyze = (offer: WorkStyleOffer, name: string) => async ({ requestId }: ReviseRun): Promise<ReviseResult> => {
    const config = await window.cth.getConfig() as { businessName?: string; businessCity?: string };
    // At launch the member can be briefly out of the list (memberWhenListed.ts).
    const agent = await memberWhenListed(useStore, offer.agentId);
    if (!agent) return { kind: 'error', reason: 'failed' };
    const own = splitAgentRole(agent.description ?? '');
    const ctx = { name, title: own.role || undefined, business: { name: config.businessName, city: config.businessCity }, manager: godName };
    const r = await window.cth.workStyleRevise({ requestId, ctx, current: { instructions: effectiveWorkStyle(agent), handles: own.roleDescription }, changes: offer.duties?.length ? offer.duties : [t(offer.whyKey)], update: true, ...(offer.routing?.length ? { updateRoleLine: offer.routing } : {}) });
    // The update's role line sentence, which Michael routes by, goes on the
    // result itself: the card marks it and Use it saves what was shown.
    return r.kind === 'ok' ? withUpdateRouting(r, own.roleDescription, offer.routing) : r;
  };

  /** What the card lists: the summary first, the exact lines one sentence
   *  per row behind a fold, or that nothing changes (owner, D2, 2026-12-17). */
  const changesOf = (offer: WorkStyleOffer, name: string) => (ok: ReviseOk): LinesView =>
    jobLinesView(useStore.getState().agents.find((a) => a.id === offer.agentId), ok, name, t, { pieces: true });

  /** Cards opened at least once: their analysis has started (eng review E4). */
  const opened = useRef(new Set<string>());
  /** Bumped to work a card out again after Stop or Cancel. */
  const [runs, setRuns] = useState<Record<string, number>>({});
  const [stopped, setStopped] = useState<Set<string>>(new Set());

  return (
    <>
      {offers.map((offer) => {
        const id = decisionId(offer.key, offer.agentId);
        const agent = agents.find((a) => a.id === offer.agentId);
        const name = agent?.name ?? offer.agentId;
        const lk = look?.(offer.agentId);
        const hide = !!hiddenIds?.has(id);
        const f = fold?.(id) ?? ALWAYS_OPEN;
        if (f.open) opened.current.add(id);
        const started = opened.current.has(id) && !stopped.has(id);
        const run = runs[id] ?? 0;
        const from = agent ? jobBase(agent) : '';
        const headline = dutyHeadline(offer.duties ?? []) || t(offer.whyKey);
        // Open wide (needs-you-card-wide.md): the same card, in the reading layout.
        const wide = !!f.wide?.on;
        const keepMine = <PixelButton variant="secondary" size="sm" disabled={busy === id} onClick={() => void keep(offer)}>{t('askMe.workStyleKeep')}</PixelButton>;
        return (
          <WideSlot key={id} wide={f.wide} title={t('jobChange.packTitle', { name })} pin={f.pin}>
          <section data-work-style-offer data-askme-hidden={hide || undefined}
            aria-label={lk ? `${t('jobChange.packTitle', { name })}, ${lk.dept}` : t('jobChange.packTitle', { name })}
            className={foldCardClass(f.open, wide)} style={foldCardStyle(f.open, hide, wide)}>
            <FoldHeader open={f.open} toggle={f.toggle} wide={f.wide} head={{ photo: <AgentAvatar id={offer.agentId} name={name} size={28} />, title: t('jobChange.packTitle', { name }), line: wideLine(name, lk?.dept) }} summary={headline} title={
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
                <AgentAvatar id={offer.agentId} name={name} size={17} />
                <span>{t('jobChange.packTitle', { name })}<DeptTag dept={lk?.dept} /></span>
              </div>
            } />
            <FoldBody open={f.open} pin={f.pin} wide={wide}>
            {failed === id && (
              <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{t('schedulesSection.saveFailed')}</div>
            )}
            {started ? (
              <JobChangeReview
                key={run}
                who={name || roleLabel(splitAgentRole(agent?.description ?? '').role)}
                run={analyze(offer, name)}
                previewTitle={t('jobChange.updateTitle', { name })}
                initialResult={kept.get(keptKey(offer, from))}
                onResult={(ok, at) => kept.set(keptKey(offer, at), { ok, from: at })}
                changesOf={changesOf(offer, name)}
                base={() => { const a = useStore.getState().agents.find((x) => x.id === offer.agentId); return a ? jobBase(a) : ''; }}
                apply={async (ok, _change, at) => {
                  const r = await adoptWorkStyleOffer(offer, ok, at);
                  if (r === 'applied') { useStore.getState().updateAgent(offer.agentId, { goalPlain: undefined }); refreshNeedsYou(); }
                  return r;
                }}
                applyLabel={t('jobChange.useIt')}
                sendsTask={false}
                autoRun
                keep={keepMine}
                done={<PixelButton variant="primary" size="sm" disabled={busy === id} onClick={() => void keep(offer)}>{t('askMe.gotIt')}</PixelButton>}
                // Why the app suggests it: folded, for a curious owner (owner,
                // 2026-11-07, design job-update-why B, made easy to spot).
                why={{ label: t('jobChange.updateWhyLabel'), text: `${t(offer.whyKey).replace(/\.\s*$/, '')}. ${t('jobChange.updateWhy', { name })}` }}
                onCancel={() => setStopped((x) => new Set(x).add(id))}
              />
            ) : (
              // Keep mine is on the card in every state (eng review E6), in
              // the one row of buttons (owner, 2026-11-07).
              <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', alignItems: 'center' }}>
                <span style={{ marginInlineEnd: 'auto', display: 'inline-flex' }}>{keepMine}</span>
                {stopped.has(id) && <PixelButton variant="primary" size="sm" onClick={() => { setStopped((x) => { const n = new Set(x); n.delete(id); return n; }); setRuns((r) => ({ ...r, [id]: (r[id] ?? 0) + 1 })); }}>{t('jobChange.updateAgain')}</PixelButton>}
              </div>
            )}
            </FoldBody>
          </section>
          </WideSlot>
        );
      })}
    </>
  );
}

/** The exact lines a worked out change adds, changes and takes out of a
 *  member's job, or that nothing changes. The pack update card and the job
 *  change card both show it. */
/** What a job change card lists. `fold` (the pack card only): the lines sit
 *  behind "See exactly what changes", whose count names what changes. */
export interface LinesView { node: ReactNode; none: boolean; fold?: { label: string } }

/** The exact changes. `pieces` (the pack update card only; JobChangeAskCard
 *  keeps whole lines, eng review V1): each line one sentence per row, the role
 *  line as its changed phrases, and the fold's facts. */
export function jobLinesView(agent: Agent | undefined, ok: ReviseOk, name: string, t: TFunction, opts?: { pieces?: boolean }): LinesView {
  const roleBefore = splitAgentRole(agent?.description ?? '').roleDescription;
  if (opts?.pieces) {
    const f = updateCardFacts(agent ? effectiveWorkStyle(agent) : '', ok.instructions, roleBefore, ok.handles);
    const c = f.lines;
    if (noLineChanges(c) && !f.role) return { none: true, node: <div style={lineText}>{t('jobChange.updateNothing', { name })}</div> };
    const counts = [
      c.added.length ? t('jobChange.countAdded', { count: c.added.length }) : '',
      c.changed.length ? t('jobChange.countChanged', { count: c.changed.length }) : '',
      c.removed.length ? t('jobChange.countRemoved', { count: c.removed.length }) : '',
      f.role ? t('jobChange.countRole') : ''
    ].filter(Boolean).join(', ');
    return {
      none: false,
      fold: { label: t('jobChange.seeExact', { counts }) },
      node: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {c.added.length > 0 && <Group label={t('jobChange.updateAdds', { name })} lines={c.added.flatMap(sentences)} kind="add" />}
          {c.changed.length > 0 && <ChangedRows label={t('jobChange.updateChanges')} rows={c.changed.flatMap((x) => sentenceParts(wordDiff(x.before, x.after)))} />}
          {c.removed.length > 0 && <Group label={t('jobChange.updateRemoves')} lines={c.removed.flatMap(sentences)} kind="del" />}
          {f.rolePhrases.length > 0 && <Phrases label={t('jobChange.handles', { name })} phrases={f.rolePhrases} />}
        </div>
      )
    };
  }
  const c = lineChanges(agent ? effectiveWorkStyle(agent) : '', ok.instructions);
  const role = roleLineChange(roleBefore, ok.handles);
  if (noLineChanges(c) && !role) return { none: true, node: <div style={lineText}>{t('jobChange.updateNothing', { name })}</div> };
  return {
    none: false,
    node: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {c.added.length > 0 && <Group label={t('jobChange.updateAdds', { name })} lines={c.added} kind="add" />}
        {c.changed.length > 0 && <Changed label={t('jobChange.updateChanges')} pairs={c.changed} />}
        {c.removed.length > 0 && <Group label={t('jobChange.updateRemoves')} lines={c.removed} kind="del" />}
        {role && <Changed label={t('jobChange.handles', { name })} pairs={[role]} />}
      </div>
    )
  };
}

// The group names use the shared field label (fieldText).
const groupLabel = fieldLabel;
const lineText: React.CSSProperties = { fontSize: 12, lineHeight: '16.5px', color: 'var(--cth-ink)' };

/** The card's colours (owner, 2026-11-07): green for what is added, red for
 *  what is taken out, orange for what changes in a line. Marks and a strike
 *  say the same for anyone who can't tell the colours apart. */
const ADD = 'var(--cth-green-text)';
const DEL = 'var(--cth-coral-text)';
const CHANGE = 'var(--cth-amber-text)';
const struck: React.CSSProperties = { color: DEL, textDecoration: 'line-through' };

/** A changed line's runs: kept words plain, new words orange, words taken
 *  out red and struck. The space before a run stays plain, so no strike runs
 *  into it. */
function Parts({ parts }: { parts: WordPart[] }) {
  return (
    <span style={lineText}>
      {parts.map((w, k) => {
        const lead = k === 0 ? '' : w.text.match(/^\s*/)?.[0] ?? '';
        const body = w.text.slice((w.text.match(/^\s*/)?.[0] ?? '').length);
        if (w.kind === 'add') return <span key={k}>{lead}<ins style={{ color: CHANGE, fontWeight: 600, textDecoration: 'none' }}>{body}</ins></span>;
        if (w.kind === 'del') return <span key={k}>{lead}<del style={struck}>{body}</del></span>;
        return <span key={k}>{lead}{body}</span>;
      })}
    </span>
  );
}

/** Changed lines, each read once: kept words plain, new words orange, words
 *  taken out red and struck. */
function Changed({ label, pairs }: { label: string; pairs: Array<{ before: string; after: string }> }) {
  return <ChangedRows label={label} rows={pairs.map((x) => wordDiff(x.before, x.after))} />;
}

/** Rows of word runs under one label, each marked as a change. */
function ChangedRows({ label, rows }: { label: string; rows: WordPart[][] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={groupLabel}>{label}</span>
      {rows.map((parts, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
          <span aria-hidden="true" style={{ ...markStyle, color: CHANGE }}>~</span>
          <Parts parts={parts} />
        </div>
      ))}
    </div>
  );
}

/** The role line's changed phrases only, one row each: added with +, taken
 *  out struck with a minus, so a removal is never hidden (eng review O4). */
function Phrases({ label, phrases }: { label: string; phrases: Array<{ kind: 'add' | 'del'; text: string }> }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={groupLabel}>{label}</span>
      {phrases.map((p, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
          <span aria-hidden="true" style={{ ...markStyle, color: p.kind === 'add' ? CHANGE : DEL }}>{p.kind === 'add' ? '+' : '\u2212'}</span>
          {p.kind === 'add' ? <ins style={{ ...lineText, color: CHANGE, fontWeight: 600, textDecoration: 'none' }}>{p.text}</ins> : <del style={{ ...lineText, ...struck }}>{p.text}</del>}
        </div>
      ))}
    </div>
  );
}

/** A labelled list of whole lines: added in green with +, taken out in red,
 *  struck, with a minus. */
function Group({ label, lines, kind }: { label: string; lines: string[]; kind: 'add' | 'del' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={groupLabel}>{label}</span>
      {lines.map((l, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
          <span aria-hidden="true" style={{ ...markStyle, color: kind === 'add' ? ADD : DEL }}>{kind === 'add' ? '+' : '\u2212'}</span>
          {kind === 'add' ? <ins style={{ ...lineText, color: ADD, textDecoration: 'none' }}>{l}</ins> : <del style={{ ...lineText, ...struck }}>{l}</del>}
        </div>
      ))}
    </div>
  );
}

const markStyle: React.CSSProperties = { ...lineText, fontWeight: 600, minWidth: 8 };
