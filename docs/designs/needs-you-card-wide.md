# A long Needs you card opens wide

Changed 2026-12-30 by [open-wide-everywhere.md](open-wide-everywhere.md): a wide card is centered with Needs you hidden, so the
indigo row and the folding column are gone, and emails and WhatsApp replies show two sides.

Owner, 2026-12-20, with a screenshot of Kelly's email draft on the Needs you board: "there are
situations where responses can be really long and the app can make use of ability to expand these
cards taking more app space like in other cases such as talk to michael area expand".

Status: design review complete, 2026-12-20 (`/plan-design-review`); engineering review complete, 2026-12-20 (`/plan-eng-review`, E1 to E7 below). Decisions D1, 1A, 2A, 3A
and 6A were made by the owner; the rest are mechanics decided under the owner's rule that plan
reviews settle small choices. Mockup (option A is the approved one):
[needs-you-card-wide-mockup.html](needs-you-card-wide-mockup.html).

## The problem

The Needs you column is 320 to 1200 px wide (420 by default, `SidebarSplitter.tsx:21`). Long
cards read through a slot that narrow: Kelly's reply to Brad is about 900 words, and its message
box stops growing at 320 px (`MailProposalCards.tsx:326`, `GrowingTextarea maxHeight={320}`) and
scrolls inside the card. The WhatsApp reply card does the same (`WhatsAppSuggestionCard.tsx:96`).
The owner reads and edits a long email a few lines at a time, with the buttons below it.

A person's panel and the 1:1 with Michael already open wide in the center of the window
(`WideButton`, `PanelChrome.tsx:80`; `wideCenter.ts`). The Needs you board and its cards are the
one place in the column that cannot.

## Reverses an earlier rule

`branding/DESIGN.md` §7.6, wide panel (design review 2026-10-16): "The Needs you board and Ask me
cards never go wide." The owner's request reverses this for one card at a time (D1). The board
itself still never goes wide. §7.6 changes with the build, and §7.8 gains the wide card (T6).

## What already exists (reuse, do not rebuild)

| Need | Reuse |
|---|---|
| The button, icon, labels, pressed state | `WideButton` (`PanelChrome.tsx:80`) with `on` and `onToggle`: `expand` / `minimize`, "Open wide" / "Back to the side", `aria-pressed`; the card passes its own state, never `panelWide` |
| The frame beside the column | the wide 1:1's frame: 12 px under the top bar and above the bottom edge, 24 px in from the start, ending 28 px before the column (`App.tsx`, `DOCK_CENTER_ID`) |
| The frame without a column | the wide panel's: 10% in from each side (used with 6A, when the column folds to its strip) |
| One thing in the center | `wideCenter.ts` rule 8A: what the owner opened last holds the center; the wide card is one store field that the 1:1 and panels yield to (E2), not a new `CenterClaim` value |
| Dimming and inert | `cth-wide-scrim` with `--cth-backdrop` over the office only; the stage goes `inert` (`App.tsx:342`); the column stays live, as beside the wide 1:1 |
| Reading type | `t-read` 14 / 22, text at most 720 px across (§4.2, §7.6) |
| Motion | `dur-slow` 320 ms transform, scrim fades in over 200 ms, reduced motion switches at once (§7.6) |
| Esc order | a field with text is left first, then back to the side (§7.6) |
| The column folded | the minimize strip (`NeedsYouRail`, `needs-you-minimize.md`) with the coral count |
| Files while wide | `fileShownPatch` / `fileClosedPatch` (`wideCenter.ts`) |
| Card fold, kept drafts | `AskCardFold.tsx`; cards stay mounted while hidden (§7.8) |

## Decisions

