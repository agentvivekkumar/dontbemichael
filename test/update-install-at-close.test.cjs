'use strict';
/**
 * Installing as the last step of closing (docs/designs/update-on-close.md),
 * through the real updater.ts with electron and electron-updater stood in:
 * what each way of closing installs, and how it ends when it does not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

// The updater's own schedule (first check after 30 s, then hours) must not hold the test open.
const realTimeout = globalThis.setTimeout;
const realInterval = globalThis.setInterval;
globalThis.setTimeout = (fn, ms, ...a) => { const t = realTimeout(fn, ms, ...a); if (ms > 2_000) t.unref(); return t; };
globalThis.setInterval = (fn, ms, ...a) => { const t = realInterval(fn, ms, ...a); t.unref(); return t; };

const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const realPlatform = process.platform;
const realExec = process.execPath;
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const until = async (is) => { for (let i = 0; i < 400 && !is(); i++) await new Promise((r) => realTimeout(r, 10)); assert.ok(is(), 'it never happened'); };
const SIGNATURE = 'Code signature at URL file:///x/ did not pass validation: code failed to satisfy specified code requirement(s)';

/** A start of the app. Give `dir` to start again in the same place. */
async function start({ platform = 'darwin', on = true, dir, running = '0.8.0', newest = '0.8.1', download = '0.8.1' } = {}) {
  const root = dir ?? fs.mkdtempSync(path.join(os.homedir(), '.md-update-close-'));
  if (!dir) { dirs.push(root); fs.mkdirSync(path.join(root, 'Applications/Office.app/Contents/MacOS'), { recursive: true }); fs.mkdirSync(path.join(root, 'data')); }
  const handlers = new Map();
  const sent = [];
  const app = { isPackaged: true, getVersion: () => running, getPath: () => path.join(root, 'data'), quit: () => { a.asked += 1; } };
  const native = new EventEmitter();
  const power = new EventEmitter();
  const lib = new EventEmitter();
  const a = { root, asked: 0, windows: [sent, []], handed: [], sent, native, power, lib, on, newest, ended: null, call: (c, ...x) => handlers.get(c)({}, ...x) };
  lib.checkForUpdates = async () => { if (a.newest instanceof Error) throw a.newest; return { isUpdateAvailable: a.newest !== running, updateInfo: { version: a.newest } }; };
  lib.quitAndInstall = () => { a.handed.push(lib.autoRunAppAfterInstall); };
  for (const [name, exports] of [['electron', { app, autoUpdater: native, powerMonitor: power, ipcMain: { handle: (c, fn) => handlers.set(c, fn) }, shell: {} }], ['electron-updater', { autoUpdater: lib }]]) {
    const file = require.resolve(name);
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
  }
  Object.defineProperty(process, 'platform', { value: platform });
  process.execPath = path.join(root, 'Applications/Office.app/Contents/MacOS/Office');
  delete require.cache[require.resolve('./load-ts.cjs')];
  a.updater = require('./load-ts.cjs')('src/main/updater.ts');
  fs.writeFileSync(path.join(root, 'data/last-run-version'), `${running}\n`);
  a.updater.initAutoUpdater(() => ({ send: (c, p) => sent.push([c, p]) }), { askToClose: () => { a.asked += 1; }, tellEveryWindow: (c, p) => { for (const w of a.windows) w.push([c, p]); }, installOnClose: { get: () => a.on, set: (v) => { a.on = v; } } });
  await settle();
  if (download) lib.emit('update-downloaded', { version: download });
  /** What index.ts does at the end of a close. */
  a.close = (onlyAsked = false) => {
    const end = a.updater.installAtEnd(onlyAsked);
    if (end) void a.updater.installThenQuit(end, (reopen) => { a.ended = { reopen }; });
    return end;
  };
  a.memory = () => JSON.parse(fs.readFileSync(path.join(root, 'data/update-wait.json'), 'utf8'));
  a.status = () => sent.filter(([c]) => c === 'update:status').at(-1)?.[1];
  return a;
}
test.afterEach(() => { Object.defineProperty(process, 'platform', { value: realPlatform }); process.execPath = realExec; });
const posix = { skip: realPlatform === 'win32' ? 'needs ps and the Mac app folder rules' : false };

test('a close installs the waiting update, and does not reopen', posix, async () => {
  const a = await start();
  assert.equal(a.lib.autoInstallOnAppQuit, false, 'never the library\'s own install on quit');
  assert.equal(a.close(), 'close');
  await until(() => a.handed.length > 0);
  assert.deepEqual(a.handed, [false]);
  assert.deepEqual(a.sent.find(([c]) => c === 'update:installing')[1], { version: '0.8.1', reopen: false });
  assert.equal(a.lib.autoDownload, false, 'nothing new is downloaded while closing');
  assert.equal(a.ended, null, 'the installer ends the app');
});

test('what never installs at a close: switched off, Windows, Linux, nothing waiting, Force quit, a shutdown', posix, async () => {
  assert.equal((await start({ on: false })).close(), null);
  assert.equal((await start({ platform: 'win32' })).close(), null);
  assert.equal((await start({ platform: 'linux' })).close(), null);
  assert.equal((await start({ download: null })).close(), null);
  const a = await start();
  assert.equal(a.close(true), null, 'Force quit now, or reopening after a Claude Code update');
  a.power.emit('shutdown');
  assert.equal(a.close(), null, 'the computer is shutting down');
});

