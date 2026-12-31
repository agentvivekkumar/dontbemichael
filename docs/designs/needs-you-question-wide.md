# A long question opens wide

Owner, 2026-12-30, with a screenshot of a question card from Nick (background text, a file, four
questions, each with answers to pick): "these really long ask me cards needs option to expand for
better readability".

Status: design review complete, 2026-12-30 (`/plan-design-review`). Built 2026-12-30 (T1 to T4), unreleased; a long question
answered only in the box opens as one page, since there is nothing to put on a second side. D1 and D2 were
decided by the owner; the rest are mechanics settled under the owner's rule that plan reviews
decide small choices. The header, the button and the frame follow
[open-wide-everywhere.md](open-wide-everywhere.md), which came right after; build the two together. Where they differ, that plan wins: a wide card is now
centered with Needs you hidden, so the indigo row and the folding column (6A) below no longer apply, and at
1440 px the sides are 340 and about 730 px. Mockup: [needs-you-question-wide-mockup.html](needs-you-question-wide-mockup.html), option B.

## The problem

A question card can only be read in the Needs you column, 420 px wide by default. The background
text, three questions with their answers and a Send button are taller than the window, a fourth
question is behind "Next question", and the background is out of view by the time the owner answers.

The app already opens a long card wide in the center (`needs-you-card-wide.md`, released in 0.6.9),
but decision 1A there gave the button to email and WhatsApp drafts, Work style updates and
Report cards only, "never on plain questions" (`longCard()` in `wideCenter.ts`, and `rowWide` in
`AskMeTab.tsx`). Question cards have grown since: options and several questions arrived in October,
and they are now the longest cards on the board.

One office's history, counts only: of 244 question cards, 70 asked two or more questions and 19
more had 600 letters of text or over. Together 89, a bit more than one in three.

## What already exists (reuse, do not rebuild)

| Need | Reuse |
|---|---|
| The button on the card header | `CardWideButton` (`AskCardFold.tsx`), the chevron's twin |
| Moving to the center and back, focus, Esc, the indigo row | `WideSlot` (`shell/wideCard.tsx`): the row already renders inside it and passes `wide` only for reports |
| The frame, the dimmed office, small windows | `CARD_CENTER_ID` and `cardStrip` (`App.tsx`, `wideCenter.ts`) |
| Going back once answered | `sendAnswer` already clears the wide card |
| Typed answers and picks surviving the move | they live in the store, and the card is one DOM node that moves |
| A card withdrawn with an answer started | `tookBack` and `WideGone` (`AskMeTab.tsx`) |
| Reading type, 14 / 22 | `.cth-askme-wide` (`global.css`) and the `wideOn` sizes in the row |
| Layout by the card's own width | a container query, as the Dictionary page does (`.cth-dict-book`) |

## Decisions

| ID | Decision | Status | Approval |
|---|---|---|---|
| D1 layout | Wide, a question card has two sides: what to read on the left, what to answer on the right, and one row at the bottom with the box and Send. The background stays in view while the owner answers | approved | Owner chose "B. Two sides (Recommended)" from the mockup, 2026-12-30 |
| D2 which cards | Only long questions carry the button: two or more questions, or 600 letters of question text or more. Replaces "never on plain questions" in 1A for these cards alone | approved | Owner chose "Only long ones (Recommended)", 2026-12-30 |
| Kept: 2A, 3A, 6A, D1 of `needs-you-card-wide.md` | A card taken back with an answer started stays with Copy text and Close; wide is never remembered and a new question never opens wide by itself; a small window folds the column to its strip; one card at a time | carried over | Owner, 2026-12-20 |
| M1 left side | The question text and its files, then the suspect reasons if any, then what the answer is holding up, then See full context | decided (mechanic) | Owner rule: plan reviews decide small choices |
| M2 right side | All the questions at once, no pages of three; or, for one question, its option rows. Question text at weight 600 so the eye finds each one. Answers, order and Recommended tags unchanged. This is an exception, for the wide view only, to three at a time (owner, 2026-11-19, about the narrow column) | shown in the approved mockup | Owner approved option B, which shows all four, 2026-12-30 |
| M3 bottom row | The box, the paperclip and Send, always in view, with the same words as today ("Send 2 of 4 to Nick"). A picked option's own request for words, attached files and any error show just above it. The box grows to 160 px, then scrolls | decided (mechanic) | same |
| M4 narrow | Under 720 px inside the card: one column, the way a long email is wide today | decided (mechanic) | same |
| M5 scrolling | Two sides: each scrolls by itself if it must; the header and the bottom row never move | decided (mechanic) | same |
| M6 length rule | Read from the card's content, never from its height on screen, so the button does not come and go as the column is resized. Option text does not count | decided (mechanic) | same |

