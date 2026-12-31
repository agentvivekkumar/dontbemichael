'use strict';
// Electron main for not-served.electron.test.cjs: one window per case, all at
// once. With PLACE_SHOTS set to a folder, each step is saved there as a picture.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
// Windows and Linux draw no frames in a hidden window (card-stays-put-main.cjs).
const show = process.platform !== 'darwin';
for (const flag of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.on('window-all-closed', () => {});
const address = (o) => JSON.stringify({ companyProfile: { address: { street: '1 Main St', ...o } } });
const cases = JSON.parse(process.env.PLACE_CASES || 'null') || {
  // Longer than the team waits before it comes back by itself.
  served: ['country=United States&region=Illinois&city=Havana', [['wait(4500)']]],
  cuba: ['country=Cuba&city=Havana', [['wait(4500)'], ["type('Country', 'United States')", "type('City', 'Austin')", "press('Save the address')", 'wait(3500)']]],
  region: ['country=Ukraine&city=Kyiv', [['wait(800)'], ["type('State', 'Kyiv')", "press('Save the address')"]]],
  moved: ['country=United States&region=Texas&city=Austin', [[`save(${address({ city: 'Havana', country: 'Cuba' })})`], ['quit()']]],
  setup: ['setup=1', [
    // A new computer is first asked whose office this is.
    ["press('Set up my business')", "type('City', 'Dublin')", "type('Country', 'Ir', false)"], ["type('Country', 'Ireland', false)"],
    ["type('City', 'Havana')", "type('Country', 'Cuba')", "press('Next')"],
    ["type('State', 'Illinois')", "type('Country', 'United States')"],
    ["type('City', 'Kyiv')", "type('State', '')", "type('Country', 'Ukraine')", "press('Next')"],
    ["type('City', 'Kramatorsk')", "type('State', 'Donetsk Oblast')"], ["press('Yes')"], ["press('No')"]
  ]]
};
const run = async (name) => {
  const [hash, steps] = cases[name];
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show, skipTaskbar: true, webPreferences: { backgroundThrottling: false, partition: `place-${name}` } });
  const said = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') said.push(e.message); });
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'), { hash });
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await win.webContents.executeJavaScript('place.wait(700)');
    const out = [];
    for (const step of steps) {
      for (const js of step) await win.webContents.executeJavaScript(`place.${js}`);
      out.push(await win.webContents.executeJavaScript('place.read()'));
      if (process.env.PLACE_SHOTS) fs.writeFileSync(path.join(process.env.PLACE_SHOTS, `${name}-${out.length}.png`), (await win.webContents.capturePage()).toPNG());
    }
    win.destroy();
    return [name, out];
  } catch (e) { throw new Error(`${name}: ${e && e.message}\n${said.slice(-5).join('\n')}`); }
};
app.whenReady().then(async () => {
  try {
    const done = await Promise.all(Object.keys(cases).map(run));
    fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(Object.fromEntries(done)));
    app.exit(0);
  } catch (e) { process.stderr.write(String(e && e.stack || e)); app.exit(1); }
});
