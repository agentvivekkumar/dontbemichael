# Street address lookup: show that it is working

Status: design review 2026-12-18 (owner request). Not built.

## Problem

In setup (Your business, Address) and in Settings (Company profile), the Street field
suggests addresses as you type. After you stop typing it waits 350 ms, then asks Photon,
the free OpenStreetMap search (`src/shared/photon.ts`, `address:suggest` in
`src/main/index.ts`). An answer takes about 0.7 s on a good day and up to 4 s (the
timeout) when the free service is busy. Until it answers the field shows nothing.

The field is silent in three cases today:

1. **Waiting.** Nothing shows while the lookup runs, so the owner cannot tell whether
   suggestions are coming or whether to type the whole address.
2. **No match.** The list stays closed. Same look as waiting.
3. **Not available.** Offline, a timeout, a refusal, or the app's own 300 ms spacing
   between lookups: the list stays closed. Same look again.

Owner, 2026-12-18: "it takes a few second for service to start returning the address and
there is no indication if it is working".

## Where it is

- `src/renderer/src/components/StreetField.tsx`: the combobox (debounce, list, keys).
- `src/renderer/src/components/CompanyProfileFields.tsx`: places it in the Address panel,
  used by `OnboardingWizard.tsx` (setup) and `CompanyProfileSettings.tsx` (Settings).
- `src/main/index.ts` `address:suggest`: cache, 300 ms spacing, 4 s timeout, any failure
  returns `{ ok: false }`.
- `src/renderer/src/i18n/locales/en.json` `companyProfile.*`: the field's words.

## Decisions

| # | Decision | Answer | Who |
|---|---|---|---|
| D1 | Where the field says it is looking up | C: a line under the Street field, turning icon plus "Looking up addresses…" | Owner, 2026-12-18 |
| D2 | Words when nothing comes back | A: the same line says "No matching address. Type the rest below." or "Address lookup isn't available right now. Type the address below." | Owner, 2026-12-18 |
| M1 | The line keeps its height (16 px, 4 px below the field) when empty, so City, Region and the rows below never move | Decided in review (small mechanic, owner rule 2026-10-27) | Review |
| M2 | The suggestion list opens under the line, so the line stays readable over an open list while a new lookup runs | Decided in review | Review |
| M3 | The line appears when the lookup starts (after the 350 ms pause) and only if no answer came within 150 ms, so a remembered answer never flashes it | Decided in review | Review |
| M4 | Typing clears a no match or not available line at once; leaving the field clears the line | Decided in review | Review |
| M5 | The app's 300 ms spacing between lookups is "busy", not a failure: main answers `{ ok: false, busy: true }` and the field keeps "Looking up addresses…" and asks again 300 ms later, once | Decided in review | Review |
| M6 | Screen readers: the line is `role="status"` (polite), the input names it in `aria-describedby` and has `aria-busy` while looking up | Decided in review | Review |
| M7 | Reduced motion: the icon stops turning and fades, the pattern of Today's Refresh arrow | Decided in review | Review |

## What you see

```
  Address
  Street *
  +--------------------------------------------------------------+
  | 1600 Pennsyl|                                                |   the field, focus ring indigo
  +--------------------------------------------------------------+
   (o) Looking up addresses…                                         the line, t-meta 11/15 ink-3, 16 px tall
  +--------------------------------------------------------------+
  | 1600 Pennsylvania Ave NW, Washington, DC 20500, United States |  list (when answers come), over the
  | 1600 Pennsylvania Ave, Baltimore, MD 21217, United States    |   fields below, as today
  | Suggestions from OpenStreetMap                                |
  +--------------------------------------------------------------+
  City *                  Region                                       never moves (M1)
```

### States

