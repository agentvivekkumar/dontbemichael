'use strict';

// Open wide works the same everywhere (docs/designs/open-wide-everywhere.md,
// docs/designs/needs-you-question-wide.md): the whole app in a real window, in
// the smallest size it allows, with only the main process replaced.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

test('everything opens wide in one place, one way back, and nothing typed is lost', { timeout: 90000 }, async () => {
  // Value: protects=one frame, header and button place for a card, a person and Edit; one remembered choice; Needs you hidden meanwhile and one click away; words and picks kept through every move; fails_when=a wide view gets its own place again, Esc or the Needs you button rewrites the choice, a card arriving moves what the owner reads, or a move, a withdrawn question or the Needs you button loses what was typed; why_new=the rules are pure tests, the page is only this; seam=the real App in Electron
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-wide-'));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'open-wide.tsx')], bundle: true, write: false,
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
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'open-wide-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`open wide fixture timed out:\n${output}`)); }, 75000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const r = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
    const near = (a, b, why) => { assert.ok(a && b, why); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 2, `${why}: ${a} and ${b}`)); };
    const wide = (s, why) => { assert.ok(s.header, `${why}: is wide`); assert.equal(s.boardSeen, false, `${why}: Needs you is hidden`); assert.equal(s.pill.off, false, `${why}: and one click away`); };
    const side = (s, why) => { assert.equal(s.header, null, `${why}: is back at the side`); };

    // One place, one header, whatever it is.
    for (const [i, title] of ['Set up weekly deliveries for the bakery', 'What to tell the driver', 'Kelly wants to send an email', 'Nick', 'Edit Nick'].entries()) {
      wide(r.frame[i], title);
      near(r.frame[i].header, r.frame[0].header, title);
      assert.ok(r.frame[i].text.includes(title), title);
    }
    assert.equal(r.frame[3].focusOnButton, true, 'the button that made it wide keeps the focus');

    // Two sides beside each other, the action row under both, inside the window.
    for (const s of [r.frame[0], r.frame[2]]) {
      const [read, write, act] = ['read', 'write', 'act'].map((k) => s.sides.find((x) => x[0] === k).slice(1));
      assert.ok(read[0] + read[2] <= write[0] + 1 && Math.abs(read[1] - write[1]) <= 1, 'side by side');
      assert.ok(act[1] >= read[1] + read[3] - 1 && act[1] + act[3] <= 800, 'the actions stay in view');
    }
    assert.deepEqual(r.frame[1].sides, [], 'a question answered only in the box is one page');

    // A long question: every question at once; words and picks survive each move.
    const typed = (s) => [s.typed.includes('Tuesday please'), s.picked];
    assert.equal(r.question[0].questions, 7, 'all the choices of all the questions');
    for (const [i, s] of r.question.slice(0, 5).entries()) assert.deepEqual(typed(s), [true, 1], `step ${i}`);
    side(r.question[1], 'by its button');
    assert.equal(r.question[1].boardSeen, true);
    wide(r.question[2], 'again');
    side(r.question[3], 'by the Needs you button');
    wide(r.question[4], 'a card arrived');
    assert.equal(r.question[4].pill.waiting, r.question[2].pill.waiting + 1, 'only the number changes');
    near(r.question[4].header, r.question[2].header, 'nothing moved');
    wide(r.question[5], 'withdrawn with an answer started');
    assert.match(r.question[5].gone, /Your answer was not sent/);
    assert.deepEqual(typed(r.question[5]), [true, 1], 'still there to copy');
    side(r.question[6], 'closed');
    side(r.question[7], 'withdrawn with nothing typed');
    assert.ok(r.question[7].note, 'and it says why');
    assert.equal(r.question[7].saved, null, 'a card is never remembered');

    // An email's edits.
    for (const s of r.mail) assert.ok(s.typed.includes('Hi Dana, changed'));
    side(r.mail[1], 'the email');

    // Ask for changes and Don't send open a box to type in at once, still empty.
    for (const [name, id] of [['noteEmail', 'm1'], ['noteEmailWide', 'm1'], ['noteWhatsApp', 'w1'], ['noteWhatsAppWide', 'w1']]) {
      const box = (i, asks, value) => assert.deepEqual(r[name][i].noteBox, { asks, seen: true, focused: true, value }, `${name}, step ${i}`);
      box(0, 'What should change?', '');
      box(1, 'What should change?', 'Shorter please');
      box(2, 'Why not? Optional', '');
      box(3, 'Why not? Optional', 'Wrong person');
      assert.deepEqual(r[name][4].decided, [[id, 'changes', 'Shorter please']], `${name}: the note is sent`);
    }

    // One memory; Esc and the Needs you button are for now.
    wide(r.memory[0], 'Nick'); assert.equal(r.memory[0].saved, '1');
    side(r.memory[1], 'Esc'); assert.equal(r.memory[1].saved, '1');
    wide(r.memory[2], 'the next person, as remembered');
    side(r.memory[3], 'the button'); assert.equal(r.memory[3].saved, '0');
    side(r.memory[4], 'the next person, as remembered');
    side(r.memory[5], 'the Needs you button'); assert.equal(r.memory[5].saved, '1'); assert.equal(r.memory[5].boardSeen, true);
    wide(r.memory[6], 'the conversation, by the same choice');
    near(r.memory[6].header, r.frame[0].header, 'in the same place');
    side(r.memory[7], 'another view is seen'); assert.equal(r.memory[7].view, 'tasks');
    wide(r.memory[8], 'and the office brings it back');

    // Unsaved changes in Edit are asked about before anything replaces it.
    const words = (s) => s.typed.includes('Also call the bakery');
    assert.deepEqual([r.edit[0].asked, words(r.edit[0]), r.edit[0].boardSeen], [true, true, false]);
    assert.deepEqual([r.edit[1].asked, words(r.edit[1]), r.edit[1].boardSeen], [false, true, false], 'Keep editing');
    assert.deepEqual([r.edit[2].asked, words(r.edit[2]), r.edit[2].boardSeen], [false, false, true], 'Discard');

    // Closing time and a new business sit over whatever is open wide, and take
    // the clicks: inside the office behind it, Cancel did nothing.
    for (const c of [r.closing, r.closingPanel]) {
      wide(c[0], 'closing time'); assert.deepEqual([c[0].bar, c[0].barFocused, c[0].cancelled], [true, true, 0]);
      wide(c[1], 'cancelled'); assert.deepEqual([c[1].bar, c[1].cancelled], [false, 1], 'Cancel was pressed, not the card under it');
    }
    assert.equal(r.business[0].setup, true, 'the new business is on top and in reach');

    // Michael's conversation waiting behind a wide card never covers what is picked next.
    side(r.behind[1], 'Tasks'); wide(r.behind[2], 'and the office brings it back');
    side(r.behind[3], 'a file'); wide(r.behindFile[0], 'a card over a file'); side(r.behindFile[1], 'another file');

    // Picks count as edits when a member takes the email back.
    for (const k of ['people', 'files', 'standing']) { wide(r[k][1], k); assert.match(r[k][1].gone ?? '', /Your edits were not sent/, k); }
    side(r.untouched[1], 'nothing changed'); assert.ok(r.untouched[1].note, 'and it says why');

    // A card that goes back by itself keeps the keyboard where it was; what still holds the center takes it.
    assert.deepEqual(r.focus.map((s) => s.focus), [{ lost: false, inCard: true, inDock: false }, { lost: false, inCard: false, inDock: true }]);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
