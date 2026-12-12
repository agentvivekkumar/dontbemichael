/**
 * Open cards written before the description layout get it once
 * (docs/designs/card-description-layout.md D1, owner 2026-12-11): after the
 * update, Michael is asked once to rewrite each open card's description in the
 * layout, every fact, date and link kept. Done cards stay as they are.
 *
 * No electron / node imports: main calls it, tests load it directly.
 */

export const DESCRIPTION_RELAYOUT_SUBJECT = 'Card descriptions: new layout';

/** Shorter than this is a sentence or two: nothing to lay out. */
export const RELAYOUT_MIN_CHARS = 280;

/** At most this many cards in the one note; the rest keep their text until
 *  Michael next updates them. */
export const RELAYOUT_MAX_CARDS = 40;

export interface RelayoutCard { id: string; title: string }

/** The open cards whose description is still an old paragraph: not Done, long
 *  enough to need laying out, and with no Timeline yet. */
export function cardsToRelayout(ledger: unknown): RelayoutCard[] {
  const tasks = (ledger as { tasks?: unknown } | null)?.tasks;
  if (!Array.isArray(tasks)) return [];
  const out: RelayoutCard[] = [];
  for (const t of tasks) {
    if (!t || typeof t !== 'object') continue;
    const { id, title, status, description } = t as Record<string, unknown>;
    if (typeof id !== 'string' || !id || status === 'done' || typeof description !== 'string') continue;
    const d = description.trim();
    if (d.length < RELAYOUT_MIN_CHARS || /\*\*Timeline\*\*/i.test(d)) continue;
    // A title can come from outside mail: kept short in the app's note.
    out.push({ id, title: typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 120) : '' });
    if (out.length >= RELAYOUT_MAX_CARDS) break;
  }
  return out;
}

export function descriptionRelayoutBody(cards: RelayoutCard[]): string {
  return [
    'Card descriptions now have a layout (see your instructions on the card\'s "description"). These open cards still have the old paragraph:',
    '',
    ...cards.map((c) => `- ${c.id}${c.title ? `: ${c.title}` : ''}`),
    '',
    'Rewrite each one\'s "description" in the layout, in place in tasks.json. Keep every fact, date, name, figure and link it has, say each fact once, and turn any bare email: address into a link with words naming the email. Change nothing else on the cards. Do not reply to this message.'
  ].join('\n');
}
