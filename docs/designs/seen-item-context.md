# Seen items say what they are

Status: BUILT 2026-12-23, released in 0.7.3. CEO reviewed the same day. Checked on the real board in a window with made-up data: a picture, a PDF, a missing file, an item with no note, light, dark and 320 px. The picture was opened; the PDF showed Open but was not clicked. Not yet tried in a running office.

The firms, address, file name and price here are made up, the owner's quote included.

Owner (2026-12-23), on a Needs you card asking whether "Acme Pest & Wildlife" belongs on the team list: "there is
not enough info to help business owner what this Acme Pest & Wildlife is. there is some reference to some png but
again no way to know as it is not clicable and there is no way to get more context".

## What happened

The team knew the answer, and the app did not show it.

| What the owner needed | Where it was | Why the card lacked it |
|---|---|---|
| What Acme is | Pam's report: "Pest and wildlife work: Acme Pest & Wildlife ... quoted $400 for attic squirrel work ... not shown as signed" | `seenItem` never puts the note on the item. It goes to one line per question (`src/main/foundations.ts:938`), which the next report replaces. Acme's was replaced 12 seconds later by a note on another firm |
| The document | Acme's service agreement, a picture in the office's own folder | The row draws the file's name as text (`FoundationCard.tsx:386`), while other cards draw a file that opens (`FileChip.tsx`) |
| More background | Michael's own background on the card: "pest and wildlife" | Every ordinary card has See full context (`AskMeTab.tsx:933`). This kind of card never got it |

## Premises (0A)

| # | Claim | Receipt | Verdict |
|---|---|---|---|
| P1 | Members already explain what they saw | 155 of 155 reports of a seen item, in four offices' sent messages, carry a note; longest 237 characters [measured: hive/agents/*/outbox/.sent] | holds |
| P2 | The note is lost, not just hidden | 142 of 155 were followed by a later report on the same question in the same office, which replaces the line [measured: same]; `src/main/foundations.ts:938` | holds |
| P3 | The app can already open the file | `jpg` is in `TAB_EXTENSIONS` (`src/shared/askFiles.ts:90`); the file is inside the office folder and exists | holds; opening from this row not tried live |
| P4 | Full context usually exists | 47 of 58 cards of this kind have background from Michael [measured: hive/tasks.json]; the link shows only when there is some | holds |
| P5 | The file alone would do | 15 of 155 were confirmed by Michael and 4 came from a connected system, with no file [measured] | false: the note is needed |

Doing nothing: the owner guesses, or puts it off and is asked again every week, and Save stays off until each item is settled.

## What already exists (0B)

| Need | Reuse |
|---|---|
| A file that opens, shows Not found when gone, and stays inside the office's folders | `FileChip`, drawn by `SourceRow` |
| The card's background | `openTaskDetail` and the See full context link |
| The note | the member's `gap` words, already sent with every item |

REALITY: premise-table pass 5 premises, unverified=0 src/main/foundations.ts:938
REALITY: already-done pass no commit since 2026-12-20 on main touches this row or note src/renderer/src/components/FoundationCard.tsx:386
REALITY: surface-check pass no new command, flag or route src/main/index.ts:5511
REALITY: binding-decisions pass none recorded for this branch docs/designs/foundation-answers-stay-open.md:1
REALITY: numbers pass every number measured from the offices' own records src/main/foundations.ts:938
REALITY: deferred-asks pass no linked issue docs/designs/seen-item-context.md:1
REALITY: pr-count pass one PR src/renderer/src/components/FoundationCard.tsx:1

## Dream state (0C)

