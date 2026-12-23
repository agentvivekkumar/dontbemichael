# Add a business: no app wide steps

Status: CEO review closed 2026-12-23. Built 2026-12-23. Depth: one narrow decision. Mode: HOLD SCOPE (a fix; the owner's
rule of 2026-10-27 lets a review settle small mechanics, the mode included).

## Problem

Owner, 2026-12-23, with a screenshot of the Reliability step in Add a business: "this screen does not make sense
as these are app wide settings and not business specific".

## Premises

| Premise | Receipt | Verdict |
|---|---|---|
| Keep awake and notifications are app wide | `src/main/officeKeys.ts:41-45` (INSTALL_KEYS) | holds |
| Open at login is app wide | `src/main/index.ts:8154-8157`: the computer's own login item | holds |
| The step shows the owner's real settings | `OnboardingWizard.tsx:325-327`: fixed starting values, never read | FALSE: keep awake that is on shows as off, notifications that are off show as on |
| A change there reaches only the new business | `OnboardingWizard.tsx:329-343`: saved at once, for every business | FALSE |
| Manager (engine and model) is about the new business | `officeKeys.ts:44`; `OnboardingWizard.tsx:283,292` start on Claude and its recommended model; `officeSettings.ts:274-276` saves them for the app | FALSE, and worse: clicking Next alone overwrites them |
| Only Add a business has this | A reset erases one business and keeps the rest (`config.ts:824-830`), then runs the full setup (`App.tsx:469`) | FALSE: the same overwrite |

unverified=0

Proof, offline on a throwaway folder (2026-12-23), an owner who only clicks Next:

    before  Michael claude-sonnet-5-6, team claude-haiku-5-5     after  both claude-opus-5-6
    before  engine codex, gpt-5.4                                after  engine claude, claude-opus-5-6

Michael starts from this setting in every business (`useHive.ts:691-693`), so it takes effect at his next start.

## What you get

```
 First business, nothing else set up            Another business is already set up
 Business > Details > Team > Manager            Business > Details > Team > Ready
          > Reliability > Ready                 engine, model, keep awake, notifications and
 (unchanged)                                    open at login stay exactly as they are

 Settings > General > Environment
 | Keep your computer awake                  [ On ]  |
 | Open at login                             [ Off ] |   the computer's real setting; hidden on Linux
 | Your office opens again after a restart.          |
```

## Ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| ADD-1, owner | Reliability in Add a business; `OnboardingWizard.tsx:1170` | Left out | | approved | Owner's request, 2026-12-23 |
| ADD-2, owner | Manager in Add a business; `OnboardingWizard.tsx:283,292` | Left out; engine and model stay as set | | approved | D1, owner, 2026-12-23: "Leave out both" |
| ADD-3, owner | Open at login; only setup has it (no `setLoginItem` in `SettingsModal.tsx`) | A switch in Settings, General, Environment | | approved | D2, owner, 2026-12-23: "Add it to Settings" |
| M1 to M7, review | Small mechanics below | As written | | approved | Owner's rule of 2026-10-27 (reviews settle small mechanics) |

| # | Mechanic | Why |
|---|---|---|
| M1 | One flag, `appSetUp`: Add a business, or a setup while `listBusinesses()` has a row that is closed or missing (another business that finished setup). With it, the steps are Business, Details, Team, Ready | Covers a reset beside other businesses. In that setup the open row is the one being set up, so it does not count. Never `perOffice` alone: a first setup that stopped halfway has it too |
| M2 | With `appSetUp`, finish saves no engine, model or team default. `addBusiness` loses its `install` argument, in main and the preload | Adding a business then cannot write an app wide setting, whatever the screen does. Every other answer is a business setting |
| M3 | Setup reads the engine, model, keep awake, notifications and the login item once, at the start | Ready must know the real engine; and a reset of the only business shows real values instead of made up ones. A fresh install reads its defaults, the same values as now. A failed read keeps today's starting values, and with `appSetUp` nothing of them is saved |
| M4 | Ready is always the last step with `appSetUp`. The last step comes from the step list, never from the engine. On another engine it shows one line and an enabled Open the office: no Claude check to wait for, no Set up later, no Claude account choice | Without it, setup on Codex would have no last step to finish on |
| M5 | A setup left past Details goes on at Team (changed at build: a draft keeps no team picks or folders, so reopened on Ready it went back to Team when finished). Continue on the "office already here" screen goes to Ready too, and Back returns there | Two of those steps no longer exist in that flow, and the owner sees the team before it is made |
| M6 | An engine that cannot start is refused on Ready, in place, and pressing Open the office looks for it again (Ready has no "check again") | Today it sends the owner to Manager, which is gone there |
| M7 | A new `app:getLoginItem` reads the computer's setting each time Settings opens; false on Linux | The owner can change it in System Settings, outside the app |

