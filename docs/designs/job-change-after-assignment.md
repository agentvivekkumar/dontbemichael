# A job change card after the owner gives a member new standing work

Plan, 2026-12-10. Status: owner asked for the plan ("Yes, plan it"); CEO review done 2026-12-10 (HOLD SCOPE, D1 to D3 answered, see the review at the end, which wins where it differs from the draft above); eng review done 2026-12-10 (D4 on the card); built 2026-12-11: rule `JOB_CHANGE_RULE` (hive.ts), checks in askMeRouting.ts, `useJobChange.ts`, `JobChangeAskCard.tsx`, the board pass note and `memberDeleted`; tests in test/job-change-ask.test.cjs and test/job-change-ask-rule.test.cjs.
Related: `docs/designs/office-architecture-review.md` (R7b, records follow roles), `docs/designs/work-style-update-card-clarity.md` (the job update card this reuses), `docs/designs/ask-me-options.md`.

## The problem (owner, 2026-12-10)

"If office is dealing with leads then why office did not suggest to hire a sales person?"

It did. What happened in the owner's office (hive log and cards, 21 Nov to 10 Dec):

1. 21 Nov: Michael raised card `email-leads` on Needs you ("Nobody on the team follows up leads ... because there is no sales role"), options Add a Sales Director (recommended), Give it to Pam, I'll follow them up myself, Drop it for now.
2. The owner answered in their own words: "We are not active selling or getting random leads. so let ryan do sales and marketing both".
3. Michael carried it out by message only: Ryan "Owner assigned you leads from email", Pam "Leads from email now go to Ryan" (and again 28 Nov).
4. Nobody's job changed. Ryan's role line still says "Not for following up on open deals; that goes to Sales Director" and his Work style says nothing about leads. Pam's job still routes "leads to Sales Director", and she still labels lead mail "Sales Director" (2, 6, 7 Dec).
5. 10 Dec, 11:08 pm: a lead (Kenneth Chuah) replied. Michael routes by the roster's role lines (hive.ts:423), read Ryan's line as "not his", and asked the owner in chat whether Ryan should draft a reply. No card came up until the owner pushed.

The owner's 21 Nov decision lived only in a closed card's result and three old messages, which a later Michael session does not see. The job text, which every session reads, said the opposite.

## Today's rule, and why it leaks

- `NO_FIT_OPTIONS` (src/main/hive.ts:6517): giving recurring work to an existing member "means changing their job, which the owner does in Edit agent, so link it as [<name>'s job](dbm:member/<id>/job)".
- Michael's "When no one fits" (hive.ts:428 to 429) and `NO_FIT_LINE` (hive.ts:6521): "When the owner picks a team member, hand the work to them and say the owner assigned it."

So the job change is left to the owner, through a link inside the original ask. When the owner answers in words, or picks the option and never opens Edit agent, nothing follows up. Approved rule R7b (2026-11-07) says recurring work given to an existing member means updating that member's role and Work style with the owner's approval; the app has no step that makes that happen.

## Proposal

After the owner gives standing work to an existing member, in any form (a picked option, their own words, a conversation answer), Michael raises a **job change ask** for that member. The app draws it as a job change card: the duty worked into the member's current job by the same analysis the pack update card uses, with the exact lines added, changed and removed, and the role line change. The owner taps Use it or Not now.

```
 owner answers a no fit ask           Michael                         app (Ask me)                    owner
 "let Ryan do sales too"  ──────────> hands the work to Ryan
                                      AND files one ask on a card:
                                      {"kind":"job-change",
                                       "member":"ryan",
                                       "duty":"Follow up leads ...",
                                       "q":"**Ryan now follows up leads,
                                            as you decided on 21 Nov.**"} ──> checks the ask (member, duty)
                                                                            draws the job change card
                                                                            opened: update analysis of
                                                                            Ryan's current job + duty ────> sees Adds / Changes /
                                                                                                            No longer / What Ryan handles
                                                                                                    Use it ─┤  or Not now
                                                                            Use it: saves job and role
                                                                            line (Undo kept), answers
                                      <── OWNER ANSWER request ─────────── the ask "Used" / "Not now"
                                      closes the card as done
```

### The ask (data)

A humanQA entry on a card, like the foundation ask (hive.ts:459, rendered by AskMeTab.tsx:220 to 244):

```
{ "kind": "job-change", "member": "<member id>", "duty": "<the standing work, in one to three sentences, 'you' form>",
  "q": "<one bold sentence: what the member now does and when the owner decided it>", "askedAt": "<time>", "raisedBy": "god" }
```

App checks when it reads the ask (a bad ask is shown as an ordinary question card, never dropped, and the app tells Michael once why it could not be drawn):
- `member` is a current, unarchived member, not Michael or his assistant (review M3; Research may get one).
- `duty` is 10 to 600 characters, no member names other than Michael's (the no agent names rule; the revise prompt already enforces it on output).
- At most one open job change ask per member: a later one is drawn as an ordinary question and Michael is told once to add the duty to the open ask (review M8).

### The card

JobChangeReview drawn inline, as on the pack update card, but run as an owner change through `useJobChange` (review E1: no `update` flag), with Michael's `q` as its first line:

- Title: "Change to {{name}}'s job".
- First line: Michael's bold sentence.
- On open: the analysis runs once (kept for the app session, as the pack card does), with the existing steps and live words.
- Body: Adds to {{name}}'s job / Changes / No longer in it / What {{name}} handles, or "Nothing changes for {{name}}: the job already covers this."
- A clash the analysis finds asks its question in the card, as today.
- Buttons: Use it, Not now. Nothing saves before Use it.

Use it saves through Edit agent's save, shared with the card through `useJobChange` (review M1, D4; the draft named `adoptWorkStyleOffer`, workStyleOffers.ts:58, which is pack only): Work style and role line, the previous job kept for Undo, refused as "moved" when the member's job changed since the analysis began. It also records the duty in the member's change history (`jobChanges`), so a later pack update reapplies it. Then the app answers the ask ("Used: <first summary line>" or "Not now: <name>'s job stays as it is"), which sends Michael the usual OWNER ANSWER request.

### Michael's rule (text change)

`NO_FIT_OPTIONS` and both no fit rules change from "the owner does it in Edit agent" to:

