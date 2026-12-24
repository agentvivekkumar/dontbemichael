'use strict';
// Electron main for answer-chips.electron.test.cjs. With CHIP_SHOTS set to a
// folder, the page is saved there in light and dark.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 700, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) process.stderr.write(`[page] ${message}\n`); });
  const run = (js) => win.webContents.executeJavaScript(js);
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'));
    await run('document.fonts.ready.then(() => 0)');
    await wait(200);
    await run('chips.pick(); 0');
    await wait(100);
    process.stdout.write(`RESULT ${JSON.stringify(await run('chips.read()'))}\n`);
    if (process.env.CHIP_SHOTS) for (const theme of ['light', 'dark']) {
      await run(`document.documentElement.dataset.cthTheme = '${theme}'; document.body.style.background = 'var(--cth-bg)'; 0`);
      await wait(300);
      fs.writeFileSync(path.join(process.env.CHIP_SHOTS, `chips-${theme}.png`), (await win.webContents.capturePage()).toPNG());
    }
    app.exit(0);
  } catch (e) { process.stderr.write(String(e && e.stack || e)); app.exit(1); }
});
