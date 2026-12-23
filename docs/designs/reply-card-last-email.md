# Reply cards show the other person's last email

Status: CEO cleared 2026-12-18; eng reviewed 2026-12-19
Branch: mit/ceo-review-mixed-topics-57ab9a

## Problem (owner, 2026-12-18)

Kelly's card "Kelly wants to send an email" to explore@reimaginetours.com (Rob,
Reimagine Tours) has a "Replying to" link. Clicking it opens the office's own
15 Dec follow up, not Rob's last email. The owner wants to see what Rob last
wrote before approving a reply to him.

## What happens today (evidence)

| Premise | Claim | Receipt | Verdict |
|---|---|---|---|
| P1 | The card's link is `cardReplyEmail(p)`: the email the member named when the reply's thread holds it, else the email the thread answers | `src/shared/mailProposals.ts:453-458`, `src/renderer/src/components/MailProposalCards.tsx:70-71,172-176` | verified |
| P2 | Kelly's card (`mp_mxt4hui1_81d075`) threads on the office's own 15 Dec email `<a3695b...>`; she named Rob's 8 Dec email `<CAHDg5...>` as the one she answers; that email is not in the thread's References, so the card falls through to our own email | office data `mail-proposals.json` (read 2026-12-18) | verified |
| P3 | The chain back to Rob was lost at the office's 8 Dec reply `<39cf97...>`: its send record kept no References, so every later follow up threads only on our own sends | `src/main/mail.ts:2122` (references come from `email.thread`); first follow up `mp_mxoueh61` has References `[<39cf97...>]` only | verified |
| P4 | 7 of 50 reply cards across the three offices on this Mac thread on the office's own sent email; on all 7 the link opens our email; on 2 the member had named a different email | office data, count script (2026-12-18) [measured] | verified |
| P5 | The ship review of 2026-12-09 ruled the card must never show one email while the send joins another conversation | `src/shared/mailProposals.ts:446-452` | verified (binding) |
| P6 | Showing the whole conversation in the email tab (E3) was deferred on 2026-10-29: "single email first, thread after real use" | `docs/designs/original-email-view.md:71,107`, `TODOS.md:517` | verified |
| P7 | The reply parts check built today treats a reply to our own email as having nothing incoming to answer | `src/main/mail.ts:1150` | verified |

| P8 | Kelly's 8 Dec reply to Rob was a direct send (no card) under her grant; it went out with no In-Reply-To or References, because a direct send threads only on `reply_to` or the member's own send record, never on the `answers` link; only an approved card threads on it (`approvedThread`, 2026-12-08) | `src/main/mail.ts:2110-2116,2513`, `src/shared/mailProposals.ts:440-444`, send record 2026-12-08 13:39 with empty References | verified |
| P9 | The reply parts check starts from the thread before the named email (`replyStart`), so Kelly's card was checked against our own 15 Dec email: nothing incoming, Rob's email never read | `src/main/mail.ts:2129-2134,1150` | verified |

unverified=0

## Mode

HOLD SCOPE (owner D2, 2026-12-18). Keep to the card link; review the finder's failures, edge cases, tests and logging. The whole conversation view (E3) stays deferred.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| A1 (CEO, Step 0) | Which email the reply card links (P1 to P5) | The email the send threads on, which for a follow up is our own | A: their last email, found by the app, plus our last when newer; B: the member's named email first; C: A plus the whole conversation in the email tab | approved (A) | Owner D1 = "Their last email (recommended)", 2026-12-18: the link opens the other person's newest email in the conversation, found by the app at filing (thread headers, else their newest email with the same subject); a second link to our own email when it is newer; send threading unchanged. C (whole conversation, E3) not chosen and stays deferred |
| F1 (CEO, 0G HOLD root fix) | A direct reply under a grant that names the email it answers goes out unthreaded (P8), so the conversation's chain back to the sender breaks for every later follow up, in the recipient's mail too | Direct send threads only on reply_to or own send record | A: a direct send threads on its named email by the approvedThread rule; B: leave sends as they are, the card finder's subject fallback covers the card | approved (A) | Owner D3 = "A" (in chat, 2026-12-18): a reply a member sends without a card that names the email it answers joins that email's conversation by the approvedThread rule (same mailbox only; reply_to or own send record still win) |
| F2 (CEO, 0G HOLD root fix) | The reply parts check starts from the thread before the named email (P9), so a follow up threaded on our own email is checked against nothing incoming, even when the customer wrote since | Check reads the thread's email first; a reply to our own email has nothing to answer | A: the check starts from their last email (the same finder as A1); B: keep today's start | approved (A) | Owner D4 = "Check against their last email (recommended)", 2026-12-18: the reply parts check starts from the customer's last email found by the A1 finder, with our own later email as the earlier reply |

## Answered: F1 (D3 = A, 2026-12-18)
Commitment comparison:

```text
Commitment | Source/approval or pending | Current | A | B
Direct reply naming an email joins that conversation | P8 | no | yes, same rule as an approved card | no
Recipient sees our reply in their thread | P8 | no | yes | no
Card finds their last email | A1 approved | subject fallback only | headers, subject fallback kept | subject fallback only
Mail from another mailbox never threaded | 12-09 ship rule | yes | yes | yes
Mailbox reads added | none | none | none | none
```

