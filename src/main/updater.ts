import { app, autoUpdater as nativeUpdater, ipcMain, powerMonitor, shell } from 'electron';
import type { WebContents } from 'electron';
import { request as httpsRequest } from 'node:https';
import { execFile } from 'node:child_process';
import { accessSync, appendFileSync, constants, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { writeFileAtomic } from './atomicFile';
import { getText } from './fetchText';
import { cardDue, installFailedHere, notOnClose, openForAnotherUser, startMemory, type NotOnClose, type UpdateMemory, type UpdatePlan } from '../shared/updateOnClose';
import { reduceStatus, clampPercent, isNewerRelease, installerUrl, debianInstallerUrl, isInstallRefusal, shouldMarkJustUpdated, isDebianFamilyOsRelease, REPO, type UpdateStatus } from '../shared/updateState';

/**
 * Auto-update from GitHub releases.
 *
 * Primary path: electron-updater against the `publish` block in
 * electron-builder.yml — the release workflow uploads latest*.yml + zip +
 * blockmaps, macOS builds are Developer ID signed + notarized + stapled, so
 * Squirrel.Mac (zip), NSIS, and AppImage all update natively. Downloads happen
 * in the background. An update installs as the last step of closing: on a Mac
 * whenever the office closes (unless switched off), everywhere when the owner
 * clicks Restart to update (docs/designs/update-on-close.md). The app never
 * restarts on its own.
 *
 * Fallback path (win-portable exe, or a genuine updater error): a plain
 * `releases/latest` poll — semver-compare against the running version and show a
 * notify-only state linking the release page. An rc build also runs it after a
 * native check that found nothing: the native updater only looks inside the rc
 * channel, so the clean release after an rc reaches it through this poll.
 *
 * Every installed build checks; dev runs never poll (`app.isPackaged`). The old
 * `autoUpdate` config flag is ignored (owner, 2026-10-02: "always check for
 * updates"): its switch is hidden, so an office saved with it off could never
 * turn checks back on.
 *
 * ─── v0.3.7: why native updating never actually ran ──────────────────────────
 * electron-updater is CommonJS and exposes `autoUpdater` through a lazy
 * `Object.defineProperty` getter. Node's cjs-module-lexer cannot see through
 * that, so the ESM namespace produced by `await import('electron-updater')` has
 * NO `autoUpdater` named export — only `.default.autoUpdater`. The old code did
 * `const { autoUpdater } = await import('electron-updater')`, got `undefined`,
 * and threw `TypeError: Cannot set properties of undefined (setting
 * 'autoDownload')` on the very first line of setup. That threw into a catch that
 * silently latched notify-only mode, so from v0.3.4 through v0.3.6 EVERY
 * packaged build only ever offered "open the releases page". It never showed up
 * in dev because the whole block is behind `app.isPackaged`.
 *
 * Two rules came out of that and both are load-bearing here:
 *   1. resolve the module through `loadAutoUpdater()` below, which handles the
 *      namespace/default interop and throws a NAMED error if the export is gone;
 *   2. never swallow an updater error — every failure is surfaced to the
 *      renderer AND appended to `updater.log` in userData, and the notify-only
 *      downgrade is per-check, not a permanent latch.
 */

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h
const FALLBACK_CACHE_MS = 60 * 60 * 1000;     // 1h between releases/latest polls

export type { UpdateStatus };

let sendTo: (() => WebContents | null) | null = null;
let started = false;
let lastFallbackCheck = 0;
/** Remembered so a status survives a renderer reload and can be re-served. */
let lastStatus: UpdateStatus | null = null;
/**
 * Resolved when a restart to install is CALLED OFF.
 *
 * Restart to update asks the app to close. With agents running, closing time
 * starts first and the owner can cancel it. So the handler waits on this:
 * either the app really closes, and installs as its last step (the process is
 * gone, nobody is left to tell), or the owner cancels and
 * `abortPendingRestart()` settles it, so no button stays on "restarting…".
 * Nothing is handed to the installer before that last step, so a cancelled
 * restart has nothing to call back and can be asked for again (issue 732).
 */
let pendingRestart: ((outcome: { ok: boolean; error?: string }) => void) | null = null;

/** The owner backed out of the close that a restart to install asked for. Safe
 *  when no restart is pending: an ordinary close called off is not our business. */
export function abortPendingRestart(): void {
  if (!pendingRestart) return;
  const resolve = pendingRestart;
  pendingRestart = null;
  logLine('restart to install called off while closing');
  resolve({ ok: false, error: 'cancelled' });
}

/** The owner clicked Restart to update, and the app is closing for it. */
export const restartWanted = (): boolean => pendingRestart !== null;

// ─── Installing as the app closes ───────────────────────────────────────────

/** What the updater needs from index.ts. */
export interface UpdaterHost {
  /** Ask the app to close the way Cmd-Q does. */
  askToClose: () => void;
  /** Every open window, not only the first: none of them works while it installs. */
  tellEveryWindow: (channel: string, payload: unknown) => void;
  /** The switch in Settings. */
  installOnClose: { get: () => boolean; set: (on: boolean) => void };
}
let host: UpdaterHost = { askToClose: () => app.quit(), tellEveryWindow: () => undefined, installOnClose: { get: () => false, set: () => undefined } };

const memoryFile = (): string => join(app.getPath('userData'), 'update-wait.json');
let memory: UpdateMemory = startMemory(null, '', null, Date.now());
function remember(patch: Partial<UpdateMemory>): void {
  memory = { ...memory, ...patch };
  try { writeFileAtomic(memoryFile(), JSON.stringify(memory)); } catch (e) { logLine(`update-wait.json not saved: ${errText(e)}`); }
}

/** Whether this user can replace the app's folder without a password and put
 *  the old one back if it goes wrong: Squirrel swaps the whole .app with one
 *  rename out of the user's own folder, which only works on the same disk. */
function replaceable(): boolean {
  const bundle = dirname(dirname(dirname(process.execPath)));
  if (!bundle.endsWith('.app')) return false;
  try {
    for (const p of [bundle, join(bundle, 'Contents'), dirname(bundle)]) accessSync(p, constants.W_OK);
    return statSync(bundle).dev === statSync(homedir()).dev;
  } catch { return false; }
}

const waiting = (): string | null => (lastStatus?.state === 'downloaded' ? lastStatus.version : null);
const closesWithout = (): NotOnClose | null => notOnClose({
  platform: process.platform, on: host.installOnClose.get(), replaceable: process.platform === 'darwin' && replaceable(), version: waiting(), memory
});

function plan(): UpdatePlan {
  const why = closesWithout();
  const version = lastStatus && 'version' in lastStatus ? lastStatus.version : null;
  return {
    // A dev build only ever has an update that update:simulate made up.
    cardDue: app.isPackaged ? cardDue(memory, lastStatus, why, Date.now()) : memory.later === null && (lastStatus?.state === 'downloaded' || lastStatus?.state === 'available-manual'),
    notOnClose: why, on: host.installOnClose.get(), failed: !!version && installFailedHere(memory, version), whatsNew: memory.news
  };
}
let lastPlan = '';
function sendPlan(): UpdatePlan {
  const p = plan();
  const now = JSON.stringify(p);
  if (now !== lastPlan) { lastPlan = now; try { sendTo?.()?.send('update:plan', p); } catch { /* window tore down */ } }
  return p;
}

/** The computer is shutting down: an update is never started then. Ends by
 *  itself, since the owner can still call the shutdown off. */
let shutdownAt = 0;
/** Longer than any closing time, which has no end of its own. */
const SHUTDOWN_MS = 30 * 60 * 1000;
const shuttingDown = (): boolean => Date.now() - shutdownAt < SHUTDOWN_MS;

/** What the last step of this close installs: the owner's click, an update that
 *  waited for a close, or nothing. `onlyAsked` is a close that is not a close
 *  (Force quit now, reopening after a Claude Code update). */
export function installAtEnd(onlyAsked: boolean): 'restart' | 'close' | null {
  if (!app.isPackaged) return null;
  // Asked for, so it reopens even if a newer version took the waiting one's place.
  if (pendingRestart) return 'restart';
  return !waiting() || onlyAsked || shuttingDown() || closesWithout() !== null ? null : 'close';
}

/** Another user of this computer has this same app open, which the swap would
 *  replace under them. Unknown counts as yes. */
function openElsewhere(): Promise<boolean> {
  return new Promise((done) => execFile('/bin/ps', ['-axo', 'uid=,comm='], { timeout: 5_000, maxBuffer: 8_388_608 }, (e, out) => {
    done(!!e || openForAnotherUser(out, process.execPath, process.getuid?.()));
  }));
}

/** The downloaded version is still the newest release: one that was taken back
 *  or already replaced is never installed without a click. */
async function stillNewest(version: string): Promise<boolean> {
  try {
    const autoUpdater = await loadAutoUpdater();
    autoUpdater.autoDownload = false;
    const r = await withTimeout(autoUpdater.checkForUpdates(), 5_000, 'check while closing');
    return r?.isUpdateAvailable !== false && r?.updateInfo.version === version;
  } catch (e) { logLine(`check while closing failed: ${errText(e)}`); return false; }
}

/** While the last step runs: how it ends without the new version in place. */
let installing: { fail: (message: string) => void; skip: () => void } | null = null;
let installHanded = false;
/** Unpacking and checking the signature took a second or two when tried
 *  (2027-01-01). Past this the app ends without the update. */
const INSTALL_MS = 60_000;

/**
 * The very last step of closing, once every agent has saved and everything is
 * stopped. The app ends here either way: into the installer, or through `quit`
 * (with `reopen` after a click, so the owner is never left without an office).
 */
export async function installThenQuit(end: 'restart' | 'close', quit: (reopen: boolean) => void): Promise<void> {
  const version = waiting();
  const reopen = end === 'restart';
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const without = (why: string, patch?: Partial<UpdateMemory>): void => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    logLine(`closing without installing ${version}: ${why}`);
    if (patch) remember(patch);
    quit(reopen);
  };
  if (!version) { without('nothing is waiting'); return; }
  const tried = (): Partial<UpdateMemory> => (reopen ? { clicked: version }
    : { tries: { version, n: (memory.tries?.version === version ? memory.tries.n : 0) + 1 } });
  installing = {
    fail: (message) => without(message, isInstallRefusal(message) ? { refused: { version, reason: message } } : tried()),
    skip: () => without('the owner did not want to wait')
  };
  try { host.tellEveryWindow('update:installing', { version, reopen }); } catch { /* no window: closed already */ }
  try {
    if (!reopen) {
      if (!(await stillNewest(version))) { without('it is not the newest release, or the check got no answer'); return; }
      if (await openElsewhere()) { without('another user of this computer has the app open'); return; }
      if (shuttingDown()) { without('the computer is shutting down'); return; }
    }
    if (over) return;
    const autoUpdater = await loadAutoUpdater();
    timer = setTimeout(() => installing?.fail(`no answer from the installer in ${INSTALL_MS / 1000}s`), INSTALL_MS);
    // The app ends as soon as the update is staged, so a try is counted then:
    // if the same version runs again next time, it did not take.
    if (process.platform === 'darwin') nativeUpdater.once('update-downloaded', () => remember(tried()));
    else remember(tried());
    logLine(`installing ${version} as the app closes${reopen ? ', then reopening' : ''}`);
    installHanded = true;
    autoUpdater.autoRunAppAfterInstall = reopen;
    autoUpdater.quitAndInstall();
  } catch (e) { installing.fail(errText(e)); }
}

