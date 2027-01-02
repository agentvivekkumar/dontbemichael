/**
 * People and areas (docs/designs/office-for-several-people.md, step 1): who in
 * the business runs which agents, and whose work they can only view.
 *
 *  - An area is one job function: a name and the agents that do it. An agent is
 *    in at most one area. An area nobody runs is the owner's.
 *  - Areas start as the departments the app already shows (owner, 2026-12-27:
 *    "areas are already defined"), so the owner only adds people.
 *  - A person runs whole areas, and can be given Can view on others. Can view
 *    is task cards and files, read only (owner, 2026-12-27); never mail, an
 *    agent's own notes, a download, an approval or a change.
 *  - The owner is not in this list: they can do everything, everywhere.
 *
 * Pure, and it answers no unless a rule says yes. `personMay` is the one place
 * that decides; whatever lets a second person in must ask it for every request.
 * A department is a guess from words (officeRoles.ts), so it only fills in an
 * area nobody else can see. Once someone runs or views it, the owner says yes to
 * each agent that joins (`agentsToPlace`).
 */

export interface OfficeArea {
  id: string;
  name: string;
  /** Agent ids. */
  members: string[];
  /** Who runs it; absent means the owner. */
  personId?: string;
  /** The department it was filled in from, kept when the owner renames it. */
  dept?: string;
}

export interface OfficePerson {
  id: string;
  name: string;
  /** Area ids this person can view and does not run. */
  canView: string[];
}

export interface OfficePeople {
  areas: OfficeArea[];
  people: OfficePerson[];
  /** Agents the owner took out of an area: never put back by department. */
  mine: string[];
}

/** An agent with the department the app shows for it. */
export interface DepartmentAgent { id: string; dept: string; deptName: string }

export const NAME_MAX = 40;
export const AREAS_MAX = 30;
export const PEOPLE_MAX = 30;

export const emptyPeople = (): OfficePeople => ({ areas: [], people: [], mine: [] });

/** What Can view allows on an agent's work. `seeAgent`: its job, its access,
 *  its schedule and how much it did. `seeKpis`: the numbers of the work it
 *  handles, money included (owner, 2026-12-31: KPIs follow the job). */
export const VIEW_ACTIONS = ['seeCards', 'readFiles', 'seeAgent', 'seeKpis'] as const;
/** What only the person running the area may do as well. */
export const RUN_ACTIONS = ['downloadFiles', 'changeFiles', 'readMail', 'readMessages', 'readNotes', 'approve', 'giveWork', 'changeAgent'] as const;
export type AreaAction = (typeof VIEW_ACTIONS)[number] | (typeof RUN_ACTIONS)[number];

const isView = (a: string): boolean => (VIEW_ACTIONS as readonly string[]).includes(a);
const isRun = (a: string): boolean => (RUN_ACTIONS as readonly string[]).includes(a);

/** Whether this person may do this to this agent's work. An unknown person,
 *  agent or action, and an agent in no area, is a no. */
export function personMay(org: OfficePeople, personId: string, action: AreaAction, memberId: string): boolean {
  const person = org.people.find((p) => p.id === personId);
  const area = org.areas.find((a) => a.members.includes(memberId));
  if (!person || !area) return false;
  if (area.personId === person.id) return isView(action) || isRun(action);
  return isView(action) && person.canView.includes(area.id);
}

/** Someone who runs or can view an area asks Michael (owner, 2026-12-28). The
 *  answer is written only from what they may see. */
export function personMayMessageMichael(org: OfficePeople, personId: string): boolean {
  return areasRunBy(org, personId).length > 0 && org.people.some((p) => p.id === personId) || areasViewedBy(org, personId).length > 0;
}
/** Only someone who runs an area gives work; a viewer asks questions. */
export function personMayGiveWork(org: OfficePeople, personId: string): boolean {
  return org.people.some((p) => p.id === personId) && org.areas.some((a) => a.personId === personId);
}

export const areasRunBy = (org: OfficePeople, personId: string): OfficeArea[] => org.areas.filter((a) => a.personId === personId);
export const areasViewedBy = (org: OfficePeople, personId: string): OfficeArea[] => {
  const p = org.people.find((x) => x.id === personId);
  return p ? org.areas.filter((a) => a.personId !== personId && p.canView.includes(a.id)) : [];
};

const oneLine = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() : '');
const sameName = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)))] : []);

