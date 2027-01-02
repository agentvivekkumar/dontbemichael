/** Where each card stands on the KPIs page, and whose page it is
 *  (docs/designs/role-kpis.md). */
import { openFirst, type KpiCard, type KpiSection } from '@shared/kpiCount';
import { departmentOf, type DepartmentSource, type OfficeDepartment } from '@shared/officeRoles';

const ORDER: readonly OfficeDepartment[] = ['sales', 'marketing', 'finance', 'support', 'front-desk', 'people', 'it', 'operations', 'contracts', 'team'];
/** The departments with someone in them, each with its members. Everyone is in
 *  exactly one, whatever else they handle (owner, 2026-12-31). */
export function byDepartment<T extends DepartmentSource>(team: readonly T[]): Array<{ dept: OfficeDepartment; members: T[] }> {
  return ORDER.map((dept) => ({ dept, members: team.filter((a) => departmentOf(a) === dept) })).filter((d) => d.members.length > 0);
}
/** The department's own work first, then what else its members handle. */
export const ownFirst = (sections: readonly KpiSection[], dept: OfficeDepartment | null): KpiSection[] =>
  [...sections.filter((s) => s.work === dept), ...sections.filter((s) => s.work !== dept)];

/** The department a row of the company page opens: the one of that name when it
 *  keeps some of it, else the one whose member keeps the most. Null when nobody
 *  in a department does, such as what only Michael keeps. */
export function homeOf<T extends DepartmentSource & { id: string }>(s: KpiSection, depts: ReadonlyArray<{ dept: OfficeDepartment; members: T[] }>): OfficeDepartment | null {
  const keepers = s.row?.keepers ?? [], has = (d: { members: T[] }, id: string): boolean => d.members.some((a) => a.id === id);
  const own = depts.find((d) => d.dept === s.work && keepers.some((id) => has(d, id)));
  if (own) return own.dept;
  for (const id of keepers) { const d = depts.find((x) => has(x, id)); if (d) return d.dept; }
  return null;
}

/** Columns or a line: much taller than a list of a few rows. */
export const isTall = (c: KpiCard): boolean => ('columns' in c && !!c.columns) || !!c.vs?.pairs || (c.shape === 'level' && c.points.length > 0);
/** Only a sentence: it stands with the others under "Good to know". */
export const isSentence = (c: KpiCard): boolean => c.shape === 'time' || c.shape === 'latest';
/** With Compare a row has two bars; a number with only two stands on them. */
const rowsOf = (c: KpiCard): number => ('two' in c && c.two ? Math.ceil(c.two.length * 1.7) : 'old' in c && c.old && c.shape !== 'share' ? 4 + (c.shape === 'mood' ? c.rows.length : 0) : c.shape === 'total' && (c.vs?.whole !== undefined || (c.vs?.was !== undefined && !c.none)) ? 3 : c.shape === 'top' ? c.parts.length + 2 : c.shape === 'mood' ? c.rows.length + 2 : c.shape === 'outcome' ? 2 : 'rows' in c && Array.isArray(c.rows) ? c.rows.length : 0);

/** A last period's own cards, or those compared, and those about today: they stand apart, or what
 *  waits now would pass for what waited then. Nothing is left out. */
export const apartNow = (cards: readonly KpiCard[]): { own: KpiCard[]; now: KpiCard[] } => ({ own: cards.filter((c) => !c.now), now: cards.filter((c) => c.now) });

/** What stands in one place: a card, what was learned, or the sentences. */
export type Item = { is: 'card'; card: KpiCard; lead?: boolean } | { is: 'learned' } | { is: 'know' };
export type Tile = { is: 'cell'; span: number; items: Item[] } | { is: 'tips' };

/** How tall a chart is, in rows of a list with its title. */
const CHART = 9;
/** Where each card of one kind of work stands, on 12 columns: the main number
 *  beside what is open, then the charts two in a row, then the lists, then the
 *  small ones. Short cards stand under each other beside a tall one, so none is
 *  stretched far past what it holds; one left alone takes its row. Every card
 *  is on the page (owner, 2026-12-31). */
export function tilesOf(cards: readonly KpiCard[], learned = 0): Tile[] {
  const rest = cards.filter((c) => !isSentence(c)), told = cards.length - rest.length;
  const lead = rest[0] && (rest[0].shape === 'total' || rest[0].shape === 'running') ? rest[0] : undefined;
  const waits = openFirst(rest);
  type Sized = { item: Item; size: number };
  const sized = (c: KpiCard): Sized => ({ item: { is: 'card', card: c }, size: isTall(c) ? CHART : 2 + Math.max(1, rowsOf(c)) });
  const others = rest.filter((c) => c !== lead && c !== waits).map(sized);
  const tall = others.filter((x) => x.size === CHART), small = others.filter((x) => x.size <= 3);
  const lists = [...others.filter((x) => x.size > 3 && x.size !== CHART), ...(learned ? [{ item: { is: 'learned' } as Item, size: 2 + 2 * learned }] : [])].sort((a, b) => b.size - a.size);
  if (told) small.push({ item: { is: 'know' }, size: 2 + told });
  const out: Tile[] = [];
  const cell = (span: number, xs: Sized[]): void => { out.push({ is: 'cell', span, items: xs.map((x) => x.item) }); };
  /** A column as tall as `size`: `first`, or the longest list, then small ones while they fit. */
  const column = (size: number, first?: Sized): Sized[] => {
    const at = lists.findIndex((x) => x.size <= size), start = first ?? (at >= 0 ? lists.splice(at, 1)[0] : small.shift());
    const xs = start ? [start] : [];
    for (let sum = start?.size ?? 0; xs.length && small[0] && sum + small[0].size <= size + 1;) { sum += small[0].size; xs.push(small.shift()!); }
    return xs;
  };
  const beside = (x: Sized, wide: [number, number], first?: Sized): void => { const y = column(Math.max(x.size, 4), first); cell(y.length ? wide[0] : 12, [x]); if (y.length) cell(wide[1], y); };
  if (lead) {
    const x: Sized = { item: { is: 'card', card: lead, lead: true }, size: isTall(lead) ? CHART : 4 };
    const pair = !waits && !lists.length && isTall(lead) ? tall.shift() : undefined;
    if (pair) { cell(6, [x]); cell(6, [pair]); } else beside(x, isTall(lead) ? [7, 5] : [5, 7], waits && sized(waits));
  } else if (waits) beside(sized(waits), [6, 6]);
  while (tall.length > 1) { cell(6, [tall.shift()!]); cell(6, [tall.shift()!]); }
  if (tall.length) beside(tall.shift()!, [6, 6]);
  out.push({ is: 'tips' });
  while (lists.length) beside(lists.shift()!, [6, 6]);
  while (small.length) { const x = small.shift()!, y = small.shift(); cell(y ? 6 : 12, [x]); if (y) cell(6, [y]); }
  return out;
}
