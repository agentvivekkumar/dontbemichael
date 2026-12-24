'use strict';

// A report, a card and a chat reply in Arabic, in a real Electron window (issue
// 882): only a drawn page shows the order words land in. Made up words.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

test('an Arabic report reads right to left and its links, paths and dates keep their order', { timeout: 60000 }, async () => {
  // Value: protects=an Arabic, Hebrew, Persian or Urdu report is readable; fails_when=a line, list or table loses its side, or a date, path or link its order
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report-direction-'));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'report-direction.tsx')], bundle: true, write: false,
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
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'report-direction-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`report direction fixture timed out:\n${output}`)); }, 45000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const line = output.split('\n').find((l) => l.startsWith('RESULT '));
    assert.ok(line, output);
    const page = JSON.parse(line.slice(7));
    const find = (id, start) => page[id].find((l) => l.text.startsWith(start)) ?? assert.fail(`${id}: ${start} is not drawn`);
    // The Arabic report: its headings, paragraphs and list items sit on the right.
    for (const start of ['خطة', 'سري', '1. الخلاصة', 'Alpha Stone', 'زمن', 'Omega', 'Send the price', 'نقطة أولى', 'نقطة فرعية']) {
      const l = find('arabic', start);
      assert.deepEqual([l.dir, l.side], ['rtl', 'right'], start);
    }
    assert.ok(find('arabic', 'سري').seen.startsWith('.'), 'the full stop ends the sentence, on its left');
    assert.ok(find('arabic', 'Alpha Stone').seen.endsWith('Alpha Stone'), 'an English name that comes first is on the right');
    assert.equal(find('arabic', 'Send the price').seen, 'Send the price list (new).', 'an English item keeps its own order');
    const plainLine = find('arabic', 'This line');
    assert.deepEqual([plainLine.dir, plainLine.side], ['ltr', 'left'], 'an English paragraph stays left to right');
    for (const [start, parts] of [['آخر', ['2026-12-24', '4.2%', '+20 100 555 0100']], ['المصدر', ['`C:\\Office\\Marketing\\', '.docx`']], ['الملف', ['C:\\Office\\plan', 'https://example.com/report/']], ['عرض', ['2026-03-01']]]) {
      for (const part of parts) assert.ok(find('arabic', start).seen.includes(part), `${part} reads as written`);
    }
    assert.ok(page.title.includes('2026-12-24'), 'so does a date in a file name');
    // Tables: the first column on the right, amounts and English cells as written.
    assert.equal(page.tableSide, 'right');
    assert.deepEqual(page.arabicTable.map((r) => r.at(-1).text), ['الموضوع', 'السوق', 'المنافسون', 'الاسم']);
    assert.deepEqual(page.arabicTable.slice(1).map((r) => r[0].seen), ['$1,300', '600', '-5%']);
    assert.equal(page.arabicTable[3][1].seen, 'Alpha Stone (Cairo).');
    // A card and a chat reply go by the main language too, not the first word.
    for (const id of ['card', 'chat']) {
      for (const l of page[id]) assert.deepEqual([l.dir, l.side], ['rtl', 'right'], `${id}: ${l.text}`);
      assert.ok(find(id, 'الأولى').seen.startsWith('2026-12-24'), id);
    }
    assert.equal(page.cardTable[0].at(-1).text, 'البند');
    for (const l of page.chatEn) assert.deepEqual([l.dir, l.side], ['ltr', 'left'], l.text);
    // English is left alone: with an Arabic name in it, and untouched without one.
    for (const l of page.english) assert.equal(l.dir, l.text.startsWith('مرحبا') ? 'rtl' : 'ltr', l.text);
    assert.deepEqual(page.englishTable[0].map((c) => c.text), ['Item', 'Price']);
    assert.doesNotMatch(page.plain, / dir=|<bdi/);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
  }
});