> When the owner gives work that recurs (a record, a standing job, a kind of request that keeps coming) to an existing team member, in an option or in their own words, hand them the work and, in the same turn, raise one job change ask for that member: {"kind": "job-change", "member": ..., "duty": ..., "q": ...}. Route that work to them from then on, even before the owner decides the card. When the answer comes, close the card as done.

## Behavior changes (agent and orchestration)

| Who | Rule today | Proposed | What the owner sees |
|---|---|---|---|
| Michael | After a no fit answer that picks a member: hand the work over and say the owner assigned it; the job change is the owner's own step in Edit agent | Also raise one job change ask for that member, whatever form the answer took | A "Change to Ryan's job" card on Needs you right after answering |
| App (Ask me) | Draws foundation, report and notice asks specially; any other ask is a question card | Draws a job change ask as a job change card with the exact lines; answers the ask on Use it or Not now | One tap to make the job match the decision |
| Member given the work | Learns the duty from Michael's message only | Gets it in its Work style and role line once the owner taps Use it | Routing and the member's own sessions stay right after a restart |

## Open questions for the owner (answered in the CEO review: Q1 by D2, Q2 by D3, Q3 by D1)

- **Q1. Other members' jobs that point the work elsewhere.** Pam's job routes "leads to Sales Director", a role this office does not have. Should Michael also raise a job change ask for each member whose job names another role for the same work? Recommended: yes, one per affected member, because Pam's labels and routing otherwise keep pointing at nobody. Cost: two cards instead of one for a decision like 21 Nov.
- **Q2. Offices where this already happened.** Recommended: no automatic sweep of old cards (a closed card's free text answer is easy to misread); instead, when Michael finds a member doing standing work its job says is not theirs (as tonight), he raises the job change ask then. The owner's own office can also fix Ryan and Pam by hand in a minute.
- **Q3. Not now.** Recommended: the card leaves Needs you and Michael keeps routing the work as the owner decided, without asking again. The alternative is to ask again after a week, like a foundation card's Not now.

## Decisions taken in planning (small mechanics)

- R1. Reuse the foundation ask pattern (a `kind` on humanQA) and the pack update card's review and save path; no new store, no new IPC beyond what the answer path already has (memory: reuse the orchestrator architecture).
- R2. One open job change ask per member; Michael adds a second duty to the open one.
- R3. A bad ask falls back to an ordinary question card, never vanishes.
- R4. No feature flag: the change is a prompt rule plus a card kind; rollback is reverting both.

## Failure modes

| Case | What happens |
|---|---|
| Owner changed the member's job in Edit agent before deciding | Use it is refused as "moved" and the card works the duty out again on the current job (existing pack card behavior) |
| Member archived before the owner decides | The ask is withdrawn as "member-deleted" (`memberDeleted` extended for job change asks, review M9) |
| Analysis fails, times out or is stopped | The card shows the existing error states with Try again; Not now stays available |
| Michael writes an ask for Michael, Research or an unknown member | Shown as an ordinary question; Michael is told once why |
| Duty already covered | "Nothing changes for <name>" and Use it records the decision without saving |
| Duty clashes with the job | The analysis asks its question in the card (existing clash path) |

## Tests (each red first, with a Value card)

1. Michael's prompt: the no fit rules and `NO_FIT_OPTIONS` tell him to raise the job change ask after a member pick, in an option or in words, and no longer leave it only to Edit agent.
2. The ask check: valid ask passes; unknown, archived, Michael and Research members fail; duty length bounds; a second open ask for one member is refused with the merge hint.
3. Ask me: a job change ask renders the job change card, not a question card; a bad one renders as a question card.
4. The card runs the update analysis with `changes: [duty]` and `update: true` on the member's current job.
5. Use it saves Work style and role line, keeps Undo, adds the duty to `jobChanges`, and answers the ask; Not now answers it and saves nothing; "moved" refuses.
6. The answer reaches Michael as the usual OWNER ANSWER request.

## Not in scope

- Hiring flows, the Sales Director pack card, and the no fit ask itself (it already recommends the hire).
- Changing the owner's inbox schedule (schedules run as configured).
- The separate proposal from the same evening: a reply an outside person is waiting on is drafted onto Needs you instead of asked about in chat, and a new decision found while doing the owner's request goes on Needs you. Proposed to the owner, not yet decided; a separate change.

## CEO review, 2026-12-10 (HOLD SCOPE)

Mode: HOLD SCOPE (owner answer D0, "Hold scope (recommended)"). Small mechanics are decided by the reviewer under the owner's standing rule (plan reviews decide small choices, 2026-10-27); behavior and scope go to the owner.

### Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| M1 reviewer | Save path. `adoptWorkStyleOffer` (workStyleOffers.ts:58) is pack only: it needs a WorkStyleOffer, seeds starter jobs and records `workStyleUpdatesDecided`, and calls `applyJob` without `change`, so `jobChanges` is never written | "saves through adoptWorkStyleOffer" | Save through Edit agent's save (EditAgentModal.tsx:264 `applyChange`: `applyJob(cur, ok, {title, change, now})`, role first, Undo kept, handoff lines), lifted into a shared helper both use | approved | standing rule 2026-10-27, small mechanic |
| M2 reviewer | Overlap advice. Owner 2026-10-24: every job edit shows added overlaps as a preview note, never blocks. The pack card passes no `checkOverlap` | no overlap check | Pass Edit agent's `checkOverlap` (EditAgentModal.tsx:204) to the card | approved | standing owner rule (overlap is advice on job changes) |
| M3 reviewer | Who can get the card. Edit agent excludes only Michael and his assistant (EditAgentModal.tsx:83 `lead`) | excludes Michael and Research | Exclude Michael and the assistant only | approved | standing rule 2026-10-27 |
| M4 reviewer | Telling Michael a bad ask. `toMichael` already carries app notes (foundations.ts:903) | "app tells Michael once" (path unnamed) | Reuse the same app note path, once per card | approved | standing rule 2026-10-27 |
| M5 reviewer | Ask me must know the kind. Foundation asks use a predicate (`foundationAsk`, foundations.ts:701) and their own row list (AskMeTab.tsx:220) | unnamed | `jobChangeAsk()` in askMeRouting.ts; job change rows drawn by their own card, answered with the existing `sendAnswer(row, text)` (AskMeTab.tsx:517) | approved | standing rule 2026-10-27 |
| M6 reviewer | Revise may call the duty a one time task (EditAgentModal.tsx:273 `oneTimeTask`) | unhandled | The card says it is a one time task and offers only Not now; Michael is answered "one time task, job unchanged" | approved | standing rule 2026-10-27 |
| D1 owner | Not now. Draft Q3 recommended "card leaves, Michael keeps routing", which keeps the decision only in a closed card and Michael's session, the exact leak in The problem (a restarted Michael routes by role lines, hive.ts:423) | Q3: leaves for good, Michael keeps routing | Not now keeps the job and makes the hand off once only; Michael tells the member; later work of that kind follows the jobs and may come back as a no fit ask | approved | owner D1 answer "Hand over once (recommended)", 2026-12-10; scope: Not now on a job change card |
| D2 owner | Q1, other members' jobs that point the work elsewhere (Pam's "leads to Sales Director") | Q1 draft: yes, one card per affected member | One job change card per member whose job sends that work to another role, duty in role words; raised in the same turn when the roster's role lines show it, otherwise when a member's work points at a role nobody has | approved | owner D2 answer "A card for each (recommended)", 2026-12-10; scope: members whose job routes the assigned work elsewhere |
| D3 owner | Q2, offices where this already happened | Q2 draft: no sweep; Michael raises the card when he finds the mismatch | No sweep; Michael raises the card when a member does work its job says is not theirs, or a member's work points at a role nobody has | approved | owner D3 answer "When it shows up (recommended)", 2026-12-10; scope: offices where a decision already drifted |
| M7 reviewer | While the card is open, routing must survive a Michael restart. The open card sits in tasks.json, which Michael reads | "route to them even before the owner decides" (memory only) | Rule: while a job change ask is open for a member, route that work to them; once answered, routing follows the job | approved | standing rule 2026-10-27 |
| M8 reviewer | "A second ask is refused": the app cannot refuse a write Michael already made | refuse | The app draws only the oldest open job change ask per member as the card; a later one is drawn as an ordinary question and Michael gets one app note: add the duty to the open ask | approved | standing rule 2026-10-27 |
| M9 reviewer | Archived member. `memberDeleted` (hive.ts:4467) withdraws only asks raised by that member (`raisedBy ?? assignee`); a job change ask is raised by "god", so the draft's "existing dismissal path" does not withdraw it | "withdrawn as member-deleted (existing path)" | `memberDeleted` also withdraws open job change asks whose `member` is that id, as `member-deleted` | approved | standing rule 2026-10-27 |
| M10 reviewer | Use it saves, then the answer fails to send | unhandled | The card stays; opening it again runs the analysis on the saved job, finds "Nothing changes", and answers; no second save | approved | standing rule 2026-10-27 |

