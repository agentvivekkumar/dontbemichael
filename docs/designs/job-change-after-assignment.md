# A job change card after the owner gives a member new standing work

Draft plan, 2026-12-10. Status: owner asked for the plan ("Yes, plan it"); not reviewed, not built.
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
- `member` is a current, unarchived member, not Michael or Research.
- `duty` is 10 to 600 characters, no member names other than Michael's (the no agent names rule; the revise prompt already enforces it on output).
- At most one open job change ask per member: a second one for the same member is refused with "add the duty to the open ask for <member>" so the owner reviews one change per member.

### The card

The pack update card's review (WorkStyleUpdateCards.tsx: JobChangeReview with an update mode revise, `changes: [duty]`), with Michael's `q` as its first line:

- Title: "Change to {{name}}'s job".
- First line: Michael's bold sentence.
- On open: the analysis runs once (kept for the app session, as the pack card does), with the existing steps and live words.
- Body: Adds to {{name}}'s job / Changes / No longer in it / What {{name}} handles, or "Nothing changes for {{name}}: the job already covers this."
- A clash the analysis finds asks its question in the card, as today.
- Buttons: Use it, Not now. Nothing saves before Use it.

Use it saves through the same path as the pack card (`adoptWorkStyleOffer`, workStyleOffers.ts:58): Work style and role line, the previous job kept for Undo, refused as "moved" when the member's job changed since the analysis began. It also records the duty in the member's change history (`jobChanges`), so a later pack update reapplies it. Then the app answers the ask ("Used: <first summary line>" or "Not now: <name>'s job stays as it is"), which sends Michael the usual OWNER ANSWER request.

### Michael's rule (text change)

`NO_FIT_OPTIONS` and both no fit rules change from "the owner does it in Edit agent" to:

> When the owner gives work that recurs (a record, a standing job, a kind of request that keeps coming) to an existing team member, in an option or in their own words, hand them the work and, in the same turn, raise one job change ask for that member: {"kind": "job-change", "member": ..., "duty": ..., "q": ...}. Route that work to them from then on, even before the owner decides the card. When the answer comes, close the card as done.

## Behavior changes (agent and orchestration)

| Who | Rule today | Proposed | What the owner sees |
|---|---|---|---|
| Michael | After a no fit answer that picks a member: hand the work over and say the owner assigned it; the job change is the owner's own step in Edit agent | Also raise one job change ask for that member, whatever form the answer took | A "Change to Ryan's job" card on Needs you right after answering |
| App (Ask me) | Draws foundation, report and notice asks specially; any other ask is a question card | Draws a job change ask as a job change card with the exact lines; answers the ask on Use it or Not now | One tap to make the job match the decision |
| Member given the work | Learns the duty from Michael's message only | Gets it in its Work style and role line once the owner taps Use it | Routing and the member's own sessions stay right after a restart |

## Open questions for the owner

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
| Member archived before the owner decides | The ask is withdrawn as "member-deleted" (existing dismissal path) |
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
