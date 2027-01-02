# One approval for an email to many people

Status: CEO review (2026-12-10): scope and sending approved by the owner; review only, nothing is built.

## The ask (owner, 2026-12-10)

The owner asked Michael to invite three people from a chamber talk to a demo
("send them invites asking their availability to show them a quick demo",
with three names and addresses). Pam came back with one approval card per
lead. Two problems:

1. A change has to be made on every card, one by one.
2. With 20 to 30 leads, approving 20 to 30 cards adds nothing when only the
   name and address differ.

## 0A. Premise

The real problem: an outreach that says the same thing to many people is one
decision for the owner, but the app makes it one decision per person. The
outcome wanted: read and edit the message once, see who gets it, approve once,
and each person gets their own email (no one sees the others' addresses).

Do nothing cost: the owner edits the same text N times (and can miss one, so
leads get different versions); at 20 or more, approval turns into clicking
through, which removes the point of approving; the member's memory gets N
copies of the same lesson.

The plan solves the pain directly only if the approval is of the message
itself (one text, many recipients), not a faster way to click through N cards.

## 0B. What exists (receipts)

| Premise | Claim | Receipt | Verdict |
|---|---|---|---|
| P1 | A proposal holds one `to`, one subject, one body | `src/shared/mailProposals.ts:68` | true |
| P2 | `to` is one comma separated string, so listing every lead there shows each lead the others' addresses | `resources/md-mail-mcp.cjs:34` | true, and why Pam filed three |
| P3 | Each card keeps its own subject and body while edited | `src/renderer/src/components/MailProposalCards.tsx:61` | true |
| P4 | The member sends with the proposal id; the broker sends the approved text, never text from the call | `src/main/mail.ts:1938`, `docs/designs/send-on-approval.md` (The rule) | true |
| P5 | Each decision writes one memory note | `src/shared/mailProposals.ts:419` (`memoryLine`) | true |
| P6 | Standing approvals exist for a kind of email the owner always approves | `docs/designs/send-on-approval.md` (Standing approvals) | true, but needs a history of approvals first; it does not fit a first outreach |
| P7 | What an email promises goes to Michael as a card once sent | `src/shared/mailProposals.ts:597` (`promiseMessage`) | true |
| P8 | A new proposal state must be kept by `pruneProposals` | learning `mail-proposal-state-prune`; `src/shared/mailProposals.ts:314` | true |
| P9 | A member's sent mail counts in Pulse through `mail-sent` log rows | `src/main/index.ts:1187`, `src/main/pulseBackfill.ts:121` | true, but an approved send logs `mail-sent-approved` (`src/main/mail.ts:2003`), which Pulse does not count; only grant sends log `mail-sent` (`mail.ts:2233`). Pre existing, found by the spec review |
| P10 | Two waiting cards from one member with the same `to` and subject: the newer replaces the older | `src/shared/mailProposals.ts:305` | true |
| P11 | One mail tool call may take at most 180 s | `resources/md-mail-mcp.cjs:23` | true |

unverified=0

## 0C. Dream state

```
  CURRENT STATE                    THIS PLAN                          12-MONTH IDEAL
  One card per recipient;   --->   One card for one message to   ---> Outreach is a first class job:
  edits and approvals per          many people: edit once, see         lists from the CRM or a sheet,
  card; memory learns N            each person's version, remove       follow ups when someone does not
  times                            anyone, approve once; each          reply, replies tracked per person,
                                   person gets their own email         and a standing approval for the
                                                                       kind once the owner trusts it
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| D1 (owner) | How the owner approves one message to many people. P1 to P5 | A) one group email, one card: one subject and body with a name blank, a list of people, one approval, a separate email to each | B and C declined | approved | Owner answer to D1, 2026-12-10: "One group email, one card (recommended)". Scope: the shape of the proposal and the card; nothing else |

## Answered: D1

Commitment comparison:

```text
Commitment                         | Source                 | Current          | A group proposal        | B group existing cards     | C Approve all
One text to edit                   | owner ask, problem 1   | no, N texts      | yes, one template       | yes, edits copied to all   | no
One approval                       | owner ask, problem 2   | no, N            | yes                     | yes                        | one click, N cards
Each person gets their own email   | P2                     | yes              | yes, sent one by one    | yes                        | yes
Each person's version shown        | approval is of text    | yes, per card    | yes, a preview per name | yes                        | yes
Remove one person before sending   | pending                | Don't send card  | yes, in the list        | yes                        | Don't send card
Member sends after approval        | send-on-approval D1    | yes              | yes, how: pending S1     | yes, N send calls          | yes
One memory note for one decision   | P5                     | N notes          | one                     | N, unless merged           | N
Copying edits is reliable          | P3                     | n/a              | nothing to copy         | fragile: edits near names  | n/a
```

Question: D1 — D1: When a member writes the same email to several people, what should Ask me show?
Project: Don't Be Michael, Send on approval (Ask me cards for a member's email).
ELI10: Today Pam writes one email per lead and you approve each. The fix is either to have Pam write one email with a blank for the name and a list of who gets it, so you approve once, or to keep her separate emails and let Ask me bundle them.
Stakes: this decides whether one approval covers many sends, how edits reach every lead, and what the member learns from your edits.
Recommendation: A, because the approval is of one message, so the app should hold one message; B copies your edits across separate emails, which breaks when an edit touches the name.
Header: Group email

A) One group email, one card (recommended)
The member proposes one subject and body with a name blank and a list of people; one card shows the text, each person's version and the list; one approval sends a separate email to each. Effort M, risk medium, reuses the proposal store, card and broker. ✅ One edit and one approval, one memory note. ✅ Each person still gets their own email, no shared addresses. ❌ New proposal shape and a new tool field for members to learn.

B) Bundle the separate emails on Ask me
Keep one proposal per person; Ask me groups those filed together that differ only by name, copies an edit to all and approves all. Effort M, risk high, no change for members. ✅ Members change nothing. ✅ Works on cards already filed. ❌ Copying edits between texts is guesswork when an edit touches a name, and the member still learns N times.

C) Keep separate cards, add Approve all
One button approves every waiting email from the same member. Effort S, risk high. ✅ Smallest change. ✅ Nothing new for members. ❌ Edits are still one by one, and Approve all approves what you did not read.

## Later: never one card per person (owner, 2027-01-01)

A New Year greeting with a picture came as 31 cards. A group has always taken files, but the tool's words for `people` didn't say so, so the
member told Michael it couldn't, Michael told the owner "about 34 approvals", and then asked for one email per person. Words alone would leave
the next wrong guess to fill Needs you again, so the app holds the rule:

- The `people` and `propose` words say files go with it.
- `propose` refuses (409) a single new email with the same text as one of the member's that waits for somebody else, and says how to put everyone
  on one card. Same text: the same lines, two at most different in one short place ({name} and {line}), most of it word for word. Left alone: a
  reply, a forward, a cc, an email that offers times or a standing approval, one with a secret, and one whose files are that person's own.
- A card takes the place of an older one by itself only when nothing on the older one is missing: its people, its words to each of them and its
  files. Anything else stays, and the member is told its id and can name it in `replaces` when proposing once more, which takes only its own
  waiting cards from that mailbox. The member is told which ids are gone and who is on no card any more. Two lists that share a few people stay
  two cards, marked (OV2). (Ship review, 2027-01-01: the first version replaced a card that was "mostly" the same, and "closed on Monday" is
  mostly "open on Monday".)

## Mode

SELECTIVE EXPANSION, chosen by the owner 2026-12-10 (answer: "Selective
expansion (recommended)"). Approved decisions carried: D1.

## 0G. Hold scope checks on the core

1. Complexity: about 11 files [estimated] (`mailProposals.ts`, `mailApprovals.ts`,
   `mail.ts`, `md-mail-mcp.cjs`, `index.ts` (decide IPC), the preload bridge,
   `MailProposalCards.tsx`, the card's strings, two test files, this doc). No
   new service: the group is a field on the existing proposal. Over the 8 file
   line by about 3, all thin edits on the existing path; no cut proposed. No Work style or pack text
   changes: members learn `people` from the `propose` tool description and the
   Send on approval wording (`mailProposals.ts:453`), which reach every office
   (fix in code, never office data; job text names nobody).
2. Minimum change for the goal: `propose` takes a list of people and a body
   with a name blank; the card shows one text, a preview per person and the
   list with a remove control; one approval; every person gets their own
   email through the existing send path. Nothing else is needed for problems
   1 and 2.
3. Invariants kept: the broker sends only the approved text (P4); nobody sees
   another person's address (P2); a send that may have gone out is never sent
   again (`mail.ts:1981`, issue 101); promises reach Michael once per sent
   email (P7); each email is logged as an approved send is today (P9).

## 0G. Additions offered (pending until answered)

| ID | Addition | Effort | Risk | Status |
|---|---|---|---|---|
| E1 | One optional line per person (for example "runs a design agency"), shown in that person's preview | S | low | accepted (owner: "Add to this plan") |
| E2 | Send me a test copy: one copy of the email, filled for the first person, to the owner's own address before approving | S | low | skipped (owner: "Skip") |
| E3 | Who replied: after sending, the card's record lists each person as sent, replied or no reply | M | medium | skipped: owner said bulk emails to leads are reached like any single lead, and sales or marketing track and follow up |
| E4 | Follow up for people who did not reply after N days, as one more group card | L | medium | skipped: same owner answer as E3 (follow ups are the sales or marketing member's job) |
| E5 | Pick people from a list (HubSpot contacts, a CSV or sheet in the member's folder) instead of naming each | L | medium | deferred to TODOS (owner: "Defer to TODOS") |

Owner note with E3 (2026-12-10): "if these are bulk emails to leads then they
are same as how individual lead is reached out and then sales or marketing
will track them for follow ups if they dont respond". So each person's email
must look, to the rest of the office, exactly like a single outreach to that
lead: its own sent record, its own thread, its own promises card.

## Working plan (core plus E1)

### What the member does

- `propose` takes `people: [{name, email, line?}]` (2 to 50) in place of `to`.
  The subject and body may use the blanks `{name}` and `{line}`; any other
  `{word}` blank is refused at propose with the blanks it allows.
- Refused at propose with `people`: `to`, `cc`, `reply_to`, `forward`,
  `answers`, `offer_standing` (a group is new outreach, never a reply, and
  never a standing kind). `attach_files` and `promises` are allowed and apply
  to every person.
- Blanks are exactly `{name}` and `{line}`. Any other single word in braces
  (`{Company}`, `{first_name}`) is refused at propose and on the card, since it
  is almost always a blank the member meant to fill; braces around anything
  else (spaces, punctuation, JSON) are plain text.
- Stored on the proposal as `people: [{name, email, line?}]` with `to` left
  empty; the approval keeps `approved.people`, the positions left on the card
  (as `approved.files` does), sent through the existing `mailProposals:decide`
  IPC and `decide()` beside `files`. `fileProposal`'s `same` check changes:
  when either card has `people`, two cards match only if both have `people`
  with the same set of addresses (case folded) and the same subject, so two
  groups with the same subject to different people never replace each other;
  single cards already filed are left for the owner to decide.
- The `propose` schema no longer lists `to` as required; the broker refuses a
  call with neither or both of `to` and `people`.
- A group email's body is at most 20,000 characters (eng review R2); a
  single email keeps 200,000.
- A name is one line of at most 100 characters with none of `"` `,` `<` `>`
  `;` `\`; a line is one line of at most 300 characters. Others are refused
  (they fill the Subject and To headers).
- Promises follow the same blank rules as the text: `{name}` and `{line}`
  filled per person, any other one word blank refused.
- Refused: a repeated address (case folded), an address that is not one
  address, an empty name when the text uses `{name}`, an empty line for a
  person when the text uses `{line}` (the refusal names them).
- Only `propose` takes `people`. `draft` and `send` under Can send are
  unchanged (a Can send member already sends each email itself).
- Email only: the WhatsApp channel never takes `people`.

### What the owner sees (Ask me)

- "{{name}} wants to send an email to {{n}} people": from, the subject and body
  editable once (blanks shown as chips), then the people: name, address, line,
  each with a remove control, and one preview (fold) showing a person's filled
  email. Don't send, Ask for changes, Approve ({{n}}).
- Removing everyone but one still sends a group of one. Removing all disables
  Approve.
- The owner can remove a person; names, lines and addresses are not edited on
  the card (approved scope is "the people with remove"). A wrong name or line
  goes back with Ask for changes.
- Refused on the card before Approve, naming it: an unknown blank in the
  subject or body, or `{line}` used while a person left on the card has no
  line. Dropping `{name}` or `{line}` from the text is allowed.

### After approval

- One memory note for the decision: the edits once, and removed people as a
  count with their domains (memory notes are committed with the office, so
  recipients appear by domain only, as `memoryLine` does today).
- Each child keeps the name in its own field `toName` beside `to` (the bare
  address). The approved send passes nodemailer `{ name, address }` for it,
  never a joined string, so a name can never add a recipient.
- Each person gets a separate email: To that person only, the blanks filled.
- Each person's email is a separate proposal record (sending and sent state,
  message id, promises card, `mail-sent-approved` log row) exactly as a single
  proposal's. Pulse counts it only as much as it counts a single
  approved email today (P9: not at all); changing that is a separate finding.
- Promises are per email: a group with a promise to 30 people gives Michael
  30 requests, one per lead, which is how a single outreach is tracked (owner
  note with E3). A promise may use `{name}`.
- Under a Send only grant, a group is allowed; each person's email also writes
  its own grant send record (`mail.ts:1909`, grant sends only), so a follow up
  to that lead can thread on it.
- S1 (owner, split at approval): on Approve the app writes one ordinary
  approved proposal per person left on the card, each with `group: <group id>`,
  `to` that one address, the subject and body with the blanks filled from the
  approved text, the same `promises` (blanks filled) and the same file copies
  (`files.key` shared). The group record moves to a new state `split` (decided;
  pruned after 7 days like any decided card) and lists its children's ids.
- The member hears one decision message: approved (with the edits once), and
  the list "send each with proposal <id>: <name>, <address>". It then sends
  each one as it sends a single approved email today: same broker path, same
  never resend rule, one call per email, well inside the 180 s limit.
- A failure touches only that person's email: an uncertain one stays sending
  (never resent), any other returns to approved, as today.
- Withdraw: the existing withdraw of an approved email works per child; a
  Sending change to Draft only withdraws every unsent child, to Can send keeps
  them (approved emails stay sendable, as today).
- Michael's "Approved email not sent" sweep (`mailApprovals.ts:580`) sends one
  reminder per group naming the people still unsent, not one per person.
- File copies: `heldFileBytes` counts a shared `files.key` once, so a group
  with files does not count its bytes N times against the member.
- Children never show as cards on Ask me, and neither does the decided group:
  Ask me lists waiting emails only (`index.ts:7256`), as for a single approved
  email today. The owner's record is each lead's email in the mailbox's Sent.
- `send` with the group's id is refused with its own reason that lists the
  children's ids still to send, never "propose it again".
- Each child gets the group's `approved.files` as well as its `files.key`, so
  files the owner took off stay off.
- The member sends one email per call, one after another. A send the provider
  refuses (a rate limit) returns that child to approved, as today; the member
  tries it again later, and the hour sweep reminds Michael of any left.
- Pulse decisions: one per group decision (approve, changes, don't send), and
  one for a withdrawal of its unsent children, never one per child.

### Ask for changes and Don't send on a group

- Ask for changes: the member hears the owner's note and the people the owner
  removed (by name, in the message only, never in memory), and proposes a new
  group without them unless the note says otherwise.
- Don't send: one inform naming the group by subject and count; nothing is
  sent to anyone on it, by any route.
- `decisionMessage`, `memoryLine` and `cancel` name a group as "{{subject}}
  to {{n}} people ({{domains}})" in place of `p.to`.
- A Sending change or ended grant that withdraws or hands back a waiting group
  lists it the same way; a group handed back to a member now on Can send comes
  with its people, for the member to send each itself.

### Behavior changes (owner rule: listed one by one)

| Who | Rule today | Proposed | What the owner sees |
|---|---|---|---|
| Any member on Send on approval | One `propose` per recipient for the same message | One `propose` with `people` when the same message goes to several people separately; the tool text says so | One card for the whole outreach |
| The member, after approval | One `send` with the proposal id | One `send` per person, each with its own id from the decision message | Each lead's email in Sent |
| Michael | One "Approved email not sent" per email | One per group, naming the people unsent | Nothing new; fewer reminders |
| Michael (promises) | One request per sent email | Unchanged: one per lead's email | As many promise cards as leads |
| Pulse (every member on Send on approval) | An approved send is not counted as sent | Counted as sent, live and on backfill, single and group alike | Pulse sent numbers go up for members on Send on approval, including past approved sends after backfill |

## Deferred

- E5 (list from HubSpot, CSV or sheet): TODOS.md.
- Pulse gap (P9): owner chose "Fix in this plan" (2026-12-10); see Accepted
  addition: Pulse counts approved sends.

## NOT in scope

- E2 test copy: owner skipped.
- E3 reply tracking and E4 follow ups: owner said sales or marketing members
  track and follow up each lead as they do for a single outreach.
- Group sending under Can send or Draft only, and on WhatsApp.

## Answered: S1

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| S1 (owner) | How the approved group's N emails are sent. P4, P11, `mail.ts:1929` to `1996` | A) split at approval | B and C declined | approved | Owner answer to S1, 2026-12-10: "Split at approval (recommended)". Scope: how the approved emails are sent |

Commitment comparison:

```text
Commitment                     | Source          | A split at approval            | B background job            | C in the call
Member sends after approval    | send-on-approval| yes, one send per person       | yes, one send starts all     | yes, one send
Issue 101 (never resend)       | mail.ts:1981    | reused unchanged, per email    | new per person state         | new per person state
180 s call limit               | P11             | each call is one email         | returns at once              | breaks past about 30 people
Partial failure                | spec review     | the failed one stays approved  | new retry rules              | new retry rules
Don't send after some went     | spec review     | no owner control after Approve, as for a single email today; a Sending change still withdraws unsent ones | must stop the job            | must stop the loop
Michael's unsent reminder      | mailApprovals:580| one reminder naming the group | new                          | new
New code                       |                 | split plus grouping on reminder| job runner, progress, restart| loop and per person state
```

Question: S1: Once you approve a group email, how should the separate emails go out?
Recommendation: A, because it turns the approved group into N ordinary approved emails, so every guarantee the single send already has (never sent twice, the time limit, withdraw, logging, promises) holds per lead without new send code.

A) Split at approval (recommended)
On Approve the app turns the group into one approved email per person; the member sends each with its id, as it sends one approved email today. Effort S, risk low. ✅ Reuses the whole single send path per lead. ✅ A failure affects only that person. ❌ The member makes one send call per person (30 calls for 30 leads).

B) One call, the app sends in the background
The member sends once with the group id; the app sends each email in turn and reports progress. Effort L, risk medium. ✅ One call for the member. ✅ No time limit. ❌ New background sender with its own restart and retry rules.

C) One call, all sent within it
The member sends once; the app sends every email before answering. Effort M, risk high. ✅ One call, no background work. ❌ Breaks the 180 s limit at about 30 people, and needs new per person state.

## Spec review loop

Three reviewer launches (scores 6, 6, 6; each found fewer blocking points as
the plan filled in). Launch 3 issues: 8; fixes applied to this plan: 8 of 8
(name and line editing dropped to stay inside the approved scope; S1 grid row
corrected; `toName` with address objects; proposal record wording; name
characters refused; `fileProposal` change named; schema and file list).
Spec not re-verified after the third pass (cap reached).

Documents approved by the owner 2026-12-10 ("Approve, continue").

## 0I. Build walkthrough

```
  HOUR 1  shared: MailProposal gains people, approved.people, group, toName and
          state 'split'; blank rules and refusals as pure functions in
          mailProposals.ts (fillBlanks, peopleProblem, groupLabel)
  HOUR 2  broker propose: schema drops required to; exactly one of to/people;
          refusals; fileProposal same-check keyed on the address set
  HOUR 3  decide(): split into children in ONE save of mail-proposals.json;
          decisionMessage, memoryLine, cancel, sweep name the group
  HOUR 4  send: toName passed as {name, address}; send with a group id refused
          with the unsent children's ids; heldFileBytes counts a key once
  HOUR 5  card: people list with remove, one filled preview, Approve (n),
          blank refusals before Approve; IPC and preload carry approved.people
  HOUR 6  tests (Section 6), tool text, docs (send-on-approval.md, FEATURES)
```

Surprises an implementer would hit: P9 (approved sends are not in Pulse),
P10 (the replace rule keys on `to`), the shared `files.key` (Section 7), and
that a decided group never shows on Ask me. Effort: human team about 3 days;
CC plus gstack about 2 hours.

## Section 1: Architecture

```
  member (Pam)                    broker (mail.ts)              app store
  propose{people,subject,body} -> validate blanks, people   -> mail-proposals.json
                                                                  group: waiting
  owner (Ask me card) ---- decide(approve, approved.people) -> ONE save:
                                                                  group: split
                                                                  child 1..n: approved
  member <- decision message (ids per person)
  member -> send{proposal: child i} -> existing single path -> SMTP, one email
                                        (sending, sent, uncertain, promises, log)
```

- Boundaries: unchanged. The group exists only before approval; after it,
  the office sees n ordinary approved emails. No new coupling beyond `group`
  back references used by the sweep and `send` refusal.
- Data paths. Happy: above. Nil: `people` missing and `to` missing, refused
  at propose. Empty: `people: []` or one person, refused (2 to 50; one person
  is a single email). Error: the split save fails, `decide` returns its error, the card
  stays waiting and shows the error, nothing is written half way (one file
  write holds the group and every child).
- State machine (group): `waiting -> split` (approve), `waiting -> changes`,
  `waiting -> declined`, `waiting -> cancelled` (withdraw, Sending change).
  `split` is final; `split -> sending` is impossible because `send` refuses a
  group id. Children follow the existing single machine unchanged.
- Scale: 50 people is the cap; 10x (500) is refused by design. What breaks
  first past the cap is the owner's ability to read the list, not the code.
- Single points of failure: the one save at approval (handled above).
- Rollback: revert the release. An older app reading a `split` group drops it
  after 7 days; its children are ordinary approved emails and still send. A
  waiting group read by an older app would show a card with an empty To that
  cannot send; exposure is the window between a downgrade and the owner's next
  decision. Accepted as is: the app only updates forward.
- Platform: `fillBlanks` and the people rules are pure and reusable for E5 and
  any later WhatsApp group.

No issues needing a decision.

## Section 2: Error and rescue map

```
  CODEPATH                 | WHAT CAN GO WRONG                   | HANDLING              | MEMBER / OWNER SEES
  propose (people)         | neither or both to/people           | 400 refusal           | member: which to use
                           | <2 or >50 people, repeat address    | 400 refusal           | member: the rule and the address
                           | bad address, bad name chars, long   | 400 refusal           | member: the person named
                           | unknown blank, {line} missing        | 400 refusal           | member: the blank and the people
                           | to/cc/reply_to/forward/answers/      | 400 refusal           | member: not with people
                           |   offer_standing with people         |                       |
  card Approve             | unknown blank after owner edit       | refused before save   | owner: the blank, Approve off
                           | everyone removed                     | Approve disabled      | owner: nothing to approve
                           | split save fails                     | decide errors, stays  | owner: the existing save error
                           |                                      |   waiting             |
  send with group id       | member sends the group               | 409 with unsent ids   | member: send these ids
  send child               | all existing single send failures    | unchanged             | unchanged
  sweep                    | children unsent after an hour        | one reminder per group| Michael: the people unsent
```

No catch alls added. No GAP rows.

## Section 3: Security

| Threat | Likelihood | Impact | Mitigated |
|---|---|---|---|
| Header injection through a name (`a", x@evil.com`) adds a recipient | Med (names may come from outside text) | High (unapproved send) | Yes: characters refused and `{name, address}` objects to nodemailer |
| Outside text talks the member into a 50 person send | Low | Med | Yes: every person is on the owner's card; nothing goes without Approve |
| Blank fill pulls in other data | Low | Low | Yes: only `{name}` and `{line}` from the approved list |
| Memory leak of addresses | Low | Med | Yes: memory names domains only (ship D6) |
| A child sent to an address not approved | Low | High | Yes: children are built from `approved.people` in the same save; send uses the stored child only (P4) |

## Section 4: Data flow and interaction edges

```
  propose input -> VALIDATE (people, blanks, chars) -> STORE group waiting
     nil/empty: refused | too long/multi line: refused | duplicate: refused
  card edits -> VALIDATE blanks -> decide -> SPLIT (one save) -> children approved
     save fails: stays waiting | double click: decide checks state waiting
  child send -> existing path (sending mark first, never resend)
```

Async: the only shared state is mail-proposals.json, written through
`MailApprovals` synchronously (read, change, write in one tick); a member
re-proposing the same group while the owner approves either lands before
(replaces the waiting card, the owner's decide finds it gone and shows the
existing "no longer waiting" error) or after (a new waiting card). Same
mechanism as single cards today.

| Interaction | Edge case | Handled | How |
|---|---|---|---|
| Approve | double click | Yes | `busy` on the card and state check in decide |
| Approve | member withdrew meanwhile | Yes | existing not waiting error |
| Remove person | remove all | Yes | Approve disabled |
| Remove person | list of 50 | Yes | list folded after 5 with a count (Section 11) |
| Preview | person with no line and `{line}` used | Yes | refusal before Approve |

## Section 5: Code quality

- Fits existing patterns: `approved.people` mirrors `approved.files`; pure
  helpers in `src/shared/mailProposals.ts` beside `approvedFiles`.
- `decide()` already branches on edits and files; the split goes in its own
  function `splitGroup(p, approved)` so `decide` gains one branch, not five.
- Naming: `people`, `toName`, `group`, state `split`.
- No new abstraction beyond the blank filler.

## Section 6: Tests

| New behavior | Type | Happy | Failure | Edge |
|---|---|---|---|---|
| propose people rules | unit (shared) | 3 people accepted | neither/both to and people; repeat address; bad chars | 1 and 51 people; `{Company}`; braces with spaces kept |
| fillBlanks | unit | name and line filled in subject, body, promises | unknown blank | empty line with `{line}` |
| fileProposal group key | unit | same people and subject replaces | different people, same subject both kept | single and group never match |
| decide split | unit (MailApprovals) | n children approved in one save, group split | save throws: group still waiting, no children | owner removed 2 of 5: 3 children |
| decision and memory text | unit | one memory note, domains only | none | removed people as count and domains |
| send group id | broker | refused with unsent ids | n/a | after all sent: says all sent |
| toName header | broker | `{name, address}` passed | name with quote refused at propose | none |
| heldFileBytes | unit | shared key counted once | n/a | 1 child sent, others held once |
| sweep | unit | one reminder per group | n/a | mixed group and single |
| card | renderer | Approve (n) sends approved.people | blank refusal disables | remove all disables |

Red first: each new test fails on today's code. Tool text change is
agent-facing (`md-mail-mcp.cjs`); no eval suite exists for it in this repo.
2am test: three people, one with a quote in the name, approve, three emails
out, one memory note. Chaos test: kill the app between the split save and the
first send; on restart the children are approved and sendable.

## Section 7: Performance

At most 50 children in one JSON write of a file that holds a few hundred
records: negligible. Shared file copies are held once (`files.key`), not 50
times. The member's 50 send calls are sequential SMTP sends, about 1 to 3 s
each [estimated].

## Section 8: Observability

- One audit row `mail-group-split` with the group id, member, mailbox and
  count at approval; each child's `mail-sent-approved` row carries `group`.
  From the log alone, a lead missing an email three weeks later is traced:
  group, child id, its state.
- No new failure report kind; a split save failure surfaces as today's decide
  error.

## Section 9: Deployment

No migration: new fields are optional and an existing file reads unchanged.
The tool text ships in the app bundle (`resources/md-mail-mcp.cjs`); members
see `people` on their next session. No flag: nothing changes until a member
proposes with `people`. Post release check: one group of two to the owner's
own test addresses from the dev office.

## Section 10: Trajectory

Reversibility 4 of 5 (one optional field and one state). Debt: Pulse still
does not count approved sends (P9, TODO candidate). Next phase: E5 lists. The
skipped E2 to E4 stay out; the owner's E3 note puts follow ups with sales and
marketing members, which the split supports since each lead is an ordinary
email.

## Section 11: Design and UX

```
  Ask me
  [Pam wants to send an email to 3 people]
    From  sales@...
    Subject [Quick demo of Don't Be Michael, {name}]
    Body    [Hi {name}, ...]                (blanks shown as chips)
    People  Caroline  caroline@...   [x]
            Kwame     arkopk@...     [x]
            Kenneth   kchuah@...     [x]     (more than 5: "and 25 more", unfolds)
    Preview (fold) [Caroline v]  filled email
    [Don't send] [Ask for changes] [Approve (3)]
```

| Feature | Loading | Empty | Error | Success | Partial |
|---|---|---|---|---|---|
| Group card | busy on Approve | Approve off when no one is left | blank refusal line, coral text with a warning mark (house pattern) | card leaves Ask me | n/a, the split is one save |

Less verbose UI rule: no help paragraph; the people list and Approve count say
it. The preview is folded by default. Recommend /plan-design-review before
building the card.

## Outside voice (DeepSeek V4 Pro via codex, read only)

Pass 1 timed out at the 5 minute limit with no output. Pass 2 (narrowed)
returned 4 findings; each checked against the code:

| # | Finding | Verified | Disposition |
|---|---|---|---|
| OV1 | High: `decide()` takes renderer values; an out of range or extra position in `approved.people` could build a child to an address never approved | Yes, `mailApprovals.ts:397` reads edit fields from the IPC | Applied as a repair of invariant P4: `splitGroup` accepts only unique positions in range, at least one, and builds each child only from `p.people[i]` |
| OV2 | Medium (approved: mark on the card): two waiting cards (group and group, or group and an older single card) can name the same lead; approving both sends the lead the outreach twice | Yes, `fileProposal` keys on `to` and subject only (`mailProposals.ts:305`) | Applied per OV2: marked on the group card |
| OV3 | Medium: a re-proposal after Ask for changes can quietly re-add someone the owner removed | Yes, removals live only in message text | Applied: the `changes` group record keeps the removed addresses (kept 7 days like any decided card) and the member's next group marks those people on the card "removed last time" |
| OV4 | Low: a `split` group pruned after 7 days loses the link its unsent children need for the grouped reminder and the group id refusal | Yes, `pruneProposals` (`mailProposals.ts:314`) | Applied: `split` is kept while any child is approved or sending; the sweep falls back to one reminder per child if the group is gone |

## Answered: OV2

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| OV2 (owner) | A lead on two waiting emails from the same member. `mailProposals.ts:305` | A) mark on the card | B and C declined | approved | Owner answer to OV2, 2026-12-10: "Mark it on the card (recommended)". Scope: a person on a group card who is also on another waiting email from the same member is marked with that email's subject |

