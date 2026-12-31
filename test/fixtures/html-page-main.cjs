'use strict';
// Electron main for html-page.electron.test.cjs, with the app's own guards.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const dir = process.argv[2];
app.setPath('userData', path.join(dir, 'profile'));
const { frameNavigationAllowed } = require(path.join(dir, 'guard.cjs'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Windows and Linux draw no frames in a hidden window (card-stays-put-main.cjs).
const show = process.platform !== 'darwin';
for (const flag of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1100, height: 760, useContentSize: true, show, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  const wc = win.webContents;
  const opened = [], asked = [];
  wc.setWindowOpenHandler(({ url }) => { opened.push(url); return { action: 'deny' }; });
  wc.on('will-frame-navigate', (e) => { if (!frameNavigationAllowed(e.url, e.isMainFrame)) { e.preventDefault(); } });
  wc.session.webRequest.onBeforeRequest((d, done) => { if (!/^(file|data|blob|devtools):/.test(d.url) || /secret/.test(d.url)) asked.push(d.url); done({}); });
  const run = (js) => wc.executeJavaScript(js);
  const frame = () => wc.mainFrame.frames[0];
  // No script runs in the page, main's own included: it is read through the
  // browser's inspector. A locked frame can be a process of its own.
  let session;
  wc.debugger.on('message', (_e, method, params) => { if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') session = params.sessionId; if (method === 'Target.detachedFromTarget' && params.sessionId === session) session = undefined; });
  const cdp = (method, params = {}) => wc.debugger.sendCommand(method, params, session);
  const root = async () => {
    await cdp('DOM.enable'); await cdp('CSS.enable');
    const { root: top } = await cdp('DOM.getDocument', { depth: -1, pierce: true });
    const find = (n) => (n.contentDocument && n.nodeName === 'IFRAME' ? n.contentDocument : (n.children ?? []).map(find).find(Boolean));
    return session ? top : find(top);
  };
  const node = async (sel) => (await cdp('DOM.querySelector', { nodeId: (await root()).nodeId, selector: sel })).nodeId;
  const style = async (sel, name) => (await cdp('CSS.getComputedStyleForNode', { nodeId: await node(sel) })).computedStyle.find((c) => c.name === name).value;
  // Asked again until the page is laid out: on a slow machine its first drawing comes late.
  const box = async (sel) => {
    for (const end = Date.now() + 8000; ;) {
      try { const [x, y, , , , y2] = (await cdp('DOM.getBoxModel', { nodeId: await node(sel) })).model.border; return { x, y, height: y2 - y }; }
      catch (e) { if (Date.now() > end) throw e; await wait(50); }
    }
  };
  const shot = async (name) => { if (process.env.HTML_SHOTS) { await wait(200); fs.writeFileSync(path.join(process.env.HTML_SHOTS, `${name}.png`), (await wc.capturePage()).toPNG()); } };
  const out = {};
  try {
    await win.loadFile(path.join(dir, 'page.html'));
    wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await wc.debugger.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    const click = async (sel) => {
      const b = await box(sel);
      const at = { x: b.x + 5, y: b.y + b.height / 2 };
      // The box is from the frame's corner only when the frame is on its own.
      const f = session ? await run("(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; })()") : { x: 0, y: 0 };
      for (const type of ['mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, x: at.x + f.x, y: at.y + f.y, button: 'left', clickCount: 1 });
      await wait(200);
    };
    const show = async (name) => { await run(`tab.open(${JSON.stringify(name)}, ${JSON.stringify(fs.readFileSync(path.join(dir, name), 'utf8'))}); 0`); await wait(500); };

    await show('dashboard.html');
    out.page = await run('tab.state()');
    out.look = { title: await style('h1', 'font-size'), tiles: await style('.tiles', 'display'), padding: await style('body', 'padding-left'), mode: (await root()).compatibilityMode };
    await shot('page');
    await click('#web'); out.opened = [...opened];
    const before = (await box('#late')).y; await click('#there'); out.jumped = before - (await box('#late')).y;
    await run("document.querySelector('.cth-find input').focus(); 0");
    await wc.debugger.sendCommand('Input.insertText', { text: 'invoices' }); await wait(500);
    out.found = { ...(await run('tab.state()')), at: frame().url };
    await run("tab.press('Copy'); 0"); await wait(100);
    await run("tab.press('Show code'); 0"); await wait(200);
    out.code = await run('tab.state()');
    await run("tab.press('Show page'); 0"); await wait(400);
    out.back = await run('tab.state()');

    await show('hostile.htm');
    out.hostile = await run('tab.state()');
    await click('#send');
    out.after = { ran: ((await cdp('DOM.getAttributes', { nodeId: await node('body') })).attributes).includes('data-ran'), url: frame().url, frames: wc.mainFrame.frames.length, asked, leaked: (await run('tab.state()')).leaked };
    await shot('hostile');
    if (process.env.HTML_FILE) { fs.copyFileSync(process.env.HTML_FILE, path.join(dir, 'real.html')); await show('real.html'); out.real = { partial: (await run('tab.state()')).partial }; await shot('real'); }
    process.stdout.write(`RESULT ${JSON.stringify(out)}\n`);
    app.exit(0);
  } catch (e) { process.stderr.write(String((e && e.stack) || e)); app.exit(1); }
});
