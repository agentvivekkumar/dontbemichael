# A member's "may I run this?" comes to Needs you

Status: built (2026-12-21) after CEO review (Selective expansion) and eng review. Code: `src/shared/memberAsks.ts`, `src/main/memberAsks.ts`, `src/main/memberAskWords.ts`, `hooks.ts` `permissionRequest`, `MemberAskCards.tsx`, `AlwaysAllowedCard.tsx`.

> **2026-12-21, later the same day:** the owner removed the Autonomy setting, so every office runs in
> auto mode. Where this plan says "with auto mode off" (D2, D5, Michael's exception), read it as history:
> Michael's asks are held on a card like any member's.

> **2026-12-22:** narrowed by [plain-member-asks.md](plain-member-asks.md). Only a short list of real
> losses asks, the app checks it on every install, the card leads with what would be lost, and Always
> allow, the own plumbing rule and the 1:1 exception are gone. Where the two differ, that plan holds.

## Problem (owner, 2026-12-21)

"I have seen this happening a few times and the reason is typically found when going to the
work tab of Nick that he is stuck as he is waiting for a yes/no response on his terminal. As the
system is designed for business users who may not be aware what that terminal is or don't know
what to do, figure out a way to surface these decisions to ask me so that a business user can
act without wondering what to do or blindly restart it."

Today's card (screenshot, 2026-12-21): "Nick stopped while trying to do something the app
doesn't let him do on his own, and the app couldn't get him going again. This is a fault in the
app, not something you did or need to fix." Options: "Try Nick again" (Recommended), "Leave Nick
for now". The owner can't tell what Nick wanted, so "Try again" is a blind restart.

## Evidence

| Fact | Receipt |
|---|---|
| A member's session that stops on a prompt is restarted once by the app; if it stops again within 30 minutes Michael raises the two-option card. The prompt's text never reaches the owner by design (owner 2026-10-15: never terminals, prompts, sessions) | `src/main/hooks.ts:1337-1351`, `:1416-1440`, `:1559-1578`; `docs/designs/owner-talks-via-michael.md:66-85` |
| The app hears only the `Notification` hook (`permission_prompt`, `elicitation_dialog`); it installs no `PermissionRequest` hook, so it never sees the tool call that is waiting | `src/shared/hookEvents.ts:73-83`; `src/main/hive.ts:2269-2291` |
| Members run in auto mode (`--permission-mode bypassPermissions`); the owner's office has autoMode on | `src/main/hive.ts:2208`; `config.json` autoMode true (read 2026-12-21) |
| Nick's session (IT, since 2026-11-20): 16 tool calls cut off by a restart, all Bash, none asking to leave the sandbox. Today: `git checkout --theirs .` (12:21), `git branch -f ...; git reset -q --hard ...` (12:22 and 12:29), each after a `cd` into the website repo | Nick's session transcript, read 2026-12-21 |
| Today's failure report: `agent-stuck`, detail `other:restarted`, `asked: none`, so the prompt did not name a tool ("permission to use X") | `failures.jsonl`, 2026-12-21 18:22 UTC |
| Timeline today: restart 12:21:40, "Nick is stuck" to Michael 12:22:13 (second stop inside 30 minutes, no second restart), owner closed and reopened the office 12:28 to 12:29, Nick stopped on the same command at 12:29:56 and again at 12:31:57 | `hive/log.jsonl` lines 9452 to 9497 and later |
| The prompt's own words are kept nowhere after the episode (in memory and in Michael's note only) | `src/main/hooks.ts:1416-1440`; message files are not kept after reading |
| A proven hold, card, allow once pattern exists: GitHub and Calendar held writes. The hook refuses the call with "Held for the owner's approval", files a card, and on Allow the exact call (hash) runs once; the member is told to run it again exactly | `src/main/githubConnector.ts:128-240`; `src/shared/github.ts:398-495`; `src/main/calendarHeld.ts`; `docs/designs/github-connector-modes.md:29,48` |
| Members other than Research load the owner's own Claude settings, so the owner's personal Claude Code hooks run in every member's session. On this Mac that is gstack's destructive guard (PreToolUse on Bash), which asks before `git reset --hard`, `git checkout .`, `rm` and similar: exactly Nick's stops | `src/main/index.ts:4406` (only Research gets `--setting-sources ''`); `~/.claude/settings.json` hooks (read 2026-12-21); spike below |

### Spike (2026-12-21, Claude Code 2.1.353, interactive session driven through a pty, scratch repo)