Question: D3 — F1: Should a reply a member sends on its own also join the customer's conversation? Project: Don't Be Michael, member email sends. ELI10: Kelly's 8 Dec reply to Rob went out on its own (no card) and named Rob's email as the one it answers, but the app sent it as a fresh email with "Re:" in the subject. Rob's mail and ours both lost the link, which is why every later follow up points back only at our own emails. Since 8 Dec an approved card joins the conversation it names; a reply sent without a card still does not. Stakes: replies sent without a card land outside the customer's thread, and cards lose the customer's side. Recommendation: A because it is the same rule you already approved for cards, applied to the other way a reply leaves, and fixes the cause rather than working around it. Note: options differ in kind, not coverage, no completeness score.
Header: Own sends
A) Join the named conversation (recommended)
Effort S, low risk; a reply a member sends itself that names the email it answers joins that email's conversation, by the rule approved cards follow (same mailbox only). ✅ Fixes the broken chain at its source. ✅ The customer sees our reply in their thread. ❌ One more send path to test.
B) Leave sends as they are
Effort S (zero implementation); only the card's subject fallback finds the customer's email. ✅ No change to how mail goes out. ✅ Smallest plan. ❌ Replies sent without a card keep landing outside the customer's thread.

## Answered: F2 (D4 = A, 2026-12-18)
Commitment comparison:

```text
Commitment | Source/approval or pending | Current | A | B
A follow up that skips a newer customer email is caught | R1 to R3 (2026-12-18) | no | yes | no
Same finder as the card link | A1 approved | n/a | yes, one read for both | no
Reply to our own email with nothing new from them | P7 | passes | passes | passes
Mailbox reads added | none | 1 to 5 | none beyond A1's | none
```

Question: D4 — F2: Should the reply check read the customer's last email, not our own? Project: Don't Be Michael, reply parts check. ELI10: the check built today reads the email a reply attaches to. For Kelly's note that is our own 15 Dec email, so the check thinks Rob asked nothing. If Rob had written again with a question, Kelly's note could skip it and still pass. The finder from D1 already knows Rob's last email. Stakes: your rule that a reply covers every part does not hold on follow ups. Recommendation: A because it closes that gap with the read D1 already does. Completeness: A 10/10, B 6/10.
Header: Check start
A) Check against their last email (recommended)
Effort S, low risk; the check reads the customer's last email (and anything newer) found by the D1 finder, then our own email after it as the earlier reply. ✅ Follow ups covered by your every part rule. ✅ No extra mailbox read. ❌ A follow up whose customer email was long answered is read again (the earlier reply marks those parts answered).
B) Keep today's start
Effort S (zero implementation); the check keeps reading the email the reply attaches to. ✅ No change. ✅ Fewer words for the check to read. ❌ A follow up can skip a newer customer question and pass.

## Answered: A1 (D1 = A, 2026-12-18)
Commitment comparison:

```text
Commitment | Source/approval or pending | Current | A | B | C
Link opens the other person's newest email | owner ask 2026-12-18 | no | yes, found by the app | only when the member named it | yes, found by the app
Works when the member named nothing | owner ask | no | yes | no | yes
Works when the header chain is broken (Rob's case) | P3 | no | yes, by sender and subject | yes if named | yes, by sender and subject
Our own newer email still one click away | P2 | it is the only link | second chip | lost | in the conversation
Send threading unchanged (12-09 rule) | P5, binding | yes | yes | card can show an email outside the thread | yes
Whole conversation in the email tab (E3) | P6, deferred | no | no | no | yes
Mailbox reads | none | 1 per open | 1 to 3 at filing | none | at filing plus per open
```

Question: D1 — A1: When a reply card follows up on our own email, which email should its link open? Project: Don't Be Michael, reply approval cards. ELI10: Kelly's note to Rob is a third email in a row from us. The card links the email the reply attaches to in the thread, which is our own 15 Dec follow up, so you never see what Rob last wrote. This happens on 7 of 50 reply cards on your Mac, every time a member follows up. Stakes: you approve a follow up without seeing what the customer last said. Recommendation: A because it answers your ask on the card itself for every follow up, even when the member named nothing or the old reply lost the link to Rob, and keeps the rule that the card shows the conversation the send joins. Completeness: A 9/10, B 5/10, C 10/10.
Header: Card link
A) Their last email (recommended)
Effort M, low risk; when the card is filed the app finds the other person's newest email in that conversation (thread headers first, else their newest email with the same subject), the link reads "Rob's last email, 8 Dec", and a second link "Our last email, 15 Dec" shows when ours is newer. ✅ Works for every follow up, named or not. ✅ Send threading unchanged. ❌ One to three mailbox reads when the card is filed.
B) The email the member named
Effort S, low risk; the card links the email the member named first, the thread only when it named none. ✅ Smallest change, no mailbox read. ✅ Fixes Kelly's card today. ❌ Still opens our own email when the member names nothing, and the card can show an email the send does not join.
C) A plus the whole conversation
Effort L, medium risk; A, and the email tab also lists every message of the conversation, theirs and ours, newest first (the E3 view deferred on 29 Oct). ✅ Full context in one place. ✅ Builds the deferred view now that it has real use. ❌ More mailbox reads on every open and more failure paths.

## Approved scope

