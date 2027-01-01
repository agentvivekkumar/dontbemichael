# Updates install when the office closes

Owner, 2027-01-01: customers are frustrated that they have to update by hand. Install a new version when the app closes, keep the one click for
anyone who wants it sooner, and add a switch to turn it off.

Decided by the owner the same day: Windows keeps the one click until the installer is safe there; the card comes once a week at most where a click is
needed; the employee's app is included.

## Why people are frustrated

A new version came out on most days of December (30 releases in a month). Each one put a card on Needs you, "Update downloaded", with Later and
Restart to update. So the owner was asked to stop work and restart nearly every day. Installing on close only helps if that daily card goes too.

About two thirds of the updates are on Macs and one third on Windows, going by the downloads of the last twelve releases. Linux is a few.

## What the owner sees

- **On a Mac, nothing to do.** A new version downloads in the background, as today. When the owner closes the office and everyone has saved their
  work, the window says "Installing v0.8.0. This closes by itself." and the app closes. The next start is the new version.
- **No daily card.** While an update waits for the next close, Needs you stays quiet. The card comes only when one has waited 7 days (an office that
  never closes, or a Mac that is always shut down with the office open) or when installing failed twice.
- **The one click stays** in the top bar ("v0.8.0 · restart") and in Settings. It closes the office properly first, then installs and reopens.
- **After an update** the top bar says "v0.8.0 · what's new" until it is clicked once, because the card that showed the notes is gone.
- **The switch** is in Settings, General, in the About and Updates card: "Install updates when the office closes", on by default, for the whole app
  and not per business. Off means today's behavior: the card and the click. It takes effect at once, also for an update already downloaded.
- **Windows and Linux** keep the one click for now (see below). Their card comes once a week at most instead of for every version.

## When closing installs

All of these, else the app closes as it does today:

1. The switch is on. It is the new setting `installOnClose`. Someone who had turned the old, hidden `autoUpdate` off starts with it off.
2. It is a Mac, and the app's folder can be replaced without a password: the app and the folder it is in are writable, and on the same disk as the
   owner's home folder. No other user of this Mac has the app open.
3. The downloaded version is still the newest release. The app asks GitHub at close, for 5 seconds at most. A release that was taken back, or no
   answer, means no install this time.
4. It is a real close. Not a switch of business, a reset, a restore, "Close office and reopen", Force quit now, or the Mac shutting down.
5. This version has not failed twice here.

## How

The update library's own "install on quit" stays off. On a Mac it hands the update to the system as soon as it is downloaded, and then it can't be
called back: the switch would do nothing, and a switch of business, which restarts the app, would race the install and might not come back. On
Windows it is what removes the app (below).

Instead there is one last step for closing, `installThenQuit` in `updater.ts`, run by `teardownAndQuit` once every agent has saved and
everything is stopped. Both ways use it: closing (`reopen` false) and the one click (`reopen` true). On a Mac it sets `autoRunAppAfterInstall` to
`reopen` and calls `quitAndInstall()`, the same call as today's Restart.

- It waits 60 seconds at most, then closes without installing. The window has "Close without installing".
- If the one click can't install after the office has stopped, the app reopens on the old version and says so. It never stays open with a dead office.

**This also repairs today's one click.** Restart to update now starts the install before the office has closed. On Windows the installer waits about
a second and then ends the app, while agents are still saving. And after a cancelled restart, pressing it again can hang (issue 732). With the
install as the last step, nothing starts until everyone has saved, and Cancel has nothing to call back.

## Why not on Windows yet

The Windows installer removes the old version before it puts the new one in place. Closing the office and then shutting down the PC is what people do
at the end of a day, and a shutdown in between leaves no app at all: it has to be downloaded and installed again. This is a known fault of the update
library (electron-builder issue 7807). Its fix, installing at the next start, is only in a test version (7.0.0 alpha), not in the one the app uses.
Windows gets the same once that is released and tried on a Windows computer.

On Linux, the .deb asks for the computer's password, which nobody expects after closing. The AppImage changes its file name with each version, so a
shortcut to it stops working.

## People who work in the office from their own computer

Their app (since 0.7.8) never looks for updates at all: `openStaff` returns before the updater starts, and their top bar has no version. They stay on
the version they installed until someone tells them. Their app gets the same updater, the version in the top bar with the one click, and installing
on close on a Mac. It has no agents, so it closes at once. An office and an employee on different versions already work together.

## Steps

1. **Decide in one place.** `src/shared/updateOnClose.ts`, no Electron: `notOnClose(facts)` with the reasons above, `cardDue(facts)` for the
   7 days, the weekly card and the two failures. Tests first.
2. **Remember across starts.** `update-wait.json` in the app's data folder: since when an update waits, which version was tried and how often, and
   when the card was last shown. Cleared when the running version changes. Missing or unreadable means nothing was tried.
3. **The last step.** `src/main/updater.ts`: `installThenQuit`, the check for the newest release, the 60 second limit, and the note of a try
   before it starts. `update:restartAndInstall` asks for closing first and no longer calls `quitAndInstall` itself.
4. **Every way out.** `src/main/index.ts`: `teardownAndQuit` takes what to do at the end; `before-quit` with no agents running goes through it too;
   `app:cancelClose` and `app:cancelClosingTime` both call off a restart; the Mac's shutdown notice means no install; `activate` opens no window
   while it installs. The restarts in `restart.ts` stay as they are.
5. **The setting.** `installOnClose` in `config.ts` and `INSTALL_KEYS`; the switch in `SettingsHeroCard.tsx`; its state says why when this computer
   can't (for example "This Mac asks for a password to replace the app").
6. **What is shown.** `UpdateCard.tsx` and `useNeedsYou.ts` follow `cardDue`; `updatePlan.tsx` has the installing screen, which takes the
   whole window's place because nothing behind it works any more; `UpdateBadge.tsx` gets
   "what's new". Words in `en.json`.
7. **The employee's app.** `staffApp.ts`, `preload/staff.ts`, `staff/bridge.ts`, `TopBar.tsx`.
8. **Docs.** README, FEATURES.md, CHANGELOG.md, ARCHITECTURE.md, about-updates-card.md; a row in website-changes.md if the site says updates wait
   for a click. Close issue 732 when it ships.

It helps from the version after the one that carries it: people still click once to get this one.

## Tests

- Each condition alone stops the install: switch off, old switch off, not a Mac, folder not writable, other disk, open for another user, newer
  release out, release taken back, no answer in 5 seconds, two failures.
- Each way out: close with agents, close with none, red button, Cancel in both states, Force quit now, switch of business, reset, restore, close and
  reopen, Mac shutdown.
- The one click: nothing is installed before the last agent has saved; cancelled and pressed again works; an install that fails brings the office
  back; a second press while one runs does nothing.
- The switch turned off after the download: closing installs nothing.
- 60 seconds without an answer closes the app. "Close without installing" closes at once.
- The card: none while an update waits under 7 days, also across restarts and newer versions; there after 7 days; there after two failures; weekly
  where a click is needed.
- The employee's app checks, shows the version and installs on close.
- By hand, with two signed Mac builds, a made up office in a folder of its own and a local release feed: closing installs, the next start is the new
  version and the office is complete; how long installing takes; reopening at once after closing; the one click with agents at work.

## Not included

- Installing on close on Windows and Linux.
- Restarting the app by itself at night or when nobody is working. The app still never restarts on its own.
- Fewer releases, or a slower channel for those who want one.
