import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { lossFolders, toolLabel, type MemberAsk } from '@shared/memberAsks';
import { SHELL_TOOLS, type Loss } from '@shared/lossList';
import { useStore } from '@/store/store';
import { AgentAvatar } from './AgentAvatar';
import type { MemberLook } from './askMeFilter';
import { DeptTag } from './MemberDept';
import { ALWAYS_OPEN, FoldBody, FoldHeader, foldCardClass, foldCardStyle, type FoldControl } from './AskCardFold';
import { GrowingTextarea } from './GrowingTextarea';
import { PixelButton } from './PixelButton';
import { hint } from './fieldText';
import { refusalWords } from '@/shell/employee';

/**
 * A member's "may I run this?" held for the owner (docs/designs/
 * plain-member-asks.md). The title says what would be lost, one line says what
 * the owner would lose, and the folder and the exact command sit under See
 * details, for an owner who never reads shell text. Allow, or Don't allow with
 * the owner's own words if they want.
 */
export function MemberAskCards({ asks, refresh, look, hiddenIds, fold }: {
  asks: MemberAsk[];
  refresh: () => void;
  look?: (agentId: string) => MemberLook | undefined;
  hiddenIds?: ReadonlySet<string>;
  fold?: (id: string) => FoldControl;
}) {
  return <>{asks.map((a) => <AskCard key={a.id} a={a} refresh={refresh} look={look?.(a.agentId)} hide={!!hiddenIds?.has(a.id)} fold={fold?.(a.id) ?? ALWAYS_OPEN} />)}</>;
}

const mono: CSSProperties = { fontFamily: 'var(--cth-font-mono)', fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' };
const field: CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: 'none', outline: 'none',
  background: 'var(--cth-card)', color: 'var(--cth-ink)', fontFamily: 'var(--cth-font-ui)', fontSize: 12.5, lineHeight: '18px'
};

/** What would be lost, one phrase per kind, each naming its folders by their last name. */
function lossLines(losses: readonly Loss[], t: (key: string, opts?: Record<string, unknown>) => string, language: string): string {
  const list = (names: string[]): string => { try { return new Intl.ListFormat(language, { type: 'conjunction' }).format(names); } catch { return names.join(', '); } };
  const kinds = [...new Set(losses.map((l) => l.kind))];
  return list(kinds.map((kind) => {
    const names = [...new Set(losses.filter((l) => l.kind === kind).map((l) => l.where?.split(/[\\/]/).filter(Boolean).pop()))];
    // A folder the command picks as it runs has no name to show.
    const known = names.every((n) => !!n);
    return t(known ? `memberAsk.lose.${kind}` : `memberAsk.loseUnnamed.${kind}`, { folder: list(names.filter((n): n is string => !!n)), count: names.length });
  }));
}

/** The Folder line under See details: every folder in full, or that one can't be known yet. */
export function folderText(a: Pick<MemberAsk, 'losses' | 'cwd'>, name: string, t: (key: string, opts?: Record<string, unknown>) => string): string {
  const { known, unknown } = lossFolders(a.losses);
  if (unknown) return [...known, t(known.length ? 'memberAsk.folderUnknownToo' : 'memberAsk.folderUnknown', { name, folder: a.cwd })].join('\n');
  return known.length ? known.join('\n') : a.cwd;
}