Question: OV2: When a person on a group email is also on another waiting email from the same member (for example Pam's older single invite to Caroline), what should happen?
Recommendation: A, because it shows you the overlap where you decide, without blocking a member who meant two different emails.

A) Mark it on the card (recommended)
The person shows "also on another waiting email" with that card's subject; you remove them or Don't send the other. Effort S, risk low. ✅ You see every double before approving. ✅ No member is blocked. ❌ You still have to act on it.

B) Refuse at propose
A member can't propose a group naming someone already on its waiting emails. Effort S, risk medium. ✅ A double never reaches you. ❌ Blocks a real second email (a reply thread and an invite), and the member must withdraw first.

C) Leave as today
Both cards stay as they are. Effort S, no work. ✅ Nothing to build. ❌ A lead can get the same outreach twice.

## Accepted addition: Pulse counts approved sends

Owner answer in the TODO round, 2026-12-10: "Fix in this plan". The Pulse
observer (`src/main/index.ts:1187`) and the backfill (`src/main/pulseBackfill.ts:121`)
count `mail-sent-approved` rows with an `agentId` as a member's sent email, as
they count `mail-sent`. One row per email, so a group of 30 counts 30, the same
as 30 single outreaches. Test: one approved send gives one Pulse sent point,
live and on backfill. An approved send writes only `mail-sent-approved`
(`mail.ts:2003`, with `grant` when under a grant); `mail-sent` comes only from
direct sends (`mail.ts:2053`, `2233`), so no email is counted twice.

