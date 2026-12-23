import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from './InfoTip';
import { Icon } from './Icon';
import { PixelButton } from './PixelButton';
import { Spinner } from './GetMichaelReady';
import { RadioRows } from './CapabilitiesTab';
import type { HarnessConfig } from '@/store/config';
import { ALSO_MAX, MAX_ALSO, PRIVACY_CHOICES, cleanPrivacyChoices, privacyRules, type PrivacyChoices, type PrivacySetting } from '@shared/privacyRule';
import type { CompanyProfile } from '@shared/companyProfile';
import { CareQuestion } from './CareQuestion';
import { researchOnFloor, startResearch, stopResearch } from '@/shell/research';
import { useStore } from '@/store/store';
import { isClaudeProvider } from '@shared/agentProvider';
import { RESEARCH_ID } from '../../../shared/research';
import { useResearchName } from '@/shell/research';
import { groupName, hint, panelStyle } from './fieldText';
import { PublicTermsList, TermRows } from './PublicTermsList';
import { cleanPublicTerms, publicProfile, publicSuggestions } from '@shared/publicTerms';

/**
 * Settings, Research & privacy (issue #230, docs/designs/research-agent-privacy.md,
 * design review D3 to D14): the Research row first, then what the team may
 * send it. Turn on and Turn off act at once, with live states (D6); the choices
 * are a preference, staged for the footer Save like every other setting.
 */

type Phase = 'off' | 'starting' | 'on' | 'failed' | 'stopping';

/** Each part is a group on the shared soft panel, its name at the top
 *  (app-style-rollout.md AS2, AS3); the rows keep their own spacing. */
const group: CSSProperties = { ...panelStyle, gap: 0 };
const head: CSSProperties = { ...groupName, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' };
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, borderTop: '1px solid var(--cth-line)' };
const rowName: CSSProperties = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--cth-ink-900)', overflowWrap: 'anywhere' };
const dot = (color: string): CSSProperties => ({ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 });

