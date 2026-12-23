# A new office shows its owner what to do first

Status: CEO review in progress, 2026-12-23
Branch: mit/review-pr-878-f3dc63
Follows: [first-launch-setup.md](first-launch-setup.md) (R2, R4, R8 to R10), [needs-you-empty-state.md](needs-you-empty-state.md) (D1, D2, D4)

## Problem (owner, 2026-12-23)

"i added a new business to an existing office and it opened like this. the reports by default is collapsed and there is
nothing else to give any clue as what to do."

The screenshot: an empty floor with Michael's office, the bottom bar, and a quiet "Reports: 1" at the top right.

## What happens today (evidence)

| # | Premise | Receipt | Verdict |
|---|---|---|---|
| P1 | The first day did start for this added business, as for a first setup | its `firstDay` record: started, `card-end`, `tour-done` | verified |
| P2 | With no team, the setup card is gone 3.5 s after the office opens | telemetry `first-day` rows, 1409 and 3513 ms | measured |
| P3 | The tour's last step, "Needs you", can't show while the column is closed and nothing waits: the quiet label has no id, so there is nothing to point at, and after 8 s the step is skipped and the tour is recorded as done | `src/renderer/src/components/FirstDayTour.tsx` `anchorFor`, `MISSING_SKIP_MS`; `src/renderer/src/shell/TopBar.tsx` quiet states | verified in code; the times fit (done 21.6 s after the card) |
| P4 | "Reports: N" has no id either, so the step's words for Michael's note can't show from it | `src/renderer/src/shell/TopBar.tsx` | verified |
| P5 | Michael's note came about 2 s after the tour ended, and it says the right thing: no team yet, add the first member, two suggestions as links | the office's `first-minute` card, 19:20:07 UTC; tour done 19:20:05 | measured |
| P6 | A report never opens the column, only something that waits on the owner does | `src/renderer/src/App.tsx` `locked`; needs-you-empty-state.md D1 | verified |
| P7 | "Your office is empty" can't show once Michael is in: it counts him | `src/renderer/src/App.tsx` `agentCount === 0` | verified |
| P8 | The 6 Dec plan expected that card for an office with no team | first-launch-setup.md Section 4 ("then the empty office card") | verified |

unverified=0

It is not about adding a business: a first setup with no team opens the same way, and P3 affects every new office where
nothing waits yet when the tour gets to its last step.

## Mode

HOLD SCOPE: fix what a new office shows when it opens. No new setup steps.

## Decision ledger

| Row | Decision | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| NEW-1 | What a new office shows once it has opened | Column closed; the tour's last step skipped; no card on an empty floor | Needs you opens when setup ends and Michael's note lands in it; with no team, a floor card with Hire stays until someone joins | approved | Owner, D1, 2026-12-23: "Open panel and floor card" |

## Answered: NEW-1 (D1 = A, 2026-12-23)

| Commitment | Current | A | B | C |
|---|---|---|---|---|
| Needs you opens when setup ends, and Michael's note lands in it | no | yes | yes | no |
| The tour's last step always shows | no | yes | yes | yes |
| A card on the floor while there is no team, until someone joins | no | yes | no | no |
| Offices already set up | as today | the floor card only, when they have no team | as today | as today |

## What gets built

