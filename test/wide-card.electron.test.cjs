'use strict';

// A long email card opened wide, in a real Electron window under React
// StrictMode, with only the main-process boundary replaced
// (docs/designs/needs-you-card-wide.md, eng review T6). Walks one card
// through the move and back, Esc, Cmd+Enter, a failed send, and the three
// ways a card can leave the board while it is wide (2A).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { buildSync } = require('esbuild');

test('a wide email card keeps the owner\'s edits through every move and every way it can leave', { timeout: 90000 }, async () => {
  // Value: protects=typed edits are never lost and nothing is sent by accident from the wide view; fails_when=the card remounts on the move, Esc skips a step, Cmd+Enter decides, a failed send drops the card, or a card that left takes the owner's text with it; why_new=the wide card had only source pins; seam=preload API faked (window.cth); no_claim=main's real mailProposals:state answers (wide-card.test)
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wide card '));
  try {
    const result = buildSync({
      entryPoints: [path.join(__dirname, 'fixtures', 'wide-card.tsx')], bundle: true, write: false,
      outdir: dir, jsx: 'automatic', format: 'iife', logLevel: 'error',
      alias: { '@': path.join(root, 'src/renderer/src'), '@shared': path.join(root, 'src/shared') },
      loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"' }
    });
    const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
    const css = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
    fs.writeFileSync(path.join(dir, 'page.html'), `<!doctype html><html><head><style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'wide-card-main.cjs'), dir], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`wide card fixture timed out:\n${output}`)); }, 75000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    const line = output.split('\n').find((l) => l.startsWith('RESULT '));
    assert.ok(line, output);
    const s = JSON.parse(line.slice(7));
    const edited = 'Hi Brad,\n\nThe long reply for p1. EDITED';

    assert.equal(s.start.inColumn, true, 'the card starts in its place on the board');
    // W1 (card-wide-icon.md): Open wide on the card is the chevron's twin.
    const icon = s.start.icon;
    assert.ok(icon, 'the card header has Open wide');
    assert.deepEqual([icon.w, icon.h], [24, 24], 'a 24 px target');
    assert.equal(icon.glyph, 12, 'a 12 px glyph');
    assert.equal(icon.stroke, '2.55px', 'at the chevron\'s stroke weight');
    assert.equal(icon.border, 'none', 'no border');
    assert.equal(icon.shadow, 'none', 'no outline box');
    assert.equal(icon.bg, 'rgba(0, 0, 0, 0)', 'no fill at rest');
    assert.equal(icon.color, icon.chevColor, 'the chevron\'s ink');
    assert.deepEqual([icon.label, icon.pressed, icon.wideAttr], ['Open wide', 'false', true], 'label, state and Esc target kept');
    // E1: one node moves, so the text typed in the center is the same text.
    assert.equal(s.wide.wideKey, 'mail:p1');
    assert.equal(s.wide.inCenter, true, 'open wide moves the card to the center');
    assert.equal(s.wide.bodyValue, edited);
    // Esc: a field with text is left first, then the card goes back (needs-you-card-wide.md, Esc).
    assert.equal(s.esc1.wideKey, 'mail:p1', 'the first Esc keeps the card wide');
    assert.equal(s.esc1.focusOnWideButton, true, 'and moves focus to Back to the side');
    assert.equal(s.esc2.wideKey, null, 'the second Esc sends it back');
    assert.equal(s.esc2.inColumn, true);
    assert.equal(s.esc2.bodyValue, edited, 'the edits came back with it');
    // Cmd+Enter never approves an email from the wide view.
    assert.equal(s.cmdEnter.inCenter, true);
    assert.deepEqual(s.cmdEnter.calls, [], 'nothing decided by a key');
    // M4: a failed send says so and the card stays wide with the edits.
    assert.deepEqual(s.failed.calls, ['decide:p1:approve']);
    assert.equal(s.failed.wideKey, 'mail:p1', 'a failed send keeps the card wide');
    assert.match(s.failed.text, /Couldn't save that\. Try again\./, 'and says it failed');
    assert.equal(s.failed.bodyValue, edited);
    // 2A: taken back while wide with edits: kept, buttons off, why, Copy text.
    assert.equal(s.took.inCenter, true, 'a card withdrawn with edits stays in the center');
    assert.equal(s.took.bodyValue, edited, 'with the owner\'s text');
    assert.equal(s.took.approveDisabled, true, 'its buttons are off');
    assert.equal(s.took.gone, 'Kelly took this back. Your edits were not sent.');
    assert.equal(s.took.copy, true, 'Copy text is offered');
    assert.equal(s.closed.wideKey, null, 'Close lets it go');
    assert.equal(s.closed.bodyValue, null, 'and it leaves the board');
    // 2A: answered from the owner's chat, with the manager's name from settings.
    assert.equal(s.answered.gone, 'Answered in your chat with Morgan. Your edits were not sent.');
    assert.equal(s.answered.bodyValue, 'Hi Brad,\n\nThe long reply for p2. MINE');
    // 2A: nothing typed: it just closes and the live line gives the reason alone.
    assert.equal(s.quiet.wideKey, null, 'a card with nothing typed closes');
    assert.equal(s.quiet.note, 'Kelly took this back.');

    assert.equal(s.pillBack.wideKey, null, 'the Needs you button sends the card back');
    assert.equal(s.pillBack.inColumn, true);
    assert.equal(s.pillBack.focusOnHead, true, 'with focus on its header');

    assert.equal(s.fileOpen.view, 'file');
    assert.equal(s.fileOpen.aside, true, 'a file opened while wide puts the card aside');
    assert.equal(s.fileOpen.inColumn, true, 'the card waits in the column');
    assert.equal(s.fileClosed.aside, false, 'closing the last file brings it back wide');
    assert.equal(s.fileClosed.inCenter, true);

    assert.equal(s.person.wideKey, null, 'a person panel in the column ends the wide card');
    assert.equal(s.dock.wideKey, null, 'the wide 1:1 opened last takes the center');

    assert.equal(s.byHand.wideKey, null);
    assert.equal(s.byHand.inColumn, true, 'sent back by hand, it is in the column');
    assert.equal(s.byHand.focusOnHead, true, 'with focus on its header');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