Approval readiness: PASS. Checked rows: D1 (owner answer "One group email, one
card"), E1 to E5 (owner answers recorded in the 0G table), S1 ("Split at
approval"), OV2 ("Mark it on the card"), Pulse fix ("Fix in this plan"),
documents ("Approve, continue"). OV1, OV3 and OV4 are repairs of approved
invariants (P4, the owner's removals, the reminder S1 promised). No pending
rows.

## Reality rows

```
premise | P1 to P11 above, each with a file:line receipt | unverified=0
```

REALITY: premise-table pass P1 to P11 receipted, unverified=0 src/shared/mailProposals.ts:68
REALITY: already-done pass no group email on origin/main since 2026-12-01 (recent mail commits are threading and time) src/shared/mailProposals.ts:305
REALITY: surface-check pass the `propose` and `send` tools exist; `people` is new by design resources/md-mail-mcp.cjs:110
REALITY: binding-decisions pass none on this branch; send-on-approval owner decisions 1 to 5 kept docs/designs/send-on-approval.md:16
REALITY: numbers pass 180 s limit measured from code, 50 cap and 1 to 3 s per send marked estimated resources/md-mail-mcp.cjs:23
REALITY: deferred-asks pass no linked issue; the owner's two problems are both answered (one edit, one approval) docs/designs/one-approval-many-recipients.md:9
REALITY: pr-count pass no ship policy; one PR on the running branch .gstack/ship-policy.json:absent

PLAN_REALITY: 7/7 rows, 0 unverified.

## NOT in scope

- E2 test copy: skipped by the owner ("Skip").
- E3 who replied and E4 follow ups: skipped; owner: sales or marketing track
  and follow up each lead as a single outreach.
- E5 list from HubSpot, CSV or sheet: deferred (TODOS.md, "Group emails").
- Editing names and lines on the card: not approved (scope is remove only).
- Group sending under Can send, Draft only, and on WhatsApp.
- An owner control to stop the rest after Approve (none exists for a single
  approved email either).

## What already exists

| Need | Existing code | Reused |
|---|---|---|
| Store a proposal | `mail-proposals.json` via `MailApprovals` | Yes, plus `people`, `toName`, `group`, state `split` |
| Owner card with edits | `MailProposalCards.tsx` | Yes, plus the people list and preview |
| Approve with positions kept | `approved.files` | Pattern reused for `approved.people` |
| Send only what was approved, never twice | `mail.ts:1929` to `1996` | Yes, unchanged, per child |
| Promises to Michael | `promiseMessage` | Yes, per child |
| Unsent reminder | `MailApprovals.sweep` | Yes, grouped per group |
| Memory of decisions | `memoryLine` | Yes, one line per group |

## Dream state delta

After this ships: an outreach of any size up to 50 is one read, one edit and
one approval, and each lead is an ordinary email the office already knows how
to track. Left for the 12 month ideal: lists from the CRM (E5), and outreach as
a job with its own follow up rules, which the owner places with sales and
marketing members rather than the app.

## Failure modes registry

```
  CODEPATH            | FAILURE MODE                          | RESCUED? | TEST? | USER SEES?               | LOGGED?
  --------------------|---------------------------------------|----------|-------|--------------------------|--------
  propose people      | invalid people or blanks              | Y        | Y     | member: refusal reason   | n/a
  propose people      | name injects a recipient              | Y        | Y     | member: refusal reason   | n/a
  card Approve        | blank broken by owner edit            | Y        | Y     | owner: refusal line      | n/a
  decide split        | out of range or extra position        | Y        | Y     | owner: decide error      | n/a
  decide split        | save fails                            | Y        | Y     | owner: decide error      | existing
  send group id       | member sends the group                | Y        | Y     | member: ids to send      | n/a
  child send          | any single send failure               | Y        | exist | as today                 | as today
  sweep               | children unsent, group pruned         | Y        | Y     | Michael: reminder        | as today
  re-propose          | owner removed person re-added         | Y        | Y     | owner: removed last time | n/a
  two waiting cards   | same lead twice                       | Y        | Y     | owner: overlap mark      | n/a
  Pulse               | approved send not counted             | Y        | Y     | owner: correct numbers   | n/a
```

0 CRITICAL GAPS.

## Scope expansion decisions

CEO plan: /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/ceo-plans/2026-12-10-one-approval-many-recipients.md
- Accepted: E1 (one line per person).
- Deferred: E5 (lists).
- Skipped: E2, E3, E4.

## Stale diagram audit

The files this plan touches hold no ASCII diagrams for this path
(`docs/designs/send-on-approval.md` has none). None stale.

## Implementation Tasks

Synthesized from this review's findings. Effort assumes features at about 30x
and tests at about 50x human to CC.

- [ ] **T1 (P1, human: ~4h / CC: ~15min)** shared: `people`, `toName`, `group`, state `split`; `fillBlanks`, people and blank refusals, `groupLabel`
  - Surfaced by: Working plan, Section 2
  - Files: src/shared/mailProposals.ts, test/mail-group.test.cjs
  - Verify: node --test test/mail-group.test.cjs
- [ ] **T2 (P1, human: ~3h / CC: ~10min)** broker: `propose` with `people`, schema without required `to`, refusals
  - Surfaced by: Working plan, Section 3 (header injection)
  - Files: resources/md-mail-mcp.cjs, src/main/mail.ts
  - Verify: broker tests for each refusal row in Section 2
- [ ] **T3 (P1, human: ~4h / CC: ~15min)** `decide` split in one save with position checks (OV1); `split` kept while children are open (OV4); removed people kept (OV3)
  - Surfaced by: S1, Outside voice
  - Files: src/main/mailApprovals.ts, src/shared/mailProposals.ts
  - Verify: split, save failure and position tests
- [ ] **T4 (P1, human: ~2h / CC: ~10min)** send: `{name, address}` for `toName`; group id refused with unsent ids; `heldFileBytes` counts a key once; grouped sweep
  - Surfaced by: Section 3, S1
  - Files: src/main/mail.ts, src/main/mailApprovals.ts, src/shared/mailProposals.ts
  - Verify: broker and sweep tests
- [ ] **T5 (P1, human: ~6h / CC: ~20min)** card: people with remove, fold after 5, overlap mark (OV2), removed last time mark (OV3), preview, Approve (n), blank refusal line; IPC and preload carry `approved.people`
  - Surfaced by: Section 11, OV2, OV3
  - Files: src/renderer/src/components/MailProposalCards.tsx, src/main/index.ts, src/preload/index.ts, the renderer strings
  - Verify: renderer tests; run the dev office with a group of two to test addresses
- [ ] **T6 (P1, human: ~2h / CC: ~10min)** Pulse counts every member send (R1): `mail-sent`, `mail-sent-approved`, `mail-sent-standing`, and a new id only `mail-sent` row for own mailbox Can send; live and backfill; a grant send counted once
  - Surfaced by: P9, owner "Fix in this plan"
  - Files: src/main/index.ts, src/main/pulseBackfill.ts, src/main/mail.ts
  - Verify: Pulse tests for approved, standing, own mailbox and grant sends
- [ ] **T7 (P2, human: ~1h / CC: ~5min)** text and docs: `propose` tool text for `people`, Send on approval wording, `mail-group-split` audit row, send-on-approval.md, FEATURES
  - Surfaced by: Behavior changes, Section 8
  - Files: resources/md-mail-mcp.cjs, src/shared/mailProposals.ts, src/main/mail.ts, docs/designs/send-on-approval.md, docs/FEATURES.md
  - Verify: no dashes in the new strings; tool text test

## Completion summary

```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | SELECTIVE EXPANSION                         |
  | System Audit         | Send on approval holds one recipient per    |
  |                      | proposal; approved sends missing from Pulse |
  | Step 0               | D1 group card; E1 added; S1 split at approve|
  | Section 1  (Arch)    | 1 issue found (older app reading a group)   |
  | Section 2  (Errors)  | 12 error paths mapped, 0 GAPS               |
  | Section 3  (Security)| 5 issues found, 1 High severity (mitigated) |
  | Section 4  (Data/UX) | 5 edge cases mapped, 0 unhandled            |
  | Section 5  (Quality) | 0 issues found                              |
  | Section 6  (Tests)   | Diagram produced, 0 gaps                    |
  | Section 7  (Perf)    | 0 issues found                              |
  | Section 8  (Observ)  | 0 gaps found                                |
  | Section 9  (Deploy)  | 1 risk flagged (downgrade window)           |
  | Section 10 (Future)  | Reversibility: 4/5, debt items: 0           |
  | Section 11 (Design)  | 0 issues; /plan-design-review recommended   |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (6 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 12 rows, 0 CRITICAL GAPS                    |
  | Failure modes        | 11 total, 0 CRITICAL GAPS                   |
  | TODOS.md updates     | 2 items proposed (E5 added, Pulse kept in)  |
  | Scope proposals      | 5 proposed, 1 accepted (EXP + SEL)          |
  | CEO plan             | written                                     |
  | Outside voice        | DeepSeek V4 Pro via codex: pass 1 timed out,|
  |                      | pass 2 completed, 4 findings, 4 resolved    |
  | Lake Score           | N/A (no coverage scored questions)          |
  | Diagrams produced    | 5 (architecture, data flow, error map,      |
  |                      | build sequence, card flow)                  |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows (PLAN_REALITY), 0 unverified       |
  +====================================================================+
```

### Unresolved decisions

None.

## Eng review (2026-12-10)

Target: this plan (owner named it). Report file: this plan.

### Scope challenge

- Complexity: about 12 files [estimated] (the CEO list plus `src/main/pulseBackfill.ts`), no new class or service. The gate trips on files. Structure: no smaller arrangement keeps the approved scope (every file is a thin edit on the existing path), so the original arrangement stands. Decided without a question under the owner's standing rule that code arrangement is never asked (memory "No code arrangement questions"); feature cuts: none proposed. Scope record: feature answers: none needed; structure: original arrangement (owner standing rule); accepted scope: the CEO plan as approved; pending remedies: R1.
- Already exists: the whole single send path, `approved.files` pattern, `fileProposal`, `heldFileBytes`, `sweep`, Pulse's `logObserver` and backfill.
- TODOS: nothing in TODOS.md blocks this; E5 sits there.
- Distribution: no new artifact; the tool text ships in `resources/`.
- Result: scope accepted as is.

### Decision ledger

### R1: How far the Pulse fix reaches
Finding: 1, INFORMATIONAL, confidence 9, `src/main/index.ts:1187`, eng review
Plan baseline: Pulse counts approved sends (`mail-sent-approved`), owner answer "Fix in this plan", 2026-12-10.
Runtime evidence: Pulse's "emails sent" counts only `mail-sent` (`index.ts:1187`, `pulseBackfill.ts:121`), which is written only for sends from a mailbox the member sends from under a grant (`mail.ts:2053`, `2233`). A Can send email from the member's own mailbox writes no row at all, and a standing approval send writes `mail-sent-standing` (`mail.ts:2085`). So today Pulse misses approved, standing and own mailbox Can send emails.
Comparison grid:

```text
Commitment                          | Current (approved)      | A all member sends | B approved only
Approved sends counted              | yes (owner)             | yes                | yes
Standing approval sends counted     | no                      | yes                | no
Own mailbox Can send counted        | no                      | yes, new id only row | no
Each email counted once             | required                | yes                | yes
```

Question D1:
D1: Pulse's "emails sent" misses more than approved emails: a member's Can send emails from its own mailbox and its standing approval sends are not counted either (only sends from a shared, send only mailbox are). Should the Pulse fix count every email a member sends?
Project: Don't Be Michael, Pulse "emails sent" for members.
ELI10: Pulse counts a member's sent emails from one kind of log line, which only one rare kind of send writes. Most sends never show up.
Stakes: whether Pulse shows real sending for every member, or only for those on Send on approval.
Recommendation: A, because the root cause is the same log line and fixing one kind leaves Pulse wrong for most offices.
Header: Pulse reach
Options:
A) Count every member send (recommended)
Count approved, standing and own mailbox Can send emails, one per email; own mailbox sends gain an id only log row like the grant one. Effort S, risk low. ✅ Pulse is right for every member. ✅ One fix for one cause. ❌ Pulse numbers jump for past days after backfill.
B) Approved emails only
Count only approved sends, as approved in the CEO review. Effort S, risk low. ✅ Smallest change. ❌ Can send and standing members still show 0 sent.

