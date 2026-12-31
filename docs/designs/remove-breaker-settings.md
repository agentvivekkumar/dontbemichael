# Remove the Circuit breaker and Advanced settings

Status: CEO reviewed and cleared, then built (2026-12-21).
Owner's ask (2026-12-21): in Settings, Agents, "Circuit breaker" and "Advanced" confuse business
owners, nobody uses them or knows whether they work; remove them unless there is a strong reason.

## What is there today

| Setting | What it does | Works? | Set by default |
|---|---|---|---|
| Circuit breaker On/Off | Every 30 seconds, looks for a member going wrong: first a note to the member, then a note to the member and Michael | Yes, on in every office | On |
| Office usage budget | Trips when the live members' tokens pass a number | Poorly: counts re-read context, forgets on every restart, has no month (issue 607) | Blank |
| Usage per minute | Trips on very fast output with no sign of work | Yes, after the #770 fix | 60,000 |
| Same step repeated | Trips on the same tool call in a row, 8 within 10 minutes; held back only when it is repeated after the warning (issue 897, 2026-12-30: 8 slow calls held a waiting member back) | Seen once, a false alarm | 8 |
| Errors in a row | Trips on model errors in a row | Yes | 5 |
| When a limit is hit | "Stop at once" adds a last step that ends the member | Yes, but still steers first; the label is wrong | Steer first |
| Advanced, Max turns per run | Ends a run after so many tool calls | Yes since #601 | Blank, no limit |

A hidden sixth check, "no progress" (output with no sign of work), has no setting.

## Evidence

- [measured: hive log.jsonl and message files, two offices, September to 2026-12-21] 106 breaker
  notes to members: 84 no progress, 20 model errors, 2 speed, 0 same step repeated. The last was
  2026-11-28, after the false alarm fixes. The members' replies read for this review say "not stuck".
