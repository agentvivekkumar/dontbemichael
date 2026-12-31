# Open wide works the same everywhere

Owner, 2026-12-30, after approving [needs-you-question-wide.md](needs-you-question-wide.md): "do a design
review of other areas where we have this expand option and make everywhere consistent to have a
uniform user experience".

Status: design review complete, 2026-12-30 (`/plan-design-review`), D1 changed by the owner the same day:
Needs you is hidden while something is open wide. Built 2026-12-30 (W1 to W5), unreleased. D1 to D3 were decided by
the owner; the rest are mechanics settled under the owner's rule that plan reviews decide small choices.
Mockup: [open-wide-everywhere-mockup.html](open-wide-everywhere-mockup.html), "Proposed". Build this
together with the long question plan: they share the header, the frame and the two sides.

## The problem

Open wide was designed four times (a person's panel and Edit, 2026-10-16; the conversation with
Michael, 2026-10-17; Needs you cards, 2026-12-20; long questions, 2026-12-30). Each is good alone;
together they do not add up to one habit.

| | A person | Edit a person | Michael | A Needs you card |
|---|---|---|---|---|
| Where it goes | covers Needs you | covers Needs you | beside Needs you | beside Needs you |
| Remembered | yes, with Edit | yes, with a person | yes, on its own | never |
| Shows where it came from | no | no | no | indigo row |
| Button in the wide header | 32 px | 30 px | 32 px | 28 px |
| Close | boxed, 32 px | boxed, 30 px | no box | none, it is a card |
| Name or title | 15 px, 44 px photo | 15 px, 28 px photo | 13 px, 26 px photo | 14 px, 20 px photo |
| Small window | 10% in, always | 10% in, always | no rule | column folds to its strip |
| Esc | changes the memory | changes the memory | side for now | side |

## Decisions

| ID | Decision | Status | Approval |
|---|---|---|---|
| D1 place | Everything opens in the center: 10% in from each side, 12 px from top and bottom, the whole office dimmed, and Needs you hidden until the owner goes back. The coral button in the top bar stays bright with the count. This is the wide panel's frame of 2026-10-16 for all; it replaces the place beside the column of Michael's conversation (2026-10-17) and of the cards (D1 of 2026-12-20) | approved | Owner first chose "Beside Needs you", then: "needs you need not to be visible all the time. that can be hidden when cards are expanded", 2026-12-30 |
| D2 memory | One memory for people, Edit and Michael: they open the way the owner last left any of them. Cards always start in the column. Replaces Michael's own memory (2026-10-17); keeps 3A for cards (2026-12-20) | approved | Owner chose "One shared memory (Recommended)", 2026-12-30 |
| D3 two sides | An email or WhatsApp reply uses the two sides of a long question: about it on the left, the message on the right | approved | Owner chose "Two sides (Recommended)", 2026-12-30 |
| M1 header | One wide header: 28 px photo, name or title 15 px / 600, one quiet line (role and status, or person, department and time), then Edit if there is one, Back to the side, and close if it can be closed | decided (mechanic) | Owner rule: plan reviews decide small choices |
| M2 button | Boxed, 32 px, 16 px glyph in every wide header and in the panels and Michael's conversation at the side. On a card in the column it stays the chevron's small twin (owner, 2026-12-21) | decided (mechanic) | same |
| M3 where it came from | No indigo row any more: the column it sat in is hidden. Going back puts the card in its old place, open, with focus on it | decided (follows D1) | same |
| M4 one or two sides | Two sides when there is something to read and something to write: long question, email, WhatsApp, Edit. One column up to 720 px when it is one thing to read: a person, Michael, a Report, a Work style update, a job change | decided (mechanic) | same |
| M5 bottom row | What the owner does sits in one row that never scrolls away: buttons at the end, primary last, or the box and Send. Errors and a reason box show just above it. A person's panel has no such row | decided (mechanic) | same |
| M6 small windows | The same frame at every window size. The app's smallest window is 1280 px, so the two sides always fit (976 px inside); one column under 720 px stays only as a safety net. The rule that folds the column to its strip for a wide card (6A) is not needed any more | decided (follows D1) | same |
| M7 going back | The button brings it back, and for people, Edit and Michael that is what is remembered. The coral button in the top bar also brings it back and shows Needs you, for now only. Esc brings it back for now and changes no memory: text in a field first, then the side, then close where it could close before | decided (mechanic) | same |
| M8 job change card | Gets Open wide too: it lists the same exact lines as a Work style update, which has it | decided (mechanic) | same |

## The one screen

```
  Office  Tasks  Pulse                                              (3 need you)
  +----------------------------------------------------------------------------+
  |      +--------------------------------------------------------------+      |
  |      | (28) Name or title   quiet line      [Edit] [ side ] [ x ]   |      |
  |      +-----------------------+--------------------------------------+      |
  |      | READ                  | WRITE                                |      |
  | 10%  | 37%, 260 to 340 px    | the rest, text up to 720 px          |  10% |
  |      | (or one column, up to 720 px, centered)                      |      |
  |      +--------------------------------------------------------------+      |
  |      | what the owner does: box and Send, or buttons                |      |
  |      +--------------------------------------------------------------+      |
  +----------------------------------------------------------------------------+
```