| # | Mechanic | Why |
|---|---|---|
| M1 | When the tour is on (setup card ended, tour not) and the column is closed, it opens on Needs you, without taking the focus. Once per launch, on that change. Every new office, with or without a team | The tour's last step and Michael's note both live there. A quit mid tour opens it again with the tour |
| M2 | A session flag, `firstLook`, set by M1. While it is on, a click outside the column does not close it. It ends when the owner closes the column, or once a report has been there and nothing is left. An ask answered first does not end it: the note is still coming. Not saved: a restart after the tour behaves as today | The tour asks the owner to click the message box, and that click would close the column |
| M3 | While `firstLook` is on and the board is empty, it says "Michael is writing your first note." instead of "All clear." and its tip. After 3 minutes with no note, also when the board never loads, it says All clear as today, and M2 ends | The note took about 25 seconds; "All clear" would be wrong until then, and waiting forever would be worse |
| M4 | The quiet pills ("Reports: N", "Nothing needs you") get the pill's id, so the tour's last step always has something to point at, also when the owner closed the column first | P3, P4 |
| M5 | A last step that still has nothing to point at ends the tour as skipped, not done | The record said done for a step nobody saw |
| M6 | The floor card shows when nobody but Michael is on the floor, and no member is archived, waiting to be brought back, or failed to start, setup is over, the tour is not at its message box step (its bubble sits where the card does), the office is not opening or closing, and Michael is not starting or failed. Research counts as a member | An office whose members are only away is not empty; one card on the floor at a time |
| M7 | The card sits low on the floor, above the bottom bar, centered in the part of the floor the column leaves free, so Michael's office stays in view and clickable. Words: "Your office is empty", "Add your first team member to get started.", button "Hire", which opens Add agent as today | Today's card is centered, which would cover him |
| M8 | The rule for M6 and the end of M2 are small pure functions in `src/renderer/src/shell/firstDay.ts` | Testable without a window |

Offices already set up: only M4 and M6 reach them. One with no team shows the floor card from the next start.

```text
setup ends ─► firstDay started ─► setup card ─► card-end ─┬─► Michael is asked for the note
                                                          │        │ about 25 s
                                                          ▼        ▼
                                            tour on ─► column opens (M1, firstLook)
                                                          │  empty: "Michael is writing your first note." (M3)
                                                          │  note:  "Your first minute"
                                                          │  3 min, no note: All clear, firstLook ends
                                                          ▼
                              talk step ─► needs step, points at the column (M4: or the pill)
                                                          ▼
                              owner closes it, or reads the note and nothing is left ─► as today

no team, setup over ─► floor card ─► someone joins ─► gone
```

## Behavior for the team

None. Michael gets the same request at the same moment.

## Review sections

1. **Architecture:** renderer only. One effect in `App.tsx`, one session flag in the store, two pure rules. No new IPC, no
   new saved state. Rollback: revert the commit.
2. **Error and rescue:**

| Codepath | What can go wrong | Handled | Owner sees |
|---|---|---|---|
| Michael's note | The request is not sent, or he never writes it | M3, 3 minutes | All clear; the floor card still says what to do |
| Michael stopped or failed | No note can come | the board's own stopped line; M6 hides the card for his | MichaelStopped with Start again |
| Tour's last step | Column closed by the owner during the tour | M4 | The step points at the pill |
| Hire | Add agent is cancelled | the card stays | The card |

3. **Security:** no new input, no new data. No findings.
4. **Interaction edge cases:**

| Interaction | Edge case | Handled how |
|---|---|---|
| Message box clicked in the talk step | Would close the column | M2 |
| Owner closes the column at once | It must not open again | M1 runs on the change only |
| An ask arrives first | The board shows it; the column locks as today | `locked` |
| Tasks or Pulse open when setup ends | The column is hidden there and shows on return | `columnView` |
| A person's panel open | Not taken over | M1 opens only from closed |
| Two businesses, switch | A new window state per business; each has its own record | `firstDay` is per office |
| Last member archived later | They can come back, so no card | M6 |
| Small window with the column open | The card is 340 px wide and must fit what is left | look at 1000 by 700 |

5. **Code quality:** the existing empty card is reused and moved; its old condition goes. No duplicate.
6. **Tests:**

| Behavior | Test | Wrong result it rejects |
|---|---|---|
| M6 | unit, each condition | Michael counted as a team; a card over a stopped Michael; a card with members archived |
| M2, M3 | unit on the pure rule with a clock | closes on the message box click; waits forever; All clear before the note |
| M1 | source pin: opens from closed, claim false, on the change | opens again after the owner closed it |
| M4, M5 | render of the two quiet pills; the tour's end | the step is skipped; recorded as done |
| Words | en.json, no dashes | |
| The screen | the page builder with a made up office: no team, with and without the note, tour on, 1000 by 700 | overlap with Michael, the bar or the column |

