# Remove 1:1: the owner talks only to Michael

Status: built (2026-12-22), on the owner's go.
Replaces the 1:1 parts of `owner-talks-via-michael.md` (1A, 2A and the 1:1 exceptions in 3A). Its 4A stays.

Owner (2026-12-22): "remove 1:1 talk with every agent, micahel should only be the interface for owner".

## What 1:1 is today

`Talk 1:1` on a member's Work tab sets `onHold` in the registry. While it is on:

| # | Effect | Where |
|---|---|---|
| 1 | The owner can type in the member's terminal and gets a message box | `AgentDetailPanel.tsx:163`, `:166` |
| 2 | The owner can send a steer note | `AgentControlStrip.tsx:43` |
| 3 | Michael is told to send that member no work | `hive.ts:513`, `:6556`, `:6580`, `:6633` |
| 4 | The member may ask the owner in its own terminal | `hooks.ts:980` |
| 5 | A stuck prompt is not cleared by the app | `hooks.ts:1354` |
| 6 | The member's long idle conversation is not cleared, and Michael is not told it went quiet | `safeClear.ts:56`, `hive.ts:5209` |

Use, from the logs of the four office folders on the owner's computer: the three newer ones never used it. The oldest
used it once, for ten seconds. Other installs are not measured.

## What replaces it

| Need | After |
|---|---|
| Ask or tell a member something | `Message Michael about Nick`, already on the same bar. It opens Michael with "About Nick: " started |
| See what a member is doing | The Work tab stays, watch only, as it is outside 1:1 today |
| A member stopped on a prompt (Claude Code) | The app restarts them, then Michael raises a plain card if it comes back. Already so since 2026-10-15 |
| A member stopped on a prompt (Antigravity) | **Nothing covers this today.** See R4 |
| Claude is signed out | The app's own sign in screen (`GetMichaelReady.tsx`), not a member's terminal |
| A command that would lose work | The Needs you card, already the same in 1:1 (`plain-member-asks.md`, P7) |

## Decisions

R1 is the owner's. R2 to R5 are recommendations that take effect with his go.

| Id | Decision |
|---|---|
| R1 | 1:1 goes away for every member. Michael is the only one the owner talks to |
| R2 | The Work tab stays as watch only. Watching is not talking, and it is how the owner sees work happen |
| R3 | A member left in 1:1 when the update is installed is released at launch, or Michael would never send them work again |
| R4 | A member on an engine without Claude Code's prompt notice (Antigravity) is restarted when a prompt stays on its screen for 2 minutes with nothing else printed, then follows the same stuck path |
| R5 | The feature is deleted, not hidden behind a flag. The stop buttons behind `SHOW_AGENT_BRAKES` are not part of it and stay |

R4 waits 2 minutes because the prompt is recognized from words on the screen, such as "(y/n)". A member who only
printed those words keeps printing or finishes, and must not be restarted. A member whose turn has ended is never
restarted by this rule.

## Behavior changes

| Rule today | After | Who | What the owner sees |
|---|---|---|---|
| The owner can take a member 1:1, type to them and send notes | Never | every member | One button: Message Michael about Nick |
| Michael holds work for a member in 1:1 | No such state | Michael | Nothing |
| In 1:1 a member may ask in its own terminal | Always refused and sent to Michael | every member | The question comes from Michael |
| In 1:1 a prompt waits for the owner | The app restarts the member | every member | A card only if it comes back |
| In 1:1 a conversation is not cleared, a quiet member is not reported | The usual rules | every member, Michael | Nothing |
| A prompt on Antigravity waits with no one told | Restarted after 2 minutes, then the stuck card | Antigravity members | A card only if it comes back |

Michael's own terminal and message box do not change.

## The Work tab

```
 [ Nick's terminal, live, "Watching" in the corner ]
 ----------------------------------------------------
 Nick takes work from Michael.
 [ Message Michael about Nick ]                 (primary)
```

