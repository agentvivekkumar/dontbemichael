# Settings, People: who runs what

Status: built 2026-12-27, in releases since 0.7.8, step 1 of
[an office for several people](office-for-several-people.md).

The ask (owner, 2026-12-27): "it looks verbose with every area separated when each of it is managed by same person,
better to group by owner". The first build answered that with one grouped list. The owner on seeing it, the same day:
"still looks ugly from design perspective". Three directions were drawn (Teams, Desks, Access grid) and the owner
picked **Teams**, which is what this page describes.

## What was wrong

- Every area is its own box of three lines. An owner who runs three areas reads "Run by you" three times.
- The People list above says who runs what, and the Areas list says it again.
- Four areas fill a whole screen, so the list has to be scrolled to be read.
- The grouped list fixed those, and was still a plain table: no faces or department colors, a wide empty gap in the
  middle, an Edit button on every line, and a box inside a box.

## The design

No panel and no box. A row for each person, You first, with a hairline between rows. On the left the person, on the
right the areas they run as tiles in their department's color, with the agents' own pictures.

```
Who runs what (i)                          [Add a person]
People can't join from their own computers yet. ...

(Y) You      [Front desk]  [HR]    [IT]    [ + ]
             [Pam       ]  [Toby]  [Nick]
---------------------------------------------------------
(P) Priya    [Marketing]                             Edit
             [Kelly    ]
             (eye) Can view HR
---------------------------------------------------------
(A) Alex     (eye) Can view Marketing                Edit
```

What the eye meets first: the colored tiles. Second: whose they are. Third: the agents' names, in gray.

| Piece | Style |
|---|---|
| Heading | `groupName` with one info icon, and the "can't join yet" line in `hint` |
| Person | 142 px column: a 32 px circle with their initial, then the name 14 px 600 `ink`. You are `ink`, others `indigo-soft`, so people never look like agents, who wear their props |
| Area | A tile, at least 48 px high, `r-lg`, on the `wash` of its department's `family`. Up to three agent pictures at 32 px, the area 13 px 600, every agent's name in `hint`. The whole tile is the button |
| Can view | An eye and one `hint` line under the tiles |
| Edit | One quiet small button for each person. You have none |
| Add an area | A dashed + tile after yours. Areas fill in by themselves, so few owners need it |
| Form | On `bg`, `r-lg`, in the row it belongs to. Area ticks run in columns; ticks are indigo |

"Run by" and "Runs" are gone from the rows: the place says it.

### Dragging an area to someone

The owner drags a tile to another person's row, or back to their own.

- While it is dragged, the tile fades, every row that can take it gets a dashed outline, and the one under the pointer
  turns `indigo-soft`. The row it came from takes nothing.
- A drop saves at once, in one step (`withAreaMoved`). The new person runs the area, and whoever ran it before keeps
  nothing of it, not even a view.
- The row it landed in says what was given, "Now runs HR, with its files and mailboxes.", with **Undo**. Undo puts back
  who ran it, and the view the new person had. It stays until the next change.
- Tiles can't be dragged when there is nobody to drag to, or while a form is open.
- Dropping gives full control. Can view is still given in the person's form.

## States

| State | What the owner sees |
|---|---|
| Loading | Nothing until it is read (a few milliseconds from disk), as today |
| Only you | The "You" row with every area, and Add a person |
| No agents yet | "No agents yet. Areas fill in as you add them." in place of the rows. With agents but no areas, You and a tile that says Add an area |
| You run nothing | "You", then "Others run every area." in `hint`, and the Add an area tile |
| A person with no access left | "No access yet" where the tiles go |
| An area with no agents left | "No agents" where the agents go |
| A new agent for a shared area | A soft indigo line above the rows with its picture, Keep as mine and Add |
| Adding or editing | A person's form takes the place of their tiles, a new person's is a row at the top, and an area's opens under the tiles with its tile ringed. Until it closes the other buttons go, and the tiles are only pictures |
| Dropping an area fails | "Couldn't save. Nothing changed. Try again." above the rows, and the tile stays where it was |
| Save fails | The reason in the form, in `coral-text`. Nothing typed is lost |
| Closing Settings, or going to another section, with a changed form | It asks before what was typed is lost |
| The dialog's own Save with a form open | Saves that form too. If it is refused, nothing is saved and the form says why |

## The owner's way through it

| Step | They do | They should feel | What carries it |
|---|---|---|---|
| 1 | Open People | "I know this": their team is there | Areas already filled in, under You |
| 2 | Add a person | Sure of what they are giving | The plain summary in the form |
| 3 | Save | It worked | The tile moves from You to that person's row |
| 4 | Come back in a year | Can check at a glance | Every area once, in its own color, beside whoever runs it |

## Width, keyboard and screen readers

