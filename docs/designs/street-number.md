# Street number: a picked address keeps what you typed

Status: built 2026-12-23 on the running branch, not released (CEO review closed the same day). Depth: one narrow decision. Mode: HOLD SCOPE (a fix; the owner's
rule of 2026-10-27 lets a review settle small mechanics, the mode included).

## Problem

Owner, 2026-12-23, with a screenshot of setup: "the street number is not captured".

OpenStreetMap often has a street but not every house on it. The suggestion is then the street alone
(`src/shared/photon.ts:62`, no `housenumber`), and a pick replaces the whole field with it
(`src/renderer/src/components/StreetField.tsx:88`, `CompanyProfileFields.tsx:148`). A number already
typed is lost with no word said, and so is a suite. An owner who picks before typing a number gets no
reminder. The street counts as filled in (`src/shared/companyProfile.ts:155`), so setup goes on, and every
member reads the address without its number (`companyProfile.ts:195`).

## Premises

| Premise | Receipt | Verdict |
|---|---|---|
| A street with no house number is offered without one | `photon.ts:59-62`; run offline with a street only answer | holds |
| A pick overwrites the typed street | `StreetField.tsx:88`, `CompanyProfileFields.tsx:148` | holds |
| Setup accepts a street with no number | `companyProfile.ts:155` | holds |
| This happens often | 8 neutral addresses answered on 2026-12-23; for 2 no suggestion had the typed number. Then the service refused more checks | small sample |
| The owner typed the number first | The screenshot shows only the end state. Both ways are fixed, so it does not matter which | unverified |
| After a pick the field looks the address up again and may reopen its list | `StreetField.tsx:54-83`: the effect runs on the new value while the field has focus | confirmed fixed at build: one lookup, and the list stays closed after a pick |

unverified=1

## What you get (STR-1, approved)

```
 You type:  1234 Maple Ridge Ct Suite 200
 +----------------------------------------------------+
 | 1234 Maple Ridge Court Suite 200, Austin,          |   the list shows the address you will get
 | Texas 78701, United States                         |
 | Suggestions from OpenStreetMap                     |
 +----------------------------------------------------+
 After the pick:    [ 1234 Maple Ridge Court Suite 200 ]

 Picked with no number typed:
 [ Maple Ridge Court ]
 Add the street number, if it has one.                    the line under the field; setup never blocks on it
```

## Ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| STR-1, owner | What a pick does with what was typed; `StreetField.tsx:88` | The typed number and suite are kept; a picked street with no number shows a reminder; setup never blocks on it | | approved | D1, owner, 2026-12-23: "Keep the suite too" |
| M1 to M8, review | Small mechanics below | As written | | approved | Owner's rule of 2026-10-27 (reviews settle small mechanics) |

| # | Mechanic | Why |
|---|---|---|
| M1 | One pure function in `photon.ts` completes a suggestion from the text in the field now. The list and the pick use the same result. Each suggestion carries its own number, street name and which comes first, never read back out of the joined street | The list stays open while you type on, so text from the lookup may be old |
| M2 | The typed number wins over a neighbour's, and the suite stays with it. When OpenStreetMap has the typed number, that building is offered and its neighbours on the street are not. With no number typed, a suggestion keeps its own | D1: a pick keeps your number. The first build kept the neighbour's (code review, 2026-12-23) |
| M3 | The typed number stays where it was typed, before or after the street | "12 rue de la Paix" and "Hauptstrasse 5" both read right with no country table |
| M4 | Not a number: "5th", a word of the street's own name ("Highway 71", "17. Juni"), the postal code. Where the number comes first, only the first word counts. After the street, four digits or more with a word behind them are a postal code too ("Bahnhofstrasse 8001 Zurich"), and so are five digits | A wrong number is worse than none |
| M5 | A suite is Suite, Ste, Unit, Apt, Apartment, Flat, Floor, Level, Building, Bldg, Room, Rm or #, then a number, one letter or both ("3G", "200A", "A1", "B-12"), with or without a period ("Apt. 3"). One already in the street's name is not added again, and one with a street word behind it ("Apartment A Lane") is the street, in the lookup too | "Ste Catherine", "Suite Drive" and "FL 33101" are not suites |
| M6 | The suite is left out of the lookup | OpenStreetMap has no suites. Whether it hurts matching is not measured (the service was refusing); leaving it out also sends less |
| M7 | The reminder shows while the street is still exactly what was picked, also after leaving the field. A picked street is not looked up again, and typing back to it closes the list | The owner goes on to City at once, as in the screenshot; the lookup line clears on leaving, this one must not |
| M8 | The open list closes at once when the street typed is no longer the one it was asked for. Typing more of it, shortening it, or adding a number or suite keeps it open | Else an old suggestion takes the new number: "5678 Oak St" over a Maple Ridge list would offer "5678 Maple Ridge Court" (DeepSeek) |

