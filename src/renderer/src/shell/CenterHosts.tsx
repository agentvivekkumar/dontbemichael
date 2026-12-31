import type { CSSProperties } from 'react';
import { CARD_CENTER_ID, DOCK_CENTER_ID, WIDE_FRAME, type Center } from './wideCenter';

/**
 * The center of the window while something is open wide
 * (docs/designs/open-wide-everywhere.md): the whole office dims under the top
 * bar, so the Needs you button stays bright, and a click on the dimming does
 * nothing. The conversation with Michael and a long card are drawn into these
 * two places, outside the office that goes out of reach; a person's panel is
 * the right column itself, moved into the same frame. The owner's app and an
 * employee's share it.
 */
export function CenterHosts({ center }: { center: Center }) {
  return (
    <>
      {center && <div aria-hidden className="cth-wide-scrim" style={{ position: 'absolute', inset: 0, zIndex: 190, background: 'var(--cth-backdrop)' }} />}
      <div id={DOCK_CENTER_ID} style={host(center === 'dock')} />
      <div id={CARD_CENTER_ID} style={host(center === 'card')} />
    </>
  );
}

const host = (on: boolean): CSSProperties => ({ ...WIDE_FRAME, display: on ? 'flex' : 'none', flexDirection: 'column', pointerEvents: 'none' });

/** How the right column sits: a wide panel takes the frame; while the
 *  conversation or a card holds the center the column is hidden but keeps its
 *  place, so the office never moves and nothing in it is lost. */
export function columnPlace(center: Center): CSSProperties {
  if (center === 'panel') return { ...WIDE_FRAME, width: 'auto', margin: 0, overflow: 'visible' };
  return center ? { visibility: 'hidden' } : {};
}