1. **A1 (D1):** a reply card links the other person's newest email in the conversation ("Their last email"), found by the app when the card is filed. When our own email came after theirs, a second link shows it ("Our last email"). How the send threads does not change.
2. **F1 (D3):** a reply a member sends without a card, naming the email it answers, joins that email's conversation by the rule approved cards already follow (`approvedThread`: same mailbox only; a `reply_to` or the member's own send record still win).
3. **F2 (D4):** the reply parts check starts from the customer's last email found by the same finder, and reads our own later email as the earlier reply.

## Small mechanics decided in review

These follow the owner's standing rule that plan reviews decide small mechanics and ask only about behavior or scope.

| ID | Mechanic | Decision |
|---|---|---|
| M1 | Finder (revised by eng E1, see Engineering review; whose email it is in a group conversation was corrected on 2026-12-23, [reply-card-right-person.md](reply-card-right-person.md)) | `MailService.lastFromThem(mailbox, start, people)`: read the start email. If it is from someone outside the office, that is the candidate. Otherwise walk its References, newest first, to the newest email not from the office's address. Then look in the inbox for anything newer from the same people that references any email in the chain. If the chain ends at our own email, search the inbox for the newest email FROM the reply's To or Cc addresses whose subject matches once "Re:" and "Fwd:" are removed. Bounded: at most 5 reads and 2 searches, 10 s in all |
| M2 | One read for both | The finder runs once at filing. `replyMessages` takes its result as the start (F2), so the card link and the check share it |
| M3 | Stored on the proposal | `theirLast {mailbox, messageId, label, at}`, and `ourLast {mailbox, messageId, at}` when the thread's email is ours and newer. The label is the sender's name, else the address, plus the date |
| M4 | Card rows | "Their last email" plus a chip (for example Rob, 8 Dec) replaces "Replying to" when found. "Our last email" plus a chip shows only when ours is newer. When nothing was found, the card shows today's "Replying to" chip (`cardReplyEmail`), unchanged |
| M5 | Cards filed before this lands | Unchanged: no lookup when the card opens |
| M6 | Finder failure (read error, timeout, too many) | The card files without `theirLast` and shows today's link. The check starts where it does today. Logged as `reply-last-unread` with a fixed reason word (not-found, timeout, too-many, unreadable), classed `none` in the failure report. A context lookup never holds a reply |
| M7 | F1 send (revised by eng E2, see Engineering review) | A direct send under a grant with `answers` in the same mailbox, and no `reply_to` or thread, sends with `thread = {inReplyTo: answers, references: [answers]}`. The send record keeps it, so later follow ups chain back to the customer |
| M8 | Group emails, new outreach | Not touched: a group email cannot answer an email (`src/main/mail.ts:2436`); new outreach has no start |

## Agent behavior changes (owner rule: list each)

| Change | Rule today | Proposed (approved) | Who | What the owner sees |
|---|---|---|---|---|
| F1 own sends join the conversation | A member's direct reply that names an email goes out as a separate email | It goes out inside that email's conversation | Any member with Can send or a standing approval | Customers see our reply in their thread; later cards find their email |
| F2 check start | A follow up is checked against our own last email | It is checked against the customer's last email | App check, every member | A follow up that skips a newer customer question comes back to the member before it reaches the owner |

Members' instructions and tools do not change.

## 0I Temporal interrogation

```
  HOUR 1 (foundations):  MailService has byMessageId, source, inFolder and replyMessages (src/main/mail.ts:1092-1180); start there
  HOUR 2-3 (core logic): the office's own address must be compared lowercased (record(id).address); Gmail puts sent mail in [Gmail]/Sent, not the inbox, so walk our side through byMessageId, not an inbox search
  HOUR 4-5 (integration): both proposals.file calls (src/main/mail.ts:2323, 2496) take theirLast/ourLast; replyStart (2129) takes the finder's result for F2; the F1 thread goes in before recordGrantSend (2118)
  HOUR 6+ (tests):       the email-chip test pins `const shown = cardReplyEmail(p)` (test/email-chip.test.cjs:71); update it with the new rows
```

Effort: human about 1.5 days / CC about 1.5 hours. No feasibility blockers.

## Review Sections

### Section 1: Architecture

```
  member propose/send (mail tool)
        |
        v
  handleMailRequest ──> lastFromThem (NEW, MailService) ──> IMAP: byMessageId, inbox search
        |                     |
        |                     +──> theirLast / ourLast ──> proposals.file ──> mail-proposals.json
        |                     |                                                  |
        |                     +──> replyMessages(start = theirLast) ──> ReplyChecker (F2)
        |                                                                         v
        +── F1: direct send + answers ──> thread from approvedThread rule   MailProposalCards
                    └──> svc.send ──> recordGrantSend (references kept)     "Their last email" / "Our last email"
```

No new service: one MailService method, two proposal fields, one card row. The coupling between the card and the check is deliberate, since they share one read (M2). Scale: the finder runs once per reply filed or sent, never per open. Rollback: remove the fields from the card; stored fields are optional and are ignored by old builds.
No issues beyond F1 and F2, which are decided.

### Section 2: Error & Rescue Map

