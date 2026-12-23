# Cards about someone the team suspects

Status: BUILT 2026-12-22, ships in 0.7.1. Live test (a planted scam enquiry and a planted bank change, member then Michael, two
runs each) changed four things: a HubSpot or GitHub record given only by number goes back for its link; "money" and "confirm" are read inside
"suspect" or beside it; a link written in a source's id opens; an address written evil[.]example still counts as the stranger's. Shared pages, short
links and more payment pages were added to the ones that never open. CEO and engineering reviewed (2026-12-22). Mode: HOLD SCOPE (chosen for the owner under the standing rule to decide review mechanics; the owner's four answers set the scope).

Owner (2026-12-22), on a card asking to block a suspected scam contact in HubSpot: "it is hard to understand why it is
scammy and if it is coming from hubspot it should have link of it. looking at full context does not give much info
either. the link is actually a mailto link to send the email to this person which is contradiction ... Investigate such
situation that can happen with other 3rd party systems as well for business owners".

Names and addresses here are made up. The case is real, from the office's own records.

## What happened

| Step | What was known | What was lost |
|---|---|---|
| Quality's HubSpot check | The full message, the record number, a link pattern | Reported in words, no link |
| Sales looked it up | HubSpot's own link to the contact, and five reasons it looks like a scam | Sent Michael the reasons, not the link |
| Michael's card | The five reasons | The card says "probably a scam". Its source is `HubSpot contact billing@nortthwind.example`, an address where the record number belongs |
| The app's missing link check | Runs every turn (`ownerRequests.ts:582` `askMissesSource`) | Passed it: any words in `id` count (`askSources.ts` `hasUsableSource`) |
| The card on screen | | The address became a link that starts an email to the suspect (`MarkdownPreview.tsx`, card mode) |

So the instructions were already right (`hive.ts:526` asks for the link and "the record's own id, never its name") and were not followed. An instruction alone is not the fix.

## How common [measured: 503 asks in three offices, 10 Nov to 22 Dec 2026]

- 5 asks use scam words on the card or in its background; 1 of them (the HubSpot one) had nothing to open.
- 21 sources give an id and no link; 18 of those ids are not a record number. 4 asks had such a source and nothing else to open.
- 21 asks show a plain email address, which the card turns into a "write to them" link.
- No ask about changed bank or payment details was found in any of the three offices. P4 is prevention.

## Other outside systems

The same card can come from anywhere a stranger's words reach the office.

| Where it arrives | What a stranger controls | One click today | After this plan |
|---|---|---|---|
| HubSpot or another CRM: form entry, chat | Name, address, message, website | Starts an email; opens their site | Address copies; their links are off; the record's link works |
| Mailboxes: phishing, fake alerts | Sender name, links, attachments | Opens their site or file from the opened email | Links and attachments off in that email |
| WhatsApp, LinkedIn, Slack messages | Message, links | Opens a link quoted on the card | Quoted words are plain text |
| QuickBooks, Stripe, bills by email | Pay to details, payment links | Opens the payment link | Suspect card, confirm with the contact on file (P4) |
| Google Docs, Drive, calendar invites | A shared file or meeting link on a trusted site | Opens it, under Google's name | Off on the card, even as a source; its site is shown |
| GitHub issues and pull requests | Text, links, code | Opens a link quoted on the card | Quoted words are plain text |
| Account alerts pretending to be Google, Stripe or a bank | Everything | Opens the fake sign in page | Links off; the card names the real site in words |

## The design

One new field on an ask, written by Michael from what the member gave him:

```json
"suspect": {
  "who": "Sam Porter, billing@nortthwind.example",
  "why": ["The address copies Northwind's name with an extra letter", "It names no company or project", "It pushes to send us files"],
  "said": "We are evaluating partners. May I send over the technical requirements?",
  "money": false,
  "confirm": "Call Dana at Northwind on the number in QuickBooks"
}
```

`money` and `confirm` are only for a request to change where money goes. `"notSuspect": true` on the ask says the scam words are about something else.

```
 stranger's words ─> member reads (HubSpot, mail, ...) ─> report or filing: reasons, their words, the tool's link
                                                              │
                                                              v
                      ┌──────────────── Michael writes the ask with "suspect" and "sources"
                      v
   tasks.json ─> src/shared/suspect.ts suspectOf(entry)
                      ├─> ownerRequests.ts: something missing? ─> back to Michael in his turn list
                      ├─> AskMeTab: Why, They wrote, Check with, Open the record
                      ├─> card text and card detail: strangers' links are plain text
                      └─> EmailTabView: an email that ask cites opens with links and attachments off
```

**On the card, in this order:** the question; **Why we are wary** (one to three lines); **What they wrote** (plain text, never markdown; the ask keeps all of it, the card shows the first 400 characters); for money, **Check with**; the record's link; the options. The owner approved the link on the face of this one kind of card; every other card keeps sources under See full context (owner, 2026-11-10).

**What stays clickable on a suspect card:** only its `sources` (and the same address where the ask names it). A source is refused when it is on the suspect's own domain, appears in the whole of `said`, or sits on a file sharing site (Google Docs or Drive, Dropbox, OneDrive, Notion), where anyone can put a page. Text links that are not sources are plain text, with the site shown.

**Addresses on every card:** an email address is plain text with a copy button; "Copied" shows for two seconds. This covers every place card text is drawn, which includes Michael's replies.

**The opened email:** for an email the suspect ask cites, the frame gets `sandbox=""` in place of `allow-popups`, so no link can open. A style line prints each link's address after its words. Attachments list by name and size with no button. The email tab rereads the cards when they change, so an email already open locks as soon as its card marks a suspect. A line says why. Links start off and turn on once the app has read the cards and found no suspect; if the cards can't be read they stay off, with Try again. Open in Gmail is unchanged. Web pictures stay off too, with no Show pictures (changed before the 0.7.1 release: loading one tells the sender the email was opened).

**The check** (`askMissesSuspect`), every turn, beside the missing link check. An ask goes back to Michael when:

| Case | Sent back for |
|---|---|
| `suspect` with no `why` | reasons |
| `suspect` with no `said` and no email link in sources | their words |
| `suspect` with nothing that opens and no real record number (an address or a name is not one), unless the ask says `noSource`, for a call or a visit | the link from the tool |
| A money change (`money`, or bank and payment change words whatever `money` says) with no `confirm` | who to check with, or "We have no contact on file. Find their number yourself, not from this message" |
| Scam words, or changed bank or payment details, and no `suspect` or `notSuspect` | mark it one way or the other |

The card stays visible while Michael fixes it, because a hidden card nobody finishes would be a silent loss. Scam words alone never turn links off (E1): only a marked suspect does. Until Michael marks it, the ask's links still open; its addresses never start an email either way.

## Behavior changes

| # | Who | Today | After | What the owner sees |
|---|---|---|---|---|
| B1 | Every member | Reports a suspect in words | Gives reasons, their words and the tool's link in the report or filing | Reasons on the card |
| B2 | Michael | May write "probably a scam" | Fills `suspect`; no option writes to, pays or opens anything from the suspect | A card that explains itself |
| B3 | The app | Accepts any id as a source | On a suspect card, needs a link or a real record number | A link that works |
| B4 | Every member and Michael | New bank or payment details go to Michael (house rule 13) | They always reach the owner as a suspect card, with the contact already on file | "Check with" on the card |

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| P1 what a suspect card shows (owner) | `hive.ts:526`; `ownerRequests.ts:582` | Up to three plain reasons, their own words and a working link on the card; the app returns a card missing any of them; every outside system | none | approved | Owner, D1, 2026-12-22: "Reasons and link, checked (recommended)" |
| P2 addresses on cards (owner) | `MarkdownPreview.tsx`; replaces named-links.md D2/R2 | Plain text on every card; a click copies; none starts an email | none | approved | Owner, D2, 2026-12-22: "Never start an email (recommended)" |
| P3 links and attachments from a suspect (owner) | `EmailTabView.tsx:182`, `emailFrame.ts` | Off on the card and in the email it cites; text readable, shows where a link goes; other emails unchanged | none | approved | Owner, D3, 2026-12-22: "Turn them off (recommended)" |
| P4 changes to where money goes (owner) | `hive.ts:351` | Always a suspect card until checked, with the contact already on file | none | approved | Owner, D4, 2026-12-22: "Suspect until checked (recommended)" |

Approval readiness: PASS (P1 D1, P2 D2, P3 D3, P4 D4).

## Review sections (HOLD SCOPE)

1. **Architecture:** one reader (`suspect.ts`) used by the check, the card and the email tab, so they can't disagree. No new store: the ask already lives in `tasks.json`. Rollback: revert; an older app ignores the extra field.
2. **Errors:** see the registry below. 0 critical gaps.
3. **Security:** a stranger's words reach the card only as plain text. Navigation inside an opened email is already refused by main (`emailFrame.ts` `frameNavigationAllowed`, `index.ts:3859`), so `sandbox=""` closes the last way out, a new window. Left open on purpose: Open in Gmail, which the owner chose as the way to use a real email's links (D3).
4. **Edge cases:** an email opened before its card is marked; one card with a suspect ask and an ordinary ask (only emails the suspect ask cites lock); the owner clears a suspect (Michael removes `suspect`, links return); copying twice; a suspect with no message; long or right to left names.
5. **Quality:** scam words and money words live in one list with a table test. `mdLinks.ts` keeps naming links; only what a click does changes.
6. **Tests:** below.
7. **Performance:** pure string checks over open asks, once per turn. No issue.
8. **Seeing it work:** the check uses the turn list that already logs each kind. No new telemetry.
9. **Rollout:** open cards are checked on the first turn after the update, so the current HubSpot card goes back to Michael by itself. Agents need a restart to read the new wording, as with every rule change.
10. **Later:** reversibility 5/5. If Michael often misses the field, the app can build the card from the filing.
11. **Design:** order is decision, why, their words, record, options. Mockup: [suspected-scam-cards-mockup.html](suspected-scam-cards-mockup.html). The labels are plain text headings read in order by a screen reader; Copy is a real button.

## Error and failure registry

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| `suspectOf` | `suspect` is not an object, or `why` is not a list | Y: treated as marked with parts missing | Y | Links off, card as written | Y, turn list |
| `askMissesSuspect` | Michael never fixes the card | Y: asked every turn | Y | The card, links off | Y, turn list |
| Scam words about something else | Michael is asked once to mark it `notSuspect` | Y | Y | Nothing changes | Y, turn list |
| Email tab reads cards | `hiveTasks` fails | Y: links stay off, Try again | Y | A line saying so | N, same as today |
| Copy address | Clipboard refused | Y | Y | "Couldn't copy" | N |
| Member leaves out reasons | Michael asks them | Y | Prompt test | Card a little later | Y, message log |

Not caught: a scam nobody notices, that uses none of the words and asks for no money change. The address still can't start an email (P2).

## Tests

| Behavior | Kind | Must fail when |
|---|---|---|
| The five checks, plus marked, `notSuspect` and `noSource` | Unit table on `suspect.ts` | An email address or a name counts as a record number |
| Scam and money words | Unit table, with ordinary cards that mention banks or phishing training | An ordinary bank card is flagged as a change |
| Which links open on a suspect card | Unit | A sharing site, the suspect's domain or a link in `said` opens |
| Card shows why, words, check with, record link; words never become markdown | Renderer test | `said` with a link draws a link |
| No address on a card starts an email | Renderer test | `mailto:` reaches `openExternal` from card text |
| Suspect email: no `allow-popups`, addresses printed, attachments without buttons; ordinary email unchanged | Unit plus renderer | Any other email changes |
| An open email locks when its card is marked | Renderer test | The cards are read only once |
| Rule text for members and Michael | Existing rule tests | A rule is dropped |
| Real run: a planted enquiry through a member and Michael | Live, throwaway office folder | The card lacks a reason or link |

## NOT in scope

- The app judging senders itself, such as how new a web address is. Declined at D1 (option C not chosen).
- Making the record number rule stricter on ordinary cards: 3 other asks in six weeks [measured].
- Building record links from a number (SRC-3, already in TODOS.md). HubSpot did give the link here.
- Open in Gmail on a suspect's email.

## What already exists and is reused

`sources` and its reader, the missing link check and Michael's turn list, the card source chips, `labelMismatch` and `linkName`, the row that finds the cards citing an email, house rule 13.

## Dream state

Today a card says "trust us, it's a scam". After this it shows its evidence and nothing on it can hurt you. In a year the office handles most of these alone and you see only money and real doubt.

## Outside challenge

DeepSeek V4 Pro, one pass on the design: 8 findings. Five changed the plan: open emails relock (3), money words count whatever the flag says (4), sharing sites are off (6), all of `said` is compared (7), a suspect with no record (8). One changed wording: no contact on file (5). Two were not taken: Open in Gmail is the owner's own choice (1); links loading inside the email are already refused by main (2).

## Engineering review

Tried on real data: a trial of the word checks over all 838 asks in three offices, and of the record number rule over all 21 id only sources plus ten made up ones.

| # | Finding | Evidence | What the plan now says |
|---|---|---|---|
| E1 | Scam words are wrong too often to turn links off | 8 of 838 asks hit; 3 were about security settings or used "suspected" in passing, and their links are ones the owner needs | Words only ask Michael to mark the card. A marked suspect turns links off |
| E2 | Money words are a weak net | 3 hits in 838, all wrong; 3 of 9 made up requests missed ("Please wire to a different account") | The member rule is the real guard: whoever reads the message marks it. Words are a backstop. Tune with the nine and the three, and drop "account details" |
| E3 | The app's own domain rule would block real records | A fake alert that names a real `hubspot.com` or `stripe.com` address would refuse the genuine record link | The suspect's domain rule skips record pages: `app.hubspot.com`, `qbo.intuit.com`, `dashboard.stripe.com`, `github.com`, `mail.google.com`. Payment pages (`buy.stripe.com`, `invoice.stripe.com`) are never a source on a suspect card |
| E4 | A saved attachment opens from the card | `save_attachment` puts the file in a folder, and a path on a card is a chip that opens it (`FileChip.tsx`) | On a suspect card only `.md`, `.txt` and `.csv` files open, in the app's own tab. Others show their name |
| E5 | Changing `sandbox` on a shown email does nothing | Browsers apply it when the frame loads | The frame is keyed by locked or not, so it loads again |
| E6 | Email links could flicker off for every email | The tab reads cards by itself, once (`EmailTabView.tsx:54`) | It uses the card list the window already keeps fresh every 5 seconds (`useNeedsYou.ts` `readTasks`), plus a read on opening |
| E7 | Card links and the background text are separate places | The question, options, parts, result, description and answers each draw text (`AskMeTab.tsx:766`, `AskAnswerFields.tsx:63`, `TasksKanban.tsx:558` to `623`) | One `links` setting passed to `FileText` and `MarkdownPreview`; card detail applies it when any entry is a suspect |
| E8 | "A real record number" needed a rule | 5 of 5 real ids passed, 17 of 18 vague ones failed; "287 results" passed | An id counts with a number of 3 or more digits or a mixed id of 10 or more characters, after dates are removed, and never with an `@` |

Checked and fine: the new field survives reading, answering and showing (`hiveTasks.ts` keeps every field, `mergeHumanQA` keeps what is on disk). Reports are covered by the same check. The address button must stay selectable, since people copy whole replies.

Second DeepSeek pass, 6 points. Taken: only plain text files open (its 3, sharpening E4). Not taken: turning links off on every card until proven safe (1, see E1); letting a link the stranger quoted open because it is on Stripe (2, that is how a fake payment page arrives); a 5 second gap after marking (4, accepted, the tab also reads on opening); amounts read as record numbers (5, it misread the rule); checking the contact against a list (6, no such list exists, so the rule has Michael say where in our records the contact is).

Known gaps: a bank change the member doesn't notice, and links on a card in the turn before Michael marks it.

Added tests: E1 to E8 each get a row in the tables above, with the 8 scam hits, 3 money hits and 21 sources rewritten with neutral names as cases.

```
 ask ── suspect? ──yes──> links: sources only ──> email it cites: locked frame
   │                      files: text only
   └─no─ scam or money words, no notSuspect ──> Michael marks it, links unchanged
```

## Implementation Tasks

- [ ] **T1 (P1, human: ~1 day / CC: ~5min)** shared: write the reader and checks
  - Surfaced by: Section 1, one reader; P1, P4
  - Files: `src/shared/suspect.ts`, `src/shared/ownerRequests.ts`, `test/suspect.test.cjs`
  - Verify: table tests; run over the 838 real asks and read every hit
- [ ] **T2 (P1, human: ~1 day / CC: ~6min)** window: the card, its links and copyable addresses
  - Surfaced by: P1, P2, P3, E3, E4, E7
  - Files: `AskMeTab.tsx`, `SuspectBlock.tsx`, `SourceRow.tsx`, `FileChip.tsx`, `MarkdownPreview.tsx`, `TasksKanban.tsx`, `en.json`
  - Verify: renderer tests; picture of the card
- [ ] **T3 (P1, human: ~4h / CC: ~3min)** window: lock a suspect's email
  - Surfaced by: P3, E5, E6, outside finding 3
  - Files: `EmailTabView.tsx`, `src/shared/emailFrame.ts`, `test/email-frame.test.cjs`
  - Verify: frame tests; click a link in a planted email
- [ ] **T4 (P1, human: ~3h / CC: ~3min)** rules: members and Michael
  - Surfaced by: B1, B2, B4
  - Files: `src/main/hive.ts`, rule tests
  - Verify: live run with a planted enquiry and a planted bank change
- [ ] **T5 (P2, human: ~1h / CC: ~1min)** docs: `docs/FEATURES.md`, and note P2 in `named-links.md`
  - Verify: read through

## Reality rows

REALITY: premise-table pass 6 premises traced to the office's own records and code, unverified=0 src/shared/askSources.ts:101
REALITY: already-done pass no change to these files on main since 21 Dec src/shared/ownerRequests.ts:582
REALITY: surface-check pass existing link check, sources row and email tab confirmed src/renderer/src/components/EmailTabView.tsx:182
REALITY: binding-decisions pass replaces named-links D2/R2 by the owner's D2; sources stay under full context elsewhere docs/designs/named-links.md:1
REALITY: numbers pass measured from tasks.json in three offices docs/designs/suspected-scam-cards.md:32
REALITY: deferred-asks pass no linked issue TODOS.md:91
REALITY: pr-count pass one change on the running branch docs/designs/suspected-scam-cards.md:1

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| Sections 1 to 11 | Reviewed; 0 critical gaps |
| Error registry | 6 rows, 0 critical gaps |
| Not in scope | 4 items |
| Outside voice | DeepSeek V4 Pro, completed, 8 findings, 0 unresolved |
| Diagrams | 1, system and data flow |
| Unresolved decisions | 0 |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through the Codex CLI | Independent 2nd opinion | 2 | completed | 14 findings; 14 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 8 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro, two completed passes: the design, then the amended rules.
- **CROSS-MODEL:** both saw that a flag Michael forgets must not be the only guard. DeepSeek alone found the email left open and sharing sites.
- **VERDICT:** CEO + ENG CLEARED, ready to implement.

NO UNRESOLVED DECISIONS