```
CURRENT                         THIS PLAN                        12 MONTHS
a name, a dead file name   ->   what it is, the file opens,  ->  no card asks about anything
and three buttons               the background is one click      the owner can't judge from the card
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| SI-1 what the row shows (Step 0) | Owner's words above; P1 to P5 | name, dead file name | A note, file and full context; B file and full context only; C A plus Ask on each row. **A chosen** | approved | Owner's answer to D1, 2026-12-23: "Note, file and context (recommended)". Covers the note, the file and the link; no Ask, no change to how members work |

## Answered: SI-1, A chosen

Commitment comparison:

| Commitment | Source | Current | A | B | C |
|---|---|---|---|---|---|
| The file opens with a click | owner's words | no | yes | yes | yes |
| See full context link | owner's words | no | yes | yes | yes |
| The member's note under each item | owner's words, P1, P2 | no | yes | no | yes |
| Ask the member from the row | pending | no | no | no | yes |

Question: D1 — SI-1: What should the card tell you about something the team saw?

Project: Don't Be Michael, the "Seen, not on the list" items on Needs you. ELI10: Acme is a pest control company that quoted $400 for squirrels in the attic at 12 Elm Street. The picture is their service agreement. Pam told the app all this, but the app threw her note away, shows the file's name as dead text, and leaves out the See full context link other cards have. Stakes: you can't answer without guessing, and the card comes back every week. Recommendation: A because the team already writes a note for every item (155 of 155 checked), so the app only has to keep it and show it. Items already waiting, like Acme, have lost their note, but their file and full context would work. Note: options differ in kind, not coverage — no completeness score.
Header: Card shows
A) Note, file and context (recommended)
Each item shows the member's own note, such as "Pest and wildlife work, quoted $400 for attic squirrel work, not signed". The file opens with a click, and See full context opens the background. Effort S, risk low. Reuses the file button and link other cards have. ✅ You can decide from the card itself. ✅ No change to how any team member works. ❌ Each item takes one or two more lines.
B) File and context only
The file opens and See full context appears, but no note is kept. Effort S, risk low. Reuses the same parts. ✅ The shortest card. ✅ Nothing new is saved. ❌ You open a file each time to learn what something is, and items with no file (about 1 in 8) stay unexplained.
C) All that, plus Ask on each item
Everything in A, and an Ask link that sends your question to Michael and brings the answer back to the item. Effort M, risk medium. Reuses the file button, but the question and answer part is new. ✅ Covers what no note answers. ✅ You never leave the card. ❌ A new thing to build when you can already ask Michael in his chat.

## Mode: HOLD SCOPE

A fix to one card, 7 files, no new class or store. The mode was chosen under the owner's standing rule to decide review mechanics. HOLD SCOPE over SELECTIVE EXPANSION: the owner chose A over C, so this makes A right and adds nothing.

## The design

```
 BEFORE                                      AFTER
 Acme Pest & Wildlife              Acme Pest & Wildlife
 Pam · IMG_1204.jpg · Dec 21                 Pest and wildlife work: quoted $400 for attic
                                             squirrel work at 12 Elm Street, not signed
                                             Pam · Dec 21   [ IMG_1204  Open ]
 Add   Not ours   Decide later               Add   Not ours   Decide later
 ...                                         ...
 Front desk and admin and People use this    See full context
                                             Front desk and admin and People use this
```

1. **Keep the note.** `SeenItem` gets `note?: string`. `seenItem()` sets it from the member's `gap` words: one line, at most `SEEN_NOTE_MAX` = 300 characters (longest measured 237; the 200 cut on the question's line would have cut 5 of 155). Empty words leave it out. The question's own `hits` line stays as it is, since Michael's message uses it.
2. **Read it back.** `cleanRecord`'s `seenOf` (`src/shared/foundations.ts:459`) rebuilds each item from named fields, so `note` must be added there or it is dropped on the next read. This is the one trap in the change.
3. **Show it.** Under the name, in `ink-2` 11.5 px, wrapped, never cut, `dir="auto"`. Plain text, never markdown: it can repeat a stranger's words, and no card address may start an email.
4. **Open the file.** `SourceRow` draws the item's file. It reads `entry.sources`, which a seen item does not have, so the row builds one: `{ sources: [{ label: <file name>, url: s.ref }] }`, memoized on `ref`, with `who = { raisedBy: s.by }`. No assignee is needed: `askFileRootsFor` (`src/main/fs.ts:406`) searches the office folder and every member's folder, and `ref` is always a full path. `SourceRow` already gives Open, Show in Finder, Not found, the right click menu and the folder check. The file's name leaves the text line, so it is not said twice.
5. **See full context.** `FoundationCard` gets `onContext`, passed only when the board's own `moreContext` test is true. That test moves above the foundation branch in `AskMeTab.tsx`, so both kinds of card use the same one.

Every writer that moves a seen item (Add, Not ours, Decide later and their undos, `withAnswer`, `migrateLists`, `notListed`, and the item kept inside a not ours line) carries the whole item, so the note goes with it once `seenOf` keeps it.

What members and Michael read does not change: `sectionFor` and the document print `item` only. No agent instruction changes.

Items waiting today have no note to show; they get the file and the context link. No migration.

## Sections

**1. Architecture.** No issues.

```
 member's message: item, gap words, file
        |
        v
 foundations.ts seenItem() --> foundations.json seen[].note   (new)
        |                             |
        | item only                   v  view()
        v                       FoundationCard row
 members' section,               |-- note, plain text                  (new)
 Michael's document              |-- SourceRow -> FileChip -> fs:askFiles, folder check  (reused)
                                 '-- See full context -> openTaskDetail                  (reused)