| State | When | The line | The list |
|---|---|---|---|
| Idle | Fewer than 4 characters, or nothing asked yet | Empty (height kept) | Closed |
| Looking up | Lookup started and no answer within 150 ms; also "busy" (M5) | Turning icon, "Looking up addresses…" | Last answers stay open while you type on, as today |
| Answers | One or more addresses | Empty | Open, as today, with the OpenStreetMap line |
| No match | The service answered with no street | "No matching address. Type the rest below." | Closed |
| Not available | Offline, no answer in 4 s, refused, or an answer that can't be read | "Address lookup isn't available right now. Type the address below." | Closed |
| Picked | An address chosen | Empty, or a reminder when it has no street number (`street-number.md`) | Closed; the fields fill, as today |

No match and not available stay until the owner types again or leaves the field (M4).
The next pause in typing asks again, so a busy moment fixes itself.

### Journey

| Step | Owner does | Owner feels | Plan gives |
|---|---|---|---|
| 1 | Types "1600 Pennsyl" and pauses | Is this doing anything? | "Looking up addresses…" under the field within half a second |
| 2 | Waits 1 to 4 s | Patient, it is working | The turning icon and words stay until an answer |
| 3a | Picks a suggestion | Done, that was quick | Fields fill, the line clears |
| 3b | Sees "No matching address" | Fine, I'll type it | The other fields are right there, nothing moved |
| 3c | Sees "isn't available right now" | Not my fault, I'll type it | Same; the next pause tries again |

### Words (en.json, `companyProfile`)

- `lookingUp`: "Looking up addresses…"
- `noMatch`: "No matching address. Type the rest below."
- `lookupDown`: "Address lookup isn't available right now. Type the address below."

No dashes (owner rule). Owner words, no "service", "API" or "timeout".

### Design system

Line text `t-meta` (11/15, weight 400) in `ink-3` on `card`: 5.3:1 light, 6.6:1 dark; the same size as the OpenStreetMap credit under the list. Icon 14 px, a 3/4 ring
in `currentColor`, `cth-spin` at 0.9 s, the Today Refresh pattern (a `.cth-busy-spin`
rule beside `.cth-today-refresh-spin`, same turn and reduced motion fade). Dark theme follows the tokens. No new color.

### Layout and access

Desktop app only. The longest line is about 330 px at 11 px; in a field narrower than that
it wraps to a second row and only then pushes the fields down (build check: setup and
Settings at the smallest window size). Keys are unchanged (arrows, Enter, Escape). The line is read aloud politely
when it changes (M6).

## Design review (2026-12-18)

