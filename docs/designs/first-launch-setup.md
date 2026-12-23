# First launch: show the office setting itself up

Status: CEO reviewed 2026-12-06 (HOLD SCOPE), eng reviewed 2026-12-06, design reviewed 2026-12-07.
Decisions R1 to R12 settled by the owner (the Design review section below amends R2's landing place
and R4's step order). The owner facing name of the right column is "Needs you"; "Ask me" in older
text means the same panel. Built 2026-12-07 on mit/office-startup-ux-0ac86f (T1 to T9, ET1 to ET7,
DT1 to DT8); T10, the Demo user check, is the owner's. Amended 2026-12-23 by
new-office-first-look.md: Needs you opens with the tour, and the empty office card shows with no team.

## Request (owner, 2026-12-06)

"attached screenshot is when office starts for the very first time for a new business owner. it
takes some times before office starts showing something is happening. So the first time using
business owner has no clue if something is happening, is it set, it working etc. This requires
much better user experience at this stage while things are setting up"

Screenshot: Baniya Holdings, first launch. Floor with Michael's office, Pam (front desk) and Oscar
(finance), a paper plane quip from Pam, one envelope at the front desk, Michael's wall numbers
`0 1 0 0 0`. No opening card, no "Opening" pill, no Ask me column. Bottom bar: "Next: 11:49 PM
Michael, Hourly ops standup".

## Step 0 evidence

### 0A. Premise

The office was not idle. Work started fast. The owner could not see it, for three reasons.

1. **The opening card never shows on a first launch (bug).** The card built for exactly this
   (`docs/designs/clocking-in-clarity.md`, 2026-10-30) ends before the team arrives. After the
   4 s settle, an opening whose floor holds only Michael ends quietly as soon as he is not
   starting (`clockingIn.ts:108`). Michael is added as `running the floor` with `godStatus
   'ready'` (`useHive.ts:640-651`), and only then does `startBusinessTeam` run, behind
   `rewriteTeamInstructions`, `removeLegacyFirstTasks`, `packsList` and one `spawnPty` per
   member, one at a time (`useHive.ts:654`, `useHive.ts:350-411`). The first render after
   Michael is ready ends the opening, lifts the launch lock as `opened`
   (`TeamClockingIn.tsx:63-77`) and hides the top bar pill. `TeamClockingIn` then returns null
   for members who arrive later (`TeamClockingIn.tsx:85`, opening is `over`). The team clocks in
   with only "clocking in…" under dark desks.
2. **The first work happens where the owner does not look.** The standup, the first task hand
   out and Pam's first task all run in terminals. The floor shows them only as ambient life
   (an envelope, a 5 s bubble, a paper plane: `life.tsx:221-241`), which reads as decoration.
3. **Nothing tells a new owner what was set up, that it is done, or what to do first.** No state
   follows the opening (`useHive.ts:656-659`: nothing typed into Michael at start; the only
   welcome is Research banter, `StudioStage.tsx:1204-1227`). The first payoff, an Ask me card,
   arrives about 80 s in, unannounced.

| Premise | Receipt | Verdict |
|---|---|---|
| Setup finished at 22:48:59 | `harness.db telemetry_events`, office 1b37f0a4, `foundation` rows | measured |
| First task requests reached Michael 7 s later (22:49:06) | `~/HarnessAgents_2/hive/log.jsonl` human to god request | measured |
| Michael's first prompt 10 s after setup (22:49:09) | `telemetry_events` god prompt | measured |
| Michael handed out first tasks at +30 s (22:49:29) | `log.jsonl` god to pam request, god to oscar inform | measured |
| Pam and Oscar's first prompts at +34 s; Pam's card to doing at +35 s | `telemetry_events` prompt, card-status first-pam | measured |
| Pam blocked on the owner (calendar) at +83 s (22:50:22) | `telemetry_events` card-status first-pam blocked, foundation-calendar blocked | measured |
| Opening ends before the team is added on first launch | `clockingIn.ts:108`, `useHive.ts:640-654`, `TeamClockingIn.tsx:85` | read in code, not observed in a run |
| The screenshot was taken between +30 s and +83 s | no Ask me column visible, envelopes in flight | inferred |
| A member who fails to start is only logged and told to Michael | `useHive.ts:376`, `useHive.ts:413-418` | read in code |
| No telemetry kind for launch, opening or onboarding | `telemetryStore.ts:18-43`; opening end is a console.log (`TeamClockingIn.tsx:75`) | read in code |

unverified=2

**Do nothing:** every new owner's first minute looks like a frozen or decorative screen, on the
one launch that decides whether they trust the product. The 2026-10-30 fix does not reach them.

### 0B. What already exists

| Sub-problem | Reuse |
|---|---|
| A card over Michael's pod with count, bar, names, time, slow and quiet notes | `OpeningCard.tsx`, `TeamClockingIn.tsx`, `nextOpening`, `waitNote`, `slowestOut` (`clockingIn.ts`) |
| Launch lock with a 70 s limit | `launchLock`, `lockEnd`, `LOCK_LIMIT_MS` (`clockingIn.ts:37, 63`) |
| "In" means the engine started | `engineStarted` (`clockingIn.ts:48`), `useHive.ts:682` |
| Michael booting state | `MichaelBooting.tsx`, `godStatus` |
| First task cards and their status moves | `hiveFirstTask` (`index.ts:5614`), `card-status` telemetry |
| Schedules seeded for the team | `seedStarterJobs`, `ensureDefaultMissions` (`index.ts:2252`) |
| Owner asks | Ask me column opens when something waits (`App.tsx:375`) |
| Team members that failed to start | `businessTeamRetry`, `didNotStartNote` |

### 0C. Dream state

```
  CURRENT                          THIS PLAN                           12-MONTH IDEAL
  First launch: no card, dark  ->  Card waits for the team, then ->   Every launch, first or
  desks, ambient envelopes;                                            hundredth, says in one
  first ask appears unannounced    narrated; a short tour; ends on    glance what the office is
  at about 80 s                    what needs you                     doing and what it needs
                                                                       from the owner
```

### Landscape

- Layer 1: show progress while work runs, name who is working and why there is a wait
  ([Microsoft Design, first five minutes](https://microsoft.design/articles/designing-the-first-five-minutes/),
  [WEF, multi agent UX](https://www.weforum.org/stories/emerging-technologies/rethinking-the-user-experience-in-the-age-of-multi-agent-ai/)).
- Layer 2: AI products that do the setup themselves and show the first real result beat empty
  states and tours ([UX Collective](https://uxdesign.cc/the-death-of-the-empty-state-in-ai-products-2026-e11439fbb688),
  [Appcues](https://www.appcues.com/product-adoption-academy/value-first-onboarding)).
- Layer 3: this office already does the setup itself in about 80 s. The gap is not speed, it is
  that real milestones are invisible. Show real events, never a fake progress bar.

## Reality rows

```
REALITY: premise-table pass 10 premises, unverified=2 docs/designs/first-launch-setup.md:42
REALITY: already-done pass no origin/main commit since 2026-11-20 touches the opening files; 94cc12bc (pill) predates and does not fix the race src/renderer/src/shell/clockingIn.ts:108
REALITY: surface-check pass named IPC hiveFirstTask, spawnPty, listPtys exist src/renderer/src/hooks/useHive.ts:363
REALITY: binding-decisions pass no branch decisions logged; plan keeps clocking-in-clarity R1-R5 (lock once per launch, 70 s limit) docs/designs/clocking-in-clarity.md:66
REALITY: numbers pass all timings measured from harness.db and log.jsonl for office of the Baniya first launch [measured]; code delays (1200 ms, 4 s settle) read in code src/renderer/src/hooks/useHive.ts:660
REALITY: deferred-asks pass no linked issue docs/designs/first-launch-setup.md:5
REALITY: pr-count pass no ship-policy; one PR on the running branch (ship-policy absent) docs/designs/clocking-in-clarity.md:1
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| R1 owner | What the first launch shows; 0A items 1 to 3 | Opening ends before the team; no first-day state | A: fix the race only. B: first launch setup card with real milestones, ending on the first thing for the owner. C: B plus a guided first day | approved | Owner, D1, 2026-12-06: C "Setup card plus guided first day": fix the race, the first launch setup card with real milestones ending on what needs you, a failed member shown on the card, plus Michael narrating the first minute in the dock and a short floor tour pointing at the team and Ask me. First launch only. |

## Answered decision D1 (R1)

Answer: C, Setup card plus guided first day (owner, 2026-12-06).

### Question as asked
Commitment comparison:

```text
Commitment                         | Source/approval | Current | A           | B                     | C
Opening card covers starter team   | pending         | no      | yes         | yes                   | yes
Real milestones after clocking in  | pending         | no      | no          | yes                   | yes
Ends on "what needs you" handoff   | pending         | no      | no          | yes                   | yes
Failed member shown to owner       | pending         | no      | no          | yes, on the card      | yes
Guided tour or Michael narration   | pending         | no      | no          | no                    | yes
First launch only                  | pending         | n/a     | every launch| first launch only     | first launch only
Coverage score                     | 0D              | n/a     | 4/10        | 9/10                  | 9/10
Effort / risk                      | 0D              | n/a     | S / low     | M / low               | L / medium
```

Question: D1 — R1: What should a brand new owner see during the office's first minute? Project: Don't Be Michael, first launch after setup. ELI10: the office really starts working within about 30 seconds (Michael hands out first tasks, Pam starts, and at about 80 s Pam needs one answer from you), but the screen shows none of it: the "Clocking in" card that should cover this ends before the team arrives, so the floor looks idle. Stakes: this is the one launch that decides whether a new owner trusts the office. Recommendation: B because it fixes the broken card and then shows only real milestones until the office hands the owner their first action, which answers "is it set up, is it working" without a tour and fits the short UI rule. Coverage scored: A 4/10, B 9/10, C 9/10.
Header: First minute
A) Fix the card only
Make the Clocking in card wait for the starter team on the first launch, so the count, names and lock work as designed. S effort, low risk, reuses the opening as is. ✅ Smallest diff ✅ Repairs the 2026 10 30 fix for new owners ❌ After everyone is in, the floor is silent again until an ask appears.
B) First launch setup card (recommended)
Fix the race, then on the first launch only the same card walks through real milestones: Michael in, team in, schedules set, first tasks handed out, then ends with what needs you (or "All set"). M effort, low risk, reuses OpeningCard and existing events. ✅ Owner sees real progress start to finish ✅ Ends on a clear next step ❌ About ten files and new milestone state to test.
C) Setup card plus guided first day
Everything in B, plus Michael narrates the first minute in the dock and a short floor tour points at Pam, Oscar and Ask me. L effort, medium risk. ✅ Most hand holding ✅ Teaches the floor ❌ Conflicts with the short UI rule and adds model calls at launch.

## Mode

Mode: HOLD SCOPE (owner, mode question, 2026-12-06). Approved decisions: R1 (C). The file
count rule (about 16 files with docs, estimated) pointed to SCOPE REDUCTION; recommended HOLD
instead because D1 had just set scope; the owner chose HOLD.

## 0G. HOLD SCOPE checks

1. **Complexity.** About 16 files (estimate): `clockingIn.ts`, `TeamClockingIn.tsx`,
   `OpeningCard.tsx`, `store.ts`, `useHive.ts`, `App.tsx`, a new pure `shell/firstDay.ts`, a new
   `FirstDayTour.tsx`, main's first day request (`index.ts`), `config.ts` (a per office flag),
   `en.json`, `branding/DESIGN.md` 7.24, `docs/FEATURES.md`, `CHANGELOG.md`, three tests. Fewer
   moving parts: no new IPC for milestones (they read stores the renderer already has: agents,
   tasks, messages, `businessTeamRetry`); the narration rides the inbox like the launch standup
   (`standupOnOfficeOpen`, `index.ts:2186`); the tour is one component with three steps, no
   tour framework.
2. **Minimum changes for the goal.** The race fix alone repairs the clocking in phase; the
   milestone card, narration and tour are D1 scope and stay.
3. **Invariants kept** (binding, `docs/designs/clocking-in-clarity.md` R1 to R5): "in" means the
   engine started; the launch lock happens once per launch and lifts at the opening's end,
   Michael stopping, or 70 s; top bar, Settings and the message box stay usable. Rules kept:
   short UI (fields only, explanations behind an InfoTip), no dashes in copy, Michael owns every
   card (the app never moves one), no hidden skips on schedules.

No deferral proposed.

## 0I. Temporal interrogation

```
HOUR 1 (foundations):  where "first launch" is stored (per office, not per app); what marks a
                       first task "handed out" (card leaves todo); Oscar style members with no
                       first task card count as in once started.
HOUR 2-3 (core logic): the race fix is a "team starting" hold like `restoring`; the opening
                       must not end while startBusinessTeam runs; relaunch before the first day
                       finished must show real state, not replay fake steps.
HOUR 4-5 (integration):the narration request must not double fire (restart, reload, StrictMode);
                       the tour must not fight the launch lock (inert floor) or an Ask me column
                       that opens mid tour.
HOUR 6+ (polish/tests):screen reader announcements once per phase; reduced motion; window
                       narrower than the card plus tour bubble; Windows.
```

Effort: human team about 3 days; CC + gstack about 2 to 3 hours (feature ratio about 30x, tests
about 50x).

## Section 1: Architecture

```
main                                        renderer
index.ts spawnAgentCore ──pty──────────►   useHive: Michael ─► startBusinessTeam  [teamStarting: NEW hold]
hooks SessionStart ──hook event────────►   useHive clears the clocking in marker
hive.addTask (first-task cards) ─tasks──►  tasks store (status todo→doing)
startBusinessTeam result ──config──────►   businessTeamRetry (who failed)
                                               │
                              shell/firstDay.ts (NEW, pure): milestones from stores
                                               │
                              OpeningCard, setup mode (first launch) ──ends──► FirstDayTour (NEW)
                                               │
index.ts firstDayRequest (NEW) ◄──IPC once── card ends → inbox request to Michael (R2)
config office settings: firstDay {started, narrationSent, done} (NEW; started written by setup)
```

Coupling: the card reads three stores it already subscribes to; one new IPC, one new flag. A
first launch flag per office (not per app) because a second business is also a first launch.

Rollback: revert the PR; the flag is ignored by older builds. Nothing is migrated.

Findings: A1 the race (0A item 1), fix is a hold, small mechanic, decided. A2 who writes the
narration: behavior, R2 below.

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| R2 owner (Section 1) | Who writes the first minute narration; memory rule: Michael orchestrates, the app records and shows; duties must not live only in prompts | Nothing is said to the owner at start (`useHive.ts:656`) | A: app triggers, Michael writes. B: app writes lines as Michael. C: a line in Michael's start instructions only | approved | Owner, D3, 2026-12-06: A. When the setup card ends the app sends Michael one first day request (like the launch standup); he tells the owner in a few short lines who started, what each is doing and what he needs; it lands in the dock as his own message. |

## Answered decision D3 (R2)

Answer: A, Michael writes it (owner, 2026-12-06).

### Question as asked
Commitment comparison:

```text
Commitment                       | Source/approval | Current | A                 | B              | C
Narration exists in the dock     | R1 approved     | no      | yes               | yes            | maybe
Text written by                  | pending         | none    | Michael           | the app        | Michael
Trigger computable by the app    | pending         | none    | yes, one request  | yes            | no, prompt only
Arrives after the card ends      | pending         | n/a     | 10 to 30 s        | instant        | unknown
Extra model turns at launch      | pending         | 0       | 1 Michael turn    | 0              | 0
Coverage score                   | 0D              | n/a     | 9/10              | 6/10           | 4/10
```

Question: D3 — R2: Who writes Michael's first minute narration in the dock? Project: Don't Be Michael, first launch. ELI10: you picked a guided first day where Michael tells you what is happening. The words can come from Michael himself (the app pokes him once, like the launch standup) or from the app pretending to be him. Stakes: if the app speaks as Michael, he may later say something different, and your rule is that the app only records and shows. Recommendation: A because it keeps Michael the one who speaks and makes the duty a computable trigger, not a prompt line he can forget. Coverage scored: A 9/10, B 6/10, C 4/10.
Header: Narration
A) Michael writes it (recommended)
When the setup card ends, the app sends Michael one first day request: tell the owner in a few short lines who started, what each is doing and what you need. M effort, low risk, reuses the launch standup path. ✅ Real Michael voice ✅ Fits the orchestrator rule ❌ Lands 10 to 30 s after the card, one Michael turn.
B) App writes it as Michael
The app posts short lines into the dock under Michael's name from real events, instantly. S effort, medium risk. ✅ Instant and predictable ✅ No model turn ❌ App speaking as Michael, who never said it and may contradict it.
C) Start instructions only
Add a first day line to Michael's start instructions and hope he says it. S effort, medium risk. ✅ Smallest change ✅ Michael's voice ❌ A duty only in a prompt, the pattern you rejected on 2026-10-02.

## Section 2: Error and rescue map

```
CODEPATH                              | WHAT CAN GO WRONG                     | TODAY
--------------------------------------|---------------------------------------|------------------------------
startBusinessTeam spawnPty            | a member's engine does not start      | console.warn, inform Michael (useHive.ts:376, 413)
seedStarterJobs                       | a schedule is not seeded              | result ignored (useHive.ts:406)  GAP
hiveFirstTask                         | card or request not created           | .catch(() => undefined) (useHive.ts:410)  GAP
rewriteTeamInstructions / cleanup     | rewrite fails                         | swallowed (useHive.ts:654)  GAP
Michael spawn                         | engine missing, auth, crash           | "Your office is empty / Hire" (App.tsx:495)  MISLEADING
firstDayRequest IPC (NEW)             | main cannot write Michael's inbox     | n/a
Michael never hands out work (NEW)    | busy, stuck, slow model               | n/a
first day flag write (NEW)            | config write fails                    | n/a

FAILURE                    | RESCUED? | RESCUE ACTION                                   | OWNER SEES
---------------------------|----------|-------------------------------------------------|-------------------------------------------
member did not start       | Y        | amber row on the card, Try again (retry path,   | "Oscar didn't start." Try again
                           |          | businessTeamRetry), Michael still informed      |
schedule not seeded        | Y (NEW)  | milestone counts only schedules that exist;     | "2 of 3 schedules set." amber
                           |          | console.warn with member and job                |
first task not created     | Y (NEW)  | expected ids come from the pack definitions     | amber "Pam's first task could not be set."
                           |          | (first-<agentId>); a failed create is an amber  | not counted as handed out (O6)
                           |          | row, never a vacuous pass; warn with member id  |
rewrite fails              | Y (NEW)  | console.warn instead of silent; chain goes on   | nothing (no owner effect)
Michael did not start      | Y (NEW)  | one surface: the existing MichaelStopped card   | the reason line and Start again, not "empty";
                           |          | (also for an engine that never spawned), never  | no amber Michael row on the setup card
                           |          | an amber row on the setup card (design review)  | (design review, decided)
firstDayRequest fails      | Y        | narrationSent is written before the send, so it | no narration; card and tour unaffected
                           |          | is at most once; console.warn (O5)              |
Michael never hands out    | Y        | cap (R3), card ends with an amber line          | see R3
flag write fails           | Y        | tour may show again next launch; warn           | the tour once more at worst
```

No catch alls added: each rescue names its failure. Every rescued failure either shows a line
on the card or is logged with the member and step.

Decisions here are small mechanics (owner rule 2026-10-27): decided as above.

## Section 3: Security and threat model

- New surface: one renderer to main IPC (`firstDayRequest`) with no payload; main builds the
  text from the roster. Called twice: idempotent by a per office id (`first-day-<officeId>`), like
  `hiveFirstTask` (`index.ts:5614`). Likelihood low, impact low.
- Prompt content: member names and roles (owner entered or pack) go into Michael's request, as
  they already do in first task requests. No outside text. Low.
- No secrets, no network, no new files outside the office folder.

0 high severity findings.

## Section 4: Data flow and interaction edge cases

```
ROSTER + TASKS + MESSAGES + RETRY ─► firstDay.ts milestones ─► card rows ─► end ─► request + tour
   nil: no team (owner picked none)   → card is "Michael is clocking in" then the empty office card, no tour step for a team
   empty: member with no first task   → counts as handed out once started (Oscar style)
   stale: relaunch before done        → milestones read real state; done ones show checked at once
   dup: reload / StrictMode           → main writes firstDay.narrationSent BEFORE the send: at most once (O5)
```

**Async ordering.** Invariant: the opening never ends while the starter team is being started.

```
op: Michael ready render     op: startBusinessTeam        state: opening
---------------------------  ---------------------------  ----------------
setGodStatus('ready')                                     opening (team = Michael only)
render: nextOpening  ───────────────────────────────────► over   ← TODAY (violates)

FIX: set teamStarting = true BEFORE addAgent(god) / setGodStatus('ready')
setTeamStarting(true)                                     opening, held
setGodStatus('ready')
render: nextOpening (held by teamStarting)                opening
                             spawn, addAgent(pam) …
                             finally: setTeamStarting(false)
render: nextOpening (pam clocking in) ──────────────────► opening until in
```

While the hold is on, the card renders the "Team clocking in" row even before any member is on
the floor (`TeamClockingIn.tsx:85` returns null today when nobody is out; O4). The same start,
with the same hold, also runs on the branch where Michael is already live after a reload and
the team has not started yet (`useHive.ts:576-583` returns early today; O3); `teamMemberStart`
keeps it from starting a member twice.
The hold is cleared in a `finally`, so a throw in the chain can never keep the opening open;
the 70 s lock limit stays the backstop. Regression proof: a test that renders between
`setGodStatus('ready')` and the first `addAgent` and asserts the opening is still `opening`.

| INTERACTION | EDGE CASE | HANDLED? | HOW |
|---|---|---|---|
| Owner types to Michael during setup | message box stays usable (R1 to R5) | Y | unchanged |
| Owner quits mid setup | relaunch | Y | real state; tour until done or skipped |
| Owner switches business mid setup | other office | Y | flag per office |
| Ask me opens mid tour | column appears | Y | tour step anchors to the column, else the Needs you pill |
| Window narrow | card plus bubble | Y | card min(300, stage less 32); bubble flips side |
| Restore team later the same day | not a first launch | Y | setup mode only while the first day flag is unset |

R3, when the card ends, is a behavior choice: below.

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| R3 owner (Section 4) | When the setup card ends and the tour starts; measured: hand out at +30 s, first ask at +83 s | Card ends when everyone is in (when it shows at all) | A: every first task handed out, cap 90 s after everyone is in. B: first ask for the owner, cap 2 min. C: everyone in | approved | Owner, D4, 2026-12-06: A. Ends when every first task card has left To do, or 90 s after everyone is in, with "All set" for 2 s; then the tour starts. |

## Answered decision D4 (R3)

Answer: A, work handed out (owner, 2026-12-06).

### Question as asked
Commitment comparison:

```text
Commitment                         | Source/approval | Current  | A                    | B                     | C
Card shows team clocking in        | R1 approved     | broken   | yes                  | yes                   | yes
Card shows work handed out         | R1 approved     | no       | yes                  | yes                   | no
Card waits for the first ask       | pending         | no       | no                   | yes                   | no
Typical card length (measured run) | pending         | n/a      | about 35 s           | about 85 s            | about 10 s
Cap                                | pending         | 70 s lock| 90 s after all in    | 2 min                 | 60 s clock in cap
Coverage score                     | 0D              | n/a      | 9/10                 | 8/10                  | 5/10
```

Question: D4 — R3: When should the setup card end and the tour start? Project: Don't Be Michael, first launch. ELI10: in the measured Baniya launch, Michael handed out first tasks at about 30 seconds and Pam needed your answer at about 80 seconds. The card can end once work is handed out, wait for that first question, or end as soon as everyone is in. Stakes: too short and the card skips the part that proves the office works; too long and you watch a card instead of your office. Recommendation: A because it shows the proof (work handed out) in about half a minute, and the tour's Ask me step still points you to where questions arrive. Coverage scored: A 9/10, B 8/10, C 5/10.
Header: Card ends
A) Work handed out (recommended)
Ends when every first task card has left To do, or 90 s after everyone is in, with "All set" for 2 s; then the tour starts. M effort, low risk. ✅ Shows the proof in about 35 s ✅ Never waits on a pack that asks nothing ❌ The first question may land after the tour.
B) First question for you
Waits until the first Ask me card for you arrives (about 80 s measured), or 2 min, and ends on "Pam needs one answer". M effort, medium risk. ✅ Ends on a real action ✅ Tour starts at Ask me ❌ Some packs ask nothing at once, so it often hits the 2 min cap.
C) Everyone is in
Ends like today's opening, once every engine started; the tour starts at once. S effort, low risk. ✅ Shortest ✅ Least new state ❌ Drops the work handed out step you picked in D1.

## Section 5: Code quality

- Keep `nextOpening` for clocking in only; add the setup phase as its own pure step function in
  `shell/firstDay.ts` (`firstDayPhase(input, now)`), so neither grows past five branches.
- One card frame: `OpeningCard` takes a list of rows (done, active, amber) instead of a second
  card component. `TeamClockingIn` decides which rows; no duplicated count or names logic
  (`namesShown`, `stillOut` reused).
- The "team starting" hold mirrors `restoring` (`restoreInFlight()`), set and cleared in one
  place (`startBusinessTeam`, with `finally`).
- Replace the three silent `.catch(() => undefined)` in the first launch chain with warns that
  name the member and step (Section 2).

## Section 6: Tests

```
NEW THING                         | TYPE        | HAPPY                          | FAILURE                         | EDGE
----------------------------------|-------------|--------------------------------|---------------------------------|------------------------------
teamStarting hold (race)          | unit        | opening stays open until the   | chain throws: finally clears    | render between ready and the
                                  |             | first member is added          | the hold, opening can end       | first addAgent (the bug)
firstDayPhase milestones          | unit        | in → handed out → all set      | member failed: amber row        | no first task cards; nil team;
                                  |             |                                | cap 90 s: amber, ends           | relaunch with done steps
first launch detection            | unit        | firstDay.started, not done →   | flag write fails: shows again   | existing office with no flag
                                  |             | setup mode                     |                                 | (team or no team) never shows it
reload with Michael live          | unit        | team starts under the hold     | start throws: hold cleared      | member already live: not twice
handed out signal                 | unit        | expected first-<id> cards all  | create failed: amber, excluded  | pack with no first tasks; card
                                  |             | left todo                      |                                 | todo→blocked counts as handed
firstDayRequest (main)            | integration | one inbox request to Michael   | inbox write fails: flag unset   | called twice, reload: one
                                  |             | with the roster                |                                 | request
OpeningCard rows + tour           | electron    | rows render, tour 3 steps,     | Ask me opens mid tour           | Skip, Esc, reduced motion,
                                  |             | Skip ends it, flag set         |                                 | narrow window, screen reader
```

Assertion notes: the race test asserts `opening.kind === 'opening'` at the exact render that
fails today (rejects `over`); `no_claim`: real engine start timing (store driven, no engines).
The existing-office test asserts setup mode is never entered without `firstDay.started`;
`no_claim=none beyond protects`. The main test asserts one inbox message across two calls and
a reload (narrationSent written first); `no_claim`: that Michael then writes a good narration (model output, untested).

2am Friday test: a fresh Demo macOS user, full setup, first launch watched end to end
(owner's demo path). Hostile QA: kill a member's engine during setup; switch business mid
setup. Chaos: quit at each milestone and relaunch.

## Section 7: Performance

- Milestones recompute on the card's existing 500 ms tick from in memory stores: negligible.
- One extra Michael turn for the narration: measured first turns cost about $0.36 to $0.54
  on Opus (`telemetry_events` cost rows, Baniya). Once per office.
- No new polling, files or IPC on the hot path.

No issues found beyond the noted turn cost.

## Section 8: Observability

- Today the opening's end is only a `console.log` (`TeamClockingIn.tsx:75`) and no telemetry
  kind exists for launch (`telemetryStore.ts:18-43`), so "the first minute improved" cannot be
  measured.
- Decided (small mechanic, Prime Directive 5, local only per TELEMETRY.md): one telemetry kind
  `first-day` with `{ step, ms }` for michael-in, team-in, handed-out, card-end (reason:
  done or cap), tour (done or skipped), narration-sent. Same local store; nothing leaves the
  machine beyond the existing telemetry rules.
- Runbook: an owner report of "nothing happened" → read `first-day` rows for that office.

## Section 9: Deployment and rollout

- Ships in the next release on the running branch; no migration.
- **First launch detection must not catch existing offices** (corrected after O1, O2): setup
  writes `firstDay: { started: true }` in the same `updateConfig` that sets `onboardingComplete`
  (`OnboardingWizard.tsx:497-543`). Setup mode runs only when `firstDay.started && !firstDay.done`.
  Existing offices never had the flag: never. A quit before done resumes on the next launch
  with real state. `businessTeamStarted` is not the predicate (it is never set for a no team or
  Research only office, `useHive.ts:314`).
- Old build reading the new flag: ignored. Rollback: revert; nothing to undo on disk.
- Post ship check: one fresh setup on the Demo macOS user; one existing office launch (no card).
- Windows ships untested per the owner's rule; the tour uses the same DOM as the floor.

## Section 10: Long term trajectory

- Debt: DESIGN.md 7.24 and 8.12 need the setup mode and tour; FEATURES.md entry.
- Reversibility 4/5: one flag and one telemetry kind; the tour is self contained.
- Path: the 12 month ideal (every launch says what the office is doing) can reuse the row list
  card for any launch later; not built now.

## Section 11: Design and UX

**What the owner sees first, second, third:** the setup card over Michael's office (what is
happening now), the floor lighting up desk by desk (who), then the tour (where to look) and
Michael's own message in the dock (what he did and needs).

```
setup done ─► floor + card "Setting up your office"
                 ● Michael is clocking in
              ─► ✓ Michael is in · ● Team clocking in 1 of 2 · Still coming: Oscar
              ─► ✓ Team is in · ✓ 3 schedules set · ● Michael is handing out first tasks
              ─► ✓ First tasks handed out ─► "All set" (green, 2 s)
              ─► tour (R4) ─► office, Michael's message in the dock, first ask when it comes
failure rows: amber "Oscar didn't start." Try again · "Michael didn't start." Start again
cap: amber "Michael is still handing out work." then ends
```

| FEATURE | LOADING | EMPTY | ERROR | SUCCESS | PARTIAL |
|---|---|---|---|---|---|
| Setup card | active row pulses | no team: Michael row only, then empty office card | amber rows with one action | All set, green | amber cap line, ends |
| Tour | after All set | no team: skips the team step | anchor missing: next step | done or skipped, flag set | quit mid tour: shows again |
| Narration | Michael's turn | none | request failed: none (sent at most once, `narrationSent` first) | his Report card on Needs you (R8) | n/a |

Copy rules: short rows, no dashes, explanations behind an InfoTip; the card keeps the 7.24
frame (indigo while working, green done, amber needs a look). Screen reader: phase start and
end once each. Reduced motion: no pulse, no glide.

The design review (2026-12-07, below) supersedes this section's storyboard and copy where they
differ: final copy (R10), tour order (R9), Michael's note as a Report card (R8), the pill (R7).

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| R4 owner (Section 11) | How the tour behaves; short UI rule; launch lock rules R1 to R5 | No tour | A: 3 anchored bubbles, floor usable, Next and Skip, once per office. B: modal walkthrough dimming the floor. C: one card with three lines, no anchors | approved | Owner, D5, 2026-12-06: A. Three bubbles anchored to the team, Ask me and the message box, one at a time with Next and Skip; floor usable; once per office. |

## Answered decision D5 (R4)

Answer: A, three bubbles (owner, 2026-12-06).

### Question as asked
Commitment comparison:

```text
Commitment                     | Source/approval | Current | A                         | B                    | C
Points at real places          | R1 approved     | none    | team, Ask me, message box | same, dimmed floor   | no, text only
Floor usable during the tour   | pending         | n/a     | yes                       | no                   | yes
Steps                          | pending         | n/a     | 3, Next and Skip          | 3, Next and Skip     | 1 card, Got it
Shown                          | pending         | n/a     | once per office           | once per office      | once per office
Coverage score                 | 0D              | n/a     | 9/10                      | 8/10                 | 6/10
```

Question: D5 — R4: How should the first day tour behave? Project: Don't Be Michael, first launch. ELI10: after "All set", the tour shows a new owner three places: your team on the floor, Ask me (where the office needs you), and the Talk to Michael box. It can be small bubbles you can ignore, a dimmed step by step walkthrough, or one card of text. Stakes: the tour is the last thing between setup and the owner using the office, so it must teach without getting in the way. Recommendation: A because bubbles point at the real places while the office keeps working underneath, fit the short UI rule, and Skip ends them in one click. Coverage scored: A 9/10, B 8/10, C 6/10.
Header: Tour
A) Three bubbles (recommended)
Three small bubbles anchored to the team, Ask me and the message box, one at a time with Next and Skip; the floor stays usable; once per office. M effort, low risk. ✅ Points at the real places ✅ Never blocks the office ❌ Easy to skip without reading.
B) Dimmed walkthrough
The same three steps with the rest of the window dimmed until Next or Skip. M effort, medium risk. ✅ Hard to miss ✅ Clear order ❌ Blocks the floor right after the launch lock already did.
C) One welcome card
One card with three short lines (your team, Ask me, Talk to Michael) and Got it, no pointing. S effort, low risk. ✅ Smallest ✅ Calm ❌ Does not show where things are.

## Outside voice (DeepSeek V4 Pro via Codex, read-only, 2026-12-06)

One pass (`codex exec -p deepseek-review -s read-only`), owner rule: adversarial only. Verdict:
FINDINGS. Each finding was checked against the code by Claude; all hold.

| ID | Sev | Finding | Checked | Disposition |
|---|---|---|---|---|
| O1 | High | `businessTeamStarted` is never set for a no team or Research only office (`useHive.ts:314` returns before `:413`), so it cannot be the first launch predicate | confirmed | Plan corrected: setup writes `firstDay.started` with `onboardingComplete` (Section 9) |
| O2 | High | The flag model lacked "started but not done", so a quit mid setup could not resume | confirmed | Same fix: `firstDay {started, narrationSent, done}` |
| O3 | High | Reload with Michael already live returns early (`useHive.ts:576-583`) and never starts the team | confirmed (existing gap) | Plan corrected: the same start, under the hold, on that branch |
| O4 | High | `TeamClockingIn` renders nothing while nobody is out (`TeamClockingIn.tsx:85`), so the held opening is invisible at the race point | confirmed | Plan corrected: the card renders the team row while the hold is on |
| O5 | Medium | `hive.send` does not dedupe (`hive.ts:3593`); "flag after send" can double fire | confirmed | Plan corrected: `narrationSent` written before the send, at most once |
| O6 | Medium | "Card left To do" passes vacuously for a card that failed to create | confirmed | Plan corrected: expected ids from the pack; failed create is an amber row |
| O7 | Low | Citations off by one (`clockingIn.ts:108`, `TeamClockingIn.tsx:63`) | confirmed | Corrected |

All seven are implementation corrections inside the approved behavior (R1 to R4); no approved
behavior changed, so none reopened a decision (owner rule 2026-10-27: reviews decide small
mechanics). Cross model: Claude's review found the race and the swallowed errors; the outside
pass added O1 to O3, O5, O6, which Claude missed.

## NOT in scope

- Changing the first minute of later launches (12 month ideal; not asked). Reason: D1 is first
  launch only.
- Replaying the tour from Settings. Reason: HOLD, no additions.
- Speeding up engine start or Michael's first turn. Reason: measured start is already about
  30 s to work handed out; the gap was visibility.

## What already exists

See 0B. Reused: the opening card frame and its state, the launch lock, `engineStarted`,
`MichaelBooting`, first task cards, `businessTeamRetry`, the launch standup inbox path, the Ask
me column, the dock.

## Dream state delta

After this plan the first launch tells the owner what is happening at every step and ends on
where to look. Later launches still use the plain opening; the 12 month ideal (every launch
reads at a glance) can reuse the row list card.

## Failure modes registry

```
CODEPATH               | FAILURE MODE                  | RESCUED? | TEST? | USER SEES?                         | LOGGED?
-----------------------|-------------------------------|----------|-------|------------------------------------|--------
opening (race)         | ends before the team          | Y (hold) | Y     | card stays, team row               | Y
member start           | engine does not start         | Y        | Y     | amber row, Try again               | Y
schedule seed          | not seeded                    | Y        | Y     | "2 of 3 schedules set."            | Y
first task create      | not created                   | Y        | Y     | amber row, not counted             | Y
Michael start          | fails                         | Y        | Y     | "Michael didn't start." Start again| Y
hand out               | Michael never hands out       | Y (cap)  | Y     | amber line at 90 s, card ends      | Y
reload, Michael live   | team never started            | Y        | Y     | team row, then members             | Y
narration request      | send fails / double fire      | Y        | Y     | none, or once                      | Y
tour anchor            | element missing               | Y        | Y     | next step                          | Y
first day flag         | write fails                   | Y        | Y     | tour once more at worst            | Y
```

0 CRITICAL GAPS.

## Stale diagram audit

`branding/DESIGN.md` 7.24 (text spec, no ASCII) and `docs/designs/clocking-in-clarity.md`
(architecture and lock state diagrams): still accurate for later launches; 7.24 needs the setup
mode and tour added at build. 1 doc to update, 0 diagrams wrong.

## Implementation Tasks
Synthesized from this review's findings. Each task derives from a specific
finding above. Run with Claude Code or Codex; checkbox as you ship.

- [ ] **T1 (P1, human: ~3h / CC: ~10min)** — opening — Hold the opening while the starter team starts, and show the team row while held
  - Surfaced by: 0A item 1; Section 4 async ordering; O4
  - Files: src/renderer/src/shell/clockingIn.ts, src/renderer/src/hooks/useHive.ts, src/renderer/src/components/TeamClockingIn.tsx, src/renderer/src/store/store.ts
  - Verify: test/clocking-in.test.cjs case rendering between setGodStatus('ready') and the first addAgent asserts opening stays `opening`
- [ ] **T2 (P1, human: ~2h / CC: ~10min)** — first day flag — Write `firstDay.started` at setup finish; gate setup mode on `started && !done`
  - Surfaced by: Section 9; O1, O2
  - Files: src/main/config.ts, src/renderer/src/components/OnboardingWizard.tsx, src/renderer/src/shell/firstDay.ts
  - Verify: unit test: an existing office with no flag (team and no team) never enters setup mode; a relaunch mid setup resumes
- [ ] **T3 (P1, human: ~2h / CC: ~10min)** — team start — Start the team under the hold when Michael is already live after a reload
  - Surfaced by: O3
  - Files: src/renderer/src/hooks/useHive.ts
  - Verify: unit test: live Michael plus `businessTeamStarted` false starts the team once; a member already live is not started twice
- [ ] **T4 (P1, human: ~6h / CC: ~20min)** — setup card — Milestone rows (Michael in, team in, schedules set, first tasks handed out, All set) with amber failure rows and the 90 s cap
  - Surfaced by: R1, R3; Section 2; O6
  - Files: src/renderer/src/shell/firstDay.ts, src/renderer/src/components/OpeningCard.tsx, src/renderer/src/components/TeamClockingIn.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: unit tests for firstDayPhase (expected first-<id> cards, failed create, cap, no team); test/office-opening-card.test.cjs renders the rows
- [ ] **T5 (P1, human: ~2h / CC: ~10min)** — swallowed errors — Replace the silent catches in the first launch chain with warns; show failures on the card
  - Surfaced by: Section 2 (`useHive.ts:376, 406, 410, 654`); Michael failed start card (`App.tsx:495`)
  - Files: src/renderer/src/hooks/useHive.ts, src/renderer/src/App.tsx
  - Verify: unit test: a failed seed and a failed first task show amber rows; Michael failed shows Start again, not the empty office card
- [ ] **T6 (P1, human: ~3h / CC: ~10min)** — narration — `firstDayRequest`: one inbox request to Michael when the card ends; `narrationSent` written before the send
  - Surfaced by: R2; O5
  - Files: src/main/index.ts, src/preload/index.ts, src/main/config.ts
  - Verify: integration test: two calls and a reload produce one inbox message
- [ ] **T7 (P1, human: ~6h / CC: ~20min)** — tour — FirstDayTour: three anchored bubbles (team, Ask me or the Needs you pill, message box), Next and Skip, floor usable, sets `firstDay.done`
  - Surfaced by: R4; Section 11
  - Files: src/renderer/src/components/FirstDayTour.tsx, src/renderer/src/App.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: electron test: three steps, Skip and Esc end it, anchor missing skips, reduced motion, screen reader once per phase
- [ ] **T8 (P2, human: ~1h / CC: ~5min)** — telemetry — `first-day` kind with step and ms for each milestone, card end reason, tour outcome, narration sent
  - Surfaced by: Section 8
  - Files: src/main/telemetryStore.ts, src/renderer/src/shell/firstDay.ts
  - Verify: unit test writes and reads the rows; a fresh Demo user launch shows them in harness.db
- [ ] **T9 (P2, human: ~1h / CC: ~5min)** — docs — DESIGN.md 7.24 setup mode and tour; FEATURES.md; CHANGELOG Unreleased
  - Surfaced by: Section 10
  - Files: branding/DESIGN.md, docs/FEATURES.md, CHANGELOG.md
  - Verify: read through; no dashes in copy
- [ ] **T10 (P1, human: ~1h / CC: ~15min)** — check — Fresh setup on the Demo macOS user watched end to end; an existing office launch shows no setup card
  - Surfaced by: Section 6 (2am test); Section 9
  - Files: none
  - Verify: screenshots of each milestone, the tour and Michael's dock message; harness.db first-day rows

Effort assumption: feature work about 30x, tests about 50x (human vs CC).

## Approval readiness

Approval readiness: PASS. R1 D1 (C), R2 D3 (A), R3 D4 (A), R4 D5 (A); mode by the owner's
answer (HOLD SCOPE). O1 to O7 are corrections inside those approvals. Tasks T1 to T10 apply only
those answers plus required tests, rescue and observability.

## Completion Summary

```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | HOLD SCOPE                                  |
  | System Audit         | opening race on first launch; work starts   |
  |                      | at +30 s but is invisible; 4 silent catches |
  | Step 0               | HOLD; R1 = C (card + narration + tour)      |
  | Section 1  (Arch)    | 2 issues found (race, narration author R2)  |
  | Section 2  (Errors)  | 8 error paths mapped, 4 GAPS (all rescued)  |
  | Section 3  (Security)| 1 issue found, 0 High severity              |
  | Section 4  (Data/UX) | 6 edge cases mapped, 0 unhandled; R3        |
  | Section 5  (Quality) | 3 issues found                              |
  | Section 6  (Tests)   | Diagram produced, 7 gaps (all now tasks)    |
  | Section 7  (Perf)    | 0 issues found (one Michael turn noted)     |
  | Section 8  (Observ)  | 1 gap found (no launch telemetry)           |
  | Section 9  (Deploy)  | 2 risks flagged (existing offices, Windows) |
  | Section 10 (Future)  | Reversibility: 4/5, debt items: 2           |
  | Section 11 (Design)  | 1 issue (tour, R4)                          |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (3 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 8 rows, 0 CRITICAL GAPS                     |
  | Failure modes        | 10 total, 0 CRITICAL GAPS                   |
  | TODOS.md updates     | 0 items proposed                            |
  | Scope proposals      | 0 proposed, 0 accepted (HOLD)               |
  | CEO plan             | skipped by mode                             |
  | Outside voice        | codex (deepseek-v4-pro) completed, 7 found  |
  | Lake Score           | N/A (no question offered a 10/10 option)    |
  | Diagrams produced    | 6 (architecture, data flow, ordering, error,|
  |                      | user flow, dream state)                     |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows (PLAN_REALITY complete), 2 unverif.|
  +====================================================================+
```

Lake Score: no scored question offered a 10/10 option, so N/A. Every pick was the highest
scored option (D1 C 9/10, D3 A 9/10, D4 A 9/10, D5 A 9/10); the mode question is unscored.

### Unresolved Decisions

None.

# Eng review (2026-12-06)

Target: this plan (named by the owner). Report file: this file. Scope fixed by the CEO review:
R1 C, R2 A, R3 A, R4 A (owner answers D1, D3, D4, D5) and HOLD SCOPE.

## Eng Scope Challenge

**Complexity.** About 16 changed files (estimate) and 2 new modules (`shell/firstDay.ts`,
`FirstDayTour.tsx`): the gate trips. No feature cuts proposed: every piece is the owner's D1 pick.
Structure: the owner's standing rule (no file or module layout questions, 2026-10-27) decides it;
recommended arrangement kept, with one change from Section 1 (E3): main owns the first day
record behind one IPC. Scope record: feature answers: D1, D3, D4, D5 (CEO); structure: original
arrangement with E3, decided under the owner's rule; accepted scope: CEO tasks T1 to T10 plus the
fixes below; pending remedies: none. **Scope accepted as is.**

**Search check.** [Layer 1] the tour anchors to DOM rects: the stage is SVG in the DOM
(`StudioStage.tsx:429`), so `getBoundingClientRect` on a pod works; no tour library.
[Layer 1] at most once delivery: write the sentinel before the side effect.

**TODOS cross reference.** TODOS.md:256 (first launch after an update can hold the main thread
while every agent starts) touches the same minute; not blocking, not in scope.

**Retrospective.** The opening's end rules were patched three times (`6c2852c0` the card,
`074c4f50` no team flash, `d0cb7531` clearer launch). Each fix added an input to `nextOpening`.
Watch: the hold is the fourth; keep it a named input with its own test, not a special case.

Findings:

- [CRITICAL] (confidence: 9/10) `src/main/officeKeys.ts:14-18` — `firstDay` is a per office
  setting but the plan names only `config.ts`. `BUSINESS_KEYS` lists `onboardingComplete`,
  `businessTeamStarted`, `businessTeamRetry`; a key missing from it is saved install wide, so a
  second business would read the first one's `done` and never see its own first day. Fix: add
  `firstDay` to `BUSINESS_KEYS` with a test that two offices keep separate values. Decided: the
  CEO approved "per office" (Section 1), this is its required implementation.
- [CRITICAL] (confidence: 9/10) `test/office-opening-card.test.cjs:94` — "an office with no team
  ends quietly once Michael is in" is an approved contract. The hold must be set only when
  `startBusinessTeam` will add a member (a team and either a first run or a retry list), never
  for a no team office, or that office's opening would wait for nobody. Regression contract
  carried forward unchanged: that test stays as is.
- [INFORMATIONAL] (confidence: 8/10) `src/renderer/src/shell/useNeedsYou.ts:19, 227-232` — card
  status reaches the renderer through the Needs you poll (`POLL_MS = 5000`), not the zustand
  store. Handed out shows up to 5 s late. Reuse that snapshot; no new poll.

Dispositions: E1 BUSINESS_KEYS accepted (required by CEO R1 "per office"); E2 no team contract
carried forward; E-poll accepted as is.

## Eng Section 1: Architecture

**Two shapes.**

```
Shape 1 (plan): renderer derives milestones; renderer writes firstDay.started (setup) and
                firstDay.done (tour); main writes narrationSent and sends; telemetry from both.
Shape 2 (picked): renderer derives milestones (it alone sees clocking in) and reports steps;
                main owns the first day record:
  recordFirstDayStep(step: 'michael-in'|'team-in'|'handed-out'|'card-end'|'tour-done'|'tour-skipped',
                     detail?: { reason?: 'done'|'cap' }): { ok: boolean }
  main: writes firstDay {started, steps, narrationSent, done} in office settings, one telemetry
        row per step, sends Michael the request once at 'card-end'. Setup's finish writes
        started through the same main function.
```

Shape 2 hides the flag format, the telemetry rows and the once only send behind one call; shape
1 splits ownership of `firstDay` across renderer and main (red flag 5) and needs three surfaces.
Picked shape 2 (E3; arrangement, decided under the owner's rule; behavior unchanged).

Red flags on shape 2: hand synced list (BUSINESS_KEYS, E1, fixed with a test); two ways to do
one task (OpeningCard gets `rows` beside `line` and `progress`): kept, because later launches keep
today's card (HOLD); the rows path is only for setup mode, documented in the component. No other
flags.

```
renderer                                   main
startBusinessTeam ─ hold ─► opening        recordFirstDayStep(step)
firstDayPhase(agents, needsYou.tasks, ─►       ├─ office settings firstDay (BUSINESS_KEYS)
  retry, firstDay) → rows → OpeningCard        ├─ telemetry 'first-day' row
  'card-end' ───────────── IPC ──────────►    └─ at 'card-end': narrationSent=true, then
FirstDayTour ── 'tour-done'/'tour-skipped' ►      hive.send to Michael from 'system'
```

- **Request sender.** Send the narration request from `system` (as the app's own notice), not
  `human`: `hiveFirstTask` sends as `human` because the owner hired; here the owner said
  nothing (`hive.ts:3586`, `byOwner`). Michael answers the owner, so it lands in the dock.
- **Two windows.** `multiWindow` exists in config; two renderers may both report `card-end`.
  Main's write before send keeps it once (O5).
- **Failure per path.** IPC fails: renderer warns, card still ends, tour still shows; narration
  absent. Office settings write fails: main returns ok false, warns, sends nothing (at most once
  wins over at least once).
- **Worst case card length** [estimated]: Michael start (about 10 s measured) + 60 s clock in
  cap + 90 s hand out cap, about 160 s; the 70 s launch lock lifts before that by design.

Dispositions: E3 accepted (arrangement); E4 sender `system` decided (small mechanic).

## Eng Section 2: Code quality

- [INFORMATIONAL] (confidence: 8/10) `OpeningCard.tsx:19-37` — add one `rows` prop (label, state
  done, active or amber, optional action); do not fork the card.
- [INFORMATIONAL] (confidence: 8/10) `test/office-opening-card.test.cjs:156` — every new string
  goes under the same "every opening word exists, with no dash" test.
- [INFORMATIONAL] (confidence: 7/10) `useHive.ts:654` — the chain `rewriteTeamInstructions →
  removeLegacyFirstTasks → startBusinessTeam` swallows each error; replace with named warns
  (CEO T5). `firstDayPhase` must stay under five branches: milestones as a table of predicates.

Dispositions: all accepted as implementation detail of approved tasks.

## Eng Section 3: Tests

Framework: node test runner (`npm test` → `tools/run-tests.cjs`), `.cjs` tests, electron tests for
components.

```
CODE PATHS                                              USER FLOWS
[+] shell/clockingIn.ts nextOpening                     [+] First launch, full
  ├── [★★★ TESTED] settle, restore, cap, no team         ├── [GAP] Michael in → team → handed out → All set → tour
  │     test/office-opening-card.test.cjs:56-110         │       (electron, store driven)
  └── [GAP] teamStarting hold: open while held;          ├── [GAP] Member fails: amber row, Try again restarts it
        cleared in finally; no team never held           ├── [GAP] Michael fails: Start again, not empty office
[+] shell/firstDay.ts firstDayPhase (NEW)               └── [GAP] Quit mid setup, relaunch: real state, tour
  ├── [GAP] expected first-<id> cards; none in pack     [+] Existing office
  ├── [GAP] create failed → amber, excluded               └── [GAP] No firstDay flag: plain opening, no tour
  ├── [GAP] 90 s cap → amber, card-end reason cap       [+] Tour
  └── [GAP] relaunch with done steps                      ├── [GAP] Next x3, Skip, Esc
[+] useHive startBusinessTeam                             ├── [GAP] Anchor missing → next step
  ├── [GAP] hold set only with members to add             └── [GAP] Ask me opens mid tour
  └── [GAP] Michael live after reload → team starts     [+] Two offices
[+] main recordFirstDayStep (NEW)                         └── [GAP] separate firstDay per office
  ├── [GAP] card-end twice → one inbox message
  ├── [GAP] settings write fails → no send
  └── [GAP] telemetry row per step
[+] officeKeys BUSINESS_KEYS
  └── [GAP] firstDay per office

LLM: narration text is Michael's model output; no eval (owner rule: small mechanics); the
Demo user run checks it by eye (CEO T10).

COVERAGE: 1/20 paths tested (5%) | Code: 1/12 | Flows: 0/8 | GAPS: 19 (all planned below)
```

Tests to add (each passes the value bar):

| Test | File | Type | Value |
|---|---|---|---|
| hold keeps the opening open; finally clears it; no team never held | `test/office-opening-card.test.cjs` (extend) | unit | protects=opening stays open while the team starts; fails_when=hold missing or set for no team; why_new=no case adds members after Michael ready; seam=none; no_claim=real engine timing (store driven) |
| firstDayPhase table | `test/first-day.test.cjs` (new) | unit | protects=milestones from real state, amber on failure, cap; fails_when=a missing card passes as handed out; why_new=new module; seam=none; no_claim=none beyond protects |
| first launch only, per office | `test/first-day.test.cjs` + `test/office-settings.test.cjs` (extend) | unit | protects=existing offices never see setup mode; two offices keep separate flags; fails_when=firstDay left out of BUSINESS_KEYS; why_new=new key; seam=none; no_claim=none beyond protects |
| recordFirstDayStep once only | `test/first-day-main.test.cjs` (new) | integration | protects=one narration request per office; fails_when=send before the flag write; why_new=new IPC; seam=none; no_claim=Michael's reply quality (model output) |
| reload with Michael live starts the team once | `test/office-opening-card.test.cjs` (extend) | unit | protects=team starts after a reload; fails_when=live branch returns early; why_new=existing gap; seam=none; no_claim=real pty listing (mocked listPtys) |
| card rows and tour | `test/first-day-tour.electron.test.cjs` (new) | electron | protects=rows render, three steps, Skip and Esc, anchor fallback, screen reader once; fails_when=a step blocks the floor or repeats; why_new=new UI; seam=none; no_claim=visual polish (Demo run) |

Tests to retire: none. Regression contract: every existing test in
`test/office-opening-card.test.cjs` and `test/clocking-in.test.cjs` stays unchanged and green.

## Eng Section 4: Performance

- No queries or loops over data that grows. Milestones read about a dozen agents and their first
  task cards on the card's 500 ms tick; the task read is the existing 5 s poll.
- [INFORMATIONAL] (confidence: 7/10) `useHive.ts:350-411` — members start one at a time; for a
  12 member pack that is 12 sequential spawns before the last desk clocks in. Scale unknown, not
  measured on a large pack. Out of scope (CEO NOT in scope: speed); noted for the Demo run.

No blocking issues.

## Eng outside voice (DeepSeek V4 Pro via Codex, read-only, 2026-12-06)

Second pass this session, first of this review (owner rule: at most two per review). Verdict:
FINDINGS. Checked by Claude against the code:

| ID | Sev | Finding | Checked | Disposition |
|---|---|---|---|---|
| X1 | High | Shape 2's `recordFirstDayStep` has no `started` step; tasks still split ownership | confirmed (plan text) | Apply: add `started`; setup's finish calls the same main function; one task owns the record (ET1) |
| X2 | High | `firstDayPhase` inputs cannot compute the rows | confirmed (`App.tsx:493` passes no config to TeamClockingIn) | Apply: input = expected roster (businessTeam + Research), godStatus, agents, needsYou tasks, missions, startResult {failed, seeded, firstTaskFailed}, firstDay |
| X3 | High | Research only office: Research is added clocking in after Michael is ready (`research.ts:86`, `useHive.ts:314`) | confirmed | Apply: Research counts as a member to add in the hold and the expected roster |
| X4 | High | Try again has no trigger (`startBusinessTeam` is module private); live Michael branch ignores the retry list | confirmed (`useHive.ts:308, 576-583`) | Apply: export a retry action; live branch runs when `!businessTeamStarted || businessTeamRetry.length` |
| X5 | Medium | Who advances the opening reads two ways | confirmed (wording) | Apply: `nextOpening` (with the hold input) owns clocking in; `firstDayPhase` owns the rows after it |
| X6 | Medium | `MichaelBooting` and the setup card both show (`App.tsx:491`) | confirmed | Apply: setup mode renders only the setup card |
| X7 | Medium | Top bar "Opening 1 of 1" contradicts the card (`TopBar.tsx:226-227`) | confirmed | Apply: count from the expected roster in setup mode |
| X8 | Medium | Two window rationale is false: the second floor window is gone (`index.ts:3176`); the key only lingers in old config | confirmed | Corrected: dropped; once only still covered for reload and StrictMode |
| X9 | Medium | T5 breaks the source pin in `test/business-team-start.test.cjs:57` | confirmed | Apply: update that test with the catch change |
| X10 | Medium | "Left To do" can end early (a card blocked before hand off, an owner move); cards are created with no assignee (`firstTask.ts:61-69`) and Michael sets it at hand off (`hive.ts:441`) | confirmed | Changes R3's approved signal: R5 below |

X1 to X9 are implementation corrections inside R1 to R4; none changes what the owner sees
beyond what was approved (X6, X7 remove contradictions). X10 needs an answer.

## Decision ledger (eng)

### R5: What counts as "first tasks handed out"
Finding: X10, Medium, confidence 8/10, `src/shared/firstTask.ts:61-69`, `src/main/hive.ts:441`, reviewer DeepSeek V4 Pro, checked by Claude
Plan baseline: R3, owner D4 2026-12-06: "every first task card has left To do, or 90 s after everyone is in"
Runtime evidence: cards are created with status todo and no assignee; Michael's instructions say to set the assignee when he hands work off; in the Baniya launch Pam moved her card todo→doing 5 s after Michael's hand off message [measured: telemetry_events card-status]
Comparison grid:

```text
Choice                         | Current (R3)          | A                                   | B           | C                         | D
Signal                         | status left To do     | assignee set to that member         | left To do  | left To do until checked  | left To do, R5 open
False end: blocked before      | ends early            | no                                  | ends early  | ends early                | ends early
  hand off, or owner move      |                       |                                     |             |                           |
Missed: Michael hands off but  | no                    | possible; the 90 s cap still ends   | no          | no                        | no
  forgets the assignee         |                       | the card                            |             |                           |
90 s cap                       | kept                  | kept                                | kept        | kept                      | kept
Tests                          | phase table           | phase table + both cases            | phase table | none until checked        | phase table
```

Question D6:
D6 — R5: What should count as "first tasks handed out" on the setup card? Project: Don't Be Michael, first launch. ELI10: you approved ending the card when every first task card has left To do. The outside reviewer found a card can leave To do without anyone getting it (Michael parks it as blocked, or you drag it). Michael's own rules say he puts the member's name on a card when he hands it off, and new cards start with no name, so "has the member's name" is the truer sign. Stakes: a wrong signal ends the card saying "handed out" when nobody has the work. Recommendation: A because it reads the hand off itself instead of a side effect, and the 90 s cap still ends the card if Michael forgets the name. Note: options differ in kind, not coverage; no completeness score.
Header: Handed out
Options:
A) Use the assignee (recommended)
A first task counts as handed out when its card has that member as assignee, whatever its status; the 90 s cap stays. S effort (CC about 5 min), low risk. ✅ Matches the real hand off ✅ No early end from a parked card ❌ If Michael forgets the name, the card waits for the cap.
B) Keep left To do
Keep R3 as approved: any status other than To do counts. S effort, low risk. ✅ No change ✅ Never waits on a missing name ❌ Can say handed out when nobody has the work.
C) Investigate first
Check a few real first launches (status and assignee over time) before choosing; nothing changes now and R5 stays open. S effort, low risk. ✅ Decides on data ✅ No guess ❌ Blocks the build of T4 until checked.
D) Defer this change
Build with left To do now and keep R5 open as a known gap. S effort, medium risk. ✅ Build is not blocked ✅ Revisit later ❌ Ships the early end the reviewer found.

State: approved
Actual answer: A, "Use the assignee" (owner, D6, 2026-12-07)
Accepted scope: a first task counts as handed out when its card's assignee is that member, whatever its status; the 90 s cap after everyone is in stays; phase table tests cover both the assignee case and the forgotten assignee case (cap). Supersedes R3's "left To do" signal only; the rest of R3 (cap, All set for 2 s, then the tour) is unchanged.
History: R3 approved "left To do" (owner D4, CEO review); reopened by X10 with the code evidence above.

## Eng: NOT in scope

- Starting members in parallel to shorten clocking in (Section 4): speed is out of scope (CEO
  NOT in scope); noted for the Demo run on a large pack.
- TODOS.md:256 (main thread held on the first launch after an update): separate issue.
- A model eval of Michael's narration: by eye on the Demo run (CEO T10), owner rule on small
  mechanics.

## Eng: What already exists

Reused as is: `nextOpening` (one new input), `OpeningCard` (one new `rows` prop), `engineStarted`,
the Needs you task poll (`useNeedsYou.ts:19`), `hive.send`, `businessTeamRetry`,
`didNotStartNote`, office settings (`BUSINESS_KEYS`), the telemetry store. New: `shell/firstDay.ts`,
`FirstDayTour.tsx`, main's `recordFirstDayStep`.

## Eng: Failure modes (additions to the CEO registry)

```
CODEPATH                    | FAILURE MODE                          | TEST? | ERROR HANDLING            | USER SEES
----------------------------|---------------------------------------|-------|---------------------------|---------------------------
firstDay key                | saved install wide (not BUSINESS_KEYS)| Y     | n/a (prevented by test)   | n/a
hold                        | set for a no team office              | Y     | predicate + test          | quiet end as today
hold                        | Research only office not held         | Y     | Research in roster        | card covers Research
retry                       | Try again with no trigger             | Y     | exported retry action     | member restarts
setup mode                  | MichaelBooting and card both show     | Y     | one card in setup mode    | one card
top bar                     | count disagrees with the card         | Y     | expected roster count     | same count
handed out                  | card ends with nobody assigned        | Y     | assignee signal (R5)      | ends only on real hand off
recordFirstDayStep          | settings write fails                  | Y     | ok false, no send, warn   | no narration
```

0 critical gaps (every row has a test and a handler; none is silent).

## Eng: Worktree parallelization

| Step | Modules touched | Depends on |
|------|----------------|------------|
| Main first day record (ET1, ET2, T8) | src/main, src/preload | — |
| Opening hold and team start (T1, T3, ET4, ET5) | src/renderer/src/shell, src/renderer/src/hooks | — |
| Setup card rows (T4, ET3, ET6, ET7) | src/renderer/src/shell, src/renderer/src/components | opening hold; main record (IPC shape) |
| Tour (T7) | src/renderer/src/components | setup card (card-end) |
| Docs and checks (T9, T10) | branding, docs, CHANGELOG | all |

Lane A: main record. Lane B: opening hold → setup card → tour (shared `shell/`, sequential).
Execution order: launch A + B together (B codes against the agreed `recordFirstDayStep`
signature in Section 1); merge both; then T9 and T10. Conflict flags: `useHive.ts` and
`shell/firstDay.ts` are lane B only; `src/preload/index.ts` lane A only. On this repo's one
running branch rule, both lanes commit to the same branch in order.

## Eng: Implementation Tasks
Synthesized from this review's findings. Each task derives from a specific
finding above. Run with Claude Code or Codex; checkbox as you ship. These add to or amend the
CEO tasks T1 to T10 above; the CEO list stays the base.

- [ ] **ET1 (P1, human: ~3h / CC: ~15min)** — main — `recordFirstDayStep(step)` owns the first day record: started (called by setup's finish), steps, telemetry row, narrationSent before the send at card-end, done; replaces CEO T6's separate request and T2's renderer write
  - Surfaced by: Eng Section 1 shape 2; X1; O5
  - Files: src/main/index.ts, src/main/config.ts, src/preload/index.ts, src/renderer/src/components/OnboardingWizard.tsx
  - Verify: test/first-day-main.test.cjs: card-end twice gives one inbox message from system; a failed settings write sends nothing; one telemetry row per step
- [ ] **ET2 (P1, human: ~1h / CC: ~5min)** — office keys — Add `firstDay` to BUSINESS_KEYS
  - Surfaced by: Eng Scope Challenge E1 (`officeKeys.ts:14-18`)
  - Files: src/main/officeKeys.ts, test/office-settings.test.cjs
  - Verify: two offices keep separate firstDay values
- [ ] **ET3 (P1, human: ~2h / CC: ~10min)** — firstDay inputs — Define `firstDayPhase` input: expected roster (businessTeam plus Research), godStatus, agents, needsYou tasks, missions, start result (failed, seeded, firstTaskFailed), firstDay; handed out = assignee is the member (R5)
  - Surfaced by: X2; R5 (owner D6)
  - Files: src/renderer/src/shell/firstDay.ts, src/renderer/src/hooks/useHive.ts, src/renderer/src/App.tsx
  - Verify: test/first-day.test.cjs table: assignee set ends; parked blocked card with no assignee does not; forgotten assignee ends at the 90 s cap; no first task in pack; create failed is amber
- [ ] **ET4 (P1, human: ~1h / CC: ~5min)** — hold — Hold only when members (or Research) will be added; no team office keeps its quiet end
  - Surfaced by: E2 (`test/office-opening-card.test.cjs:94`); X3
  - Files: src/renderer/src/hooks/useHive.ts, src/renderer/src/shell/clockingIn.ts
  - Verify: existing test at :94 unchanged and green; new cases for Research only and pack team
- [ ] **ET5 (P1, human: ~2h / CC: ~10min)** — retry — Export a retry action for Try again; live Michael branch starts the team when `!businessTeamStarted || businessTeamRetry.length`
  - Surfaced by: X4; O3
  - Files: src/renderer/src/hooks/useHive.ts, src/renderer/src/components/TeamClockingIn.tsx
  - Verify: unit: Try again restarts only failed members; reload with Michael live starts the team once
- [ ] **ET6 (P1, human: ~1h / CC: ~5min)** — one card — Setup mode renders only the setup card (no MichaelBooting) and the top bar counts from the expected roster
  - Surfaced by: X6 (`App.tsx:491`), X7 (`TopBar.tsx:226-227`)
  - Files: src/renderer/src/App.tsx, src/renderer/src/shell/TopBar.tsx
  - Verify: test/office-opening-card.test.cjs: in setup mode one card and "Opening 1 of 2" both
- [ ] **ET7 (P1, human: ~30min / CC: ~5min)** — pinned test — Update `test/business-team-start.test.cjs:57` with the catch change (CEO T5)
  - Surfaced by: X9
  - Files: test/business-team-start.test.cjs
  - Verify: npm test green

Effort assumption: features about 30x, tests about 50x (human vs CC). CEO T2's renderer flag
write and T6's separate IPC are replaced by ET1.

## Eng: Approval readiness

Approval readiness: PASS. R1 D1, R2 D3, R3 D4 (signal amended by R5), R4 D5 from the CEO
review; R5 D6 (A) here. E1, E2, X1 to X9 are required implementation or proof of those
approvals (E2 carries an existing contract unchanged); E3, E4 decided under the owner's rule on
arrangement and small mechanics. Unresolved: none.

## Eng: Completion summary

- Step 0: Scope Challenge — scope accepted as is
- Reality rows: 7/7 applicable rows emitted (PLAN_REALITY complete, CEO run), 2 unverified premises
- Architecture Review: 2 issues found (ownership shape, request sender)
- Code Quality Review: 3 issues found
- Test Review: diagram produced, 19 gaps identified (all planned)
- Performance Review: 1 issue found (sequential starts, out of scope)
- NOT in scope: written
- What already exists: written
- TODOS.md updates: 0 items proposed to user
- Failure modes: 0 critical gaps flagged
- Unresolved decisions: 0 in this review
- Outside voice: codex (deepseek-v4-pro), completed, 10 findings (4 High, 6 Medium), 9 applied as corrections, 1 decided by the owner (R5)
- Parallelization: 2 lanes, 2 parallel / 0 sequential at start, then docs and checks
- Lake Score: N/A (D6 differs in kind; no completeness score)

QA test plan: ~/.gstack/projects/agentvivekkumar-dontbemichael/moblizeit-mit-office-startup-ux-0ac86f-eng-review-test-plan-20261206-233129.md

# Design review (2026-12-07)

Target: this plan (named by the owner). Scope fixed by the CEO and eng reviews (R1 to R5, HOLD
SCOPE). Focus: all 7 passes (owner, D7). DESIGN.md: `branding/DESIGN.md`, every decision
calibrated against it (§2, §7.23, §7.24, §8.12, §11, §12, §13).

## Design audit and Step 0

- UI scope: the setup card (a rows mode of `OpeningCard`), the top bar pill, the three tour
  bubbles (`FirstDayTour`, new), Michael's first minute note, the Michael failure surface.
- Initial rating 5/10: the plan said what happens and in what order, not what the owner sees
  (no copy, no bubble look or focus, no second by second order of card, tour, note and first ask).
- Reuse: the `OpeningCard` frame and tones; the §7.23 tooltip style; `MichaelStopped`; Report
  cards on Needs you (`michael-replies.md` 14A); the reference shell (`tools/studio-lab/reference.tsx`).
- Facts found while rendering (1440 x 900 and the 1280 x 800 minimum, `index.ts:3043`):
  - the card is centered on the stage (`OpeningCard.tsx`, inset 0), over Michael's glass office;
  - the pill counts Michael ("Opening 2 of 3") while the team row reads "1 of 2", and the pill
    leaves when clocking in ends while the card stays up;
  - at 1280 x 800 the pill overlaps the "Who talks to whom" tab;
  - in dark, `indigo-soft` is rgba(157, 144, 255, .16): the card is see-through over the art;
  - the right column is "Needs you" in the app (`en.json:1756`); "Ask me" is only a component name;
  - **the dock cannot show Michael's note**: it lists only the owner's own messages and
    Michael's replies to them (`ownerRequests.ts:882-884`); a Michael message `to: human`
    reaches no inbox (`michael-replies.md:22`); the owner ruled the chat is for questions the
    owner asked, and everything else is a Report card on Needs you (`michael-replies.md` 13, 14A).
- Prior learning applied: floor-mockups-from-real-code (confidence 10/10, from 2026-12-06).

## Frames (rendered from the real shell, owner rule)

A temporary page in `tools/studio-lab/` composed the real TopBar, StudioStage, NeedsYouBoard
and BottomBar on a first launch starter team (Michael, Pam, Oscar), with the card rows and
bubbles drawn over them, shot with headless Chrome, then deleted (nothing committed). The
OpenAI designer was not used (owner rule).

- D8: card layout A, a checklist with every step visible (owner). B (current step as the
  title) wrapped its title at 300 px; C (checklist plus a step bar) wrapped too.
- D9: tour bubbles in the dark tooltip style of §7.23 (owner).
- D18: re-rendered after the passes with the final copy, pill and order (owner).

## Design outside voices

DeepSeek V4 Pro (`codex exec -p deepseek-review -s read-only`, third outside pass on this plan,
first of this review) and an independent Claude subagent, in parallel.

```
DESIGN OUTSIDE VOICES — LITMUS SCORECARD:
  Check                                    Claude  Codex  Consensus
  1. Brand unmistakable in first screen?   YES     NO     DISAGREE
  2. One strong visual anchor?             YES     YES    CONFIRMED
  3. Scannable by headlines only?          YES*    NO     DISAGREE (*once copy exists; now written, R10)
  4. Each section has one job?             NO      NO     CONFIRMED failure (fixed: R7, R8, R9)
  5. Cards actually necessary?             YES     NO     DISAGREE (Codex: a second Michael card; fixed)
  6. Motion improves hierarchy?            YES     YES    CONFIRMED
  7. Premium without decorative shadows?   YES     YES    CONFIRMED
  Hard rejections triggered:               none    #4 art behind text (fixed: opaque card), #5 repeated
                                                   line (fixed: R12); #1 "generic checklist" in substance
                                                   (kept: owner chose the checklist, D8)
```

Every finding was checked against the code; the dispositions are in the passes below. Claude
alone found the dock gap (R8). The subagent alone found that leaving the Office view would run
the tour through every step unseen, and that rows can finish out of order. DeepSeek alone found
the duplicate Michael failure card and the announcement collisions.

## Pass 1: Information architecture (5/10 → 8/10)

What the owner sees, in order: the setup card (what is happening now), the floor lighting up
desk by desk (who), the tour (where to look), Michael's note on Needs you (what he did and needs).

```
TOP BAR   [Office Tasks Pulse Who talks to whom]      (● Setting up)  Close office ...  [Needs you pill]
STAGE     floor, desks light as people clock in
          ┌ Setting up your office ───────────┐   centered, over Michael's office (R6)
          │ ✓ Michael is in                    │   300 px, opaque fill
          │ ● Team is clocking in       1 of 2 │
          │   Still coming: Oscar              │
          │ ○ Schedules                        │
          │ ○ First tasks                      │
          │ The floor opens when everyone's in.│   only while the lock is on
          └────────────────────────────────────┘
BOTTOM    [Talk to Michael ............ Send]  [Next: 5:00 PM ...]  [Hire]
RIGHT     Needs you: one waiting line during the lock (R12); later Michael's Report card
```

- R6 (owner, D11): the card stays centered, as on every launch. Known cost: at about +30 s the
  card covers Michael's beam and envelope to Pam; the "Handing out first tasks" row carries
  it in words ("Pam has a task. Oscar is next.").
- R7 (owner, D12): the pill reads "Setting up", no count, from launch until the card ends, on
  every view; later launches keep "Opening n of m". This replaces ET6's count from the roster.
- Remaining gap (why not 10): the hand out moment plays behind the card.

## Pass 2: Interaction states (5/10 → 9/10)

| Feature | Loading | Empty | Error | Success | Partial |
|---|---|---|---|---|---|
| Setup card | active row: indigo dot (pulse; still with reduced motion), its count and who is still coming | no team: Michael's row only, then today's empty office card, no tour team step; Research only: Research is the team | member: amber row "Oscar didn't start.", "Everyone else carries on.", Try again (the card stays open, the row turns active while retrying); Michael: the card steps aside for `MichaelStopped` | "All set", "Your office is open.", green, 2 s, 300 ms fade | cap: row 4 amber "Michael is still handing out work.", the card ends and the tour still runs |
| Pill | "Setting up" with the indigo dot | not shown when no setup | unchanged while a row is amber | leaves when the card ends | same |
| Tour | starts after "All set" | no team: two steps (2 of 2) | an anchor that does not exist (no team) is skipped; an anchor hidden by another view pauses the tour | Done or Skip: `tour-done` / `tour-skipped`, `firstDay.done` | quit mid tour: resumes at the step reached |
| Michael's note | Michael's turn, nothing shown | none | request failed: none, at most once | Report card "Your first minute" on Needs you, quiet pill "1 report" | n/a |

Decided as small mechanics (owner rule 2026-10-27):
- After the card ends, a member who did not start is carried by today's paths (Michael is told,
  `didNotStartNote`; Needs you's not reporting card when the engine runs silent).
- Michael failure has one surface, `MichaelStopped`, extended by T5 to an engine that never
  spawned; no amber Michael row (both outside voices).
- Rows check off in any order (schedules can finish while the team is still clocking in); at
  most one row pulses, the first unfinished one.
- The launch lock lifts when the team is in (today's invariant), and the lock line leaves then.

## Pass 3: Journey and emotional arc (3/10 → 8/10)

Timeline from setup finished (measured Baniya run; narration 10 to 30 s after the card ends):

```
STEP | TIME      | OWNER SEES                                                  | FEELS            | SPECIFIED
1    | 0 s       | dark floor, card: "Michael is clocking in", pill Setting up | "is it working?" | rows, R10
2    | ~10 s     | Michael's office lights; "Michael is in" checks             | it's alive       | rows
3    | ~15-35 s  | desks light one by one; "Team is clocking in 1 of 2"        | progress         | rows, slow notes
4    | ~25-35 s  | "Team is in", schedules checked; the floor unlocks          | in control       | lock rule
5    | ~30-35 s  | "Handing out first tasks", "Pam has a task. Oscar is next." | proof of work    | R5, R6 cost
6    | ~37 s     | "All set. Your office is open." (green, 2 s)                | relief           | success state
7    | ~39 s     | tour 1 "Your team" on the first chip                        | oriented         | R9, R10
8    | ~45 s     | tour 2 "Talk to Michael" on the message box                 | knows the lever  | R9, R10
9    | ~50-70 s  | tour 3 "Needs you": Michael's Report card if it has landed  | welcomed         | R8, R9
10   | ~83 s     | Pam's first question; paper plane to Needs you              | needed, ready    | never held back
```

- R8 (owner, D13): Michael's note is a Report card on Needs you (14A), not a dock message.
  Amends R2's "lands in the dock" only; Michael still writes it, once, from one `system` request.
- R9 (owner, D14): tour order is Your team, Talk to Michael, Needs you. Step 3 anchors to the
  column when it is open, else the Needs you pill, and its text names what waits (R10). Real
  questions are never held back for the tour (owner rule: no hidden skips).
- 5 second (visceral): the card and lights answer "is it working". 5 minute: the tour and the
  note end on the one place the office will need the owner. 5 year: the first launch is never
  shown again (`firstDay.done`).
- Remaining gap: the beam behind the card (R6).

## Pass 4: AI slop risk (6/10 → 9/10)

Classifier: OPERATE (app UI). Hard rejections: #4 (art behind text) fixed by the opaque card;
#5 (one line said three times) fixed by R12; #1 in substance (a generic onboarding checklist)
kept by the owner's D8, made specific by owner words and actor names (R10). Litmus: see the
scorecard above.

- R10 (owner, D15): the copy deck below, approved as written. Every line names the actor and
  state in under 12 words, no dashes, no he or she for team members (names can be changed).

```
CARD     title  Setting up your office
         row    coming        / now                                    / done
         1      Michael       / Michael is clocking in                 / Michael is in
         2      Your team     / Team is clocking in  1 of 2            / Team is in  2 of 2
                                under it: Still coming: Oscar (and today's slow and quiet notes)
         3      Schedules     / Setting schedules                      / 3 schedules set
         4      First tasks   / Handing out first tasks  1 of 2        / First tasks handed out
                                under it: Pam has a task. Oscar is next.
         lock   The floor opens when everyone's in.
         member Oscar didn't start.   under it: Everyone else carries on.   button: Try again
         cap    Michael is still handing out work.
         end    All set   under it: Your office is open.
PILL     Setting up
TOUR     1 Your team        Each desk is one person at work. Click a desk to see what they're doing.
         2 Talk to Michael  Tell Michael what you need. He gives it to the right person.
         3 Needs you        nothing waits:      When someone needs your answer or OK, it lands here.
                            Michael's note:     Michael's notes on your first minute are here.
                            a question waits:   Pam needs one answer from you.
         buttons            Skip, Next (Done on the last step)
NOTE     Michael's brief: a Report card titled "Your first minute"; at most three short lines
         naming each person and their first task, and anything he needs; never mention a question
         that is not on Needs you yet; do not repeat the title as the bold first line.
```

## Pass 5: Design system alignment (5/10 → 9/10)

Decided as small mechanics (tokens follow DESIGN.md; owner rule 2026-10-27):

- Setup card: the §7.24 frame (indigo ring 1.5 px, `shadow-lg`, `r-xl`, 14 × 16, min(300 px,
  stage less 32)); title `t-view` 20/600; no bar in setup mode (the rows carry progress); rows
  gap 8; row text 13/18; icons 16 px: done a `green` disc with the check, now the 10 px `indigo`
  dot with a 4 px 20% ring, coming a 1.5 px `ink-4` ring; done text `ink-2`, now `ink` 600,
  coming `ink-3` (4.54:1 on `indigo-soft`, measured); counts mono 13 `ink-2`; sub lines 12/16.5
  `ink-2`, only under the active or amber row, at most two lines; Try again a 28 px secondary button.
- Opaque card in both themes, on every launch: the fill is `indigo-soft` laid over `card`
  (`linear-gradient(var(--cth-indigo-soft), var(--cth-indigo-soft)), var(--cth-card)`), likewise
  green and amber. Light is unchanged (the soft tokens are opaque there); dark stops showing the
  art through the text (DeepSeek hard rejection #4).
- Tour bubble: §7.23 tooltip style: `ink` fill, `bg` text (dark: `#ECEAF4` fill, `#14131C` text),
  `r-lg`, `shadow-lg`, 260 px, 12 × 14 padding, a 12 px caret toward the anchor; title 13/600,
  "1 of 3" mono 11 at 70%; body 13/19; Skip a text button, Next a 28 px button in `bg` on `ink`;
  the anchor gets a 2 px `indigo` ring with a 5 px 22% halo, offset 6 px, radius 14.
- New component vocabulary: the bubble is the What's new popover's sibling (§7.23); DESIGN.md
  gets a §7.23 entry for it and §7.24 gets setup mode (DT8).

## Pass 6: Responsive and accessibility (3/10 → 9/10)

- Window: desktop only, 1280 × 800 minimum (`index.ts:3043`). The card fits at the minimum
  (rendered). The bubble flips to the anchor's other side when it would leave the window.
- R11 (owner, D16, build now): the top bar never lets the pill overlap the tabs at 1280 × 800;
  the tab row truncates first.

Decided as small mechanics:
- Focus: the bubble is a non modal `role="dialog"` labelled by its title, described by its body
  and "1 of 3". On each step focus moves to Next, unless focus is in an editable field (the
  message box stays usable during setup); Tab is not trapped; Enter on Next advances; Esc means
  Skip only when focus is in the bubble or on the page body, never inside a field, and respects
  IME composition (`isComposingKey`); when the tour ends focus returns to where it was. Focus
  ring 2 px `indigo`, measured 3:1 against the `ink` fill before ship.
- Pointer: clicks elsewhere never dismiss the tour; clicking the anchored element counts as
  Next; leaving the Office view, a dialog or a wide panel pauses the tour (no anchor is treated
  as missing) and it resumes on return; anchors re-measure when the column or dock moves.
- Screen reader: one polite live region in order: the card's start once ("Setting up your
  office"), each row done once, "All set" once; then each bubble through its dialog label; the
  note through Needs you's own announcement. Never each count change.
- Reduced motion: no pulse (a still dot), no check or fade transitions, "All set" ends without
  the fade, the bubble appears in place with no glide or step movement, the anchor ring still.
- Contrast: all row text measured above 4.5:1 on the indigo, green and amber fills (lowest
  `ink-3` on `indigo-soft`, 4.54:1).

## Pass 7: Unresolved design decisions

All resolved. R12 (owner, D17, build now): during the launch lock Needs you keeps one waiting
line, "Your answers open when everyone's in."; the second line ("The office is opening: answers
open once the team is in.") goes (which one stays: decided, the banner is the one that names the
answers). No open items.

## Decision ledger (design)

| ID and owner | Contract and evidence | Status | Exact approval and scope |
|---|---|---|---|
| D8 owner | Card layout; frames a, b, c | approved | A, checklist with every step visible |
| D9 owner | Tour bubble look; frames tour1 ink and card | approved | Dark tooltip style (§7.23) |
| R6 owner (D11) | Card position; the card covers the hand out beam | approved | Centered, as today (the plan's recommendation was top center) |
| R7 owner (D12) | Pill vs card disagree (`TopBar.tsx:224-241`) | approved | "Setting up", no count, until the card ends; later launches unchanged |
| R8 owner (D13) | The dock cannot show an unasked Michael message (`ownerRequests.ts:882`; `michael-replies.md` 13, 14A) | approved | Michael's note is a Report card on Needs you; amends R2's landing place only |
| R9 owner (D14) | Needs you step points at nothing at ~40 s | approved | Order: Your team, Talk to Michael, Needs you; amends D5's listed order only |
| R10 owner (D15) | No copy in the plan | approved | The copy deck in Pass 4, as written |
| R11 owner (D16) | Pill overlaps a tab at 1280 × 800 (rendered) | approved | Build now in this plan |
| R12 owner (D17) | Three lines say one thing during the lock | approved | Build now: Needs you keeps one waiting line |
| D18 owner | Frames changed by the passes | approved | Re-rendered from the real shell |

## Design: NOT in scope

- Moving the card off Michael's office (owner chose centered, R6).
- The opening on later launches beyond the opaque fill and the one waiting line (HOLD; R12 and
  the fill are the same components).
- A permanent `first-day` shot in `npm run shoot` (the Demo run, T10, checks the real launch).

## Design: What already exists

`OpeningCard` (frame, tones, one live region), `TeamClockingIn` (counts, still coming, slow and
quiet notes), the §7.23 What's new popover style, `InfoTip`, `MichaelStopped`, Report cards on
Needs you (14A, "Got it", quiet pill "1 report"), the Needs you pill (`NEEDS_YOU_PILL_ID`),
`isComposingKey`, the reference shell in `tools/studio-lab/reference.tsx`.

## Design: Implementation Tasks
Synthesized from this review's findings. Each task derives from a specific finding above. These
amend the CEO tasks T1 to T10 and the eng tasks ET1 to ET7; those lists stay the base.

- [ ] **DT1 (P1, human: ~4h / CC: ~15min)** — setup card — Rows mode per Pass 5 tokens, the R10 copy, any order with one pulse, no bar, opaque fill, centered (amends T4)
  - Surfaced by: D8, R6, R10; Pass 2 and Pass 5; DeepSeek hard rejection #4
  - Files: src/renderer/src/components/OpeningCard.tsx, src/renderer/src/components/TeamClockingIn.tsx, src/renderer/src/shell/firstDay.ts, src/renderer/src/i18n/locales/en.json
  - Verify: test/office-opening-card.test.cjs renders each row state and the amber, cap and All set cards; every new string passes the existing no dash test
- [ ] **DT2 (P1, human: ~1h / CC: ~5min)** — pill — "Setting up", no count, until the card ends (replaces ET6's roster count)
  - Surfaced by: R7
  - Files: src/renderer/src/shell/TopBar.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: unit test: setup mode shows "Setting up" on Office and Tasks until card-end; a later launch shows "Opening n of m"
- [ ] **DT3 (P1, human: ~2h / CC: ~10min)** — Michael's note — The one `system` request asks Michael for a Report card "Your first minute" on Needs you with the Pass 4 brief (amends T6 and ET1's narration)
  - Surfaced by: R8 (dock gap, `ownerRequests.ts:882`)
  - Files: src/main/index.ts, src/main/hive.ts (request text only)
  - Verify: test/first-day-main.test.cjs: one request from system names a Report card; Demo run (T10) shows the card on Needs you with "1 report"
- [ ] **DT4 (P1, human: ~5h / CC: ~20min)** — tour — Order, anchors, R10 copy, the step 3 text by what waits, focus, pointer, pause off the Office view, announcements and reduced motion per Pass 6 (amends T7)
  - Surfaced by: R9, R10; subagent finding 2 (anchors vanish off the Office view); both voices on focus
  - Files: src/renderer/src/components/FirstDayTour.tsx, src/renderer/src/App.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: test/first-day-tour.electron.test.cjs: three steps in order; Tasks view pauses and resumes; clicking the anchor advances; focus not taken from the message box; Esc in a field does nothing; reduced motion has no animation
- [ ] **DT5 (P1, human: ~1h / CC: ~5min)** — Michael failure — One surface: `MichaelStopped`, also for an engine that never spawned; no amber Michael row (amends T5)
  - Surfaced by: Pass 2; DeepSeek finding 6
  - Files: src/renderer/src/App.tsx, src/renderer/src/components/MichaelStopped.tsx
  - Verify: unit test: Michael fails in setup mode, only MichaelStopped shows, with Start again
- [ ] **DT6 (P2, human: ~1h / CC: ~10min)** — top bar — Pill and tabs never overlap at 1280 × 800; the tab row truncates first
  - Surfaced by: R11 (rendered frame at the minimum window)
  - Files: src/renderer/src/shell/TopBar.tsx
  - Verify: a reference shot at 1280 × 800 with the pill showing; no overlap
- [ ] **DT7 (P2, human: ~30min / CC: ~5min)** — Needs you — One waiting line during the launch lock
  - Surfaced by: R12
  - Files: src/renderer/src/shell/NeedsYouBoard.tsx, src/renderer/src/i18n/locales/en.json
  - Verify: test that the locked board shows "Your answers open when everyone's in." once and no second line
- [ ] **DT8 (P2, human: ~1h / CC: ~5min)** — docs — DESIGN.md §7.24 setup mode, the opaque fill, the one waiting line; §7.23 the tour bubble; §18 change log (amends T9)
  - Surfaced by: Pass 5
  - Files: branding/DESIGN.md
  - Verify: read through; tokens match the code

Effort assumption: features about 30x, tests about 50x (human vs CC).

## Approved Mockups

| Screen/Section | Mockup Path | Direction | Notes |
|----------------|-------------|-----------|-------|
| Setup card, team clocking in | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/team.png | D8 checklist, R10 copy, R7 pill | the pill frame shows "Setting up" |
| Setup card, handing out | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/hand.png | done rows ink-2, one active row | covers the beam (R6, accepted) |
| Setup card, dark | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/team-dark.png | opaque fill over card | art no longer shows through |
| Tour 1, Your team | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/tour1.png | D9 dark tooltip | anchor: first chip in roster order |
| Tour 2, Talk to Michael | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/tour2.png | above the message box | the lab drew the ring above the box; the real anchor is the composer |
| Tour 3, Needs you | /Users/moblizeit/.gstack/projects/agentvivekkumar-dontbemichael/designs/first-launch-setup-20261207/final/tour3.png | R8 Report card under R9 step 3 | the real Report card component |

## Design Review Completion Summary

```
  +====================================================================+
  |         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
  +====================================================================+
  | System Audit         | DESIGN.md present; UI: card, pill, tour,    |
  |                      | note, Michael failure surface               |
  | Step 0               | 5/10; focus: all 7 (D7)                     |
  | Pass 1  (Info Arch)  | 5/10 → 8/10 after fixes                     |
  | Pass 2  (States)     | 5/10 → 9/10 after fixes                     |
  | Pass 3  (Journey)    | 3/10 → 8/10 after fixes                     |
  | Pass 4  (AI Slop)    | 6/10 → 9/10 after fixes                     |
  | Pass 5  (Design Sys) | 5/10 → 9/10 after fixes                     |
  | Pass 6  (Responsive) | 3/10 → 9/10 after fixes                     |
  | Pass 7  (Decisions)  | 12 resolved, 0 deferred                     |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (3 items)                           |
  | What already exists  | written                                     |
  | TODOS.md updates     | 0 items (both candidates built now: R11, R12)|
  | Approved Mockups     | 18 rendered, 6 approved (final set)         |
  | Decisions made       | 10 added to plan (D8, D9, R6 to R12, D18)   |
  | Decisions deferred   | 0                                           |
  | Overall design score | 3/10 → 8/10                                 |
  +====================================================================+
```

Plan is design complete. Passes 1 and 3 stay at 8 because the owner kept the card centered (R6):
the hand out beam plays behind it. Run /design-review after implementation for visual QA.

### Unresolved Decisions (design)

None.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | codex exec -p deepseek-review (outside voice, CEO, Eng and Design) | Independent 2nd opinion | 3 | completed | 28 findings; 28 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | ISSUES OPEN | 25 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 1 | CLEAR | score 3/10 → 8/10, 10 decisions, 0 unresolved |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **OUTSIDE COVERAGE:** codex CLI, model deepseek-v4-pro, three completed passes: CEO 7 findings, Eng 10, Design 11 (plus an in-host Claude design subagent, 18). All checked against the code and resolved: as corrections, by the owner (R5, R6 to R12), or as decided small mechanics.
- **CROSS-MODEL:** On design, Claude and DeepSeek agree on the pill disagreeing with the card, the tour competing with the note, the missing focus contract and the duplicate Michael failure card. DeepSeek alone flagged the see-through dark card and the line repeated three times. The subagent alone found the tour running unseen off the Office view and the rows finishing out of order. Claude alone found that the dock cannot show Michael's note (R8).
- **VERDICT:** CEO CLEARED. Design CLEARED (design complete; passes 1 and 3 at 8 by the owner's R6). Eng ISSUES OPEN means mapped work only: all planned as tasks (T, ET, DT), 0 critical gaps, 0 unresolved decisions.

NO UNRESOLVED DECISIONS
