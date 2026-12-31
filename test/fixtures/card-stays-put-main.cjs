'use strict';
// Electron main for card-stays-put.electron.test.cjs: one window per case, side
// by side. Each acts as the active window, as a hidden one sends no focus events.
// With STAY_SHOTS set to a folder, each step is saved there as a picture.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
// The board scrolls on frames. On Windows and Linux Chromium gives a hidden
// window none, so there the windows are shown (as in dock-scroll-main.cjs).
const show = process.platform !== 'darwin';
for (const flag of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.on('window-all-closed', () => {});
const cases = {
  own: ["start('parts', 8)", "type('mine', 0, 'Ask the baker')", "arrive('new')"],
  pick: ["start('choice', 8)", "pick('mine')", "arrive('new')"],
  main: ["start('plain', 8)", "type('mine', -1, 'Ask the baker')", "arrive('new')"],
  readOnly: ["start('plain', 8)", 'read()', "arrive('new')"],
  shortList: ["start('plain', 0)", "type('mine', -1, 'Ask the baker')", "arrive('new')"],
  several: ["start('parts', 8)", "type('mine', 0, 'Ask the baker')", "arrive('new', 'other')", "leave('new', 'old3')", "press('new above')"],
  grows: ["start('plain', 8)", "type('mine', -1, 'One\\ntwo\\nthree\\nfour')", 'read()'],
  scrolledPast: ["start('plain', 14)", 'scroll(900)', "arrive('new')"],
  tookBack: ["start('parts', 8)", "type('mine', 0, 'Ask the baker')", "leave('mine')", "arrive('new')", "press('Close')"],
  chat: ["start('plain', 0)", "type('mine', -1, 'Ask the baker')", "answeredInChat('mine')"],
  untouched: ["start('plain', 8)", 'read()', "leave('mine')"],
  sent: ["start('plain', 8)", "type('mine', -1, 'Ask the baker')", "arrive('new')", "watch('Send to Kelly')"],
  folded: ["start('plain', 8)", "fold('mine')", "arrive('new')"],
  joinMidAnswer: ["start('parts', 8)", "type('mine', 0, 'Ask the baker')", 'join()', "press('new above')"],
  joinBehindStop: ["start('plain', 3)", 'join()', 'stop()'],
  launch: ['launch()'],
  awayReading: ["start('plain', 8)", "view('tasks')", "arrive('new')", "view('office')"],
  awayTyping: ["start('plain', 8)", "type('mine', -1, 'Ask the baker')", "view('tasks')", "arrive('new')", "view('office')"]
};
const run = async (name) => {
  const win = new BrowserWindow({ width: 440, height: 720, useContentSize: true, show, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) process.stderr.write(`[${name}] ${message}\n`); });
  await win.loadFile(path.join(process.argv[2], 'page.html'));
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  const steps = [];
  for (const js of cases[name]) {
    const back = await win.webContents.executeJavaScript(`board.${js}`);
    steps.push({ ...await win.webContents.executeJavaScript('board.read()'), back });
    if (process.env.STAY_SHOTS) fs.writeFileSync(path.join(process.env.STAY_SHOTS, `${name}-${steps.length}.png`), (await win.webContents.capturePage()).toPNG());
  }
  win.destroy();
  return [name, steps];
};
app.whenReady().then(async () => {
  try {
    const names = Object.keys(cases), done = [];
    for (let i = 0; i < names.length; i += 8) done.push(...await Promise.all(names.slice(i, i + 8).map(run)));
    // A file, not stdout: a long line can be cut off as the app exits.
    fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(Object.fromEntries(done)));
    app.exit(0);
  } catch (e) { process.stderr.write(String(e && e.stack || e)); app.exit(1); }
});
