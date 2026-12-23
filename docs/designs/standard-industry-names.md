# Standard industry names for "Something else" businesses

Status: built 2026-12-23, ships in 0.7.2. The website part (T7) is a separate session: docs/website-changes.md.
Changed at build: the card saves through its own call, `company:answerIndustry`, which adds the answer to the latest
saved profile in one step, not through `updateConfig` as written below.

## The ask (owner, 2026-12-23)

"it will be good to standardize on industry name if type is other for better analytics."

## What is true today

| premise | claim | receipt | verdict |
|---|---|---|---|
| The industry is free text | Setup shows one plain text field when "Something else" is picked, required | `src/renderer/src/components/CompanyProfileFields.tsx:108`, `src/shared/companyProfile.ts:148` | true |
| It reaches the count | Sent weekly as `industry`, plain text, at most 80 characters | `src/shared/officeCount.ts:121` | true |
| "Other" is a big share | 21 of 59 offices are `other`, 1 is `unknown` | [measured: owner's PostHog export, 2026-12-22 16:31 UTC] | true |
| Typed words do not group | 13 offices typed an industry, 13 different answers | [measured: same export] | true |
| Some "other" offices fit a kind we have | 4 of 13: tax services; HealthTech and IT development; HR and business consulting; digital marketing | [estimated: read by hand against the tile captions] | likely |
| Agents read the words too | The company profile gives every agent `Industry: <the owner's words>`, and the Research privacy check uses it as the trade | `src/shared/companyProfile.ts:180`, `src/shared/privacyRule.ts:172` | true |
| The 8 `other` offices with nothing typed are on 0.6.8 or older | The field first went out in 0.6.9 | not checked per office | unverified |

What the 13 typed, by the group each would fall in: marketing; accounting and tax; software and IT;
publishing; nonprofit; data and research; staffing and consulting; telecom; industrial automation;
education; wholesale and export; and two that say nothing usable ("Home Office", "MySelfCompany").

## Problem

The count can say that 36% of offices are "other" (21 of 59) but not which trades they are, short of
reading every line by hand. That answers the question behind the count (which small businesses does this
help) and the next one (which business type deserves its own team next). Doing nothing costs a few minutes
of hand sorting now, and grows with every office.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| IND-1 approach (Step 0) | How a typed industry becomes a standard name | Owner picks one industry group from a fixed list of about 20, and says what they do in their own words; both are sent | | approved | D1, owner, 2026-12-23: "Pick from a list (recommended)" |
| IND-2 fits a team we have (Step 0G) | 4 of 13 typed industries fit a shipped team [estimated]; the business type can't be changed after setup, so a wrong tile is lasting (`OnboardingWizard.tsx:517` is the only place that sets it) | A wrong tile goes unnoticed | When the picked industry fits a tile, one line under the field offers that team, one click switches | approved | D3, owner, 2026-12-23: "Add it (recommended)". Never switches by itself |
| IND-3 the two broad tiles (Step 0G) | 32 of 59 offices are SaaS/Consulting (29) or Pro Services (3) [measured]; each covers several trades | Tile only | Also ask those two tiles for the industry, one pick, no words | approved | D4, owner, 2026-12-23: "Add it (recommended)". Correction after the answer: this covers new setups; offices already counted become readable only when their owner picks (IND-4) |
| IND-4 offices already set up (Step 0G) | All 59 offices counted so far were set up before the list exists, and only setup and Settings would show it [measured, by reasoning: no release has the list] | They stay without a standard name unless the owner opens Settings, Company profile | One card on Needs you, once per business; a pick or Not now closes it for good | approved | D5, owner, 2026-12-23: "Ask once on Needs you (recommended)" |
| M1 the list (review) | Group names, their order and which team each fits | none | "The list" below | approved | Small mechanic, owner rule 2026-10-27 (plan reviews decide small choices); shown to the owner at document approval. D6, owner, 2026-12-23: "Approve (recommended)", all 27 names shown |
| M2 what fills the group for the other three tiles (review) | Restaurant & Food, Retail Shop and Home Services say the trade already | none | The list id whose "Fits team" is that tile (`food`, `retail`, `home-services`), worked out when the count is sent; the owner is not asked | decided in review | Same rule; follows D4 ("the other three tiles already say what the business is") |
| M3 the words line (review) | "What you do" keeps today's stored `industry` | Shown only under "Something else" | Shown under "Something else", and anywhere words are already stored, so no hidden words reach the team | decided in review | Same rule |
| M4 how Michael is told (review) | `src/main/hive.ts:503` writes ", a <words> business", which breaks on a sentence | broken for long words | No team pack: ", in <industry name>" when one is picked; nothing when Other is picked (the profile carries the words); unchanged for an office that has not picked. With a team pack: unchanged | decided in review | Directly required by D1: the words line now invites a sentence |
| M5 what every member reads (review) | `companyProfile.ts:180` gives the words, else the tile's name | words or tile name | Industry = picked name; a new line "What it does" = the words | approved | Follows D1 and D4 (their benefit was that members learn "Marketing", not "SaaS/Consulting"). D6, owner, 2026-12-23: "Approve (recommended)" |
| M6 what the privacy check reads as the trade (review) | `phrase()` returns nothing for text over 60 characters or with `:` `;` `!` or quotes (`privacyRule.ts:160`) | words, else tile name; a long sentence leaves no trade | First of words, picked name, tile name that passes `phrase()` | approved | Required so a sentence can't blank the trade. D6, owner, 2026-12-23: "Approve (recommended)" |
| M7 the case study's business type (review) | `caseStudy.ts:157` puts the words in the headline, the line above it, the facts and the draft, also when the owner hides the business name | words, else tile name | Once anything is picked, Other included: picked name, else tile name, else nothing (the page then uses the city or "A small business", `caseStudy.ts:382`). Not picked yet: as today. With the name hidden, a pick of any kind leaves the words out of the draft too | approved | Required so a sentence can't break the headline or identify a business that chose to stay unnamed. D6, owner, 2026-12-23: "Approve (recommended)" |

Approval readiness: PASS. IND-1 (D1), mode (D2), IND-2 (D3), IND-3 (D4), IND-4 (D5), M1 and M5 to M7 (D6); M2 to M4
are mechanics decided in review under the owner's 2026-10-27 rule and were in the plan approved at D6.



## The change

### What the owner sees

Setup, "What kind of business do you run?":

```
 tile picked            Industry (list)     What you do (text)     offer a team
 Something else         required            required               when the pick fits a tile
 SaaS/Consulting        required            no (*)                 no
 Pro Services           required            no (*)                 no
 Restaurant & Food      no                  no (*)                 no
 Retail Shop            no                  no (*)                 no
 Home Services          no                  no (*)                 no
 (*) shown if there were words when the page opened or any were typed since, and it stays until the page
     closes, so no hidden words are ever saved
```

```
 Industry  required
 [ Accounting and tax                                      v ]
 Pro Services has a team for this.   [ Use Pro Services ]

 What you do  required
 [ For example: Tax filing for small companies               ]
```

- The list is the plain dropdown the form already uses (`CompanyProfileFields.tsx:152`), so typing
  jumps to a name and screen readers know it. Under SaaS/Consulting and Pro Services the likely names
  come first, then the rest.
- "Use Pro Services" picks that tile and keeps the industry and the words. Nothing switches without the click.
- Under the three plain tiles a stored pick is ignored, since the tile says it. Going back to "Something else"
  brings the pick and the words back (eng review E2).
- Settings, Company profile shows the same fields by the same rule. It never offers a team: the business
  type can't be changed after setup.

Needs you, once per business, for "Something else", SaaS/Consulting and Pro Services offices with no industry:

```
 Which industry are you in?
 [Michael]
 [ Pick one                                                 v ]
 Your team works from it.
                                            [ Not now ] [ Save ]
```

- Save stores the pick and closes the card. Not now closes it for good; Settings still has the field.
- If saving fails the card stays, with "That could not be saved. Try again."
- An office that already typed words keeps them. The card asks only for the pick.
- It counts as one on the Needs you pill and keeps "All clear" away, like the new model card. It is not in the
  closed business reminder (`ownerItems()`), so a closed business is never called back for it. Like every
  counted card it keeps the right column open until answered. A pick in Settings removes it at once.

### The list

Ids are what is stored and counted, and never change or get reused. Names can be reworded. NAICS is the
US census sector each sits in, so counts can be compared with public figures; it lives in the code only.

| id | Name | NAICS | Fits team |
|---|---|---|---|
| accounting-tax | Accounting and tax | 54 | Pro Services |
| real-estate | Real estate | 53 | Pro Services |
| insurance | Insurance | 52 | Pro Services |
| software-it | Software and IT | 51, 54 | SaaS/Consulting |
| marketing-design | Marketing and design | 54 | SaaS/Consulting |
| business-consulting | Business consulting | 54 | SaaS/Consulting |
| food | Restaurant and food | 72 | Restaurant & Food |
| retail | Retail and online store | 44, 45 | Retail Shop |
| home-services | Home repair and cleaning | 23, 56 | Home Services |
| legal | Legal | 54 | none |
| finance | Banking and finance | 52 | none |
| staffing-hr | Staffing and HR | 56 | none |
| health | Health and medical | 62 | none |
| beauty-fitness | Beauty and fitness | 71, 81 | none |
| education | Education and training | 61 | none |
| nonprofit | Nonprofit and community | 81 | none |
| media-publishing | Media, music and publishing | 51, 71 | none |
| travel-events | Travel, hotels and events | 56, 72 | none |
| construction | Construction and engineering | 23, 54 | none |
| manufacturing | Manufacturing and industrial | 31 to 33 | none |
| wholesale-trade | Wholesale, import and export | 42 | none |
| transport | Transport and delivery | 48, 49 | none |
| telecom-utilities | Telecom, energy and utilities | 22, 51 | none |
| agriculture | Farming and agriculture | 11 | none |
| automotive | Vehicle sales and repair | 44, 81 | none |
| research-data | Research and data | 54 | none |
| other | Other | none | none |

Checked against the 13 typed answers [estimated, read by hand]: 11 land in a named group and 2 ("Home
Office", "MySelfCompany") land in Other. Legal fits no team because the Pro Services pack never mentions
law work (searched `resources/packs/pro-services.json`).

### What is stored and sent

- `companyProfile.industryGroup`: one id from the list. Anything else is dropped on read
  (`cleanCompanyProfile`). `companyProfile.industry` keeps the owner's words, unchanged.
- The count gains `industry_group`: the picked id; else the list id for the three plain tiles;
  else empty. The tile's id is the list id for that team, so "Restaurant & Food" picked as a tile and "Restaurant
  and food" picked from the list both count as `food`. Every value sent is in the list. `kind` and `industry` stay as they are. It joins the fingerprint, so every office on the new
  version sends once more after updating, and an office that picks sends again soon after.
- `companyProfile.industryAsked: true` once the card is put off. It lives inside the profile because the profile
  already travels whole through the office's own record, a move to another computer, a saved setup draft and the
  settings (eng review E1), so `cleanCompanyProfile` is the only place that must know it.

### Behavior changes for the team

| Rule | Today | Proposed | Who |
|---|---|---|---|
| Company profile, Industry line | The owner's words, else the tile's name ("SaaS/Consulting") | The picked name ("Marketing and design"); for Other, see the table below; not picked yet, as today | every member |
| Company profile, new line | none | "What it does: <the owner's words>" when anything is picked and there are words | every member |
| Research privacy check, the trade | The owner's words, else the tile's name | The first of the owner's words, the picked name and the tile's name that the check can take (`phrase()`) | the privacy check |
| Michael's first line, no team pack | ", a <words> business" | ", in <picked name>"; nothing for Other; as today until one is picked | Michael |
| Case study, business type | The owner's words, else the tile's name | Once anything is picked, Other included: the picked name, else the tile's name, else nothing. Not picked yet: as today. Words left out of the draft when the name is hidden and anything is picked | the case study draft and page |

Restaurant & Food, Retail Shop and Home Services count as picked for every reader, with the tile's name as the
picked name. So words left over from "Something else" go to "What it does", never to the team's Industry line or a case study's
type or headline. A case study that shows the business name still gives the words to the draft as a fact, as today.

"Other" never reaches anyone as an industry. `officeIndustry` (see Architecture) gives the tile's name as the label for
Other, or no label when there is no tile. Every reader takes its answer from there. What each reader uses instead:

| Reader | Other picked, words typed | Other picked, no words |
|---|---|---|
| Every member | Industry: the tile's name if there is one. What it does: the words | Industry: the tile's name, else the line is left out |
| Privacy check | the words if it can take them, else the tile's name, else "a small business" as today | the tile's name, else "a small business" |
| Michael's first line, no team pack | nothing | nothing |
| Case study | the tile's name, else nothing. Never the words | same |

### Architecture

One rule answers "what is this office's industry" and every reader goes through it:

```
officeIndustry(businessType, tileName, profile) -> { id, label, words, picked }

  case                              id            label                     picked
  plain tile (3)                    tile's id     tile's name               yes
  asked tile, a named pick          the pick      the picked name           yes
  asked tile, Other                 other         tile's name, or none      yes
  asked tile, nothing picked        none          the words, else tile      no    as today
  a tile the app does not know      none          the words, else tile      no    as today
  words = the owner's own words, in every case. "core" and no tile are both "Something else".
```

```
  config.companyProfile { industryGroup, industry (words), industryAsked }
        |
        v
  shared/industries.ts (new): the list, officeIndustry, who is asked what, team that fits, is the card due
        |
        +--> CompanyProfileFields       setup and Settings
        +--> App.tsx -> useNeedsYou     card due? from the saved config, on each save, no polling and no new IPC
        |        +--> IndustryCard (new) in AskMeTab --> updateConfig(profile merged with the latest)
        +--> officeCount.ts             id
        +--> companyProfile.ts          Industry: label. What it does: words, when picked
        +--> privacyRule.ts             first of words, label, tile name that phrase() takes
        +--> index.ts -> hive.ts        Michael, no team pack: ", in <label>", nothing for Other
        +--> main/caseStudy.ts          label when picked; words dropped when the name is hidden
```

### Data flow and its bad paths

```
  pick --> clean (id in list?) --> save --> count: picked id, or the tile's list id, or ''
   |             |                  |             |
   | none        | unknown id       | save fails  | offline
   v             v                  v             v
  setup: ringed  dropped, so asked  card stays,   as today: tried again
  as missing     again              says so       at the next check
```

### Card state

```
  not due --(setup done, asked tile, no group, not put off)--> showing
  showing --Save ok--> done (group set)      showing --Save fails--> showing, with the line
  showing --Not now ok--> done (put off)     showing --picked in Settings--> done
  Put off is for good on this version and later. An older app version that saves the profile drops both the pick
  and the put off, so the card asks once more after updating again. Settings has no empty choice once an industry is picked, so an owner can change it, not clear it.
```

## Error and rescue

| Codepath | What can go wrong | Rescued | What the owner sees |
|---|---|---|---|
| Card, Save | `updateConfig` rejects (disk full, no permission) | yes, caught and logged | Card stays: "That could not be saved. Try again." |
| Card, Not now | same | yes, caught and logged | Card stays with the same line, so it is never silently lost |
| Card, double click | two saves | yes, buttons off while saving | nothing |
| Card and Settings both open | one overwrites the other | yes, the card merges into the latest profile; Settings already does (`mergeEditedProfile`) | nothing |
| Stored id not in the list | newer or edited file | yes, dropped | asked again |
| Count send fails | offline, refused | yes, as today | nothing, by the owner's rule |

No critical gaps: every failure is caught and either shown or retried.

## Failure modes

| Codepath | Failure | Rescued | Test | User sees | Logged |
|---|---|---|---|---|---|
| card save | write refused | yes | yes | the line | console |
| profile clean | unknown id | yes | yes | asked again | no need |
| count | group missing from the fingerprint | n/a | yes | nothing | n/a |
| offer | wrong team for a group | n/a | yes, every offered team exists in the packs | wrong offer | n/a |

## Tests

| Behavior | Kind | A wrong result it rejects | Not proven |
|---|---|---|---|
| Ids are unique, each name exists in en.json and matches the agent's word, every offered team is a shipped pack | unit | a renamed id, a missing name, a team that does not exist | none |
| Required fields per tile, as in the table above | unit | Something else passes with no pick; Retail Shop is asked | how it looks |
| The use button switches the tile and keeps the pick and words; a plain tile ignores a stored pick | unit on the pure rule | a stale industry reaches the team | the click itself (checked in the app) |
| `cleanCompanyProfile` keeps a listed id, drops others; Settings merge keeps a pick made on the card | unit | the pick is lost | none |
| Count: picked id, the tile's list id, empty; a tile and its matching pick send the same id; every id sent is in the list; in the fingerprint; words still sent | unit, extends `test/office-count.test.cjs` | a changed pick is not sent again | PostHog's side |
| Card due once: tiles, setup done, put off, already picked, put off or picked, then written to the office record and read back | unit | a second ask | none |
| Card counts one on the pill, keeps All clear away, is not in the closed business reminder | unit, beside the new model card's | a closed business is reminded for it | none |
| Card save fails: stays with the line | unit on the save rule | a silent loss | a real full disk |
| Team text for picked, a plain tile with leftover words, words only, both, Other with words, and Other with nothing typed, with a sentence as the words, for members and for Michael's first line | unit, extends `test/company-profile.test.cjs` | "Industry: Other" reaches a member | how a model reads it |
| Privacy trade with words over 60 characters and with a colon | unit, `test/privacy-rule.test.cjs` | the trade goes missing | none |
| The words line stays after "Something else", words typed, then the offer or a plain tile | unit on the pure rule | hidden words reach the team | none |
| Case study with a sentence as the words: a named pick, Other, a plain tile, not picked; name shown and hidden | unit, `test/case-study-service.test.cjs` | the sentence lands in a headline, or in a draft for an unnamed business | the draft's wording |
| Privacy words name the industry in setup, TELEMETRY.md and README | unit, extends the existing wording test | the app sends more than it says | the website |
| Privacy check still answers its cases when the trade is a picked name | live run of the existing cases through the app's runner, thinking off | a verdict changes | every possible trade |

Live look before it lands: setup with each tile, the offer, Settings, and the card, in a dev build.

## Review sections

1. **Architecture.** No new service or network call. One new shared file holds every rule, so setup, Settings,
   the card and the count can't disagree. Rollback: ship the previous version; it ignores the pick until it saves the profile, then drops it, and the card asks again later.
2. **Errors.** Above. No gaps.
3. **Security and privacy.** The new field is a fixed word, so no free text is added to what is sent. It is less
   revealing than the words already sent. Every place that lists what is sent must change in the same release.
   Risk: the website's privacy page still says "the industry you typed if none fitted" (likelihood high,
   impact medium). Covered by T7.
4. **Edge cases.** Tile changed after a pick; back button in setup; Settings open while the card saves; several
   businesses on one computer (each asks once); an office restored from its folder keeps the pick, since the
   whole profile is stored there (`officeFile.ts:359`). All handled above.
5. **Code quality.** (See also the engineering review, E1 to E3.) The rule for who is asked replaces the two copies of "is it Something else"
   (`OnboardingWizard.tsx:793`, `SettingsModal.tsx:882`).
6. **Tests.** Above.
7. **Performance.** Nothing measurable: a list of 27 and one more field a week per office.
8. **Observability.** The count is the measure: the share of asked offices with an `industry_group`. An empty
   value means an older version, or not answered; the two can't be told apart, and that is accepted because
   the record says no app version is sent (`TELEMETRY.md:39`).
9. **Rollout.** Website words first, then the app release. Every office sends once more after updating, a few
   dozen events today. After release: add an insight broken down by `industry_group`, and check the first
   records arrive with it.
10. **Long term.** Reversibility 4 of 5: ids are permanent once counted, all else can change. When a group grows
    large with no team, it is the evidence for the next business type.
11. **Design.** Order: tile, industry, offer, words. The offer is one quiet line, not a box. Labels are always
    on screen; no dashes; explanations stay behind the existing info icon. States: empty, missing (ringed after
    a try), offer shown, saved. The card reuses the new model card's look.

## Size

16 source files (2 new), the privacy check tool, 5 docs and 7 test files [counted from the task list by the eng review; 23 source files before E1]. That is over the 10 to 12 files I quoted at D2: the
card (D5) and the team's text account for the difference. Two new files hold logic: `industries.ts` and
`IndustryCard.tsx`. No approved part can be dropped to shrink it without undoing an answer.

## What already exists and is reused

The dropdown and required marks in `CompanyProfileFields.tsx`; the new model card's pattern on Needs you
(`NewModelCard.tsx`, `useNeedsYou.ts:211`); `mergeEditedProfile`; the count's fingerprint and send; the tile state in setup.

## Not in scope

- Renaming or adding tiles, or a new team for a trade: 13 answers is thin evidence. Rejected for now with D2 (mode).
- Guessing the industry from typed words, by rule or AI: rejected with D1 and D5.
- Changing the business type after setup: not asked for, and it would re-plan a hired team.
- Standard country names in the count (the export has USA, US and United States as three): noticed, not proposed as part of this.
- Sorting the 13 existing answers in PostHog: the card asks those owners.

## Dream state

```
  TODAY                       THIS PLAN                        12 MONTHS
  21 "other", 29 in one tile  every office that answers sits   counts pick the next team we build,
  13 answers, 13 groups  -->  in one of 27 named groups   -->  and each trade gets one that fits
```

## Implementation tasks

- [ ] **T1 (P1, human ~4h / CC ~15min)** Industry list and rules: new `src/shared/industries.ts`; `src/shared/companyProfile.ts` keeps the id and says what is missing. Verify: unit tests.
- [ ] **T2 (P1, human ~4h / CC ~15min)** Setup and Settings fields with the team offer: `CompanyProfileFields.tsx`, `OnboardingWizard.tsx`, `CompanyProfileSettings.tsx`, `SettingsModal.tsx`, `en.json`. Verify: unit tests and a look in the app.
- [ ] **T3 (P1, human ~2h / CC ~5min)** Count: `src/shared/officeCount.ts`. Verify: `test/office-count.test.cjs`.
- [ ] **T4 (P1, human ~3h / CC ~10min)** What the team reads: `companyProfile.ts`, `privacyRule.ts`, `src/main/index.ts`, `src/main/hive.ts`, `src/main/caseStudy.ts`, and two offices in `tools/privacy-check/run.cjs`. Verify: unit tests and the live privacy cases.
- [ ] **T5 (P1, human ~5h / CC ~20min)** The card: new `IndustryCard.tsx`, `App.tsx`, `useNeedsYou.ts`, `AskMeTab.tsx`. Verify: unit tests and a look in the app.
- [ ] **T6 (P1, human ~1h / CC ~5min)** Words: setup's info text, `TELEMETRY.md`, `README.md`, `docs/FEATURES.md`, `branding/DESIGN.md`. Verify: the wording test.
- [ ] **T7 (P1, human ~1h / CC ~10min)** Website privacy page says the industry is sent. Separate repo, and a push there is live at once, so it needs the owner's go. Must be live before the app release.

## Reviewer findings

Spec review (fresh reader, 2026-12-23), 6 of 10 on the first version: 10 findings, all checked in the code and
all worked in: one trade under two ids; a long sentence blanking the privacy trade; Other plus a sentence in
Michael's first line; the case study left out; Not now lost when an office is reopened from its folder; the
rollback claim; how the card counts; the words line vanishing while typing; no rows for what the team reads;
files missing from T5.

Second read of the fixed version, 8 of 10: 7 of the 10 fixed, 3 partly. What was left, all checked in the code and
worked in: the case study still used the words for Other; the general rule for Other clashed with its own table;
words typed in setup could end up hidden; Not now was not carried through every step of a restore.

Third read, 9 of 10, PASS: all four fixed. Two low wording notes, both worked in after it and not read again: the
member row now points to the Other table, and the three plain tiles count as picked.

Outside voice (DeepSeek V4 Pro through Codex, 2026-12-23): 4 findings on the first version.

| Finding | Severity | What was done |
|---|---|---|
| Other could reach a member as "Industry: Other" when nothing was typed | High | Worked in: one helper, and a test for that case |
| Two type copies missing from T5 | Medium | Already worked in from the spec review |
| Clearing the pick in Settings could leave an office never asked again | Medium | Worked in: no empty choice once picked, and only Not now stops the card |
| Not now lost on restore | Low | Already worked in from the spec review |

## Answers so far

## Answered: IND-1 (D1)

Commitment | Source | Current | A | B | C
---|---|---|---|---|---
Owner picks from a fixed list | pending | no | yes | no | no
Owner's own words kept for agents | `companyProfile.ts:180` | yes | yes | yes | yes
Standard name sent with the count | pending | no | yes | no, worked out later | yes, chosen by AI
Uses the owner's Claude | pending | no | no | no | yes, one small call per change
Covers offices that never update | pending | no | no | yes | no

A) Pick from a list, keep words (recommended)
B) Sort them in PostHog instead
C) Let AI sort each one