State: approved
Actual answer: A, "Count every member send (recommended)", owner, 2026-12-10
Accepted scope: Pulse "emails sent" counts every member send, one per email: `mail-sent` (grant), `mail-sent-approved`, `mail-sent-standing`, and a new id only `mail-sent` row (no `grant`) for a Can send email from the member's own mailbox, written where `mail.ts:2233` writes the grant row. Live (`index.ts:1187`) and backfill (`pulseBackfill.ts:121`). Backfill counts past approved and standing sends; past own mailbox sends wrote no row and stay uncounted.

### R2: Body cap for a group email (decided, small mechanic)
Finding: 2, INFORMATIONAL, confidence 8, `src/main/mailApprovals.ts:88` (`const BODY_MAX = 200_000;`), eng review
Every child copies the filled body, and `mail-proposals.json` is rewritten whole on every state change (`markSending`, `markSent`, `mailApprovals.ts:362` to `391`). At the 50 person cap a 200,000 character body makes a file of about 10 MB rewritten on the main process about 150 times during one outreach: a stall for the owner's window. Decided under the owner's standing rule that plan reviews take the recommendation on small mechanics: a group email's body is capped at 20,000 characters (refused at propose with the limit); single emails keep 200,000. Named harm: main process stalls and multi MB rewrites. Cost: a group email longer than about 3,000 words must be split or sent as single emails.
State: approved (owner standing rule, memory "Plan reviews: decide small choices")