```
  CODEPATH                    | WHAT CAN GO WRONG                  | CLASS
  lastFromThem                | mailbox signed out / network       | MailError(auth|network)
                              | start email moved or deleted       | not-found
                              | chain longer than budget           | too-many
                              | 10 s budget spent                  | timeout
  subject fallback search     | no email from them with that subj  | none found (not an error)
  F1 thread on direct send    | answers in another mailbox         | refused already (403, mail.ts:2086)

  CLASS        | RESCUED | ACTION                                   | USER SEES
  auth/network | Y       | file without theirLast, log reason (M6)  | today's Replying to link
  not-found    | Y       | same                                     | same
  too-many     | Y       | same                                     | same
  timeout      | Y       | same                                     | same
```

No catch-alls: each class maps to a fixed reason word. No gaps.

### Section 3: Security & Threat Model

- The finder reads the office's own mailbox through the app's existing connection. Nothing goes to the member (S21 already holds), so no new data reaches agents. Low risk.
- The subject fallback could pick an unrelated email from the same sender with the same subject. Impact: the owner opens the wrong email. Likelihood: low. Mitigation: To/Cc senders plus normalized subject, the newest only, and the date on the chip.
- F1 threads only within the same mailbox (the existing 403 on foreign references stands).

No High findings.

### Section 4: Data flow and interaction edge cases

```
  start id ──> read ──> from them? ──yes──> candidate ──> newer from them in inbox? ──> theirLast
                  │no                                                 
                  └──> walk References ──> found theirs? ──yes──┘
                              │no / chain ends at ours
                              └──> inbox FROM to/cc + subject ──> newest or none
  shadow paths: nil start (no thread, no answers) -> no lookup; empty References -> subject fallback;
                read error/timeout -> M6; duplicate Message-ID -> first hit; sender wrote after our email -> theirLast is newer than ourLast, so only "Their last email" shows
```

| Interaction | Edge case | Handled | How |
|---|---|---|---|
| Owner opens chip | Email since deleted | Y | Email tab's existing not-found state |
| Card re-filed after Ask for changes | New finder run | Y | Each filing looks again |
| Customer writes while card waits | Link is a few minutes stale | Accepted | Next filing or send refreshes; the check re-runs at send |
| Several customers in Cc | Newest from any of them | Y | M1 uses To and Cc |
| Our own address in Cc of their email | Not counted as ours | Y | Compare From only |

Async ordering: the finder only reads, and filing writes once, so no shared mutable state.

### Section 5: Code quality

The finder reuses `byMessageId`, `inFolder` and `source`, and replaces the early return in `replyMessages` for follow ups (src/main/mail.ts:1150) instead of duplicating the walk. Branching stays under 5 per function if the subject fallback is its own helper. No issues.

### Section 6: Tests

```
  NEW                                  | TYPE        | HAPPY                          | FAILURE                      | EDGE
  lastFromThem header walk             | unit (fake) | Rob 8 Dec via References       | read error -> reason word    | chain longer than 5 -> too-many
  lastFromThem subject fallback        | unit (fake) | broken chain finds Rob by subj | none found -> null           | Re:/Fwd: stripped; other sender ignored
  newer customer email                 | unit (fake) | they wrote after ours -> theirs| -                            | ourLast hidden when older
  proposal fields stored               | unit        | theirLast/ourLast on file()    | finder failed -> absent      | old card without fields
  card rows                            | render pin  | two rows with chips            | none -> Replying to chip     | only theirs when newer
  F1 direct send threads               | unit        | answers -> In-Reply-To set     | foreign mailbox -> 403 stays | reply_to/own record win
  F2 check start                       | unit        | check reads Rob's email        | finder fails -> today start  | nothing newer -> parts all answered before
  log kind classed                     | schema      | reply-last-unread in classes   | -                            | -
```

Every row is a regression for P2, P8 or P9. no_claim: real Gmail threading and IMAP search behavior (fake IMAP client; unit only). The live check runs in the dev office on Kelly's next follow up.

### Section 7: Performance

At most 5 reads and 2 searches per filed reply, inside a 10 s budget. These replace the reply check's own reads (M2), so the net is close to zero. Nothing runs when a card opens. No issues.

### Section 8: Observability

`reply-last-unread` with a reason word (M6), per the owner's rule that hard to diagnose reports get fixed fields. No other gaps. (Eng E4: no filing audit row exists, so none is claimed.)

### Section 9: Deployment and rollout

No migration: the new fields are optional. No flag; this rides the reply check flag (REPLY_CHECK) for F2 only. Rollback: revert the commit, and stored fields are ignored. Post deploy: on the first follow up card, the chip names the customer.

### Section 10: Long term

Reversibility 5/5. No debt. This is the base for E3 (whole conversation), which can reuse `lastFromThem`'s walk.

### Section 11: Design and UX

The owner sees the card, then the Message. The rows sit where "Replying to" is today, with the same chip style (EmailChip).

| Feature | Loading | Empty | Error | Success | Partial |
|---|---|---|---|---|---|
| Their last email | none (found at filing) | today's Replying to | today's Replying to | name and date chip | only ours newer: both rows |

```
  card ──click "Their last email" chip──> email tab (Rob, 8 Dec)
       └─click "Our last email" chip────> email tab (our 15 Dec)
```

Words: "Their last email", "Our last email" (no dashes; less verbose UI, no extra text). No design review needed: the existing chip on an existing row.

## Outside voice

