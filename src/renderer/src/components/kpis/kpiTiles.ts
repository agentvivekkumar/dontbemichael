/** Where each card stands on the KPIs page, and whose page it is
 *  (docs/designs/role-kpis.md). */
import type { KpiCard, KpiSection } from '@shared/kpiCount';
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

/** Columns or a line: much taller than a list of a few rows. */
export const isTall = (c: KpiCard): boolean => ('columns' in c && !!c.columns) || (c.shape === 'level' && c.points.length > 0);

/** How many of the 12 columns each card takes. A chart has its own row, so no
 *  short card is stretched to its height; the others stand two in a row, and
 *  one left alone takes the whole row. A big number with no chart is the
 *  smaller of its pair. */
export function tileSpans(tall: readonly boolean[], leads: boolean): number[] {
  const out: number[] = [];
  const smallFirst = leads && !tall[0] ? 0 : 1;
  for (let i = 0, pair = 0; i < tall.length;) {
    if (tall[i] || i + 1 >= tall.length || tall[i + 1]) { out.push(12); i++; continue; }
    out.push(...(pair++ % 2 === smallFirst ? [5, 7] : [7, 5]));
    i += 2;
  }
  return out;
}
