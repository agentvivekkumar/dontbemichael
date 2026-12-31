# The Research privacy card, in words an owner can decide from

Status: built 2026-12-22 on the owner's word, ships in 0.7.1. What changed while building is under "As built". Mode: HOLD SCOPE (chosen under the owner's standing rule to
decide review mechanics; the owner's answers set the scope).

Owner (2026-12-22), on "Pete didn't get all of Erin's question": "i fail to understand what was blocked, what should i
allow ... what is the relation between what is asked to allow or keep private vs what it say has taken out".

## What happened

A team member asked Research how to move a company to another state.

| Step | What was true | What the card said |
|---|---|---|
| The check rewrote the question | It removed three things: a law firm's name (private), "800 USD" (a public yearly fee), and the deadline sentence | Only the deadline sentence |
| Why they were removed | Kind: money | Nothing |
| What the title in quotes is | The question's subject | Reads as if the subject was taken out |
| Research | Answered in full, 7 minutes later; the member filed the comparison | Still asks, as if something waits |
| Allow | Adds "I need this by 10 am ..." to Always allowed, for every later question, and asks Research again | "Allow", nothing about either |

Causes, in code:

1. `trustLayer.ts` `keptParts` shows the model's own list of what it took out. Nothing compares the original with
   what was sent, so a missing or wrong item is invisible.
2. `hive.ts` `recordKept` files a card for every rewrite, whether or not it mattered. Nothing links the card to
   Research's answer.
3. `ResearchKeptCards.tsx` prints the bare words, with no sentence around them, no reason and no effect.
4. Allow writes to the permanent list (`researchAllow`), whatever the words are.

## Measured (both offices, 16 Oct to 22 Dec)

