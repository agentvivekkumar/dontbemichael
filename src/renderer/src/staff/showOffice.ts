import type { OfficeAgent, OfficeView } from '@shared/officeDoor';
import type { OfficeDepartment } from '@shared/officeRoles';
import { setGodName } from '@/i18n';
import { refreshNeedsYou } from '@/shell/useNeedsYou';
import { employeeOffice, setEmployeeOffice } from '@/shell/employee';
import { useStore, type Agent } from '@/store/store';
import { officeChanged } from './bridge';

/** A job card of each department: where someone sits is read from one, and only
 *  the department's id comes over. */
const SEAT: Record<OfficeDepartment, string> = { 'front-desk': 'pam', support: 'kelly', sales: 'dwight', finance: 'oscar', marketing: 'ryan', people: 'toby', it: 'nick', operations: 'darryl', contracts: 'gabe', team: 'none' };

const blank = { accent: 'clay', project: '', tmuxTarget: '', cwd: '', action: '', progress: 0 };
const asMember = (a: OfficeAgent): Agent => ({
  ...blank, id: a.id, name: a.name, description: a.role, status: a.status, character: a.character, sourceCard: SEAT[a.dept as OfficeDepartment] ?? 'none'
}) as unknown as Agent;

/** What has arrived of the office so far: it shows once every part is there. */
let parts: Partial<OfficeView> = {};

/** What the office sent, put where its screens read it. Null: no office any more. */
export function showOffice(next: Partial<OfficeView> | null): void {
  parts = next ? { ...parts, ...next } : {};
  const { me, areas, agents, cards, needs, turns, jobs } = parts;
  const view = me && areas && agents && cards && needs && turns && jobs ? { me, areas, agents, cards, needs, turns, jobs } : null;
  if (!view && !employeeOffice().view) return;
  setEmployeeOffice({ view });
  if (view) {
    const michael = { ...blank, id: 'god', isGod: true, name: view.me.michael, description: '', status: view.me.michaelStatus, character: view.me.michaelLook } as unknown as Agent;
    setGodName(view.me.michael);
    useStore.setState({
      agents: [michael, ...view.agents.filter((a) => a.now !== 'away').map(asMember)],
      // Off the floor, as in the office itself; their cards still show who they are.
      restorableAgents: view.agents.filter((a) => a.now === 'away').map(asMember),
      godStatus: 'ready', launchLock: false, opening: { kind: 'over' }
    } as Partial<ReturnType<typeof useStore.getState>>);
  } else useStore.setState({ agents: [], restorableAgents: [], rightColumn: 'closed', fileTabs: [], activeFileTab: null, floorView: 'office', drafts: {} });
  officeChanged();
  refreshNeedsYou();
}
