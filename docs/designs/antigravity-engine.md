# Antigravity as a team member engine (issue #782)

Status: Built on the running branch, 2026-12-18, not shipped. Owner chose to bring
Antigravity back (issue #782, "lets build it"), answered Q1 to Q4 the same day (see Owner
decisions), asked for fresh code, not the removed code, and then said to finish building
without the live probes ("no need to test"). Built from Google's agy docs and changelog (CLI
1.6.x) and tested with a stand-in agy; never run against the real CLI. Where a probe would
have chosen between options, the build takes the stricter one (see "Probes not run").

Asked by: obertscloud on #782. They run their own fork with Antigravity and say it works,
but on 2026-12-10 they reported Google credits burned within hours with three members on
Gemini. They have not opened a pull request, so we build it.


Note (2026-12-21): token limits and Max turns per run were removed for every engine
([remove-breaker-settings.md](remove-breaker-settings.md)); the turn cap and token cap lines below are history.

## Problem

Owners with a Google AI plan (Google One AI Pro or Ultra) want their team to run on it
instead of, or next to, a Claude plan. Antigravity's terminal agent, `agy`, runs Gemini models,
and on paid plans Claude Sonnet and Opus too, on that Google plan. The app removed Antigravity on
2026-11-11 (93366a60, "keep only the Claude Code, Codex and Gemini engines"), and setup offers
Claude Code only (`BUILD_ENGINES = ['claude']`, `src/shared/agentProvider.ts:138`).

**Fresh code only (owner, 2026-12-18):** the removed Antigravity code is not restored or
copied. Everything here is written new against today's app and agy's current docs. The old
code is mentioned below only for the gaps it had. Those gaps, listed in
TODOS.md ("Make a second engine ready for an office", items 4, 5, 9, 10, 11), must close
before any engine joins `BUILD_ENGINES`. The biggest gap: the app's walls (folder privacy,
office files guard, "only Research uses the internet") match Claude Code's tool names only,
so an engine with other tool names passes them untouched.

## Owner decisions (2026-12-18, binding)

| ID | Decision |
|---|---|
| D1 (Q1) | Michael can run on Antigravity in the first version, not only members. |
| D2 (Q2) | Antigravity members get mail (the md-mail server) in the first version. |
| D3 (Q3) | If no token counts can be read: offer the engine anyway; the card says there is no token data on Antigravity and the token cap row is greyed with that reason; the turn cap and Antigravity's own plan limits still apply. |
| D4 (Q4) | Offered only where agy's shell sandbox works: Mac, Linux, and Windows 11 24H2 with the August 2026 update. Elsewhere the engine row is greyed with the reason. A member never runs with an unsandboxed shell. |
| D5 (Q5) | Codex and Gemini CLI stay hidden; this design touches only Antigravity. |

## What changed in `agy` since we removed it

Source: the official docs (antigravity.google/docs: cli/reference, hooks, permissions,
sandbox, rules, models), the CLI changelog (latest 1.6.1) and antigravity-cli issue #49.
Nothing here was run locally; the probes below check it.