Skipped. Owner rule: Codex only for adversarial review on DeepSeek, and any other use needs the owner's OK. It was skipped earlier today on the same rule.

## NOT in scope

| Item | Disposition | Reason |
|---|---|---|
| C, whole conversation in the email tab (E3) | Still deferred (TODOS.md "Show the whole conversation in the email tab") | Owner D1 chose A over C |
| B, member's named email first | Declined | Owner D1 |
| Lookup for cards filed before this lands | Not in scope | M5: no reads when a card opens |
| WhatsApp suggestion card | Not in scope | It shows the chat itself; there is no email link |

## What already exists

- `cardReplyEmail` (src/shared/mailProposals.ts:453): kept as the fallback.
- `approvedThread` (src/shared/mailProposals.ts:440): reused by F1.
- `replyMessages` and `byMessageId` (src/main/mail.ts:1092-1180): reused by the finder.
- `EmailChip` and the email tab: reused unchanged.

## Dream state delta

```
  CURRENT                       THIS PLAN                          12 MONTH IDEAL
  card links our own email  --> card links the customer's last --> email tab shows the whole conversation
  on every follow up            email; sends keep the chain;       (E3) from the same finder
                                check reads the customer
```

## Failure Modes Registry

```
  CODEPATH        | FAILURE MODE        | RESCUED | TEST | USER SEES            | LOGGED
  lastFromThem    | auth/network        | Y       | Y    | today's link         | Y reply-last-unread
  lastFromThem    | not-found           | Y       | Y    | today's link         | Y
  lastFromThem    | too-many / timeout  | Y       | Y    | today's link         | Y
  subject search  | wrong email picked  | n/a     | Y    | dated chip, wrong one| N (not detectable)
  F1 send         | foreign mailbox     | Y       | Y    | member gets 403      | existing
```

No CRITICAL GAPS.

## Implementation Tasks

- [ ] **T1 (P1, human: ~4h / CC: ~20min)** MailService: add `lastFromThem`, and have `replyMessages` start from its result
  - Surfaced by: A1, F2, M1, M2; eng E1 (inbox and archive), E3 (any business mailbox is ours), E5 (`earlierId`), E6 (one deadline), E9 (skip on a direct send when the check is off)
  - Files: src/main/mail.ts
  - Verify: node --test test/reply-messages.test.cjs (new cases for the header walk, subject fallback, newer from them, failures)
- [ ] **T2 (P1, human: ~2h / CC: ~10min)** Proposal fields and filing
  - Surfaced by: M3, M6; eng E8 (label from `emailLabel`)
  - Files: src/shared/mailProposals.ts, src/main/mail.ts (both file calls), src/main/mailApprovals.ts, src/shared/failureReport.ts
  - Verify: node --test test/send-on-approval.test.cjs test/failure-report-schema.test.cjs
- [ ] **T3 (P1, human: ~2h / CC: ~10min)** Card rows "Their last email" and "Our last email"
  - Surfaced by: M4; eng E7 (`cardReplyRows` in shared)
  - Files: src/shared/mailProposals.ts, src/renderer/src/components/MailProposalCards.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: node --test test/email-chip.test.cjs; npm run typecheck:web
- [ ] **T4 (P1, human: ~1h / CC: ~10min)** F1: any send without a card that names `answers` threads on it
  - Surfaced by: F1, M7; eng E2 (direct, standing approval and grant sends)
  - Files: src/main/mail.ts
  - Verify: node --test test/send-on-approval.test.cjs (direct send case)
- [ ] **T7 (P1, human: ~3h / CC: ~20min)** Regression contract, rows 1 to 8
  - Surfaced by: R1 (D6 = A)
  - Files: test/reply-messages.test.cjs, test/send-on-approval.test.cjs, test/email-chip.test.cjs
  - Verify: node --test those three files
- [ ] **T5 (P2, human: ~30min / CC: ~5min)** docs/FEATURES.md line; full suite
  - Verify: node tools/run-tests.cjs
- [ ] **T6 (P2, human: ~2h / CC: ~30min)** Run the reply check on 10 real mixed emails before ship (carried from docs/designs/mixed-topic-messages.md T11)

## Completion Summary

```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | HOLD SCOPE                                  |
  | System Audit         | card falls back to the thread's own email;  |
  |                      | direct sends drop the chain; check skips it |
  | Step 0               | A1 = their last email; F1, F2 root fixes    |
  | Section 1  (Arch)    | 0 issues found (F1, F2 decided in Step 0)   |
  | Section 2  (Errors)  | 5 error paths mapped, 0 GAPS                |
  | Section 3  (Security)| 1 issue found, 0 High severity              |
  | Section 4  (Data/UX) | 5 edge cases mapped, 0 unhandled            |
  | Section 5  (Quality) | 0 issues found                              |
  | Section 6  (Tests)   | Diagram produced, 0 gaps                    |
  | Section 7  (Perf)    | 0 issues found                              |
  | Section 8  (Observ)  | 0 gaps found                                |
  | Section 9  (Deploy)  | 0 risks flagged                             |
  | Section 10 (Future)  | Reversibility: 5/5, debt items: 0           |
  | Section 11 (Design)  | 0 issues                                    |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (4 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 5 rows, 0 CRITICAL GAPS                     |
  | Failure modes        | 5 total, 0 CRITICAL GAPS                    |
  | TODOS.md updates     | 0 items proposed                            |
  | Scope proposals      | 0 proposed, 0 accepted (HOLD)               |
  | CEO plan             | skipped by mode                             |
  | Outside voice        | codex, skipped (owner rule)                 |
  | Lake Score           | 2/2 recommendations chose complete option   |
  | Diagrams produced    | 5 (architecture, data flow, errors, flow,   |
  |                      | dream state)                                |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows, 0 unverified                      |
  +====================================================================+
```