function AskCard({ a, refresh, look: lk, hide, fold: f }: { a: MemberAsk; refresh: () => void; look?: MemberLook; hide: boolean; fold: FoldControl }) {
  const { t, i18n } = useTranslation();
  const agents = useStore((s) => s.agents);
  const name = agents.find((x) => x.id === a.agentId)?.name ?? a.agentId;
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [details, setDetails] = useState(false);
  const shell = SHELL_TOOLS.has(a.tool);
  const loss = a.losses?.length ? `${t('memberAsk.wouldLose', { what: lossLines(a.losses, t, i18n.language) })} ${t('memberAsk.forGood')}` : '';
  const title = a.losses?.length ? t(`memberAsk.title.${a.losses[0].kind}`, { name })
    : shell ? t('memberAsk.titleRun', { name }) : t('memberAsk.titleTool', { name, tool: toolLabel(a.tool) });
  // Claude's own words stand in only where the title does not already say it.
  const words = a.plain || (shell && !loss && !a.says.startsWith('Use ') ? a.says : '');

  const decide = async (decision: 'allow' | 'deny'): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await window.cth.decideMemberAsk(a.id, decision, decision === 'deny' ? note : undefined);
      if (!res.ok) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <section
      aria-label={lk ? `${title}, ${lk.dept}` : title}
      data-askme-hidden={hide || undefined}
      className={foldCardClass(f.open)}
      style={foldCardStyle(f.open, hide)}
    >
      <FoldHeader open={f.open} toggle={f.toggle} late={f.late} summary={loss || words || title} title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, lineHeight: '17px', color: 'var(--cth-ink)' }}>
          <AgentAvatar id={a.agentId} name={name} size={17} />
          <span>{title}<DeptTag dept={lk?.dept} /></span>
        </div>
      } />
      <FoldBody open={f.open} pin={f.pin}>
        {a.outside && (
          <div role="alert" style={{ display: 'flex', gap: 6, fontSize: 12, lineHeight: '17px', fontWeight: 600, color: 'var(--cth-coral-text)' }}>
            <span aria-hidden>⚠</span><span>{t('memberAsk.outside', { name })}</span>
          </div>
        )}
        {words && <div style={{ fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink)' }} dir="auto">{words}</div>}
        {loss && <div style={{ fontSize: 12.5, lineHeight: '18px', fontWeight: 600, color: 'var(--cth-ink)' }} dir="auto">{loss}</div>}
        {a.similar && (
          <div style={hint}>{t('memberAsk.similar', { name, count: Math.max(1, Math.round((Date.now() - a.similar.at) / 60_000)) })}</div>
        )}
        <div>
          <button type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details}
            style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--cth-indigo-text)' }}>
            {details ? t('memberAsk.hideDetails') : t('memberAsk.showDetails')}
          </button>
          {details && (
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', marginTop: 6, fontSize: 11.5, lineHeight: '17px', color: 'var(--cth-ink-2)' }}>
              <span style={{ color: 'var(--cth-ink-3)' }}>{t('memberAsk.folder')}</span>
              <span style={mono} dir="ltr">{folderText(a, name, t)}</span>
              <span style={{ color: 'var(--cth-ink-3)' }}>{t('memberAsk.command')}</span>
              <span style={mono} dir="ltr">{a.command}</span>
              {a.says && !a.says.startsWith('Use ') && a.says !== words && (
                <>
                  <span style={{ color: 'var(--cth-ink-3)' }}>{t('memberAsk.claudeSays')}</span>
                  <span dir="auto">{a.says}</span>
                </>
              )}
            </div>
          )}
        </div>
        {declining && (
          <GrowingTextarea className="cth-input" autoFocus value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} dir="auto"
            placeholder={t('memberAsk.why')} aria-label={t('memberAsk.why')} style={field} />
        )}
        {failed && <div role="alert" style={{ fontSize: 11, lineHeight: '15px', color: 'var(--cth-coral-text)' }}>{refusalWords(a.id, t('memberAsk.failed'), t)}</div>}
        <div style={{ display: 'flex', gap: 7, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {declining ? (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setDeclining(false)}>{t('memberAsk.cancel')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('deny')}>{t('memberAsk.deny')}</PixelButton>
            </>
          ) : (
            <>
              <PixelButton variant="secondary" size="sm" disabled={busy} onClick={() => setDeclining(true)}>{t('memberAsk.deny')}</PixelButton>
              <PixelButton variant="primary" size="sm" disabled={busy} onClick={() => void decide('allow')}>{t('memberAsk.allow')}</PixelButton>
            </>
          )}
        </div>
      </FoldBody>
    </section>
  );
}
