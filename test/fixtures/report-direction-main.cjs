'use strict';
// Electron main for report-direction.electron.test.cjs. With REPORT_SHOTS set to a
// folder, the page is saved there in light and dark.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1180, height: 1180, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) process.stderr.write(`[page] ${message}\n`); });
  const run = (js) => win.webContents.executeJavaScript(js);
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'));
    await run('document.fonts.ready.then(() => 0)');
    await wait(300);
    process.stdout.write(`RESULT ${JSON.stringify(await run('report.read()'))}\n`);
    if (process.env.REPORT_SHOTS) for (const theme of ['light', 'dark']) {
      await run(`document.documentElement.dataset.cthTheme = '${theme}'; document.body.style.background = 'var(--cth-bg)'; 0`);
      await wait(300);
      fs.writeFileSync(path.join(process.env.REPORT_SHOTS, `report-${theme}.png`), (await win.webContents.capturePage()).toPNG());
    }
    app.exit(0);
  } catch (e) { process.stderr.write(String(e && e.stack || e)); app.exit(1); }
});