## Answered decision (D1)
Owner chose A) Hand over once (recommended): Not now keeps the job as it is and makes the hand off a one time one; Michael tells the member, and later work of that kind follows the jobs.

## Answered decision (D2)
Owner chose A) A card for each (recommended).

## Answered decision (D3)
Owner chose A) When it shows up (recommended).

### Amended plan (replaces the draft where they differ)

- Save: Edit agent's save, lifted into one shared helper (M1), with the overlap note (M2). Eligible members: everyone but Michael and his assistant (M3).
- Not now: the job stays, the hand off was once; the answer to Michael says so, and later work of that kind follows the jobs (D1).
- Other members whose job sends that work to another role get their own card, duty in role words (D2).
- No sweep of old cards; Michael raises the card when the mismatch shows up (D3).
- Michael's rule, replacing the draft text: "When the owner gives work that recurs to an existing team member, in an option or in their own words, hand them the work and, in the same turn, raise one job change ask for that member ({"kind": "job-change", ...}), and one for each other member whose job sends that work to another role, in role words. While a job change ask is open for a member, route that work to them. When the answer comes: Used, close the card as done; Not now, tell the member the work was for this time only, and from then on route that work by the jobs. When you find a member doing work its job says is not theirs, or pointing work at a role nobody has, raise the job change ask then."
- Q1 to Q3 in Open questions are answered by D2, D3 and D1.

### Section 1, Architecture

```
 owner answer ──> Michael (prompt rule, hive.ts) ──writes──> tasks.json humanQA {kind:"job-change"}
                                                                 │
              memberDeleted withdraws (M9)  <────────────────────┤
                                                                 v
 AskMeTab ── jobChangeAsk() (askMeRouting.ts, M5) ──> JobChangeAskCard
                                                       │  run: workStyleRevise {changes:[duty], update:true}
                                                       │  checkOverlap (M2)
                                                       v
                                       shared saveJobChange helper (M1, from EditAgentModal applyChange)
                                         hivePatchAgentRole ──> registry role (Michael routes by it)
                                         updateAgent ──> Work style, jobChanges, Undo
                                                       │
                                       sendAnswer(row, "Used: ..." | "Not now: ...") ──> OWNER ANSWER to Michael
```
Findings: M1, M2, M7, M9 (above). Coupling: the card depends on the revise call and the Edit agent save, both existing; no new IPC. Rollback: revert the prompt text and the card kind; open job change asks then show as ordinary questions (R3). Reversibility 4/5.

### Section 2, Error and rescue map

| Codepath | What can go wrong | Rescued | Owner sees |
|---|---|---|---|
| ask check (jobChangeAsk) | unknown, archived or lead member; duty under 10 or over 600 characters; second open ask | yes: ordinary question card plus one app note to Michael (M4, M8) | an ordinary question |
| revise run | timeout, overloaded, malformed answer, stopped | yes: existing error states, Try again, Not now stays | the error line |
| revise says one time task | duty is not recurring | yes (M6) | "This is a one time task" and Not now |
| save (role first) | hivePatchAgentRole fails | yes: nothing saved, card stays, error shown | "Couldn't save" |
| save | job changed since the run began | yes: "moved", runs again on the current job | the new lines |
| answer after save | sendAnswer fails | yes (M10) | the card again, then "Nothing changes" |
| member archived | ask left open | yes (M9) | the card leaves |
No catch alls are added; every row above has a test in Section 6.