test('closing down the computer can take long: the guard outlasts closing time, and is asked again at the last step', posix, async (t) => {
  const a = await start();
  const now = Date.now;
  t.after(() => { Date.now = now; });
  a.power.emit('shutdown');
  Date.now = () => now() + 20 * 60_000;
  assert.equal(a.close(), null, '20 minutes later, still closing');
  Date.now = now;
  const b = await start();
  b.lib.checkForUpdates = async () => { b.power.emit('shutdown'); return { isUpdateAvailable: true, updateInfo: { version: '0.8.1' } }; };
  b.close();
  await until(() => b.ended);
  assert.deepEqual([b.handed, b.ended], [[], { reopen: false }]);
});

test('a click is never lost to a newer version found while the office closes: it reopens', async () => {
  const a = await start({ platform: 'win32' });
  void a.call('update:restartAndInstall');
  await settle();
  a.lib.emit('update-available', { version: '0.8.2' });
  assert.equal(a.close(), 'restart');
  await until(() => a.ended);
  assert.deepEqual([a.handed, a.ended], [[], { reopen: true }]);
});

test('every window says it is installing, not only the first', posix, async () => {
  const a = await start();
  a.close();
  await until(() => a.handed.length > 0);
  for (const w of a.windows) assert.ok(w.some(([c]) => c === 'update:installing'));
});

test('switching it off counts at once, also for an update already downloaded', posix, async () => {
  const a = await start();
  assert.equal((await a.call('update:setOnClose', false)).on, false);
  assert.equal(a.close(), null);
});

test('an app folder that needs a password keeps the one click', { skip: posix.skip || (process.getuid?.() === 0 ? 'root can write anywhere' : false) }, async () => {
  const a = await start();
  const folder = path.join(a.root, 'Applications');
  fs.chmodSync(folder, 0o555);
  try {
    assert.equal(a.close(), null);
    assert.equal((await a.call('update:plan')).notOnClose, 'folder');
  } finally { fs.chmodSync(folder, 0o755); }
});

test('a version that was taken back, replaced or can not be checked is left alone', posix, async () => {
  for (const newest of ['0.8.0', '0.8.2', new Error('net::ERR_INTERNET_DISCONNECTED')]) {
    const a = await start();
    a.newest = newest;
    a.close();
    await until(() => a.ended);
    assert.deepEqual([a.handed, a.ended, a.memory().tries], [[], { reopen: false }, null], String(newest));
  }
});

test('the one click only asks the app to close; the install waits for the end, then reopens', async () => {
  for (const platform of ['win32', 'linux', 'darwin']) {
    const a = await start({ platform, on: false });
    let answer = null;
    void a.call('update:restartAndInstall').then((r) => { answer = r; });
    await settle();
    assert.deepEqual([a.asked, a.handed, answer], [1, [], null], `${platform}: nobody has saved yet`);
    assert.equal((await a.call('update:restartAndInstall')).ok, false, 'a second press does nothing');
    assert.equal(a.asked, 1);
    assert.equal(a.close(true), 'restart', 'also through Force quit now');
    await until(() => a.handed.length > 0);
    assert.deepEqual(a.handed, [true]);
  }
});

test('a cancelled restart leaves nothing behind and works the next time (issue 732)', async () => {
  const a = await start({ platform: 'win32' });
  const first = a.call('update:restartAndInstall');
  await settle();
  a.updater.abortPendingRestart();
  assert.deepEqual(await first, { ok: false, error: 'cancelled' });
  assert.deepEqual([a.handed, a.close()], [[], null], 'an ordinary close afterwards installs nothing on Windows');
  void a.call('update:restartAndInstall');
  await settle();
  assert.equal(a.close(), 'restart');
  await until(() => a.handed.length > 0);
});

test('a click that can not install brings the office back and says so', async () => {
  const a = await start({ platform: 'win32' });
  void a.call('update:restartAndInstall');
  await settle();
  a.close();
  await until(() => a.handed.length > 0);
  a.lib.emit('error', new Error('EPERM: operation not permitted'));
  assert.deepEqual(a.ended, { reopen: true });
  const again = await start({ dir: a.root, platform: 'win32' });
  const plan = await again.call('update:plan');
  assert.deepEqual([plan.failed, plan.cardDue, again.status().state], [true, true, 'downloaded']);
});

test('a refused signature is remembered: the next start offers the download', posix, async () => {
  const a = await start();
  a.close();
  await until(() => a.handed.length > 0);
  a.lib.emit('error', new Error(SIGNATURE));
  assert.deepEqual(a.ended, { reopen: false });
  const again = await start({ dir: a.root });
  assert.deepEqual([again.status().state, again.status().installFailed, again.close()], ['available-manual', true, null]);
  const next = await start({ dir: a.root, newest: '0.8.2', download: '0.8.2' });
  assert.equal(next.close(), 'close', 'a newer version gets its own try');
});