Words: `onboarding.readyOtherEngine` "{{godName}} runs on {{engine}}, as in your other businesses." Settings reuses
setup's two lines for Open at login.

Approval readiness: PASS. ADD-1 (request); ADD-2 (D1); ADD-3 (D2); M1 to M7 (owner's 2026-10-27 rule).

## Behavior for the team

| Who | Today | Now | What the owner sees |
|---|---|---|---|
| Michael, in every business | Adding a business moves him to Claude and Opus at his next start | Stays on the model the owner chose | Nothing changes when a business is added |
| New hires and starter teams, in every business | The team default moves to Opus | Stays | The same |
| The new business's team | Starts on Opus | Starts on the engine and model already in use | |

Resetting the only business still runs the full setup, and its Manager step still sets the team's model with
Michael's, as the screen says ("This sets the model Michael and your whole team use"). It now starts on the
engine and model in use.

An install already moved to Opus this way is not changed back: the app cannot tell it from a choice.

## Review sections

1. **Architecture.** One flag in the wizard, one argument fewer in main, one small read. No new store. 0 issues.
2. **Errors.** `listBusinesses` fails: the full setup, as today. `getConfig` fails: M3. `getLoginItem` fails: the row shows Off, and a click shows what the computer answers. 0 gaps.
3. **Security and privacy.** `getLoginItem` takes no input. Nothing new leaves the computer. 0 issues.
4. **Data and edges.** A draft from an older version (M5), a found office (M5), a missing folder's business (M1), another engine (M4), a missing engine (M6), a reset with and without others (M1, M3). 0 unhandled.
5. **Quality.** Steps come from one list; `nextStep` and `prevStep` walk that list instead of naming each step. 0 issues.
6. **Tests.** Below. 0 gaps.
7. **Performance.** Three local reads when setup opens. 0 issues.
8. **Observability.** None added. A model change is already recorded where the owner makes it. 0 gaps.
9. **Rollout.** Ships with the next release; revert one commit to undo. No saved data changes shape. 0 risks.
10. **Long term.** Reversibility 5/5. An engine per business was offered in D1 and not chosen. 0 debt items.
11. **Design.** Fewer steps, no new screen; the Settings row copies its neighbour. 0 issues.

```
 setup opens --> read settings (engine, model, switches) --> another business set up?
                                                               | no                         | yes, or Add a business
                                                   six steps, real values        Business, Details, Team, Ready
                                                               |                            |
                                         save business AND app settings        save the business only
```

### Tests

| Behavior | Test | Rejects | no_claim |
|---|---|---|---|
| Adding a business leaves engine, models, start command, keep awake and notifications as they were | `test/add-business.test.cjs`, the real `addBusiness` on a throwaway folder, passing app settings in on purpose | an app wide setting written by Add a business | the packaged app |
| Steps for a first setup, an added business, a reset beside others, and another engine | a pure `setupSteps()` in shared code, unit test | a missing last step, Manager or Reliability in the wrong flow | the drawn screens |
| A draft left past Details opens on Team | same | a blank step | |
| Settings has Open at login, not on Linux, and reads it from the computer | `test/open-at-login-linux.test.cjs` | a guessed value, a row on Linux | that the computer really opens it at login |
| The whole flow by clicking | the real wizard on a test page: added on Claude, added on Codex, first setup | a dead Next or Finish | the running app |

Tests that name today's steps (`onboarding-steps`, `get-michael-ready`, `onboarding-no-meet-step`,
`onboarding-no-folder-step`, `onboarding-layout`, `company-profile`) change with the list; each keeps its rule.

### Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| appSetUp | The list cannot be read, after a reset beside others | no: full setup, with real values (M3) | yes | Manager starts on the engine in use, so Next alone changes nothing | yes |
| Ready | The engine is not on the computer | M6 | yes | Today's message, on Ready | no |
| Settings row | The computer refuses | shows the real state | yes | The switch goes back | no |

0 critical gaps.