### Section 3, Security
The duty is written by Michael from the owner's answer and reaches a Work style only after the owner sees the exact lines and taps Use it; outside text (a lead's email) cannot change a job without that tap. Length capped at 600. No new endpoint or IPC. No High findings.

### Section 4, Data flow and interaction edge cases
| Interaction | Edge case | Handled |
|---|---|---|
| Use it | double tap | yes: the review's `applying` state |
| card open | owner leaves Ask me mid run | yes: run stopped on unmount, analysis cached for the app session like the pack card |
| card open | member renamed | yes: name read from the roster at render, ask keyed by id |
| card open | member's job edited in Edit agent | yes: "moved" |
| two members | Ryan and Pam cards from one decision | yes: two cards, each its own member (D2) |
| Not now | same work arrives again | yes: routes by the jobs; may raise a new no fit ask (D1) |

### Section 5, Code quality
One shared save helper instead of a third copy of the save (M1). The card is a thin wrapper of JobChangeReview, like WorkStyleUpdateCards. No new class or store.

### Section 6, Tests (each red first)
1. Michael's prompt (both texts): job change ask after a member pick in an option or in words; one per other member whose job sends that work elsewhere; route while open; Not now means once only; raise when a mismatch shows up; no Edit agent only wording left.
2. jobChangeAsk: valid passes; unknown, archived, Michael and assistant fail; Research passes; duty 9 and 601 characters fail; a second open ask for one member is drawn as a question.
3. Ask me: a job change ask renders the job change card; a bad one renders as a question card and sends Michael one note.
4. The card runs revise with `changes:[duty]`, `update:true` on the member's current job, and passes checkOverlap.
5. Use it saves role then Work style through the shared helper, keeps Undo, appends the duty to `jobChanges`, then answers "Used"; Not now answers "Not now", saves nothing; "moved" reruns; role save failure saves nothing.
6. One time task: only Not now offered, answer says one time task.
7. Answer fails after save: reopening finds "Nothing changes" and answers without a second save.
8. memberDeleted withdraws an open job change ask for that member.
9. Edit agent still saves exactly as before through the shared helper (regression).
Prompt change: no eval suite in CLAUDE.md for prompts; the prompt tests above are the gate.

### Section 7, Performance
One revise call per card open, cached for the app session; nothing runs until the owner opens the card. No findings.

### Section 8, Observability
The owner's answer already reaches the hive log as an OWNER ANSWER request. Add one log entry when the app draws a job change ask as a question instead (`job-change-ask-invalid`, with the reason word only), so a bad ask is visible after the fact.

### Section 9, Deployment
No flag (R4). Michael gets the new rule at his next session start; cards raised by an older prompt do not exist, so no migration. Rollback: revert; open job change asks show as ordinary questions.

### Section 10, Long term
Debt: none new; the shared save removes a duplicate. Reversibility 4/5. A new engineer finds it next to the foundation ask, the same pattern.

### Section 11, Design and UX
States: running (existing steps and live words), nothing changes, error with Try again, clash question, one time task, saved with Undo, member left. All reuse the existing review's states; the only new copy is the title and Michael's first line. No /plan-design-review needed.

