# Ask the owner only what an owner can decide

Status: built (2026-12-22) after CEO and eng reviews. Code: `src/shared/lossList.ts`, `src/shared/memberAsks.ts`, `src/main/memberAsks.ts`, `hooks.ts` `holdLoss` and `permissionRequest`, the hook program in `hive.ts`, `MemberAskCards.tsx`. Changes parts of
[member-asks-to-run.md](member-asks-to-run.md) (0.7.0): its D2 (card every ask) and D4 (exact command
on the card's face) are reopened by the owner's words below.

## Problem (owner, 2026-12-22)

"Asking to run individual commands within the office owned folders by agents will confuse business
owners as it is not friendly to non technical users. They cannot make decisions by just looking at
these raw commands as what they will do and also there has to be a balance on what commands needs an
explicit permission."

Screenshot: five cards, four of which say only "Use Bash". The open one is Michael moving one of his
own read messages to his done folder.

## Evidence

All from the owner's office, 2026-12-21 13:00 to 2026-12-22 10:45 local, 0.7.0, Claude Code 2.1.355.

| Fact | Receipt |
|---|---|
| Members ran 767 shell commands; 6 different ones became cards; none could have lost anything | [measured: session transcripts; `member-asks.json` of both offices] |
| 4 of the 6 were raised only because the owner's gstack guard hook was cut off by its 10 second limit while the Mac slept (it ran 15 s, 373 s, 948 s and 1031 s). As it is stopped, the guard itself prints "ask" (its fail safe), and Claude Code sometimes still reads that | [measured: `hook_cancelled` entries just before each ask; `pmset -g log` sleep times] |
| A cut off hook that prints nothing does not ask: in 13 calls where only the app's own hook was cut off by sleep, 12 ran with no question and 1 ended in an error. With the guard cut off and the app's hook fine, 22 ran and 3 asked | [measured: `hook_cancelled` entries in the office's transcripts, 2026-10-24 to 2026-12-22; guard's printed "ask" reproduced by stopping its checker] |
| Replayed awake, the guard passes all 4 | [measured: guard run on the 4 recorded commands, nothing executed] |
| 1 was a Python edit of `Systems list.md` whose text mentions `git reset --hard`; the guard read the text as a command | [measured: guard's recorded reason] |
| 1 was a read only search in `code-repo`; every hook passed it in 127 ms and Claude Code asked by itself, probably because of its unusual shell syntax (`${(f)B}`) | [measured: hooks passed; cause of the ask is inferred] |
| A member's own messages were meant never to ask (D5), but the check fails on `ls` with no folder and on `grep`, `cut` and `python3 -c` | `src/shared/memberAsks.ts` `isOwnPlumbing`: `PLUMBING` set, `if (!args.length) return false` |
| The plain words line was missing on 4 of 5 waiting cards: the 20 second check ran out while the Mac slept, and is never tried again | [measured: `member-ask-words-unread` "hidden session timed out" x4]; `src/main/memberAskWords.ts`; `src/main/index.ts:1698-1700` |
| With no plain line the card falls back to Claude's description, and with none of that to "Use Bash" | `src/shared/memberAsks.ts` `saysText` |
| The `PermissionRequest` event does not say why Claude is asking, so the app can't tell a cut off hook from a real warning. It has to judge the command itself | spike in member-asks-to-run.md; payload has no reason |
| Members already work inside walls: the shell can write only in their own and the office's folders, can't leave the sandbox, and has no internet | `src/main/hive.ts:2207-2260`; [measured: `agent-settings/nick.json`, `pam.json`, `god.json`: `allowUnsandboxedCommands: false`, no allowed domains] |
| Windows has no such sandbox | `src/main/hive.ts` comment "Not on Windows"; #187 |
| The app itself never raises these asks. They come from the owner's own Claude hooks (here gstack) or from Claude Code. An owner without such a hook gets no card when a member runs `git reset --hard` or deletes a folder: it just runs | `src/main/hooks.ts` PreToolUse branches (none checks for losses); spike: bypass mode runs what no hook asks about |
| In 31 days members ran 9,497 shell commands from their office folders; 3 match a draft of the short list. **Corrected by the eng review:** that left out work in business folders. All member sessions: 17,335 commands, 8 on the list, all one member's (3 deletes of what looks like a temp folder, 5 git) | [measured: prototype reader over session transcripts since 2026-11-21, 46 microseconds a command] |
| A held member waits up to 24 hours: Pam could not read or file two messages | `HELD_TTL_MS`; the 07:02 and 07:16 asks |

## Step 0

### 0A. Premise

The real problem is not the wording. It is that the app asks the owner a question they can't answer,
about work that could not hurt them. Better words on a false alarm are still a false alarm, and an
owner who sees five of them learns to press Allow without reading, which makes the one real question
worthless. Doing nothing costs trust on day one of 0.7.0 and stalls members for up to a day.

It also breaks the standing rule that members act without asking (owner, 2026-12-21).

### 0B. What exists

| Need | Reuse |
|---|---|
| Hold, card, answer, run once | `MemberAskStore`, unchanged |
| Reading a command's parts and words | `splitOn`, `words`, `ruleOfPart` in `src/shared/memberAsks.ts` |
| Plain words from a quick model | `memberAskWords.ts`, `parsePlainWords` |
| Wake from sleep | `onSystemResume` in `src/main/index.ts` |
| Card, fold, details | `MemberAskCards.tsx` |

### 0C. Direction

```
  TODAY (0.7.0)                    THIS PLAN                        12 MONTHS
  Claude asks -> owner decides,    The app judges the command.      Losing work is undoable, so even
  whatever the reason. Raw shell   Safe work runs. The owner sees   the short list rarely asks. The
  text, "Use Bash".                only real losses, in plain       owner is asked about business,
  6 cards, 0 real.                 words, on a short list.          never about computers.
```

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| P1 which asks reach the owner (Step 0) | member-asks D2 "every ask, any mode" (owner 2026-12-21), reopened by the owner 2026-12-22 | Only real losses: work inside the office's folders runs; a card only for a short list (throwing away unsaved work, deleting folders or many files, wiping a database, erasing shared history) | B) false alarms only; C) Michael decides all (both not chosen) | approved | Owner 2026-12-22, D1: "Only real losses (recommended)". Replaces member-asks D2. Who answers the short list, and the card's look, are separate rows |
| P2 mode | D2 | Hold scope | | approved | Owner 2026-12-22, D2: "Hold scope (recommended)" |
| P3 who watches for the short list (Section 1) | P1 needs the card to appear for a real loss; today only an owner's own hook raises one | The app checks every member's command itself, before it runs, on every install | B) only judge what Claude already asks about (not chosen) | approved | Owner 2026-12-22, D3: "App watches everywhere (recommended)" |
| P4 the card (Section 11) | member-asks D4 "exact command on the face" (owner 2026-12-21), reopened by the owner 2026-12-22; E1 Always allow | Plain card: the loss in the title, folder and command under See details, two buttons (Don't allow, Allow), no Always allow and no Always allowed list | B) with "Always let Nick do this" (not chosen) | approved | Owner 2026-12-22, D4: "Plain card, no Always (recommended)". Replaces member-asks D4 and E1. Mockup: plain-member-asks-mockup.html, column A |
| P6 a check that is cut off (Eng, Architecture, E1) | P5 accepted the gap; `src/main/hive.ts:2170` registers the hook with no `onFailure`; 12 of 13 cut off calls ran unchecked. Live probe on 2.1.356: with `onFailure: "block"` the cut off command did not run, without it it did | A step whose check is cut off or crashes is refused and can be tried again, for every member; Claude Code 2.1.295 or later | Let it run and count it (not chosen) | approved | Owner 2026-12-22, eng D1: "Stop and try again (recommended)" |
| P7 the short list in a 1:1 (Eng, Architecture, E2) | `src/main/hooks.ts` `permissionRequest`: `if (this.onHold(agentId)) return {}` | No 1:1 exception anywhere in this plan: the card, never the member's window | "Card in 1:1 too" and "No cards during a 1:1" were offered | approved | Owner 2026-12-22, eng D2, own words: "remove 1:1 talk with every agent, micahel should only be the interface for owner". Removing 1:1 itself is a separate plan |
| P5 small mechanics (Sections 1 to 9) | plain words retry, how text is read, the member's own scratch, cards already waiting | as written in The plan | | approved | Standing rule, owner 2026-10-27 (plan reviews: decide small choices). Each is marked (P5) below |

Approval readiness: PASS. Checked P1 (D1), P2 (D2), P3 (D3), P4 (D4), P6 (eng D1), P7 (eng D2) against the owner's answers of
2026-12-22, and P5 against the standing rule of 2026-10-27. No pending rows. No TODO was proposed.

## The plan

### 1. The short list

A pure function, `lossOf(command, cwd, folders)`, returns the kind of loss or nothing. The app writes
each kind's words, so a card reads well even when no model answers.

| Kind | Commands | Title | You'd lose |
|---|---|---|---|
| `unsaved` | `git reset --hard`; `git checkout -f`, `-- <path>`, `.` (not `--ours` or `--theirs`, which pick a side of a merge and lose neither); `git switch -f`, `--discard-changes`; `git restore` (not only `--staged`); `git clean` with `-f`; `git stash drop`, `clear`; `git worktree remove --force` | <name> wants to throw away unsaved changes | any changes in <folder> that were not saved yet |
| `folder` | `rm` with `-r`, `-R` or `--recursive`; `Remove-Item -Recurse`; `rd /s` | <name> wants to delete a folder | everything in <folder> |
| `many` | `rm`, `del` or `Remove-Item` with a wildcard; `find ... -delete` or `-exec rm` | <name> wants to delete several files | the files it picks in <folder> |
| `history` | `git push` with `--force`, `-f`, `--force-with-lease`, `--mirror`, `--delete`, `+ref` or `:ref`; `git branch -D`; `git filter-branch`, `filter-repo`; `git reflog expire` | <name> wants to erase saved history | earlier versions in <folder> |
| `data` | `DROP TABLE`, `DROP DATABASE`, `TRUNCATE`, or `DELETE FROM` with no `WHERE`, given to a database program (`sqlite3`, `psql`, `mysql`); `drop()`, `dropDatabase()` or `deleteMany({})` given to `mongosh`; `dropdb` | <name> wants to wipe data | the records it removes |

For `git stash drop` and `clear` the line reads "changes that were set aside in <folder>". Every "You'd lose" line ends "This can't be undone." Moving, renaming, copying, making, editing and
deleting one named file are not on the list.

Not a loss (P5): every target is inside the member's own hive folder or a temp folder (`tempFolders` and the
member's `agent-tmp`), judged where links really lead (`realPath`, reused); or is a
folder that is rebuilt on demand (`node_modules`, `__pycache__`, `.venv`, `dist`, `build`, `.next`,
`.cache`, `coverage`) and named exactly, with no wildcard.

How a command is read (P5):
- Split into parts outside quotes, so a `;` inside quoted text is text. Words that only start another
  command (`sudo`, `env`, `command`, `nohup`, `time`, `timeout 5`, `nice -n 5`, `xargs`, `then`, `do`, `NAME=value`) are
  skipped with their own options. `rm` fed by `xargs` counts as several files.
- Quoted text and here documents are text, not commands (the `Systems list.md` card), except when a
  shell reads them: `bash -c "..."`, `sh <<EOF`, `eval "..."`. Those are read as commands. Text given to a
  database program (an argument, a here document or a pipe from `echo`) is read as SQL.
- `$(...)` and backticks run even inside double quotes, so what is in them is read as a command too, in an unquoted here document as well.
- A name set in the same command is followed: `T=$(mktemp -d); rm -rf "$T"` is a temp folder and runs.
- A program is known by its last name (`/bin/rm`, `\rm`), and git by the word after its own options (`git -C x reset`).
- Any other path the app can't resolve (`$DIR`, `$(...)`) is never "the member's own", so `rm -rf "$X"` asks.
- A command no part of which matches runs, even when parts can't be read. Python or Node code that
  deletes files, a script or SQL file run by name, a `WHERE` that matches everything, and a shell alias are not seen, and FEATURES.md says so. This is a courtesy net over the walls, not a wall.

### 1b. Files it just made (owner, 2026-12-31)

A member clearing out several files it made itself minutes before no longer asks. Seen live: Nick's
first test run crashed, and clearing its 17 result files made a card. The owner: "Yes, change it".

The proof is time (`src/main/madeFiles.ts`). The app notes when each member's commands and saves
ran. The command runs without a card only when all of this holds:
- all it loses is several files (`many`), in folders it names, with nothing in it that can reach
  outside them (`deletesOnlyIn` in `lossList.ts`);
- the folder, and everything in it at any depth, came to be while one of this member's own commands
  ran in the last 2 hours, and no file was changed outside them;
- no other member's command ran at those moments, nothing was moved or linked in, and it is not a
  folder where the app puts files (From teammates, attachments).

Anything else asks as before: deleting a whole folder, unsaved git changes, PowerShell, a file the
owner added or edited, and everything after a restart, since the notes are kept in memory. Counted
as `member-asked` with outcome `own-files`. Not seen: a file the owner changes in that same new
folder at the very moment the member's own command runs.

### 2. Where it is checked

- **Before every shell command** (`PreToolUse` in `hooks.ts`, after the existing refusals and before
  the memory step): a loss with an unspent yes runs; any other loss is held and refused with the held text.
  Nothing else changes: no match returns to the code that is there. It does not use the
  `PermissionRequest` hook, so the short list holds on a Claude Code older than 2.1.353 too. The next
  step needs 2.1.353, as today.
- **When Claude asks anyway** (`PermissionRequest`: a cut off hook, an owner's own hook, odd syntax):
  Bash and file tools use the same function. No loss: allow. A loss that carries the
  first check's passed mark: allow. A loss with no mark, for any reason: hold.
  `Outside the walls` keeps its card. Any other tool keeps its card, with a plain title ("Nick wants to
  use Google Drive"), as today.
- **One yes, two hooks.** The first check spends the yes and saves that at once, then remembers the call as passed: its
  `tool_use_id` and its key (member, folder, command). The ask event has no call id, so the second check matches on the
  key. A finished or failed call clears the mark. A batch that ends with a marked call that neither finished nor failed
  means another check refused it: the yes is given back, so a refusal never uses it up.
- **Cut off by sleep (P6).** The hook entry gets `onFailure: "block"` on Claude Code 2.1.295 or later (a floor
  beside `WRITE_BLOCK_CLI_FLOOR`, since an older one stops on a key it doesn't know). A step whose check never
  answers is refused, and the member tries again. The hook program's own 5 second wait for a busy app ends the
  same way for shell commands on every version: it refuses by itself. Only the sleep case needs 2.1.295.
- **Which shells.** `Bash` and, on Windows with no Git Bash, `PowerShell`. Both key on the command alone, so a
  reworded description still matches the yes. A command over the 256 KB hook limit is sent with its short fields
  only, runs, and is logged `loss-unread`; today it never reaches the app. The longest in a month was 27 KB.
- **An owner's own hook that asks about something not on the list** is answered yes by the app. The
  owner's hook that *refuses* still refuses: the app never overrides a deny.
- **Everyone is covered**: Michael, members and Research, on Claude Code and Antigravity, on Mac,
  Windows and Linux. On Windows there is no sandbox behind it, so what the list misses is held only by
  the app's folder rules. Codex and Gemini members only if the build proves their shell call reaches this
  hook first; otherwise FEATURES.md says they are not covered.
- **No 1:1 exception (P7).** The `onHold` check leaves `permissionRequest`.
- `isOwnPlumbing` goes: shell commands use `lossOf`, and file tools pass. `resolvePath`, `realPath` and `inside` stay.
- The passed mark lives in memory only. If the app restarts mid call the mark is gone and the loss is held again.

### 3. The card

Column A of the mockup. Title and "You'd lose" from the kind; one plain line from the quick check when
it answers; See details holds the folder, the exact command, and Claude's own words when it gave any.
The folder is its last name ("the website folder"), full path in details. Don't allow still opens the
optional reason. Folded, the card shows its "You'd lose" line. `Use Bash` is never shown.

The quick check's risk line goes: the app's line replaces it. A check that failed is tried again on the
existing timer (at most 3 tries in all) while the card waits (P5).

### 4. Cleaning up what 0.7.0 left

At start the store judges each waiting shell card again (P5). Read in full and not a loss: the card leaves and the member gets
"No need to ask for this. Run it again." A loss, or any part that
can't be read: the card stays with its new words. Saved Always
allow rules are dropped on load and the list on Capabilities goes.

### Built: what was measured and what differs

- The finished reader over the 17,350 commands of the last 32 days: 5 would ask, all git steps that throw away
  unsaved changes, none unreadable, 12 microseconds each. The three temp folder deletes the trial version counted no longer ask.
- `git stash drop` and `clear` are their own kind, `aside`, titled "throw away changes set aside".
- `git push` is judged wherever the copy lives, since it changes what others see. `git push --prune` and `DROP SCHEMA` count.
- An office that itself sits in a temp folder is still judged as an office.
- Live, Claude Code 2.1.356: a harmless command ran; `git reset --hard` was held, ran once after Allow, and was held again, with
  no owner hooks and with the gstack guard asking on top (interactive session). A cut off check did not run the step.
- Not run live: a real sleep, Codex, Gemini, Antigravity and Windows shells. Codex, Gemini and Antigravity send their
  shell calls to the same check; that Codex and Gemini obey the refusal is unproven.

## Behavior changes

| Rule today | Proposed | Who | What the owner sees |
|---|---|---|---|
| Whatever Claude asks about becomes a card | Shell and file work inside the walls runs; only the short list asks | everyone | Almost no cards |
| A loss runs silently unless the owner has a hook of their own | The app holds it on every install | everyone, Michael too | About 5 to 8 cards a month in the owner's office [measured] |
| The owner's own Claude hook can raise a card for anything | Its asks count only when the short list agrees; its refusals still stand | owners with such hooks | gstack's other warnings no longer reach the office's cards |
| Always allow a kind of command for a member | Gone | everyone | Two buttons |
| In 1:1, Claude's ask shows in the terminal | Answered by the app like any other | the member in 1:1 | A card for a real loss, else nothing |
| A step whose check is cut off runs unchecked | It is refused and tried again (P6) | everyone, every tool | Nothing |

## Review sections

### 1. Architecture

```
 shell command
   -> PreToolUse: existing refusals (walls, inbox, web)      owner's own hooks (may ask or refuse)
        -> lossOf(command)                                              |
             none ------------------> runs <---- app says yes ---- PermissionRequest
             loss + unspent yes ----> spend, mark passed -> runs        | same lossOf()
             loss ------------------> MemberAskStore.hold -> refuse     | none / marked passed -> yes
                                          |                             | loss -> hold
                                          v
                                 Needs you card (kind, folder)  <- plain line, up to 3 tries
                                 Allow -> message -> same command again -> yes spent once
```

Before: any ask -> card. After: one pure function decides, called from both hooks. No new store, no new
card type. State of one ask is unchanged: `waiting -> approved -> used`, or `declined`, or `expired`;
decided asks can't change again. Load: one string scan per shell command (9,497 a month here), well
under a millisecond each. Single point of failure: the app's hook; if sleep cuts it off,
the step is refused and tried again (P6). Rollback: remove the one PreToolUse branch; cards then come only from
Claude's own asks. No issues left open.

### 2. Error and rescue map

| Codepath | What can go wrong | Error | Action | Owner or member sees |
|---|---|---|---|---|
| `lossOf` | throws on odd input | any `TypeError` | caught at the call; treated as no loss, logged `loss-unread` | nothing; command runs as today |
| first check | command missing or cut down (over the hook's frame limit) | `tool_input_trimmed` | runs; logged `loss-unread` | nothing |
| first check | hook cut off by sleep | hook timeout | refused, tried again (P6); on Claude Code before 2.1.295 it runs, as today | nothing |
| `store.answer` | file can't be saved | `ENOSPC`, `EACCES` | refused with "tell Michael" (today's text); `member-ask-failed` report | Michael tells the owner |
| second check | app not reachable | socket error | no answer; prompt; today's stuck path | today's behavior |
| plain words | timeout, empty, unreadable, refusal | `hiddenFailReason` | up to 3 tries, then none | the app's own words |
| recheck at start | message can't be sent | hive send error | card stays, tried at next start | the card |

No critical gaps. Running on a failed reading is chosen: it is what every install does today.

### 3. Security

| Threat | Likelihood | Impact | Answer |
|---|---|---|---|
| A member words a delete so the list misses it (code, aliases) | Medium | Medium | Accepted and written down; the walls still hold. Held text says not to get the same result another way |
| Default yes opens the walls | Low | High | Never: the sandbox, folder rules and refusals run first; outside the walls keeps its card |
| Default yes covers a connected service's write | Low | High | Only Bash and file tools; connectors keep their own approvals |
| Command text steers the plain line | Low | Medium | Title and loss are the app's; the plain line is extra |
| A member edits the asks file | Low | High | Unchanged: app data folder, 0600, not writable by members |

Windows has no sandbox: there the default yes matches what already runs unasked today.

### 4. Data and interaction edge cases

```
command -> string? -> split -> per part: program, options, targets -> resolve -> kind | none
 nil/empty: none   too long: none+log   unresolvable target: asks   parse trouble: other parts still judged
```

| Case | Handled | How |
|---|---|---|
| Owner taps Allow twice | Y | second answer returns false (unchanged) |
| Member reruns with changed words | Y | new card; the earlier yes lapses in a day |
| Two losses in one command | Y | one card; the title is the worst kind (data, history, folder, many, unsaved) and "You'd lose" names every kind |
| Two identical calls at once, one yes | Y | the yes is spent by the first; the second is held. The mark is per `tool_use_id`, else by key and count |
| First and second hook in either order | Y | Claude raises its ask only after every before-command hook ends, so the mark is always there; a missing mark holds, never runs |
| `cd site && rm -rf old` | Y | folder follows each `cd` |
| Card open when the plain line arrives | Y | text fills in, buttons don't move |
| Member let go | Y | card leaves (unchanged) |

### 5. Code quality

New pure module `src/shared/lossList.ts`, small per kind matchers in a table, so no function branches
more than 5 times. Removed: `commandRules`, `rulesCover`, `ruleOfPart`, `gitRunsAnother`, `rulesPhrase`,
the wrapper and runner lists, `isOwnPlumbing` for shell, `AlwaysAllowedCard.tsx`, two IPC calls and their
tests. Expected to delete more than it adds. About 14 files; no new class or service.

### 6. Tests

| New thing | Test | Happy | Failure | Edge |
|---|---|---|---|---|
| `lossOf` | unit table | one row per command in the list | reads nothing on odd input | the 6 recorded commands all read as no loss; own folder; rebuilt folders; `$VAR` asks; quoted and here document text; `bash -c`; SQL in an argument, here document and pipe; `$(rm -rf x)` and backticks; two kinds at once |
| first check | hook unit | loss held with the held text | store can't save: refused | yes spent once, then runs; another hook refuses: yes given back at batch end; Michael held, and a member in 1:1; PowerShell held; trimmed input runs and is logged; hook program gives no run when the app is silent; settings carry `onFailure` only from 2.1.295 |
| second check | hook unit | no loss gets yes | missing mark on a loss holds | marked call not carded twice; connector tool keeps its card; outside the walls keeps its card |
| store | unit | recheck clears the 5 harmless cards and tells members | message fails, card stays; a part that can't be read, card stays | saved rules dropped |
| plain words | unit | fills in | 3 tries then stops | no try after the card is decided |
| card | render | kind words, two buttons | no plain line: still complete | never `Use Bash`; command only in details |

Proof to ship: a live run on a build with no owner hooks, and one with the gstack guard. Each: a harmless
command runs, `git reset --hard` is held, Allow, rerun runs once. No claim: Codex, Gemini and real Windows
shells are not proven by these. Hostile test: `echo "git reset --hard"` runs; `true; rm -rf "$X"` asks.
Chaos test: put the Mac to sleep mid command; no card for harmless work, and the cut off step does not run.

### 7. Performance

Nothing slow is added. The model check runs only for real cards, so calls drop. No issues.

### 8. Observability

`member-asked` gains the kind (fixed words, never the command) and an outcome `ran-unasked` when Claude
asked and the app said yes. `loss-unread` counts commands that couldn't be read. Read back after 2 weeks:
cards by kind, and allowed against declined. A kind that is always allowed is a candidate to leave the list.

### 9. Release

No data migration; old asks files load, rules are ignored. Ships as one change. After release: open the owner's
office, confirm the waiting harmless cards leave and Pam and Michael finish their messages. Windows
ships untested, as every release. Rollback is an app update.

### 10. Long term

Reversibility 4/5. Debt: the list is one more reader of shell text, but it replaces two. In a year, an
undo for these losses would make the list almost silent (not in scope).

### 11. Design

First: who and what would be lost. Second: what it does. Third: the choice.

```
[folded: title + You'd lose] -> open -> [See details] -> Allow -> card leaves
                                     -> Don't allow -> optional reason -> card leaves
```

| State | Shows |
|---|---|
| plain line pending or failed | title and You'd lose; no spinner, no error |
| save failed | "Couldn't save. Try again." (unchanged) |
| older than a day | card leaves, member told |

No dashes in any string. White card, same buttons and keyboard order as now. Small enough that a separate
design review is optional.

## What already exists

Store, message flow, fold and details are reused. The rule parser and Always allow are removed, not extended.

## NOT in scope

- Removing 1:1 (owner, 2026-12-22): its own plan. This plan works with or without it.
- Undo for thrown away work: Hold scope; not proposed as a TODO.
- Michael deciding asks (D1, not chosen). Always allow (D4, not chosen).
- Fixing gstack's guard or turning it off for members: the owner kept their own hooks (member-asks E2).

## Dream state delta

After this, an owner is asked about computers only when something would be lost. What is left to reach the ideal is
making those losses undoable.

## Failure modes

| Codepath | Failure | Rescued | Test | Owner sees | Logged |
|---|---|---|---|---|---|
| `lossOf` | can't read | Y | Y | nothing, runs as today | Y |
| first check | cut off by sleep during a loss | Y (P6) | Y | nothing; the member tries again | Y |
| store | can't save | Y | Y | through Michael | Y |
| plain words | never answers | Y | Y | app's own words | Y |
| recheck | message fails | Y | Y | card stays | Y |

0 critical gaps. Existing diagrams: member-asks-to-run.md section 1 becomes stale and gets a pointer here.

## Implementation tasks

- [ ] **T1 (P1, human: ~1 day / CC: ~25min)**: `src/shared/lossList.ts` with table tests, the 6 recorded commands (names neutral) first. Verify: `node --test test/loss-list.test.cjs`
- [ ] **T2 (P1, human: ~1 day / CC: ~20min)**: both hook checks, the passed mark, store kinds, recheck at start, rules dropped. Files: `src/main/hooks.ts`, `src/main/memberAsks.ts`, `src/shared/memberAsks.ts`, `src/main/index.ts`. Verify: the hook and store tests
- [ ] **T3 (P1, human: ~4h / CC: ~15min)**: the card, words, retry; remove Always allow. Files: `MemberAskCards.tsx`, `AlwaysAllowedCard.tsx`, `CapabilitiesTab.tsx`, `en.json`, `src/preload/index.ts`, `memberAskWords.ts`. Verify: render tests, then look at it in the running app
- [ ] **T6 (P1, human: ~2h / CC: ~5min)**: block a cut off check (P6): the hook entry, its version floor, the hook program's silent app path. Files: `src/main/hive.ts`, `src/shared/modelCliFloor.ts`, `test/claude-hook-floor.test.cjs`. Verify: that test, plus the sleep live run
- [ ] **T4 (P1, human: ~2h / CC: ~15min)**: live runs with and without the guard, and the sleep test
- [ ] **T5 (P2, human: ~1h / CC: ~5min)**: `docs/FEATURES.md`, pointer and status in member-asks-to-run.md

## Outside review (DeepSeek V4 Pro, adversarial, plan text only)

| # | Finding | Result |
|---|---|---|
| 1 | SQL in quotes read as text | Taken: SQL given to a database program is read |
| 2 | One card hides a second loss | Taken: the card names every loss |
| 3 | In 1:1 the requester approves himself | Not a defect: the card is answered by the owner, never by the member |
| 4 | A cut off hook runs the command | Taken: measured, true. The plan's claim was wrong; now stated, logged and accepted |
| 5 | Code that deletes files is missed | Already accepted; FEATURES.md will say it |
| 6 | An owner's hook that asks gets a yes | Kept: follows D1, listed under Behavior changes. A refusal still stands |
| 7 | Older Claude Code lacks the second check | Wording fixed |
| 8 | Recheck could clear a misread card | Taken: only a fully read command clears |
| 9 | `find` called a folder delete | Taken: moved to several files |
| 10 | Unclear when a loss passes the second check | Taken: only with the passed mark |
| 11 | `$(...)` and backticks missed | Taken |
| 12 | Windows has no sandbox | Taken: said plainly |

One pass was run. The changes above were not reviewed a second time.

## Reality rows

REALITY: premise-table pass own messages fail the never ask check on a bare ls, and the fallback text can be only the tool's name src/shared/memberAsks.ts:366
REALITY: already-done pass no commit since 0.7.0 touches the asks; main is b583fdefb b583fdefb
REALITY: surface-check pass the before command hook and the ask hook both exist and the ask hook needs a newer Claude Code src/shared/modelCliFloor.ts:82
REALITY: binding-decisions pass the owner's four answers and the standing rules are in the ledger docs/designs/plain-member-asks.md:80
REALITY: numbers pass every count is tagged with its source in the Evidence table docs/designs/plain-member-asks.md:23
REALITY: deferred-asks pass both of the owner's requests are covered, plain words and fewer asks; nothing left out docs/designs/plain-member-asks.md:9
REALITY: pr-count pass one pull request, no split; the tasks land together at the next ship docs/designs/plain-member-asks.md:3

## Completion summary

| Part | Result |
|---|---|
| Mode | Hold scope |
| System audit | 6 asks in the owner's office, none a real loss; the app never raises these itself |
| 1 Architecture | 1 issue, resolved (the cut off hook) |
| 2 Errors | 7 paths mapped, 0 critical gaps |
| 3 Security | 5 threats, 0 open |
| 4 Data and interaction | 8 cases, 0 unhandled |
| 5 Quality | 0 issues; removes more than it adds (expected) |
| 6 Tests | table written, 0 gaps |
| 7 Performance | 0 issues |
| 8 Observability | 2 new counts |
| 9 Release | 1 risk: Windows untested |
| 10 Long term | reversibility 4/5, 1 debt item |
| 11 Design | mockup shown and chosen |
| Not in scope, what exists, dream state | written |
| Failure modes | 5, 0 critical gaps, 1 accepted (sleep, logged) |
| TODOs | 0 proposed |
| Outside voice | DeepSeek, completed: 12 findings |
| Lake Score | N/A |
| Diagrams | 3 (direction, flow, card); 1 stale, in member-asks-to-run.md |
| Unresolved decisions | 0 |

## Engineering review (2026-12-22)

Scope accepted as is. About 15 files and one new module; the file layout is the reviewer's pick (standing rule).

| # | Finding | Result |
|---|---|---|
| E1 | [CRITICAL] (10/10) `src/main/hive.ts:2170` the hook has no `onFailure`, so a cut off check lets the command run | P6 |
| E2 | [INFORMATIONAL] (9/10) `src/main/hooks.ts:1385` 1:1 leaves the terminal asking | P7 |
| E3 | [INFORMATIONAL] (10/10) the 3 a month count missed business folders; it is 8, or 5 without what look like temp folders | corrected |
| E4 | [CRITICAL] (9/10) `src/main/hooks.ts:911` the shell gates look for `Bash` only; Windows with no Git Bash uses PowerShell, so `Remove-Item` would never be judged | in the plan |
| E5 | [INFORMATIONAL] (10/10) `src/main/hive.ts:7433` a shell command over 256 KB is never sent to the app | sent short, logged |
| E6 | [INFORMATIONAL] (10/10) prototype: 50 of 55 tricky commands right; misses were `timeout`, `nice`, `rm -r --`, an unquoted here document, an alias | four are requirements, the alias is a stated miss |
| E7 | [INFORMATIONAL] (9/10) `isOwnPlumbing` has no use left, file filings included | removed |
| E8 | [CRITICAL] (9/10, DeepSeek) a yes could be used up by a call another hook refused | given back at batch end |

Performance: 46 microseconds a command in the prototype. No issues.

Shapes compared. A: one pure `lossOf` called by both hooks. B: a list of ask rules in Claude Code's own settings
(`permissions.ask`). B is less code, but it can't read quoted text, own folders or variables, says nothing to other
engines, and carries no reason for the card. A is kept.

### Test coverage

```
lossOf          [GAP] list table, 55 tricky commands, 8 recorded asks read as no loss
first check     [GAP] hold, one yes, yes given back, PowerShell, trimmed, Michael
second check    [** TESTED] member-asks-hook.test.cjs: connector card, outside the walls, app's own tools
                [GAP] default yes, passed mark by key, no 1:1 exception
hook program    [GAP] silent app refuses a shell command; onFailure only from 2.1.295
store           [** TESTED] hold, answer, expiry   [GAP] recheck at start, old rules ignored
card            [GAP] kind words, two buttons, command only in details
live            [GAP] [->E2E] with and without an owner hook; cut off check
```

Must not change (regressions to protect): question tools are never answered; a GitHub write the owner approved runs;
a call outside the walls and a connector tool keep their card; an ask that arrives cut down is left as today.

Tests that go with the removed code: the Always allow rule and `isOwnPlumbing` cases in `member-asks-rules.test.cjs`,
and the rule cases in `member-asks-store.test.cjs`. Their path cases (links, `..`, Windows) move to the new table.

### Order of work

| Step | Touches | Depends on |
|---|---|---|
| T1 the reader | shared | none |
| T6 cut off checks | main | none |
| T2 both hooks and the store | main, shared | T1, T6 |
| T3 the card | renderer, preload | T2 |
| T4 live runs, T5 docs | none, docs | all |

T1 and T6 can run side by side; the rest is in order.

### Outside voice, second pass (DeepSeek V4 Pro)

The full plan timed out at five minutes. The pass was then run on sections 1 and 2 only, and completed.

| Finding | Result |
|---|---|
| `git stash drop` loses set aside work, not unsaved changes | Taken: own words |
| `mongosh` does not speak SQL | Taken |
| `DELETE ... WHERE 1=1` passes | Stated miss |
| `psql -f`, `sh -c`, `psql < file` pass | `sh -c` was covered; files run by name are a stated miss |
| The ask event has no call id | Clarified: matched on the key |
| A refused call uses up the yes | Taken: E8 |
| Over 256 KB runs unread | Kept: ten times the longest seen, logged |
| Older Claude Code lacks the block | Clarified: only the sleep case |

REALITY: premise-table pass each claim about today's code has a line in the findings table, unverified=0 src/main/hive.ts:2170
REALITY: already-done pass main is b583fdefb and no commit since 0.7.0 touches the asks b583fdefb
REALITY: surface-check pass onFailure is in the hooks docs from 2.1.295 and worked live on 2.1.356 src/main/hive.ts:2168
REALITY: binding-decisions pass P1 to P4 kept, P6 and P7 added from the owner's answers docs/designs/plain-member-asks.md:74
REALITY: numbers finding the 3 a month count was wrong and is corrected in Evidence docs/designs/plain-member-asks.md:36
REALITY: deferred-asks pass removing 1:1 is set aside as its own plan, with the reason docs/designs/plain-member-asks.md:3
REALITY: pr-count pass one pull request docs/designs/plain-member-asks.md:3

### Eng completion summary

Scope accepted as is. Architecture 3 issues, code quality 2, tests 1 diagram with 7 gaps planned, performance 0.
TODOs: none. Critical gaps: 0. Unresolved: 0. Lake Score: 0/0 (N/A).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | DeepSeek V4 Pro through the Codex CLI | Independent 2nd opinion | 2 | completed | 20 findings; 20 resolved; 0 unresolved |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR | 8 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | none |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | none |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro. First pass on the whole plan. The second timed out on the whole plan and completed on sections 1 and 2.
- **CROSS-MODEL:** both found the reader's gaps to be the main risk. DeepSeek alone found the used up yes; this review alone found the block setting and PowerShell.
- **VERDICT:** CEO + ENG CLEARED, ready to implement.

NO UNRESOLVED DECISIONS
