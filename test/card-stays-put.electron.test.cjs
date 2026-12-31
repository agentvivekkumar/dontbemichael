'use strict';

// The Needs you card the owner is in stays open and in place while other cards
// come and go, and one taken back mid answer says why
// (docs/designs/needs-you-card-stays-put.md), on the real board in Electron.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

test('the card the owner is in stays open and in place while others come and go', { timeout: 90000 }, async () => {
  // Value: protects=an answer in progress is never folded, moved or lost; fails_when=a new card opens over it, pushes it down, or a question taken back leaves without a word
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-stays-put-'));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'card-stays-put.tsx')], bundle: true, write: false,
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
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'card-stays-put-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`card stays put fixture timed out:\n${output}`)); }, 75000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const r = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
    const stayed = (name, from, to) => {
      const [a, b] = [r[name][from], r[name][to]];
      assert.equal(b.open, 'mine', `${name}: the same card is open`);
      assert.equal(b.tops.mine, a.tops.mine, `${name}: it did not move`);
      assert.deepEqual([b.typed, b.picked, b.focus], [a.typed, a.picked, a.focus], `${name}: words, pick and typing place are kept`);
    };
    // CP-1: typing in a question's own box, picking, the bottom box, or only reading.
    for (const name of ['own', 'pick', 'main', 'readOnly', 'shortList']) {
      stayed(name, 1, 2);
      assert.equal(r[name][2].above, '1 new above', name);
    }
    for (const name of ['own', 'main', 'shortList']) assert.deepEqual([r[name][2].typed, r[name][2].focus], [['Ask the baker'], 'TEXTAREA'], name);
    assert.equal(r.pick[2].picked, 1);
    // Two at once, from another department too, then one of them and a card below leave.
    stayed('several', 1, 2);
    assert.equal(r.several[2].departments, true, 'the department row appeared above it');
    assert.equal(r.several[2].above, '2 new above');
    stayed('several', 1, 3);
    assert.equal(r.several[3].above, '1 new above');
    const shown = r.several[4];
    assert.ok(shown.tops.other >= shown.view[0] && shown.tops.other < shown.view[1], 'the button goes to the new card');
    assert.deepEqual([shown.open, shown.above], ['mine', null], 'it opens nothing, and is gone once the card is seen');
    assert.equal(r.grows[1].tops.mine, r.grows[0].tops.mine, 'the box grows down');
    // Scrolled past the open card: what is on screen stays there.
    assert.equal(r.scrolledPast[2].tops.old9, r.scrolledPast[1].tops.old9);

    // CP-2: taken back mid answer.
    const back = r.tookBack[2];
    assert.deepEqual([back.open, back.typed, back.sendOff], ['mine', ['Ask the baker'], true]);
    assert.match(back.gone, /took this back\. Your answer was not sent\.$/);
    assert.equal(back.tops.mine, r.tookBack[1].tops.mine);
    assert.deepEqual([r.tookBack[3].open, r.tookBack[3].tops.mine], ['mine', back.tops.mine], 'a new card does not move it either');
    assert.deepEqual([r.tookBack[4].open, r.tookBack[4].gone, r.tookBack[4].openInView], ['new', null, true], 'Close lets it go and the newest opens');
    assert.match(r.chat[2].gone, /^Answered in your chat with/);
    assert.equal(r.chat[2].clear, false, 'no All clear while it is there');
    assert.deepEqual([r.untouched[2].open, r.untouched[2].gone], ['old0', null], 'nothing entered: it just leaves');
    // The owner's own answer is never called taken back, and the next card is in view.
    assert.equal(r.sent[3].back, false);
    assert.deepEqual([r.sent[3].open, r.sent[3].openInView, r.sent[3].above], ['new', true, null]);

    // Someone waiting to be let in (owner, 2026-12-29): first on the board, still
    // there when a stop hides every other card, and never moves an answer.
    assert.deepEqual([r.joinBehindStop[1].joinInView, r.joinBehindStop[1].open], [true, 'mine'], 'it does not take the open card');
    assert.ok(r.joinBehindStop[1].joinTop < r.joinBehindStop[1].tops.mine, 'above every other card');
    assert.deepEqual([r.joinBehindStop[2].joinInView, r.joinBehindStop[2].tops.mine], [true, undefined], 'a stop hides the rest, not the person waiting');
    assert.equal(r.joinBehindStop[2].behind, '4 more cards wait until', 'and it is not counted among the hidden');
    stayed('joinMidAnswer', 1, 2);
    assert.equal(r.joinMidAnswer[2].above, '1 new above');
    assert.equal(r.joinMidAnswer[3].joinInView, true, 'the button goes to it');

    // Unchanged: folded by hand stays folded, and at launch the newest opens.
    assert.equal(r.folded[2].open, null);
    assert.equal(r.launch[0].open, 'newer');
    // Another view and back: a card only read lets go, an answer in progress does not.
    assert.equal(r.awayReading[3].open, 'new');
    assert.deepEqual([r.awayTyping[4].open, r.awayTyping[4].typed], ['mine', ['Ask the baker']]);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
  }
});