### NOT in scope
- A sweep of old no fit cards (owner D3: rejected, Michael raises the card when the mismatch shows up).
- Bringing a Not now card back later (owner D1: rejected, Not now makes the hand off once only).
- The drafted reply on Needs you proposal (separate, undecided).
- Hiring flows and the Sales Director pack card (draft's Not in scope stands).

### What already exists
- JobChangeReview (JobChangeReview.tsx:140): the preview, live words, clash questions, error states. Reused.
- Edit agent's save (EditAgentModal.tsx:264) and overlap check (EditAgentModal.tsx:204): reused through a shared helper (M1, M2).
- The pack card's update run (WorkStyleUpdateCards.tsx:70, `update: true`): reused for the analysis.
- Foundation ask pattern (`kind` on humanQA, `foundationAsk`, AskMeTab rows, `sendAnswer`): reused (M5).
- `toMichael` app notes (foundations.ts:903): reused (M4). `memberDeleted` (hive.ts:4467): extended (M9).

### Dream state delta
```
 TODAY                              THIS PLAN                             12 MONTHS
 owner decides who does what  ───>  the decision becomes the member's ───> every routing decision (hire, assign,
 in a card; jobs never change       job with one tap; Michael routes       release) lands in job text the same way,
 Michael forgets on restart         by jobs that match                     and Michael never routes from memory
```

### Failure modes registry
```
 CODEPATH            | FAILURE MODE                 | RESCUED? | TEST? | USER SEES?            | LOGGED?
 --------------------|------------------------------|----------|-------|-----------------------|--------
 jobChangeAsk check  | bad member, duty, second ask | Y        | Y (2) | ordinary question     | Y (job-change-ask-invalid)
 revise run          | timeout, overload, malformed | Y        | Y (4) | error, Try again      | Y (existing)
 revise run          | one time task                | Y        | Y (6) | one time task line    | Y (answer)
 save role           | registry write fails         | Y        | Y (5) | couldn't save         | Y (existing)
 save job            | moved since the run          | Y        | Y (5) | new lines             | N (existing behavior)
 answer after save   | sendAnswer fails             | Y        | Y (7) | card again, no change | Y (answer on retry)
 member archived     | ask left open                | Y        | Y (8) | card leaves           | Y (member-deleted)
 Michael prompt      | ask never raised             | N        | Y (1) | old behavior          | N
```
The last row is the prompt's own reliability: no rescue beyond the prompt test, and D3 means Michael raises the card the next time the mismatch shows. Not a silent gap: the owner still sees the work routed in chat. 0 CRITICAL GAPS.

### Diagrams
System architecture (Section 1), data flow with shadow paths (Sections 2 and 4), the ask's states (below), error flow (Section 2 table). No deployment sequence or migration: none needed (Section 9).
```
 job change ask:  raised ──> drawn as card ──> Use it ──> answered "Used" ──> Michael closes as done
                     │             │       └─> Not now ─> answered "Not now" ─> Michael: once only
                     │             └─> one time task ──> Not now only
                     ├─> invalid ──> drawn as question (+ one note to Michael)
                     └─> member archived ──> withdrawn (member-deleted)
 Impossible: Used without a save (the answer is sent only after the save returns applied or nothing changes).
```
Stale diagram audit: the draft's flow diagram above says "update analysis" and "Use it: saves job and role line"; still accurate with M1.

### Reality rows
- REALITY: premise-table pass 9 claims checked, unverified=0 (hive.ts:422, hive.ts:428, hive.ts:6517, hive.ts:6521, workStyleOffers.ts:58, EditAgentModal.tsx:264, hive.ts:4467, AskMeTab.tsx:220, foundations.ts:903); two draft claims corrected (M1, M9)
- REALITY: already-done pass no job change ask exists on the running branch (src/shared/askMeRouting.ts:156 has no job-change kind)
- REALITY: surface-check pass no CLI or route named; IPC reused: hivePatchAgentRole (EditAgentModal.tsx:268), workStyleRevise (WorkStyleUpdateCards.tsx:70)
- REALITY: binding-decisions pass R7b approved 2026-11-07 (docs/designs/office-architecture-review.md:48) is what this plan implements; overlap advice rule kept (M2)
- REALITY: numbers pass duty 10 to 600 characters [estimated, design choice], cards 1 per member [design]
- REALITY: deferred-asks pass no linked issue; owner question 2026-12-10 fully answered
- REALITY: pr-count pass one change on the running branch, shipped with 0.5.9

### Implementation tasks
- [ ] **T1 (P1, human: ~2h / CC: ~15min)** — hive.ts — Michael's rule: replace NO_FIT_OPTIONS and both no fit rules with the amended rule text
  - Surfaced by: D1, D2, D3, M7
  - Files: src/main/hive.ts, test (new) test/job-change-ask-rule.test.cjs
  - Verify: test 1 red then green
- [ ] **T2 (P1, human: ~2h / CC: ~15min)** — askMeRouting.ts — `jobChangeAsk()` check and the oldest open ask per member
  - Surfaced by: M3, M5, M8
  - Files: src/shared/askMeRouting.ts, test/job-change-ask.test.cjs
  - Verify: test 2
- [ ] **T3 (P1, human: ~3h / CC: ~20min)** — shared save — lift Edit agent's save into one helper; Edit agent uses it unchanged
  - Surfaced by: M1
  - Files: src/renderer/src/components/EditAgentModal.tsx, src/renderer/src/shell/saveJobChange.ts (new)
  - Verify: test 9 and the existing Edit agent tests
- [ ] **T4 (P1, human: ~4h / CC: ~30min)** — the card — JobChangeAskCard on Ask me with run, overlap, Use it, Not now, one time task, answer retry
  - Surfaced by: M2, M5, M6, M10, D1
  - Files: src/renderer/src/components/JobChangeAskCard.tsx (new), src/renderer/src/components/AskMeTab.tsx, src/renderer/src/i18n/en.json
  - Verify: tests 3 to 7
- [ ] **T5 (P1, human: ~1h / CC: ~10min)** — hive.ts — memberDeleted withdraws job change asks for that member; bad ask note to Michael and log entry
  - Surfaced by: M4, M9, Section 8
  - Files: src/main/hive.ts
  - Verify: test 8
- [ ] **T6 (P2, human: ~30min / CC: ~5min)** — docs — docs/FEATURES.md line for 0.5.9
  - Surfaced by: versioning rule
  - Files: docs/FEATURES.md
  - Verify: read

### Completion summary
```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | HOLD SCOPE                                  |
  | System Audit         | 2 draft claims wrong (save path, archive)   |
  | Step 0               | HOLD SCOPE; D1, D2, D3 answered             |
  | Section 1  (Arch)    | 4 issues found (M1, M2, M7, M9)             |
  | Section 2  (Errors)  | 7 error paths mapped, 0 GAPS                |
  | Section 3  (Security)| 0 issues found, 0 High severity             |
  | Section 4  (Data/UX) | 6 edge cases mapped, 0 unhandled            |
  | Section 5  (Quality) | 1 issue found (duplicate save, M1)          |
  | Section 6  (Tests)   | Diagram produced, 0 gaps (9 tests)          |
  | Section 7  (Perf)    | 0 issues found                              |
  | Section 8  (Observ)  | 1 gap found (bad ask log entry, added)      |
  | Section 9  (Deploy)  | 0 risks flagged                             |
  | Section 10 (Future)  | Reversibility: 4/5, debt items: 0           |
  | Section 11 (Design)  | 0 issues                                    |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (4 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 7 rows, 0 CRITICAL GAPS                     |
  | Failure modes        | 8 total, 0 CRITICAL GAPS                    |
  | TODOS.md updates     | 0 items proposed                            |
  | Scope proposals      | 0 proposed, 0 accepted (HOLD)               |
  | CEO plan             | skipped by mode                             |
  | Outside voice        | codex (deepseek-review), unavailable: timeout|
  | Lake Score           | N/A (no scored questions)                   |
  | Diagrams produced    | 4 (architecture, data flow, states, error)  |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows, 0 unverified                      |
  +====================================================================+
```

Approval readiness: PASS (M1 to M10 under the owner's standing rule of 2026-10-27 and the overlap advice rule; D1 "Hand over once (recommended)", D2 "A card for each (recommended)", D3 "When it shows up (recommended)", all 2026-12-10).

## Eng review, 2026-12-10

Target: this plan (named by the owner: "Yes, eng review"). Report file: this file.

### Scope Challenge
A. What already solves each part:
- Opening Edit agent with a change already typed exists: the store's `editRequest` with `change` (AgentDetailPanel.tsx:46) passes `initialChange` to EditAgentModal (EditAgentModal.tsx:63, :488 `initialTyped={initialChange}`).
- Edit agent's run is the owner change run: `runChange` (EditAgentModal.tsx:179) passes live handoffs, `askHome` and no `update` flag. The pack card's run passes `update: true` (WorkStyleUpdateCards.tsx:70), which main reads as "an app update (WORK_STYLE_UPDATES), not the owner's own change" (workStyleConvert.ts:145). The CEO review's test 4 (`update: true`) is therefore wrong for an owner decision: correction E1 below.
- `applyChange`, `checkOverlap`, `homeChoices`, `undoChange` are closures over the modal's state (EditAgentModal.tsx:204 to 300), and test/edit-agent-change.test.cjs:75 reads `applyChange` from that file's source text.
- The board pass already notes Michael on fixed cards (`tell`, hive.ts:4730, keyed by card conversation): the place for a bad ask note (refines M4).
Complexity: the CEO plan's inline card needs 8 source files and 2 new pieces (the card and a shared job change hook): the gate trips. Structure is a code arrangement choice, auto decided under the owner's rule (never ask file or module layout; pick the recommended one): the arrangement follows D4.
Scope Challenge result: scope accepted as is.

### Decision ledger (eng)

#### E1: run the analysis as an owner change, not an app update
Finding: 1, CRITICAL, confidence 9/10, workStyleConvert.ts:145 `/** An app update (WORK_STYLE_UPDATES), not the owner's own change. */`, reviewer
Plan baseline: CEO review Section 6 test 4, `changes:[duty]`, `update:true`
Runtime evidence: `update` adds the pack routing lines and app update framing (workStyleConvert.ts:267); Edit agent's run omits it and passes handoffs and askHome (EditAgentModal.tsx:179 to 196)
State: approved (factual correction, follows the owner approved M1 and M2: the card uses Edit agent's job change)
Accepted scope: the run is Edit agent's `runChange` with the duty as the change; no `update` flag

#### E2: the bad ask note comes from main's board pass
Finding: 2, INFORMATIONAL, confidence 8/10, hive.ts:4730 `const tell = (note: { subject: string; body: string }, cardId: string): void => {`, reviewer
Plan baseline: M4, "reuse the app note path (foundations.ts:903)"
Runtime evidence: the renderer cannot message Michael; main's board pass already tells Michael about fixed cards, once per change of the guard state
State: approved (standing rule 2026-10-27)
Accepted scope: main checks job change asks with the shared `jobChangeAsk` when the board changes and tells Michael once per card and ask, plus the `job-change-ask-invalid` log entry

#### D4: where the owner reviews the change
Finding: 3, INFORMATIONAL, confidence 8/10, EditAgentModal.tsx:259 `const applyChange = async (ok: ReviseOk, change: string, from: string)`, reviewer
Plan baseline: CEO plan "The card": the review drawn inline on the Needs you card, like the pack update card (not a separate owner answer)
Runtime evidence: Edit agent already opens with a change typed (AgentDetailPanel.tsx:46, EditAgentModal.tsx:488); an inline card needs Edit agent's run, overlap check, save and home choices moved out of the modal into one shared piece, and the source text test at test/edit-agent-change.test.cjs:75 moved with them
Comparison grid:
Choice | Current | A | B
Where the exact lines show | inline on the card (plan) | inline on the card | in Edit agent, opened from the card with the duty typed and the review started
Overlap note, Undo, handoff lines | Edit agent's (M1, M2) | same, through a shared piece | same, Edit agent itself
Not now | on the card (D1) | on the card | on the card
Answering Michael | after Use it | after Use it on the card | after Apply in Edit agent, the card answers itself
Code | | about 8 files, 2 new pieces, about 130 lines moved out of Edit agent | about 6 files, no new pieces, about 60 lines added
Ways to change a job | one (Edit agent) | two screens, one shared piece | one
Question D4:
D4, where you review the change. When Michael raises "Change to Ryan's job", where should you see the exact lines and tap to save? Project: the job change card. In plain words: either the card shows the lines right there on Needs you, like a pack job update, or the card has one button that opens Ryan's Edit agent with the change already typed and the review running. Stakes: the inline card moves Edit agent's job change steps into a shared piece, so the job change code that just changed for #804 moves again. Recommendation: B, because Edit agent stays the one place a job changes, with its overlap note, Undo and the same saving steps, for less than half the code; the card still stays on Needs you until you decide.
Header: Review where
Options:
A) On the card
The card shows the added, changed and removed lines itself, with Use it and Not now, like a pack job update. Effort M (human about 1 day, CC about 45 min), medium risk: Edit agent's job change steps move into a shared piece both use. Pro: you never leave Needs you. Pro: looks like the pack update card. Con: more code to change and test, and two screens to keep alike.
B) In Edit agent (recommended)
The card shows Michael's sentence with Review the change and Not now; Review the change opens Ryan's Edit agent with the change typed and the review running, and Apply there answers the card. Effort S (human about 3 hours, CC about 20 min), low risk. Pro: one place to change a job, nothing moved. Pro: overlap note, Undo and saving are exactly Edit agent's. Con: one extra window to open.
State: approved
Actual answer: A) On the card (owner answer D4, 2026-12-10)
Accepted scope: the review is drawn inline on the Needs you card with Use it and Not now; Edit agent's run, overlap check, save, Undo and home choices move into one shared piece (`useJobChange`) that Edit agent and the card both use, with Edit agent's behavior unchanged
History: recommendation was B (In Edit agent); owner chose A

