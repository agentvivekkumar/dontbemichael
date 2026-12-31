/** Where each card stands on the KPIs page (docs/designs/role-kpis.md). */
import type { KpiCard } from '@shared/kpiCount';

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
