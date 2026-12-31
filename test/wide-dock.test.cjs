'use strict';

/**
 * The wide 1:1 (DESIGN.md 7.19, design and eng reviews 2026-10-17): Open wide
 * moves the conversation with Michael and its message box to the center, in
 * the wide panel's frame, drawn outside the office that goes out of reach.
 * The rules run here as a table; the layout is pinned in source, since the
 * renderer has no DOM harness (the look, focus and inert are live checks, D15).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const rule = loadTs('src/renderer/src/shell/wideCenter.ts');
const base = { openWide: true, sideForNow: false, dockOpen: true, selectedId: 'a', rightColumn: 'closed', floorView: 'office', centerClaim: 'dock', wideCard: null };

test('who holds the center: one remembered choice, and whatever the owner opened last', () => {
  // Value: protects=one place and one memory for people, Edit and the 1:1 (owner, 2026-12-30), last opened wins (8A), Esc is for now (7A); fails_when=both go wide at once, Needs you opens under something wide, a panel shows wide on Tasks, or Esc's side is lost; seam=pure centerOf()
  const person = { dockOpen: false, rightColumn: 'person', centerClaim: 'column' };
  const rows = [
    [{}, 'dock', 'chosen wide and open'],
    [{ dockOpen: false }, null, 'closed'],
    [{ openWide: false }, null, 'the owner chose the side'],
    [{ sideForNow: true }, null, 'Esc sent it to the side for now'],
    [{ centerClaim: null }, 'dock', 'nothing claimed yet'],
    [person, 'panel', 'a person, by the same choice'],
    [{ ...person, openWide: false }, null, 'and at the side by the same choice'],
    [{ ...person, sideForNow: true }, null],
    [{ ...person, floorView: 'file' }, 'panel', 'beside a file tab the column shows, so it can be wide'],
    [{ ...person, floorView: 'tasks' }, null, 'the column does not show on Tasks'],
    [{ ...person, selectedId: null }, null, 'nobody picked'],
    [{ ...person, dockOpen: true }, 'panel', 'a person opened over the 1:1'],
    [{ ...person, dockOpen: true, centerClaim: 'dock' }, 'dock', 'the 1:1 opened over a person'],
    [{ rightColumn: 'board', centerClaim: 'column' }, null, 'Needs you opened last: the 1:1 goes to the side so it shows'],
    [{ rightColumn: 'board', centerClaim: 'dock' }, 'dock', 'the 1:1 opened last: Needs you is hidden behind it']
  ];
  for (const [over, want, why] of rows) assert.equal(rule.centerOf({ ...base, ...over }), want, why);
});

test('the choice an owner already made is kept: either old one being wide counts (D2)', () => {
  // Value: protects=an update never forgets how the owner likes it; fails_when=the old keys are ignored, or win over the new one; seam=pure storedWide()
  const from = (o) => rule.storedWide((k) => o[k] ?? null);
  assert.equal(from({}), false, 'a new office starts at the side');
  assert.equal(from({ 'cth.panelWide': '1', 'cth.dockWide': '0' }), true);
  assert.equal(from({ 'cth.panelWide': '0', 'cth.dockWide': '1' }), true);
  assert.equal(from({ 'cth.panelWide': '0', 'cth.dockWide': '0' }), false);
  assert.equal(from({ 'cth.openWide': '0', 'cth.panelWide': '1' }), false, 'the new choice wins once made');
  assert.equal(from({ 'cth.openWide': '1', 'cth.panelWide': '0' }), true);
});

test('another view while the 1:1 is wide shows that view, and the office brings the 1:1 back', () => {
  // Value: protects=Tasks picked under a wide 1:1 is seen, and only the move it made is undone; fails_when=the view opens behind the 1:1, or an Esc is undone by coming back; seam=pure viewChangedPatch()
  const at = (over) => ({ ...base, aside: null, ...over });
  assert.deepEqual(rule.viewChangedPatch(at(), at({ floorView: 'tasks' })), { sideForNow: true, aside: 'view' });
  assert.deepEqual(rule.viewChangedPatch(at({ floorView: 'tasks', sideForNow: true, aside: 'view' }), at({ sideForNow: true, aside: 'view' })), { sideForNow: false, aside: null });
  assert.equal(rule.viewChangedPatch(at({ floorView: 'tasks', sideForNow: true }), at({ sideForNow: true })), null, 'the owner put it at the side');
  assert.equal(rule.viewChangedPatch(at(), at({ dockFocus: 'x' })), null, 'the same view');
  const wideCard = { key: 'mail:1', asideForFile: false };
  assert.deepEqual(rule.viewChangedPatch(at({ rightColumn: 'board', wideCard }), at({ rightColumn: 'board', wideCard, floorView: 'tasks' })), { sideForNow: true, aside: 'view' }, 'waiting behind a wide card, it does not cover the view either');
  assert.equal(rule.viewChangedPatch(at({ openWide: false }), at({ openWide: false, floorView: 'tasks' })), null, 'at the side it stays');
});

test('Esc: wide goes to the side for now, from the box too; at the side it closes from the conversation only', () => {
  // Value: protects=6B and the D15 regression contract (narrow, one Esc closes; Esc in the box still does nothing); fails_when=a stray Esc closes a wide read, the box's Esc is ignored while wide, or the narrow dock changes; why_new=Esc had one regex pin; seam=pure dockEscAction()
  const esc = (e) => rule.dockEscAction({ composing: false, ...e });
  assert.equal(esc({ wide: true, inDock: true }), 'side');
  assert.equal(esc({ wide: true, inDock: false }), 'side', 'from the message box too');
  assert.equal(esc({ wide: false, inDock: true }), 'close', 'narrow: one Esc closes, as before');
  assert.equal(esc({ wide: false, inDock: false }), 'none', 'narrow: Esc in the box does nothing, as before');
  assert.equal(esc({ wide: true, inDock: true, composing: true }), 'none', 'an IME keeps its Esc');
  const dock = read('src/renderer/src/shell/MichaelDock.tsx');
  assert.match(dock, /if \(action === 'side'\) useStore\.getState\(\)\.setSideForNow\(\);\n\s*else close\(\);/);
  const bar = read('src/renderer/src/shell/BottomBar.tsx');
  assert.match(bar, /if \(dockEscAction\(\{ wide: true, inDock: false, composing: isComposingKey\(e\) \}\) !== 'side'\) return;/);
  assert.match(bar, /onKeyDown=\{onSheetKey\}/, 'the sheet, which holds the box, takes the box\'s Esc');
});

test('one remembered choice, set only by the Open wide button, and nothing else is remembered (D2)', () => {
  // Value: protects=D2 and 7A; fails_when=a second key comes back, Esc or close rewrite the choice, the claim or side is saved, or an ask arriving steals the center; seam=source pins (the store needs a window)
  const store = read('src/renderer/src/store/store.ts');
  assert.equal(store.match(/localStorage\.setItem\(LS_OPEN_WIDE/g).length, 1, 'only setOpenWide writes it');
  assert.doesNotMatch(store, /panelWide|dockWide/, 'the two old choices are gone');
  assert.doesNotMatch(store, /localStorage[^\n]*(centerClaim|sideForNow)/, 'the claim and Esc\'s side are never saved');
  assert.match(store, /setSideForNow: \(\) => set\(\{ sideForNow: true, aside: null \}\),/, 'Esc leaves the choice as it is');
  assert.match(store, /if \(s\.dockOpen && !centerOf\(s\)\) return opened;/, 'a message sent with the 1:1 at the side leaves it there');
  // Only the button in a header calls it.
  const callers = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (/\.tsx?$/.test(e.name) && /setOpenWide\(/.test(read(rel))) callers.push(rel);
    }
  };
  walk('src/renderer/src');
  assert.deepEqual(callers, ['src/renderer/src/shell/PanelChrome.tsx']);
  // The app opening Needs you by itself never takes the center (8A counts the owner's actions).
  const app = read('src/renderer/src/App.tsx');
  assert.match(app, /setRightColumn\('board', \{ claim: false \}\)/);
  assert.match(app, /st\.setRightColumn\(next, \{ claim: false \}\)/);
});

test('one header on everything wide (M1, M2)', () => {
  // Value: protects=the same photo, title and buttons in the same places; fails_when=a wide view grows its own header or button size again; seam=source pins; no_claim=the look (checked in a window)
  const chrome = read('src/renderer/src/shell/PanelChrome.tsx');
  assert.match(chrome, /export function WideHeader\(/);
  assert.equal((chrome.match(/<WideHeader\n/g) ?? []).length, 1, 'people and Michael\'s panel');
  assert.match(read('src/renderer/src/shell/MichaelDock.tsx'), /\{wide \? \(\s*<WideHeader/, 'the 1:1');
  assert.match(read('src/renderer/src/components/AskCardFold.tsx'), /<WideHeader photo/, 'every card');
  for (const f of ['shell/MichaelDock', 'components/AskCardFold', 'components/AskMeTab', 'components/EditAgentModal']) {
    assert.doesNotMatch(read(`src/renderer/src/${f}.tsx`), /<WideButton[^>]*size=/, `${f}: no size of its own`);
  }
});

test('everything wide sits in one frame outside the office, with Needs you hidden behind it (D1)', () => {
  // Value: protects=eng R1 (D14), a box you can type in while the office is inert, and one place for everything (owner, 2026-12-30); fails_when=the hosts move inside the stage, one of them gets another frame, or the hidden column takes a click or a Tab; seam=source pins; no_claim=focus and inert in the real page (live check)
  const app = read('src/renderer/src/App.tsx');
  assert.ok(app.indexOf('<CenterHosts center={center} />') > app.indexOf('<BottomBar />'), 'after the stage closes');
  assert.match(app, /columnRef\.current\?\.toggleAttribute\('inert', launchLock \|\| columnOff\)/, 'the hidden column is out of reach');
  const hosts = read('src/renderer/src/shell/CenterHosts.tsx');
  assert.match(hosts, /<div id=\{DOCK_CENTER_ID\} style=\{host\(center === 'dock'\)\} \/>\s*<div id=\{CARD_CENTER_ID\} style=\{host\(center === 'card'\)\} \/>/);
  assert.match(hosts, /\.\.\.WIDE_FRAME, display: on \? 'flex' : 'none'/, 'both in the one frame');
  assert.match(hosts, /if \(center === 'panel'\) return \{ \.\.\.WIDE_FRAME, width: 'auto', margin: 0, overflow: 'visible' \};\s*return center \? \{ visibility: 'hidden' \} : \{\};/, 'a panel too; else the column keeps its place unseen');
  assert.match(hosts, /className="cth-wide-scrim" style=\{\{ position: 'absolute', inset: 0, zIndex: 190/, 'the whole office dims, under the top bar');
  assert.deepEqual({ ...rule.WIDE_FRAME }, { position: 'absolute', top: 12, bottom: 12, insetInlineStart: '10%', insetInlineEnd: '10%', zIndex: 200 });
  // An employee's app is the same office.
  const office = read('src/renderer/src/staff/Office.tsx');
  assert.match(office, /<CenterHosts center=\{center\} \/>/);
  assert.match(office, /\.\.\.columnPlace\(center\)/);
  const bar = read('src/renderer/src/shell/BottomBar.tsx');
  assert.match(bar, /\{createPortal\(\n\s*<div ref=\{composerRef\}/);
  assert.match(bar, /<div aria-hidden="true" style=\{\{ \.\.\.slot, minHeight: 50 \}\} \/>/, 'the bar keeps the slot');
  assert.match(bar, /box\.setSelectionRange\(box\.value\.length, box\.value\.length\);/, 'the box has focus at the end of its text');
  assert.match(bar, /const view: DockView = \{ expanded, setExpanded, earlierFor, setEarlierFor, fold, anchor \};/, 'what was open survives the remount');
  // The narrow dock is unchanged (D15): it stays in the bar, closes on a floor click only with an empty box.
  const dock = read('src/renderer/src/shell/MichaelDock.tsx');
  assert.match(dock, /if \(draft\.trim\(\)\) return;\n\s*if \(!target\.closest\('\.cth-studio'\)/);
  assert.match(dock, /style=\{wide \? dockWideStyle : dockStyle\}/);
  // As wide as the message box it sits on, edge to edge (owner, 2026-11-27: "they should be aligned in width").
  assert.match(dock, /position: 'absolute', insetInlineStart: 0, insetInlineEnd: 0, bottom: 'calc\(100% \+ 8px\)',\n/);
  assert.doesNotMatch(dock.slice(dock.indexOf('const dockStyle')), /^\s*position: 'absolute'[^\n]*width: 400/m);
});

test('wide reads at 14 / 22 in a 720 px column, with no fold and tables at their own width', () => {
  // Value: protects=2A, 4A, 5A; fails_when=wide keeps the narrow size or fold, tables stretch across the bubble, or the box in the sheet shows the floating shadow; why_new=new styles; seam=source pins; no_claim=the look (checked in the running app)
  const dock = read('src/renderer/src/shell/MichaelDock.tsx');
  assert.match(dock, /padding: wide \? '18px max\(16px, calc\(\(100% - 720px\) \/ 2\)\)' : '12px 13px'/);
  assert.match(dock, /fontSize: wide \? 14 : 12\.5, lineHeight: wide \? '22px' : '18px'/);
  assert.match(dock, /maxWidth: wide \? 'min\(84%, 560px\)' : '84%'/);
  assert.match(dock, /if \(!el \|\| open\) return;/, 'no fold measuring while wide');
  const css = read('src/renderer/src/design/global.css');
  assert.match(css, /\.cth-dock-wide \.cth-dock-reply \{ font-size: 14px; line-height: 22px; \}/);
  assert.match(css, /\.cth-dock-wide \.cth-dock-reply \.cth-md-card table \{ width: auto; \}/);
  assert.match(css, /padding-block: 6px; padding-inline: 24px 0;/);
  assert.match(css, /\.cth-dock-wide \.cth-dock-reply \.cth-md-card td\.cth-md-num \{ font-size: 13px; \}/);
  assert.match(css, /\.cth-dock-sheet \.cth-composer:focus-within \{ box-shadow: inset 0 0 0 2px var\(--cth-indigo\); \}/);
  assert.match(read('src/renderer/src/shell/BottomBar.tsx'), /margin: '10px max\(16px, calc\(\(100% - 720px\) \/ 2\)\) 16px'/);
});

test('a file shown while the 1:1 is wide takes the center, and closing it brings the 1:1 back (open-file-from-wide-dock.md)', () => {
  // Value: protects=a file opened from the wide 1:1 or a Needs you card is seen, and only the move the file made is undone on close; fails_when=the file opens behind the 1:1, Esc's own side is undone, a closed or narrow 1:1 is moved, or a file still shown brings the 1:1 back; why_new=owner report 2026-10-26 (the file opened unseen); seam=pure fileShownPatch()/fileClosedPatch(); no_claim=layout, focus and VoiceOver on screen (hand checks)
  assert.deepEqual(rule.fileShownPatch(base), { sideForNow: true, aside: 'file' });
  assert.deepEqual(rule.fileShownPatch({ ...base, dockOpen: false, rightColumn: 'person', centerClaim: 'column' }), { sideForNow: true, aside: 'file' }, 'a wide person the same way');
  assert.equal(rule.fileShownPatch({ ...base, sideForNow: true }), null, 'already at the side (Esc): left there');
  assert.equal(rule.fileShownPatch({ ...base, dockOpen: false }), null, 'closed');
  assert.equal(rule.fileShownPatch({ ...base, openWide: false }), null, 'at the side by choice');
  assert.equal(rule.centerOf({ ...base, ...rule.fileShownPatch(base) }), null, 'the file is seen');
  assert.deepEqual(rule.fileClosedPatch({ aside: 'file' }, 'office'), { sideForNow: false, aside: null }, 'no file shown: back wide');
  assert.equal(rule.fileClosedPatch({ aside: 'file' }, 'file'), null, 'another file still shown');
  assert.equal(rule.fileClosedPatch({ aside: null }, 'office'), null, 'the owner sent it to the side');
  assert.equal(rule.centerOf({ ...base, sideForNow: true, ...rule.fileClosedPatch({ aside: 'file' }, 'office') }), 'dock');

  // The store applies them where a file tab is shown or closed, and every other way out clears the note.
  const store = read('src/renderer/src/store/store.ts');
  assert.match(store, /openFileTab: \(tab\) => set\(\(s\) => \(\{ \.\.\.openTab\(s, \{ \.\.\.tab, openedAt: Date\.now\(\) \}\), floorView: 'file', taskDetailId: null, \.\.\.fileTakesCenter\(s, tab\.id\) \}\)\),/);
  assert.match(store, /selectFileTab: \(id\) => set\(\(s\) => \(s\.fileTabs\.some\(\(f\) => f\.id === id\) \? \{ activeFileTab: id, floorView: 'file', \.\.\.fileTakesCenter\(s, id\) \} : \{\}\)\),/);
  assert.match(store, /return \{ fileTabs: r\.fileTabs, activeFileTab: r\.activeFileTab, floorView, \.\.\.\(fileClosedPatch\(s, floorView\) \?\? \{\}\) \};/);
  assert.match(store, /set\(\(s\) => \(\{ floorView: view, lastFixedView: view, aside: s\.aside === 'file' \? null : s\.aside \}\)\);/, 'another view: stays at the side');
  assert.match(store, /\{ openWide: on, sideForNow: false, aside: null, centerClaim: who, columnMinimized: false, wideCard: null \}/, 'Open wide clears it');
  assert.match(store, /\{ \.\.\.opened, centerClaim: 'dock', sideForNow: false, aside: null,/, 'and so does opening the 1:1 anew');

  // The file's title takes the focus on the next frame (the office stops being inert after), and a line says it opened.
  const view = read('src/renderer/src/components/FileTabView.tsx');
  assert.match(view, /const opened = useStore\(\(s\) => \(s\.fileOpened\?\.id === tab\.id \? s\.fileOpened\.seq : 0\)\);/);
  // Once: handled, it is cleared, so going back to that tab later takes no focus and says nothing (review, 2026-10-27).
  assert.match(view, /requestAnimationFrame\(\(\) => \{ title\.current\?\.focus\(\{ preventScroll: true \}\); setSaid\(t\('fileTab\.opened', \{ name: tab\.title \}\)\); useStore\.getState\(\)\.clearFileOpened\(\); \}\)/);
  assert.match(store, /clearFileOpened: \(\) => set\(\{ fileOpened: null \}\),/);
  assert.match(view, /<div ref=\{title\} tabIndex=\{-1\}/);
  for (const loc of ['en']) assert.match(JSON.parse(read(`src/renderer/src/i18n/locales/${loc}.json`)).fileTab.opened, /\{\{name\}\}/, loc);
});