## NOT in scope

- **An engine and model per business.** Offered in D1, not chosen.
- **Moving back installs already changed by this.** The app cannot tell it from a choice; Settings and Michael's panel change it.
- **The first setup's own steps.** Unchanged for a first business.

## What already exists

The step list, the Ready step, the account choice, the business list and the Settings row are all reused. Dream
state: adding a business asks only about that business; this gets there.

Stale diagram audit: `separate-businesses.md`, DT3, says install settings are saved on finish. It gets one pointer here.

## Implementation Tasks

- [ ] **T1 (P1, human: ~3h / CC: ~10min)** main: addBusiness saves the business only; the login item can be read
  - Surfaced by: ADD-2, ADD-3, M2, M7
  - Files: `src/main/officeSettings.ts`, `src/main/index.ts`, `src/preload/index.ts`, `test/add-business.test.cjs`
  - Verify: the test fails before and passes after
- [ ] **T2 (P1, human: ~1d / CC: ~15min)** Setup: steps from one list, real values, no app wide steps once the app is set up
  - Surfaced by: ADD-1, ADD-2, M1, M3 to M6
  - Files: `src/shared/setupSteps.ts`, `src/renderer/src/components/OnboardingWizard.tsx`, `src/renderer/src/i18n/locales/en.json`, the six step tests
  - Verify: click through all three flows on a test page
- [ ] **T3 (P2, human: ~2h / CC: ~5min)** Settings: Open at login
  - Surfaced by: ADD-3, M7
  - Files: `src/renderer/src/components/SettingsModal.tsx`, `test/open-at-login-linux.test.cjs`
  - Verify: the row on a test page, on and off
- [ ] **T4 (P2, human: ~20min / CC: ~3min)** Docs: Next release lines, and the pointer in DT3
  - Surfaced by: stale diagram audit
  - Files: `docs/FEATURES.md`, `docs/designs/separate-businesses.md`
  - Verify: read both

## Reality

REALITY: premise-table finding 6 premises, 4 false, all confirm or widen the owner's report src/renderer/src/components/OnboardingWizard.tsx:283
REALITY: already-done pass no fix on main or this branch; last change to the wizard is 4fe35b1d6 src/renderer/src/components/OnboardingWizard.tsx:1170
REALITY: surface-check pass office:addBusiness and app:setLoginItem exist src/main/index.ts:5345
REALITY: binding-decisions pass D19 and D4 of separate-businesses.md keep the Ready step and its account choice docs/designs/separate-businesses.md:584
REALITY: numbers pass both models moved to Opus by Next alone [measured: offline run] docs/designs/add-business-app-wide-steps.md:26; task times [estimated] src/main/officeSettings.ts:256
REALITY: deferred-asks pass no linked issue docs/designs/add-business-app-wide-steps.md:8
REALITY: pr-count pass one PR, with the next release docs/FEATURES.md:516

## Outside review (DeepSeek V4 Pro, 2026-12-23)

| Finding | Severity | Checked | Outcome |
|---|---|---|---|
| Resetting the only business still sets the team default | High | True, but the Manager screen says so and the owner is starting over. The proposed rule (`perOffice`) would drop steps from a first setup that stopped halfway | Behavior kept; the plan now says it |
| Ready on another engine has no enabled Open the office | High | True: only the Claude check enables it (`OnboardingWizard.tsx:1168,1358`) | M4 made exact |
| `onboarding-steps.test.cjs` reads the old list | Medium | True, and `company-profile.test.cjs` names the steps too | Both added to T2 |

3 findings, 3 resolved, 0 open. None changes what was approved in D1 or D2.

## Completion Summary

| Item | Result |
|---|---|
| Mode | HOLD SCOPE |
| Sections 1 to 11 | 0 open issues; 0 gaps; 0 critical gaps |
| NOT in scope | 3 items |
| Failure modes | 3, 0 critical gaps |
| TODOS.md | 0 proposed |
| CEO plan | skipped by mode |
| Outside voice | DeepSeek, completed |
| Lake Score | 1/1 |
| Diagrams | 1 (setup flow); 1 stale, fixed in T4 |
| Reality rows | 7/7, 0 unverified |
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
- **CROSS-MODEL:** both agree on the fix; DeepSeek found that another engine could not finish setup as M4 was written.
- **VERDICT:** CEO CLEARED. eng review required

NO UNRESOLVED DECISIONS
