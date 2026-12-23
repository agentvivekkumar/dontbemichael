# A reply card shows the email of the person it answers

Status: built 2026-12-23 (CEO reviewed the same day); ships in 0.7.2
Branch: mit/review-pr-878-f3dc63
Follows: [reply-card-last-email.md](reply-card-last-email.md) (A1, F2, M1), [mixed-topic-messages.md](mixed-topic-messages.md)

## Problem (owner, 2026-12-23)

"something is wrong here, there were many people in the email and the email is now going to just one person. why?"

The card was a reply to one person in a conversation that began as a group email. The reply was addressed correctly:
that person had written to the business alone. The card made it look wrong, because "Their last email" and "Their asks"
came from another person's older group email.

## What happens today (evidence)

| Premise | Claim | Receipt | Verdict |
|---|---|---|---|
| P1 | The email being answered had one recipient, the business mailbox, and no Cc | the member's mail read of 2026-12-23 07:08 UTC (office data, read only) [measured] | verified |
| P2 | The card named that email in `answers`, yet kept an older email from another person as `theirLast` | office data `mail-proposals.json` [measured] | verified |
| P3 | The finder starts at the email the reply threads on (ours), walks back to the first outside sender, then looks for newer mail **only from that same sender**. A different person who wrote back is never found | `src/main/mail.ts:1394-1409` | verified |
| P4 | The reply parts check starts from what the finder returns, so it read the older email and never the new question. A reply that ignored the question would have passed | `src/main/mail.ts:2637-2660`; reproduced with made up mail 2026-12-23 | verified |
| P5 | The members' `answers` link is not used by the finder when the reply also threads on one of our own sends | `src/main/mail.ts:2609-2614` | verified |
| P6 | 1 of the 13 cards in this office that hold both links disagrees between them | office data, count script [measured] | verified |
| P7 | 6 past replies answered an email with more than one outside person on it; none left anyone out | office data matched with the members' mail reads [measured] | verified |
| P8 | Nothing would show it if one did: the card lists To and Cc of the reply only, and a member that sends only from a mailbox cannot see who was on the email | `src/renderer/src/components/MailProposalCards.tsx:195-198`, `resources/md-mail-mcp.cjs:83` | verified |

unverified=0

## Mode

HOLD SCOPE: a fix to a rule already approved (A1, F2). Taken under the owner's standing rule that plan reviews settle
small mechanics and ask only about behavior or scope.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| GRP-1 (CEO, Step 0) | Which email the card and the check use in a group conversation, and whether the card says who was left out (P3, P4, P8) | Another person's older email; nothing about people left out | A: the right person's email, plus a line naming anyone left off; B: the right person's email only; C: A, and the member must also say why it left someone off | approved (A) | D1, owner, 2026-12-23: "Fix it, add the line (recommended)" |
| M1 to M8, review | Small mechanics below | As written | | approved | Owner's rule of 2026-10-27 (reviews settle small mechanics) |

## Answered: GRP-1 (D1 = A, 2026-12-23)

```text
Commitment | Source or pending | Current | A | B | C
Card shows the email of the person being answered | owner ask 2026-12-23 | no | yes | yes | yes
Check reads that person's asks | F2, approved 2026-12-18 | no | yes | yes | yes
Owner sees who was on the email but not on the reply | pending | no | yes | no | yes
Member must give a reason for leaving someone off | pending | no | no | no | yes
Who the reply goes to | member's choice, owner approves | same | same | same | same
```

## What gets built

```
 To: ann@example.com
 Their last email   [ Ann Lee, 21 Dec ]          the person being answered
 Our last email     [ Ops, 21 Dec ]              only when ours is newer, as today
 Not on this reply: Sam Lee, Kim Roy  (i)        only when someone is left out
```