### R3: One home for the blank rules (decided, small mechanic)
Finding: 3, INFORMATIONAL, confidence 8, red flag "hand synced list": the blanks `{name}` and `{line}` would be checked in the broker (`mail.ts`) and on the card (`MailProposalCards.tsx`). Decided: the blank list, `fillBlanks` and `blankProblem` live once in `src/shared/mailProposals.ts`; the broker and the card both call them; the tool text in `md-mail-mcp.cjs` (which cannot import TypeScript) is pinned by a test against that list.
State: approved (owner standing rule)

### Section 1: Architecture

`[INFORMATIONAL] (confidence: 8/10) src/main/mailApprovals.ts:397` — `decide()` already carries files, standing, notes and memory in about 70 lines; the split must be its own `splitGroup(p, approvedPeople)` called from the approve branch, so one save still holds the group and every child (`this.save({ proposals: ... })`, `mailApprovals.ts:446`). Disposition: in the plan (Section 5 of the CEO review), carried.

Design twice: no new module or public surface; the group is a field and a state on `MailProposal`, the split a function inside `MailApprovals`. The second shape (a group record with per person state) was the owner's S1 choice B/C, declined. Red flags: hand synced list (R3, fixed); two ways to do one task: none (the member always sends one approved email per call); split ownership: none (`MailApprovals` alone writes proposals).

