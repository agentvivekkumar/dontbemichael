'use strict';
/**
 * Close office is a button of its own in the top bar (owner, 2026-12-01: a
 * business owner could not find how to quit; it hid in the clock pill's menu,
 * and the pill itself went: Office open told the owner nothing).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('Close office sits beside the opening status and quits like Cmd-Q', () => {
  // Value: protects=an owner can see how to close the office; fails_when=Close office moves back into a menu or stops taking the quit path; why_new=owner report 2026-12-01; seam=none
  const top = read('src/renderer/src/shell/TopBar.tsx');
  assert.match(top, /<OpeningStatus \/>\n\s*<CloseOfficeButton \/>/);
  assert.doesNotMatch(top, /ClockPill|aria-haspopup="menu"[^]*officeSchedule/, 'no clock pill and no menu to hunt through');
  const button = top.slice(top.indexOf('export function CloseOfficeButton'), top.indexOf('/* ── Needs you button'));
  assert.match(button, /onClick=\{\(\) => \{ void window\.cth\.requestQuit\(\); \}\}/);
  assert.match(button, /<span>\{t\('shell\.closeOffice'\)\}<\/span>/, 'its words show, not only an icon');
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  assert.equal(en.shell.closeOffice, 'Close office');
});

test('the Office schedule stays one click away, from the bottom bar Next chip', () => {
  assert.match(read('src/renderer/src/shell/BottomBar.tsx'), /const open = \(\) => \{\s*(?:\/\/[^\n]*\s*)?if \(EMPLOYEE\) \{[^}]*\}[^}]*requestCommandCenterTab\('triggers'\);/);
});