```

Rollback: revert the commit. An older app ignores `note` and drops it at its next save.

**2. Errors.** Three paths, no gaps; see the registry.

**3. Security.** No issues. The note is text the office already sent Michael, shown to the owner on the owner's own screen as plain text. The file goes through the same check as every other card: outside the office's folders it reads Not found and never opens.

**4. Data and interaction.**

| Interaction | Edge case | Handled |
|---|---|---|
| Open | file moved, deleted or outside the folders | Not found, by FileChip |
| Open | the card has a half written list | the file opens in the center and the card stays; the draft is in the store |
| See full context | pressed with settled lines showing | opens over the card, which stays mounted |
| See full context | Michael wrote no background | no link (47 of 58 cards have some) |
| Add, then Undo; Not ours, then Undo | the note must come back with the item | the whole item is kept for Undo; tested |
| Note | none, blank, or over 300 characters | left out; cut at 300 |
| More than 3 items | each with a note | three shown, then Show more, as today |

**5. Code quality.** No issues. `SourceRow` over `FileChip` alone: it already does the folder check and the Not found state, which the card would otherwise repeat.

**6. Tests.** One gap closed by the tasks: nothing today fails if a field of a seen item is lost on read.

```
 note saved, read back from disk ......... unit   T1
 blank left out, long cut at 300 ......... unit   T1
 two items on one question keep their own  unit   T1  (the Acme and Bolt Repair case)
 Undo of Add and Not ours keeps it ....... unit   T1
 not in members' section or the document . unit   T1
 row draws note, SourceRow, no dead name . source pin   T2
 context link only with background ....... source pin   T3
 the real card, light and dark, 320 px ... live look    T5