/** Whether anyone but the owner can see this area. */
const hasPeople = (org: OfficePeople, a: OfficeArea): boolean => !!a.personId || org.people.some((p) => p.canView.includes(a.id));
const areaFor = (org: OfficePeople, d: DepartmentAgent): OfficeArea | undefined =>
  org.areas.find((a) => a.dept === d.dept) ?? org.areas.find((a) => sameName(a.name, oneLine(d.deptName)));
const unplaced = (org: OfficePeople, team: DepartmentAgent[]): DepartmentAgent[] =>
  team.filter((d) => !org.mine.includes(d.id) && !org.areas.some((a) => a.members.includes(d.id)));

/** Put every agent in its department's area, making the area when it is new.
 *  Only areas nobody else can see: this must never show anyone more. */
export function withDepartments(org: OfficePeople, team: DepartmentAgent[], assignable: (memberId: string) => boolean, newId: () => string): OfficePeople {
  let next = org;
  for (const d of unplaced(org, team)) {
    const [dept] = ids([d.dept]);
    const name = oneLine(d.deptName);
    if (!dept || !name || !ids([d.id]).length || !assignable(d.id)) continue;
    const area = areaFor(next, d);
    if (area && hasPeople(next, area)) continue;
    if (area) next = { ...next, areas: next.areas.map((a) => (a === area ? { ...a, members: [...a.members, d.id] } : a)) };
    else if (next.areas.length < AREAS_MAX) next = { ...next, areas: [...next.areas, { id: newId(), name, members: [d.id], dept }] };
  }
  return next;
}

/** Agents whose department is an area someone else can see: the owner decides. */
export function agentsToPlace(org: OfficePeople, team: DepartmentAgent[]): Array<{ id: string; area: OfficeArea }> {
  return unplaced(org, team).flatMap((d) => { const area = areaFor(org, d); return area && hasPeople(org, area) ? [{ id: d.id, area }] : []; });
}

/** The owner keeps this agent out of every area. */
export function withMine(org: OfficePeople, memberId: string): PeopleResult {
  const [id] = ids([memberId]);
  if (!id) return no('badAgent');
  return { ok: true, org: { ...withoutMember(org, id), mine: [...org.mine.filter((m) => m !== id), id] } };
}

/** What the saved file says, with anything that breaks a rule dropped: an agent
 *  in two areas stays in the first, an area run by nobody known is the owner's. */
export function cleanPeople(raw: unknown): OfficePeople {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { areas?: unknown; people?: unknown; mine?: unknown };
  const out = emptyPeople();
  for (const p of Array.isArray(r.people) ? r.people as Array<Partial<OfficePerson> | null> : []) {
    const [id] = ids([p?.id]);
    const name = oneLine(p?.name);
    if (!id || !name || out.people.some((x) => x.id === id)) continue;
    out.people.push({ id, name, canView: ids(p?.canView) });
  }
  const placed = new Set<string>();
  for (const a of Array.isArray(r.areas) ? r.areas as Array<Partial<OfficeArea> | null> : []) {
    const [id] = ids([a?.id]);
    const name = oneLine(a?.name);
    if (!id || !name || out.areas.some((x) => x.id === id)) continue;
    const members = ids(a?.members).filter((m) => !placed.has(m));
    members.forEach((m) => placed.add(m));
    const personId = out.people.find((p) => p.id === a?.personId)?.id;
    const [dept] = ids([a?.dept]);
    out.areas.push({ id, name, members, ...(personId ? { personId } : {}), ...(dept ? { dept } : {}) });
  }
  out.mine = ids(r.mine).filter((m) => !placed.has(m));
  return tidyViews(out);
}

/** Can view keeps only areas that exist and that the person does not run. */
function tidyViews(org: OfficePeople): OfficePeople {
  return { ...org, people: org.people.map((p) => ({ ...p, canView: p.canView.filter((id) => org.areas.some((a) => a.id === id && a.personId !== p.id)) })) };
}

export type PeopleProblem = 'name' | 'nameTaken' | 'noAgents' | 'badAgent' | 'nothing' | 'badArea' | 'areaTaken' | 'gone' | 'full';
export type PeopleResult = { ok: true; org: OfficePeople } | { ok: false; problem: PeopleProblem };
const no = (problem: PeopleProblem): PeopleResult => ({ ok: false, problem });

export interface AreaInput { id?: string; name: string; members: string[] }
export interface PersonInput { id?: string; name: string; runs: string[]; canView: string[] }

/** Add an area, or change the one with this id. `assignable` is the app's own
 *  list: never Michael or Research, who serve everyone. An agent picked from
 *  another area moves here; an area left with no agents and nobody in it goes. */