export function ResearchPrivacySettings({ config, choices, profile, onChoicesChange, publicTerms, onPublicTermsChange }: {
  config: HarnessConfig;
  /** The owner's choices as staged (unsaved changes included). */
  choices: PrivacyChoices;
  /** Where the business is sets where customers' names start. */
  profile: CompanyProfile | undefined;
  onChoicesChange: (next: PrivacyChoices) => void;
  /** Always share as staged (shared/publicTerms.ts). */
  publicTerms: string[] | undefined;
  onPublicTermsChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const researchName = useResearchName();
  const [phase, setPhase] = useState<Phase>(config.research?.on && researchOnFloor() ? 'on' : config.research?.on ? 'failed' : 'off');
  const [waiting, setWaiting] = useState<number | null>(null);
  // PixelButton takes no ref: focus moves through the row that holds it.
  const confirmRow = useRef<HTMLDivElement | null>(null);
  const stateRow = useRef<HTMLDivElement | null>(null);
  const win = window.cth.platform === 'win32';

  useEffect(() => {
    let live = true;
    void window.cth.researchStatus().then((s) => {
      if (!live) return;
      setPhase((p) => (p === 'starting' || p === 'stopping' ? p : s.on ? (researchOnFloor() ? 'on' : 'failed') : 'off'));
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  // The row follows the floor: a Research still coming back at launch reads
  // as on once its terminal is up, not stuck on "couldn't start" (design review).
  const onFloor = useStore((s) => s.agents.some((a) => a.id === RESEARCH_ID && !!a.ptyId));
  useEffect(() => { if (onFloor) setPhase((p) => (p === 'failed' ? 'on' : p)); }, [onFloor]);
  // The safe choice is under the keyboard (design review D14).
  useEffect(() => { if (waiting !== null) confirmRow.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, [waiting]);

  const turnOn = async (): Promise<void> => {
    setPhase('starting');
    const r = await startResearch(config);
    setPhase(r.ok ? 'on' : 'failed');
  };
  const stop = async (): Promise<void> => {
    setWaiting(null);
    setPhase('stopping');
    await stopResearch();
    setPhase('off');
  };
  const askOff = async (): Promise<void> => {
    const s = await window.cth.researchStatus().catch(() => null);
    if (s && s.waiting > 0) setWaiting(s.waiting);
    else await stop();
  };
  const cancelOff = (): void => {
    setWaiting(null);
    requestAnimationFrame(() => stateRow.current?.querySelector<HTMLButtonElement>('button')?.focus());
  };

  // The app fences in Claude agents only: a member on another engine keeps
  // its own web tools and shell (ship review D4).
  const agents = useStore((s) => s.agents);
  const uncovered = agents.filter((a) => a.id !== RESEARCH_ID && !isClaudeProvider(a.provider ?? 'claude')).map((a) => a.name);
  const rules = privacyRules(choices, profile);
  const change = (next: PrivacyChoices): void => onChoicesChange({ ...choices, ...next });
  // One locked row for each group they look after; two kinds of client are one.
  const locked = [...new Set(rules.care.map((g) => t(`research.care.names.${g}`)))];

  const line = phase === 'on' ? { color: 'var(--cth-green)', text: t('research.on', { name: researchName }) }
    : phase === 'failed' ? { color: 'var(--cth-coral)', text: t('research.failed', { name: researchName }) }
    : phase === 'off' ? { color: 'var(--cth-ink-4)', text: t('research.off', { name: researchName }) }
    : null;

  return (
    <>
      <div style={group}>
        <h3 style={head}>{t('research.title')}<InfoTip label={t('research.title')} text={t('research.tip', { name: researchName })} /></h3>
        <div ref={stateRow} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 28 }}>
          <span role="status" style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, lineHeight: '20px', color: 'var(--cth-ink-900)' }}>
            {line
              ? <><span aria-hidden="true" style={dot(line.color)} />{line.text}</>
              : <><Spinner />
                {phase === 'starting' ? t('research.starting', { name: researchName }) : t('research.stopping', { name: researchName })}</>}
          </span>
          {phase === 'off' && <PixelButton variant="secondary" size="sm" onClick={() => void turnOn()}>{t('research.turnOn')}</PixelButton>}
          {phase === 'failed' && <PixelButton variant="secondary" size="sm" onClick={() => void turnOn()}>{t('research.tryAgain')}</PixelButton>}
          {phase === 'on' && waiting === null && (
            <PixelButton variant="secondary" size="sm" onClick={() => void askOff()}>{t('research.turnOff')}</PixelButton>
          )}
        </div>
        {phase === 'on' && waiting !== null && (
          <div
            ref={confirmRow}
            style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, paddingInlineStart: 16, flexWrap: 'wrap' }}
            onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); cancelOff(); } }}
          >
            <span role="status" style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: '18px', color: 'var(--cth-ink-900)' }}>
              {waiting === 1 ? t('research.waitingOne') : t('research.waitingMany', { count: waiting })}
            </span>
            <PixelButton variant="secondary" size="sm" onClick={cancelOff}>{t('research.cancel')}</PixelButton>
            <PixelButton variant="primary" size="sm" onClick={() => void stop()}>{t('research.turnOff')}</PixelButton>
          </div>
        )}
        {win && (
          <div style={{ ...hint, marginTop: 8, paddingInlineStart: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            {t('research.windows', { name: researchName })}<InfoTip label={t('research.windows', { name: researchName })} text={t('research.windowsTip', { name: researchName })} />
          </div>
        )}
        {/* Windows has no sandbox: only the team's web tools are refused there. */}
        {win && (
          <div style={{ ...hint, marginTop: 8, paddingInlineStart: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            {t('research.windowsTeam')}<InfoTip label={t('research.windowsTeam')} text={t('research.windowsTeamTip', { name: researchName })} />
          </div>
        )}
      </div>

      <div style={group}>
        <h3 style={head}>
          {t('research.sendTitle', { name: researchName })}
          <InfoTip label={t('research.sendTitle', { name: researchName })} text={t('research.sendTip', { name: researchName })} />
        </h3>
        {phase !== 'on' && <div style={{ ...hint, margin: '-4px 0 6px' }}>{t('research.usedWhenOn', { name: researchName })}</div>}
        <CareQuestion value={choices.care} onChange={(care) => change({ care })} />
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10 }}>
          {locked.map((name) => (
            <div key={name} style={row}>
              <span style={rowName}>{name}<InfoTip label={name} text={t('research.care.lockedTip')} /></span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--cth-ink-3)', paddingInlineEnd: 4, flexShrink: 0 }}>
                <Icon name="lock" size={0.75} /><span>{t('research.alwaysKeptIn')}</span>
              </span>
            </div>
          ))}
          {PRIVACY_CHOICES.filter((id) => id !== 'customers' || !locked.length).map((id) => {
            const name = t(`research.choice.${id}.name`);
            return (
              <div key={id} style={row}>
                <span style={rowName}>{name}<InfoTip label={name} text={t(`research.choice.${id}.tip`)} /></span>
                <span style={{ flexShrink: 0 }}>
                  <RadioRows
                    inline
                    label={name}
                    value={rules[id]}
                    options={[{ value: 'go', label: t('research.mayGo') }, { value: 'keep', label: t('research.keepIn') }]}
                    onChange={(v) => change({ [id]: v as PrivacySetting })}
                  />
                </span>
              </div>
            );
          })}
        </div>
        <div style={{ ...row, minHeight: 34, borderTop: '1px solid var(--cth-line)' }}>
          <span style={rowName}>{t('research.also')}<InfoTip label={t('research.also')} text={t('research.alsoTip')} /></span>
        </div>
        <TermRows value={rules.also} clean={(rows) => cleanPrivacyChoices({ also: rows }).also ?? []} max={MAX_ALSO} maxLength={ALSO_MAX}
          title={t('research.also')} placeholder={t('research.alsoPlaceholder')} onChange={(also) => change({ also })} />
        <div style={{ ...hint, marginTop: 10 }}>{t('research.never')}</div>
        {uncovered.length > 0 && (
          <div style={{ ...hint, marginTop: 10, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {t('research.otherEngines', { names: uncovered.join(', ') })}
            <InfoTip label={t('research.otherEnginesLabel')} text={t('research.otherEnginesTip')} />
          </div>
        )}
      </div>

      {/* What the owner says is the business's own and public (owner, 2026-11-20). */}
      <PublicTermsList
        value={publicTerms}
        fromProfile={publicSuggestions(publicProfile(config.companyProfile, config.businessName), cleanPublicTerms(publicTerms))}
        onChange={onPublicTermsChange}
      />
    </>
  );
}