| # | Mechanic | Why |
|---|---|---|
| M1 | **Who is being answered**, in order: the sender of the email the reply starts at, when they are outside the business (today's rule, unchanged); else the sender of the email the member named in `answers`, when it is outside, in the same mailbox and can be read; else whoever the reply goes to | The member already says which email it answers. Today that is ignored as soon as the reply also threads on one of our own sends, which every member that sends only must do |
| M2 | **Their last email** is that person's newest in the conversation: the named one, or a newer one from them that references the start email. When the named email is not in the start email's thread, their newest with the same subject counts too | Keeps the 18 Dec fix: they may have written again since, or a broken thread may hide it |
| M3 | Nobody named: walk back through the thread to the newest email from someone on the reply, or a newer one from anyone on it. If the walk finds none, the newest from someone on the reply that answers ours or has the same subject. None of them wrote: the newest email not ours, as before | A member that names nothing gets the right card too |
| M4 | The named email is read before the walk back. When it settles who is answered, the walk is skipped. The limits stay: 6 emails read, 5 hits a folder, 10 seconds in all | No extra time; usually fewer reads than today |
| M5 | The check starts from the same email (already so, F2), so it reads that person's asks | One finder, one answer |
| M6 | **Not on this reply** is worked out when the card is filed, from the email in "Their last email": its From, To and Cc, less the business's own connected addresses and less the reply's To and Cc. A sender whose Reply-To address is on the reply counts as reached. No email found, nothing shown | Website forms send from one address and ask for replies at another; without the Reply-To rule each would show a false line |
| M7 | The line shows up to 3 names (the address when there is no name), then "and N more"; the info icon lists the first 12 with their addresses (changed at build from 50: the bubble ran off the screen). Names are outside text: cleaned, cut and kept in their own text direction like the other card labels | A name can be made to look like an address or an instruction; the address is always one click away |
| M8 | Kept on the card as `leftOut`. The member is told nothing of it, as with everything else the app reads for the card. Cards already waiting do not change | Sends only access stays as it is |

Words: `emailTab.notOnReply` "Not on this reply: {{people}}", `emailTab.notOnReplyMore` "{{people}} and {{count}} more".

Approval readiness: PASS. GRP-1 (D1); M1 to M8 (owner's 2026-10-27 rule).

```
 reply starts at an email
        |
   from outside? -- yes --> that sender (today)
        | no, it is ours
   named an email, outside, same mailbox, readable? -- yes --> that sender
        | no
   newest in the thread from someone on the reply? -- yes --> that sender
        | no
   today's walk back, then subject search
        |
   newest email of that person --> card link, left out line, reply check
```

## Behavior for the team

| Who | Today | Proposed | What the owner sees |
|---|---|---|---|
| The reply check, for every member | In a group conversation it can read another person's older email | It reads the email of the person being answered | A reply that skips that person's question goes back to the member first, as your every part rule says |
| Members | No change | No change: they still choose who a reply goes to | A line when someone who was on the email is not on the reply |

## Review sections

1. **Architecture.** One finder keeps serving the card and the check. One new field on the card's record; no new store. 0 issues.
2. **Errors.** Named email gone, in another mailbox or unreadable: today's route. Time or reads run out: the card files as today and the reason is logged (`reply-last-unread`). 0 gaps.
3. **Security and privacy.** The line shows the owner addresses from the owner's own mailbox. Members and the check are not given it. Names are treated as outside text (M7). 0 issues.
4. **Data and edges.** Table below. 0 unhandled.
5. **Quality.** Who is left out is one pure function (`leftOutOf`); the order of M1 is tested through the finder on a fake mailbox. 0 issues.
6. **Tests.** Below. 0 gaps.
7. **Performance.** M4. 0 issues.
8. **Observability.** The existing `reply-last-unread` word covers a miss. A named email that is gone is not logged (changed at build): M3 then finds the same person by who the reply goes to. 0 gaps.
9. **Rollout.** Next release; revert one commit. An older version ignores the new field. 0 risks.
10. **Long term.** Reversibility 5/5. 0 debt items.
11. **Design.** One line in the block that already holds To, Cc and the two links; hidden when empty; no new color. 0 issues.

| Case | Card shows | Left out line |
|---|---|---|
| This one: group email, our reply, one person writes to us alone | that person's email | none |
| The same, but they replied to everyone and the reply goes only to them | that person's email | the others |
| Reply to the group email, to everyone | the group email | none |
| The member named our own email, or nothing | newest from someone on the reply | from that email |
| The person wrote again after the email named | their newer one | from the newer one |
| A form: From no-reply, Reply-To the customer | the form email | none |
| Someone on Bcc | cannot be known | none |
| 40 people on Cc | that person's email | 3 names "and 37 more" |

### Tests

| Behavior | Test | Rejects | no_claim |
|---|---|---|---|
| Group email, our reply, another person writes back: their email is found, named or not | `test/reply-messages.test.cjs`, fake mailbox | another person's older email on the card | real servers |
| The check then reads that person's question and not the group email | same | a skipped question passing | how the model judges |
| Named email missing, ours, or in another mailbox: today's result | same, and `test/send-on-approval.test.cjs` | a card that fails to file | |
| The 18 Dec cases (broken thread, wrote again, teammate's mailbox) | the existing tests, unchanged | a regression | |
| Who is left out: our addresses, Reply-To, capitals, a repeated address | pure function, unit test | a false or missing name | |
| The line is on the card only when someone is left out; more than 3; the member's answer holds none of it | `test/email-chip.test.cjs`, `test/send-on-approval.test.cjs` | a line with nobody, a leak to the member | layout |
| The card on a test page: none, two, forty | looked at by hand | | the running app |

### Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| finder | The named email is gone | M3 | yes | the right card in most cases | no |
| finder | Out of time or reads | files without the links | yes, existing | "Replying to", as today | yes |
| left out | The found email has no To or Cc | no line | yes | nothing | no |

0 critical gaps.

## NOT in scope

- **A reason from the member for leaving someone off.** Offered in D1, not chosen.
- **Replies sent without a card** (Can send, or a standing approval). There is no card to put the line on; the check fix covers them.
- **Two people who each wrote back separately, answered in one reply.** The check reads the newest of the two when the member names nothing. As today; not seen in this office.
- **The card already waiting.** Its links do not change. It is addressed correctly.

## What already exists

The finder, its limits, the card rows, `addressesIn`, the business address list and the info icon are all reused. Dream
state: a card answers "who is this for, and why them" by itself; this gets there for replies.

Stale diagram audit: `reply-card-last-email.md`, M1, says "anything newer from the same people". It gets a pointer here.

## Implementation Tasks

- [ ] **T1 (P1, human: ~1d / CC: ~10min)** The finder answers for the right person
  - Surfaced by: GRP-1, M1 to M5
  - Files: `src/main/mail.ts`, `test/reply-messages.test.cjs`, `test/send-on-approval.test.cjs`
  - Verify: the group test fails before and passes after; the 18 Dec tests pass unchanged
- [ ] **T2 (P1, human: ~4h / CC: ~10min)** The left out line
  - Surfaced by: GRP-1, M6 to M8
  - Files: `src/main/mail.ts`, `src/shared/mailProposals.ts`, `src/renderer/src/components/MailProposalCards.tsx`, `src/renderer/src/i18n/locales/en.json`, `test/email-chip.test.cjs`
  - Verify: the card on a test page with none, two and forty people
- [ ] **T3 (P2, human: ~20min / CC: ~3min)** Docs: Next release line, and the pointer in the 18 Dec plan
  - Surfaced by: stale diagram audit
  - Files: `docs/FEATURES.md`, `docs/designs/reply-card-last-email.md`
  - Verify: read both

## Reality

REALITY: premise-table finding 8 premises verified, 0 unverified; the owner's premise (people were dropped) is false for this email, the card is what was wrong src/main/mail.ts:1394
REALITY: already-done pass no fix on main or this branch since the ask src/main/mail.ts:1332
REALITY: surface-check pass propose, reply_to and answers exist as named resources/md-mail-mcp.cjs:83
REALITY: binding-decisions pass A1 and F2 of the 18 Dec plan are kept and made true for groups docs/designs/reply-card-last-email.md:40
REALITY: numbers pass 1 of 13 cards, 0 of 6 replies [measured: office data, read only, 2026-12-23]; task times [estimated] docs/designs/reply-card-right-person.md:27
REALITY: deferred-asks pass no linked issue docs/designs/reply-card-right-person.md:7
REALITY: pr-count pass one PR, with the next release docs/FEATURES.md:504

## Added after the build: asks this reply is not about (owner, 2026-12-23)

"still seeing the whole answered section. the email is not being replied to any of the questions"

The card in question was filed before the fix and keeps what it was filed with. But its label was wrong in its own right:
15 asks our 21 Dec email had answered were marked "Answered", as if this one line reply answered them. "Answered before"
exists for that; the model picks the state and nothing checked it.

| # | Change |
|---|---|
| N1 | When there is an earlier reply of ours, the model also gives the words that cover each ask. If they stand only in the earlier reply, the app sets "Answered before". Both states cover an ask, so what is sent back never changes |
| N2 | A card lists only the asks this reply is about. Asks an earlier reply answered are left out, and with none left the section is hidden. An ask nobody answered always shows |

Live, through the app's own runner on made up mail, 20 runs each: 19 right before the change and 19 after, so it costs
nothing. The wrong label did not come back in those runs, so N1 is proven by its tests, not by a live before and after.

## Outside review (DeepSeek V4 Pro, plan, 2026-12-23)

It read the plan while the build was in the tree, so it judged both.

| # | Finding | Result |
|---|---|---|
| 1 | High: with nobody named, the walk stopped at the first outside sender, so a person on the reply who wrote earlier under another subject was missed | Fixed, tested |
| 2 | Medium: an `answers` link to another mailbox, with no `reply_to`, is read there | Kept: that is where the reply starts since 18 Dec, and the member learns nothing from it |
| 3 | Medium: a newer email that references the named one but not ours was missed | Fixed, tested |
| 4 | Low: a named email that is gone used one of the six reads | Fixed |
| 5 | Low: M7 said 50 people, the code keeps 12 | M7 already corrected |
| 6 | Low: an address with an apostrophe is compared without what stands before it | Kept: both sides are read the same way; it needs two people whose addresses differ only there |

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| Sections 1 to 11 | 0 open issues; 0 critical gaps |
| Outside voice | DeepSeek, completed |
| TODOS.md | 0 proposed |
| CEO plan | skipped by mode |
| Reality rows | 7/7, 0 unverified |
| Unresolved decisions | 0 |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through codex exec (owner's rule) | Independent 2nd opinion | 1 | completed | 6 findings; 6 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run for this plan | |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | |

- **OUTSIDE COVERAGE:** DeepSeek, plan review, completed, 6 findings.
- **CROSS-MODEL:** both agree on the fix; DeepSeek found two gaps in how the right email is found.
- **VERDICT:** CEO CLEARED. eng review required

NO UNRESOLVED DECISIONS