## Answered: IND-2 (D3)

Commitment | Source | Current | A add | B defer | C skip
---|---|---|---|---|---
Offer the matching team in setup | pending | no | yes, one line and one click | later, in TODOS.md | no
Switch without the owner's click | never proposed | no | no | no | no
IND-1 list and count | D1 | approved | unchanged | unchanged | unchanged

A) Add it (recommended)
B) Defer to TODOS.md
C) Skip

## Answered: IND-3 (D4)

Commitment | Source | Current | A add | B defer | C skip
---|---|---|---|---|---
SaaS/Consulting and Pro Services owners also pick an industry | pending | no | yes | later, in TODOS.md | no
The other three tiles are asked | never proposed | no | no, the tile says it | no | no
"What you do" asked under a tile | never proposed | no | no | no | no
IND-1, IND-2 | D1, D3 | approved | unchanged | unchanged | unchanged

A) Add it (recommended)
B) Defer to TODOS.md
C) Skip

## Answered: IND-4 (D5)

Commitment | Source | Current | A one card | B Settings only | C fill from words
---|---|---|---|---|---
Offices already set up are asked | pending | no | once, on Needs you | no | no, the app guesses
Card closes for good on a pick or "Not now" | pending | n/a | yes | n/a | n/a
Covers offices with nothing typed | pending | no | yes | only if they look | no
Settings shows the field | D1 | approved | unchanged | unchanged | unchanged

