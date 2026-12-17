'use strict';

// A Restart for an update always comes to an end (#732).
//
// quitAndInstall() can neither quit nor raise an error: electron-updater's
// BaseUpdater (Windows, Linux) ignores the call after a Restart the owner
// cancelled, and MacUpdater waits silently for Squirrel. The handler then
// waited forever: the update card stayed hidden and every other Restart got
// "a restart is already in progress".
//
// The real src/main/updater.ts runs here, bundled with esbuild, against a fake
// electron and a fake electron-updater whose BaseUpdater copies 6.8.9's flag
// handling. Timers are fake, so the watchdog runs without waiting 20 seconds.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');

const bundled = buildSync({
  entryPoints: [path.join(__dirname, '..', 'src/main/updater.ts')],
  bundle: true, write: false, platform: 'node', format: 'cjs',
  external: ['electron', 'electron-updater']
}).outputFiles[0].text
  // esbuild keeps a dynamic import of an external module; route it to the fake.
  .replace(/import\(["']electron-updater["']\)/g, 'Promise.resolve(require("electron-updater"))');

/** Fake timers: `advance(ms)` fires what is due, in order. */
function clock() {
  let now = 0; let seq = 0; const timers = new Map();
  return {
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + (ms || 0), fn }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = due[1].at; due[1].fn();
      }
      now = end;
    }
  };
}

/** BaseUpdater's quitAndInstall/install, as in electron-updater 6.8.9. */
function baseUpdater(app) {
  const u = {
    quitAndInstallCalled: false, installs: 0, ignored: 0,
    install() {
      if (u.quitAndInstallCalled) { u.ignored++; return false; }
      u.quitAndInstallCalled = true; u.installs++; return true;
    },
    quitAndInstall() {
      if (u.install()) setImmediate(() => app.quit());
      else u.quitAndInstallCalled = false;
    },
    on() {}
  };
  return u;
}

/** MacUpdater before Squirrel has the update: it only waits. */
function macWaitingUpdater() {
  const u = { waits: 0, quitAndInstall() { u.waits++; }, on() {} };
  return u;
}

function load({ platform = 'win32', updater: make } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restart-watchdog-'));
  const handlers = new Map();
  const listeners = new Map();
  const app = {
    isPackaged: false,
    getPath: () => dir,
    getVersion: () => '1.0.0',
    on: (evt, fn) => { listeners.set(evt, [...(listeners.get(evt) || []), fn]); },
    quits: 0,
    // Like the app with agents running: before-quit fires, index.ts holds the
    // quit for the warning, and the process stays alive.
    quit() { app.quits++; for (const fn of listeners.get('before-quit') || []) fn({ preventDefault() {} }); }
  };
  const updater = make(app);
  const electron = { app, ipcMain: { handle: (n, fn) => handlers.set(n, fn) }, shell: { openExternal() {} } };
  const fakeRequire = (id) => {
    if (id === 'electron') return electron;
    if (id === 'electron-updater') return { autoUpdater: updater };
    return require(id);
  };
  const t = clock();
  const fakeProcess = new Proxy(process, { get: (target, key) => (key === 'platform' ? platform : Reflect.get(target, key)) });
  const mod = { exports: {} };
  const silent = { ...console, log() {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', 'process', 'console', bundled)(
    fakeRequire, mod, mod.exports, t.setTimeout, t.clearTimeout, fakeProcess, silent);
  mod.exports.initAutoUpdater(() => null);
  const restart = () => handlers.get('update:restartAndInstall')();
  const settled = (p) => { let v; p.then((x) => { v = x; }); return () => v; };
  const tick = () => new Promise((r) => setImmediate(r));
  return { api: mod.exports, app, updater, restart, settled, tick, clock: t, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('a Restart whose quit never comes settles, and Restart works again', async () => {
  // Value: protects=the card coming back; fails_when=the handler awaits only cancel/error; why_new=#732; seam=fake electron + electron-updater; no_claim=a real NSIS install
  const h = load({ updater: () => ({ quitAndInstall() {}, on() {} }) });
  try {
    const first = h.settled(h.restart());
    await h.tick();
    assert.equal(first(), undefined, 'still waiting while the quit may yet start');
    h.clock.advance(19_000); await h.tick();
    assert.equal(first(), undefined, 'not cut short early');
    h.clock.advance(1_000); await h.tick();
    assert.deepEqual(first(), { ok: false, error: h.api.RESTART_DID_NOT_START });
    const again = h.settled(h.restart());
    await h.tick();
    assert.notDeepEqual(again(), { ok: false, error: 'a restart is already in progress' }, 'the next Restart is taken, not refused');
  } finally { h.cleanup(); }
});

test('a second Restart after a cancelled one restarts (BaseUpdater flag left set)', async () => {
  // Value: protects=Restart after a cancel; fails_when=the stale quitAndInstallCalled is left set; why_new=#732; seam=BaseUpdater 6.8.9 flag logic copied; no_claim=what the first spawned installer does
  const h = load({ updater: baseUpdater });
  try {
    const first = h.settled(h.restart());
    await h.tick(); await h.tick();
    assert.equal(h.app.quits, 1, 'the first Restart asks the app to quit');
    h.api.abortPendingRestart(); // the owner cancels at the quit warning
    await h.tick();
    assert.deepEqual(first(), { ok: false, error: 'cancelled' });
    assert.equal(h.updater.quitAndInstallCalled, true, 'electron-updater leaves its flag set after the cancel');

    const second = h.settled(h.restart());
    await h.tick(); await h.tick();
    assert.equal(h.updater.ignored, 0, 'the call is not silently ignored');
    assert.equal(h.app.quits, 2, 'the second Restart asks the app to quit again');
    h.clock.advance(60_000); await h.tick();
    assert.equal(second(), undefined, 'the quit started, so the watchdog stays out of it');
  } finally { h.cleanup(); }
});

test('the watchdog never cuts short a quit warning the owner is reading', async () => {
  // Value: protects=the owner deciding at the warning; fails_when=the timer is not stopped when the quit starts; why_new=#732; seam=noteRestartQuitStarted from the window close path; no_claim=renderer modal
  const h = load({ platform: 'darwin', updater: () => ({ quitAndInstall() {}, on() {} }) });
  try {
    const p = h.settled(h.restart());
    await h.tick();
    h.api.noteRestartQuitStarted(); // Squirrel closed the window, the warning is up
    h.clock.advance(120_000); await h.tick();
    assert.equal(p(), undefined);
    h.api.abortPendingRestart();
    await h.tick();
    assert.deepEqual(p(), { ok: false, error: 'cancelled' });
  } finally { h.cleanup(); }
});

test('on a Mac still waiting for Squirrel, the next Restart waits instead of arming a second install', async () => {
  // Value: protects=against the double Squirrel install wedge; fails_when=quitAndInstall is called again after the watchdog; why_new=#732; seam=MacUpdater wait faked; no_claim=Squirrel itself
  const h = load({ platform: 'darwin', updater: macWaitingUpdater });
  try {
    const first = h.settled(h.restart());
    await h.tick();
    h.clock.advance(20_000); await h.tick();
    assert.deepEqual(first(), { ok: false, error: h.api.RESTART_DID_NOT_START });
    const second = h.settled(h.restart());
    await h.tick();
    assert.equal(h.updater.waits, 1, 'MacUpdater still holds the first wait; no second one');
    h.clock.advance(20_000); await h.tick();
    assert.deepEqual(second(), { ok: false, error: h.api.RESTART_DID_NOT_START }, 'and it still ends');
  } finally { h.cleanup(); }
});