REALITY: premise-table pass 9 premises, unverified=0 docs/designs/reply-card-last-email.md:13
REALITY: already-done pass no change to cardReplyEmail or the send thread since 2026-12-09 on origin/main src/shared/mailProposals.ts:453
REALITY: surface-check pass mail tool fields answers, reply_to and thread exist src/main/mail.ts:1978
REALITY: binding-decisions pass the 2026-12-09 card-follows-send rule kept as fallback; D1 widens it to the conversation by subject src/shared/mailProposals.ts:446
REALITY: numbers pass 7 of 50 reply cards threaded on our own send [measured: mail-proposals.json, 2026-12-18] docs/designs/reply-card-last-email.md:22
REALITY: deferred-asks pass no linked issue docs/designs/reply-card-last-email.md:6
REALITY: pr-count pass one PR on the running branch docs/designs/reply-card-last-email.md:3

Approval readiness: PASS. Checked A1 (D1 = A), F1 (D3 = A, in chat), F2 (D4 = A). M1 to M8 follow the owner's standing rule for small mechanics.

## Engineering review (2026-12-19)

Target: this plan (docs/designs/reply-card-last-email.md), CEO cleared 2026-12-18 with A1, F1, F2 approved.

### Scope challenge

About 7 changed files (src/main/mail.ts, src/shared/mailProposals.ts, src/main/mailApprovals.ts, src/shared/failureReport.ts, src/renderer/src/components/MailProposalCards.tsx, en.json, docs/FEATURES.md) and no new class or service, so the complexity gate does not trip. Existing pieces cover most of it: `byMessageId` already walks inbox, archive and sent (src/main/mail.ts:1093); `emailLabel` already makes the "Rob, 8 Dec" label members' links use (src/shared/emailLink.ts:183); `approvedThread` is the F1 rule (src/shared/mailProposals.ts:440). Scope accepted as-is.

REALITY rows for this phase: see the end of this section.

### Findings

```
[INFORMATIONAL] (confidence: 9/10) src/main/mail.ts:1163 — M1 looks for their newer email and runs the subject fallback in the inbox only, but the office archives handled mail (organize 'archive', src/main/mail.ts:970; inbox zero note at src/main/mail.ts:1189). Rob's last email is most likely archived, so the finder would find nothing or an older one.
[INFORMATIONAL] (confidence: 8/10) src/main/mail.ts:2110 — M7 applies F1 only to sends under a grant, but F1 (D3) covers every reply sent without a card: a send under a standing approval (src/main/mail.ts:2330) and a Can send direct send (src/main/mail.ts:2513) go out unthreaded the same way.
[INFORMATIONAL] (confidence: 7/10) src/main/mail.ts:1124 — "from the office" is this mailbox's own address only (`own = this.record(id).address`). A teammate's reply from another of the business's mailboxes in the same conversation counts as theirs, so the card could show our email under "Their last email".
[INFORMATIONAL] (confidence: 9/10) docs/designs/reply-card-last-email.md:240 — Section 8 says the audit row for a filed card records theirLast, but no such row exists (mail audit kinds: mail-sent, mail-sent-approved, mail-sent-standing, mail-standing-refused, mail-held, mail-organize, mail-attachment-*, mail-sent-files).
[INFORMATIONAL] (confidence: 8/10) src/main/mail.ts:1150 — F2 needs replyMessages to read our later email (ourLast) as the earlier reply; today `earlier` comes only from the walk back before the start, so starting at their email would lose it.
[INFORMATIONAL] (confidence: 8/10) src/main/mail.ts:757 — the 10 s budget has no mechanism: inFolder bounds each call by CALL_TIMEOUT_MS, not the finder as a whole.
```

### Dispositions