| Area | Then (removed engine) | Now (docs, 1.6.x) |
|---|---|---|
| Install | Docs link only | Native installer script: `curl -fsSL https://antigravity.google/cli/install.sh \| bash` (Mac, Linux), `irm https://antigravity.google/cli/install.ps1 \| iex` (Windows). No npm package. `agy update` self updates. |
| Hooks file | Global `~/.gemini/config/hooks.json` and `~/.gemini/antigravity-cli/hooks.json` (bug #49) | Also per workspace: `<workspace>/.agents/hooks.json`. #49 reported fixed (Oct 2026). |
| Events | PreToolUse, PostToolUse, PreInvocation, PostInvocation, Stop | Same plus **SessionStart**. Stop carries `terminationReason`, `fullyIdle`, `continuationActive`. |
| Payload | camelCase, event name from argv | camelCase, adds `hookEventName`, `cwd`, `modelName`, `rootConversationId`. |
| Hook failure | We assumed fail closed on any object | **Fail open**: a crash, timeout, bad JSON or unknown decision means allow (1.5.25, PreToolUse included). |
| Stop continue | `decision: block` | `{"decision":"continue","reason":...}`; the reason arrives as a system message. |
| Injecting text | none | SessionStart and PreInvocation return `injectSteps` (`systemMessage`). |
| Model flag | Display labels ("Gemini 3.1 Pro (High)") | Slugs from `agy models` (for example `gemini-helium-xhigh`), plus `--effort`. |
| Permissions | `--dangerously-skip-permissions` | `--mode auto\|accept-edits\|plan`, `toolPermission`, `permissions.allow/ask/deny` rules (`read_file(...)`, `write_file(...)`, `command(...)`, `read_url(...)`, `mcp(...)`), Deny beats Ask beats Allow. |
| Per run settings | none | `--settings <json or file>` for this session only. |
| Extra folders | none | `--add-dir <dir>` (repeatable); `allowNonWorkspaceAccess` off by default. |
| Shell sandbox | none | `--sandbox`: Seatbelt on Mac, namespaces on Linux, AppContainer on Windows 11 24H2 (Aug 2026 update). Network off unless allowed. Hosts without it silently run unsandboxed. |
| System prompt | `-i` first turn only | Still no flag. Rules files (`AGENTS.md`, `.agents/rules/*.md`, 24 KB each) and `injectSteps`. |
| Tokens | none | Not in hook payloads (#49, still open). Headless `-p --output-format json` reports `usage`. Unknown whether `transcript.jsonl` has counts. |
| Config home | none | Still no override (no `AGY_HOME`). Conversations live in `~/.gemini/antigravity-cli/conversations` and `brain/<id>` for every session on the machine. |
| Local models | n/a | Not in the CLI. Only `GOOGLE_GEMINI_BASE_URL` (a Gemini compatible endpoint). Ollama is supported in the Antigravity SDK, not the CLI. |

## What already exists

- **Engine presets.** `src/shared/agentProvider.ts`: Codex and Gemini CLI are fully wired but
  hidden. Adding an id to `BUILD_ENGINES` exposes an engine in setup, the member page Engine
  section, the Floor model picker and hiring (`test/build-engines-everywhere.test.cjs`).
- **The Gemini CLI bridge** is the closest pattern (`installGeminiHooks`, `GEMINI_HOOK_SHIM`,
  `src/main/hive.ts:5929`, `:7215`): a per agent hooks file, a shim that renames events and
  adds `agent_id` and `hook_token`, `-i` seed, `'re-injected on compact'` instructions.
- **Retired engine move.** `'antigravity'` and the `agy` binary are in `RETIRED_ENGINES`; a
  member saved on them moves to Claude Code on load (`moveOffRetiredEngine`).
- **Hook server** (`src/main/hooks.ts`) authenticates each frame by `HIVE_HOOK_SEAL` (#61),
  answers PreToolUse with Claude shaped denies, and puts goal, roster, profile and memory in
  SessionStart and UserPromptSubmit `additionalContext`.
- **Turn cap** counts PreToolUse, so it already works on any bridged engine. **Token caps**
  need usage samples, which only Claude (OTel) and Codex (rollout files) send.

## The design

### Principle: translate `agy` into Claude's shapes at the edge

The app's gates, status, goal and roster logic all speak Claude Code's vocabulary. Rather
than teach every gate a second set of names, the `agy` shim translates on the way in (event
names, tool names, tool input fields) and on the way out (decisions, injected text). The hook
server stays one code path. This is the same choice the Gemini shim made for events; this
design extends it to tool names, which the Gemini shim never did.

### Preset (`src/shared/agentProvider.ts`)

```
id: 'antigravity', label: 'Antigravity', defaultCommand: 'agy'
supportsModel: true, modelFlag: '--model'
hiveAware: false, bridge: { kind: 'hooks', shim: 'agy' }, canReceiveInbox: true
initialPromptFlag: '-i', resumeFlag: '--conversation'
autoModeFlag / autoFlag: '--dangerously-skip-permissions'
autoStanceTokens: ['--dangerously-skip-permissions', '--mode']
nativeInstallCommand: { posix: install.sh line, win32: install.ps1 line }
installCommand: undefined (no npm package); docsUrl: getting-started?tab=cli
instructionsDelivery: 'session-start' (new)
recommendedOrchestratorModel: undefined (no default; the CLI's own default runs)
```

Why not `--mode auto`: the docs say auto mode still pauses on what it judges irreversible or
high risk, and nobody answers a member's terminal; business Google accounts do not have it
either. `--dangerously-skip-permissions` is `toolPermission: always-proceed`, under which
deny rules still hold (docs: settings, changelog 1.5.2 and 1.5.29). The spawn always adds
`--sandbox` and the member's `--settings`, always.

`BUILD_ENGINES` is `['claude', 'antigravity']`. `antigravity` is off the retired list and
`agy` reads as Antigravity again; a member moved off it in 0.6.x stays on Claude Code until the
owner picks Antigravity.

### Where the hooks go: the member's own workspace

A member's working folder is its workspace. `installAgyBridge` (`src/main/hive.ts`) writes, on
every start:

- the bridge program `<harnessHome>/agent-settings/agy-hook.cjs` (`src/main/agyHookShim.ts`),
  outside the hive: Michael's sandboxed shell may write anywhere in the hive, and agy's sandbox
  has no per folder write deny, so a program there could be rewritten. The folder is also
  shut to every member's file tools (`write_file` deny);
- one `dontbemichael` group in `<cwd>/.agents/hooks.json` (SessionStart, PreInvocation,
  PreToolUse and PostToolUse with matcher `*`, Stop; timeout 30 s), each running the bridge
  under the app's node launcher with the event name. On Windows the command is a bare named
  `.cmd` wrapper (`hive-agy-hook`, as Codex's), since agy runs hooks through `cmd.exe` and the
  hive path may hold a space. The file is merged by group name (`mergedHooksFile`): the
  owner's own groups there stay;
- the member's walls as agy settings, `<harnessHome>/agent-settings/<id>.agy.json`, outside
  every member's folder, passed with `--settings` for this run only.

Nothing goes in the owner's global `~/.gemini/config/hooks.json` (the removed engine did
that). The bridge does nothing without `AGENT_ID`, so the owner's own agy in that folder is
untouched. The group is left in place when a member is fired: it is inert without a member.

### Events

| agy event | Sent to the hook server as | Reply back to agy |
|---|---|---|
| SessionStart | `SessionStart` | `additionalContext` → `injectSteps: [{systemMessage}]` |
| PreInvocation | `UserPromptSubmit` | `additionalContext` → `injectSteps: [{systemMessage}]`; `continue:false` → `terminationBehavior: "terminate"` |
| PreToolUse | `PreToolUse`, tool name and input translated | deny, `continue:false` or `block` → `{decision:"deny", reason}`; otherwise nothing |
| PostToolUse | `PostToolUse`, translated | nothing |
| PostInvocation | not sent (Stop ends the turn) | nothing |
| Stop | `Stop`; with `continuationActive` it carries `stop_hook_active` | `decision:block` → `{decision:"continue", reason}` |

A stop from the floor (`continue:false`) cannot end an agy turn at a tool step: agy's
PreToolUse only refuses. The app's stop holds until lifted, so every step is refused with the
stop's reason and the next prompt is ended (`terminationBehavior`); the member idles at its
prompt. Tested in `engine-failures.test.cjs`.

`conversationId` is the session id (resume, reset memory), `transcriptPath` and `cwd` (or the
first of `workspacePaths`) go along. This closes TODOS item 5: an Antigravity member gets its
standing goal, memory and roster on SessionStart and on each prompt, as a Claude member does.

### Tool names (the walls)

From the docs' "Supported tools" list (`AGY_TOOLS` in `src/shared/agyBridge.ts`):

| agy tool | Checked as | Input |
|---|---|---|
| `read_file` | `Read` | `Path` → `file_path` (a relative path resolved against `cwd`) |
| `write_file` | `Write` | `Path` → `file_path` |
| `edit_file` | `Edit` | `Path` → `file_path` |
| `run_command` | `Bash` | `CommandLine` → `command`; `BypassSandbox: true` → `dangerouslyDisableSandbox` (the sandbox wall refuses it) |
| `search_web` | `WebSearch` | (the web wall refuses it for everyone; Research stays on Claude) |
| `read_url_content` | `WebFetch` | (named in changelog 1.1.12 only) |
| `call_mcp_tool` | `mcp__<ServerName>__<ToolName>` | `Arguments` |
| `mcp_<server>_<tool>` (eager MCP) | `mcp__<server>__<tool>` | as is |
| `list_resources`, `read_resource` | `ListMcpResourcesTool`, `ReadMcpResourceTool` | |
| `invoke_subagent`, `define_subagent`, `send_message`, `manage_subagents` | `Task` | |
| `ask_question` | `AskUserQuestion` (refused for members, as on Claude) | |
| `manage_task` | `TaskOutput` | |
| `schedule`, `generate_image` | refused by the bridge | |
| any other | refused by the bridge | |

Directory listing and search have no tool of their own any more (changelog 1.2.7); the agent
uses `run_command`. A tool not in the table is refused with a plain reason: agy fails open, so
the bridge is the only place a new tool can be caught. Browser tools (`browser_*`) are refused
this way.

### Fail closed in the bridge

agy treats a hook crash, timeout or unusable output as allow (changelog 1.5.25, 1.5.30). So
the bridge decides itself on PreToolUse: no socket, a socket error, no answer within 10 s
(agy waits 30), an unreadable answer, an unknown or refused tool, or a step too big to check
on its short fields all print `{"decision":"deny", ...}` with exit 0. This is stricter than
the Claude shim (which fails closed only for MCP, web, Research and temp saves) because agy
has no deny of its own to fall back on. Every other event prints nothing on an error. A big
save is checked on its short fields (path kept, content dropped); a command too long to send
whole does not run.

### Folder isolation: three layers

1. **agy's own permission rules** in the per member settings (`agySettings`):
   `toolPermission: always-proceed`, `enableTerminalSandbox: true`,
   `allowNonWorkspaceAccess: false`, and `permissions.deny` built from the same folder policy
   as Claude's `--settings`: `read_file(...)` and `write_file(...)` for every denied folder
   (other members' folders, the app's private folder, credential files, Claude's records),
   `write_file(...)` for locked folders and the hive's `bin` (the hook program), and
   `read_url(*)`, `execute_url(*)`, `download_url(*)`. Deny beats Allow, so a denied folder
   that holds a folder reopened for the member (the business folder around its own) is left
   to the hook, which knows the exception.
2. **The shell sandbox** (`--sandbox`): writes limited to the workspace and the `--add-dir`
   folders (`engineWritableDirs`, as Codex), network off.
3. **The hook gates**, reached through translated tool names: folder privacy, office files
   guard, sandbox wall, web, ask, connectors, mail, pause and turn cap.

Where the sandbox is missing, agy runs every command unsandboxed and says nothing (docs:
sandbox). `agySandboxSupport` (Mac and Linux yes; Windows build 26100 or later; anything
else no) decides before spawn: a member set to Antigravity there does not start and its
terminal says why (`antigravityNoSandboxScript`), and the member page greys the engine with
the reason (D4).

**Shell reads (P6b not run).** agy's sandbox docs list what its shell may *write* and which
hosts it may reach, but not a way to stop it *reading* a folder. So an Antigravity member's
shell is held by the text wall Windows members already have (`shellTextWallDecision`, on every
platform for Antigravity): a command naming another member's work or hive folder, by full path
or as a sibling, is refused with a plain reason. Text can be walked around (a variable holding
the path), so this narrows the gap; it does not close it as Claude's `denyRead` does.

**Other members' agy history.** agy keeps every conversation for the whole computer under
`~/.gemini/antigravity-cli`. Each member's settings deny `read_file` and `write_file` on every
other member's `brain/<id>` and `conversations/<id>`, by the session ids in the app's private
record (`otherMembersAgyHistory`); the member's own stay open for agy's artifacts. A session
not yet recorded when a member starts is covered from that member's next start.

**Windows wrapper.** On Windows the hook command is a named `.cmd` in the hive's
`bin/runtime`, where cmd.exe finds it; it only points at the bridge, but Michael's shell could
change it. Mac and Linux run the bridge by its full path.

### Instructions

No system prompt flag exists. A new delivery, `'session-start'`: the hook server answers
every SessionStart of such a member with its full protocol (`injectedPromptFor`) ahead of the
goal, roster and memory (`src/main/hooks.ts`), and the bridge hands it to agy as an injected
system message. The `-i` seed is only `ON_SHIFT_PROMPT`, so Windows never meets the 32k
command line limit (Gemini's path still puts the full prompt on argv). No `AGENTS.md` is
written into the member's folder: the owner's own agy there would read it, and it counts
against a 20k token rules budget. Whether SessionStart fires again after agy compacts by
itself is P3.

Leak to note: agy also loads the owner's global rules (`~/.gemini/AGENTS.md`,
`~/.gemini/config/rules`) and global hooks into every member; the app cannot turn those off
(no config home override). The member page's Engine info says so in one line.

### Sign in and setup

- Missing: the installer ladder runs Google's native installer visibly in the member's
  terminal (no npm rung), then starts the member.
- Sign in: agy's own screen in the member's terminal (a browser sign in with the owner's
  Google account), the first time the member starts. The app never handles the Google
  login. Setup's Get Michael ready step stays Claude only. Until the owner has signed in once,
  Michael's background checks on Antigravity return unavailable and keep their fallback.

### Models

The model catalog gains an `antigravity` list with only "CLI default" (no `--model`). The
model ids in Google's docs are examples, and an unknown id stops a run, so real ids are added
to the published catalog (`docs/model-catalog.json`, no release needed) once P1 has read
`agy models` on a real account. No model is chosen for the owner.

### Cost and caps (D3)

Hook payloads carry no tokens. Until P11 shows usage in `transcript.jsonl`, an Antigravity
member's token limit on the Floor is greyed with the reason ("does not report token use"),
and the turn cap (counted at PreToolUse) still holds it. Antigravity's own plan limits apply.
Pulse shows "Google plan" in an Antigravity member's cost cells instead of a dollar figure.

### Resume and reset memory

- Resume: `--conversation <id>` with the recorded `conversationId`.
- Reset memory: for each recorded session id, `brain/<id>` and `conversations/<id>` under
  `~/.gemini/antigravity-cli` go (`memoryResetTargets` `agyHome`; the folder is one of the
  erase roots), never the sign in or settings. P12 checks the conversations layout.

### Michael, Research and background checks

- Research stays locked to Claude Code (`researchLocked`).
- **Michael on Antigravity (D1).** Setup's manager step lists Antigravity (it is in
  `BUILD_ENGINES` and can receive mail), and the team default follows Michael's engine. He
  gets the roster through SessionStart and PreInvocation like every member.
- **Background checks (D1).** `runHiddenModel` routes Antigravity to `runHiddenAgy`
  (`src/main/hiddenModel.ts`): `agy -p <prompt> --output-format json --settings <file>` in a
  private empty temporary folder, the settings denying every action (`AGY_CHECK_SETTINGS`:
  read, write, command, every URL action, every MCP call; `toolPermission: strict`), Michael's
  model or the CLI default, the envelope's `response` as the answer. The prompt is one
  argument, never through a shell: piping it on stdin is not documented. On Windows a prompt
  over 24,000 characters returns unavailable (32k command line), and the caller keeps its
  fallback, as on any error. A soft denial (agy tried a tool and was refused) still answers
  from the prompt alone, which is what a check needs. Only the `agy` program runs, never the
  team command if it names another engine.

### Mail and connectors

- **Mail (D2).** agy reads MCP servers from its global file and `<workspace>/.agents/mcp_config.json`
  only (docs: mcp; `--settings` cannot carry them). So the spawn merges the app's `md-mail`
  server (the app's node, the bundled server) into the member's
  workspace file, owner read and write only, and takes it out again at teardown
  (`writeAgyMailServer`, `removeMdMailMcp`). The fresh broker token is not in that file: the
  entry names a file in the app's private folder that holds it (`src/main/agyMail.ts`). The bridge names its calls `mcp__md-mail__*`, so
  the mail gate (Send, Draft only, Also sends from) checks them exactly as a Claude member's.
  Until 0.7.0 the token sat in the member's own folder, where a teammate sharing the folder
  could read it.
- **Connectors** (`md-integrations`, QuickBooks, GitHub, Google, WhatsApp) stay Claude only;
  the Engine info line says so.

## Behavior changes

| Who | Rule today | Proposed | What the owner sees |
|---|---|---|---|
| Owner, member page | Engine section offers Claude Code only | Also offers Antigravity (Research excepted) | A second engine row, a sign in button when not signed in |
| Setup | Claude Code only | Manager step offers Antigravity too (D1); the team follows Michael's engine | An engine choice and, if needed, a sign in step |
| Michael on Antigravity | n/a | Gets the roster and goal by injected system messages; background checks run on agy headless with every tool denied | Same cards and checks |
| Antigravity member with a mailbox | n/a | Mail tools work, gated by the same Send, Draft only and Also sends from rules (D2) | Same Access tab mail rows |
| A member saved on Antigravity before 0.6.x moved it | Moved to Claude Code on load | Same: we do not move anyone back. The owner picks Antigravity again | Nothing |
| Antigravity member | n/a | Gets goal, memory, roster, folder walls, internet wall, turn cap like a Claude member | Same Floor status, same Access tab |
| Antigravity member, unknown tool | n/a | Denied with a plain reason | A deny line in its terminal |
| Antigravity member, office not answering | n/a | Every tool but reading its own folder is refused until the office answers | A deny line |
| Owner's own agy use | untouched | Untouched; a `.agents/hooks.json` appears in a member's working folder | A new hidden file in that folder |

## Questions asked (answered 2026-12-18, see Owner decisions)

- **Q1. Can Michael run on Antigravity in the first cut?** Recommendation: no. Members only,
  Michael stays on Claude, as decided for local models (OD5). Michael routes everything and
  runs the six background checks, which need a hidden runner Antigravity does not have yet.
  The asker ran everyone on Gemini, so a later cut adds Michael.
- **Q2. Mail and connectors for Antigravity members in the first cut?** Recommendation: off,
  with the reason on the Access tab (as Codex today). Wiring MCP into agy is its own piece of
  work (#109 covers it for every engine).
- **Q3. If no token counts can be read, what about token caps?** Recommendation: offer the
  engine anyway; the member's card shows "No token data on Antigravity" and its token cap row
  is greyed with that reason; the turn cap still applies, and Antigravity's own plan limits
  stop it. The other choice is to hold the engine until Google adds usage to hooks (#49).
- **Q4. Platforms.** Recommendation: offer it on Mac and Linux; on Windows only where agy's
  sandbox is available (Windows 11 24H2 with the August 2026 update), otherwise the engine row
  is greyed with the reason. Never run an Antigravity member with an unsandboxed shell.
- **Q5. Codex and Gemini CLI** stay hidden. Recommendation: yes; this design touches only
  Antigravity, and the asker asked only for it.

## Probes not run

The owner chose to finish without them (2026-12-18). What each would have settled, and what
the build does instead:

- P6b, P15 (shell reads, history): the text wall and per session denies above.
- P1, P11 (models, tokens): only "CLI default" in the model list; token cap greyed.
- P2 to P5, P13, P14 (hook, injection, headless and MCP shapes): built to Google's docs. If a
  shape differs, the bridge refuses tool steps (it fails closed), so a mismatch shows as a
  member that cannot act rather than one that acts unchecked.

They stay listed so a later session can run them when the owner wants.

Need `agy` installed and signed in on the owner's Mac (and one Linux box for P8). Each is a
short scripted session in a scratch folder.

| ID | Probe |
|---|---|
| P1 | `agy --version`, `agy login --status`, `agy models` output shape |
| P2 | A `.agents/hooks.json` in the launch folder fires all six events; payload dump for each |
| P3 | SessionStart fires on new, on `--conversation <id>` and after compaction; `injectSteps` system message reaches the model |
| P4 | Full list of tool names and their `args` field names (read, write, edit, command, web, url, mcp, subagent, any other) |
| P5 | `--mode auto --sandbox` with `--settings`: no prompt ever waits in an interactive session |
| P6 | `permissions.deny` on `read_file(<other folder>/**)` blocks a read under `--mode auto` |
| P7 | `allowNonWorkspaceAccess:false` plus `--add-dir` allows writing the agent folder and nothing else |
| P8 | `--sandbox` blocks a shell write outside and network, on Mac and Linux |
| P9 | A shim that prints `{"decision":"deny"}` on socket failure blocks the tool |
| P10 | How agy reports a missing sandbox (exit code, message) |
| P11 | Does `transcript.jsonl` carry per turn token counts? |
| P12 | Where a conversation's files live, and that deleting them breaks only that member's resume |
| P13 | `agy -p "<prompt>" --output-format json --settings <file>` with every action denied still answers in `response`; exit code on a soft denial |
| P14 | `.agents/mcp_config.json` in the workspace loads md-mail; a mail send arrives as `call_mcp_tool` with ServerName md-mail (or eagerly as `mcp_md-mail_send`) |
| P6b | **First.** With `read_file(<other folder>)` denied, can `run_command` still `cat` a file in it under `--sandbox`? |
| P15 | Can `read_file(~/.gemini/antigravity-cli/brain)` be denied without breaking a member's own artifacts? |

## Ship review fixes (2026-12-19)

The pre landing review (specialists, red team, adversarial, gate check and the
DeepSeek outside voice) found ways around the walls. Each is closed in code:

- **The member's own `.agents` folder.** agy runs the hooks and MCP servers
  listed in `<workspace>/.agents` outside its sandbox, and the member can write
  its own folder. Now: `write_file` is denied there in the member's settings;
  the hook server refuses any file write into an `.agents` folder and any shell
  command that names one, for every Antigravity member, Michael included; and
  each start keeps only the hook groups and MCP servers the owner had before the
  app first wrote the file (recorded once in `agent-settings/agy-owner/`), so a
  group or server a member added, or changed, is dropped. A hooks or MCP file
  that is not plain JSON (JSONC) is the owner's and is left alone: the member
  then does not start (hooks) or gets no mail (MCP).
- **The node launcher.** Hooks and the md-mail server ran through
  `<hive>/bin/hive-node`, which Michael on Antigravity could rewrite (his hive
  is writable and agy's sandbox has no per file write deny). On Mac and Linux
  they now run through `agent-settings/agy-node`, outside the hive. Windows still
  uses the hive's launcher and wrapper (the known Windows gap).
- **A start without walls.** If the bridge could not be installed, the member
  used to start without `--settings` or `--sandbox`. An Antigravity start now
  needs both flags and the hook socket, as a Claude start needs its settings.
- **The event name.** The event the app wrote on the hook's command line
  decides; a payload naming another event can no longer make a tool step print
  nothing. A file or shell step without its path or command is refused as
  unchecked. A payload over 8 MiB is refused at once on a tool step.
- **Shell reads.** The Antigravity shell text wall now also covers the app's
  private folder, Claude's transcripts, Michael's hive folder and other
  members' agy history, the folders its file tools are already denied. A wall
  that cannot judge refuses.
- **The mail config's token.** Written to a new owner only file and renamed
  over the old, so an existing file's wider mode never carries it.

A second review round tightened these:

- The MCP file is cleaned on every start in the bridge install, mail or not; a
  stale md-mail goes too, and the mail step adds a fresh one. A JSONC MCP file
  stops the start, as a JSONC hooks file does.
- An owner entry a member changed is put back as the owner recorded it, not
  deleted. An entry the owner adds to a member's `.agents` file after the
  member's first start is dropped; to keep one, delete that workspace's record
  under `agent-settings/agy-owner/` and start the member again.
- On Windows the bridge's `.cmd` and the node launcher sit beside the bridge in
  `agent-settings`, and agy calls the bridge by its full path (a bare name is
  looked up in the member's own folder first). A path with a character cmd.exe
  reads specially (`& < > ( ) @ ^ | % !`) stops the start, because a hook that
  cannot run lets every step through.
- File tools may not read `.agents` either.
- **`hooks.json` and `mcp_config.json` in any `.agents` folder are shut to every
  member on every engine**, not only Antigravity ones. An entry planted before the
  first Antigravity start there would be recorded as the owner's and kept. The hook
  refuses file tools and shell commands that name them, and Claude's shell sandbox
  may not write them. The rest of `.agents` stays open (Codex skills live there).
  Limits: on Windows the shell part reads the command's text only, and an entry
  planted before this change cannot be told from the owner's own.
- The app's own folders on the shell wall (private folder, Claude's
  transcripts, agy history) match by full path only, so `../projects` or
  `../private` in a member's own work is not refused.
- **The start time cleanup is the wall for `.agents`.** The shell check on
  `.agents` is text only and can be walked around (a glob, a variable). Whether
  agy reloads `.agents` files during a session is unprobed; if it does, a
  member's change could act before the next start.

Still open, by owner choice not to run live probes:

- **Compaction (P3).** The readiness bar counts SessionStart delivery as
  surviving compaction and resume. Whether agy fires SessionStart again after it
  compacts by itself is unprobed; if not, a long session could lose the house
  rules until its next start.
- **Background check prompts on argv.** `agy -p <prompt>` is the only form the
  docs show, so a background check's prompt is visible in the process list to
  other users of the same computer. If agy reads the prompt from stdin, move it.
- **The md-mail token lives in the workspace file** while the member runs, as
  agy reads servers only from there; it is removed at teardown.

## Implementation outline

1. `agentProvider.ts`: add `'antigravity'` to the union, `isAgentProvider`,
   `inferAgentProvider` (`agy`), `ENGINE_BINARIES`; remove it from `RETIRED_ENGINES`; preset;
   `BridgeDescriptor` gains `'agy'`; `BUILD_ENGINES` gains `'antigravity'`.
2. `hive.ts`: `installAgyHooks(cwd, agentDir, writable)` writes the shim, the workspace hooks
   group and the per member settings; spawn branch adds `--settings`, `--add-dir`,
   `--sandbox`; teardown removes the group.
3. `AGY_HOOK_SHIM`: events, tool name and input translation, reply translation, fail closed.
4. `hooks.ts`: nothing new for gates (translated names); `PostInvocation` status hint.
5. `useHive.ts`: status from translated events (already handled).
6. `providerAutomation.ts` `CONTEXT_COMMANDS`, `ProviderLogo.tsx` (a new mark), i18n blurb,
   `failureReport.ts` `ENGINES`, `hire.ts` `PROVIDERS`.
7. Readiness and sign in rows (`toolCatalog.ts` prerequisites, member page).
8. Model catalog `antigravity` list (baked and published).
9. Reset memory for agy conversations; usage reader if P11 finds tokens.
10. D3 and D4 on the member card, the Engine row and setup's manager step.
11. `hiddenModel.ts`: the agy runner (D1).
12. md-mail for agy members (D2): per member MCP entry, teardown, shim mapping.

## Tests

- `engine-readiness.test.cjs`: antigravity joins the loop; native installer accepted.
- `engine-conformance.test.cjs` + `fake-engines.cjs`: a fake `agy` reading
  `.agents/hooks.json`, camelCase payloads, agy reply contract.
- `hook-auth.test.cjs`: the agy shim sends `HIVE_HOOK_SEAL` and passes the forged frame checks.
- New `agy-hook-shim.test.cjs`: every tool name maps; unknown tool denied; socket failure
  denies; Stop with `continuationActive` skipped; block becomes `continue`; empty reply prints
  nothing.
- `office-privacy-conformance.test.cjs`: an Antigravity view (another member's folder read,
  write outside, internet, denied connector) all blocked.
- `instructions-delivery.test.cjs`: protocol via SessionStart `injectSteps`, short `-i` seed.
- `retired-engine.test.cjs`, `provider-config.test.cjs`, `model-catalog.test.cjs`,
  `build-engines-everywhere.test.cjs`: updated pins.
- Reset memory clears the recorded agy conversations and keeps the sign in.
- `hidden-model.test.cjs`: the agy runner runs in an empty folder, denies every action,
  takes the prompt on stdin and returns unavailable on any error (D1).
- `team-engine-from-michael.test.cjs`: an Antigravity Michael makes Antigravity the team default.
- Mail: an agy `call_mcp_tool` for md-mail send is gated like a Claude one; the entry is gone
  after teardown (D2).
- D4: no sandbox on the machine greys the engine row and refuses the spawn.

## Failure modes

| Failure | What happens | Owner sees |
|---|---|---|
| Hook shim crashes | Shim catches and denies (fail closed) | Deny line, member retries |
| agy update renames a tool | Unknown tool denied | Deny line naming the tool; a fix release adds the name |
| Not signed in | Spawn stops before start | "Sign in to Antigravity" on the member |
| Plan quota reached | agy reports it; turn ends | Member's terminal message; Michael told it stopped |
| No sandbox on this machine | Engine not offered (Q4) | Greyed row with the reason |
| Conversation id gone | Fresh start | Nothing |

## Not in scope

- Local models through Antigravity (the CLI has no Ollama support; local models are #237,
  through Claude Code).
- Codex and Gemini CLI (stay hidden).
- Moving members that were moved off Antigravity back onto it.