## The screen

```
  +------------------------------------------------------------+   +-- Needs you (3) ------+
  | Title                                Nick IT  59m ago  [x] |   | [Open wide: Title    ] |
  +----------------------+-------------------------------------+   +------------------------+
  | READ (37%, 260-340)  | ANSWER (the rest)                   |   | Another question    v  |
  | question text        | 1  Question                         |   +------------------------+
  | file          Open   |    (answer) (answer) (Not yet)      |   | Another question    v  |
  | suspect reasons      |    [ Or your own answer           ] |   +------------------------+
  | N cards wait on this | 2  Question ...                     |
  | See full context     | 3  Question ...                     |
  +----------------------+-------------------------------------+
  | [ Anything else, or a question (optional) ]  clip  [ Send ]|
  +------------------------------------------------------------+
```

Seen first: the question in bold at the top left. Second: the numbered questions. Third: Send.

Sizes, all from `branding/DESIGN.md` tokens: text 14 / 22; answers 13 / 20, at least 32 px high,
7 px apart; 20 px between questions; 32 px between the sides with a 1 px `line` rule; the option
rows, chips, tags and boxes keep their colors in both themes. No new component, color or icon.

## Interaction states

```
  FEATURE        | LOADING           | EMPTY               | ERROR                     | SUCCESS                | PARTIAL
  ---------------|-------------------|---------------------|---------------------------|------------------------|------------------------
  Open wide      | n/a (instant)     | not on short ones   | n/a                       | card moves, 320 ms     | folded card opens wide
  Answers        | n/a               | nothing starts      | n/a                       | picked, indigo ring    | any may stay blank;
                 |                   | picked              |                           |                        | "Send 2 of 4 to Nick"
  Send           | "Sending", off;   | off until there is  | line above the row, card  | card goes back, shown  | file not copied: names
                 | Back still works  | an answer           | stays wide, answers kept  | answered in the column | it, answer waits
  Card withdrawn | n/a               | closes, reason read | n/a                       | n/a                    | answers kept: Copy
  while wide     |                   | aloud               |                           |                        | text and Close (2A)
  Office opening | read only, as in  | n/a                 | n/a                       | n/a                    | n/a
  or closing     | the column        |                     |                           |                        |
```

## Journey

```
  STEP | OWNER DOES                          | FEELS               | PLAN SPECIFIES?
  -----|-------------------------------------|---------------------|---------------------------
  1    | Sees a long question in the column  | squeezed            | the button is there (D2)
  2    | Opens it wide                       | room to think       | 320 ms move (kept)
  3    | Reads on the left                   | oriented            | text stays put (D1, M5)
  4    | Answers on the right                | in control          | every question in view (M2)
  5    | Checks a detail before the last one | no hunting          | it is still on the left (D1)
  6    | Sends                               | done                | Send always in view (M3)
  7    | A new question arrives              | undisturbed         | never opens by itself (3A)
```

## Keyboard, screen readers, small windows

- Tab goes header, left side, questions in order, the box, paperclip, Send, then the column. Cmd or
  Ctrl+Enter sends from any answer field, as today. Esc leaves a field with text first, then sends the card back.
- The two sides are labelled groups ("The question", "Your answers"). A side that scrolls can be
  reached and scrolled from the keyboard.
- Going wide from page two of the questions, focus stays on the header button; going back, the
  column shows the same page as before.
- At a 1440 px window the sides are 340 and about 550 px; at 1280 about 280 and 450; narrower
  windows get one column (M4), then the strip (6A). The app has no phone layout.
- In Arabic the sides swap, the rule between them too (inline start and end only).
- Contrast is the tokens' own. Reduced motion switches at once.

## Design rules check

App screen, so the app rules apply. Hard rejections: none. The card is not decoration: it is the
thing being answered. One job per side. Words on screen: none added except the two spoken labels.

## NOT in scope

- Company foundations and Dictionary cards: they have their own layouts and are short. The job change card is in the other plan (M8).
- Short questions: the button would only add noise (D2).
- Asking members to write shorter questions: a change to how members behave, and the owner asked for room to read.
- Changing the three at a time rule in the column (owner, 2026-11-19): it stays.
- Making the text larger in the column itself.