export function withArea(org: OfficePeople, input: AreaInput, assignable: (memberId: string) => boolean, newId: () => string): PeopleResult {
  const old = input.id ? org.areas.find((a) => a.id === input.id) : undefined;
  if (input.id && !old) return no('gone');
  if (!old && org.areas.length >= AREAS_MAX) return no('full');
  const name = oneLine(input.name);
  if (!name) return no('name');
  if (org.areas.some((a) => a !== old && sameName(a.name, name))) return no('nameTaken');
  const members = ids(input.members);
  if (!members.length) return no('noAgents');
  if (!members.every(assignable)) return no('badAgent');
  const next: OfficeArea = { ...old, id: old?.id ?? newId(), name, members };
  const others = org.areas.map((a) => (a === old ? next : { ...a, members: a.members.filter((m) => !members.includes(m)) }));
  const areas = (old ? others : [...others, next]).filter((a) => a.members.length > 0 || hasPeople(org, a));
  const mine = [...org.mine, ...(old?.members ?? [])].filter((m, i, all) => !members.includes(m) && all.indexOf(m) === i);
  return { ok: true, org: { ...org, areas, mine } };
}

/** The area goes; its agents stay in the office and are the owner's again. */
export function withoutArea(org: OfficePeople, id: string): PeopleResult {
  const area = org.areas.find((a) => a.id === id);
  if (!area) return no('gone');
  return { ok: true, org: tidyViews({ ...org, areas: org.areas.filter((a) => a !== area), mine: [...org.mine, ...area.members] }) };
}

/** Add a person, or change the one with this id: what they run and can view. */
export function withPerson(org: OfficePeople, input: PersonInput, newId: () => string): PeopleResult {
  const old = input.id ? org.people.find((p) => p.id === input.id) : undefined;
  if (input.id && !old) return no('gone');
  if (!old && org.people.length >= PEOPLE_MAX) return no('full');
  const name = oneLine(input.name);
  if (!name) return no('name');
  if (org.people.some((p) => p !== old && sameName(p.name, name))) return no('nameTaken');
  const runs = ids(input.runs);
  const canView = ids(input.canView).filter((a) => !runs.includes(a));
  if (!runs.length && !canView.length) return no('nothing');
  if (![...runs, ...canView].every((id) => org.areas.some((a) => a.id === id))) return no('badArea');
  if (org.areas.some((a) => runs.includes(a.id) && a.personId && a.personId !== old?.id)) return no('areaTaken');
  const person: OfficePerson = { id: old?.id ?? newId(), name, canView };
  const areas = org.areas.map((a): OfficeArea => {
    if (runs.includes(a.id)) return { ...a, personId: person.id };
    if (a.personId !== person.id) return a;
    const { personId: _gone, ...owners } = a;
    return owners;
  });
  return { ok: true, org: tidyViews({ ...org, areas, people: old ? org.people.map((p) => (p === old ? person : p)) : [...org.people, person] }) };
}

/** Hand an area to `to`, or back to the owner when absent. `view` is someone who
 *  can view it afterwards: what Undo gives back to a viewer who was handed it. */
export interface AreaMove { id: string; to?: string; view?: string }

/** One area changes hands. Whoever ran it before keeps nothing of it. */
export function withAreaMoved(org: OfficePeople, { id, to, view }: AreaMove): PeopleResult {
  if (!org.areas.some((a) => a.id === id)) return no('gone');
  if (to && !org.people.some((p) => p.id === to)) return no('gone');
  const areas = org.areas.map((a): OfficeArea => {
    if (a.id !== id) return a;
    const { personId: _was, ...rest } = a;
    return to ? { ...rest, personId: to } : rest;
  });
  const people = org.people.map((p) => (p.id === view && !p.canView.includes(id) ? { ...p, canView: [...p.canView, id] } : p));
  return { ok: true, org: tidyViews({ ...org, areas, people }) };
}

/** The person goes; the areas they ran are the owner's again. */
export function withoutPerson(org: OfficePeople, id: string): PeopleResult {
  if (!org.people.some((p) => p.id === id)) return no('gone');
  return { ok: true, org: cleanPeople({ ...org, people: org.people.filter((p) => p.id !== id) }) };
}

/** An agent was deleted: a later hire can get the same id, and must not start
 *  in this area with someone already allowed to see its work. */
export function withoutMember(org: OfficePeople, memberId: string): OfficePeople {
  return { ...org, mine: org.mine.filter((m) => m !== memberId), areas: org.areas.map((a) => (a.members.includes(memberId) ? { ...a, members: a.members.filter((m) => m !== memberId) } : a)) };
}
