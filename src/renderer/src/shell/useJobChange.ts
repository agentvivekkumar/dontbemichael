import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FIRST_TASK_EDITED_MAX } from '@shared/firstTask';
import { splitAgentRole } from '@shared/agentRole';
import { addedOverlaps, applyJob, jobBase, liveHandoffs, undoJob } from '@shared/jobChange';
import { connectorGranted, connectorOn, offeredConnectors, type ConnectorConfig } from '@shared/claudeConnectors';
import { effectiveWorkStyle } from '@shared/michaelWorkStyle';
import type { HarnessConfig } from '@/store/config';
import { useStore, type Agent } from '@/store/store';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { sendTypedFirstTask } from '@/shell/typedFirstTask';
import type { HomeChoice, ReviseOk, ReviseRun, Teammate } from '../components/JobChangeReview';

/**
 * One member's job change: the rewrite, the overlap check, Apply and Undo.
 * Edit agent and the job change card on Needs you both use it, so a job
 * changes one way wherever the owner does it (docs/designs/job-change-after-assignment.md,
 * owner D4, eng E5). It returns results; each screen keeps its own status line.
 */
export function useJobChange(agent: Agent) {
  const { t } = useTranslation();
  const updateAgent = useStore((s) => s.updateAgent);
  const godName = useResolvedGodName();
  const [config, setConfig] = useState<HarnessConfig | null>(null);
  useEffect(() => {
    void window.cth.getConfig().then(setConfig).catch(() => setConfig(null));
  }, []);
  const lead = !!(agent.isGod || agent.isAssistant);
  const business = { name: config?.businessName, city: config?.businessCity };
  const current = (): Agent => useStore.getState().agents.find((a) => a.id === agent.id) ?? agent;
  /** The teammates on the floor (never Michael or his assistant). */
  const teammates = () => useStore.getState().agents.filter((a) => a.id !== agent.id && !a.isGod && !a.isAssistant);
  /** A teammate's name now; undefined when they are not on the team. */
  const nameOf = (id: string): string | undefined => teammates().find((a) => a.id === id)?.name;

  /** "What should change?": main rewrites the job from this one change. With
   *  an explanation, the teammates the check named and the member's live
   *  handoffs go too, so the rewrite can write and take back handoffs
   *  (overlap split plan). An owner's change, never an app update (eng E1). */
  const run = ({ typed, extras, answers, explanation, teammates: named, requestId }: ReviseRun) => {
    const cur = current();
    const split = splitAgentRole(cur.description);
    const handoffList = lead ? [] : liveHandoffs(cur, teammates())
      .map((h) => ({ toId: h.toId, scope: h.scope, line: h.line, toTitle: splitAgentRole(h.to.description).role || undefined }));
    return window.cth.workStyleRevise({
      requestId,
      ctx: { name: cur.name, title: split.role || undefined, business, manager: godName },
      current: { instructions: effectiveWorkStyle(cur), handles: lead ? '' : split.roleDescription },
      changes: [typed, ...extras],
      answers,
      lead,
      ...(explanation && named?.length ? { explanation, teammates: named } : {}),
      ...(handoffList.length ? { handoffList } : {}),
      askHome: !lead
    });
  };

  /** The job as it was, checked once per job: an overlap it already had is
   *  teamwork the owner set up before, never charged to this change. */
  const beforeCheck = useRef<{ of: string; names: Promise<string[]> } | null>(null);
  /** New duties are checked against every teammate's, as a hire is (D6), in
   *  the check's change mode: work handed on between them is not an overlap.
   *  Only teammates the change adds are returned, and they never block Apply:
   *  the preview names them with a way to explain the split (owner, 2026-10-24). */
  const checkOverlap = async (ok: ReviseOk): Promise<{ names: string[]; why: string; suggestion?: string; teammates: Teammate[] } | null> => {
    const cur = current();
    const mailboxes = config?.mailboxes ?? [];
    const mates = teammates();
    const team = mates.map((a) => {
      const split = splitAgentRole(a.description);
      const email = config?.agentCapabilities?.[a.id]?.email;
      return { name: a.name, title: split.role, routing: split.roleDescription, workStyle: a.goal, mailbox: email?.enabled ? mailboxes.find((m) => m.id === email.mailboxes[0])?.address : undefined };
    });
    if (!team.length || !ok.handles) return null;
    const title = splitAgentRole(cur.description).role;
    const was = splitAgentRole(cur.description).roleDescription;
    const of = jobBase(cur);
    if (beforeCheck.current?.of !== of) {
      beforeCheck.current = {
        of,
        names: was.trim()
          ? window.cth.hireCheckDistinct({ name: cur.name, title, routing: was, workStyle: cur.goal }, team, undefined, 'change', 'before')
            .then((v) => v.overlapsWith).catch(() => [])
          : Promise.resolve([])
      };
    }
    const [v, before] = await Promise.all([
      window.cth.hireCheckDistinct({ name: cur.name, title, routing: ok.handles, workStyle: ok.instructions }, team, undefined, 'change', 'after'),
      beforeCheck.current.names
    ]);
    const added = addedOverlaps(v.overlapsWith, before);
    if (!added.length) return null;
    // Names are unique on the floor (a rename refuses a taken name).
    const named = added.flatMap((n) => {
      const a = mates.find((m) => m.name === n);
      return a ? [{ id: a.id, name: a.name, title: splitAgentRole(a.description).role || undefined }] : [];
    });
    return { names: added, why: v.why, suggestion: v.suggestion, teammates: named };
  };

  // QuickBooks's grant has a role default main knows (as on Access).
  const [readsBooks, setReadsBooks] = useState(false);
  useEffect(() => {
    let alive = true;
    void window.cth.quickbooksRoleDefaults?.().then((ids) => { if (alive) setReadsBooks(ids.includes(agent.id)); }).catch(() => {});
    return () => { alive = false; };
  }, [agent.id]);
  /** Where tracked numbers can live (design D5): the member's own folder,
   *  then every connector on the Claude account but a mailbox; switched off in Settings
   *  greyed, on but not given to this member flagged in the preview. */
  const homeChoices = (): HomeChoice[] => {
    const cfg = (config ?? {}) as ConnectorConfig;
    const tools = offeredConnectors(cfg.claudeConnectors?.list).map((c): HomeChoice => {
      const on = connectorOn(cfg, c.key);
      return { label: c.key, tool: c.key, off: !on, noAccess: on && !connectorGranted(cfg, agent.id, c.key, readsBooks) };
    });
    return [{ label: t('jobChange.homeFolder', { name: current().name }) }, ...tools];
  };

  /** Apply saves the job at once (DR3): the instructions, the plain words,
   *  "What X handles" and Michael's routing line, the change kept for Undo and
   *  a pack's next default. Refused when the job moved since the run began (A3).
   *  `sendOneTime`: one-time work goes to Michael as a card (Edit agent); the
   *  job change card sends none, Michael already handed it over (eng E3). */
  const apply = async (ok: ReviseOk, change: string, from: string, opts: { sendOneTime: boolean }): Promise<'applied' | 'moved' | 'failed'> => {
    const cur = current();
    if (jobBase(cur) !== from) return 'moved';
    const title = splitAgentRole(cur.description).role;
    const patch = applyJob(cur, ok, { title, change, now: new Date().toISOString() });
    // Michael routes work by the role in the office registry: it goes first,
    // and nothing saves if it can't (as a pack update does).
    if (patch.description !== cur.description) {
      const r = await window.cth.hivePatchAgentRole(agent.id, patch.description).catch(() => null);
      if (!r?.ok) return 'failed';
    }
    updateAgent(agent.id, patch);
    // One-time work is a card for Michael, never part of the job (finding 4).
    if (opts.sendOneTime && ok.oneTimeTask && !agent.isGod) {
      void sendTypedFirstTask(cur.sourceCard, agent.id, cur.name, { ask: ok.oneTimeTask.slice(0, FIRST_TASK_EDITED_MAX), role: title, existing: true });
    }
    return 'applied';
  };

  /** Undo: the job before the last change, at once, routing line too (DR7). */
  const undo = async (): Promise<'undone' | 'undoFailed' | 'none'> => {
    const cur = current();
    const patch = undoJob(cur, nameOf);
    if (!patch) return 'none';
    if (patch.description !== cur.description) {
      const r = await window.cth.hivePatchAgentRole(agent.id, patch.description).catch(() => null);
      if (!r?.ok) return 'undoFailed';
    }
    updateAgent(agent.id, patch);
    return 'undone';
  };

  return { lead, current, teammates, nameOf, run, checkOverlap, homeChoices, apply, undo, base: () => jobBase(current()) };
}