What each one holds:

| Open wide | Left or only column | Right | Bottom row |
|---|---|---|---|
| A person, Michael's panel | tabs, then the tab; the Work tab's terminal fills the card | none | none |
| Edit | name, role, scheduled jobs, engine, delete (300 to 360 px, as today) | what they handle, work style, what should change | Close, or Cancel and Save |
| Michael | the conversation | none | the message box |
| Long question | question, files, what waits on it | the questions and answers | box and Send |
| Email, WhatsApp | from, to, copies, who is left out, the email it answers, what they asked, files, promises, the group's list | subject, message, the group preview, what is wrong with the message | Don't send, Ask for changes, Approve; the reason box above them |
| Report | the report | none | reply box and Got it, as today |
| Work style update, job change | the exact lines | none | its own buttons |

## Behavior the owner will notice

1. **Needs you steps away.** It is hidden while anything is open wide, and back as soon as the owner
   goes back, answers the card or presses the coral button. The column keeps its slot, so the office does not jump.
2. **Michael's conversation covers Needs you too.** Until now it never did, because a question there may be
   what the owner is asking Michael about (owner, 2026-10-17). Back to the side shows both again.
3. **Michael and people follow each other.** Leave Michael wide and Nick opens wide next.
4. **Something new arrives.** Only the number on the coral button changes. Nothing moves, and typed text stays.
5. **After the update** it starts wide if either old memory was wide, so nobody loses the choice.

## States

```
  STATE                     | WHAT THE OWNER SEES
  --------------------------|---------------------------------------------------------------
  Anything open wide        | centered card, whole office dimmed, no column, coral count in the top bar
  Card answered or sent     | it goes back, and Needs you shows the next one
  Coral button pressed      | card, person or Michael goes to the side for now, Needs you shows
  A file opened from it     | the file takes the center, the card waits at the side, returns after
  Closed while wide         | person or Michael closes; the memory stays wide for next time
  Unsaved Edit              | "Discard changes to {name}?" before anything replaces it
  Card taken back           | kept with Copy text and Close if the owner had typed (2A)
  Office closing or opening | read only, as in the column
  Tasks, Pulse              | the wide card is put away; people and Michael come back wide after
  Settings                  | a window over everything; what was open wide is still there after
```

## Journey

```
  STEP | OWNER DOES                     | FEELS        | PLAN SPECIFIES?
  -----|--------------------------------|--------------|------------------------------------
  1    | Clicks Open wide anywhere      | knows this   | same icon and words, same move (M2)
  2    | Looks at the card              | oriented     | same header and place (D1, M1)
  3    | Reads, then writes             | no hunting   | read left, write right (D3, M4)
  4    | Wonders what else is waiting   | in control   | count at the top, one click away (D1)
  5    | Acts                           | sure         | always the bottom row (M5)
  6    | Goes back                      | no surprise  | button or Esc, all the same (M7)
```

## Keyboard, screen readers

- Tab goes header, left, right, bottom row, then the top bar. The office and the hidden column are out of reach (inert).
- Every wide card is a named region ("{title}, open wide"); the two sides are labelled groups.
- Going wide keeps focus on the button. Going back by hand puts focus on the header it came from.
- Reduced motion switches at once. In Arabic the frame and the sides mirror.

## Design rules check

App screen, app rules: no hard rejections. No new color, icon or word on screen. One header and one
frame replace four, and the indigo row and the strip rule go, so this removes more than it adds.

## What already exists (reuse, do not rebuild)

| Need | Reuse |
|---|---|
| The centered frame | the wide panel's box in `App.tsx`, and the `10%` branch of `CARD_CENTER_ID` and `DOCK_CENTER_ID`; again in `staff/Office.tsx` |
| Who holds the center | `wideCenter.ts` (`dockCentered`, `panelCentered`, `cardCentered`) |
| Moving a card's one node to the center and back | `WideSlot` in `shell/wideCard.tsx`, without its indigo row |
| Asking before unsaved changes are lost | `store/leaveGuard.ts` |
| The two sides and bottom row | built for long questions (T2 of that plan) |

## NOT in scope

- Files, Tasks, Pulse, Dictionary and Settings: they are pages of their own.
- Task detail and the hire wizard: dialogs with a set size, no Open wide today.
- Foundation and dictionary cards: their own layouts, no Open wide today. Revisit if they get long.
- Short cards: the button would only add noise (owner, 2026-12-30).
- Remembering a card as wide, or any card opening wide by itself (3A).

## TODOS.md updates

None: nothing is deferred.

## Implementation Tasks

One running branch. Build W1 and W2 first, then the long question plan's T1 to T4 on top, then W3 to W5.