```

The source pins do not prove layout or that the picture opens; T5 does.

**7. Performance.** No issues. At most three file checks per card, as other cards do.

**8. Observability.** No issues. A file that can't be read is already logged by `fs:readAskFile`; nothing new runs in the background.

**9. Rollout.** No issues. One PR, no flag, no migration.

**10. Long term.** Reversibility 5/5. No debt added; one dead end removed.

**11. Design.** Order on a row: name, what it is, who and when, the file, the choices. `branding/DESIGN.md` 7.27b describes the old line and changes with it. States: no note, no file, Not found, checking (the button waits, as elsewhere). Keyboard and screen reader behavior comes with FileChip. `/plan-design-review` is optional here, since every part is already in the design system.

## Errors and failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| `seenItem` | no words sent | Y, note left out | T1 | the row without a note | n/a |
| `seenOf` | note missing or not text (older record) | Y, left out | T1 | the row without a note | n/a |
| `fs:askFiles` | file gone, outside the folders, check fails | Y, FileChip | existing | Not found, or Show in Finder | existing |

Critical gaps: 0.

## NOT in scope

- **Ask on each item** (option C): declined in D1.
- **Asking only about firms the business really uses:** 1 of 155 reports was a firm that had only quoted (Acme). Not worth changing how every member works.
- **New wording rules for the note:** all 155 had one, and most say what the thing is.
- **A later report adding to a waiting item's note:** the first note is kept, as the first report is today; members are told not to send an item twice.
- **Recovering notes already lost:** three items wait across the offices, each with its file.

## Dream state delta

After this, a seen item can be judged from its card. What stays open: a note is only as good as what the member wrote.

## Stale diagrams

None in the files this touches.

## Implementation Tasks

- [x] **T1 (P1, human: ~2h / CC: ~10min)** — foundations — Keep each seen item's note and read it back
  - Surfaced by: SI-1; `src/main/foundations.ts:937`, `src/shared/foundations.ts:459`
  - Files: src/shared/foundations.ts, src/main/foundations.ts, test/foundations.test.cjs
  - Verify: `node --test test/foundations.test.cjs`, with the five unit cases above
- [x] **T2 (P1, human: ~2h / CC: ~10min)** — list card — Show the note, and the file as a button that opens
  - Surfaced by: SI-1; `src/renderer/src/components/FoundationCard.tsx:386`
  - Files: src/renderer/src/components/FoundationCard.tsx, test/foundations.test.cjs
  - Verify: `node --test test/foundations.test.cjs`
- [x] **T3 (P1, human: ~1h / CC: ~5min)** — list card — See full context when there is background
  - Surfaced by: SI-1; `src/renderer/src/components/AskMeTab.tsx:665`
  - Files: src/renderer/src/components/AskMeTab.tsx, src/renderer/src/components/FoundationCard.tsx, test/foundations.test.cjs
  - Verify: `node --test test/foundations.test.cjs`
- [x] **T4 (P2, human: ~20min / CC: ~3min)** — docs — Describe the new row
  - Surfaced by: Section 11
  - Files: branding/DESIGN.md, docs/FEATURES.md
  - Verify: `node --test test/no-dashes.test.cjs`
- [x] **T5 (P1, human: ~30min / CC: ~10min)** — live look — Open a picture, a PDF and a missing file from the card, and the context link
  - Surfaced by: Section 6
  - Files: none
  - Verify: the running app, light and dark, at 320 px

Section notes: _No new tasks from Sections 1, 2, 3, 4, 5, 7, 8, 9 or 10._

## Outside review (DeepSeek V4 Pro)

The first try ran out of time and gave nothing. The second finished: 5 findings.

| Finding | Severity | Disposition |
|---|---|---|
| `SourceRow` can't take a seen item as it is; the plan doesn't say how | High | Right. The entry is now written out in step 4 |
| Leaving out the assignee could weaken the folder check | Medium | Does not hold: every member's folder is searched either way, and the path is full |
| `FileChip` alone would be simpler | Medium | Kept `SourceRow`: the check and Not found would be repeated otherwise |
| A later report can't add to the note | Low | True and as today; listed under NOT in scope |
| The list of writers is incomplete | Low | Right. Added; all of them carry the whole item |

None changes what the owner approved.

Approval readiness: PASS (SI-1: owner's answer to D1, 2026-12-23)

PLAN_REALITY: phase=ceo rows=7/7 missing=none unverified=0 verdict=complete

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| System audit | The note was saved to a line the next report replaces; the file and context parts already exist |
| Step 0 | SI-1: note, file and full context |
| Sections 1 to 11 | 0 open issues; 3 error paths, 0 gaps; 7 edge cases, 0 unhandled; 1 test gap, closed by T1 |
| Reversibility | 5/5 |
| NOT in scope | 5 items |
| Failure modes | 3, 0 critical gaps |
| TODOS.md | 0 proposed |
| CEO plan archive | skipped by mode |
| Outside voice | DeepSeek V4 Pro, completed on the second try |
| Lake Score | N/A |
| Diagrams | 3 (card, architecture and data, tests); 0 stale |
| Unresolved decisions | 0 |
| Reality rows | 7/7, 0 unverified |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through codex, `/plan-ceo-review` | Independent 2nd opinion | 1 | completed | 5 findings; 5 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run for this plan | none |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** codex CLI with deepseek-v4-pro, plan review. First attempt timed out, second completed with 5 findings.
- **CROSS-MODEL:** both agree on the direction. DeepSeek asked for the file wiring to be written out, which it now is; they differ on `SourceRow` against `FileChip`, a small build choice.
- **VERDICT:** CEO CLEARED. Eng review required before landing; the code review at ship meets it.

NO UNRESOLVED DECISIONS
