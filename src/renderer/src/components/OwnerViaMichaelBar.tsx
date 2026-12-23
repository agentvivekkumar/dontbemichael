import { useTranslation } from 'react-i18next';
import { PixelButton } from './PixelButton';
import { ACTION_AT_PROMPT, useStore, type Agent } from '@/store/store';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';

/**
 * In place of a message box on a team member's panel. The owner talks only to
 * Michael (docs/designs/remove-one-to-one.md), so this is the way to reach them.
 *
 * "Message Michael about Pam" jumps to Michael with "About Pam: " started in his
 * message box (design 4A); nothing is sent until the owner sends it. A member
 * stuck on a prompt is restarted by the app (hooks.ts stuckOnPrompt).
 */
export function OwnerViaMichaelBar({ agent }: { agent: Agent }) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const godId = useStore((s) => s.agents.find((a) => a.isGod)?.id);
  // Team members read as "waiting" at a prompt, never "blocked" (usePtyParser,
  // useHive); the prompt marker is what says a person is needed in the terminal.
  const stuck = agent.status === 'waiting' && agent.action === ACTION_AT_PROMPT;

  const messageMichael = () => {
    if (!godId) return;
    const s = useStore.getState();
    const prefix = t('ownerVia.aboutPrefix', { name: agent.name });
    const current = s.drafts[godId] ?? '';
    // Start the message; keep anything already drafted to Michael.
    // Don't stack the prefix on repeat clicks (adversarial review, 2026-09-25).
    if (!current.trimEnd().endsWith(prefix.trimEnd())) {
      s.setDraft(godId, current.trim() ? `${current.trimEnd()}\n\n${prefix}` : prefix);
    }
    s.select(godId);
    s.requestCommandCenterTab('terminal');
  };

  return (
    <div role="region" aria-label={t('ownerVia.regionAria', { name: agent.name })} style={{
      // Design v2 Work tab (branding/DESIGN.md 7.12): one action under the
      // terminal, and one line of why. A member stuck on a prompt is the app's
      // to restart, not the owner's to answer (owner, 2026-10-15), so the bar
      // stays calm then too.
      padding: '10px 14px 14px', display: 'flex', flexDirection: 'column', gap: 8,
      background: 'transparent',
      borderTop: '1px solid var(--cth-line)'
    }}>
      <div style={{ fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-3)' }}>
        {stuck
          ? t('ownerVia.stuck', { name: agent.name })
          : t('ownerVia.explain', { name: agent.name, godName })}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <PixelButton variant="primary" size="md" onClick={messageMichael} disabled={!godId}>{t('ownerVia.message', { godName, name: agent.name })}</PixelButton>
      </div>
    </div>
  );
}
