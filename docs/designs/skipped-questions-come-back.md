# Skipped questions come straight back

Working plan, 2026-12-24. Status: Built (owner, 2026-12-24), released in 0.7.4.
Reverses part of [ask-me-leftovers.md](ask-me-leftovers.md) (owner, 2026-11-05).

## The trigger (owner, 2026-12-24)

A Needs you card asked two things: how to treat sign ups from the EU, and how to stop repeat emails.
The owner answered the second. Nick chose to ask the first again on 4 January. Owner: "In the past i
remember that remaining answered used to come back after the answered one is processed." Offered
"Tell me the date" or "Always ask right away", the owner chose: **"Always ask right away"**.

## What happens today

| Since | Rule for a question the owner skips | Source |
|---|---|---|
| Before 15 Oct | Michael asks it again at once | ask-me-options.md, behavior change 2 |
| 15 Oct | It goes to the member who raised it, who comes back only if still needed | same, commit 1b0561632 |
| 5 Nov | That member decides: dropped, settled, ask now, or ask later on a date | ask-me-leftovers.md D1, D2, commit 04539b10b |

## Numbers

All [measured: tasks.json of the owner's four offices, answers since 5 Nov, 24 Dec]. Counts only.

- 59 replies answered some questions and skipped others: 124 questions skipped.
- First decision on them: 41 ask now, 36 settled, 34 ask later, 13 dropped.
- 14 of the 36 cards involved were answered in part more than once.
- When the decision was "ask now", the next question on the same card came in about 2 minutes at the
  middle of 24 cases, but took over 3 hours in 4 of them. Some of those 4 may have been asked on another card.
- 32 replies skipped questions but carried a note: 10 beside answers, 22 with only the note. Many notes
  settle the skipped questions ("remind me next week", "ignore for now", "i have done this all").

## 0A. Premise

- **Problem:** the owner skips a question to come back to it, and the office hides it for days.
- **Outcome wanted:** a skipped question is back in front of the owner right away, without an agent's say.
- **Do nothing cost:** questions the owner means to answer leave Needs you for up to months (longest: 88 days).
- **Accepted cost:** the 49 questions the team settled or dropped would have come back too. The owner was
  told this before choosing.
- **What stays:** "Not yet" is a pick, not a skip. It still brings a question back later (5 Nov, D3).
- **What the owner writes wins.** Michael reads the whole reply, and any note, before asking a skipped
  question again, since the owner's words may say what to do with it.

## 0B. Existing code to reuse

| Need | Reuse | Receipt |
|---|---|---|
| The owner's own message to Michael, whole | the kept copy, `ownerSentDir()/<id>.json` | `src/main/hive.ts:5676` |
| Know which questions were skipped | `partAnswers`, null for a skipped one | `src/shared/askMeRouting.ts` `answerDetail` |
| List open decisions to Michael every turn | `leftoversToDecide` | `src/shared/askLeftovers.ts`, `src/main/hive.ts:5409` |
| Tell the team a house rule changed | `tellHouseRules` | `src/main/hive.ts:3833` |
| An ask of several questions | `parts` | `src/shared/askMeRouting.ts` `readAskShape` |
| An open question always shows | `openAskIndexes` | `src/shared/askMeRouting.ts` |
| Replaced while being answered | the card stays and says why | needs-you-card-stays-put.md, CP-2 |
| Decisions and later dates | `leftovers`, still used for "Not yet" | `src/shared/askLeftovers.ts` |

## 0C. Dream state

```
  CURRENT                      THIS PLAN                       12-MONTH IDEAL
  A skipped question goes  --> A skipped question is back  --> Nothing leaves Needs you
  to a member, who may         at once. Only the owner         until the owner answers it,
  drop it or wait months.      can put it off.                 puts it off or says stop.
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| SQ-0 owner | Skipped questions return right away | Member decides (5 Nov, D2) | Always ask right away | approved | Owner, 24 Dec: "Always ask right away". Skipped questions only |
| SQ-1 owner | Who puts the question back | Agents ask it back, under a standing rule not to delay | The app at once, or the app as Michael's backup, both not chosen | approved | Owner, 24 Dec, D1: "agents should be responsible for remaining questions to ask back. they should have a standing rule to no delay something unless explictly asked" |
| SQ-2 owner | How far "no delay unless asked" reaches | Anything meant for the owner: skipped questions, new questions and to-dos | Skipped questions only, or the team's own work too, both not chosen | approved | Owner, 24 Dec, D2: "Anything meant for me (recommended)" |
| SQ-3 plan | A skipped question the team can answer itself | Settled or dropped quietly | Asked back, with what was found as the recommended choice. Settled only when the owner's own answer or note settles it | follows SQ-0 and SQ-1; shown in Behavior changes for the owner to object | |

## Answered: D1 (SQ-1)

Options shown: the app at once (recommended), Michael first thing, Michael with the app as backup.
The owner answered in their own words, above. The app never puts a question back itself.

Approval readiness: PASS. SQ-0, SQ-1 and SQ-2 rest on the owner's answers of 24 Dec. SQ-3 only applies
SQ-0 ("always") and is listed below so the owner can object.

## Answered: D2 (SQ-2)

Options shown: anything meant for me (recommended), only questions I skipped, the team's own work too.
Picked: anything meant for me. Same in every option: waiting on someone outside, schedules, and any
delay the owner asked for.

## Mode

HOLD SCOPE, taken under the owner's standing rule for small review mechanics (2026-10-27), not asked.
It corrects one rule and its check; nothing is added beside it.

## The rule in one line

**Only the owner puts off something meant for the owner.** A question, approval or to-do for them goes on
Needs you as soon as it is ready, and a question they skip is asked again at once.

## Behavior changes (owner's standing rule: each listed)

| # | Who | Rule today | New rule | What the owner sees |
|---|---|---|---|---|
| B1 | Michael | Sends a skipped question to the member who asked, who decides | Asks it again himself, on the same card, while handling the reply, reworded if the answer changed it. Hands the answered part to the member straight away, and closes the reply only once the question is back up | The card returns in minutes with only what was skipped |
| B2 | Every member | May drop, settle or postpone a skipped question | The question is still asked. A found answer becomes the recommended choice. It replaces the open question only if it changes the choices or makes the question wrong, never for wording alone | A choice instead of a silent decision |
| B3 | Michael and every member | A question may be parked for a later day (house rule 8: "a question to ask after the 20th") | Never parked because it is not urgent. It waits only when the owner asked, or when what it asks about has not happened yet, and the card says which | More cards sooner, each naming its deadline |
| B4 | Michael | Records any decision with a reason | "later", "settled" and "dropped" on a skipped question must quote the owner's own words. After a "Not yet", only "later" needs no quote | Nothing disappears on an agent's judgement |
| B6 | Michael | Told once when a "later" comes due, then nothing checks | A "later" that has come due is listed every turn until the question is asked again | A question you put off does come back |
| B5 | Michael | Questions parked before this stay parked | Asks each again once, unless the owner asked for the wait | About 12 parked questions come back once, across four offices |

Unchanged: "Not yet" brings a question back later; a skipped question returns every time it is skipped,
until it is answered, picked "Not yet", or the owner says to drop it. A choice asked again therefore always
offers "Not yet". An email planned for a day still goes up for approval that day, because approving it
sends it at once and the app has no timed send. Agents' own work, check backs with people outside and
schedules keep their times.

## How it works

```
Owner replies, skipping some
        |
        v
Michael reads the whole reply
        |
        +-- owner's words cover the skipped one --> settled, dropped or later, quoting them
        |                                                     |
        |                                          app finds the quote? --no--+
        |                                                     | yes           |
        |                                                     v               |
        |                                             kept; later returns     |
        |                                                                     |
        +-- nothing said --> asked again now, on the same card                |
                                   |                                          |
                        app finds a newer question? --no--> listed to Michael <+
                                   | yes                    every turn until fixed
                                   v
                              on Needs you
```

- **Decision record.** `leftovers` keeps its shape and gains `said` (the owner's words, copied), `message`
  (the id of the owner's message to Michael, when they said it there) and `card` (another card: where it was
  asked again, or where the owner said it).
- **What counts, for a question left blank:**
  - `now`: an entry after the answered one in the same card's `humanQA`, or one on the card named in `card`
    that is open or was answered after this reply. Reports, foundation cards and questions an agent
    withdrew never count; one that left because the owner closed its card or removed who asked does. Order in the list decides, never `askedAt`: agents write that time by hand, and 62 of 766
    answered questions carry one later than their own answer [measured: tasks.json, four offices].
  - `later`, `settled`, `dropped`: `said` is found in the owner's words in this reply, in the kept copy of
    the message named in `message`, or in the reply on the card named in `card`.
  - Anything else counts as no decision, so the question stays on Michael's list with the reason.
- **The owner's words** in a reply are the typed text and picks, without what the app adds ("Not answered:
  1, 3", "Also:", the numbers). A quote of one word counts when it is the whole note or a whole answer.
- **A "Not yet" pick** is the owner asking to wait, so "later" needs no quote. "settled" and "dropped" do,
  and "now" needs the new question.
- **Coming due.** A `later` whose time has passed stops counting until the question is asked again. The due
  note says to ask it now, and offers waiting or dropping only on the owner's words.
- **From when.** `leftovers-since.json` gains a second time, for when this rule first ran, read and written on
  its own because offices already have the first. The checks on `now`, `settled`, `dropped` and a `later`
  that came due apply to answers after it. A `later` still ahead is checked whatever its age (B5).
- **On the board.** Michael adds the question as a new entry after the answered one, folds any other open
  question into it and withdraws the older. The card stays Blocked while it is open, and Michael never
  withdraws it to free the card.
- **The app never asks, reopens or moves a card.** Michael does (D1).

## Review sections

**1. Architecture.** No new part, store or process. One pure function gains two inputs (the card list and
a reader for the owner's kept messages). If it ships wrong, revert one commit; the extra fields are ignored by older versions.

**2 and 4. Errors and edge cases.**

| Case | What happens | Seen by |
|---|---|---|
| Michael records "later" with no quote | Not counted; listed with why | Michael, every turn |
| Michael records "now" and never asks | Not counted; listed | Michael, every turn |
| Quote differs in spaces or case | Compared with both evened out | nobody |
| Quote is empty, or one word out of a longer text | Not counted | Michael |
| The note is only "Later" or "Ignore" | Counted: it is the whole note | nobody |
| Quote is the app's own "Not answered: 1, 3" | Not counted | Michael |
| The new question is withdrawn with nothing in its place | "now" stops counting; listed again | Michael |
| `leftovers` malformed or `question` not a number | Ignored, as today, so still listed | Michael |
| Named `card` does not exist | Not counted | Michael |
| Michael stopped or closed | The reply stays his open request and is picked up when he starts | existing notice |
| Card is Done when answered | Asked on a new card, named in `card` | owner |
| Two cards share an id | Existing duplicate note; each entry judged on its own card | Michael |
| Owner skips the same question again | Asked again; "Not yet" is on the card | owner |
| Skipped question made pointless by the answer | "settled", quoting that answer | owner can ask Michael |
| New question asked while the skipped ones are open | Folded into one ask, existing rule | owner |

Not caught by the app: a new question an agent parks as a card's next step (B3). It is free text, so the
rule and the behavior check carry it. The app also checks only that a quote is really the owner's, not that
it means "wait": quoting "it is fixed in PostHog" to park the EU question would pass. The behavior check
covers that, and the quote is kept on the card's record, so Michael can say what he relied on when asked. Critical gaps: 0.

**3. Security.** Agents write `tasks.json`, so a quote could be invented. The app looks for it in
the reply on the card or in the owner's kept message. An agent that rewrote a saved reply could still get
past this, as it could today. No new access, data or sending.

**5. Quality.** The old rule is stated in many places, and one left behind would contradict the rest. All
change together: house rule 8 (`hive.ts:315`); Michael, two passages (`:528`); members (`:594`); the
protocol, two passages (`:7296`, `:7407`); the board rules that repeat rule 8 (`:538`, `:2458`, `:7391`);
the answer request (`askMeRouting.ts:108`, `:109`); Michael's list heading (`ownerRequests.ts:742`); and the
due note and file header (`askLeftovers.ts:1`, `:143`).

**6. Tests.**

| Behavior | Test | Fails when |
|---|---|---|
| A quote is needed for later, settled, dropped | unit, `ask-me-leftovers.test.cjs` | an unquoted or invented quote counts, the app's own words count, or a one word note is refused |
| "now" needs a newer question, by order | unit, same file | a "now" with no question counts, or a report, a withdrawn or an old question does, or a wrong `askedAt` hides a real one |
| A "later" that came due is listed until asked | unit, same file | it is told once and forgotten |
| "Not yet" needs no quote for "later" only | unit, same file | the pick is refused, or an agent drops it |
| Old answers: only a wait still ahead is checked | unit, a start file holding only the first time | settled questions from November come back |
| All the texts agree | source pins, `house-rules` and `ask-me-leftovers` tests | an old phrase stays |
| Agents follow it (7 of 7 cases, 3 of 3 runs, 24 Dec) | new `skipped-questions-eval.test.cjs`, real model, 3 of 3, off by default, modelled on `check-back-eval` | see cases below |

Behavior check cases: (1) one of two skipped with an unrelated typed answer: asked again now, no wait
quoted from it, and the answered part handed over. (2) "remind me
next week": later, quoted. (3) A member with a question due 15 January files it now. (4) A send planned for
Monday stays planned. (5) A statement not issued yet: the question waits and says why. (6) A note that
answers every question settles them. (7) A question skipped on a Done card is asked on a new card, named so
the check finds it.
no_claim: green runs show these cases on one model, not every wording.

**7. Performance.** The check runs over cards already read each tick. It opens a kept message only when a
decision names one, and remembers the result. No limit on how old that message is.

**8. Seeing it work.** Michael's list names each question and why it was not accepted, and the card keeps the
decisions. After release, count skipped questions by decision again: "later" without a quote should be 0.

**9. Rollout.** One change, no switch. Members learn house rule 8 changed at their next start. The first day
brings back about 12 parked questions (4, 1 and 7 in three of them); 10 more carry
notes, and Michael quotes those to keep them parked. Rollback: revert, and old rules return at next start.

**10. Long term.** Reversibility 5 of 5. Risk to watch: more cards for the owner. If that hurts, the answer is
the order on Needs you, not hiding questions again.

**11. Design.** Skipped: no screen changes.

## Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| Decision check | throws on odd data | Y, read as no decision | unit | nothing lost | on the card |
| Start time file | unreadable | Y, starts now, as today | existing | nothing | console |
| Michael ignores the list | question still not asked | Listed every turn | eval | late question | on the card |

## NOT in scope

- The app putting the question back itself: not chosen, D1.
- Agents' own work and its dates: not chosen, D2.
- Telling the owner a date for a parked question: only the owner parks one now.
- Timed email sends.

## Implementation tasks

- [x] **T1 (P1, human ~4h, CC ~15min)** Decision check in `src/shared/askLeftovers.ts`, second start time and wiring in `src/main/hive.ts`. Verify: `node --test test/ask-me-leftovers.test.cjs test/ask-me-replaced.test.cjs`, on Node 20
- [x] **T2 (P1, human ~3h, CC ~15min)** Every text named in section 5. Verify: `node --test test/ask-me-leftovers.test.cjs test/house-rules.test.cjs test/card-triage.test.cjs test/ask-me-options.test.cjs`
- [x] **T3 (P1, human ~3h, CC ~20min)** The behavior check with its seven cases. Verify: `SKIPPED_EVAL=1 node --test test/skipped-questions-eval.test.cjs`, 3 of 3
- [x] **T4 (P2, human ~1h, CC ~5min)** `docs/FEATURES.md` lines 28 to 33 and 1155, `docs/ARCHITECTURE.md:337`, a "reversed" note on ask-me-leftovers.md D1 and D2, changelog

## Outside voice (Claude Plan subagent, native fallback)

Codex not run: the owner keeps it for the adversarial pass on code. Native findings, no outside coverage.
12 findings (4 High, 6 Medium, 2 Low), checked against the code and all applied as mechanics of the approved
rule: invented quotes passing on a message id, the app's own words passing as a quote, withdrawn questions
counting as asked, waits forgotten once due, missed texts and tests, the order of asking and telling the
member, the card staying Blocked, "Not yet" being dropped, reading cost, folding order and the start file.

## Reality rows

REALITY: premise-table pass every claim above carries its source; unverified=0 src/shared/askMeRouting.ts:109
REALITY: already-done pass nothing on origin/main since the ask touches these files docs/designs/ask-me-leftovers.md:21
REALITY: surface-check pass the named functions and test files exist; the new eval is marked new src/main/hive.ts:5676
REALITY: binding-decisions pass reverses D1 and D2 of 5 Nov on the owner's word; D3 kept docs/designs/ask-me-leftovers.md:20
REALITY: numbers pass measured from tasks.json of four offices, 24 Dec docs/designs/skipped-questions-come-back.md:25
REALITY: deferred-asks pass no linked issue docs/designs/skipped-questions-come-back.md:6
REALITY: pr-count pass one change on the running branch docs/designs/skipped-questions-come-back.md:1

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | Claude subagent (native) | Independent 2nd opinion | 1 | unavailable | no completed external review; native: 12 findings, 12 resolved, 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run | none |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | no screen changes |

- **OUTSIDE COVERAGE:** Codex not run under the owner's rule; native fallback completed.
- **VERDICT:** CEO CLEARED, eng review required.

NO UNRESOLVED DECISIONS