Production failure per new path: the split save fails (disk full): `save` throws inside `decide`, the card stays waiting, the IPC returns the error to the card. Covered by test T3.

### Section 2: Code quality

- `[INFORMATIONAL] (confidence: 9/10) test/md-mail-mcp.test.cjs` — the tool schema is pinned by tests; dropping `to` from `required` on `propose` (`md-mail-mcp.cjs:112`) needs that test updated, not loosened: it must still require `to` on `draft`.
- `[INFORMATIONAL] (confidence: 7/10) src/main/mailApprovals.ts:358` — `file()` toasts "has an email for you to approve"; a group says "has an email to {{n}} people for you to approve". Mechanic, carried.
- No shared code extraction beyond R3.

### Section 3: Tests

```
CODE PATHS                                         USER FLOWS
[+] shared/mailProposals.ts                        [+] Owner approves a group
  ├── fillBlanks         [GAP] new                  ├── [GAP] three people, one removed, Approve (2)
  ├── blankProblem       [GAP] new                  ├── [GAP] {line} used, a person without a line: Approve off
  ├── peopleProblem      [GAP] new                  └── [GAP] overlap and removed last time marks
  ├── fileProposal       [★★★ TESTED] single rule    [+] Member sends
  │   └── group key      [GAP] new                    ├── [GAP] each child by id, one memory note
  ├── heldFileBytes      [★★ TESTED] single           └── [GAP] send with the group id refused
  │   └── shared key     [GAP] new                  [+] Pulse
  └── decisionMessage / memoryLine (group) [GAP]      └── [GAP] every member send counted once
[+] main/mailApprovals.ts
  ├── decide → splitGroup  [GAP] positions, one save, save failure
  ├── sweep grouped        [GAP]
  └── prune keeps split    [GAP]
[+] main/mail.ts
  ├── propose people       [GAP] each refusal row
  ├── send toName object   [GAP]
  └── own mailbox mail-sent row [GAP]
[+] main/index.ts, pulseBackfill.ts  [GAP] three row kinds counted
```

