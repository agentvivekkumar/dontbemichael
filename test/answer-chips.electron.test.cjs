'use strict';

// The answer chips on a Needs you card with several questions, in a real
// Electron window (DESIGN.md 7.8). Only a drawn page can show text leaving its box.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

test('a long answer stays inside its chip, and a short one keeps its size', { timeout: 60000 }, async () => {
  // Value: protects=the owner can read every answer before picking it; fails_when=a chip has a fixed height or grows wider than the card
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'answer-chips-'));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'answer-chips.tsx')], bundle: true, write: false,
      outdir: dir, jsx: 'automatic', format: 'iife', logLevel: 'error',
      alias: { '@': path.join(root, 'src/renderer/src'), '@shared': path.join(root, 'src/shared') },
      loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"', __APP_VERSION__: '"0.0.0"' },
      // The brand pictures carry Vite's "?url", which esbuild does not read.
      plugins: [{ name: 'brand', setup(b) { b.onResolve({ filter: /^@brandkit\// }, (a) => ({ path: path.join(root, 'branding', a.path.slice(10).replace(/\?url$/, '')) })); } }]
    });
    const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
    const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
    fs.writeFileSync(path.join(dir, 'page.html'), `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'answer-chips-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`answer chips fixture timed out:\n${output}`)); }, 45000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const line = output.split('\n').find((l) => l.startsWith('RESULT '));
    assert.ok(line, output);
    const chips = JSON.parse(line.slice(7));
    const of = (card, start) => chips.find((c) => c.card === card && c.text.startsWith(start));
    for (const card of ['usual', 'narrow']) {
      for (const start of ['Hold', 'Send it today', 'Yes', 'delivery_list', 'None']) assert.ok(of(card, start), `${card}: ${start} is drawn`);
      assert.ok(of(card, 'Hold').height >= 62, `${card}: the long answer has room for its lines`);
      assert.ok(of(card, 'Hold').on, `${card}: a long answer can be picked`);
      for (const start of ['Send it today', 'Yes', 'None']) assert.equal(of(card, start).height, 26, `${card}: ${start} keeps its size`);
    }
    assert.deepEqual(chips.filter((c) => c.spills || c.wide), [], 'no text leaves its chip and no chip leaves its card');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
  }
});