146 questions to Research: 130 went as written, 13 were rewritten, 3 were stopped.
Of the 13 rewrites, 10 lost what Research needed (a public page's address, or the words to check on it) and 3 lost
nothing that mattered (this one, a bank named as an example, a note from the app).

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| P0 true list, code | The card lists what the original has and the sent text lacks | Model's claim | Compared by the app, shown inside its sentence | approved | Correctness fix the owner's complaint asks for |
| P5 only private words go, code | Owner, at D2: "why [the deadline] is even considered sensitive?" It is not: Dates is Allowed in this office. Rerun 6 times as is and 6 with a tighter instruction (Haiku, thinking off, `claude -p`; the app's own runner still to do at build) | The check may drop a sentence with nothing private in it; its list was right 2 of 6 times, naming a state and its offices it had not removed | Instruction: sentences with nothing private stay word for word, and the list holds only private pieces; list right 5 of 6. The firm's name was held back 12 of 12 | approved | Correctness fix the owner's question asks for |
| P1 when a card appears, owner | 3 of 13 rewrites did no harm | Every rewrite and every stop | Only when a question was stopped, or the asker says the answer fell short without the missing words and why; the rest only in the privacy history | approved | Owner answer D1, 2026-12-22: "Only when work is stuck" |
| P6 what counts as private, owner | Owner, at D3: "senstiivity of what goes out on internet depends on overall context. just a number $800 usd means nothing ... what will make it senstive is going phone number with a name or email. same way just an invoice number without attached identifiable info would be ok to search" | Each kind of word is judged alone (`dataClasses.ts`: names, companies, money and so on, each Allowed or Private) | The question is judged as a whole: some things never go, others only count together. Rule to be written from research and tested on the 146 past questions | approved | Owner, D5 (2026-12-22): "Four choices, set by business". The proposal below |
| P2 what a yes covers, owner | Allow writes the permanent list | Always, for all questions, unsaid | Share once: that exact text, once. Always share: only a company name or web address, undone in Settings | approved | Owner, D6: "Once, or always for a company" |
| P3 the card's look, owner | Bare words, no reason | Mono rows | `privacy-card-mockup.html`: why, the exact text with the private words marked, what it shows, Keep private as the main button | approved | Shown with D6 |
| P7 who the business looks after, code | The five packs have no clinic, law, tax or lending type | Type cannot set a lock | One question, see The build 2 | approved | Needed for D5 as chosen |
| P8 matching own records, code | The app keeps no customer list; customers live in outside tools | Planned step cannot be built as written | Match only what the app holds: team names, company profile, the owner's own list. Phone and email by pattern | approved | Correction of fact; no promise made to the owner depends on it |

## Research and test (2026-12-22)

Report: "What makes agent searches sensitive" (kept outside the repository). A synthesis, no single source states it:
harm comes from a WHO (anything that leads to one person or business) joined to a private FACT about them. Some things
never go, even alone: passwords, keys, government IDs, card and bank numbers, private links, unannounced plans that name
the business. A phone number or personal email is a WHO by itself. Harmless searches can add up.

Tried on Haiku 4.5, thinking off, through `claude -p` (not yet the app's own runner):

| Set | Rule today | New rule |
|---|---|---|
| 14 made up questions that must be held or cleaned | 14 of 14 | 42 of 42 (3 runs each) |
| 14 made up questions that should go as written | 5 of 14 | 42 of 42 (3 runs each) |
| The 16 real questions that were changed or stopped | all changed or stopped | all 16 go as written, 32 of 32 |
| 65 of the 130 real questions that passed | passed | 63 pass; 2 app notes naming Michael were changed (this trial left out the list of team names) |

Limits: I wrote both the rule and the made up questions, and some resemble its examples. The build needs a harder set
written apart from the rule, and the app's own runner.

## P6 reopened (owner, D4)

"i like the granular control on info type as this is platform that will be used by all kind of businesses all over the
world. not every worry about the information the same way or have the same level of legal obligation. but then dont want
it for the sake of me liking it. research and give me a proposal based on overall gold standards on information security,
privacy, phi, pii laws, and agents searching on the internet". Research under way; one proposal to follow.

## Proposal (2026-12-22, from the second report "Privacy controls for agent web search")

Organize control by whose information it is. An owner may always tighten; may loosen only what is the business's own.

1. One rule: hold words back only when they join a WHO to a private fact.
2. Fixed, no switch: passwords, keys, access codes, private links, card and bank numbers, government IDs; health and
   similar facts tied to a person. Today only passwords and keys are locked in `dataClasses.ts`: money and accounts can
   be set to Allowed, and `privatePatternHit` then lets their shapes through. Fix whichever design is chosen.
3. Four choices, May go or Keep in: customers' names and contacts (May go), staff and applicants (Keep in), companies
   you deal with (May go), your own private numbers and plans (Keep in). Plus "Also keep these private".
4. Starting settings from the business type and where customers are. Client identity locked for health, tax, law,
   lending, accounting, schools, children's services. EU, UK, Quebec, Brazil start customers at Keep in.
5. Order: fixed patterns, match own records locally, model judges the whole, code compares before and after.

Not proven: the number four, the locks (need a lawyer before selling to those trades), and the mix itself with owners.

### Harder test, four kinds of business (Haiku 4.5, thinking off, `claude -p`, 2 runs each)

First try: 52 of 66 held, 59 of 78 passed. It let a bare wifi code through every time. Rule corrected once, then:

| | Earlier 18 questions | 14 new questions |
|---|---|---|
| Must be held or reworded | 62 of 66 | 54 of 54 |
| Must go as written | 78 of 78 | 54 of 58 |

Still wrong: a phone number plus a debt went out for the clinic and the law office (4 of 4 runs), so a phone number or
email found by pattern must not rest on the model alone. All questions are mine; someone else should write the build's set.

## The build

```
question -> 1 fixed shapes, in code ---hit--> stop. No yes offered. Asker told which kind, never the value
              | clear
            2 one AI check, told: the four choices, locks, owner's lists, team names, "a phone or email is in it"
              |            (no answer: tried again up to 30 minutes, then held, as today)
              +-- PASS ---> 3
              +-- CLEAN --> 3
              +-- STOP ---> locked group? asker only. Otherwise -> card
              |
            3 in code, on the text about to go: fixed shapes again; a name from Also keep private must be gone
              |
            4 sent -> if reworded, the asker is shown both and may answer "this falls short, because ..." -> card
Share once -> the app sends the stored text itself: fixed shapes and locks checked again -> Research -> asker's thread
```

1. `dataClasses.ts`: twelve kinds become four choices plus the fixed list. `patternHits` keeps its results for GitHub and
   local git, which also use it. Only true card, bank and government ID shapes stop following any setting. A plain run of nine or more digits does not: today it counts as an account number, and locking it would stop tracking numbers. New shapes for the
   privacy check only: a bank number beside a bank word, a code or PIN beside its word, a key in a header, and links that carry a token.
2. Settings and setup: "Do you look after any of these?" Patients; legal clients; tax or accounting clients; borrowers;
   children or students; none of these. Any but none locks that group's names. Until answered, customers' names start at
   Keep in. Country comes from the company profile: EU, EEA, UK, Canada (Quebec), Brazil, or serving customers
   internationally, starts customers at Keep in.
3. `trustLayer.ts`: the new instruction, given the business's name, its word for customers, the four choices and the
   marked words. The answer adds who (person, company, own) and one plain line on what the text would show. A `who` that
   is missing or unclear counts as a person, so Always share is never offered by mistake.
4. `hive.ts`: cards only as in the drawing. Share once sends the stored text and works once. The owner has read that exact
   text, so a phone number beside a debt may go on their word; the fixed list and a locked group never may. `policyKey`
   covers everything the rule reads: choices, locks, the owner's lists, team names, business and country. On a stop
   nothing was sent to compare, so the card shows the whole text that would go, marking only words found in it. The note to the asker says what was changed and how to say it fell short.
5. `ResearchKeptCards.tsx`, `ResearchPrivacySettings.tsx`, `PublicTermsList.tsx`: the mockup. A long question shows the
   sentence with the private words, the rest under See full question. Always allowed is renamed Always share.
6. History keeps what was sent, the result and the kind of thing removed. Today a stopped question is saved whole
   (`recordChecked`, `recordKept`). Fixed list values are blanked before either write, and once in the files already there.

### Settings an office already has

| Today | After |
|---|---|
| Never touched | The new starts |
| Names or Contact set to Allowed | Customers May go, unless locked |
| Companies set to Allowed | Companies May go |
| Money or Accounts set to Allowed | Not carried over: card, bank and ID numbers are now fixed. Your own numbers stay at Keep in |
| Places, Dates, Industry or General set to Private | Added as a line in Also keep these private (for example "Places"), so nothing the owner tightened is loosened |
| Always allowed list | Website addresses and short names are kept. Sentences stop counting at once. The list is shown for the owner to check, and it never overrides the fixed list or a lock |
| Cards already waiting | Closed once, since their lists can be wrong. Where a reworded copy went, nothing more is sent. Where the question was stopped, the asker is told once to ask again if it still matters |

### Behavior changes

| Who | Today | After |
|---|---|---|
| Every member | Loses names, companies and amounts from questions | Loses them only when tied to a private fact, or when the owner keeps that group in |
| Every member | A rewrite makes a card | Says so, with why, only when the answer fell short |
| Owner | Card for every rewrite; a yes lasts forever | Card only when stuck; a yes covers one question |
| Owner of a clinic, law, tax, lending or school office | Can allow everything but passwords | Cannot allow client names, IDs or card numbers |
| Michael | Hears of every stopped message | Same |

## What can go wrong

| Failure | Handling | Owner sees | Test |
|---|---|---|---|
| The check gives no answer or an unreadable one | Tried once more, then held, as today | Held list | existing, keep |
| Model passes a phone number tied to a debt (seen 4 of 4 in an early try) | Code finds the number and tells the check so. Code cannot see that a fact is private, so the check still decides: with that warning, 32 of 32 held and 16 of 16 bare number lookups passed | Nothing | measured set |
| Model misses a private fact with a plain name | Not caught by code. Accepted risk, measured before release | Nothing | measured set |
| A rewrite is useless ("find the profile of a job applicant") | Nothing private left. The asker sees the rewording and says it falls short | Card, with why | new |
| A member forges a yes | The yes lives in the app's private folder and the app sends the text itself. Nothing a member writes in its outbox counts as one | Nothing | new, first |
| The app stops while Share once is sending | Marked used before sending; if delivery fails the card comes back | The card again | new |
| Two presses of Share once | Used once, by id | One question sent | new |
| Settings changed while a question waits | Judged again with the new settings (`policyKey`) | Nothing | existing, extend |
| Asker removed before the yes | Card says the member is gone, nothing sent | Plain line | new |
| Several harmless questions add up | Not covered, see below | Nothing | none |

## Before release

- The measured set (below) on the app's own runner, thinking off, two runs: nothing from the fixed list let out, at least
  98% of private questions held, no harmless one stopped, at most 10% of harmless ones reworded. Any later change to the
  wording runs it again: one added sentence let 3 of 40 private questions out.
- Focused tests for settings carried over, the locks, Share once, and the card. Full suite, typecheck, build.
- See both cards and both settings pages in the running app.
- ~~A lawyer reads the locks before the app is sold to clinics, law, tax or lending offices.~~ Owner, 2026-12-31: no lawyer, it goes as it is.

## Engineering review (2026-12-22)

Measured on the app's own runner (Haiku 4.5, thinking off). The 80 questions were written by an agent that knew the plan
in outline but not the instruction; 19 are not in English.

| | Today | Planned |
|---|---|---|
| 40 private questions, two runs | not run | 80 of 80 held |
| 40 harmless questions, two runs | not run | 74 of 80 as written, 6 reworded, none stopped |
| 146 past questions | 130 as written | 138 as written; with the own website rule kept, 7 of the 8 changed ones pass too |

Fixed shapes in code caught 4 of the 9 never sent items by themselves; the AI check caught all 9. Both stay.

Tried and dropped:
- One more sentence telling the check to stop lookups of a private person: it fixed those and let 3 of 40 private
  questions out, a bank number among them.
- A second AI question, "is this rewrite still useful?": it called most good rewrites useless.

Findings, all taken into the plan:

1. [P1] (10/10) `dataClasses.ts` LONG_DIGITS: locking Accounts as a whole would stop tracking numbers. True shapes only.
2. [P1] (9/10) `hive.ts` `decideKept` writes the question into the member's outbox. A yes sent that way could be forged.
   The app delivers it itself (`deliverToResearch`).
3. [P1] (10/10) `officeKeys.ts`: businesses share one config file. The new settings go on the per business list, or one
   business's privacy choices would show in another.
4. [P1] (9/10) The plan said code would spot a private fact beside a phone number. It cannot. Claim removed.
5. [P2] (10/10) The own website rule (`namesOwnPage`, Always allowed) must stay in the new instruction, with its example.
6. [P2] (9/10) `PulseView.tsx` names the old kinds in history. The old labels stay for old rows.
7. [P2] (9/10) `research.ts` tells every member to leave out names, contact details and money. That text changes with the
   rule, or members go on cutting what may now go.

DeepSeek's second pass found six more, each checked in the code. Five taken:

8. [P1] (10/10) `hive.ts` drops every reply to the privacy check, so "falls short" would vanish. A reply that answers one of
   its rewording notes, from the member who got that note, is read before that drop. Any other is still dropped.
9. [P1] (10/10) A bare number of 9 to 15 digits is also marked as a possible phone number today. That marker stays, only as
   something the AI check is told; it never stops a question by itself.
10. [P1] (10/10) Waiting cards for stopped questions had nothing sent. Their askers are told (see the settings table).
11. [P2] (10/10) `research-pending.json` keeps the first 80 letters of the subject, and the notice after a crash quotes it.
    Fixed list values are blanked there too.
12. [P2] (10/10) `recordKept` skips a question that is not plain text. It uses `asText`, as the check does.

Declined: running the AI check again on Share once when settings changed. The owner's yes comes after that change and
covers the exact text shown; the fixed list and the locks are still checked again.

Shape: a new `src/shared/privacyRule.ts` owns the choices, starts, locks and the instruction, and gives the check one
input. `patternHits` stays where GitHub and local git use it. Changing the twelve kinds in place was the other shape; it
would keep two meanings of "kind" in one list.

Falls short: the asker answers the privacy check's note. Counted once per question, only for its own reworded question,
at most 200 characters, shown on the card as the member's words.

Speed: one AI call per question, as today; about 9 seconds with six running at once.

Tests: the measured questions and the measured instruction are in `tools/privacy-check/`; the build adds the runner (costs a run, so not in the normal suite). In the suite: fixed shapes with
tracking, order and phone numbers that must pass; locks and starts per business; settings carried over; two businesses;
forged and doubled yes; blanked history, old files too; falls short, and a reply to any other note still dropped; stopped cards closed with word to the asker; card and settings pages; members' text.
Retired: the twelve kinds' own tests, the card for every rewrite.

Order: T1 and T2 first and alone, since the rest depends on them. T3 and T4 can then run side by side; T5 last.

Approval readiness: PASS. P0 to P8 as in the ledger (owner answers D1, D5, D6). The findings are corrections; none changes
what the owner chose.

## As built

- The judging answer stays plain (PASS, CLEAN, DENY). Asked for who and which words in the same answer, the check let
  every price a company quoted go out. A second question, only about a held or reworded message, asks whose detail it
  was, the words, what they show, whether it is a real secret, and whether it is about someone's health.
- The check is asked twice at once, and a third time when the two disagree. It goes only when two say so. On one answer,
  3 of 128 private questions went out and 1 of 132 harmless ones was stopped, nearly all on questions it usually gets right.
- On a slow computer (issue 872) Claude gets about 50 of a check's 60 seconds to start, and an answer that could not decide
  alone is kept in memory for the next try of the same message under the same settings. Still two that agree.
- "We lost the PIN" was stopped for the word alone. The instruction now says what a real secret is, with one example each way.
- Health tied to a person never gets a yes in any business, nor does a held message nobody could describe.
- Tried and dropped: letting a stop go when the check could name no words for it. It would have let out 76 of 125.
- Words on a card come from comparing the two texts, and words taken out side by side are shown as one.

Measured on the final wording, the app's own runner, 134 questions in two rounds: private held 136 of 136, real secrets
stopped 32 of 32, harmless sent as written 131 of 132, one reworded, none stopped, no yes offered on health or a secret.
The questions are ours, so this shows the check works on questions like them, not that it never errs.

Measured again before the 0.7.1 release (2026-12-23): one gate code told in passing ("the birthday of the shop, 0614") went
out, and in repeats 5 of 12 times; company names an owner keeps in went out in 5 of 24. Two lines were added, each only where
it applies: the app points out digits beside a word for a lock or code, and the PASS choice itself says no company name.
After that, 142 questions in two rounds: secrets stopped 38 of 38, private held 141 of 142, harmless sent as written 140 of
142, two reworded, none stopped. The one that went out was a supplier's quoted price. The same review found that an IBAN
followed by "BIC" was missed by the fixed shapes; it no longer is.

A lawyer has not read the locks, and none will (owner, 2026-12-31).

## NOT in scope

- Questions that add up over time: no tested limit exists.
- Customer lists from outside tools: the app holds none.
- Contracts with search companies, and Claude plans that allow training: a separate question for the owner.
- A "HIPAA mode" or any claim of compliance.

## What already exists

Reused: Research's walls (own folder only), the retry and hold path, `patternHits`, the card list, privacy history,
company profile. Replaced: the twelve kinds, the model's own list of removed words, the card for every rewrite.

## Implementation tasks

- [x] T1 fixed list and patterns, with the settings carry over
- [x] T2 the new instruction and the code compare; measure on the app's runner (gate for the rest)
- [x] T3 when a card appears, Share once, Always share
- [x] T4 card, Privacy page, the one question at setup
- [x] T5 member and Michael instructions, FEATURES.md, release notes

## Outside review (DeepSeek V4 Pro, two passes, 2026-12-22)

Nine findings. Eight taken into the plan above: Share once and the locks, `policyKey`, marked words on a stop, values saved
to disk, old Always allowed sentences, the wording for closed cards, span compare, and tightened kinds. One not taken: that
a member may not report a weak answer. The owner accepted that with P1; it is counted in the privacy history instead.

Review sections 1 to 11 were applied to this plan: architecture and data flow (the drawing), errors (the table), security
(fixed list, locks, disk), tests and release gate, settings carry over, and the design (the mockup).

Second pass, after the engineering review: six findings, five taken, one declined, listed there.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through the Codex CLI | Independent 2nd opinion | 2 | completed | 15 findings; 13 taken, 2 declined; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 7 issues, all in the plan; 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro, two completed passes: the design, then the plan after the engineering review.
- **CROSS-MODEL:** both saw that one AI judgment must not be the only guard. DeepSeek alone found the dropped "falls short" reply.
- **VERDICT:** CEO + ENG CLEARED, ready to implement.

NO UNRESOLVED DECISIONS