A) Ask once on Needs you (recommended)
B) Settings only
C) Fill it from their words

## Build order

| When | What the builder must know |
|---|---|
| First | `industries.ts` and the profile field, since everything reads them. Ids are permanent once an office sends one. |
| Then | The count, and what the team reads. The three plain tiles count as picked everywhere. |
| Then | Setup and Settings, then the card. `industryAsked` lives inside the profile, so nothing else has to carry it. |
| Last | Words in every document, the live privacy cases, a look at each screen. The website words go live before the release. |

Nothing blocks the build. Effort: about 2.5 days for a team, about 1.5 hours for Claude Code [estimated].

## Reality rows

REALITY: premise-table pass every claim about the code was read in the code by two reviewers, unverified=1 (the website's privacy page wording) src/shared/companyProfile.ts:180
REALITY: already-done pass no commit on main adds a standard industry, and the count still sends only the typed words src/shared/officeCount.ts:121
REALITY: surface-check pass the plan names no command, flag or route; the one app call it uses exists src/preload/index.ts:710
REALITY: binding-decisions pass every business is counted with no switch, and the docs say what is sent TELEMETRY.md:34
REALITY: numbers pass counts of offices are measured from the owner's export of 2026-12-22, fits and effort are marked estimated docs/designs/standard-industry-names.md:15
REALITY: deferred-asks pass no linked issue; the owner's one ask is IND-1 docs/designs/standard-industry-names.md:36
REALITY: pr-count pass one pull request in this repo; the website words are a separate repo README.md:352

PLAN_REALITY: phase=ceo rows=7/7 missing=none unverified=1 verdict=complete

## Completion summary

| Item | Result |
|---|---|
| Mode | SELECTIVE EXPANSION |
| System audit | One free text field, read by members, Michael, the privacy check, the case study and the count |
| Step 0 | Pick from a fixed list, keep the owner's words; three additions accepted |
| 1 Architecture | 0 open issues |
| 2 Errors | 6 error paths mapped, 0 gaps |
| 3 Security and privacy | 1 issue (the website's words), covered by T7; 0 high |
| 4 Edge cases | 5 mapped, 0 unhandled |
| 5 Code quality | 1 issue (two copies of "is it Something else"), covered by T1 and T2 |
| 6 Tests | table produced, 0 gaps |
| 7 Performance | 0 issues |
| 8 Observability | 0 gaps; an empty value can't be told from an older version, accepted |
| 9 Rollout | 1 risk (website words must be live first) |
| 10 Long term | Reversibility 4 of 5 |
| 11 Design | 0 open issues; no design review was run |
| Not in scope | written, 5 items |
| What exists, dream state | written |
| Error registry | 6 rows, 0 critical gaps |
| Failure modes | 4 rows, 0 critical gaps |
| TODOS.md | 0 items proposed |
| Scope proposals | 3 proposed, 3 accepted |
| CEO plan | written |
| Outside voice | DeepSeek V4 Pro through Codex, completed, 4 findings, all worked in |
| Spec review | 3 reads: 6, 8, then 9 of 10 (PASS); 16 points raised, all worked in, the last 2 not read again |
| Coverage score | N/A, no question was scored for coverage |
| Diagrams | 4: screens, architecture, data flow, card state |
| Stale diagrams | 0 found in the files this plan touches |
| Unresolved decisions | 0 |
| Reality rows | 7 of 7, 1 unverified |

## Engineering review

Target: this plan. 2026-12-23, against 7596a2a02. Scope accepted as it is: no approved feature was cut.

### Scope challenge

- Size: 23 source files and 2 new modules as first written, over the limit of 8, so a smaller arrangement was looked
  for. Found: 16 source files, same features (E1). File layout is decided here without asking, by the owner's standing rule.
- Search: nothing new to look up. Every part copies a pattern in this repo (new model card, entity type list, count record).
- TODOS.md: nothing there blocks this or belongs with it.
- New packages or build steps: none.

### Findings

| ID | Finding | Evidence | Disposition |
|---|---|---|---|
| E1 | [INFORMATIONAL] (confidence 10/10) Not now was carried by hand through nine places, and a tenth, the saved setup draft, was missed | Ran it: a field beside the profile is gone after the office record is written and read back; one inside it survives (`officeRecord.ts:127`, `:144`; `OnboardingWizard.tsx:447`) | Accepted: it lives inside the profile. 7 fewer files. Carries out D5 |
| E2 | [INFORMATIONAL] (confidence 9/10) "Clear the pick on a plain tile" loses an answer on a wrong click, and one missed clear sends a stale trade | `OnboardingWizard.tsx:774` has two tile handlers, plus Settings and the restore path | Accepted: ignored, not cleared. Same result for the count and the team. Carries out M2 |
| E3 | [INFORMATIONAL] (confidence 9/10) Five readers each decided what Other, a plain tile and "not picked" mean | `companyProfile.ts:180`, `privacyRule.ts:172`, `index.ts:4477`, `main/caseStudy.ts:157`, `officeCount.ts:121` | Accepted: one rule, `officeIndustry`. Carries out M4 to M7 |
| E4 | [INFORMATIONAL] (confidence 9/10) A tile the app does not know was not covered. Setup says a community pack can add one | `OnboardingWizard.tsx:762` "a community pack appears here without a code change" | Accepted: works as today, not asked, no group sent |
| E5 | [INFORMATIONAL] (confidence 9/10) `core` counts as "Something else" in the count but not in Settings | `officeCount.ts` `countKind` against `SettingsModal.tsx:882` `!config.businessType` | Accepted: one rule for both, in `industries.ts` |
| E6 | [INFORMATIONAL] (confidence 10/10) The live privacy tool has no office whose trade is a picked name or a sentence | `tools/privacy-check/run.cjs` BUSINESS: every trade is a tile's name | Accepted: two more offices in the tool, on the shop's questions. Required proof for M6 |
| E7 | [INFORMATIONAL] (confidence 10/10) The website does need the change | dontbemichael.com/privacy, read 2026-12-23: "the industry you typed when no kind fitted" | T7 stands, no longer unverified |

Dispositions: all seven accepted as the way to carry out approved answers. None changes what an owner sees, except that
a pick comes back when an owner returns to "Something else". No question was needed.

### Two shapes compared

| | A: one module with one rule (picked) | B: fields in `companyProfile.ts`, each reader decides |
|---|---|---|
| Public surface | `officeIndustry`, `asksIndustry`, `teamFor`, `industryCardDue`, and the list | one field, one label lookup |
| What it hides | tiles, Other, unknown tiles, not picked yet | nothing; five readers repeat it |
| A new reader | right by calling one function | right only by copying the correct reader |

Flags checked on A: hand kept lists are the one risk (names in `industries.ts` and `en.json`, team matches against the
packs, tile ids against the count's kinds). Each fails a test when they disagree. No other flag.

### Test coverage

```
CODE PATHS                                             USER FLOWS
[+] shared/industries.ts                               [+] Setup
  +-- officeIndustry()                                   +-- [GAP] Something else: no pick or no words, can't go on
  |   +-- [GAP] plain tile, with a stored pick           +-- [GAP] pick, Use Pro Services, pick and words kept
  |   +-- [GAP] named pick, with and without words       +-- [GAP] wrong tile, back again, pick and words return
  |   +-- [GAP] Other, with a tile and without           +-- [GAP] SaaS/Consulting: pick only
  |   +-- [GAP] not picked, words or tile (as today)     +-- [TESTED **] other required fields, company-profile:40
  |   +-- [GAP] unknown tile, core, bad stored id      [+] Settings
  +-- [GAP] asksIndustry, teamFor, industryCardDue       +-- [TESTED ***] page left open keeps newer answers (merge)
[+] cleanCompanyProfile                                  +-- [GAP] a pick on the card survives that merge
  +-- [TESTED ***] junk dropped, company-profile:29    [+] Needs you
  +-- [GAP] listed id kept, other id dropped             +-- [GAP] shown once, counts one, no All clear
  +-- [GAP] put off survives the office record           +-- [GAP] Save, Not now, double click
[+] officeCount                                          +-- [GAP] save fails: stays, says so, can retry
  +-- [TESTED ***] every field today, office-count:27    +-- [GAP] picked in Settings: gone at once
  +-- [GAP] group sent, in fingerprint, in the list    [+] Words
[+] team text                                            +-- [GAP] setup, TELEMETRY, README say it
  +-- [TESTED **] members today, company-profile:47    [+] Live check
  +-- [GAP] members, Michael, privacy, case study        +-- [GAP] [->EVAL] privacy cases with a picked trade

COVERAGE: 5 of 29 paths tested today; all 24 gaps have a test in the plan, 1 of them a live run
```

Legend: *** behavior, edges and errors; ** the normal path. The framework is `node tools/run-tests.cjs`.

Existing tests that change because behavior does (keep, edit, never delete): `company-profile.test.cjs` lines 40, 47 and 66
(66 pins a source line, so it becomes a check of the text agents get); `office-count.test.cjs` lines 27, 126, 199 and 337.

Regression, must stay true and is tested: an office that has not picked reads exactly as today in all five readers.

### Failure modes for the new paths

| Path | Realistic failure | Test | Handled | Seen by the owner |
|---|---|---|---|---|
| Card save | disk full | yes | yes | the line on the card |
| Card due | config not read yet at launch | yes | yes, not due until setup is known to be done | nothing |
| Settings saved while the card is answered | the older page writes over the pick | yes | yes, merged field by field | nothing |
| Count | a pick is made offline | yes, as today | yes, next check | nothing, by design |
| Privacy check | a sentence as the trade | unit and live | yes, `phrase()` | nothing |

Critical gaps: 0.

### Performance

No issues. The rule is a lookup in 27 rows. The card reads the config that is already sent to every window on each save.
A pick changes the company profile, so each member gets the profile text once more at its next message, as after any
Settings edit today. Not now changes no text.

### Build in parallel

Sequential, no parallel lanes: T1 is needed by all the others, and T2, T4 and T5 share `companyProfile.ts` and `en.json`.

### Considered and left out

- Setting the "who do you look after" privacy answer from the pick (Health suggests patients): a new privacy behavior, not asked for.
- Offering a team under SaaS/Consulting or Pro Services: the approved table says no.
- A searchable list: 27 rows in a plain dropdown jump by typing.

### Suppressed findings

- (3/10) The card and a foundations answer saved within the same few milliseconds could drop one of them. Settings has
  the same window today and no report of it.

### Outside voice

DeepSeek V4 Pro through Codex, 2026-12-23, on the plan with this review in it. 4 findings, all right, all about the text, all worked in:
the privacy tool missing from T4 (Medium); this file's review table out of date; the Other rule described two ways; the
words rule stated more strongly than the case study does. It raised nothing against E1 or E3, which it was asked to test hard.

### Reality rows for this review

REALITY: premise-table pass every claim was read or run in the code, unverified=0 since the live privacy page was read src/shared/officeRecord.ts:127
REALITY: already-done pass nothing on main or the running branch adds this src/shared/officeCount.ts:121
REALITY: surface-check pass the privacy tool and the test runner exist as named tools/privacy-check/run.cjs:11
REALITY: binding-decisions pass every business counted, no switch, no question about file layout TELEMETRY.md:34
REALITY: numbers pass files counted from the task list, effort marked estimated docs/designs/standard-industry-names.md:15
REALITY: deferred-asks pass no linked issue; nothing approved was cut docs/designs/standard-industry-names.md:36
REALITY: pr-count pass one pull request here, the website apart docs/website-changes.md:1

### Engineering summary

- Scope challenge: accepted as it is, 16 source files instead of 23
- Reality rows: 7 of 7, 0 unverified
- Architecture: 3 findings (E1, E3, E4). Code quality: 2 (E2, E5). Tests: 1 (E6), 24 gaps, each with a test. Performance: 0. Website: 1 (E7)
- Not in scope, what exists, failure modes: written, 0 critical gaps
- TODOS.md: none. Unresolved decisions: 0
- Outside voice: completed, 4 findings, all worked in
- Parallel lanes: none, sequential. Coverage score: N/A, no question was asked

Approval readiness: PASS. E1 to E7 carry out D1, D3, D4, D5 and D6; no new choice was made for the owner.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope and strategy | 1 | CLEAR | 3 proposals, 3 accepted, 0 deferred |
| Outside Review | DeepSeek V4 Pro through Codex, from both reviews | Independent 2nd opinion | 2 | completed | 8 findings; 8 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture and tests (required) | 1 | CLEAR | 7 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI and UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro through Codex, plan review, completed twice: once on the first version, once with the engineering review in it.
- **CROSS-MODEL:** Both hold that Not now belongs with the profile and that one rule should answer every reader. DeepSeek alone saw that the privacy tool was missing from the task list.
- **VERDICT:** CEO and ENG CLEARED. Ready to build.

NO UNRESOLVED DECISIONS
