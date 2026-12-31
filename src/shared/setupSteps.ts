/**
 * The steps setup walks (docs/designs/add-business-app-wide-steps.md).
 *
 *   no business set up yet      Business, Details, Team, Manager, Reliability, Ready
 *                               (no Ready on another engine: it signs in to Claude)
 *   the app is already set up   Business, Details, Team, Ready
 *
 * Manager ('orchestrator') and Reliability ('permissions') set things for the
 * whole app, so once it is set up they are not asked again: walking through
 * them moved every business to the starting engine and model (owner, 2026-12-23).
 */
export type SetupStep = 'business' | 'details' | 'team' | 'orchestrator' | 'permissions' | 'ready';

export function setupSteps(appSetUp: boolean, onClaude: boolean): readonly SetupStep[] {
  if (appSetUp) return ['business', 'details', 'team', 'ready'];
  const all: SetupStep[] = ['business', 'details', 'team', 'orchestrator', 'permissions', 'ready'];
  return onClaude ? all : all.slice(0, -1);
}

/** The first screen of a new computer: set up a business here, or join an
 *  office that runs on another one. Someone who joins gets everything from that
 *  office, so none of the steps are theirs (owner, 2026-12-29). Not for Add a
 *  business, and not while people can't join. */
export function firstScreen(o: { adding: boolean; people: boolean }): 'start' | 'business' {
  return o.people && !o.adding ? 'start' : 'business';
}

/** The step after this one; the last step stays. The folder step ('home')
 *  shows only when the suggested folder can't be used, as part of the team step. */
export function stepAfter(steps: readonly SetupStep[], s: SetupStep | 'home'): SetupStep {
  return steps[Math.min(steps.indexOf(s === 'home' ? 'team' : s) + 1, steps.length - 1)];
}

/** The step before this one; the first step stays. */
export function stepBefore(steps: readonly SetupStep[], s: SetupStep | 'home'): SetupStep {
  return s === 'home' ? 'team' : steps[Math.max(steps.indexOf(s) - 1, 0)];
}

/** Where a business left before the end of its setup goes on. Its team picks
 *  and folders are not kept, so anything past Details goes on at Team, which
 *  shows them again: straight on Ready it could not finish. One left before
 *  Details asked for the public email goes back there for it. */
export function draftStep(saved: string | undefined, detailsDone: boolean): SetupStep {
  if (!saved || saved === 'business' || saved === 'resume') return 'business';
  return saved === 'details' || !detailsDone ? 'details' : 'team';
}