- Tiles wrap to the next line, and long names wrap at a space. This is a desktop window: there is no phone layout.
- Each row is a section named by its person. Its areas are a list, so a screen reader says how many there are.
- Every button says what it opens ("Edit HR, Toby" on a tile). Tab goes down the rows in reading order.
- After a form closes, focus goes back to the tile or button that opened it, or to Add a person when that one was removed.
- Color carries nothing on its own: every tile has its area's name.

## Decisions

| # | Decision | Who |
|---|---|---|
| 1 | One list grouped by person, no separate Areas panel | Owner, 2026-12-27 (over two lists) |
| 2 | Closing with a changed form asks first; the dialog's Save saves the open form | Taken as recommended under the owner's rule on small choices in reviews |
| 3 | Focus returns to the button that opened the form | The same rule |
| 4 | Teams: a row for each person with their areas as colored tiles. It replaces how decision 1 looked; the grouping stays | Owner, 2026-12-27 (over Desks and Access grid) |
| 5 | An area can be dragged to a person | Owner, 2026-12-27 |
| 6 | A drop saves at once with Undo, in place of asking first. Look at this again when people can join, since a slip would then show someone real work | Taken as recommended under the owner's rule on small choices |

## What already exists

`AgentAvatar`, the department `family` colors, `groupName`, `hint`, `PixelButton`, Settings' own unsaved changes question, and the
person and area forms, which keep their fields and words.

## Not in scope

- Dragging a single agent from one area to another. The area's form does it.
- Handing an area from one person straight to another by keyboard. It takes two edits: untick it for one, tick it for
  the other. If it is all the first person has, the form refuses, so give them another area or view first.
- Folding groups. At most a few people and about nine areas fit without it.
- Private areas. They get a mark on their tile when they are built.

## Implementation Tasks

- [x] **T1 (P1)**: `PeopleSettings.tsx`: one list grouped by person, "You" first; forms open in place
  - Surfaced by: pass 1 and pass 4 (stacked boxes, the same fact twice)
  - Verify: `test/people-settings.test.cjs`: each area once, under who runs it, and no "Run by"
- [x] **T2 (P2)**: one shared hairline list style, used here and in `AppConnections.tsx` (taken out again by T5, which has no list)
  - Surfaced by: pass 5
  - Verify: `test/field-style-guard.test.cjs`
- [x] **T3 (P2)**: `SettingsModal.tsx`: Close asks when a People form has changes; Save saves it
  - Surfaced by: pass 2
  - Verify: `test/settings-one-save.test.cjs` (Close and Esc are one handler) and the test page
- [x] **T4 (P2)**: focus returns to the opening button; groups and lists are named
  - Surfaced by: pass 6
  - Verify: the test page, by keyboard
- [x] **T5 (P1)**: Teams: rows with colored tiles in place of the list
  - Surfaced by: the owner, on seeing the list in the app
  - Verify: `test/people-settings.test.cjs`, and the test page in light, dark and narrow, with a long name
- [x] **T6 (P1)**: drag an area to a person, with Undo
  - Surfaced by: the owner
  - Verify: `test/office-people.test.cjs` (who may do what after a move and after Undo), and real mouse drags in the test page

## Approved Mockups

| Screen | Mockup | Direction |
|---|---|---|
| Settings, People | `people-settings-20261227/grouped-a-and-b.png` in the project's gstack designs folder | A, One list (left). Replaced the same day |
| Settings, People | `people-screen-20261227/variant-A.png` in the same folder | A, Teams. Drawn with the app's own styles |

## Design Review Completion Summary

| Pass | Before | After | What moved it |
|---|---|---|---|
| Step 0, first look | 5 | | Works, but reads as a stack of boxes |
| 1. What comes first | 5 | 9 | Grouped by person, each fact once |
| 2. States | 6 | 9 | A changed form is no longer dropped |
| 3. The way through | 7 | 9 | Giving an area shows it moving |
| 4. Generic look | 5 | 9 | Was "app UI made of stacked cards"; now one list |
| 5. Design system | 7 | 9 | Uses the list Connections already has |
| 6. Width and access | 6 | 9 | Focus return, named groups |
| 7. Decisions | | | 3 made, 0 deferred |
| **Overall (lowest pass)** | **5** | **9** | |

The scores are for the one list on paper, given before it was built. The owner still found it ugly, so the look scored too
high. Teams was picked by the owner from pictures and has not been scored.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | not run | |
| Outside Review | Codex | Independent 2nd opinion | 0 | skipped (owner rule: Codex only for the adversarial diff pass) | |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run | |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | CLEAR | score: 5/10 to 9/10, 3 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | |

- **OUTSIDE COVERAGE:** none. No outside voice was run.
- **VERDICT:** DESIGN CLEARED. Ready to build; it is one screen, with no change to who may see what.

NO UNRESOLVED DECISIONS
