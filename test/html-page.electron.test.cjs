'use strict';

/**
 * An HTML file opens as the page it is (owner, 2026-12-31: a dashboard a member
 * made opened as code), in a real window: what a page shows, and what its lock
 * keeps out, exist nowhere else.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

const CTH = `window.cth = new Proxy({ platform: 'darwin' }, {
  get: (o, k) => o[k] ?? (/^on[A-Z]/.test(String(k)) ? () => () => {} : String(k).endsWith('Sync') ? () => null : () => Promise.reject(new Error('not in this test')))
});`;

const DASHBOARD = `<!doctype html><html><head><meta charset="utf-8"><title>Follow up</title><style>body{margin:0;font:16px sans-serif}h1{font-size:26px}.tiles{display:grid;grid-template-columns:1fr 1fr}</style></head>
<body><h1>Follow up</h1><p><a id="there" href="#late">Late ones</a> <a id="web" href="https://example.com/help">Help</a></p><div class="tiles"><b>12 open</b><b>3 late</b></div>
<table><tr><th>Who</th><th>Waiting for</th></tr><tr><td>A buyer</td><td>Invoices</td></tr></table><div style="height:2000px"></div><h2 id="late">Late invoices</h2><div style="height:1500px"></div></body></html>`;
const HOSTILE = `<html><head><meta http-equiv="refresh" content="0;url=https://example.com/refresh"><base href="https://example.com/"><link rel="stylesheet" href="https://example.com/a.css"></head>
<body onload="document.body.dataset.ran='load'"><script>document.body.dataset.ran='script';parent.leaked=true</script><img src="https://example.com/pixel.png" onerror="document.body.dataset.ran='error'"><img src="file:///secret.png">
<iframe src="https://example.com/frame"></iframe><form action="https://example.com/post"><input name="q" value="1"><button id="send">Send</button></form></body></html>`;

let ran;
function results() {
  ran ??= (async () => {
    const root = path.resolve(__dirname, '..');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'html-page-'));
    try {
      const alias = { '@': path.join(root, 'src/renderer/src'), '@shared': path.join(root, 'src/shared') };
      const [built] = await Promise.all([
        esbuild.build({
          entryPoints: [path.join(__dirname, 'fixtures', 'html-page.tsx')], bundle: true, write: false, outdir: dir, jsx: 'automatic', format: 'iife', logLevel: 'error', alias,
          loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"', __APP_VERSION__: '"0.0.0"' }
        }),
        esbuild.build({ entryPoints: [path.join(root, 'src/shared/emailFrame.ts')], bundle: true, format: 'cjs', platform: 'node', outfile: path.join(dir, 'guard.cjs') })
      ]);
      const js = built.outputFiles.find((f) => f.path.endsWith('.js')).text;
      const css = built.outputFiles.find((f) => f.path.endsWith('.css')).text;
      fs.writeFileSync(path.join(dir, 'page.html'), `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="margin:0"><div id="root"></div><script>${CTH}</script><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
      fs.writeFileSync(path.join(dir, 'dashboard.html'), DASHBOARD);
      fs.writeFileSync(path.join(dir, 'hostile.htm'), HOSTILE);
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'html-page-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', (s) => { output += s; });
      child.stderr.on('data', (s) => { output += s; });
      const code = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { child.kill(); reject(new Error(`html page fixture timed out:\n${output}`)); }, 45000);
        child.on('error', (e) => { clearTimeout(timer); reject(e); });
        child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
      });
      assert.equal(code, 0, output);
      const line = output.split('\n').find((l) => l.startsWith('RESULT '));
      assert.ok(line, output);
      if (process.env.HTML_SHOTS) console.log(line);
      return JSON.parse(line.slice(7));
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
    }
  })();
  return ran;
}

test('an HTML file shows as a page in its own look, and its code is one click away', { timeout: 60000 }, async () => {
  const { page, look, code, back } = await results();
  assert.deepEqual([page.frame, page.code, page.partial, page.buttons], [true, null, null, ['Show code']]);
  assert.deepEqual(look, { title: '26px', tiles: 'grid', padding: '0px', mode: 'NoQuirksMode' });
  assert.deepEqual([code.frame, code.code, code.buttons], [false, DASHBOARD, ['Show page']]);
  assert.deepEqual([back.frame, back.code], [true, null]);
});

test('links, search and Copy work on the page', { timeout: 60000 }, async () => {
  const { jumped, opened, found, code } = await results();
  assert.ok(jumped > 1500, `a link to a place in the page goes there: ${jumped}`);
  assert.deepEqual(opened, ['https://example.com/help'], 'a web link goes to the browser');
  assert.deepEqual([found.says, found.at], ['1 of 2', 'about:srcdoc#dbm-find-0']);
  const [copy] = code.copied;
  assert.match(copy.html, /<h1>Follow up<\/h1>/);
  assert.match(copy.html, /<td>Invoices<\/td>/);
  assert.doesNotMatch(copy.text, /<|font-size/);
});

test('nothing in a page runs, loads, sends or leaves, and the tab says it may look incomplete', { timeout: 60000 }, async () => {
  const { hostile, after, page } = await results();
  assert.ok(page.shut && hostile.shut, 'the app and the page can not reach each other');
  assert.match(hostile.partial, /may look incomplete/);
  assert.deepEqual(after, { ran: false, url: 'about:srcdoc', frames: 1, asked: [], leaked: false });
});

test('both windows let a frame show only its own page', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const f of ['src/main/index.ts', 'src/main/staffApp.ts']) assert.match(read(f), /'will-frame-navigate', \(e\) => \{\s*if \(!frameNavigationAllowed\(e\.url, e\.isMainFrame\)\) e\.preventDefault\(\);/, f);
});