#### Structure (auto decided)
Original arrangement for A: one shared hook `src/renderer/src/shell/useJobChange.ts` (run, checkOverlap, apply, undo, homeChoices, nameOf for one member), EditAgentModal moved onto it, and `JobChangeAskCard.tsx` using it. No smaller arrangement keeps A without a second copy of the save. Decided under the owner's rule "never ask file or module layout; pick the recommended one" (memory, 2026-10). Pending remedies not decided here: none.

#### E3: a one time task found on the card does not send a second task
Finding: 4, INFORMATIONAL, confidence 8/10, EditAgentModal.tsx:273 `if (ok.oneTimeTask && !agent.isGod) {`, reviewer
Plan baseline: M6 (the card says one time task and offers only Not now)
Runtime evidence: Edit agent's save sends a first task card to Michael for a one time task; on the job change card Michael has already handed the work over, so a second card would duplicate it
State: approved (standing rule 2026-10-27; keeps M6)
Accepted scope: the hook's apply takes `sendOneTime` (Edit agent true, the card false)

#### E4: regression contract for moving Edit agent's job change
Finding: 5, CRITICAL (regression rule), confidence 9/10, test/edit-agent-change.test.cjs:75 `const apply = src.slice(src.indexOf('const applyChange = async'), src.indexOf('const undoChange = async'));`, reviewer
Plan baseline: CEO review test 9, "Edit agent still saves exactly as before through the shared helper (regression)", approved under the owner's rule on test shape (2026-10-27)
Runtime evidence: 8 tests in edit-agent-change.test.cjs and the job layout and convert progress tests read EditAgentModal.tsx source text
State: approved (carried forward)
Accepted scope: behavior to preserve: Edit agent's run (handoffs, askHome, lead), overlap note, role first save, Undo, one time task card, status lines; intended differences: none; assertions: every existing source text test is retargeted to useJobChange.ts with the same expectations and stays green, plus one test that EditAgentModal calls the hook rather than its own copies