| ID | Decision | Status | Approval |
|---|---|---|---|
| D1 what goes wide | One card. Its own Open wide button moves just that card to the center, beside the Needs you column, which keeps every other ask in sight (D12 of `needs-you-empty-state.md`). Where the card was, the column shows one indigo row: "Open wide: {card title}" with Back to the side | approved | Owner chose "A. One card (recommended)" from the mockup, 2026-12-20 |
| 1A which cards | The button is on long kinds only, always, folded or open: email drafts (mail proposals), WhatsApp replies, Work style updates and Report cards. Never on short kinds: schedule requests, engine, update, case study and notice cards, plain questions, calendar and GitHub holds, job change, ontology and foundation cards. A folded card opens as it goes wide | approved | Owner chose "1A. Long kinds (recommended)", 2026-12-20 |
| 2A card leaves while wide | If the card leaves the board without the owner deciding it (Michael withdraws or replaces it, it is answered from the 1:1) and the owner has unsent edits, it stays in the center with its buttons disabled, one coral line ("{name} took this back" for a withdrawal, "Answered in your chat with {godName}" for an answer elsewhere), and Copy text and Close. With no edits it closes and a polite live region says why | approved | Owner chose "2A. Keep edits visible (recommended)", 2026-12-20 |
| 3A remembered | Never. A card goes wide only when the owner clicks; wide clears when the card is decided, folded or hidden. A new ask never takes the center by itself | approved | Owner chose "3A. Never remembered (recommended)", 2026-12-20 |
| 6A small windows | When the room beside the column (window width minus column width minus 52) is under 560 px, the column folds to its slim strip with the coral count while the card is wide, and the card takes the wide panel's frame (10% in). The column comes back at its width when the card returns. The strip is not the owner's minimize: it never sticks | approved | Owner chose "6A. Column shrinks to strip (recommended)", 2026-12-20 |
| M1 header | Wide header, left to right: avatar (22 px), title (`t-panel`), the department person chip, the time asked; Back to the side at the end. Nothing else | decided (mechanic) | Owner rule: plan reviews decide small choices |
| M2 order and scroll | From, To (more than two people fold to "{first} and N others" with Show all), Cc, their last email; Subject; Message; the sender's asks, then promises; files and people; the standing checkbox. The page scrolls as one: the message box grows with its text with no cap and no inner scroll. Only the header and the button row are pinned | decided (mechanic) | same |
| M3 buttons | The card's own buttons and labels, unchanged and in the same order, end aligned in the pinned row: Don't send, Ask for changes, Approve (Approve N for group mail). Ask for changes opens its note box above the pinned row. No footer hints | decided (mechanic) | same |
| M4 states | Success: the card goes back with the normal motion, shown answered where the indigo row was, and focus follows. Failure: `mailFailed` as a coral `role="alert"` line just above the pinned row; the card stays wide, text kept. Busy: buttons disabled, Back to the side still works | decided (mechanic) | same |
| M5 the board around it | A new ask lands folded and never moves or folds the wide card (the wide card counts as the board's open card, §7.8). Opening another card in the column is allowed. Opening a second card wide swaps them: the first goes back folded, its draft kept. A department pick never hides the wide card or its indigo row | decided (mechanic) | same |
| M6 leaving the board | Minimize is off while a card is wide (as E4 for panels). A person's panel, a view switch or a business switch sends the card back folded and mounted. A file tab follows `fileShownPatch`: the card goes to the side for now and returns when the file closes. The wide 1:1 and a wide panel follow rule 8A | decided (mechanic) | same |
| M7 keyboard and readers | Focus stays on the button, now Back to the side; Tab reaches the message next. The center is a labelled region ("{title}, open wide"), not modal: Tab goes through the card, then the column. The indigo row is one button that brings the card back and focuses it. Back to the side returns focus to the card's header in the column. Esc: a field with text is left first, then back to the side. Cmd or Ctrl+Enter never approves an email from the wide view | decided (mechanic) | same |
| M8 motion | The card moves from its place in the column to the center over 320 ms (transform only); the row it leaves keeps the card's height during the move, then eases to the indigo row's height, so the cards below do not jump. Reduced motion switches at once | decided (mechanic) | same |
| M9 direction and words | Positions use inline start and end, so in Arabic the column, the frame and the icons mirror. New strings interpolate the title and names (no possessives built in code); no dashes | decided (mechanic) | same |

## Interaction states

```
  FEATURE            | LOADING              | EMPTY            | ERROR                      | SUCCESS                    | PARTIAL
  -------------------|----------------------|------------------|----------------------------|----------------------------|---------------------------
  Open wide button   | n/a (instant)        | not on short     | n/a                        | aria-pressed, label flips  | folded card opens as it
                     |                      | kinds (1A)       |                            | to Back to the side        | goes wide
  Wide card          | busy: buttons off,   | n/a              | coral alert line above the | goes back, answered, focus | withdrawn or answered
                     | Back still works (M4)|                  | buttons, stays wide (M4)   | follows (M4)               | elsewhere: 2A
  Indigo row         | n/a                  | n/a              | n/a                        | one button, brings it back | n/a
  Column beside it   | new asks land folded | n/a              | n/a                        | count updates              | small window: strip (6A)
```

## Journey

```
  STEP | OWNER DOES                            | FEELS              | PLAN SPECIFIES?
  1    | Sees Kelly's long draft in the column | squeezed, wary     | Open wide on long kinds (1A)
  2    | Clicks Open wide                      | relief, room       | 320 ms move, focus on Back (M7, M8)
  3    | Reads and edits at 14/22, 720 px      | in control         | page scrolls as one (M2)
  4    | Glances right: other asks still there | calm, nothing lost | column live, indigo row (D1), strip (6A)
  5    | Approves                              | done               | goes back answered, focus follows (M4)
  6    | Next long card arrives                | undisturbed        | never opens wide by itself (3A)
```

## NOT in scope

- The whole board wide (option B): one card is enough and keeps the asks beside it.
- A side column for the sender's asks and promises at very wide windows (outside voice): the
  single 720 px reading column holds them; revisit if owners ask.
- A taller message box in the column (option C): the wide view replaces the need.
- Opening wide from the keyboard with a new shortcut: the button is reachable by Tab.

## TODOS.md updates

None: every finding was settled in this review; nothing is deferred.

## Implementation Tasks

Synthesized from the design review's decisions and the engineering review's findings (E1 to E7).
One running branch, one PR at ship; build in this order.

- [ ] **T1 (P1, human: ~1d / CC: ~1h)** Store and center rule: one wide card field
  - Surfaced by: D1, 3A, 6A, M6, E2, E7
  - Do: `wideCard: { key: string; asideForFile: boolean } | null` in the store, never saved. `dockCentered` and `panelCentered` take `cardWide` and yield while it is set (the claim stays `'dock' | 'column' | null`). Opening the 1:1 or setting it wide, setting panels wide, opening a person's panel, a view switch away from office and file, and a business switch clear it. A file tab sets `asideForFile` and closing the last file clears it, as `fileShownPatch` / `fileClosedPatch` do for the 1:1. A pure `cardStrip(windowWidth, columnWidth)` returns true when `windowWidth - columnWidth - 52 < 560`; it never touches `columnMinimized`. Minimize is off while a card is wide
  - Files: `src/renderer/src/store/store.ts`, `src/renderer/src/shell/wideCenter.ts`, `src/renderer/src/hooks/useCenter.ts`
  - Verify: new `test/wide-card.test.cjs` (rule table: claims, every clear, file aside and back, strip at 559 and 560 px); `test/wide-dock.test.cjs` and `test/wide-panel.test.cjs` pass unchanged
- [ ] **T2 (P1, human: ~1.5d / CC: ~1.5h)** The center host, the stable node, the indigo row
  - Surfaced by: D1, 6A, M7, M8, E1, E6, E7
  - Do: a card center host beside `DOCK_CENTER_ID` in `App.tsx` with the same frames (beside the column, or 10% in with the strip). A small hook gives each long card one DOM node it always portals into; the node sits in the card's slot in the column and moves to the host while wide (FLIP for the 320 ms move). The scrim leaves the column bright as for the wide 1:1, the stage goes inert, the column stays live. The host has its own Esc handler with the column's order. The indigo row in the slot is one button. A click on the strip sends the card back
  - Files: `src/renderer/src/App.tsx`, a new `src/renderer/src/shell/wideCard.tsx` (host and hook), `src/renderer/src/shell/NeedsYouRail.tsx`, `src/renderer/src/components/AskMeTab.tsx`
  - Verify: Electron screen test with a long mail card: typed edits survive going wide and back; column and indigo row show; Esc order; strip click
- [ ] **T3 (P1, human: ~1d / CC: ~1h)** The wide control on long kinds; the wide layout
  - Surfaced by: 1A, M1, M2, M3, E4, E5
  - Do: `FoldControl` gains an optional `wide` (`on`, `toggle`); only the board's `foldFor` sets it, for mail (WhatsApp included), Work style updates and Report rows. A card draws `WideButton` only when given it. One `wide` flag in each card switches to the M1 header, `t-read` type, no cap on `GrowingTextarea`, and a header and button row that are `position: sticky` in the host's scroll box
  - Files: `src/renderer/src/components/AskCardFold.tsx`, `MailProposalCards.tsx`, `WhatsAppSuggestionCard.tsx`, `WorkStyleUpdateCards.tsx`, `AskMeTab.tsx`
  - Verify: a rule test that only the four kinds get the control; the screen test checks no max height and Cmd+Enter in the wide body does not approve
- [ ] **T4 (P1, human: ~1d / CC: ~1.5h)** States while wide, including a card that leaves
  - Surfaced by: 2A, M4, M5, E3
  - Do: while a card is wide its list keeps rendering it from its last copy under the same key, marked gone, so its edits stay. A new read only `mailProposals:state` (id to final state or null, from `mailApprovals.get`) picks the line: cancelled, handed, split or a removed member give "{name} took this back"; approved, sent, declined or changes give "Answered in your chat with {godName}". Report rows read `isWithdrawn` / `isAnswered`; a Work style update that leaves uses the took back line. Each card knows whether it was edited; unedited, it closes and a polite live region says why. Failure line, busy, success return as M4; swap as M5
  - Files: `src/main/index.ts`, `src/preload/index.ts`, `src/preload/index.d.ts`, `MailProposalCards.tsx`, `WhatsAppSuggestionCard.tsx`, `WorkStyleUpdateCards.tsx`, `AskMeTab.tsx`
  - Verify: screen test with a stubbed list: a vanished card with edits shows Copy text and Close with the right line; without edits it closes; a failed send stays wide with the alert
- [ ] **T5 (P2, human: ~2h / CC: ~15min)** Strings
  - Surfaced by: M9, 2A (row label, region label, took back and answered elsewhere lines, Copy text, the live region line)
  - Files: `src/renderer/src/i18n/locales/en.json`
  - Verify: i18n tests (no dashes, no hard coded god name)
- [ ] **T6 (P2, human: ~1h / CC: ~10min)** Spec and features
  - Surfaced by: the reversal of §7.6
  - Files: `branding/DESIGN.md` (§7.6 line, §7.8 wide card), `docs/FEATURES.md`
  - Verify: read through

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
  +====================================================================+
  | System Audit         | branding/DESIGN.md present; UI: Needs you   |
  |                      | cards, the wide frame, the column           |
  | Step 0               | 2/10; all 7 passes                          |
  | Pass 1  (Info Arch)  | 3/10 → 9/10 after fixes                     |
  | Pass 2  (States)     | 2/10 → 9/10 after fixes                     |
  | Pass 3  (Journey)    | 4/10 → 9/10 after fixes                     |
  | Pass 4  (AI Slop)    | 8/10 → 9/10 after fixes                     |
  | Pass 5  (Design Sys) | 6/10 → 9/10 after fixes                     |
  | Pass 6  (Responsive) | 3/10 → 9/10 after fixes                     |
  | Pass 7  (Decisions)  | 5 resolved by the owner, 0 deferred         |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (4 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items proposed                            |
  | Approved Mockups     | 1 file, option A approved and updated       |
  | Decisions made       | 5 owner decisions, 9 mechanics              |
  | Decisions deferred   | 0                                           |
  | Overall design score | 2/10 → 9/10                                 |
  +====================================================================+
```

Outside voice: one independent Claude subagent (the owner chose no Codex). Its 12 findings are all
in the decisions above; its litmus NOs (brand, scannable, one job) were met by M1 and M3.

Unresolved decisions: none.

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|----------------|-------------|-----------|-------|
| A long card wide beside the board | /Users/moblizeit/Documents/GitHub/personal/dontbemichael/.claude/worktrees/ceo-review-mixed-topics-57ab9a/docs/designs/needs-you-card-wide-mockup.html (option A) | one card in the center, column beside it with the indigo row | HTML/CSS with the app tokens (owner rule: no image generator); updated after the review with M1 to M3 |

## Engineering review (2026-12-20)

Target: this plan, read against the code it names. Scope Challenge: scope accepted as-is. The
complexity gate tripped (about 15 files with the new lookup and tests); no feature cut was proposed,
since every part is an owner decision, and the structure is the original arrangement, chosen under
the owner's rule that code arrangement is never asked (2026-10-27). Pending remedies: none.

### Reality rows

```
REALITY: premise-table pass 11 claims, unverified=0 (src/renderer/src/components/SidebarSplitter.tsx:21 320..1200; src/renderer/src/components/MailProposalCards.tsx:326 and src/renderer/src/components/WhatsAppSuggestionCard.tsx:96 maxHeight 320; src/renderer/src/shell/PanelChrome.tsx:81 WideButton on/onToggle; src/renderer/src/App.tsx:342 inert; src/renderer/src/App.tsx:655 DOCK_CENTER_ID; src/renderer/src/shell/wideCenter.ts:14 claim; src/renderer/src/components/AskCardFold.tsx:11 hidden cards stay mounted; branding/DESIGN.md:636 never wide; src/main/index.ts:7811 waiting only)
REALITY: already-done pass origin/main has no commit since 2026-12-19 on src/renderer/src/shell/wideCenter.ts:1, src/renderer/src/components/AskCardFold.tsx:1, src/renderer/src/components/MailProposalCards.tsx:1 or src/renderer/src/App.tsx:1 (last wideCenter commit bcdf02046)
REALITY: surface-check finding mailProposals:list returns waiting proposals only (src/main/index.ts:7811); the final state lookup 2A needs does not exist yet (E3; mailApprovals.get at src/main/mailApprovals.ts:357 does)
REALITY: binding-decisions pass D1, 1A, 2A, 3A, 6A kept (docs/designs/needs-you-card-wide.md:50); T1's "CenterClaim gains 'card'" was a mechanic, replaced by E2 (src/renderer/src/shell/wideCenter.ts:28)
REALITY: numbers pass 320/420/1200 px [measured: src/renderer/src/components/SidebarSplitter.tsx:21]; 320 px cap [measured: src/renderer/src/components/MailProposalCards.tsx:326]; 900 words [estimated: owner's screenshot]; 560 and 52 px [estimated: design mechanic]; task efforts [estimated]
REALITY: deferred-asks pass the owner asked for long cards to expand like the 1:1 (docs/designs/needs-you-card-wide.md:3); nothing left out
REALITY: pr-count pass no ship-policy.json; one running branch, one PR at ship (owner rule; plan tasks at docs/designs/needs-you-card-wide.md:104)
```

### Decision ledger

Every row is a mechanic with one behavior already approved by the owner; each was decided under the
owner's rule that plan reviews settle small choices (2026-10-27). No question was asked.

| ID | Finding | Decision |
|---|---|---|
| E1 | [CRITICAL] (9/10) `MailProposalCards.tsx:89-124`: the mail card keeps about 14 edits in local `useState`. A portal used only while wide remounts the card and drops them. Restyling it in place as the wide panel does fails too: the column is a z-index 60 stacking context under the 190 scrim (`App.tsx:621`, `App.tsx:647`) and is `display: none` while the strip shows (`App.tsx:622`) | Each long card always renders through `createPortal` into one DOM node of its own; the node moves between the slot and the center host. Second shape considered: lift every card's edits into the store like `answerDrafts`; rejected, about 14 fields in three cards versus one small hook that hides where a card is drawn |
| E2 | [CRITICAL] (8/10) `wideCenter.ts:28-31`, `store.ts:1041`, `store.ts:1120-1126`: a `'card'` claim plus a card id must be kept in step, and opening the board sets the claim to `'column'`, after which today's `dockCentered` puts a wide 1:1 back in the center beside the wide card | One store field, `wideCard`; the 1:1 and panels yield while it is set; anything else that takes the center clears it (T1) |
| E3 | [CRITICAL] (9/10) `index.ts:7811`: the renderer gets waiting proposals only, so a withdrawn card vanishes, unmounts with its edits (`MailProposalCards.tsx:45-47`), and nothing says which 2A line applies | Keep rendering the wide card from its last copy under the same key; read its final state through a new read only lookup; map states to the two approved lines (T4) |
| E4 | [INFORMATIONAL] (8/10) `AskCardFold.tsx:14-20`: listing the four long kinds in each card would be a hand kept list | The wide control rides on `FoldControl`, set only by `foldFor` |
| E5 | [INFORMATIONAL] (7/10) `MailProposalCards.tsx:326`: the wide layout could fork the card | One `wide` flag; sticky header and buttons instead of three regions |
| E6 | [INFORMATIONAL] (8/10) `rightColumn.ts:35`: `columnEscAction` needs the target inside the column's DOM, so Esc in a portaled card would do nothing | The center host has its own Esc handler with the same order |
| E7 | [INFORMATIONAL] (7/10) `NeedsYouRail.tsx:20`: the plan does not say what a click on the strip does while a card is wide | It sends the card back, since the column returns exactly when the card does |

Approval readiness: PASS (E1 to E7 decided under the owner's standing rule of 2026-10-27; D1, 1A, 2A, 3A, 6A cite the owner's answers above).

### 1. Architecture

Findings E1, E2, E3, E7 (above). Design twice: E1 records both shapes and the pick. Red flags
screened on the pick: split ownership (E2 fixed: one field owns the wide card), hand kept list (E4
fixed), two ways to do one task (the 1:1 portals into its host permanently, the card moves its node;
both draw into hosts with one frame rule, kept in `App.tsx`). Security: the new lookup is read
only, takes a string id and returns a state word; no new outside send. Distribution: nothing new to
build or publish.

```
  owner clicks Open wide on card K
        |
        v
  store.wideCard = {K}  ---> clears on: 1:1 opened/wide, panel wide, person panel,
        |                    view switch, business switch; file tab = aside for now
        v
  App: dockCentered / panelCentered yield --> card host shown (frame beside column,
        |                                     or 10% in when cardStrip() is true)
        v
  K's node moves slot --> host (FLIP 320 ms)   slot shows the indigo row
        |
        +--> decided ----------> node back, card answered, wideCard = null
        +--> leaves the list --> keep last copy; lookup state; edited? 2A : close
        +--> Esc / Back / row --> node back, card open, focus its header
```

Dispositions: E1, E2, E3, E7 accepted (mechanics).

### 2. Code quality

Findings E4, E5, E6 (above). No shared code extraction beyond the one hook in E1, whose callers are
the three card components and the Report row. Dispositions: E4, E5, E6 accepted (mechanics).

### 3. Tests

Framework: `node --test` over `test/*.test.cjs`, Electron screen tests as `*.electron.test.cjs`.
Test plan artifact: `~/.gstack/projects/agentvivekkumar-dontbemichael/moblizeit-mit-review-pr-856-86d920-eng-review-test-plan-20261220-233736.md`.

```
CODE PATHS                                         USER FLOWS
[+] shell/wideCenter.ts                            [+] Open wide on a long mail card
  ├── dockCentered/panelCentered, card false         ├── [GAP] [→E2E] (browser) edits survive wide and back
  │   └── [★★★ TESTED] wide-dock, wide-panel        ├── [GAP] [→E2E] (browser) column live, indigo row
  ├── [GAP] yield while wideCard set                 └── [GAP] [→E2E] (browser) Esc order, strip click
  ├── [GAP] clears (1:1, panel, person, view, biz) [+] The card leaves while wide
  ├── [GAP] file aside and back                      ├── [GAP] [→E2E] (browser) edited: Copy text, right line
  └── [GAP] cardStrip at 559 / 560 px                └── [GAP] [→E2E] (browser) unedited: closes, live region
[+] AskCardFold foldFor                            [+] Error states
  └── [GAP] wide control on the four kinds only      ├── [GAP] [→E2E] (browser) failed send stays wide
[+] main mailProposals:state                         └── [GAP] [→E2E] (browser) Cmd+Enter never approves
  └── [GAP] states map to the two lines

COVERAGE: 1/14 paths tested today (the unchanged wide tables)
GAPS: 13, all planned in T1 to T4 (8 in one Electron screen test, 5 in rule tables)
```

Regression (iron rule): the wide 1:1 and wide panel rules must not change when no card is wide;
`test/wide-dock.test.cjs` and `test/wide-panel.test.cjs` run unchanged and get rows with a wide
card. Tests made obsolete: none. No prompt or LLM change, so no eval.

### 4. Performance

No issues found. One extra node per long card (a board holds tens at most); the move measures two
boxes once; the uncapped message box measures `scrollHeight` per keystroke as it does today.

### Failure modes

| Path | Realistic failure | Covered by | Owner sees |
|---|---|---|---|
| Move to the center | the card remounts and edits vanish | E1, screen test | nothing lost |
| Center state | a board action puts the wide 1:1 back beside the card | E2, rule table | one thing in the center |
| Card leaves while wide | edits vanish with the card | E3, screen test | 2A line, Copy text |
| State lookup fails | no state returned | E3: null maps to the took back line | a line, never silence |
| Window shrinks while wide | card squeezed beside the column | 6A, `cardStrip` table | strip with the count |
| Esc in the wide card | nothing happens | E6, screen test | back to the side |

Critical gaps: 0 (E1 and E3 would have been silent losses; both are now in the plan with tests).

### Parallelization

Sequential implementation, no parallelization opportunity: T1 feeds T2 to T4, which share
`AskMeTab.tsx` and the card files; T5 and T6 are minutes of work.

### NOT in scope (engineering)

- Lifting every card's edits into the store (E1's second shape): the stable node keeps them with less change.
- A general wide host for any column card: only the four long kinds need it (1A).

### Engineering review completion summary

- Step 0: Scope Challenge: scope accepted as-is
- Reality rows: 7/7 emitted (PLAN_REALITY recorded below), 0 unverified premises
- Architecture Review: 4 issues found (E1, E2, E3, E7)
- Code Quality Review: 3 issues found (E4, E5, E6)
- Test Review: diagram produced, 13 gaps identified, all planned
- Performance Review: 0 issues found
- NOT in scope: written
- What already exists: written (design review table, row on the center rule corrected)
- TODOS.md updates: None
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: DeepSeek V4 Pro through Codex, unavailable (timed out at the five-minute limit; no substitute reviewer, per the owner's rule)
- Parallelization: 1 lane, 0 parallel / 6 sequential
- Lake Score: N/A (no completeness question asked)

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | not run for this plan |
| Outside Review | `codex exec -p deepseek-review` (eng) | Independent 2nd opinion | 1 | unavailable | timed out at five minutes; design phase: Claude subagent, 12 findings folded in |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | issues_open | 20 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean | score: 2/10 → 9/10, 5 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | not run |

- **OUTSIDE COVERAGE:** design phase: native Claude subagent completed, Codex skipped by the owner's choice. Eng phase: DeepSeek V4 Pro through Codex unavailable (timeout); no native substitute.
- **VERDICT:** DESIGN CLEARED. ENG REVIEWED: every finding (E1 to E7) is decided and mapped to tasks T1 to T4; status is issues_open only because the findings are mapped work. Ready to implement.

NO UNRESOLVED DECISIONS
