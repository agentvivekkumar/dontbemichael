import { useTranslation } from 'react-i18next';
import { useStore } from '@/store/store';
import { departmentOf, roleOf } from '@/scene/studio/layout';
import { findMember } from './askMeFilter';

/**
 * A member's department beside their name (owner, 2026-12-25): the names come
 * from a TV show not every owner knows, so "Oscar" alone does not say who is
 * asking. One rule for Needs you and the Dictionary. A member in no department
 * shows their job title instead of "Team"; Michael, the owner and someone no
 * longer on the team show nothing.
 */
export function useMemberDept(): (id: unknown) => string | undefined {
  const { t } = useTranslation();
  const agents = useStore((s) => s.agents);
  const restorable = useStore((s) => s.restorableAgents);
  return (id) => {
    const m = findMember(id, agents, restorable);
    if (!m || m.isGod) return undefined;
    const d = departmentOf(m);
    return d === 'team' ? roleOf(m) || undefined : t(`studio.dept.${d}`);
  };
}

/** The department in gray after a name, or after a title that starts with one.
 *  `on`: on a colored chip or a picked row it takes that text's color, since
 *  gray is too faint there. */
export function DeptTag({ dept, on = false }: { dept?: string; on?: boolean }) {
  if (!dept) return null;
  return (
    <>
      <span className="cth-sr-only">,</span>{' '}
      <span dir="auto" data-dept="" style={{ fontSize: 11.5, fontWeight: 400, whiteSpace: 'nowrap', ...(on ? {} : { color: 'var(--cth-ink-3)' }) }}>{dept}</span>
    </>
  );
}