| ID | Finding | Disposition | Authority |
|---|---|---|---|
| E1 | Inbox only search | Fixed in the plan: M1 searches where `byMessageId` looks for incoming mail, the inbox and the archive (Gmail's All Mail already holds the inbox) | Necessary for the approved A1 contract, "their newest email" (D1); no new question |
| E2 | F1 only under a grant | Fixed in the plan: M7 covers any send without a card (direct, standing approval, grant) | Approved F1 scope (D3) names every reply sent without a card |
| E3 | Office address | Decided: "ours" means any mailbox address the business has connected, in both the finder and replyMessages | Small mechanic, owner rule 2026-10-27 |
| E4 | Audit row claim | Corrected: Section 8 now relies on the `reply-last-unread` log (M6) only; no new audit row | Factual correction, no behavior change |
| E5 | Earlier reply for F2 | Decided: replyMessages takes an optional `earlierId`; when set, that email is read as the earlier reply instead of the walk back | Necessary for approved F2 (D4) |
| E6 | Budget | Decided: one deadline for the finder; each step passes the time left as inFolder's limit; out of time means reason `timeout` | Small mechanic, owner rule |
| E7 | Card rows logic | Decided: a pure `cardReplyRows(p)` in src/shared/mailProposals.ts returns the rows (their last, our last, or today's Replying to); the card and the chip test both use it | Small mechanic, owner rule |
| E8 | Label | Decided: the stored label is `emailLabel(from, date)`, the format members' links already use | Small mechanic, owner rule |
| E9 | Finder when the check is off | Decided: a direct send runs the finder only when the reply check is on, since nothing else uses it there | Small mechanic, owner rule |
| R1 | Regression contract | Approved: full contract, rows 1 to 8 (D6 = A) | Owner D6, 2026-12-19 |

M1 and M7 now read:
- **M1 (revised):** read the start email; walk its References to the newest email not from the business; then look for anything newer from the same people that references the chain; when the chain ends at ours, search for the newest email FROM the reply's To or Cc addresses with the same subject once "Re:" and "Fwd:" are removed. Both searches cover the inbox and the archive. At most 5 reads and 2 searches per folder, 10 s in all.
- **M7 (revised):** any send without a card (direct, standing approval or grant) that names `answers` in the same mailbox and has no `reply_to` or thread goes out with `thread = {inReplyTo: answers, references: [answers]}`. Set before the hold check and the reply check, so both see it. Under a grant the send record keeps it.

### Architecture

No new module or boundary: one MailService method and two optional proposal fields, so no second shape is needed. Red flags checked: the label format and the "ours" rule now have one owner each (E3, E8); the card row choice lives in one shared function (E7). None open.

```
  mail tool (propose | send | standing send)
     |
     +-- F1 (M7): no card, answers in same mailbox, no reply_to/thread -> input.thread
     |
     +-- lastFromThem(mailbox, start, people, deadline)        [skip on a direct send when the check is off]
     |      read start -> walk References -> newer from them (inbox + archive)
     |      chain ends at ours -> FROM to/cc + subject (inbox + archive)
     |      error | timeout | too-many | not-found -> reply-last-unread, null
     |
     +-- replyMessages(start = theirLast ?? replyStart, earlierId = ourLast) -> ReplyChecker
     |
     +-- proposals.file(... theirLast, ourLast) -> cardReplyRows(p) -> MailProposalCards
```

### Code quality

E5 to E9 above. Error handling: every finder failure maps to one reason word (M6); a finder that throws never stops the filing or the send.

### Test review

```
CODE PATHS                                              USER FLOWS
[+] lastFromThem (new)                                  [+] Owner opens a follow up card
  |-- [GAP] header walk to their newest                   |-- [GAP] chip opens Rob's 8 Dec email
  |-- [GAP] newer from them in the archive (E1)           |-- [GAP] second chip opens our 15 Dec email
  |-- [GAP] subject fallback, Re:/Fwd: stripped           +-- [GAP] nothing found: today's Replying to
  |-- [GAP] teammate mailbox counts as ours (E3)
  +-- [GAP] read error, timeout, too many -> reason     [+] Member replies without a card
[+] replyMessages (changed)                               |-- [GAP] reply joins the customer's thread (F1)
  |-- [GAP] starts at theirLast, earlierId = ourLast      +-- [GAP] standing approval send threads too (E2)
  +-- [★★ TESTED] today's start (reply-messages.test.cjs)
[+] cardReplyRows (new, shared)
  |-- [GAP] their + our rows; theirs only; fallback
[+] send paths
  |-- [GAP] F1 thread on direct, standing and grant sends
  +-- [★★ TESTED] approved card thread (send-on-approval.test.cjs)

COVERAGE: 2/15 paths tested | GAPS: 13, all unit tests with the fake mailbox
```

The fake mailbox in test/reply-messages.test.cjs answers header searches only (line 34); the finder tests extend it with FROM and SUBJECT searches and an archive folder. no_claim: real Gmail search and threading (fake IMAP client; unit only).

### Performance

At most 5 reads and 2 searches per folder per reply filed or sent, inside 10 s, each step holding one folder lock briefly. These replace the check's own first reads (M2), and nothing runs when a card opens. No issues.

### Decision ledger (eng)

### R1: Regression contract for the finder and own send threading
Finding: Test review, CRITICAL by the iron rule, confidence 9/10, src/main/mail.ts:2129 and src/shared/mailProposals.ts:440, reviewer: eng review
Plan baseline: the CEO plan's test table (Section 6) names failure cases, but no regression contract was approved
Runtime evidence: today's card link (cardReplyEmail), approved card threading (approvedThread) and grant replies to own sends (threadFrom) are tested in email-chip, send-on-approval and reply-messages tests; the rows below are not
Comparison grid:

```text
Choice | Current | A | B
R1 behaviors pinned | none approved | rows 1 to 8 | rows 1 and 7
A1, F1, F2 and E1 to E9 | approved or decided | unchanged | unchanged
```

Question D6:
D6 — Regression contract: which of today's behaviors must tests pin when the finder and own send threading land? Project: Don't Be Michael, reply card link plan. ELI10: the new finder runs before every reply card is filed and every reply a member sends, and replies sent without a card start joining conversations. Things that work today could break quietly: a card whose finder fails could lose its link, old cards could change, an approved card could thread differently, a reply to the member's own earlier send could thread on the wrong email, new outreach could start reading the mailbox. A pins each of these with a test in the existing suites; B tests only the finder failing. Stakes: these are the paths every member's replies take. Recommendation: A because the extra assertions are cheap and they catch a break while the feature is on. Completeness: A 10/10, B 5/10.
Header: Regression
Options:
A) Full contract (recommended)
Effort S with Claude Code (about 20 minutes), low risk; one assertion per row in the reply-messages, send-on-approval and email-chip tests: 1 finder fails or finds nothing, card shows today's Replying to; 2 a card filed before this is unchanged; 3 an approved card threads as today; 4 a grant reply to the member's own send threads on that record, not on answers; 5 answers in another mailbox threads nothing, as today; 6 new outreach reads nothing and is not checked; 7 finder fails, the check starts where it does today; 8 group emails untouched. ✅ Breakage caught with the feature on. ✅ Reuses existing suites. ❌ About 8 more assertions to keep.
B) Finder failure only
Effort S (about 5 minutes); tests rows 1 and 7 only. ✅ Smallest. ❌ A threading change on approved cards, own send replies or new outreach goes unnoticed.