Target: the Street field in setup and Settings (owner chose the field itself, no prior
plan). Mockups in HTML and CSS with the app's tokens (owner rule, no image designer):
`~/.gstack/projects/agentvivekkumar-dontbemichael/designs/address-lookup-feedback-20261218/address-lookup-states.html`.
Step 0: 2/10, no waiting, no match or failure state; focus all 7 passes (a review
mechanic, decided under the owner's 2026-10-27 rule).

| Pass | Before | After | Why |
|---|---|---|---|
| 1 Information architecture | 4 | 9 | Label, field, line, list in that order; the line has one fixed place (D1, M1, M2) |
| 2 States | 1 | 9 | Six states with what the owner sees (table above, D2, M3 to M5) |
| 3 Journey | 2 | 9 | Every pause gets an answer within half a second (journey above) |
| 4 AI slop | 8 | 9 | App UI, no cards or decoration; a status line and a list, both specified |
| 5 Design system | 3 | 9 | `t-meta`, `ink-3`, `cth-spin`, the Today Refresh reduced motion pattern |
| 6 Layout and access | 3 | 8 | Polite status line, `aria-busy`, keys kept; the wrap at narrow widths is a build check |
| 7 Decisions | | | 2 asked and answered (D1, D2); 7 mechanics decided (M1 to M7); 0 open |

### Not in scope

- Another address service or a paid key: Photon stays (owner 2026-11-19, open source, no key).
- A shorter or longer 4 s wait: the words now cover a slow answer.
- Warming the connection when the field gets focus: saves well under a second, and would
  ask Photon even when the owner never types.
- Other fields that look things up: this field only.

### What already exists

- `StreetField` combobox: keys, list, OpenStreetMap credit, stale answer drop. Kept.
- `cth-spin` keyframes and `.cth-today-refresh-spin` (turning, reduced motion fade).
- `t-meta` and `ink-3` for hint lines; `cth-sr-only` is not needed (the line is visible).

### TODOS.md

None: nothing deferred.

## Implementation Tasks

- [ ] **T1 (P1, human: ~3h / CC: ~20min)** Street field: the status line and its states
  - Surfaced by: D1, D2, M1 to M4, M6, M7
  - Files: `src/renderer/src/components/StreetField.tsx`, `src/renderer/src/design/global.css`
  - Verify: setup Address panel, type a real street, a nonsense one, and one with the network off; City never moves; VoiceOver reads the line
- [ ] **T2 (P1, human: ~1h / CC: ~10min)** Main: the 300 ms spacing answers busy, and the field asks again once
  - Surfaced by: M5
  - Files: `src/main/index.ts` (`address:suggest`), `src/preload/index.ts` (result type), `StreetField.tsx`
  - Verify: `node --test test/address-suggest.test.cjs`
- [ ] **T3 (P1, human: ~20min / CC: ~3min)** Words: `lookingUp`, `noMatch`, `lookupDown`
  - Surfaced by: D2
  - Files: `src/renderer/src/i18n/locales/en.json`
  - Verify: no dashes; the file parses
- [ ] **T4 (P1, human: ~1h / CC: ~10min)** Tests: each state's words, busy is not a failure, the line keeps its height, `role="status"`
  - Surfaced by: Pass 2, Pass 6
  - Files: `test/address-suggest.test.cjs`
  - Verify: full suite `node tools/run-tests.cjs`
- [ ] **T5 (P2, human: ~10min / CC: ~2min)** FEATURES line
  - Surfaced by: land rule
  - Files: `docs/FEATURES.md`

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
  +====================================================================+
  | System Audit         | branding/DESIGN.md canonical; UI: Street field |
  | Step 0               | 2/10; all 7 passes                          |
  | Pass 1  (Info Arch)  | 4/10 → 9/10 after fixes                     |
  | Pass 2  (States)     | 1/10 → 9/10 after fixes                     |
  | Pass 3  (Journey)    | 2/10 → 9/10 after fixes                     |
  | Pass 4  (AI Slop)    | 8/10 → 9/10 after fixes                     |
  | Pass 5  (Design Sys) | 3/10 → 9/10 after fixes                     |
  | Pass 6  (Responsive) | 3/10 → 8/10 after fixes                     |
  | Pass 7  (Decisions)  | 9 resolved, 0 deferred                      |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (4 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items proposed                            |
  | Approved Mockups     | 1 HTML board, option C chosen               |
  | Decisions made       | 9 added to plan (2 owner, 7 mechanics)      |
  | Decisions deferred   | 0                                           |
  | Overall design score | 1/10 → 8/10                                 |
  +====================================================================+
```

### Unresolved Decisions

None.

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|---|---|---|---|
| Street field states | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/address-lookup-feedback-20261218/address-lookup-states.html | C: a line under the field (top row, right); bottom row shows the states | HTML and CSS with the app's light tokens |

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | not run for this plan |
| Outside Review | none | Independent 2nd opinion | 0 | skipped | owner rule: Codex only for adversarial reviews |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | — | not run for this plan |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | clean | score: 1/10 → 8/10, 9 decisions |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | not applicable |

- **OUTSIDE COVERAGE:** design outside voices skipped (owner rule limits Codex to adversarial reviews); no outside coverage.
- **VERDICT:** DESIGN CLEARED; eng review required.

NO UNRESOLVED DECISIONS