The line for a stopped member stays: "Nick stopped on something in their session. The app restarts them to clear it."

## Build

- **T1 Window.** `AgentDetailPanel.tsx`: `inputLocked` always on, always `OwnerViaMichaelBar`. `OwnerViaMichaelBar.tsx`:
  delete `OneOnOneLine`, `useSyncedHold`, `useSetHold` and Talk 1:1; the one button becomes primary.
  `AgentControlStrip.tsx`: delete the steer box; the strip shows only with `SHOW_AGENT_BRAKES`. Remove `onHold` from the
  store, the 1:1 and steer strings from `en.json`, and reword `ownerVia.explain`.
- **T2 Main.** Delete `setAgentHold`, its IPC and preload call, `control:steer` and `controlSteer`, `onHold` in the
  fleet file, both roster tags and the ON HOLD block, `hooks.ts` `onHold()` and its two uses, `held` in
  `safeClear.ts`, the check in the quiet watch, and the `agent-hold` log kind. **Keep** `control.steer()`: closing time
  sends its notes with it. **Keep** the last typed time from `pty:write`: Michael's terminal still uses it.
- **T3 Michael's instructions.** `hive.ts:513`: drop "one on hold is talking with the owner, so keep their work until the
  hold ends". The rule never to mention a 1:1 chat to the owner (`hooks.ts:1669`) drops only its 1:1 words.
- **T4 Release at launch (R3).** `ensureHive` removes `onHold` from every registry record, once, through `rosterForSave`,
  so an unreadable roster is left alone. The fleet file is rewritten by its next snapshot.
- **T5 Prompt on Antigravity (R4).** Built in the main process, not the window as first planned: the window reads a
  member's terminal only while its panel is open. `silentBeat` (`index.ts`) asks `leftOnPrompt` (`shared/terminalPrompt.ts`)
  on every beat, and `promptOnScreen` (`hooks.ts`) skips Michael and an ended turn, then calls `stuckOnPrompt`, which already
  limits restarts. The window's status line uses the same words.
- **T6 Docs.** `FEATURES.md` lines 127, 360 and 510 and the Next release section, `ARCHITECTURE.md:452`, a pointer in
  `owner-talks-via-michael.md`. Older design docs and release notes stay as history. The "wide 1:1" comments about
  Michael's own chat are reworded to "Michael's chat" in the files this change already touches, not elsewhere.

T5 stands apart and can be dropped or shipped later without holding up the rest.

## Tests

- Panel: input always locked; one button, primary; no 1:1 or steer words left in `en.json`.
- Hooks: a member's in terminal question is refused even when an old registry still says `onHold`; a prompt restarts them.
- Launch: a held member is released and shows as free to Michael; nothing is written when none is held; an unreadable
  roster is not touched.
- Closing time still reaches a busy member through `control.steer`.
- R4: a prompt that stays restarts once; the same words followed by more output, an ended turn, Claude Code and Michael
  never do.
- Removed with the feature: the five hold tests in `hive-roster-injection.test.cjs` and the 1:1 test in
  `owner-via-michael.test.cjs`. Changed: `safe-clear`, `team-roster`, `silent-watch` (wording), `watch-only-input` (wording).
- By eye in the running app: the Work tab of one member, and Message Michael about them.

## Risks

- **No way to type to a stuck member.** The last way out for an unknown failure is Restart & Continue. If that fails,
  the card says it is the app's fault and a failure report goes out.
- **R4 restarts on a wrong guess.** Limited by the 2 minutes, the open turn check and one restart in 30 minutes. A
  restart resumes the same conversation. Antigravity was not installed on the
  build computer, so the words of a real prompt there are unproven; a prompt worded otherwise is missed, as today.
- **Going back.** An older version reads the roster as normal: `onHold` missing means not held.

## Not in this plan

- Hiding the Work tab or its terminal.
- Codex and Gemini: not offered in this build. R4 covers them if they return.