Settings: auto mode (`--permission-mode bypassPermissions`), a PreToolUse hook that asks on `reset`
(standing in for the owner's guard), and a `PermissionRequest` hook that logs and answers.

- `git status` ran with no `PermissionRequest`: auto mode still decides everything a hook does not ask about.
- `git reset -q --hard HEAD` raised `PermissionRequest` with `permission_mode: bypassPermissions`,
  `tool_name: Bash`, `tool_input` (command and Claude's own description, "Hard reset the ... repo to HEAD").
  The input has no `tool_use_id` and no reason for the ask.
- Second run: the hook answered `allow` for the same reset; it ran past the PreToolUse ask with no
  prompt drawn. The event's `cwd` was the session's folder, not the `cd` target.
- The hook answered `deny` with "Held for the owner: the app asked the owner whether you may run this.
  Carry on with other work; you will get a message with the answer." No prompt was drawn, no
  `permission_prompt` notification fired (only the later `idle_prompt`), and Claude went on to the next
  command and reported the reset as waiting for the owner's approval.
- Print mode (`claude -p`) never runs `PermissionRequest`: it denies an ask by itself
  (`--permission-prompts`), so the spike had to be interactive.

## Plan (reviewed)

### 1. The app answers every "may I?" itself (hold, never stall)

Install a `PermissionRequest` hook for every team member, in any mode (D2), and for Michael when
auto mode is on (with auto mode off the owner still answers Michael's own in his terminal, as today,
`hooks.ts:1349`). Claude Code members only; other engines and a Claude Code older than the hook's
floor keep today's stuck path. On the event the
app, outside the agent:

- answers `allow` for a call the owner allowed once (a held entry approved for this member and
  `callKey`, section 2a; marked used at once, as the event carries no `tool_use_id`), or one an Always allow rule covers (E1);
- otherwise files a held ask and answers `deny` with a fixed message: held for the owner, carry on
  with other work, you will get a message with the answer, then run it again exactly as you sent it.

The member's session never shows a prompt, so nothing is stuck and nothing is restarted. A store
that can't be saved answers `deny` with "the app could not ask the owner; tell Michael" (fail
closed: never `allow` by accident).

### 2. The card on Needs you

One card per held ask, raised by the member (by Michael when he is the asker; the card is the app's, like the GitHub held cards, so no Michael card rule applies), in the Needs you list with the other approval cards
(GitHub, Calendar, email). Wording (D1, approved): one plain line of what the member wants to do and what could go wrong, from a background check (Haiku, thinking off, the reply check's runner and whole answer reader), with Claude's own description as the fallback when the check fails or is slow. Buttons: Allow once (primary), Always allow for <name>
(E1), Don't allow, and the usual "write your own answer" box. The exact command (first 120 characters) sits on the face as one small grey line under the plain
words (D4, owner "On the face (recommended)"), with the full text under See details.

- **Allow once:** the entry becomes approved; the member gets an ordinary message: "The owner said
  yes to <plain words>. Run it again exactly as you sent it; it will go through once."
- **Always allow for <name> (E1):** allows this call once as above and saves a rule for its kind
  (shell commands only; rule shape and splitting in section 2a). The button names the rule's reach in
  plain words ("Always let Nick run git reset, in any form"). The rules are listed under the member's Capabilities, each with
  Remove. The member's message adds that this kind no longer needs asking.
- **Don't allow, with or without words:** the member gets an ordinary message with the plain words,
  the call, and the owner's words if any, and acts on it as on any message from the owner
  (owner 2026-12-21, owner-feedback-is-an-ordinary-message). No new Michael rule.
- **Expiry:** a waiting card expires after `HELD_TTL_MS` (24 h, the GitHub value); the member is
  told it lapsed and may ask again. Closing time never waits on a held ask.

### 2a. Matching, limits and timing (spec review 2026-12-21, decided as recommended unless marked)

- **What one approval covers.** The key is `callKey`: the member's id, the event's `cwd`, the tool,
  and for Bash only `command` and `dangerouslyDisableSandbox` (never `description`, `timeout` or
  `run_in_background`, which Claude rewords on a rerun); for any other tool the whole input,
  `description` included (for a connector tool it can be real content, such as an event's
  description; outside voice, eng review). The card shows the folder as section 2a says.
  **2026-12-30 (issue 895, owner):** the folder leaves the key when the call does the same from any
  folder: a connector, or a shell command that names in full everything it would lose
  (`losesTheSameAnywhere`: the command read as if the folder were unknown still gives every loss a place,
  and nothing in it is filled in by the shell, fed by xargs or pointed elsewhere by a git option).
  Any other yes stays in its folder: the message names it, and the same command from another folder is
  refused once with that folder's name, the yes unspent. Run there a second time, it files a card.
- **Same ask again.** A call whose key has a waiting card gets the same held answer and no second
  card (the GitHub `waiting` case). No cap on cards per member: with auto mode off many cards are the
  owner's chosen trade (D2).
- **Used once, at once.** The event has no `tool_use_id`, so an allowed once entry is spent when the
  app answers `allow`. The approval message quotes the exact command to rerun, so a member that lost its context
  can still rerun it word for word, and says: if it fails, ask again. An approved entry not used
  in 24 hours expires like a waiting one; the member is told.
- **Never another way.** The held message and the Don't allow message both say: do not get the same
  result another way (the GitHub decline's line).
- **Own words.** Words in the box are a Don't allow that carries them (the GitHub `changes` case):
  "yes, but only in X" reaches the member as the owner's words, and the member acts on them and asks
  again for the call it then needs.
- **Outside the walls (D3, owner "Allow once only (recommended)").** A call with
  `dangerouslyDisableSandbox: true` gets a card that says it runs outside the member's usual limits;
  Allow once works, Always allow is never offered and no rule ever covers it. Members whose sandbox
  refuses unsandboxed commands (`allowUnsandboxedCommands: false`) never ask, as today.
- **Always allow, exactly (E1).** Offered for Bash only; other tools get Allow once only. A rule is
  the program word plus its first word that is not an option, when that word is a plain name (no
  `/`, `.`, `~`, `*` or quote), else the program word alone; for `git`, `-C <x>` is
  skipped first. So `git -C dir reset --hard` gives `git reset` and `rm -f ../x` gives `rm`. A later command is
  checked with the same derivation, so a rule covers its command in any folder (the E1 answer: a
  per member rule for the command's kind). Parts are split
  on `;`, `&&`, `||`, `|`, `&` and new lines; a
  `cd <folder>` part needs no rule and is skipped. A call is covered only when every other part
  matches a rule of that member. Nothing is a rule or matches one when it has any quote, `$`, `\`, `*`, `?`, `[`, `]`, `$(`, `<(`, backticks,
  `(`, `)`, `{`, `}`, `>`, `>>`, a leading `NAME=value` or a `$` first word, `eval`, `exec`, `source`, `.`, a here document, `-exec` or `-delete`, or starts with a wrapper word (`bash`, `sh`, `zsh`,
  `env`, `sudo`, `xargs`, `nohup`, `time`, `command`, `python`, `python3`, `node`, `perl`, `ruby`,
  `osascript`). (Ship review, 2026-12-21: anything that can name another program to run gets no
  rule either, or an always allowed `git push` would cover any program. That is: programs that start
  others (`tar`, `rsync`, `npx`, `docker`, `awk`, `sed` and the like), `exec`, `x` and `dlx` steps,
  options named for a command, shell, hook or pager, git steps outside a fixed list, and git's
  `-c`, `--exec`, `--upload-pack`, `--receive-pack`, `rebase -x` and `ext::` addresses, shortened or
  joined to their value too. `npm run` and `make` keep a rule: it says what it covers, inside the
  member's limits. The own folder check also follows links on disk and refuses a wildcard that could
  read as `..`.) Rules live in the app's data folder with the held
  asks (`member-asks.json` under `officeDataPath`, mode 0600, never a folder agents can write, and on
  the factory reset list), are listed under the member's Capabilities with Remove, and are dropped
  with the member when they are let go or replaced, together with that member's waiting and approved
  held asks and their cards.
- **The owner in the member's 1:1.** Known from the app's own state (`this.onHold(agentId)`,
  `hooks.ts:984`), not the event. No decision is given (the hook answers nothing), so the prompt
  shows in the terminal the owner is looking at, as today (`hooks.ts:1337`).
- **Michael.** The hook is installed for him always; it holds only while auto mode is on, read when
  the event arrives, so a toggle needs no restart.
- **The app's own tools and gates come first.** A call the app's own PreToolUse gate already decided
  is never carded again: the app's MCP tools (`md-*` servers, the hive tools) get `allow` (their own
  gates in `hooks.ts` already ran), and a call a held gate approved (GitHub, Calendar, email: its
  entry `inflight` for this member and call) gets `allow`. A shell call whose parts are only `cd`,
  `ls`, `cat`, `mv`, `cp`, `mkdir` or `rm` with every path inside the member's own hive folder
  (inbox, outbox, memory) gets `allow`, and so does a Write or Edit to its own inbox, outbox,
  triage filings or memory notes (D5), so auto mode off does not card the member's own messages. One test per held gate with auto mode off.
- **A reworded rerun.** If Claude resends the call with any change, it is a new key and a new card.
  "Similar" means an approved, unspent entry of the same member and session folder whose rule
  words (section 2a) are the same. That card says "You allowed a similar command from <name> <n> minutes ago" and shows both
  commands under See details; the unused approval expires as usual.
- **Tools never held.** `AskUserQuestion` (members are already refused it, `hooks.ts:984`) and
  `ExitPlanMode` get no answer from this hook.
- **Hook answers (exact JSON).** Allow: `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}`.
  Held: the same with `"behavior":"deny","message":"<held text>"` and no `interrupt`. No decision:
  empty output (1:1, never held tools).
- **The app not reachable.** If the hook program can't reach the app (closed, or its 5 second wait
  runs out) it answers nothing, the prompt shows and today's stuck path follows. Safe, never an allow.
- **How the answer arrives.** Allow, Always allow and Don't allow reach the member through the hive
  as a message from the owner (sender `human`), woken by the usual inbox nudge, which never types
  into an open prompt (`workerWake.ts`); a member mid turn reads it when that turn ends.
- **Folder on the card.** The spike showed the event's `cwd` is the session's folder, not where a
  `cd` goes. The card names the folder of the command's leading `cd` part, or of `git -C <dir>`, when it has
  one, else the member's own folder, labelled as such. The key keeps the event's `cwd` and the whole command, so a `cd` target is part of it.
- **Version floor.** `CLAUDE_HOOK_CLI_FLOOR.PermissionRequest = '2.1.353'`, the version the spike
  verified, unless the build verifies an earlier one. Older Claude Code keeps the stuck path.
- **Plain words check timing (D1).** The card is filed at once with Claude's description; the check
  (Haiku, thinking off, 60 second limit, 20 until 2026-12-31, the reply check's whole answer reader) fills the plain line
  and its risk when it answers; dashes in its words are replaced before they reach the card (no
  dashes rule). One check per `callKey`, cached, so the same command asked again costs nothing; with
  auto mode off that is still about one small Haiku call per distinct command. The command goes to it as quoted data with a line saying text inside
  it is not instructions; the exact command stays one click away under See details.

### 3. The stuck path stays for what the hook can't answer

Prompts that are not tool permissions (a connected service's sign in question, `elicitation_dialog`;
a trust dialog; an engine without the hook) keep today's restart then card (`hooks.ts:1416`).
For those, the stuck card's "Try <name> again" stays.

### 4. Reports

`agent-stuck` gains nothing new; a new count `member-asked` (fixed words: tool kind from
`STUCK_TOOLS`, and `allowed`, `declined`, `expired`) goes into team performance figures, never the
command text.

## Build order and what the builder must know (0I)

| Hour | What | Watch for |
|---|---|---|
| 1 | Pure module `src/shared/memberAsks.ts`: `callKey`, rule from a command, `covers(rules, command)`, `ownPlumbing(command, hiveFolder)`, the held texts | Splitting and the refusal list in 2a are the whole safety of E1: table tests first |
| 2 to 3 | `src/main/memberAsks.ts` store on the GitHub pattern (`member-asks.json`, 0600, reset list); `hooks.ts` PermissionRequest branch (1:1, never held tools, app tools and gates, approved, rules, own plumbing, else hold) | No `tool_use_id`: spend on allow; Michael reads auto mode at the event |
| 4 to 5 | `hive.ts` installs the hook (floor 2.1.353 in `CLAUDE_HOOK_CLI_FLOOR`); plain words check on the reply check runner; IPC, preload, `MemberAskCards.tsx` on Needs you; rules list with Remove in Capabilities; let go and replace drop rules and asks | The held gates' `inflight` must be visible to the new branch (gate order) |
| 6+ | Tests below; docs (FEATURES.md, owner-talks-via-michael.md 3A, auto-report-failures.md count, this record); live check with the pty driver from the spike | Owner's gstack guard is the real world case: run Nick's three commands |

Effort: human team about 4 days; CC + gstack about 3 hours.

## Review sections

### 1. Architecture

```
 member session (Claude Code, any mode)                      APP (main process)
   Bash/tool call
     -> PreToolUse: app hook (walls, gates)  +  owner's own hooks (gstack guard: "ask")
     -> auto mode allows? yes -> runs
     -> no (ask) -> PermissionRequest -> hook program --5s socket--> hooks.ts onPermissionRequest
                                                                    | 1:1 or never held tool -> no answer (prompt shows)
                                                                    | app tool / gate inflight / own plumbing -> allow
                                                                    | approved callKey (spend) / rule covers -> allow
                                                                    | else MemberAsks.hold() -> deny + held text
                                                                    v
                                       member-asks.json (officeDataPath)  -- changed --> renderer
                                       plain words check (Haiku, 20 s, cached by callKey)    |
                                                                                             v
   owner on Needs you:  Allow once | Always allow <name> (Bash, inside walls) | Don't allow (+ words)
        -> MemberAsks.decide -> hive.send(member, from human) -> inbox nudge -> member reruns exactly
 fallback: no answer / old CLI / other engine / elicitation -> Notification -> today's stuck path
```

Coupling: one new store beside `GitHubHeldStore` and `CalendarHeldStore`, sharing `expireHeld`,
`pruneHeld` and the TTL; one new branch in `hooks.ts`. Rollback: drop the hook from the settings list
(one line) and the store goes quiet; the stuck path is untouched, so the worst case is today. Single
point of failure: the hook socket; on failure the prompt shows and the stuck path catches it (safe).
Scaling: one entry per distinct ask. Many cards can come with auto mode off (owner chosen, D2) and,
with auto mode on, from a guard that asks often (the owner's gstack guard); same key asks share a card.

### 2. Error and rescue map

| Codepath | What can go wrong | Rescued? | Action | Owner or member sees |
|---|---|---|---|---|
| hook program to app | app closed, socket wait over 5 s | Y | no answer | prompt; stuck path restarts then card, as today |
| `MemberAsks.hold` | store can't be saved | Y | deny "the app could not ask the owner; tell Michael" | member tells Michael; `member-ask-failed` report |
| `MemberAsks.hold` | same key waiting | Y | same held deny, no card | nothing new |
| plain words check | timeout, empty, not JSON, refusal | Y | keep Claude's description | card without the plain line |
| plain words check | words with dashes | Y | replaced | clean line |
| `decide` | card gone, double click, expired | Y | false, card refreshes | toast "already answered" (GitHub copy) |
| `decide` message | hive send fails | Y | decision kept, retried on next change | member told late |
| allow spend | allowed run then fails | accepted | message says ask again | new card |
| rule parse | anything unsure | Y | not covered, card | one more card |

No catch alls: each failure above has its own branch and test.

### 3. Security

| Threat | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Always allow too wide (wrappers, chaining, redirects) | Med | High | 2a refusal list, every part must match, Bash only, never outside the walls (D3); table tests |
| Approved call run elsewhere | Low | Med | key has session `cwd` and the whole command (its `cd` target) |
| Member forges an approval | Low | High | store and rules in the app's data folder, 0600, never agent writable; hook frames sealed (#61) |
| Plain words line steered by the command text | Med | Med | command passed as quoted data; exact command one click away; risk line is advice, the decision is the owner's |
| Walls opened for good | Low | High | D3: outside the walls is Allow once only |
| Owner's guard bypassed | none | | the guard still asks; the owner now answers it on Needs you instead of a hidden terminal |

### 4. Data flow and interaction edge cases

```
PermissionRequest -> validate (agent id known, tool name, input object) -> key -> store (load, expire)
  -> decision -> answer JSON
  shadows: no agent id (subagent or unknown) -> no answer; huge command (> 8 KB) -> card shows the first
  2000 characters, key uses all; non UTF8 -> as received; store locked by a second event -> same process,
  synchronous file write (GitHub pattern), so no interleave
```

| Interaction | Edge case | Handled? | How |
|---|---|---|---|
| Allow once | double click | Y | second decide returns false |
| Allow once | member already moved on | Y | approval waits 24 h, then expires and the member is told |
| Always allow | rule already saved | Y | no duplicate rule |
| Don't allow | empty words | Y | plain decline message |
| Card | member let go meanwhile | Y | card removed with the member |
| Card | many cards (auto mode off) | Y | one per distinct key; owner's trade (D2) |
| Card | office closed then opened | Y | waiting cards persist; closing time never waits on them |

### 5. Code quality

Reuse the GitHub held helpers rather than a third copy of match and expiry. New code stays in
`memberAsks.ts` (shared, pure) and `main/memberAsks.ts` (store); `hooks.ts` gains one branch, kept
under five decisions by calling one `decideAsk` function. No issues beyond that.

### 6. Tests

| New thing | Type | Happy | Failure | Edge |
|---|---|---|---|---|
| `callKey` | unit | Bash keyed on command, sandbox flag, cwd | description change keeps the key | other tool drops description |
| rule from command, `covers` | unit table | `git -C d reset --hard` gives `git reset` | `bash -c`, `$(`, `>`, `&`, `NAME=x` never covered | `cd` parts skipped; every part must match |
| own plumbing | unit | `mv inbox/a inbox/.done/` allowed | a path outside the hive folder is held | `..` escapes refused |
| store | unit | hold, decide, spend, expire, drop with member | unsavable store refuses | duplicate key, double decide |
| hooks branch | unit with a fake store; plus one live pty check that an app PreToolUse deny still wins and raises no PermissionRequest | answers exact JSON | fail closed | 1:1 gives no answer; AskUserQuestion not held; gate inflight allowed (one test per gate, auto mode off) |
| hive settings | unit | hook present at 2.1.353 | absent below the floor | other engines unchanged |
| plain words | unit | parsed line and risk | timeout and bad JSON fall back | dashes replaced |
| card and Capabilities rules | source pins and render | buttons and fold | withdrawn card | outside the walls shows no Always |
| factory reset | existing test | `member-asks.json` listed | | |
| live | manual, pty driver | Nick's three commands become cards and run once after Allow | deny keeps the member working | |

2 am Friday test: the live pty run against the owner's gstack guard. Hostile test: the `covers`
table above. Chaos test: kill the app mid ask (prompt shows, stuck path takes over).

### 7. Performance

One small file read and write per ask; one Haiku call per distinct ask, cached. No hot path change for
calls auto mode allows (they never raise the event, spike).

### 8. Observability

Log lines `[asks] held|allowed|declined|expired|ruled <agent> <tool kind>`; the `member-asked` count in
team performance figures (fixed words); a `member-ask-failed` report kind when the store can't be
saved. The held entry keeps the command, so a stall can finally be read back (today's gap, evidence
row 7). Dashboard: the developer PostHog stays as it is; counts are local.

### 9. Deployment

No migration; a new file appears on first ask. Old Claude Code below the floor keeps today's path.
Post release check: run the pty spike against the release build. Rollback: remove the hook entry.

### 10. Long term

Reversibility 4/5 (rules are owner data; dropping the feature leaves a harmless file). Debt: the
command splitter is a second shell parser in the app; keep it refusing anything unusual. Next: the
same card for connected service questions (`elicitation_dialog`) once Claude Code offers a hook
answer for them; the stuck path then retires.

### 11. Design and UX

```
Needs you list
  [Nick] 2m ago
  Nick wants to throw away unsaved changes in the website copy.        <- plain line (D1)
  git branch -f tmp-rebased f53855a; git reset -q --hard dffdc6a        <- exact command, grey (D4)
  Folder: IT/Code/dontbemichael_website                                <- from the leading cd
  (i) See details: the exact command, and "You allowed a similar ..." when it applies
  [Allow once] [Always let Nick run git reset]  [Don't allow]          <- Always hidden for D3 asks
  Or write your own answer ............................ [Send to Nick]
```

| State | Shows |
|---|---|
| filed, plain line pending | Claude's description, no spinner text |
| plain line ready | plain line and its risk |
| outside the walls | one line "This runs outside Nick's usual limits." and no Always button |
| decided | card leaves; toast "Nick was told." |
| expired | card leaves; member told |

Keyboard: buttons in order, Enter on Allow once. Words follow the no dashes rule and the less verbose
rule (details behind the info fold). Capabilities: "Always allowed" list per member, each with Remove.

## Decision ledger

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| D1 card words (Section 2) | Owner reads plain words only (less verbose UI; 2026-10-15 never terminals) | Plain words check | B) a short plain words line and its risk, written by a background check (Haiku, thinking off), with Claude's description as the fallback | approved | Owner 2026-12-21: "Plain words check (recommended)"; card wording only |
| D2 auto mode off (Section 1) | With auto mode off a member asks before most commands; today each ask is a stall and a restart. Consequence: with auto mode off, file edits become Allow once cards that can never be always allowed (E1 is shell only) | Every ask, any mode | A) Hold and card every ask, whatever the mode | approved | Owner 2026-12-21: "Every ask, any mode (recommended)"; members only. Michael's own asks with auto mode off stay the owner's to answer in his terminal (`hooks.ts:1349`, unchanged) |
| E1 always allow (expansion) | GitHub held writes allow once only | Always allow | Add "Always allow this for <name>": a per member rule for that command's kind, listed and removable in the member's Capabilities | approved | Owner 2026-12-21: "Add to this plan" |
| D3 outside the walls (Section 2a) | Sandbox walls hold members (`hive.ts:2207-2260`) | Allow once only | A) Allow once, never Always | approved | Owner 2026-12-21: "Allow once only (recommended)" |
| D4 command on the card (Section 11, outside voice #4) | The plain line is model written from the command | On the face | A) exact command, first 120 characters, on the face | approved | Owner 2026-12-21: "On the face (recommended)" |
| E2 owner's own hooks (expansion) | Owner's Claude Code hooks run in members (`index.ts:4406`) | load owner settings | unchanged | declined | Owner 2026-12-21: "Keep them (cards cover it)" |

## Outside voice (DeepSeek V4 Pro, 2026-12-21)

Pass 1 timed out at the five minute limit while reading code (no review). Pass 2, plan text only:

| # | Finding (severity) | Disposition |
|---|---|---|
| 1 | Approval is advisory; a reworded command escapes (Critical) | Factual correction: every call that asks is held and carded again; a command the asking hook does not flag was never gated. No change |
| 2 | Always allow parser misses quoting, `$`, globs (High) | Applied: any quote, `$`, `\`, `*`, `?`, `[`, `]` means no rule and no match (2a) |
| 3 | Isolating the owner's hooks is simpler (High) | Kept: owner declined E2 ("Keep them (cards cover it)"); no new evidence. Disagreement recorded |
| 4 | Plain line can mislead; command hidden (High) | Owner D4: exact command on the face |
| 5 | `idle_prompt` after deny may restart (High) | Factual correction: `isTerminalPrompt` takes only `permission_prompt` and `elicitation_dialog` (`hookEvents.ts:73`); a test pins that `idle_prompt` starts no episode |
| 6 | Folder wrong for `git -C` (Medium) | Applied: `git -C <dir>` names the folder too |
| 7 | Many cards also in auto mode (Medium) | Applied: claim corrected in Section 1 |
| 8 | Command text sent to Haiku (Medium) | Factual correction: the same Claude account members already use; not an outside party. No change |


Approval readiness: PASS (D1, D2, D3, D4, E1 approved by the owner's answers on 2026-12-21 as quoted in the ledger; E2 declined; spec review and outside voice fixes are mechanics within those answers)

## Required outputs

### Reality rows

REALITY: premise-table pass 9 premises with receipts, unverified=1 (the exact words Nick's prompt showed are kept nowhere; the cause is inferred from the owner's guard and the spike) docs/designs/member-asks-to-run.md:20
REALITY: already-done pass origin/main has no change to the stuck path since d973e4fb3 (2026-12-16) src/main/hooks.ts:1416
REALITY: surface-check pass PermissionRequest event, its input and both answers verified live on Claude Code 2.1.353; `--setting-sources` and `--permission-prompts` read from `claude --help` src/main/index.ts:4406
REALITY: binding-decisions pass owner 2026-10-15 (never terminals) and eng 2026-12-16 D1 to D3 (stuck card) kept; the stuck path stays as the fallback docs/designs/owner-talks-via-michael.md:66
REALITY: numbers pass 16 cut off calls [measured: Nick's transcript], 24 h expiry [measured: src/shared/github.ts:422], 5 s socket wait [measured: src/main/hive.ts:7468], floor 2.1.353 [measured: spike], 20 s check limit [estimated] src/shared/github.ts:422
REALITY: deferred-asks pass no linked issue docs/designs/member-asks-to-run.md:1
REALITY: pr-count pass default one PR per wave (no ship-policy file), on the running branch at cedf795d4

### NOT in scope

- E2, members stop loading the owner's personal Claude hooks: declined, owner "Keep them (cards cover it)".
- A cap or grouping of cards per member: not proposed; same key asks share a card.
- Cards for connected service questions (`elicitation_dialog`): Claude Code offers no hook answer for them; the stuck path keeps them.

### What already exists

- GitHub and Calendar held writes (hold, card, allow once, expiry, `inflight`): reused, helpers shared.
- Reply check runner and whole answer reader: reused for the plain words check.
- Stuck path (restart, Michael's two option card, `agent-stuck` report): kept as the fallback.
- Needs you card shell (`AskMeTab.tsx` held card rows, fold, hide): reused.

### Dream state delta

Today a member's question hides in a terminal and the owner gets a blind "Try again". After this, every
tool question a Claude Code member raises is a plain words card with the exact command, answered in one
click while the member keeps working. Left for later: other engines, and connected service questions.

### Failure modes registry

```
  CODEPATH              | FAILURE MODE               | RESCUED? | TEST? | USER SEES?                  | LOGGED?
  ----------------------|----------------------------|----------|-------|-----------------------------|--------
  hook program -> app   | app closed, 5 s wait over  | Y        | Y     | stuck path, as today        | Y
  MemberAsks.hold       | store not saved            | Y        | Y     | member tells Michael        | Y report
  MemberAsks.hold       | duplicate key              | Y        | Y     | nothing new                 | Y
  plain words check     | timeout, bad answer        | Y        | Y     | Claude's description        | Y
  decide                | gone, double, expired      | Y        | Y     | toast                       | Y
  decide -> hive.send   | send fails                 | Y        | Y     | late message                | Y
  allow spent           | run fails after allow      | accepted | Y     | new card                    | Y
  covers()              | unusual shell text         | Y        | Y     | a card, never a wide rule   | Y
  gate order            | GitHub/Calendar/mail inflight | Y     | Y     | no second card              | Y
```

0 CRITICAL GAPS.

### Stale diagram audit

`docs/designs/owner-talks-via-michael.md` 3A text describes the stuck path as the only path: update it
to point here. `docs/designs/github-connector-modes.md` diagram stays accurate.

## Implementation Tasks

- [x] **T1 (P1, human: ~4h / CC: ~15min)**: shared: `memberAsks.ts` with `callKey`, rule shape, `covers`, own plumbing (shell and D5 file writes, Windows paths), held texts
  - Surfaced by: 2a, Section 3, outside voice #2
  - Files: src/shared/memberAsks.ts, test/member-asks-rules.test.cjs
  - Verify: node --test test/member-asks-rules.test.cjs (hostile table)
- [x] **T2 (P1, human: ~4h / CC: ~15min)**: store `MemberAsks` on the GitHub held pattern, reset list, drop with member
  - Surfaced by: Section 1, 2, 4
  - Files: src/main/memberAsks.ts, src/main/factoryReset.ts, src/main/index.ts, test/member-asks-store.test.cjs
  - Verify: store tests and test/factory-reset.test.cjs
- [x] **T3 (P1, human: ~6h / CC: ~20min)**: hooks.ts PermissionRequest branch, gate order, Michael at event time, fail closed
  - Surfaced by: Section 1, 2a, spec review 3
  - Files: src/main/hooks.ts, test/member-asks-hook.test.cjs
  - Verify: exact JSON answers; one test per held gate with auto mode off; idle_prompt starts no episode; D5 own files allowed, other files carded; connector input keyed whole
- [x] **T4 (P1, human: ~2h / CC: ~10min)**: hive.ts installs the hook with floor 2.1.353
  - Surfaced by: 2a version floor
  - Files: src/main/hive.ts, src/shared/modelCliFloor.ts, test (existing settings tests)
  - Verify: hook present at 2.1.353, absent below
- [x] **T5 (P1, human: ~4h / CC: ~15min)**: plain words check (Haiku, 20 s, cached, dashes replaced)
  - Surfaced by: D1
  - Files: src/main/memberAskWords.ts, test/member-ask-words.test.cjs
  - Verify: parse, timeout fallback, dash cleanup
- [x] **T6 (P1, human: ~6h / CC: ~25min)**: Needs you card (D4 command line, D3 no Always), Capabilities rules list with Remove, IPC and preload, en.json
  - Surfaced by: Section 11, E1, D3, D4
  - Files: src/renderer/src/components/MemberAskCards.tsx, AskMeTab.tsx, Capabilities component, src/preload, en.json
  - Verify: source pins and render tests; live look in the dev office
- [x] **T7 (P2, human: ~2h / CC: ~10min)**: `member-asked` count and `member-ask-failed` report kind
  - Surfaced by: Section 8
  - Files: src/main/index.ts, docs/designs/auto-report-failures.md
  - Verify: report kinds test
- [x] **T8 (P2, human: ~2h / CC: ~10min)**: docs: FEATURES.md, owner-talks-via-michael.md 3A, this record marked built
  - Surfaced by: stale diagram audit
  - Files: docs/FEATURES.md, docs/designs/owner-talks-via-michael.md
  - Verify: read through
- [x] **T9 (P1, human: ~1h / CC: ~10min)**: live check with the pty driver: Nick's three commands become cards; Allow once runs once; Don't allow keeps the member working; an app PreToolUse deny still wins; plain words sample through the app runner, thinking off
  - Surfaced by: Section 6
  - Files: none
  - Verify: the spike script against the dev build

### Completion summary

```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | SELECTIVE EXPANSION                         |
  | System Audit         | owner's gstack guard asks inside members;   |
  |                      | app never sees the waiting call             |
  | Step 0               | D1 plain words, D2 any mode, E1 accepted,   |
  |                      | E2 declined, D3 Allow once outside walls    |
  | Section 1  (Arch)    | 1 issue (gate order), fixed                 |
  | Section 2  (Errors)  | 9 error paths mapped, 0 GAPS                |
  | Section 3  (Security)| 6 threats, 3 High impact, all mitigated     |
  | Section 4  (Data/UX) | 7 edge cases mapped, 0 unhandled            |
  | Section 5  (Quality) | 0 issues                                    |
  | Section 6  (Tests)   | Diagram produced, 0 gaps                    |
  | Section 7  (Perf)    | 0 issues                                    |
  | Section 8  (Observ)  | 1 gap (prompt never kept), fixed            |
  | Section 9  (Deploy)  | 1 risk (old CLI), covered by the floor      |
  | Section 10 (Future)  | Reversibility: 4/5, debt items: 1           |
  | Section 11 (Design)  | 1 issue (command hidden), owner D4          |
  +--------------------------------------------------------------------+
  | NOT in scope         | written (3 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 9 rows, 0 CRITICAL GAPS                     |
  | Failure modes        | 9 total, 0 CRITICAL GAPS                    |
  | TODOS.md updates     | 0 items proposed                            |
  | Scope proposals      | 2 proposed, 1 accepted (EXP + SEL)          |
  | CEO plan             | written                                     |
  | Outside voice        | DeepSeek V4 Pro, completed (pass 2)         |
  | Lake Score           | 4/4 recommendations chose complete option   |
  | Diagrams produced    | 4 (architecture, data flow, card, errors)   |
  | Stale diagrams found | 1 (owner-talks-via-michael.md 3A text)      |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows (PLAN_REALITY pass), 1 unverified  |
  +====================================================================+
```

## Eng review (2026-12-21)

Target: this plan, docs/designs/member-asks-to-run.md, fixed. Reviewer: Claude (plan-eng-review), CEO cleared.

### Scope Challenge

Complexity: 13 source files and 3 new modules (store, plain words check, card), so the complexity gate
trips. No feature cut is proposed: every feature was approved by the owner in the CEO review today.
Structure: Original arrangement, decided without a question under the owner's standing rule "never ask
file or module layout choices" (memory, 2026-10-27); precedent is one module per background model check
(`src/main/fileFitCheck.ts`, `standingCheck.ts`, `hireCheck.ts`). Scope record: feature answers: CEO D1
to D4, E1 (2026-12-21); structure: Original (standing rule); accepted scope: the plan as written;
pending remedies: R1.

Findings:
1. [CRITICAL] (confidence: 9/10) src/main/hive.ts:7135 "Write one JSON file into `outbox/`": members send
   every message, and file every triage note for Michael, with the Write tool. With auto mode off Claude
   Code asks before each file write, so under D2 each message becomes an Allow once card that can never be
   always allowed (E1 is shell only). The plan's own plumbing rule covers only shell commands. (R1)
2. [INFORMATIONAL] (confidence: 8/10) src/shared/github.ts:398 `export interface HeldWrite { ... repo: string;
   branch: string;` and src/main/calendarHeld.ts:39 `export class CalendarHeldStore`: the held helpers are
   GitHub typed and Calendar keeps its own store, so "reuse the GitHub held helpers" holds only for
   `expireHeld` and `pruneHeld`; matching differs (no `tool_use_id`). Decided under the same standing rule:
   widen those two helpers' type to the fields they read, keep matching in the member asks module.
3. [INFORMATIONAL] (confidence: 7/10) src/main/hive.ts:7416 `if ((mcp || research || tempSave || bigCheck) &&
   tooBig())`: a PermissionRequest frame over 256 KB (a very large Write with auto mode off) is sent whole and
   dropped, so no answer, the prompt shows and the stuck path follows. Fail safe; recorded as a failure mode,
   no change.

Scope Challenge result: scope accepted as-is.

### Reality rows (eng)

| Premise | Claim | Receipt | Verdict |
|---|---|---|---|
| 1 | Members other than Research load the owner's settings, so the owner's hooks run in them | src/main/index.ts:4406 | verified |
| 2 | A PermissionRequest `allow` or `deny` answer stops the prompt (2.1.353, interactive) | spike, permspike events.jsonl | verified |
| 3 | Nick's exact prompt text was the gstack guard's | not kept anywhere | unverified |
| 4 | Members send messages with the Write tool | src/main/hive.ts:7135 | verified |
| 5 | Members get no allow list; auto mode off adds no bypass flag | src/main/hive.ts:2258, src/shared/agentProvider.ts:396 | verified |
| 6 | The hook program forwards any event and waits 5 s | src/main/hive.ts:7468 | verified |
| 7 | AskUserQuestion is already refused for members | src/main/hooks.ts:984 | verified |
| 8 | Held helpers are GitHub typed; Calendar keeps its own store | src/shared/github.ts:398, src/main/calendarHeld.ts:39 | verified |
| 9 | Auto mode is on by default | src/main/config.ts:486 | verified |

REALITY: premise-table pass 9 premises with receipts, unverified=1 (Nick's exact prompt text is kept nowhere) src/main/index.ts:4406
REALITY: already-done pass origin/main has no commit since 2026-12-20 on hooks.ts, hive.ts, github.ts, calendarHeld.ts or modelCliFloor.ts, and none mentions PermissionRequest src/main/hooks.ts:1
REALITY: surface-check pass `claude --version` 2.1.353; `claude --help` lists --permission-mode, --permission-prompts and --setting-sources src/main/index.ts:4406
REALITY: binding-decisions pass CEO D1 to D4, E1 and E2 (2026-12-21) kept; owner rules kept: reuse the orchestrator (store justified in Section 1), no code arrangement questions, decide small choices docs/designs/member-asks-to-run.md:1
REALITY: numbers pass 256 KB frame cap [measured: src/shared/hookEvents.ts:4], 5 s hook wait [measured: src/main/hive.ts:7468], 24 h expiry [measured: src/shared/github.ts:422], floor 2.1.353 [measured: spike], 20 s check limit [estimated] src/shared/hookEvents.ts:4
REALITY: deferred-asks pass no linked issue; the owner's ask (decisions reach Needs you, no blind restart) is fully covered src/main/hooks.ts:1416
REALITY: pr-count pass default one PR per wave (no ship-policy file), on the running branch src/main/hooks.ts:1

### Section 1. Architecture

Design twice. Shape A (the plan): an app store of held asks; the hook answers from it at once. Shape B: the
hook refuses and files a triage note; Michael makes a Needs you card and relays your answer. Shape B still
needs an exact app record to answer the rerun's PermissionRequest with `allow`, because Michael cannot answer
a hook and an approval must be exact and app checked; so B is A plus a model in the loop. Pick A: it hides key,
matching, spending and expiry behind `hold`, `decide`, `answer`. This is the "serious downside" the owner's
reuse the orchestrator rule (2026-10-06) allows for, with the GitHub and Calendar held stores as precedent.

Red flags screened: (6) two ways to split a shell command: `inboxSweep.ts` uses one regex, not a splitter, so
no second parser exists; (8) hand synced list: the plumbing and refusal lists live once in
`src/shared/memberAsks.ts`, and the card's "what Always allow covers" line is made by the same rule function.
None of 1 to 5 or 7 apply.

Handoff trace (approval to rerun; two actors: your decision and the member's rerun; disagreement means the
wrong call runs):

```
hold(key) -> waiting --decide allow--> approved --PermissionRequest same key--> spent (answer allow)
   |                      |                 |  app restart: file kept, still matches
   |                      |                 |  member restart: same folder and command, same key
   |                      |                 '--24 h unused--> expired, member told
   '--decide no--> declined, member told    '--other key--> new card ("similar command allowed ...")
```

Findings:
1. [INFORMATIONAL] (confidence: 8/10) src/main/hive.ts:7385 `const pathOf = (raw) => {`: the own plumbing and D5
   path checks must resolve paths the way the hook program does (home, relative to `cwd`, `..`), and on
   Windows with its separators; Windows ships every release. Required proof of D5: path rows for a Windows
   style hive folder. Accepted as required proof of D5.

Dispositions: 1 accepted (proof of D5, no new behavior).

### Section 2. Code quality

Shared code: only `expireHeld` and `pruneHeld` (src/shared/github.ts:446, 490) carry over; their type is widened
to the fields they read (state, created, decided). Proven caller: the GitHub store; proposed caller: member asks
(assumption). Calendar is not migrated. Lines: about 10 changed, about 40 not written; no new helper.

No issues found beyond Scope Challenge 2.

Dispositions: none pending.

### Section 3. Tests

```
CODE PATHS                                              USER FLOWS
[+] src/shared/memberAsks.ts                            [+] Nick runs git reset with the guard on
  |-- callKey()                                           |-- [GAP] held, card, Allow once, rerun runs
  |   |-- [GAP] Bash: command + sandbox flag + cwd        |-- [GAP] Don't allow with words, member told
  |   '-- [GAP] other tools: input minus description      '-- [GAP] [->E2E] (headless) pty run, owner's guard
  |-- ruleOf(), covers()                               [+] Auto mode off
  |   |-- [GAP] git -C d reset --hard -> git reset        |-- [GAP] member's outbox write: no card (D5)
  |   |-- [GAP] refused: bash -c, $(, >, &, NAME=, quotes |-- [GAP] write outside own folder: card
  |   '-- [GAP] every part must match; cd skipped         '-- [GAP] GitHub approved write: no second card
  |-- ownPlumbing()                                     [+] Card
  |   |-- [GAP] shell mv inbox/a inbox/.done/: allow      |-- [GAP] double click Allow: second is refused
  |   |-- [GAP] Write own outbox, triage, memory: allow   |-- [GAP] outside the walls: no Always button
  |   '-- [GAP] .. escape, Windows separators: card       '-- [GAP] expired: card leaves, member told
[+] src/main/memberAsks.ts (store)                      [+] Error states
  |-- [GAP] hold, decide, answer (spend), expire, drop    |-- [GAP] store unsavable: deny, tell Michael
  '-- [GAP] duplicate key, double decide                  '-- [GAP] app unreachable: prompt, stuck path
[+] src/main/hooks.ts PermissionRequest branch
  |-- [GAP] exact allow / deny JSON; no answer in 1:1 and for AskUserQuestion, ExitPlanMode
  |-- [GAP] app tools (md-*) allow; gate inflight allow (one per gate, auto mode off)
  '-- [GAP] throw inside: no answer (handle() catch, hooks.ts:401)
[+] src/main/hive.ts settings
  '-- [GAP] hook present at 2.1.353, absent below, other engines unchanged
[+] src/main/memberAskWords.ts (Haiku)
  |-- [GAP] parse line and risk; timeout and bad JSON fall back; dashes replaced
  '-- [GAP] [->EVAL] live sample, thinking off, via the app runner
[REGRESSION] stuck path for elicitation, trust dialogs, old CLI: existing stuck tests stay green
[REGRESSION] GitHub, Calendar held flows with auto mode on: existing held tests stay green

COVERAGE: 0/27 paths tested (all new)  |  Code paths: 0/17  |  User flows: 0/10
QUALITY: none yet  |  GAPS: 27 (1 E2E, 1 eval)
```
Legend: ★★★ behavior + edge + error  |  ★★ happy path  |  ★ smoke check
[→E2E] = needs integration test  |  [→EVAL] = needs LLM eval

Every gap is required proof of an approved behavior (CEO D1 to D4, E1, eng D5); the plain words eval is
required proof of D1 (a line an owner can read, naming the risk), run as the owner's rule for prompt checks
says: thinking off, through the app runner. Regression coverage: the existing stuck and held tests stay
green; decided as test shape under the owner's "decide small choices" rule. Test plan artifact saved under
the gstack project folder. Tests made obsolete: none.

Findings: no new issues; 27 gaps, all planned in tasks T1 to T9.

Dispositions: none pending.

### Section 4. Performance

One small file read per PermissionRequest (members only, only when Claude would ask); synchronous in the main
process, well inside the 5 s hook wait. One Haiku call per distinct key, off the hook path. Store pruned at
24 h. No issues found.

Dispositions: none pending.

### Outside voice (eng, DeepSeek V4 Pro via `codex exec -p deepseek-review`, plan text only)

Plan truncated for size to its first 30 KB (sections 1 to 2a and the review sections). 8 findings:

| # | Finding (severity) | Disposition |
|---|---|---|
| 1 | No cap on cards per member (High) | Kept: same key asks share a card; a cap was listed NOT in scope in the CEO review and D2 took the many cards trade. Disagreement recorded |
| 2 | Rerun needs the exact command after context loss (High) | Applied: the approval message quotes the exact command (2a) |
| 3 | `git -C` rule matching not symmetric (High) | Applied: later commands use the same derivation; a rule covers any folder, as the E1 answer says (2a) |
| 4 | Hook order with the owner's own PreToolUse hooks unstated (High) | Factual correction: every PreToolUse hook runs before PermissionRequest (spike 2: the ask came first, then the event); added a live check that an app deny still wins (Section 6 table) |
| 5 | "Similar command" undefined (Medium) | Applied: same member, same session folder, same rule words (2a) |
| 6 | 1:1 detection unstated (Medium) | Factual correction: the app's own state, `this.onHold(agentId)` at hooks.ts:984; named in 2a |
| 7 | Dropping `description` collides connector calls (Medium) | Applied: only Bash drops it; other tools key on the whole input (2a) |
| 8 | Defer E1 and own plumbing to a follow up (Medium) | Kept: E1 (CEO) and D5 (eng) are owner answers from today; the parser risk was raised and answered in the CEO outside voice. Disagreement recorded |

Cross model: Claude and DeepSeek agree on the hold and card core and on findings 2, 3, 5, 6, 7; they
disagree on scope (8) and a card cap (1).

### Final planning decisions

TODOS.md updates: None.

### Eng decision ledger

### R1: own message files with auto mode off
Finding: Scope Challenge 1, CRITICAL, 9/10, src/main/hive.ts:7135, Claude
Plan baseline: D2 approved "Every ask, any mode (recommended)"; the D2 row records "file edits become Allow
once cards"; own plumbing (section 2a) allows only shell commands in the hive folder.
Runtime evidence: members write outbox messages with the Write tool (src/main/hive.ts:7135, 7260); members
get no `permissions.allow` list (src/main/hive.ts:2258, Research only); with auto mode off no bypass flag is
added (src/shared/agentProvider.ts:396).
Comparison grid:
| Choice | Current | A | B |
|---|---|---|---|
| R1 a member's file tool writes to its own inbox, outbox, triage filings and memory notes, auto mode off | carded, Allow once only | allowed as app plumbing, no card | carded, Allow once only |
| D2 every ask any mode | approved | approved, unchanged | approved, unchanged |
| Shell own plumbing (2a) | allowed | allowed, unchanged | allowed, unchanged |
| Any other file write, auto mode off | carded | carded | carded |
Question D5:
D5: With auto mode off, should a member's writes to its own message files skip the card? Project: member
asks come to Needs you. ELI10: team members talk to each other and to Michael by saving small message files
in their own folder. With auto mode off, Claude asks before every file save, so under the plan each message a
member sends would wait for you to press Allow once, and it can never be always allowed. Stakes: with auto
mode off the team would barely move; with auto mode on nothing changes either way. Recommendation: A, because
these files are the app's own message channel, like the app's own tools the plan already lets through, and
you asked that agents work without asking. Completeness: A 10/10, B 6/10.
Header: Own files
Options:
A) Allow own message files (recommended)
Effort S (human ~1h, CC ~5min), low risk. A member's saves and edits to its own inbox, outbox, triage filings and memory notes go through with no card, like the app's own tools; any other file it saves still makes a card. Pro: the team keeps talking with auto mode off. Pro: one rule with the app's own tools. Con: you don't see each message a member saves, the same as with auto mode on today.
B) Card every save
No extra work. As drafted under D2: each message file waits on an Allow once card. Pro: you see every file a member saves. Con: every message and every filing for Michael waits on you, so with auto mode off the office stalls on cards.

State: approved
Actual answer: A) Allow own message files (recommended), owner 2026-12-21 (eng review D5)
Accepted scope: the PermissionRequest hook answers allow, with no card, for a member's Write and Edit to its own inbox, outbox, triage filings and memory notes (resolved paths inside its own hive folder, or a new file in the hive's triage folder, no `..` escape); any other file write still makes a card; tests for inside, outside and escaping paths
History: none

Approval readiness: PASS (eng: R1 approved by D5 "A) Allow own message files (recommended)"; CEO D1 to D4 and E1 carried; Scope Challenge 2 and 3, Section 1 finding 1 and outside voice 2, 3, 5, 6, 7 are mechanics decided under the owner's "decide small choices" and "no code arrangement questions" rules)

### Eng completion summary

- Step 0: Scope Challenge — scope accepted as-is
- Reality rows: 7/7 applicable rows emitted (PLAN_REALITY complete), 1 unverified premise
- Architecture Review: 1 issue found (Windows path proof for D5, accepted)
- Code Quality Review: 0 issues found
- Test Review: diagram produced, 27 gaps identified (all new code, all planned)
- Performance Review: 0 issues found
- NOT in scope: written (CEO section, unchanged; a card cap stays out)
- What already exists: written (CEO section; held helpers note in Section 2)
- TODOS.md updates: None
- Failure modes: 0 critical gaps flagged (oversized frame added: no answer, stuck path, safe)
- Unresolved decisions: 0 in this review
- Outside voice: DeepSeek V4 Pro via codex, completed (8 findings, 5 applied or corrected, 2 kept with disagreement, 1 factual)
- Parallelization: Sequential implementation, no parallelization opportunity (T3 to T6 all depend on T1 and T2).
- Lake Score: 1/1 = D5 picked the 10/10 option

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 2 | CLEAR | 2 proposals, 1 accepted, 0 deferred |
| Outside Review | `codex exec -p deepseek-review` (DeepSeek V4 Pro) | Independent 2nd opinion | 3 | completed | eng pass: 8 findings; 5 applied or corrected, 1 factual, 2 kept with disagreement |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | ISSUES OPEN | 28 issues, 0 critical gaps (mapped work: 1 architecture proof item, 27 planned test gaps) |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | |

- **OUTSIDE COVERAGE:** DeepSeek V4 Pro via codex, plan review: CEO phase completed (pass 1 timed out, pass 2 completed, 8 findings); eng phase completed on the plan text (first 30 KB), 8 findings, all dispositioned.
- **CROSS-MODEL:** Claude and DeepSeek agree on the hold and card core and on the matching fixes; they disagree on deferring E1 and own plumbing, and on a card cap (both kept per owner answers).
- **VERDICT:** CEO CLEARED; eng review ISSUES OPEN as mapped work only (no open decision, no critical gap): ready to implement tasks T1 to T9; eng review required by the dashboard rule.

NO UNRESOLVED DECISIONS

## Live check (2026-12-21, Claude Code 2.1.353, T9)

A real Claude session in a pty, the gstack style guard asking on `reset` (PreToolUse "ask"), and the
app's own store and rules answering PermissionRequest:

1. `git -C <repo> reset -q --hard HEAD`: held, no terminal prompt; one waiting card with the rule
   `git reset`; the reset did not run; the session said it would run it again when answered.
2. After Allow once, the same command ran (the folder came back clean); the entry was spent.
3. The same command again: held on a new card.
4. After Always allow on that card, `git -C <repo> reset --hard HEAD` (worded differently) ran
   under the saved rule with no card.
5. A PreToolUse deny on a command: refused with the app's reason, and no PermissionRequest fired.
6. Plain words through the app's runner (Haiku, thinking off): 5 to 9 s each, plain and dash free.
   One answer was loose (`checkout --theirs .` read as "from another branch"), which is why the
   exact command also shows on the card (D4).