7. **Performance:** nothing measurable. 8. **Observability:** the `first-day` rows now tell skipped from done.
9. **Rollout:** no migration, no flag. 10. **Trajectory:** reversible, 5 of 5.
11. **Design:** first Michael's office and the card, then the panel, then the bar. Card and note say the same thing for the
   first minute; accepted in D1. The card is a plain region with a button, reachable by keyboard; the panel does not take
   focus.

## NOT in scope

- New setup steps, or suggesting members in the floor card (Michael's note does, by industry).
- Opening the column for every report (needs-you-empty-state.md D1 stands).
- Keeping the note open after a restart.

## What already exists

Setup card, tour, Michael's note, the empty office card, the column's opening rules. All reused.

## Implementation Tasks

- [x] **T1 (P1)** Column opens with the tour, stays, and says the note is coming (M1 to M3, M8). Files: `App.tsx`, `store.ts`, `AskMeTab.tsx`, `shell/firstDay.ts`, `en.json`
- [x] **T2 (P1)** Floor card for an office with no team (M6, M7). Files: `App.tsx`, `shell/firstDay.ts`, `en.json`
- [x] **T3 (P1)** The tour's last step always has a place (M4, M5). Files: `TopBar.tsx`, `FirstDayTour.tsx`
- [x] **T4 (P2)** `docs/FEATURES.md`, a pointer in `first-launch-setup.md`

## Reality

REALITY: premise-table pass 8 premises, unverified=0 docs/designs/new-office-first-look.md:17
REALITY: already-done pass nothing on origin/main touches these files since 22 Dec src/renderer/src/App.tsx:552
REALITY: surface-check pass no command, flag or route is named src/renderer/src/components/FirstDayTour.tsx:28
REALITY: binding-decisions pass follows R4, R8 to R10 and D1; reports still do not open the column in general docs/designs/needs-you-empty-state.md:52
REALITY: numbers pass times [measured: telemetry_events and the first-minute card, 2026-12-23] docs/designs/new-office-first-look.md:21
REALITY: deferred-asks pass no linked issue docs/designs/new-office-first-look.md:7
REALITY: pr-count pass one commit on the running branch docs/designs/new-office-first-look.md:4

## Outside review

DeepSeek V4 Pro read the plan and the code as it was being built, 2026-12-23: 6 findings.

| # | Finding | Severity | What was done |
|---|---|---|---|
| 1 | A member who failed to start is not counted, so the floor says the office is empty | High | Fixed, with a test |
| 2 | An ask answered before the note does not end the wait | Medium | Kept: the note is still coming, the line is true, and the X closes the panel. The plan's words were corrected |
| 3 | If the board never loads, the 3 minute end never runs | Medium | Fixed, with a test |
| 4 | The blank pill before the first read has no place to point at | Low | Kept: it lasts until the first read, and the step looks again every quarter second for 8 seconds |
| 5 | The floor card is hidden during the tour's message box step | Low | Kept: seen on screen, the bubble covers the card. It shows after Next or Skip |
| 6 | Missing tests | Low | Added for 1 and 3. 1000 by 700 was looked at |

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| Decisions | NEW-1 approved; 0 open |
| Premises | 8, unverified=0 |
| Review sections | 11 of 11; 0 critical gaps |
| Outside review | 6 findings: 2 fixed, 3 kept with reasons, 1 tests added |
| Scope | nothing added, nothing deferred |
| Seen on a test page of the real window | tour, waiting line, note, floor card, 1000 by 700, closed and minimized panel, 3 minute end, office already set up |
| Not checked | a real new business in the running app |

## GSTACK REVIEW REPORT

| Review | Status | Findings |
|---|---|---|
| CEO review | CLEAR (HOLD SCOPE), 2026-12-23 | 1 decision, 0 critical gaps |
| Outside review (DeepSeek) | CLEAR, 2026-12-23 | 6 findings, all settled |

NO UNRESOLVED DECISIONS