test('two installs at close that did not take end the tries, and the card says so', posix, async () => {
  let a = await start();
  for (const n of [1, 2]) {
    assert.equal(a.close(), 'close', `try ${n}`);
    await until(() => a.handed.length > 0);
    assert.equal(a.memory().tries?.n ?? 0, n - 1, 'not counted before it is staged');
    a.native.emit('update-downloaded');
    assert.equal(a.memory().tries.n, n);
    a = await start({ dir: a.root });
  }
  assert.equal(a.close(), null);
  const plan = await a.call('update:plan');
  assert.deepEqual([plan.notOnClose, plan.failed, plan.cardDue], ['failed', true, true]);
  const updated = await start({ dir: a.root, running: '0.8.1', download: null });
  assert.equal(updated.memory().tries, null, 'the new version starts afresh');
});

test('Close without installing ends at once and counts nothing', posix, async () => {
  const a = await start();
  a.close();
  await until(() => a.handed.length > 0);
  await a.call('update:skipInstall');
  assert.deepEqual([a.ended, a.memory().tries], [{ reopen: false }, null]);
  a.lib.emit('error', new Error('late'));
  assert.deepEqual(a.ended, { reopen: false }, 'and only once');
});

test('an installer that never answers does not keep the app open', posix, async (t) => {
  const a = await start();
  const waits = [];
  const was = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => { if (ms >= 60_000) { waits.push({ fn, ms }); return 0; } return was(fn, ms); };
  t.after(() => { globalThis.setTimeout = was; });
  a.close();
  await until(() => a.handed.length > 0);
  assert.equal(waits.length, 1);
  assert.equal(waits[0].ms, 60_000);
  waits[0].fn();
  assert.deepEqual([a.ended, a.memory().tries.n], [{ reopen: false }, 1]);
});

test('what is new waits until it is opened once', async () => {
  const a = await start({ download: null });
  const dir = a.root;
  // As the first start after 0.7.9 leaves it (starting that here would fetch the release page).
  const mem = require('./load-ts.cjs')('src/shared/updateOnClose.ts').startMemory(null, '0.8.0', '0.7.9', Date.now());
  fs.writeFileSync(path.join(dir, 'data/update-wait.json'), JSON.stringify(mem));
  const b = await start({ dir, download: null });
  assert.equal((await b.call('update:plan')).whatsNew, true);
  assert.equal((await b.call('update:newsSeen')).whatsNew, false);
  const c = await start({ dir, download: null });
  assert.equal((await c.call('update:plan')).whatsNew, false);
});

test('index.ts: every way out either installs last or not at all', () => {
  const main = fs.readFileSync(path.join(__dirname, '../src/main/index.ts'), 'utf8');
  const at = (from, to) => main.slice(main.indexOf(from), main.indexOf(to, main.indexOf(from)));
  const quit = at('function teardownAndQuit(', '\n}\n');
  assert.ok(quit.indexOf('stopTheOffice()') < quit.indexOf('installThenQuit('), 'after everything is stopped');
  assert.ok(quit.indexOf('installAtEnd(') < quit.indexOf('stopTheOffice()'), 'decided while settings can still be read');
  assert.match(at("ipcMain.handle('app:confirmClose'", '\n});'), /teardownAndQuit\(\{ onlyAskedUpdate: true \}\)/, 'Force quit now');
  assert.match(at("app.on('before-quit'", '\n});'), /if \(count === 0\) \{[\s\S]*if \(installAtEnd\(false\)\) \{ e\.preventDefault\(\); teardownAndQuit\(\); \}\s*return;/, 'with no agents too');
  for (const fn of ['function switchOffice(', 'function stopForReset(']) assert.doesNotMatch(at(fn, '\n}\n'), /installThenQuit|installAtEnd|teardownAndQuit/, fn);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src/main/restart.ts'), 'utf8'), /updater/);
  // Leaving for an office of their own is a restart, not a close: no install races the reopening.
  assert.match(fs.readFileSync(path.join(__dirname, '../src/main/staffApp.ts'), 'utf8'), /'staff:own'[^\n]*await link\.leave\(\); restartApp\(app\); \}\)/);
  assert.match(main, /tellEveryWindow: [^\n]*BrowserWindow\.getAllWindows\(\)/);
});

test('an employee\'s app has the same updates, without the office\'s card', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  assert.match(read('src/main/index.ts'), /openStaff\(\);\n\s*app\.on\('activate', openStaff\);\n\s*initAutoUpdater\(staffContents, updaterHost\);\n\s*return;/);
  const preload = read('src/preload/staff.ts');
  for (const c of [...read('src/renderer/src/components/updatePlan.tsx').matchAll(/window\.cth\.(\w+)/g), ...read('src/renderer/src/components/UpdateBadge.tsx').matchAll(/window\.cth\.(update\w+|onUpdate\w+)/g)]) {
    assert.match(preload, new RegExp(`\\b${c[1]}:`), `${c[1]} is missing for an employee`);
  }
  assert.match(read('src/renderer/src/shell/useNeedsYou.ts'), /if \(!EMPLOYEE\) followUpdates\(\);/);
});