/** Append-only breadcrumb trail in userData. The whole point of this file's
 *  existence is that the last failure left no trace anywhere. */
function logLine(msg: string): void {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  console.log('[updater]', msg);
  try {
    const dir = app.getPath('userData');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'updater.log'), line);
  } catch { /* logging must never take the app down */ }
}

function emit(status: UpdateStatus): void {
  lastStatus = reduceStatus(lastStatus, status);
  if (memory.since === null && app.isPackaged && (lastStatus.state === 'downloaded' || lastStatus.state === 'available-manual')) remember({ since: Date.now() });
  try { sendTo?.()?.send('update:status', lastStatus); } catch { /* window tore down */ }
  sendPlan();
}

type AutoUpdater = import('electron-updater').AppUpdater;

let autoUpdaterPromise: Promise<AutoUpdater> | null = null;

/**
 * Resolve electron-updater's `autoUpdater` across the CJS/ESM interop seam.
 *
 * See the header note: the named export is invisible to the ESM lexer, so the
 * namespace object only carries it on `.default`. Both shapes are checked so
 * this keeps working if a future electron-updater ships real named exports, and
 * a missing export throws something we can actually read in a log.
 */
async function loadAutoUpdater(): Promise<AutoUpdater> {
  autoUpdaterPromise ??= (async () => {
    const ns = (await import('electron-updater')) as unknown as {
      autoUpdater?: AutoUpdater;
      default?: { autoUpdater?: AutoUpdater };
    };
    const found = ns.autoUpdater ?? ns.default?.autoUpdater;
    if (!found) throw new Error('electron-updater loaded but exposes no `autoUpdater` export');
    return found;
  })();
  try {
    return await autoUpdaterPromise;
  } catch (e) {
    autoUpdaterPromise = null; // let a later attempt retry rather than latch
    throw e;
  }
}

