# Card description layout

Owner, 2026-12-11, on the GammaTile card: "this context description is absolutely horrible in readability".

## The problem

The Task detail's Description (opened from See full context) is the card's whole history in one paragraph:

- no line says where the card stands now or who it waits on;
- events are dated in passing ("On 2 Dec", "3 Dec:", "9 Dec: Ellah replied 7 Dec"), so the eye cannot find the latest one;
- the same fact appears twice ("Hours: 5.5 used, 14.5 left of 20 (as of 3 Dec)" and "Hours: 5.5 of 20 used, 14.5 left");
- one email shows as a chip named only "Email", the other as a raw `email:vikram-moblize-it/%3C...%3E` address.

## What exists (fdd406889)

- The Description renders as Markdown through `FileText` (TasksKanban.tsx), with file and email chips.
- `linkBareEmails` (src/shared/emailLink.ts) turns a bare `email:` address into an Email chip.
- `CARD_DESCRIPTION_LAYOUT` (src/main/hive.ts) tells Michael the layout: a status line, `**Label:** value` facts, a dated **Timeline**, **Options**.

Two gaps remain, both visible on this card:

1. **Bug:** `linkBareEmails` skips an address right after "(" (it guards against a Markdown link's `](`, but too broadly). The 3 Dec email stays raw.
2. **Old text:** the rule only shapes what Michael writes next. This card, and every open card, keeps its paragraph.

## The layout (mockup: before-after.html in the gstack designs folder, card-description-20261211)

```
DESCRIPTION
 Ellah agreed on 7 Dec, with conditions. **Waiting on you:** how we answer her (question below).   <- 1. now, and who it waits on

 **Hours:** 5.5 used, 14.5 left of 20                                                                <- 2. facts, once each
 **Must hold:** no patient submission syncs from HubSpot to Salesforce
 **Builds:** in GammaTile's HubSpot, which only you can reach; Pam asks Ellah to check each one

 **Timeline**                                                                                        <- 3. newest first
  - **7 Dec:** Ellah: go ahead if patient data stays out of Salesforce ...
  - **3 Dec:** [Our reply] We tell her once the Patient exclusion is in.
  - **2 Dec:** [Re: Meeting Today] Promised: ...
  - ...at most 6; older ones fold into one "Earlier:" bullet

 **Options** (only when several ways forward are being weighed)                                     <- 4.
```

Plain Markdown the card already renders: no new component.

## Decisions

Small mechanics, decided in review (owner rule 2026-10-27: reviews take the recommendation on small choices):

- **M1 Timeline newest first**, like the card's Questions trail and Needs you (owner 2026-10-12). Changes "oldest first" in fdd406889.
- **M2 Status line names who the card waits on** ("Waiting on you", "Waiting on Ellah"), bold, in the first sentence.
- **M3 Dates bold** at the start of each bullet, the event's own date (7 Dec, not the day we logged it).
- **M4 At most 6 timeline bullets**; older ones fold into one "Earlier:" bullet.
- **M5 An email link's words name the email** (its subject or "Our reply"), never just "Email".
- **M6 No new component**: plain Markdown, `t-body` size as Result and Questions use; the mockup keeps to what Markdown renders.
- **M7 Fix the "(" bug** in `linkBareEmails`: skip only an address that is a Markdown link's target (`](`) or in angle brackets.

Owner decision:

- **D1 Old descriptions (owner, 2026-12-11): Michael rewrites once.** After the update, Michael gets one request listing the open cards (not Done) whose description has no **Timeline** and runs past a few sentences. He rewrites each in the layout in place, keeping every fact, date and link, and changes nothing else on the card. A marker in the hive (like the house rules a resumed agent is told once) stops a second run. Done cards stay as they are.

## Behavior changes

| Who | Rule today | Proposed | What the owner sees |
|---|---|---|---|
| Michael | Timeline oldest first, plain dates, any email words | Newest first, bold dates, status names who it waits on, at most 6 bullets, email words name the email | Latest event and who's waiting, first |
| Michael (D1) | Old descriptions stay until he rewrites them | One request after the update: rewrite each open card's description in the layout, every fact kept | GammaTile and other open cards read in the new layout within a turn of the update |

## Interaction states

| State | What the owner sees |
|---|---|
| No description | Section hidden (as today) |
| Short description (one sentence) | Just that sentence; no empty Timeline heading |
| Old paragraph text | Michael's one rewrite (D1); until it lands, bare email addresses already show as chips |
| Bad `email:` address | Stays text (never a broken chip) |
| Long history | 6 bullets plus one Earlier bullet |
| Dark theme | Same tokens; chips use `neutral-soft` |

## NOT in scope

- Trimming facts repeated between the description and the open question (the ask on this card repeats Hours). Note for a later pass on the ask rule.
- A structured description field (status, facts, events as JSON): Markdown is enough and agents already write it.

## Implementation tasks

1. `linkBareEmails`: fix the "(" case; test it with the 3 Dec address shape.
2. `CARD_DESCRIPTION_LAYOUT`: M1 to M5; update the house rules test.
3. D1: the once only request to Michael after the update (open cards, no Timeline yet), with its hive marker and a test that it is sent once and skips Done cards.
4. Full tests, typecheck, lint; commit; ff the running branch.

## Design passes

| Pass | Before | After | Why |
|---|---|---|---|
| 1 Information architecture | 3 | 9 | Now, facts, timeline, options, in that order; who it waits on is in the first sentence |
| 2 States | 4 | 9 | Short, long, old text, bad address and dark theme each say what shows |
| 3 Journey | 4 | 8 | The owner opens See full context to decide: the first line says what is waiting on them; the history is one scan away |
| 4 Generic patterns | 8 | 8 | App UI, plain Markdown, no new cards or chrome |
| 5 Design system | 7 | 8 | Same `t-body` size as Result and Questions; email chips with their own words |
| 6 Accessibility | 7 | 8 | Chips are buttons with an accessible name; Timeline is a bold line, not a heading (kept, a card's h3 is louder than the section label) |
| 7 Unresolved | 1 | 0 | D1 decided |

## Design Review Completion Summary

- Initial score 4/10, final 8/10.
- Decisions: D1 by the owner; M1 to M7 decided in review (owner rule 2026-10-27).
- Mockup: HTML with the app's tokens (owner rule: no image generator), before-after.html in the gstack designs folder, card-description-20261211.
- Outside voices: not run (Codex is for the adversarial pass only, owner rule 2026-10-25).

## GSTACK REVIEW REPORT

| Review | Runs | Status | Findings |
|---|---|---|---|
| Design Review (/plan-design-review) | 1 | CLEAR | 9 found (1 bug, 1 owner decision, 7 small), all decided |

- **OUTSIDE COVERAGE:** none; Codex outside voice skipped by owner rule (adversarial pass only).
- **VERDICT:** DESIGN CLEARED, ready to implement.

NO UNRESOLVED DECISIONS