### Section 1, Architecture
Two shapes compared in D4 (inline card with a shared hook, or a card that opens Edit agent); the owner picked inline. Depth argument for the hook: one module hides the run, overlap, save, Undo and home choices behind one call per member, and both screens become thin.
Red flags checked: shallow module (no: one hook, five actions), information leakage (the save rule lives once), split ownership (the store stays the only owner of the member), two ways to do one task (avoided by the hook), hand synced list (none). No other flags.
```
 Michael ──tasks.json──> main board pass ──jobChangeAsk (shared)──> bad? tell Michael once + log (E2)
                              │
                              └─ memberDeleted withdraws (M9)
 renderer AskMeTab ──jobChangeAsk──> JobChangeAskCard ──useJobChange(member)──┬─ run (owner change, E1)
                                         │                                    ├─ checkOverlap
                                         │                                    ├─ apply (sendOneTime false, E3)
                                         │                                    └─ undo
                                         └─ sendAnswer "Used: ..." | "Not now: ..." ──> Michael
 EditAgentModal ──useJobChange(member)── same actions, sendOneTime true
```
Findings: [CRITICAL] (9/10) workStyleConvert.ts:145 run mode (E1, corrected). [INFORMATIONAL] (8/10) hive.ts:4730 note path (E2). Dispositions: E1 approved, E2 approved, D4 approved (A).

### Section 2, Code quality
[INFORMATIONAL] (8/10) EditAgentModal.tsx:273 one time task sends a second card (E3, approved). The hook removes about 130 lines from EditAgentModal and adds about 150 in the hook; the card adds about 120 (estimates). No other issues. Dispositions: E3 approved.

### Section 3, Tests
```
CODE PATHS                                              USER FLOWS
[+] hive.ts Michael prompt                              [+] Owner answers a no fit ask
  └── [GAP] job change ask rule, both texts (T1)          └── [GAP] card appears for the member (T1, T3)
[+] askMeRouting.ts jobChangeAsk                        [+] Card on Needs you
  ├── [GAP] valid, unknown, archived, lead, Research      ├── [GAP] runs on open, shows lines (T4)
  ├── [GAP] duty 9 / 10 / 600 / 601 characters            ├── [GAP] overlap note shown (T4)
  └── [GAP] second ask for one member (T2)                ├── [GAP] Use it saves, answers Used (T5)
[+] main board pass                                     ├── [GAP] Not now answers, saves nothing (T5)
  └── [GAP] bad ask: one note, one log entry (T5)         ├── [GAP] moved: runs again (T5)
[+] memberDeleted                                       ├── [GAP] one time task: Not now only (T6)
  └── [GAP] withdraws job change ask (T8)                 └── [GAP] answer fails after save, retry (T7)
[+] useJobChange (moved code)                           [+] Edit agent
  ├── [★★★ TESTED, retarget] edit-agent-change.test.cjs  └── [★★★ TESTED, retarget] change, apply, undo (E4)
  └── [GAP] Edit agent uses the hook (E4)
LLM: prompt text only; no eval suite exists for Michael's prompt; prompt tests are the gate.
COVERAGE: 2/17 paths tested today (12%) | after the plan: 17/17
```
Value cards (one per new test):
- T1 Value: protects=Michael raises a job change ask after a member pick, Not now means once only; fails_when=the rule text is dropped or reverts to Edit agent only; why_new=no test reads the no fit rule's follow up; seam=none; no_claim=Michael's real behavior (prompt text only)
- T2 Value: protects=only valid asks become cards; fails_when=a Michael, assistant or unknown member ask is drawn as a card; why_new=new predicate; seam=none; no_claim=none beyond protects
- T3 Value: protects=a job change ask renders the card and a bad one a question; fails_when=AskMeTab drops the kind or shows it twice; why_new=new row kind; seam=none; no_claim=rendering in Electron (source and unit)
- T4 Value: protects=the run is an owner change with overlap; fails_when=update:true or no checkOverlap is passed; why_new=E1; seam=none; no_claim=revise quality (mocked IPC)
- T5 Value: protects=Use it saves then answers, Not now saves nothing, moved reruns, bad ask tells Michael once; fails_when=the answer goes before the save or Not now saves; why_new=new card; seam=none; no_claim=disk race with Michael (merge rules already tested)
- T6 Value: protects=no second task for a one time duty; fails_when=sendOneTime is true on the card; why_new=E3; seam=none; no_claim=none beyond protects
- T7 Value: protects=no double save after a failed answer; fails_when=reopening saves again; why_new=M10; seam=none; no_claim=none beyond protects
- T8 Value: protects=archiving a member withdraws its job change ask; fails_when=memberDeleted only checks raisedBy; why_new=M9; seam=none; no_claim=none beyond protects
- E4 Value: protects=Edit agent's job change unchanged after the move; fails_when=a moved line changes; why_new=retargets the existing source tests; seam=none; no_claim=none beyond protects
Tests made obsolete: none (the Edit agent source tests are retargeted, not retired).

### Section 4, Performance
Opening a card runs the revise call and two overlap checks (hireCheckDistinct before and after), as Edit agent does; results kept for the app session per member and job fingerprint, so reopening costs nothing. Nothing runs for a card never opened. No issues found.

### Outside voice
See the report below.

### Outside voice (codex, deepseek-review profile, completed)
| # | Severity | Finding | Verdict | Disposition |
|---|---|---|---|---|
| OV1 | Critical | Used and Not now would go to the card's assignee, not Michael | false: `raiserOf` returns `raisedBy` first and `MICHAEL_ID` is `'god'` (askMeRouting.ts:12, :24 to 25); the department colour line it cited (AskMeTab.tsx:250) does not route answers | rejected with evidence; T5 also asserts the answer's recipient is Michael |
| OV2 | High | E2's note path not named | partly right: the hook is `guardBoard` (hive.ts:4703), the fleet tick board pass whose `tell` is at :4730, deduped through guard state like `noticeAsked` (cardGuards.ts:64) | E2 refined: a `jobChangeTold` guard key, approved under the standing rule |
| OV3 | Medium | Draft text still names `adoptWorkStyleOffer` and excludes Research | right | draft lines annotated in place (factual correction) |
| OV4 | Medium | A second ask is still answerable as a question | right, by design (M8): the answer reaches Michael, who merges it | no change |
| OV5 | Medium | Role words for Pam's duty versus the name check | no conflict: the owner rule and D2 both want role words, never names | no change |
| OV6 | Low | The hook's boundary is unspecified | right | E5 below, approved under the standing rule |