The rules were tried in a scratch model: 24 addresses first, 23 right, and the miss became M5's last sentence.
After DeepSeek's findings: 32 of 32 addresses, and 7 of 7 for when the list closes. The test in the app has 39 and 8.

Words (`companyProfile.addNumber`): "Add the street number, if it has one."

Approval readiness: PASS. STR-1 (D1); M1 to M8 (owner's 2026-10-27 rule).

## Behavior for the team

No agent rule changes. Members read a complete address where they read a cut one.

## Review sections

1. **Architecture.** One pure function, one component, one string. No new store, call or setting. 0 issues.
2. **Errors.** Nothing new can fail: the function reads two strings. A failed lookup is as today. 0 gaps.
3. **Security and privacy.** The lookup sends the same text or less (M6). TELEMETRY.md stays true. 0 issues.
4. **Data and edges.** Old list while typing (M1), another street typed over it (M8), a neighbour's number (M2), number after the street (M3), street
   names with numbers (M4), suite words in names (M5), leaving the field (M7). 0 unhandled.
5. **Quality.** Reuses `lookupStep`'s line and `readPhoton`; no copy of the order rule. 0 issues.
6. **Tests.** Below. 0 gaps.
7. **Performance.** At most 5 suggestions, short strings. One lookup fewer after each pick (M7). 0 issues.
8. **Observability.** None added: an address is private, so its text is never logged. 0 gaps.
9. **Rollout.** Ships with the next release; revert one commit to undo. 0 risks.
10. **Long term.** Reversibility 5/5. Suite words are English only (accepted with D1). 1 debt item.
11. **Design.** The line reuses the lookup line's place, size and color, keeps its height and is read aloud.
    0 issues.

```
 typed text --> lookup (suite left out) --> Photon --> readPhoton --> suggestions (own number or none)
      |                                                                     |
      +-------------------> complete(typed now, suggestion) <---------------+
                                |                     |
                         list shows it         pick saves it --> no number? --> reminder until the street changes
 empty text: the street alone, with the reminder.   lookup fails: typed by hand, as today.
```

### Tests

| Behavior | Test | Rejects | no_claim |
|---|---|---|---|
| Number and suite kept; the typed number wins over a neighbour's; order as typed; names, ordinals, postal codes and "Ste" are not numbers or suites | `test/address-suggest.test.cjs`, a table of 39 cases | a lost, doubled or invented number | real OpenStreetMap answers (made up ones) |
| The suite is left out of the request | same file, `photonQueryUrl` | a suite in the query | whether Photon matches better |
| The list and the pick show the same address; the reminder outlives leaving the field, clears on a change, and a pick is not looked up again; the list closes when another street is typed | the real field in a browser page with a stand in lookup, plus a source check in the test file | a reminder that vanishes, a list that reopens, a number put on another street | the packaged app |

### Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| complete | A street name read as a number | M4 | yes | The address in the list before the pick | no, private |
| complete | An unknown suite word ("Oficina 3") | no, as today | no | The street without it; the field stays editable | no |
| open list | Another street is typed over it | M8 | yes | The list closes, then the new answers | no |
| reminder | A place with no number | "if it has one"; setup goes on | yes | One quiet line | no |

0 critical gaps.

## NOT in scope

- **Addresses already saved without a number.** The app cannot know the number. Each owner adds it in Settings,
  Company profile. Not proposed: a card asking every office, since many addresses may be fine.
- **Requiring a number.** Real places have none.
- **Another address service or a key.** Owner, 2026-11-19: Photon stays.
- **Suite words in other languages.** The app is in English only.

## What already exists

The combobox, the line under it with its kept height, the OpenStreetMap credit and the stale answer drop are all
kept. `photon.ts` stays pure. Dream state: the address is right the first time, on every install; this gets there
except where OpenStreetMap has no street at all, which is typed by hand as today.

Stale diagram audit: `docs/designs/address-lookup-feedback.md` says "Picked: line empty". It gets one pointer here.

## Implementation Tasks

- [x] **T1 (P1, human: ~3h / CC: ~10min)** photon.ts: complete a suggestion from what was typed; suite out of the lookup
  - Surfaced by: STR-1, M1 to M6
  - Files: `src/shared/photon.ts`, `test/address-suggest.test.cjs`
  - Verify: the table test fails before and passes after
- [x] **T2 (P1, human: ~2h / CC: ~10min)** Street field: list and pick use it; the reminder; no lookup after a pick
  - Surfaced by: STR-1, M1, M7, M8
  - Files: `src/renderer/src/components/StreetField.tsx`, `src/renderer/src/i18n/locales/en.json`, `test/address-suggest.test.cjs`
  - Verify: work the real field in a browser page: typed number, suite, no number, Tab to City, type a number, type another street over an open list
- [x] **T3 (P2, human: ~20min / CC: ~3min)** Docs: one line under Next release, one pointer in the lookup design
  - Surfaced by: stale diagram audit
  - Files: `docs/FEATURES.md`, `docs/designs/address-lookup-feedback.md`
  - Verify: read both

## Reality

REALITY: premise-table pass 6 premises, 1 unverified and harmless src/renderer/src/components/StreetField.tsx:88
REALITY: already-done pass no fix on main or this branch; last change to the field is 57d40ca36 src/shared/photon.ts:62
REALITY: surface-check pass no command, flag or route is named src/main/index.ts:5316
REALITY: binding-decisions pass Photon stays, no key, one line under the field docs/designs/address-lookup-feedback.md:41
REALITY: numbers pass 2 of 8 lookups had no suggestion with the typed number [measured: live probe] docs/designs/street-number.md:24; 32 of 32 cases right [measured: scratch model] docs/designs/street-number.md:65; task times [estimated] src/shared/photon.ts:42
REALITY: deferred-asks pass no linked issue docs/designs/street-number.md:8
REALITY: pr-count pass one PR, with the next release docs/FEATURES.md:516

## Outside review (DeepSeek V4 Pro, 2026-12-23)

| Finding | Severity | Checked | Outcome |
|---|---|---|---|
| An old suggestion can take the number typed for another street | High | True: the list stays open until the next answer (`StreetField.tsx:54-83`) | M8, tests added |
| A suggestion must carry its own number, or "Highway 71" is read as number 71 | Medium | True: `readPhoton` keeps only the joined street | M1 |
| "Apt 3G", "Suite 200A", "Apt. 3" must count as suites | Low | The model already read these; the words in M5 did not say so. "Suite A1" was missed | M5, tests added |

3 findings, 3 resolved, 0 open. None changes what was approved in D1.

## Code review (DeepSeek V4 Pro, 2026-12-23, commit 8e7dde38c)

| Finding | Severity | Outcome |
|---|---|---|
| Only a neighbour is in OpenStreetMap: the pick replaced the typed number and dropped the suite | High | Fixed (M2) |
| "4 Apartment A Lane" was looked up as "4 Lane" | Medium | Fixed (M5) |
| "Main Street 123" in a country that writes the number first loses the number | Low | Kept (M4): the reminder asks for it, and a wrong number is worse |
| Typing back to a picked street left the list open | Low | Fixed (M7) |

The fixes were checked by tests and in the real field, not by a second outside read.

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| Sections 1 to 11 | 0 open issues; 0 gaps; 0 critical gaps |
| NOT in scope | 4 items |
| Failure modes | 4, 0 critical gaps |
| TODOS.md | 0 proposed |
| CEO plan | skipped by mode |
| Outside voice | DeepSeek, completed |
| Lake Score | 1/1 |
| Diagrams | 1 (data flow, with empty and failed paths); 1 stale, fixed in T3 |
| Reality rows | 7/7, 1 unverified |
| Unresolved decisions | 0 |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through codex exec (owner's rule) | Independent 2nd opinion | 1 | completed | 3 findings; 3 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run for this plan | |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | |

- **OUTSIDE COVERAGE:** DeepSeek, plan review, completed, 3 findings.
- **CROSS-MODEL:** both agree on the fix; DeepSeek found the old list case the first review missed.
- **VERDICT:** CEO CLEARED. eng review required

NO UNRESOLVED DECISIONS