## TODOS.md updates

None: nothing is deferred.

## Implementation Tasks

Synthesized from this review's findings. One running branch; build in this order.

- [x] **T1 (P1, human: ~2h / CC: ~10min)** `wideCenter.ts` and `AskMeTab.tsx`: long questions get the button
  - Surfaced by: D2, M6
  - Do: a pure `longQuestion({ q, parts })` beside `longCard()` (two or more parts, or 600 letters of `q`), and `rowWide` for a report or a long plain question. The row is already in `WideSlot`
  - Files: `src/renderer/src/shell/wideCenter.ts`, `src/renderer/src/components/AskMeTab.tsx`
  - Verify: `test/wide-card.test.cjs`: 1 and 2 questions, 599 and 600 letters, and foundation and ontology cards still without it. Its line "a question row never gets it" changes to the new rule
- [x] **T2 (P1, human: ~1d / CC: ~30min)** The two sides and the bottom row
  - Surfaced by: D1, M1 to M5
  - Do: the wide body is a grid (read, answer, bottom row across both) inside a container query at 720 px; below it, today's one column with the row pinned. Today only a question with no options pins its row when wide (`foldActionsStyle`); options and several questions need it too. `PartLines` takes `all` to show every question and the larger sizes, without losing its page
  - Files: `src/renderer/src/components/AskMeTab.tsx`, `src/renderer/src/components/AskAnswerFields.tsx`, `src/renderer/src/design/global.css`
  - Verify: `test/ask-questions-paged.test.cjs` still passes for the column; a real window check at 1440, 1280 and 1120 px, light and dark, against the mockup
- [x] **T3 (P1, human: ~3h / CC: ~15min)** A long question that leaves while wide
  - Surfaced by: 2A carried over
  - Do: today the board drops a wide question as soon as it leaves the list. Keep it in the center when an answer was started (`tookBack`), with Copy text and Close; with nothing started, close it and read out why
  - Files: `src/renderer/src/components/AskMeTab.tsx`
  - Verify: the Electron window test for wide cards (`wide-card.electron.test`), with a question withdrawn both ways, picks only and typed text
- [x] **T4 (P2, human: ~1h / CC: ~5min)** Words and docs
  - Surfaced by: D2, the two group labels
  - Files: `src/renderer/src/i18n/locales/en.json`, `branding/DESIGN.md` (7.8, Wide card), `docs/FEATURES.md`, a line in `docs/designs/needs-you-card-wide.md` saying 1A changed
  - Verify: the i18n tests; no dashes in the new words

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW: COMPLETION SUMMARY                     |
  +====================================================================+
  | System Audit         | branding/DESIGN.md present; UI: one card    |
  | Step 0               | 2/10: a request and a screenshot; all passes|
  | Pass 1  (Info Arch)  | 2/10 to 9/10 after fixes                    |
  | Pass 2  (States)     | 3/10 to 9/10 after fixes                    |
  | Pass 3  (Journey)    | 4/10 to 9/10 after fixes                    |
  | Pass 4  (AI Slop)    | 8/10 to 9/10 after fixes                    |
  | Pass 5  (Design Sys) | 6/10 to 9/10 after fixes                    |
  | Pass 6  (Responsive) | 3/10 to 9/10 after fixes                    |
  | Pass 7  (Decisions)  | 2 resolved by the owner, 0 deferred         |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (5 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items proposed                            |
  | Approved Mockups     | 1 file, option B approved                   |
  | Decisions made       | 2 owner decisions, 6 mechanics              |
  | Decisions deferred   | 0                                           |
  | Overall design score | 2/10 to 9/10                                |
  +====================================================================+
```

Outside voices: not run. The request extends a design that had one on 2026-12-20.

Unresolved decisions: none.

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|----------------|-------------|-----------|-------|
| A long question wide beside the board | `docs/designs/needs-you-question-wide-mockup.html`, option B | read on the left, answer on the right | HTML/CSS with the app's tokens (owner rule: no image generator); also shows one long question and a narrow window |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | not run | n/a |
| Outside Review | none | Independent 2nd opinion | 0 | skipped | n/a |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run | n/a |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean | score: 2/10 to 9/10, 2 owner decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | n/a |

- **OUTSIDE COVERAGE:** design phase skipped, no outside provider ran.
- **VERDICT:** DESIGN CLEARED; eng review required.

NO UNRESOLVED DECISIONS
