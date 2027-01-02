'use strict';
// Electron main for open-wide.electron.test.cjs: one window per case, eight at
// a time: all at once, GitHub's Mac took over 8 seconds to draw one. Each acts as the active window, as a hidden one sends no focus events.
// With WIDE_SHOTS set to a folder, each step is saved there as a picture.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
// Windows and Linux draw no frames in a hidden window (card-stays-put-main.cjs).
const show = process.platform !== 'darwin';
for (const flag of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.on('window-all-closed', () => {});
const own = ".cth-sides [data-side=write] textarea";
const cases = {
  frame: [["openCard('many')"], ['back()', "openCard('plain')"], ['back()', "openCard('mail')"], ['back()', "person('nick')", 'sideButton()'], ['edit()']],
  question: [[`openCard('many')`, `type('${own}', 'Tuesday please')`, "pick('.cth-sides .cth-askme-chip')"], ['back()'], ["openCard('many')"], ['pill()'], ["openCard('many')", 'arrive()'], ["gone('many')"], ['close()'], ["openCard('choice')", "gone('choice')"]],
  mail: [["openCard('mail')", "type('.cth-sides [data-side=write] textarea', 'Hi Dana, changed')"], ['back()']],
  memory: [["person('nick')", 'sideButton()'], ['esc()'], ["person('kelly')"], ['back()'], ["person('nick')"], ['sideButton()', 'pill()'], ['dock(true)'], ["view('tasks')"], ["view('office')"]],
  closing: [["openCard('many')", 'closing()'], ["tap('Cancel and go back to work')"]],
  closingPanel: [["person('nick')", 'sideButton()', 'closing()'], ["tap('Cancel and go back to work')"]],
  business: [["openCard('many')", 'addBusiness()']],
  behind: [["openCard('many')", 'behind()'], ["view('tasks')"], ["view('office')"], ["openCard('many')", 'behind()', "file('one')"]],
  behindFile: [["file('one')", "openCard('many')", 'behind()'], ["file('two')"]],
  people: [["mailIs('group')", "openCard('mail')", "pick('[data-mail-card] button[aria-label*=\"Dana\"]')"], ['mailGone()']],
  files: [["mailIs('group')", "openCard('mail')", "pick('[data-mail-card] button[title*=\"days.pdf\"]')"], ['mailGone()']],
  standing: [["mailIs('offer')", "openCard('mail')", "pick('[data-mail-card] input[type=checkbox]')"], ['mailGone()']],
  untouched: [["mailIs('group')", "openCard('mail')"], ['mailGone()']],
  noteEmail: [['unfold()', "press('Ask for changes')"], ['@Shorter please'], ["press('Cancel')", 'press("Don\'t send")'], ['@Wrong person'], ["press('Cancel')", "press('Ask for changes')", "press('Send note')"]],
  noteEmailWide: [['widen()', "press('Ask for changes')"], ['@Shorter please'], ["press('Cancel')", 'press("Don\'t send")'], ['@Wrong person'], ["press('Cancel')", "press('Ask for changes')", "press('Send note')"]],
  noteWhatsApp: [["mailIs('whatsapp')", 'unfold()', "press('Ask for changes')"], ['@Shorter please'], ["press('Cancel')", 'press("Don\'t send")'], ['@Wrong person'], ["press('Cancel')", "press('Ask for changes')", "press('Send note')"]],
  noteWhatsAppWide: [["mailIs('whatsapp')", 'widen()', "press('Ask for changes')"], ['@Shorter please'], ["press('Cancel')", 'press("Don\'t send")'], ['@Wrong person'], ["press('Cancel')", "press('Ask for changes')", "press('Send note')"]],
  focus: [["openCard('many')", `focusIn('${own}')`, 'backAlone()'], ["openCard('many')", 'behind()', 'back()']],
  edit: [["person('nick')", 'sideButton()', 'edit()', "type('[role=dialog] textarea', 'Also call the bakery')", 'pill()'], ["press('Keep editing')"], ['pill()', "press('Discard')"]]
};
const run = async (name) => {
  // Its own storage, so one case's remembered choice never reaches another.
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show, skipTaskbar: true, webPreferences: { backgroundThrottling: false, partition: `wide-${name}` } });
  const said = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') said.push(e.message); });
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'));
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await win.webContents.executeJavaScript('wide.ready()');
    const steps = [];
    for (const step of cases[name]) {
      // '@words' types them where the owner's typing would go.
      for (const js of step) await (js[0] === '@' ? win.webContents.insertText(js.slice(1)) : win.webContents.executeJavaScript(`wide.${js}`));
      steps.push(await win.webContents.executeJavaScript('wide.read()'));
      if (process.env.WIDE_SHOTS) fs.writeFileSync(path.join(process.env.WIDE_SHOTS, `${name}-${steps.length}.png`), (await win.webContents.capturePage()).toPNG());
    }
    win.destroy();
    return [name, steps];
  } catch (e) { throw new Error(`${name}: ${e && e.message}\n${said.slice(-5).join('\n')}`); }
};
app.whenReady().then(async () => {
  try {
    const names = Object.keys(cases), done = [];
    await Promise.all(Array.from({ length: 8 }, async () => { for (let name; (name = names.shift());) done.push(await run(name)); }));
    // A file, not stdout: a long line can be cut off as the app exits.
    fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(Object.fromEntries(done)));
    app.exit(0);
  } catch (e) { process.stderr.write(String(e && e.stack || e)); app.exit(1); }
});
