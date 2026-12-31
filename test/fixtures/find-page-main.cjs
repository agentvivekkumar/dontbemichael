'use strict';
// Electron main for find-box.electron.test.cjs. Real key events, one page.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Windows and Linux draw no frames in a hidden window (card-stays-put-main.cjs).
const show = process.platform !== 'darwin';
for (const flag of ['disable-renderer-backgrounding', 'disable-backgrounding-occluded-windows', 'disable-background-timer-throttling']) app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 700, useContentSize: true, show, skipTaskbar: true, webPreferences: { backgroundThrottling: false } });
  const wc = win.webContents;
  wc.on('console-message', (_e, level, message) => { if (level >= 3) process.stderr.write(`[page] ${message}\n`); });
  const run = (js) => wc.executeJavaScript(js);
  // On a busy machine the page can be behind: its own turns come after what is due there, the search for typed words included.
  const wait = async (ms) => { await pause(ms); await run('new Promise((r) => setTimeout(() => setTimeout(() => setTimeout(r)), 20))'); };
  // A key can be lost on its way to the page on Windows: it counts once the page has it. One that never comes fails, and says where the cursor was.
  const heard = () => run("window.keysHeard ?? (window.keysHeard = 0, window.addEventListener('keydown', () => { window.keysHeard += 1; }, true), 0)");
  const press = async (key, mods = {}) => {
    const before = await heard();
    for (let tries = 1; ; tries++) {
      for (const type of ['rawKeyDown', 'keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, code: /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: { Enter: 13, Escape: 27, f: 70, g: 71 }[key], modifiers: (mods.cmd ? 4 : 0) + (mods.shift ? 8 : 0) });
      for (const end = Date.now() + 3000; await heard() === before && Date.now() < end;) await pause(20);
      if (await heard() > before) break;
      if (tries === 3) throw new Error(`${key} never reached the page; the cursor was in ${await run("document.activeElement?.outerHTML.slice(0, 120)")}`);
    }
    await wait(60);
  };
  const type = async (text) => { await wc.debugger.sendCommand('Input.insertText', { text }); await wait(300); };
  const out = {};
  const note = async (name) => { out[name] = await run('find.state()'); };
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'));
    wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await run("document.getElementById('other').focus(); document.getElementById('page').scrollTop = 1200; 0");
    await wait(100);
    await press('f', { cmd: true }); await note('opened');
    await type('the office SUITE'); await note('typed');
    await press('Enter'); await note('next');
    await press('Enter', { shift: true }); await press('Enter', { shift: true }); await note('back');
    await run("document.getElementById('other').focus(); 0");
    await press('g', { cmd: true }); await note('outside');
    await press('g', { cmd: true, shift: true }); await note('outsideBack');
    await run('find.rows(140); 0'); await wait(300); await note('grew');
    await press('f', { cmd: true }); await type('zebra'); await note('none');
    await press('f', { cmd: true }); await type('119500'); await note('number');
    await press('Escape'); await note('cleared');
    await type('row 0'); await press('f', { cmd: true }); await type('office');
    await run("const d = document.createElement('div'); d.setAttribute('aria-modal', 'true'); d.textContent = 'a dialog'; document.body.append(d); document.getElementById('other').focus(); 0");
    await press('f', { cmd: true }); await note('dialog');
    await run('document.querySelector("[aria-modal]").remove(); 0');
    const mail = (...a) => run(`find.mail(${a.map((x) => JSON.stringify(x) ?? 'undefined').join(',')})`);
    const letter = '<html lang="de"><head><title>Office news</title><style>.x{color:red}/* office */</style></head><body class="b"><div style="display:none">office preview</div><p>The <b>Off</b>ice &lt;b&gt; &amp; more</p><a href="https://shop.example/office">office</a></body></html>';
    out.mail = await mail(letter, 'office');
    out.markup = await mail('<p>a &lt;img src=x&gt; b</p>', '<img src=x>');
    out.plain = await mail(null, 'rent', 'Rent <due>\nrent');
    out.clash = await mail('<p id="dbm-find-0">rent</p>', 'rent');
    out.moves = await mail('<p>rent</p><svg><style><!--</style><meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example">--></style></svg>', 'rent');
    out.nothing = await mail('<p>rent</p>', 'zebra');
    out.locked = await mail(letter, 'office', '', true);
    out.flood = await run('find.flood(60000)');
    await run('find.close(); 0'); await wait(100);
    out.closed = await run("({ all: CSS.highlights.has('cth-find'), now: CSS.highlights.has('cth-find-now') })");

    // The real email tab: where its frame is, as only main can see it.
    const at = async () => {
      await wait(200);
      const page = await run("({ says: document.querySelector('.cth-find-count').textContent, closed: document.querySelector('iframe').contentDocument === null })");
      return { ...page, frame: wc.mainFrame.frames.map((f) => f.url).join() };
    };
    await run(`find.email(${JSON.stringify('<p>rent</p><div style="height:900px"></div><p>the re<b>nt</b></p><div style="height:900px"></div><p>rent</p>')}); 0`);
    await wait(400);
    out.tab = [];
    await run("document.querySelector('.cth-find input').focus(); 0"); await type('rent'); out.tab.push(await at());
    await press('Enter'); out.tab.push(await at());
    await press('Enter'); out.tab.push(await at());
    await run("document.querySelector('iframe').focus(); 0");
    await run("find.key('previous', true); 0"); out.tab.push(await at());
    await run("document.querySelector('.cth-find input').focus(); 0");
    await run("find.key('previous', true); 0"); out.tab.push(await at());
    await press('Escape'); out.tab.push(await at());
    await type('rent'); out.tab.push(await at());
    await run(`document.querySelector('iframe').closest('body > div').remove(); find.email(${JSON.stringify(`<p>${'rent '.repeat(6000)}</p>`)}); 0`);
    await wait(400);
    await run("document.querySelector('.cth-find input').focus(); 0"); await type('rent'); await wait(500); out.many = await at();
    process.stdout.write(`RESULT ${JSON.stringify(out)}\n`);
    if (process.env.FIND_SHOT) fs.writeFileSync(process.env.FIND_SHOT, (await wc.capturePage()).toPNG());
    app.exit(0);
  } catch (e) { process.stderr.write(String((e && e.stack) || e)); app.exit(1); }
});