State: approved
Actual answer: A) Full contract (recommended), owner D6, 2026-12-19
Accepted scope: one assertion per row in the existing reply-messages, send-on-approval and email-chip tests: 1 finder fails or finds nothing, card shows today's Replying to; 2 a card filed before this is unchanged; 3 an approved card threads as today; 4 a grant reply to the member's own send threads on that record, not on answers; 5 answers in another mailbox threads nothing; 6 new outreach reads nothing and is not checked; 7 finder fails, the check starts where it does today; 8 group emails untouched
History: none

### Eng failure modes

| Path | Failure | Test | Handling | User sees |
|---|---|---|---|---|
| lastFromThem archive search | no archive folder yet | T1 | not-found skips to the next folder, as `byMessageId` does | today's link |
| lastFromThem "ours" | teammate mailbox not connected any more | T1 | counted as theirs; the chip still names the sender and date | their name on the chip, so visible |
| F1 on a standing approval send | thread set after the hold check | T4 | thread set before holds and the check (M7) | reply in the customer's thread |
| replyMessages earlierId | our later email deleted | T1 | read fails, falls back to the walk back | check as today |

No critical gaps: every new path has a test and a handled outcome.

### Worktree parallelization

Sequential implementation, no parallelization opportunity: T1, T2 and T4 all change src/main/mail.ts, and T3 and T7 build on T1 and T2.

### Unresolved decisions

None in this review.

### Eng completion summary

- Step 0: Scope Challenge — scope accepted as-is
- Reality rows: 7/7 applicable rows emitted, 0 unverified premises
- Architecture Review: 3 issues found (E1, E2, E3)
- Code Quality Review: 3 issues found (E4, E5, E6)
- Test Review: diagram produced, 13 gaps identified (all new paths, covered by T1 to T4 and T7); regression contract approved (D6 = A)
- Performance Review: 0 issues found
- NOT in scope: written (CEO section, unchanged)
- What already exists: written (CEO section, plus `emailLabel` and the archive walk in `byMessageId`)
- TODOS.md updates: 0 items proposed
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: codex, skipped (owner standing rule on Codex)
- Parallelization: 1 lane, 0 parallel / 5 sequential
- Lake Score: 1/1 = answers picking a 10/10 option / answers scored for Completeness

REALITY: premise-table pass 9 premises, unverified=0 docs/designs/reply-card-last-email.md:13
REALITY: already-done pass origin/main has no change to cardReplyEmail, approvedThread or replyMessages beyond this branch src/shared/mailProposals.ts:440
REALITY: surface-check pass MailService.search takes from and subject; byMessageId walks inbox, archive, sent src/main/mail.ts:843
REALITY: binding-decisions pass CEO 2026-12-19 decision (A1, F1, F2) kept; 2026-12-09 card follows send rule kept as fallback src/shared/mailProposals.ts:446
REALITY: numbers pass 5 reads and 2 searches per folder, 10 s [estimated]; 7 of 50 cards [measured: mail-proposals.json, 2026-12-18] docs/designs/reply-card-last-email.md:20
REALITY: deferred-asks pass no linked issue docs/designs/reply-card-last-email.md:6
REALITY: pr-count pass one PR on the running branch, no ship-policy file docs/designs/reply-card-last-email.md:4

Approval readiness: PASS. Checked A1 (D1 = A), F1 (D3 = A, in chat), F2 (D4 = A), R1 (D6 = A). E1 and E2 carry approved A1 and F1; E3, E5 to E9 follow the owner's standing rule for small mechanics; E4 is a factual correction.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps; A1, F1, F2 approved |
| Outside Review | codex, CEO and eng plan review | Independent 2nd opinion | 2 | skipped | owner standing rule on Codex; no completed external review |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | ISSUES OPEN | 7 issues, 0 critical gaps; all decided and in T1 to T7 |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | not run: existing chip on an existing row |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **OUTSIDE COVERAGE:** codex, CEO and eng plan review, skipped under the owner's standing rule; no completed external review.
- **VERDICT:** CEO CLEARED; eng review has no open decisions (status issues_open counts the 7 findings now mapped to tasks); eng review required.

NO UNRESOLVED DECISIONS
