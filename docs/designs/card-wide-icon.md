# Open wide icon on a Needs you card

Changed 2026-12-30 by [open-wide-everywhere.md](open-wide-everywhere.md): the button in the wide view is 32 px, as in every wide
header. The icon on the card is unchanged.

Owner, 2026-12-21: "the icon to expand the ask me card looks different and much bigger".
Follows [needs-you-card-wide.md](needs-you-card-wide.md). Mockup:
[card-wide-icon-mockup.html](card-wide-icon-mockup.html).

## What is wrong today

The card's Open wide control reuses the panel header's `WideButton`
(`src/renderer/src/shell/PanelChrome.tsx`), only shrunk to a 24 px box
(`AskCardFold.tsx` FoldHeader, and the Report card row in `AskMeTab.tsx`). Beside the
chevron it differs on every count:

| | Chevron | Open wide today |
|---|---|---|
| Glyph | 14 px, about 12 x 6 of its grid | 16 px, arrows corner to corner |
| Stroke | 2.2 on the 24 grid, about 1.3 px | 2.625 on the 24 grid, 1.75 px |
| Color | `ink-3` | `ink-2` |
| Box at rest | none | `card` fill, 1 px `line-2` inset border |
| Hover | `neutral-soft` fill, `ink` | none of its own |

So the pair reads as two kinds of control, and the expand icon looks about twice the
chevron's size. The panel's button suits a 32 px panel header, not a card header.

## Decision

| Item | Decision | Status |
|---|---|---|
| W1 Look of Open wide on a card | A. Twin of the chevron: a borderless 24 px hit area (the chevron's), `ink-3`, the chevron's hover (`neutral-soft` fill, `ink`), a 12 px `expand` glyph at the chevron's stroke weight (2.55 on the 24 grid, about 1.3 px). 12 px, not 14, because the arrows fill the grid edge to edge and would look larger than the chevron at the same size | approved, owner chose A, 2026-12-21 |
| W2 What stays | Its label and tooltip ("Open wide"), `aria-pressed`, `data-wide-button` (Esc and focus land on it), the keyboard focus ring, the click. The wide view's Back to the side button in the large centered header keeps the panel's boxed button, like the panel and 1:1 headers | follows from W1 |
| W3 Where | Every card that carries Open wide: the folded and open header (`FoldHeader`) and the Report card row (`AskMeTab.tsx`) | follows from W1 |

## Build

- A small card variant of the wide control next to the chevron, sharing the chevron's
  class for the hover, so the two stay in step; the panel's `WideButton` is unchanged.
- Test: the card header draws the quiet variant (no border, `ink-3`, 12 px glyph), the
  wide view header still draws `WideButton`, and the control keeps `data-wide-button`,
  its label and `aria-pressed`.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|---|---|---|---|---|---|
| Design Review | `/plan-design-review` | Icon size and style | 1 | CLEAN | 1 found, 1 decided (W1) |

- Rating: 3/10 before (the icon's look was never specified, so the panel's button was reused), 9/10 after (exact size, stroke, color, hover and scope set; not yet built).
- Passes: hierarchy (the icon outranked the chevron and the title's trailing controls), interaction states (hover and focus specified), consistency with DESIGN.md (chevron's tokens), accessibility (label, pressed state, 24 px target and focus ring kept). Responsive, empty and error states do not apply to a header icon.
- Mockups: HTML/CSS with the app's light tokens (owner rule); no generated images.
- Outside voices: none, a single icon.

**VERDICT:** Design cleared; ready to build.

NO UNRESOLVED DECISIONS