#### E5: the hook's boundary
`useJobChange(agentId)` reads config, the manager's name, teammates, the QuickBooks role default and whether the member is a lead itself, and returns `run`, `checkOverlap`, `apply(ok, change, from, {sendOneTime})`, `undo`, `homeChoices`, `nameOf`. It returns results ('applied', 'moved', 'failed', 'undone', 'undoFailed'); each screen keeps its own status line and focus. State: approved (standing rule 2026-10-27).

### Failure modes (eng)
| Path | Production failure | Test | Owner sees |
|---|---|---|---|
| hook run | Windows timeout as in #803 and #804 | existing error state tests | error, Try again |
| hook apply | role save fails | T5 | couldn't save, nothing changed |
| card answer | send fails after save | T7 | card again, then Nothing changes |
| board pass | Michael writes a malformed ask | T5 | an ordinary question |
No critical gaps.

### Worktree parallelization
| Step | Modules touched | Depends on |
|---|---|---|
| Michael's rule | src/main (hive prompt) | none |
| Ask check, board pass, memberDeleted | src/shared, src/main | none |
| useJobChange and Edit agent | src/renderer/shell, components | none |
| The card and Ask me | src/renderer/components | useJobChange, ask check |
Lane A: Michael's rule, then the ask check and board pass (both src/main). Lane B: useJobChange and Edit agent, then the card. Launch A and B, merge both, then run the full suite. Conflict flag: none (disjoint folders). In practice one session builds it in order.

### Implementation tasks (eng additions; CEO T1 to T6 stand, amended)
- [ ] **T3 amended (P1, human: ~4h / CC: ~25min)** — useJobChange — move Edit agent's run, overlap, apply, undo, home choices into the hook; Edit agent uses it; retarget the source tests (E4)
  - Surfaced by: D4, E4
  - Files: src/renderer/src/shell/useJobChange.ts (new), src/renderer/src/components/EditAgentModal.tsx, test/edit-agent-change.test.cjs
  - Verify: npm test, Edit agent change, apply and undo by hand
- [ ] **T4 amended (P1, human: ~4h / CC: ~30min)** — JobChangeAskCard — inline review through the hook with owner change run (E1) and sendOneTime false (E3)
  - Surfaced by: D4, E1, E3
  - Files: src/renderer/src/components/JobChangeAskCard.tsx (new), AskMeTab.tsx, en.json
  - Verify: tests T3 to T7
- [ ] **T5 amended (P1, human: ~1h / CC: ~10min)** — main board pass bad ask note (E2) and memberDeleted (M9)
  - Surfaced by: E2, M9
  - Files: src/main/hive.ts
  - Verify: tests T5, T8

Approval readiness (eng): PASS (E1 correction of M1 and M2; E2 with OV2's refinement, E3, E5 under the standing rule 2026-10-27; E4 carried from CEO test 9 under the same rule; D4 owner answer "On the card", 2026-12-10; structure under the owner's no layout questions rule).

### Completion summary (eng)
- Step 0: Scope Challenge — scope accepted as-is
- Reality rows: 7/7 applicable rows emitted, 0 unverified premises
- Architecture Review: 2 issues found (E1, E2)
- Code Quality Review: 1 issue found (E3)
- Test Review: diagram produced, 15 gaps identified (all planned as T1 to T8 and E4)
- Performance Review: 0 issues found
- NOT in scope: written (CEO section stands; nothing new deferred)
- What already exists: written (Scope Challenge A)
- TODOS.md updates: 0 items proposed to user
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: codex (deepseek-review, deepseek-v4-pro), completed, 6 findings: 3 applied (OV2, OV3, OV6), 1 rejected with evidence (OV1), 2 no change (OV4, OV5)
- Parallelization: 2 lanes, 2 parallel / 0 sequential
- Lake Score: N/A (no completeness scored questions)

REALITY: premise-table pass 11 claims checked, unverified=0 (EditAgentModal.tsx:63, :179, :204, :259, :273, :488; AgentDetailPanel.tsx:46; workStyleConvert.ts:145; hive.ts:4703, :4730; askMeRouting.ts:24)
REALITY: already-done pass no useJobChange or job change ask on the branch (src/shared/askMeRouting.ts:156)
REALITY: surface-check pass IPC reused: workStyleRevise, hireCheckDistinct, hivePatchAgentRole, hivePatchTask (EditAgentModal.tsx:186, :221, :268; AskMeTab.tsx:384)
REALITY: binding-decisions pass D1 to D4 and the overlap advice rule kept; owner's no layout questions rule applied to structure (docs/designs/job-change-after-assignment.md ledger)
REALITY: numbers pass duty 10 to 600 characters [design], line counts [estimated]
REALITY: deferred-asks pass no linked issue
REALITY: pr-count pass one change on the running branch for 0.5.9

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | codex (deepseek-review), plan review | Independent 2nd opinion | 2 | completed (eng run); unavailable (CEO run, five minute limit) | 6 findings; 6 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | ISSUES OPEN (all resolved into tasks) | 3 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **OUTSIDE COVERAGE:** codex with the deepseek-review profile (deepseek-v4-pro). CEO phase: unavailable (no report within five minutes). Eng phase: completed, 6 findings, all dispositioned.
- **CROSS-MODEL:** both reviews flagged the hook boundary and the bad ask note path (agreement); the outside voice's answer routing claim was disproved by askMeRouting.ts:12 and :24 to 25.
- **VERDICT:** CEO CLEARED. Eng Review logs ISSUES OPEN because its 3 findings count as mapped work (E1, E2, E3, each approved into T3 to T5); no open decisions, ready to implement.

NO UNRESOLVED DECISIONS
