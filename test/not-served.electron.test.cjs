'use strict';

// Places the app is not offered in (src/shared/servedPlaces.ts, owner,
// 2026-12-30): the whole app in a real window, with only the main process
// replaced.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');

test('an office in a place not served shows the note and starts nobody, and setup goes no further', { timeout: 90000 }, async () => {
  // Value: protects=no agent runs behind the note, a corrected address opens only a properly started office, and nobody elsewhere sees the note; input=addresses at start, in setup and changed in a running office; catches=the window starting the team before it looks at the address, and the note flashing on the way to "Ireland"
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'not-served-'));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'not-served.tsx')], bundle: true, write: false,
      outdir: dir, jsx: 'automatic', format: 'iife', logLevel: 'error',
      alias: { '@': path.join(root, 'src/renderer/src'), '@shared': path.join(root, 'src/shared') },
      loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"', __APP_VERSION__: '"0.0.0"' },
      // The brand pictures carry Vite's "?url", which esbuild does not read.
      plugins: [{ name: 'brand', setup(b) { b.onResolve({ filter: /^@brandkit\// }, (a) => ({ path: path.join(root, 'branding', a.path.slice(10).replace(/\?url$/, '')) })); } }]
    });
    const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
    const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
    fs.writeFileSync(path.join(dir, 'page.html'), `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, () => '<\\/script')}</script></body></html>`);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'not-served-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`not served fixture timed out:\n${output}`)); }, 75000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const r = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
    const is = (s, note, office, why) => assert.deepEqual([s.note, s.office], [note, office], why);

    is(r.served[0], false, true, 'Havana, Illinois opens');
    assert.ok(r.served[0].spawned.length > 0, 'and its team starts');

    is(r.cuba[0], true, false, 'Cuba shows the note');
    is(r.cuba[1], false, false, 'corrected: still no office, as nothing of it was started');
    assert.match(r.cuba[1].text, /Saved\. Close the app and open it again\./);
    assert.deepEqual(r.cuba[1].spawned, [], 'and nobody was started behind the note');

    is(r.region[0], false, false, 'Ukraine with no region waits');
    assert.match(r.region[0].text, /For a business in Ukraine, add its region/, 'and says for what');
    assert.deepEqual([r.region[0].regionNeeded, r.region[0].saveOff], [true, true]);
    assert.match(r.region[1].text, /Saved\. Close the app and open it again\./);
    assert.deepEqual(r.region[1].spawned, []);

    is(r.moved[0], true, false, 'a running office moved to Cuba shows the note at once');
    assert.match(r.moved[1].text, /Force quit|Cancel/, 'and closing the app can still be seen and stopped');

    const [ir, ireland, cuba, illinois, kyiv, donetsk, yes, no] = r.setup;
    assert.deepEqual([ir.note, ireland.note], [false, false], 'no flash while Ireland is typed');
    assert.deepEqual([cuba.note, cuba.title], [true, ir.title], 'Cuba stays on the Business step');
    const restart = /close the app and open it again/;
    assert.doesNotMatch(cuba.text, restart, 'setup has nothing to save or open again');
    assert.match(r.cuba[0].text, restart, 'an office already set up does');
    assert.equal(illinois.note, false);
    assert.equal(kyiv.regionNeeded, true);
    assert.match(kyiv.text, /For a business in Ukraine, add its region/);
    const question = /Is the business in the part of the region run by the so called/;
    assert.doesNotMatch(kyiv.text, question);
    assert.match(donetsk.text, question);
    assert.deepEqual([donetsk.note, yes.note, no.note], [false, true, false]);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
});

test('main starts nothing of an office that is held back, and only a new start lifts it', () => {
  const main = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');
  const after = (start, ...parts) => { let at = main.indexOf(start); assert.ok(at > 0, start); for (const p of parts) { const next = main.indexOf(p, at); assert.ok(next > at && next - at < 1500, `${start}: ${p}`); at = next; } };
  after('function onSystemResume(', 'if (officeHeld || ending) return;', 'syncMissions()');
  after("ipcMain.handle('pty:spawn'", 'if (officeHeld) return { ok: false', 'return spawnAgentCore(');
  after('if (!hiveWasEnabled && hive.enabled()) {', 'officeHeld = !officeMayOpen(next);', 'if (officeHeld) return next;', 'bootstrapHiveServices()');
  after('function doorSync()', 'if (!peopleOn() || officeHeld) return;');
  assert.equal(main.match(/officeHeld = /g).length, 3, 'set at the start and when setup finishes, nowhere else');
});