- [x] **W1 (P1, human: ~1d / CC: ~25min)** One frame and one memory
  - Surfaced by: D1, D2, M6, M7
  - Do: one frame constant and one scrim for panel, Michael and card, used by `App.tsx` and `staff/Office.tsx`; the column is hidden and inert (never unmounted) while any holds the center. Remove `cardStrip` and the indigo row. One stored choice replaces `cth.panelWide` and `cth.dockWide` (wide if either was). Esc on a panel becomes "side for now", like Michael's. The coral button sends a card or Michael to the side for now, and leaves a person through `attemptLeave` as today
  - Files: `shell/wideCenter.ts`, `store/store.ts`, `hooks/useCenter.ts`, `App.tsx`, `staff/Office.tsx`, `shell/wideCard.tsx`, `shell/NeedsYouRail.tsx`
  - Verify: `wide-panel`, `wide-dock`, `wide-card`, `needs-you-minimize` and `first-day` tests, with new cases: each old memory pair, Esc keeps the memory, unsaved Edit asked before the coral button leaves it, a card arriving while wide moves nothing and keeps typed text, the last card answered while wide. `wide-card.electron` expects the indigo row: that part changes to going back by the button
- [x] **W2 (P1, human: ~4h / CC: ~15min)** One header and one button size
  - Surfaced by: M1, M2
  - Do: a `WideHeader` in `PanelChrome.tsx` used by panels, Edit, Michael and cards; 32 px button and close everywhere in it
  - Files: `shell/PanelChrome.tsx`, `components/EditAgentModal.tsx`, `shell/Dialog.tsx`, `shell/MichaelDock.tsx`, `components/AskCardFold.tsx`, `components/AskMeTab.tsx`
  - Verify: real window pictures of all six against the mockup, light and dark; long names cut, never wrap the buttons
- [x] **W3 (P1, human: ~1d / CC: ~25min)** Email and WhatsApp on two sides
  - Surfaced by: D3, M4, M5
  - Do: group the card's parts into two wrappers that are always there, so nothing remounts and typed text survives the move; in the column the order stays as it is today
  - Files: `components/MailProposalCards.tsx`, `components/WhatsAppSuggestionCard.tsx`, `design/global.css`
  - Verify: `wide-card.electron` (edits survive every move, no key sends), a group email, a forward with files, a 40 line message, and that the column looks unchanged
- [x] **W4 (P2, human: ~2h / CC: ~10min)** Job change card opens wide
  - Surfaced by: M8
  - Files: `components/JobChangeAskCard.tsx`, `shell/wideCenter.ts`, `components/AskMeTab.tsx`
  - Verify: opening it wide while the change is being worked out does not start it again
- [x] **W5 (P2, human: ~2h / CC: ~10min)** Docs
  - Files: `branding/DESIGN.md` (one "Open wide" section that 7.6, 7.8 and 7.19 point to), `docs/FEATURES.md`, one line each in the earlier plans saying what changed
  - Verify: no dashes in new words; i18n tests

Check at the end: a real window at 1440 px and at the smallest, 1280 by 800, with every kind open in turn, plus the
employee app, then the full test run.

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW: COMPLETION SUMMARY                     |
  +====================================================================+
  | System Audit         | branding/DESIGN.md present; UI: 4 designs   |
  | Step 0               | 4/10: each works alone, no shared rule      |
  | Pass 1  (Info Arch)  | 4/10 to 9/10 after fixes                    |
  | Pass 2  (States)     | 5/10 to 9/10 after fixes                    |
  | Pass 3  (Journey)    | 4/10 to 9/10 after fixes                    |
  | Pass 4  (AI Slop)    | 9/10, no change                             |
  | Pass 5  (Design Sys) | 4/10 to 9/10 after fixes                    |
  | Pass 6  (Responsive) | 5/10 to 9/10 after fixes                    |
  | Pass 7  (Decisions)  | 3 resolved by the owner, 0 deferred         |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (5 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items proposed                            |
  | Approved Mockups     | 1 file, "Proposed" approved                 |
  | Decisions made       | 3 owner decisions, 8 mechanics              |
  | Decisions deferred   | 0                                           |
  | Overall design score | 4/10 to 9/10                                |
  +====================================================================+
```

Outside voices: not run. The request joins four designs the owner already approved.

Unresolved decisions: none.

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|----------------|-------------|-----------|-------|
| Everything open wide | `docs/designs/open-wide-everywhere-mockup.html`, "Proposed" | one place, one header, two sides where there is something to write | HTML/CSS with the app's tokens (owner rule: no image generator); the buttons switch between six cases |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | not run | n/a |
| Outside Review | none | Independent 2nd opinion | 0 | skipped | n/a |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run | n/a |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean | score: 4/10 to 9/10, 3 owner decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | n/a |

- **OUTSIDE COVERAGE:** design phase skipped, no outside provider ran.
- **VERDICT:** DESIGN CLEARED; eng review required.

NO UNRESOLVED DECISIONS