Regression rule: `fileProposal`, `heldFileBytes`, `decide`, `sweep` and the Pulse observer change for everyone. Existing single card behavior is the approved contract ("single cards already filed are left for the owner"; children are "ordinary" emails), so each change keeps its current tests green and adds a single card row where the code branches (a single card still replaces on `to` and subject; a single email's held bytes; a single unsent reminder; a grant send counted once, not twice). CRITICAL: a grant send must not be counted twice now that own mailbox sends write `mail-sent` too.

Test homes: rows in `test/send-on-approval.test.cjs` (decide, sweep, file, held bytes), `test/mail-promises.test.cjs` (promises per child), `test/md-mail-mcp.test.cjs` (schema), `test/pulse-backfill-on-open.test.cjs` and `test/pulse-telemetry.test.cjs` (counting), and one new `test/mail-group.test.cjs` for the pure blank and people rules. No eval suite covers tool text here.

Value cards (one per critical path):
- Value: protects=a group child goes only to an address on approved.people; fails_when=splitGroup trusts renderer positions or values; why_new=no group code exists; seam=none; no_claim=SMTP acceptance (mock mail service)
- Value: protects=one save holds the group and all children; fails_when=children are written one save at a time; why_new=decide has no multi record write; seam=none; no_claim=disk durability (temp folder)
- Value: protects=a name cannot add a recipient; fails_when=the To header is built as a joined string; why_new=no name on single sends; seam=none; no_claim=nodemailer header encoding beyond the object form
- Value: protects=each member send counted once in Pulse; fails_when=a grant send writes two counted rows; why_new=only grant rows counted today; seam=none; no_claim=Pulse tile rendering

Test plan artifact: written to the project folder (see report).

### Section 4: Performance

- R2 bounds the only real cost (children copying a large body).
- 50 sequential member send calls, each one SMTP send and about 3 store writes of a file of a few hundred KB at most [estimated]: fine.
- Pulse backfill reads two more row kinds in the same pass: no extra file read.

### Outside voice

Skipped: the owner's limit is two DeepSeek passes, both used on this plan in the CEO review today (pass 2 completed, 4 findings resolved). No completed external review for the eng phase.

### Eng approval readiness

Approval readiness: PASS. R1 (owner answer A), R2 and R3 (owner standing rule on small mechanics), structure (owner standing rule on code arrangement). CEO rows unchanged.

### Eng completion summary

- Step 0: scope accepted as is; 12 files, no new class or service.
- Architecture: 1 issue (decide length, carried).
- Code quality: 2 issues (schema test, toast), plus R3.
- Tests: diagram produced, 19 gaps, all assigned to tests in T1 to T6; 1 CRITICAL regression row (grant send counted once).
- Performance: 1 issue (R2, decided).
- NOT in scope: past own mailbox sends in Pulse (no row was ever written).
- Failure modes: 0 critical gaps.
- Outside voice: skipped (limit used).
- Unresolved decisions: 0.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | 5 proposals, 1 accepted, 1 deferred |
| Outside Review | codex (DeepSeek V4 Pro), plan review | Independent 2nd opinion | 2 | completed in the CEO phase (pass 1 timed out); skipped in the eng phase (two pass limit used) | 4 findings; 4 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 6 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** codex with the deepseek-review profile. CEO phase: pass 1 timed out at 5 minutes, pass 2 completed with 4 findings, all resolved. Eng phase: skipped, no completed external review (the owner's two pass limit was used).
- **VERDICT:** CEO + ENG CLEARED — ready to implement. Design review recommended for the group card.

NO UNRESOLVED DECISIONS