function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.length > 300 ? `${m.slice(0, 300)}…` : m;
}

/** A release published without this platform's update file (docs/designs/
 *  windows-11-installer.md, R8: a red Windows build, or Windows not switched on
 *  yet, ships that release without Windows). That is "no update for you", not
 *  an error to show every few hours. */
export function isMissingChannelFile(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (e && e.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND') return true;
  const message = typeof err === 'string' ? err : typeof e?.message === 'string' ? e.message : '';
  return /Cannot find [\w.-]+\.yml in the latest release artifacts/.test(message);
}

/** True on Debian/Ubuntu-family Linux, read from /etc/os-release, or
 *  /usr/lib/os-release where a system keeps only that one. The .deb installs
 *  an AppArmor profile that lets Chromium's sandbox run on Ubuntu 23.10 and
 *  later; the AppImage has none, so it stops at start there with the "SUID
 *  sandbox helper" error. False (the AppImage) when neither file can be read,
 *  as on a Mac or Windows. */
function isDebianFamily(): boolean {
  for (const file of ['/etc/os-release', '/usr/lib/os-release']) {
    try {
      return isDebianFamilyOsRelease(readFileSync(file, 'utf8'));
    } catch {
      // Not there or unreadable: try the next one.
    }
  }
  return false;
}

/** The one asset in a release that installs on THIS machine, by the names
 *  electron-builder.yml produces: mac-{arch}.dmg (falling back to the
 *  mac-universal.dmg releases actually ship), win-x64-setup.exe,
 *  linux-x86_64.AppImage, or on Debian/Ubuntu-family Linux, where it
 *  installs and gets a working sandbox, linux-x86_64.deb. Linux builds are
 *  x86_64 only. Null when the release has no matching asset: the caller then
 *  does not offer that release here, as a release published without Windows
 *  is not an update for Windows (R8). Download URLs live under
 *  github.com/REPO/releases/download/, so the openRelease prefix guard
 *  already admits them. */
export function pickDownloadAsset(
  assets: ReadonlyArray<{ name?: string; browser_download_url?: string }> | undefined,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
  isDebian: boolean = isDebianFamily()
): string | null {
  if (!Array.isArray(assets)) return null;
  // Releases ship one universal Mac dmg; a per-arch one wins when present.
  const wants = platform === 'darwin' ? [new RegExp(`-mac-${arch}\\.dmg$`), /-mac-universal\.dmg$/]
    : platform === 'win32' ? [/-win-x64-setup\.exe$/]
    // Never the AppImage on Debian/Ubuntu: it does not start on Ubuntu 23.10
    // and later, so a release with no .deb is not offered there.
    : platform === 'linux' && arch === 'x64' ? (isDebian ? [/-linux-x86_64\.deb$/] : [/-linux-x86_64\.AppImage$/])
    : [];
  for (const want of wants) {
    const hit = assets.find((a) => typeof a.name === 'string' && want.test(a.name) && typeof a.browser_download_url === 'string');
    if (hit?.browser_download_url) return hit.browser_download_url;
  }
  return null;
}

/** Body of the release tagged v{version}, or undefined. Never throws, and
 *  always answers: through getText, a body cut partway or sent a byte at a
 *  time ends within 20 s instead of leaving "What's new" spinning until the
 *  window reloads. The cap counts bytes; the old check counted characters
 *  (262,144), and notes in a non-Latin script take up to 4 bytes each. */
function fetchReleaseBody(version: string, done: (notes: string | undefined) => void): void {
  getText(`https://api.github.com/repos/${REPO}/releases/tags/v${version}`, {
    timeoutMs: 10_000,
    deadlineMs: 20_000,
    maxBytes: 1_048_576,
    headers: { 'user-agent': 'dontbemichael-updater', accept: 'application/vnd.github+json' }
  }).then((text) => {
    const rel = JSON.parse(text) as { body?: string };
    return typeof rel.body === 'string' ? rel.body : undefined;
  }).catch(() => undefined).then(done);
}

/** Notify-only check against releases/latest (no download). Never throws. */
function fallbackCheck(reason: string | undefined, force = false): void {
  const now = Date.now();
  if (!force && now - lastFallbackCheck < FALLBACK_CACHE_MS) return;
  lastFallbackCheck = now;
  try {
    const req = httpsRequest(
      {
        hostname: 'api.github.com',
        path: `/repos/${REPO}/releases/latest`,
        method: 'GET',
        headers: { 'User-Agent': 'dontbemichael-updater', Accept: 'application/vnd.github+json' },
        timeout: 10_000
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { body += d; if (body.length > 262_144) req.destroy(); });
        res.on('end', () => {
          try {
            const rel = JSON.parse(body) as { tag_name?: string; html_url?: string; body?: string; assets?: Array<{ name?: string; browser_download_url?: string }> };
            const tag = rel.tag_name ?? '';
            // Offer a release only when it carries this platform's installer: a
            // release published without Windows (R8) is not an update for Windows.
            const downloadUrl = pickDownloadAsset(rel.assets);
            if (tag && downloadUrl && isNewerRelease(tag, app.getVersion())) {
              emit({
                state: 'available-manual',
                version: tag.replace(/^v/, ''),
                url: rel.html_url ?? `https://github.com/${REPO}/releases/latest`,
                reason,
                downloadUrl,
                // Already in the response we just parsed — carrying it costs
                // nothing and lets the notify-only toast show "What's new" too.
                // NOT a new request: see TELEMETRY.md, this app never adds one.
                notes: typeof rel.body === 'string' ? rel.body : undefined
              });
            }
          } catch { /* malformed body — try again next interval */ }
        });
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => { /* offline — try again next interval */ });
    req.end();
  } catch { /* never let the fallback take the app down */ }
}

/** electron-updater's checkForUpdates has no timeout of its own. If the feed
 *  request opens but never responds (a stalled connection, a captive portal, a
 *  half-open socket after the machine sleeps), the promise never settles, so
 *  runCheck never leaves 'checking', the badge spins forever, and nothing is
 *  logged. And electron-updater caches its in-flight check promise, so once one
 *  check hangs, every later check returns that same hung promise. A hard cap is
 *  what guarantees the check always reaches a terminal state, and it is why a
 *  wedged updater shows a definite error on every tick instead of a permanent
 *  spinner. Generous, because the feed payload (a few-hundred-byte YAML) is
 *  tiny, so anything past this is hung, not merely slow. */
const CHECK_TIMEOUT_MS = 30_000;

/** Reject after `ms` if `p` has not settled; clears the timer either way so a
 *  slow-but-successful check leaves no dangling handle. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
    p.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

/**
 * One check. Native first; on failure, report the real error AND degrade to the
 * notify-only poll for THIS check only — the next tick tries native again, so a
 * single blip no longer costs the session its ability to self-update.
 */
async function runCheck(): Promise<{ ok: boolean; error?: string }> {
  emit({ state: 'checking' });
  try {
    // Hard-capped so a stalled feed request cannot leave the badge on 'checking'
    // forever (see withTimeout above); a timeout falls through to the catch,
    // which logs it, shows an error state, and runs the notify-only fallback.
    // A failed auto download is handled by the 'error' listener; its promise
    // also rejects, and uncaught that was an anonymous EPERM (#795). Caught in
    // the timed promise, so a check answering after the timeout is caught too.
    const result = await withTimeout(
      loadAutoUpdater()
        .then((autoUpdater) => autoUpdater.checkForUpdates())
        .then((r) => { void r?.downloadPromise?.catch(() => undefined); return r; }),
      CHECK_TIMEOUT_MS,
      'update check'
    );
    // isUpdateAvailable is false for a newer release this computer is too old
    // for (minimumSystemVersion, tools/release-assets.cjs): nothing to offer.
    if (!result || result.isUpdateAvailable === false || !isNewerRelease(result.updateInfo.version, app.getVersion())) {
      emit({ state: 'not-available' });
      // An rc build asks the native updater for prereleases, and GitHubProvider
      // then only takes releases in the SAME channel ('rc'), so the clean
      // release that follows (0.1.1 after 0.1.1-rc.2) is never offered
      // natively. Ask releases/latest too (cached like any fallback); it offers
      // a newer clean release as available-manual. rc to rc stays native.
      if (/^\d+\.\d+\.\d+-/.test(app.getVersion())) fallbackCheck(undefined);
    }
    // `update-available` / `download-progress` / `update-downloaded` handlers
    // (wired in initAutoUpdater) carry it from here.
    return { ok: true };
  } catch (e) {
    const message = errText(e);
    // electron-updater emits 'error' and then rethrows, so the error listener
    // has already said not-available for a release without this platform's
    // update file (R8). Stay there: no error state, no fallback.
    if (isMissingChannelFile(e)) {
      logLine(`no update file for this platform in the latest release: ${message}`);
      emit({ state: 'not-available' });
      return { ok: true };
    }
    logLine(`native check failed: ${message}`);
    emit({ state: 'error', message });
    fallbackCheck(message);
    return { ok: false, error: message };
  }
}

/** Explicitly start (or restart) the download. Safe to call twice. */
async function runDownload(): Promise<{ ok: boolean; error?: string }> {
  try {
    const autoUpdater = await loadAutoUpdater();
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (e) {
    const message = errText(e);
    if (isMissingChannelFile(e)) {
      logLine(`no update file for this platform in the latest release: ${message}`);
      emit({ state: 'not-available' });
      return { ok: true };
    }
    logLine(`download failed: ${message}`);
    emit({ state: 'error', message });
    fallbackCheck(message);
    return { ok: false, error: message };
  }
}

/**
 * Start the updater. Call once from app.whenReady with an accessor for the
 * primary window's webContents. Safe to call in dev (registers IPC, no polling).
 */
/** DEV ONLY — a realistic release body for `update:simulate`.
 *
 *  Structurally a copy of the REAL v0.4.4 release body, not of CHANGELOG.md, and
 *  the difference is load-bearing: summarizeReleaseNotes digests the first section
 *  that yields list items, so it must skip a title, a marketing paragraph, a rule
 *  and a `> [!IMPORTANT]` block before reaching the bullets. Fed the CHANGELOG
 *  shape instead (bold lead paragraph, then `### Fixed`) it returns ONE bullet —
 *  the lead paragraph, clipped mid-sentence. Verified against the published
 *  v0.4.4-rc.1 body: this shape yields the same 3 bullets the real toast shows. */
const SIMULATED_NOTES = `# Don't Be Michael v9.9.9

**A local hive of Claude Code, Codex & Gemini agents that run themselves** —
messaging, routing, and remembering, coordinated by Michael, your office manager, who you talk to.

---

## What's new in 9.9.9 — *simulated release*

**On Windows, agents were never told they could message each other.** They started, rendered, and
looked perfectly healthy — but a multi-line prompt handed to a CLI through \`cmd.exe\` is cut off at
its first newline.

- **Agent-to-agent messaging works on Windows.** Prompt-carrying spawns now run the CLI's real
  interpreter directly instead of routing through \`cmd.exe\`, so the whole protocol survives.
- **Setup can finish again.** Accepting the suggested \`~/HarnessAgents\` folder wrote a literal
  \`~\`, and the wizard then died on \`ENOENT: mkdir '~/HarnessAgents'\`.
- **Copying from a terminal is clean.** The Edit menu was intercepting ⌘C before the terminal saw it.
- **Agent terminals are UTF-8.** They ran with no locale at all.`;

export function initAutoUpdater(getWebContents: () => WebContents | null, from?: UpdaterHost): void {
  sendTo = getWebContents;
  if (from) host = from;

  // IPC surface is registered unconditionally so the renderer can always call it.
  ipcMain.handle('update:restartAndInstall', async () => {
    if (!app.isPackaged) return { ok: false, error: 'dev build: updates are only installed in packaged apps' };
    if (pendingRestart) return { ok: false, error: 'a restart is already in progress' };
    if (!waiting()) return { ok: false, error: 'no update is ready to install' };
    logLine('restart to install requested by the user');
    const cancelled = new Promise<{ ok: boolean; error?: string }>((resolve) => { pendingRestart = resolve; });
    // Closing only: everyone saves first, then installThenQuit runs as the last
    // step. This settles ONLY if the close was called off; otherwise the
    // process ends and the renderer's promise dies with the window.
    host.askToClose();
    return await cancelled;
  });
  ipcMain.handle('update:plan', () => plan());
  ipcMain.handle('update:later', () => { remember({ later: Date.now() }); return sendPlan(); });
  ipcMain.handle('update:newsSeen', () => { if (memory.news) remember({ news: false }); return sendPlan(); });
  ipcMain.handle('update:setOnClose', (_evt, on: unknown) => { if (typeof on === 'boolean') host.installOnClose.set(on); return sendPlan(); });
  ipcMain.handle('update:skipInstall', () => { installing?.skip(); });
  ipcMain.handle('update:checkNow', async () => {
    if (!app.isPackaged) return { ok: false, error: 'dev build: updates are only checked in packaged apps' };
    return runCheck();
  });
  ipcMain.handle('update:download', async () => {
    if (!app.isPackaged) return { ok: false, error: 'dev build: updates are only downloaded in packaged apps' };
    return runDownload();
  });
  /** Re-serve the last known status to a freshly loaded window. */
  ipcMain.handle('update:current', () => lastStatus ?? { state: 'idle' });
  /** What's new in Settings: the notes of the version you are on, on request,
   *  so the click always shows something in the app (owner, 2026-10-02). Same
   *  public endpoint the post-update check reads; dev builds answer too. */
  ipcMain.handle('update:releaseNotes', () => new Promise<{ version: string; notes?: string; url: string }>((resolve) => {
    const version = app.getVersion();
    fetchReleaseBody(version, (notes) => resolve({ version, notes, url: `https://github.com/${REPO}/releases/tag/v${version}` }));
  }));
  /**
   * DEV ONLY — push a synthetic status so Michael's update card on Ask me can be seen without a
   * real release. The card shows for exactly two states ('downloaded' and
   * 'available-manual'), and a dev build can reach NEITHER: the whole polling
   * block below is behind `app.isPackaged`, and checkNow/download refuse above.
   * So the one UI that only ever appears at release time was the one UI nobody
   * could look at while building it.
   *
   * Hard-gated on `!app.isPackaged` — in a shipped build this handler answers
   * `{ok:false}` and can never fabricate an update for a real user.
   */
  ipcMain.handle('update:simulate', (_evt, opts: unknown) => {
    if (app.isPackaged) return { ok: false, error: 'simulate is dev-only' };
    const o = (opts ?? {}) as { state?: string; version?: string; notes?: string };
    const version = typeof o.version === 'string' && o.version ? o.version : '9.9.9';
    memory = { ...memory, later: null };
    const notes = typeof o.notes === 'string' ? o.notes : SIMULATED_NOTES;
    emit(o.state === 'downloaded'
      ? { state: 'downloaded', version, notes }
      : { state: 'available-manual', version, notes, url: `https://github.com/${REPO}/releases/tag/v${version}`, downloadUrl: installerUrl(version, process.platform, process.arch, isDebianFamily()) });
    logLine(`SIMULATED ${o.state === 'downloaded' ? 'downloaded' : 'available-manual'} ${version} (dev only)`);
    return { ok: true };
  });
  // First launch after the version moved: fetch THIS release's notes for What's
  // new (the just-updated state). The stamp is the updater's own. The fetch
  // failing just means no notes, never a broken boot.
  try {
    const stampFile = join(app.getPath('userData'), 'last-run-version');
    let previous: string | null = null;
    try { previous = readFileSync(stampFile, 'utf8').trim() || null; } catch { /* first run */ }
    const current = app.getVersion();
    let saved: unknown = null;
    try { saved = JSON.parse(readFileSync(memoryFile(), 'utf8')); } catch { /* none yet, or damaged: nothing was tried */ }
    remember(startMemory(saved, current, previous, Date.now()));
    // The stamp write stays UNCONDITIONAL on a version change (it already ran
    // even when `previous` was null), which is what arms every install that
    // boots this version even once. Its own try/catch so an unwritable
    // userData cannot skip the decision below by throwing to the outer catch.
    let stamped = false;
    if (previous !== current) {
      try {
        mkdirSync(app.getPath('userData'), { recursive: true });
        writeFileSync(stampFile, current + '\n', 'utf8');
        stamped = true;
      } catch (e) {
        logLine(`last-run-version stamp failed: ${errText(e)}`);
      }
    }
    // Gated on the stamp having LANDED, not merely been attempted: if the
    // stamp cannot be written, `previous` stays null on every future launch,
    // so firing here would mark every single boot as just updated forever.
    // Marking it zero times on an unwritable userData is the lesser failure.
    if (stamped && shouldMarkJustUpdated(previous, current)) {
      logLine(`first run of ${current} (previous ${previous ?? 'none'}); fetching its release page`);
      fetchReleaseBody(current, (notes) => {
        emit({ state: 'just-updated', version: current, notes });
        logLine(`just-updated ${current} ${notes ? 'with' : 'without'} release notes`);
      });
    }
  } catch (e) {
    logLine(`post-update check failed: ${errText(e)}`);
  }
  ipcMain.handle('update:openRelease', (_evt, url: unknown) => {
    let href = typeof url === 'string' ? url : `https://github.com/${REPO}/releases/latest`;
    // Only ever open the project's releases page — this is not a generic opener.
    if (!href.startsWith(`https://github.com/${REPO}/`)) return { ok: false };
    // The badge builds its link in the renderer, which cannot tell Ubuntu from
    // other Linux: there the .deb, as the update check offers.
    if (process.platform === 'linux' && isDebianFamily()) href = debianInstallerUrl(href);
    // An asset URL means the badge's download click, not the notes link. It is
    // the only trace the manual path leaves in updater.log. Nothing depends on
    // it and openExternal has already been decided above.
    const asset = /\/releases\/download\/v([0-9][^/]*)\//.exec(href);
    if (asset) logLine(`manual download opened: ${asset[1]}`);
    void shell.openExternal(href);
    return { ok: true };
  });

  if (!app.isPackaged) return;
  if (started) return;
  started = true;

  void (async () => {
    try {
      const autoUpdater = await loadAutoUpdater();
      autoUpdater.autoDownload = true;
      // Never the library's own install on quit: on a Mac it hands the update
      // over at once and can't take it back, on Windows a shutdown during it
      // leaves no app (update-on-close.md). installThenQuit does it instead.
      autoUpdater.autoInstallOnAppQuit = false;
      autoUpdater.on('update-available', (info) => {
        logLine(`update available: ${info.version}`);
        emit({ state: 'available', version: info.version, notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined });
      });
      autoUpdater.on('download-progress', (p) => {
        const version = lastStatus && 'version' in lastStatus ? lastStatus.version : app.getVersion();
        emit({ state: 'downloading', version, percent: clampPercent(p.percent) });
      });
      autoUpdater.on('update-downloaded', (info) => {
        const notes = typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined;
        // This install refused it before (a code signature it does not accept):
        // every restart would fail the same way, so only the download is offered.
        if (memory.refused?.version === info.version) {
          logLine(`install refused for ${info.version} before; offering the manual download`);
          emit({
            state: 'available-manual', version: info.version, notes, reason: memory.refused.reason, installFailed: true,
            url: `https://github.com/${REPO}/releases/tag/v${info.version}`,
            downloadUrl: installerUrl(info.version, process.platform, process.arch, isDebianFamily())
          });
          return;
        }
        logLine(`update downloaded: ${info.version} (${closesWithout() ?? 'installs when the app closes'})`);
        emit({ state: 'downloaded', version: info.version, notes });
      });
      autoUpdater.on('error', (err) => {
        const message = errText(err);
        // Closing: the install could not go on, so the app ends without it. A
        // failed check while closing is stillNewest's to judge.
        if (installing) { if (installHanded) installing.fail(message); return; }
        if (isMissingChannelFile(err)) {
          logLine(`no update file for this platform in the latest release: ${message}`);
          emit({ state: 'not-available' });
          return;
        }
        logLine(`native updater error: ${message}`);
        emit({ state: 'error', message });
        // Notify-only for THIS failure; the next tick still tries native.
        fallbackCheck(message);
      });
      logLine(`native updater ready (current v${app.getVersion()})`);
    } catch (e) {
      // Reaching here means the module itself is unusable — the exact class of
      // bug that hid from v0.3.4 to v0.3.6. Say so loudly, in the log and the UI.
      const message = errText(e);
      logLine(`electron-updater unavailable; notify-only mode: ${message}`);
      emit({ state: 'error', message });
    }

    const tick = (): void => { void runCheck(); };
    // First check shortly after boot (don't compete with spawn/startup I/O),
    // then every CHECK_INTERVAL_MS.
    setTimeout(tick, 30_000);
    setInterval(tick, CHECK_INTERVAL_MS);
    // A card comes due by time alone.
    setInterval(sendPlan, 60 * 60 * 1000);
    powerMonitor.on('shutdown', () => { shutdownAt = Date.now(); });
  })();
}