- [measured: this Mac's config.json] No limit or budget set; Max turns blank.
- [measured: harness.db telemetry_safety] 0 stops at the Max turns limit.
- [measured: GitHub issues 661, 674, 770] Outside offices reported the model errors check on 17
  versions. No report of the same step check.
- [unverified] Whether any outside office has set a budget or a limit. Nothing reports it.

## Accepted plan

1. Settings, Agents ends after the Claude plan. Both cards, their text and their save code go.
2. The guard stays on for everyone at today's default limits and never ends a member (D1).
3. The token budgets go: the office budget, the old dollar cap, each member's "Set limit" in
   Michael's panel, a shared hire's token cap, and the usage bar drawn against them. The token count
   stays (D2). Saved values are ignored.
4. Max turns per run goes with its counter (D3). Pulse keeps the label for past stops.
5. The agents' instructions stop mentioning a token budget. The two notes keep their wording.
6. README, the Settings picture, DESIGN.md, FEATURES.md and the tests follow.

## Behavior changes

| Who | Today | After |
|---|---|---|
| An office on defaults | Guard on, default limits | The same |
| An office that turned the guard off | No notes | Default guard back on |
| An office on "Stop at once" | A member can be ended | Member and Michael are told; nobody is ended |
| An office with its own limits | Its limits | Default limits |
| An office with a budget or member limit | A note when passed | No budget until issue 607 is built |
| An office with Max turns | Runs end at the limit | No limit on a run |

## NOT in scope

- A real monthly budget in dollars (issue 607, open).
- Changing what the guard checks or what its notes say.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| MODE, owner | Over 15 files, all cuts | Scope reduction | | approved | Owner, 2026-12-21: "Scope reduction" |
| D1, owner | breaker.ts, index.ts runBreakerBeat | Settings go; guard always on at default limits; never ends a member | | approved | Owner, 2026-12-21: "Keep it, no settings" |
| D2, owner | breaker.ts caps, CommandCenterPanel, hire.ts, issue 607 | Office budget, dollar cap, Set limit and the usage bar go; the token count stays; told in release notes only | | approved | Owner, 2026-12-21: "Remove all of them" |
| D3, owner | turnCap.ts, hooks.ts; owner kept it 2026-09-25 (test/prerequisites-rows.test.cjs:53) | Setting and counter go | | approved | Owner, 2026-12-21: "Remove it"; reverses 2026-09-25 |

## CEO review (2026-12-21, SCOPE REDUCTION, implementation ready)

### 0A. Premise
The pain is direct: eight controls a business owner can't judge. "Nobody knows if they work" is half
right. The controls are unused here, but the guard behind one of them is live in every office, so
"remove the circuit breaker" and "remove its settings" are different acts (D1). Doing nothing leaves
a budget field that promises a cap it can't keep.

### 0C. Direction
```
TODAY                          THIS PLAN                       12 MONTHS
8 controls, token budgets, --> 0 controls, one quiet guard --> a monthly dollar budget (607),
guard an owner can turn off    nobody needs to know about      surfaced by Michael; no limits page
```

### What already exists (reused)
`breaker.ts` tick, its default limits, `breakerMessages`, the failure report; `officeBreak.ts` for the
plan limit. Nothing new is built.

### Section 1. Architecture
```
BEFORE  Settings --> circuitBreaker, costCap* --> breaker.tick --> steer | constrain | stop (ends member)
        Settings --> maxTurns --> hooks.ts TurnCap + --max-turns
        Michael's panel / shared hire --> agentTokenCaps --> breaker.tick
AFTER   breaker.tick (fixed limits) --> steer | constrain
```
Findings, all inside D1 to D3:
- F1. The breaker reads the saved config on every beat (index.ts:584). If only the card goes, an office
  that saved Off, "Stop at once" or odd limits keeps them for good with no way back. The breaker must
  stop reading the config at all.
- F2. Shared hires and agent definitions may carry `tokenCap` (hire.ts:275, agentDefinition.ts:262).
  They must still import: the field is accepted, whatever its value, and ignored.
- F3. A new business copies the open one's spend caps (officeSettings.ts:273, 385). That copy goes.
- F4. An Antigravity member reports no token use, so only the same step check can catch it, and the
  panel says "The turn cap still does" (en.json noTokenData). That line goes. Max turns was blank by
  default, so an office on defaults loses nothing.
Rollback: revert the commit. Saved values stay in config.json untouched, so an older version finds them.

### Section 2. Errors
| Codepath | What can go wrong | Handled | Owner sees |
|---|---|---|---|
| Config with old keys, any type | Bad or stale value | Never read | Nothing |
| Hire link with `tokenCap` | Value over the old maximum | Accepted and ignored | Normal import |
| Queued failure report with `stopped`, `custom` or `invalid` | Schema refuses an old report | The schema keeps the old values; new reports never send them | Nothing |
| Pulse history with a Max turns stop | Unknown label | Label and backfill rule stay | "Max turns reached" |

### Section 3. Security
One IPC call goes (`config:setAgentTokenCap`), and the app loses a path that ends a member. No new
surface. A shared hire's `--max-turns` flag stays allowed: it can only lower, and does nothing in a
member's terminal.

### Section 4. Data and screens
| Interaction | Edge case | Result |
|---|---|---|
| Save in Settings | Old limits in config | Save no longer writes `circuitBreaker`, `costCapTokens` or `maxTurns` |
| Settings open during the update | Stale form | The app restarts to update; no overlap |
| Michael's panel | Member held back | The warning mark and red row stay; bar, percent and Set limit go |

### Section 5. Code quality
Delete, do not hide: no build flag, no unused fields. `BreakerInput` and the four checks are unchanged.
The `stop` action, `stopped` level and `ownerToast` stop path go with `hardStop`.

### Section 6. Tests
| Behavior | Test | Does not prove |
|---|---|---|
| Saved Off, "Stop at once", 0 and custom limits are all ignored; the guard trips at the defaults | breaker.test.cjs, new | A live office |
| Nothing ever ends a member, however long it trips | breaker.test.cjs, office-break-breaker.test.cjs, changed | |
| Same step, model errors, speed and no progress trip as before | breaker.test.cjs, kept | |
| A hire or definition with any `tokenCap` imports | hire-import.test.cjs, agent definition test, changed | |
| Settings, Agents has neither card, and Save writes none of the three keys | prerequisites-rows, settings-one-save, changed | How it looks: checked in the preview |
| A long run is not cut off with an old `maxTurns` saved | hooks test, new; turn-cap.test.cjs keeps only the Pulse history case | |
| A new business copies no caps | add-business, office-settings-migration, changed | |
| Agent instructions mention no budget and still explain both notes | hive-roster-injection.test.cjs, changed | |

### Sections 7 to 10
- Performance: slightly less work per beat and per tool call. No issues.
- Observability: the loop report stays the measure. If the guard stays quiet or keeps being wrong, that
  is the case for removing it later.
- Rollout: no migration. Release notes say the settings and budgets are gone and the guard is always on.
- Long term: reversibility 5/5. Debt falls. Issue 607 stays open; its step 5 (rename the old token
  budget) no longer applies.

### Section 11. Design
Settings, Agents: Claude sign in, default model, Claude plan. Michael's panel row: name, status,
warning mark, last tool, token count, context gauge. The note under the list drops its sentence about
bars. No new states.

### Stale pictures
`settings-autonomy.png` (README, DESIGN.md) shows the breaker card: retake and fix both captions.
ARCHITECTURE.md:86 says steer/constrain/stop: drop stop and cost.

### Outside voice (DeepSeek V4 Pro, pass 2; pass 1 timed out with no answer)
| Finding | Disposition |
|---|---|
| High: AddAgentModal.tsx:738 writes a hire's token cap | Right, applied under D2: that branch goes, with a test of the Add team member path (T2) |
| Medium: a hire's `--max-turns` still works in print mode | Factual: members run in interactive terminals, where Claude Code ignores it. Same as today with Max turns blank. No change |
| Medium: the sample hire at AddAgentModal.tsx:82 shows `tokenCap` | Applied (T2) |
| Low: breaker.ts header describes cost limits and a stop | Applied (T1) |
| Low: config.ts:410 calls the token budget "the real budget" | Applied (T2) |

### Failure modes registry
| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| Guard limits | A saved Off or custom limit still applies | Y, config not read | Y | Nothing | Loop report |
| Hire import | A `tokenCap` refuses the hire | Y, ignored | Y | Normal import | n/a |
| Failure sender | An old queued report is refused | Y, schema keeps old values | Y | Nothing | Y |
| Unattended run | A slow loop the guard misses, with no Max turns | N, as today on defaults | n/a | Usage in Pulse, then the plan limit break | Y |

0 critical gaps: the last row is today's behavior for every office that left Max turns blank.

### Approval readiness: PASS
MODE, D1, D2, D3: owner's answers, 2026-12-21. No unapproved remedy is in the tasks.

## Implementation Tasks

- [x] **T1 (P1, human: ~3h / CC: ~15min)** Guard: fixed limits, never reads the config, no `stop` step; header comment. Files: breaker.ts, index.ts, failureReport.ts (keep old schema values), telemetry.ts, preload, store/config.ts. Verify: breaker, breaker-notices, office-break-breaker, failure-report tests.
- [x] **T2 (P1, human: ~4h / CC: ~20min)** Token budgets out: config.ts, tokenCaps.ts, officeSettings.ts, officeKeys.ts, the IPC call, CommandCenterPanel, AddAgentModal (write and sample), hire.ts and agentDefinition.ts accept and ignore `tokenCap`. Verify: hire-import, add-business, office-settings-migration, config tests.
- [x] **T3 (P1, human: ~1h / CC: ~10min)** Max turns out: turnCap.ts, hooks.ts, index.ts, agentProvider.ts; Pulse label and backfill stay. Verify: hooks and turn-cap tests.
- [x] **T4 (P1, human: ~2h / CC: ~10min)** Settings, Agents: both cards, their state, save code and strings go. Verify: prerequisites-rows, settings-one-save, preview in light and dark.
- [x] **T5 (P1, human: ~1h / CC: ~5min)** Agent instructions (hive.ts:2519, 7226): no token budget, two notes only. Verify: hive-roster-injection.
- [x] **T6 (P2, human: ~1h / CC: ~10min)** FEATURES.md, ARCHITECTURE.md, README and DESIGN.md captions, retaken picture. Verify: look at the picture.
- [x] **T7 (P1, human: ~1h / CC: ~5min)** Typechecks and the full test suite.

### Reality rows
REALITY: premise-table pass 6 claims with receipts, unverified=1 (whether an outside office set a budget or limit) src/main/breaker.ts:88
REALITY: already-done pass no commit on origin/main since 2026-12-19 touches breaker.ts, turnCap.ts or SettingsModal.tsx src/renderer/src/components/SettingsModal.tsx:927
REALITY: surface-check pass config:setAgentTokenCap and --max-turns confirmed in code src/main/index.ts:5053
REALITY: binding-decisions finding D3 reverses the owner's 2026-09-25 choice to keep Max turns, confirmed by the owner 2026-12-21 test/prerequisites-rows.test.cjs:53
REALITY: numbers pass 106 notes and 0 turn stops measured from the hive logs and harness.db docs/designs/remove-breaker-settings.md:28
REALITY: deferred-asks pass no linked issue for this ask; 607 stays open docs/designs/remove-breaker-settings.md:55
REALITY: pr-count pass one change on the running branch docs/designs/remove-breaker-settings.md:1

### Completion Summary
- Mode: SCOPE REDUCTION. Step 0: D1 guard stays with no settings; D2 all token budgets go; D3 Max turns goes.
- Architecture: 4 issues found (F1 to F4), all covered by the answers. Errors: 4 paths mapped, 0 gaps.
- Security: 0. Data and screens: 3 edge cases, 0 unhandled. Quality: 0. Tests: 8 behaviors mapped, 0 gaps.
- Performance: 0. Observability: 0. Deploy: 1 risk (an office with a budget is told only in release notes, accepted in D2). Reversibility: 5/5. Design: 0.
- Failure modes: 4, 0 critical gaps. TODOs: 0 proposed. CEO plan archive: skipped by mode.
- Outside voice: DeepSeek V4 Pro, completed, 5 findings (4 applied, 1 factual). Lake Score: N/A (choices differ in kind).
- Unresolved decisions: 0. Reality rows: 7/7, 1 unverified.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: SCOPE_REDUCTION, 0 critical gaps |
| Outside Review | `codex exec -p deepseek-review` (DeepSeek V4 Pro) | Independent 2nd opinion | 2 | completed | 5 findings; 4 applied, 1 factual; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 0 | not run on this plan | |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro via codex, plan review: pass 1 timed out, pass 2 completed with 5 findings.
- **CROSS-MODEL:** both agree on the cuts; DeepSeek found the Add team member write that Claude's review had missed.
- **VERDICT:** CEO CLEARED; eng review required by the dashboard rule.

NO UNRESOLVED DECISIONS
