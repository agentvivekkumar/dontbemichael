'use strict';

/**
 * A long Needs you card opened wide (docs/designs/needs-you-card-wide.md,
 * design review 2026-12-20, owner D1, 1A, 2A, 3A, 6A; eng review E1 to E7).
 * The rules run here as a table; the layout is pinned in source, since the
 * renderer has no DOM harness (the look, focus and motion are live checks).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const rule = loadTs('src/renderer/src/shell/wideCenter.ts');
const card = (over = {}) => ({ key: 'mail:mp_1', asideForFile: false, ...over });

test('a wide card holds the center only on the board, and never while it steps aside for a file', () => {
  // Value: protects=D1 one card in the center beside the live column; fails_when=the card stays centered over a person's panel, Pulse or Tasks, or covers a file the owner just opened; why_new=new rule; seam=pure cardCentered()/wideCardStays()
  const rows = [
    [card(), 'board', 'office', true, 'on the board, over the office'],
    [card(), 'board', 'file', true, 'a file tab is the view, the card was opened over it'],
    [card({ asideForFile: true }), 'board', 'file', false, 'stepped aside for a file'],
    [null, 'board', 'office', false, 'no wide card'],
    [card(), 'person', 'office', false, 'a person panel replaced the board'],
    [card(), 'board', 'tasks', false, 'another view'],
    [card(), 'board', 'pulse', false, 'Pulse']
  ];
  for (const [wideCard, rightColumn, floorView, want, why] of rows) {
    assert.equal(rule.cardCentered({ wideCard, rightColumn, floorView }), want, why);
  }
  assert.equal(rule.wideCardStays({ rightColumn: 'board', floorView: 'office' }), true);
  assert.equal(rule.wideCardStays({ rightColumn: 'board', floorView: 'whoTalks' }), false);
});

test('one thing in the center: a wide card holds it before the conversation or a panel (E2)', () => {
  // Value: protects=one center; fails_when=a wide 1:1 or panel is drawn over a wide card; seam=pure centerOf()
  const base = { openWide: true, sideForNow: false, dockOpen: true, selectedId: 'a', rightColumn: 'board', floorView: 'office', centerClaim: 'dock', wideCard: null };
  assert.equal(rule.centerOf(base), 'dock', 'without a card the 1:1 has the center');
  assert.equal(rule.centerOf({ ...base, wideCard: card() }), 'card', 'a wide card holds it');
  assert.equal(rule.centerOf({ ...base, openWide: false, wideCard: card() }), 'card', 'whatever is remembered for the others');
  assert.equal(rule.centerOf({ ...base, openWide: false, sideForNow: true, wideCard: card({ asideForFile: true }) }), null, 'aside for a file, nothing is wide');
});

test('a file opened over a wide card puts it aside, and closing the file brings it back', () => {
  // Value: protects=E1 the file rule the wide 1:1 already follows; fails_when=a file opens under the card, or the card never returns; why_new=new patches; seam=pure cardFileShownPatch()/cardFileClosedPatch()
  assert.deepEqual(rule.cardFileShownPatch(card()), { wideCard: card({ asideForFile: true }) });
  assert.equal(rule.cardFileShownPatch(card({ asideForFile: true })), null, 'already aside');
  assert.equal(rule.cardFileShownPatch(null), null);
  assert.deepEqual(rule.cardFileClosedPatch(card({ asideForFile: true }), 'office'), { wideCard: card() });
  assert.equal(rule.cardFileClosedPatch(card({ asideForFile: true }), 'file'), null, 'another file tab is still the view');
  assert.equal(rule.cardFileClosedPatch(card(), 'office'), null, 'never aside');
});

test('why a wide card left: answered in the chat, or taken back (2A, E3)', () => {
  // Value: protects=2A the coral line tells the truth; fails_when=an email answered in the 1:1 reads as taken back, or a cancelled one as answered; why_new=new mapping; seam=pure goneReason()
  for (const s of ['approved', 'sending', 'sent', 'declined', 'changes']) assert.equal(rule.goneReason(s), 'answered', s);
  for (const s of ['cancelled', 'handed', 'split', 'waiting', null, undefined]) assert.equal(rule.goneReason(s), 'took', String(s));
});

test('which questions are long: two or more, or 600 letters, never by the options (needs-you-question-wide.md, D2, M6)', () => {
  // Value: protects=the owner's "only long ones"; fails_when=the cut moves, spaces count, or a card an agent wrote badly throws; seam=pure longQuestion()
  const q = (n) => 'a'.repeat(n);
  assert.equal(rule.longQuestion({ q: q(20), parts: 0 }), false, 'one short question');
  assert.equal(rule.longQuestion({ q: q(20), parts: 1 }), false);
  assert.equal(rule.longQuestion({ q: q(20), parts: 2 }), true, 'two questions');
  assert.equal(rule.longQuestion({ q: q(599), parts: 0 }), false);
  assert.equal(rule.longQuestion({ q: q(600), parts: 0 }), true);
  assert.equal(rule.longQuestion({ q: q(599) + '     ', parts: 0 }), false, 'blank ends do not count');
  for (const bad of [undefined, null, 7, {}]) assert.equal(rule.longQuestion({ q: bad, parts: 0 }), false);
});

test('only the long kinds carry Open wide (1A)', () => {
  // Value: protects=1A; fails_when=a schedule change or plain question grows the button, or a long kind loses it; why_new=new rule; seam=pure longCard() and the board's one call site
  assert.equal(rule.longCard('mail:'), true, 'email and WhatsApp drafts');
  assert.equal(rule.longCard('offer:'), true, 'Work style updates');
  assert.equal(rule.longCard('', true), true, 'Report cards');
  for (const p of ['schedule:', 'kept:', 'github:', 'calendar:', '']) assert.equal(rule.longCard(p), false, p || 'a plain question');
  const board = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(board, /longCard\(prefix\) \? \{ wide: wideFor\(key\) \}/, 'foldFor gives the button only to long kinds');
  assert.match(board, /const long = !report && longQuestion\(\{ q: open\.q, parts: shape\.kind === 'parts' \? shape\.parts\.length : 0 \}\);\s*const rowWide = \(report \? longCard\('', true\) : long\) \? wideFor\(row\.key\) : undefined;/, 'a question row only when it is long');
  assert.match(board, /<JobChangeAskCard[^]*?fold=\{\{ \.\.\.foldFor\(''\)\(row\.key\), wide: wideFor\(row\.key\) \}\}/, 'and a job change, a long list like a Work style update (open-wide-everywhere.md, M8)');
  for (const f of ['MailProposalCards', 'WhatsAppSuggestionCard', 'WorkStyleUpdateCards', 'JobChangeAskCard']) {
    assert.match(read(`src/renderer/src/components/${f}.tsx`), /<WideSlot /, `${f} moves wide`);
  }
  for (const f of ['ScheduleRequestCards', 'ResearchKeptCards', 'GitHubHeldCards', 'CalendarHeldCards', 'FoundationCard', 'OntologyCard']) {
    assert.doesNotMatch(read(`src/renderer/src/components/${f}.tsx`), /WideSlot|wide=\{/, `${f} stays short`);
  }
});

test('Open wide on a card is the chevron\'s twin; the wide view keeps the boxed button (card-wide-icon.md, W1 to W3)', () => {
  // Value: protects=the card header's two controls match; fails_when=a card header goes back to the panel's boxed button or the wide view loses it; seam=source pin (the drawn look is checked in wide-card.electron.test)
  const fold = read('src/renderer/src/components/AskCardFold.tsx');
  const board = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(fold, /export function CardWideButton/);
  assert.match(fold, /<Icon name="expand" size=\{0\.75\}/, 'a 12 px glyph');
  assert.match(fold, /\{wide && <CardWideButton onToggle=\{wide\.toggle\}/, 'in the fold header');
  assert.match(board, /\{rowWide && <CardWideButton onToggle=\{rowWide\.toggle\} \/>\}/, 'and on a Report card row');
  assert.doesNotMatch(fold + board, /WideButton size=\{24\}/, 'the boxed button is gone from card headers');
  assert.match(fold, /<WideHeader photo=\{head\.photo\}[^\n]*back=\{<WideButton on onToggle=\{wide\.toggle\} \/>\}/, 'the wide view keeps it, in the header everything wide has');
  assert.match(board, /<CardWideHeader wide=\{rowWide\}/, 'a question and a report too');
  assert.match(read('src/renderer/src/design/global.css'), /\.cth-askme-wideicon:hover \{ background: var\(--cth-neutral-soft\)/, 'the chevron\'s hover');
});

test('the card moves as one DOM node, so typed edits survive both ways (E1)', () => {
  // Value: protects=edits never lost on the move; fails_when=the card renders twice or remounts in the center; why_new=new component; seam=source pin, no DOM harness
  const src = read('src/renderer/src/shell/wideCard.tsx');
  assert.match(src, /useState\(\(\) => \{\s*const d = document\.createElement\('div'\)/, 'one node per card, made once');
  assert.match(src, /createPortal\(<div onKeyDown=\{onKey\}[^]*?, node\)/, 'always portaled into that node');
  assert.match(src, /document\.getElementById\(CARD_CENTER_ID\) : holderRef\.current/, 'the node moves between the center and the card\'s place');
  assert.match(src, /prefers-reduced-motion: reduce/, 'no motion when reduced');
  // Removed in the layout phase, before the move puts it back: a passive
  // cleanup ran after a re-run move and left the card drawn nowhere (seen
  // live after a hot reload, 2026-12-21).
  assert.match(src, /useLayoutEffect\(\(\) => \(\) => node\.remove\(\), \[node\]\);\s*useLayoutEffect\(\(\) => \{\s*const host = wide\.on/, 'taken out in the same phase, just before the move');
  assert.doesNotMatch(src, /useEffect\(\(\) => \(\) => node\.remove\(\)/, 'never in a later passive cleanup');
});

test('Esc in a wide card lets go of a field with text first, then sends it back (E6)', () => {
  // Value: protects=E6; fails_when=Esc drops typed text's focus and the card at once, or the column's Esc never sees the card; seam=source pin
  const src = read('src/renderer/src/shell/wideCard.tsx');
  assert.match(src, /isComposingKey\(e\)/, 'never mid composition');
  assert.match(src, /value\.trim\(\)\) \{\s*\(target as HTMLElement\)\.blur\(\)/, 'a field with text first');
  assert.match(src, /e\.stopPropagation\(\);/, 'the column does not also act');
});

test('the card opens in the shared center and leaves the column behind it as it was', () => {
  // Value: protects=D1 frame of open-wide-everywhere.md; fails_when=the card gets its own place again, the strip comes back, or a click in the card closes the column; seam=source pin
  const app = read('src/renderer/src/App.tsx');
  assert.match(app, /<CenterHosts center=\{center\} \/>/);
  assert.doesNotMatch(app, /cardStrip/, 'no strip in a small window any more');
  assert.match(app, /const allClear = !center && /, 'nothing outside closes the column meanwhile');
  assert.match(app, /role="status" aria-live="polite"/, 'the closed card\'s line is read out');
  assert.doesNotMatch(read('src/renderer/src/shell/wideCard.tsx'), /data-wide-row/, 'and no row stands in for the card in a hidden column');
});

test('the office is out of reach only while something is wide, and comes back every time', () => {
  // Value: protects=the office, Tasks and file tabs take clicks again once a wide card leaves; fails_when=a second effect sets the stage inert, or the one effect misses a value it reads (a file opened from a wide card left the tab taking no click, owner 2026-12-26); why_new=the old pin asked for the faulty line; seam=source pin, no DOM harness; no_claim=when the launch lock lets go
  const app = read('src/renderer/src/App.tsx');
  assert.match(app, /const stageOff = !!center;\s*const columnOff = stageOff && !wide;/, 'anything in the center');
  assert.ok(app.includes("useEffect(() => { stageRef.current?.toggleAttribute('inert', stageOff); }, [stageOff]);"), 'one effect');
  assert.equal((app.match(/stageRef\.current\?\.(toggleAttribute|setAttribute|removeAttribute)\(/g) ?? []).length, 1, 'nothing else sets it');
  // Every inert effect in App: always on or off from what it reads, and run again when any of it changes.
  const effects = [...app.matchAll(/useEffect\(\(\) => \{([^\n]*?)toggleAttribute\('inert', ([^)]*)\);? \}, \[([^\]]*)\]\);/g)];
  assert.equal(effects.length, (app.match(/toggleAttribute\('inert'/g) ?? []).length, 'each has the one line shape');
  for (const [line, before, value, deps] of effects) {
    assert.doesNotMatch(before, /\bif\b|return/, `no way around it: ${line}`);
    const names = value.match(/[A-Za-z]\w*/g) ?? [];
    assert.ok(names.length && !names.includes('true'), `a value, never a fixed on: ${line}`);
    for (const n of names) assert.ok(deps.split(', ').includes(n), `${n} runs it again: ${line}`);
  }
});

test('wide is never remembered and is cleared by the other wide views (3A, E2)', () => {
  // Value: protects=3A and one center; fails_when=a card opens wide on its own after a restart, or a wide panel opens under a wide card; seam=source pin
  const store = read('src/renderer/src/store/store.ts');
  assert.doesNotMatch(store, /localStorage[^\n]*wideCard/, 'not saved');
  assert.match(store, /wideCard: null,/, 'starts with none');
  assert.match(store, /setOpenWide: \(on, who\)[^]{0,400}wideCard: null/, 'opening a panel or the 1:1 wide clears it');
  assert.match(store, /openNeedsYou: [^]{0,700}wideCard: null, wideCardBack: s\.wideCard \?/, 'the Needs you button sends it back to its place');
});

test('the email state lookup only reads (E3)', () => {
  // Value: protects=read only main; fails_when=the lookup writes or reveals a card of a member who left; seam=source pin
  const main = read('src/main/index.ts');
  const h = main.match(/ipcMain\.handle\('mailProposals:state'[^]*?\n\}\);/)?.[0] ?? '';
  assert.ok(h, 'the handler exists');
  assert.match(h, /mailApprovals\.get\(id\)/);
  assert.match(h, /memberPresent\(p\.agentId\)/);
  assert.doesNotMatch(h, /\.write\(|decide\(|withdraw\(/, 'no writes');
});

test('the wide card words: no dashes, the manager by name from settings', () => {
  // Value: protects=house copy rules; fails_when=a dash or a hard coded name slips into the new lines; seam=en.json
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  const keys = ['sideQuestion', 'sideAnswers', 'sideAbout', 'sideMessage', 'wideRegion', 'wideGoneAnswered', 'wideGoneTook', 'wideEditsNotSent', 'wideCopy', 'wideCopied', 'wideClose'];
  for (const k of keys) {
    const v = en.askMe[k];
    assert.equal(typeof v, 'string', k);
    assert.doesNotMatch(v, /[\u2013\u2014]| - /, `${k} has no dash`);
    assert.doesNotMatch(v, /Michael/, `${k} names nobody`);
  }
  assert.match(en.askMe.wideGoneAnswered, /\{\{godName\}\}/);
  assert.equal(en.askMe.wideRow, undefined, 'the row is gone');
});

test('two sides: one list in the column, read and write beside each other when wide, and nothing is rebuilt (D3)', () => {
  // Value: protects=typed words survive the move and the column's order is what it was; fails_when=a side is drawn only when wide, a card goes back to its own wide layout, or a part loses its place; seam=source pin (the look and the order are checked in wide-card.electron.test)
  const fold = read('src/renderer/src/components/AskCardFold.tsx');
  assert.match(fold, /className=\{wide \? 'cth-sides' : 'cth-sides-list'\}/, 'the same children under one of two classes');
  const css = read('src/renderer/src/design/global.css');
  assert.match(css, /\.cth-sides-list > \[data-side\], \.cth-sides-list \[data-part\], \.cth-sides \[data-part\] \{ display: contents; \}/);
  assert.match(css, /\.cth-sides-list > \[data-side="act"\] > \* \{ order: 5; \}/);
  assert.match(css, /\.cth-sides-list \{[^}]*reading-flow: flex-visual;/, 'Tab follows the list as it is seen');
  assert.match(css, /@container \(max-width: 720px\) \{\s*\.cth-sides \{/, 'one column when too narrow');
  for (const f of ['MailProposalCards', 'WhatsAppSuggestionCard', 'AskMeTab']) {
    const src = read(`src/renderer/src/components/${f}.tsx`);
    for (const side of ['read', 'write', 'act']) assert.equal((src.match(new RegExp(`<CardSide side="${side}"`, 'g')) ?? []).length, 1, `${f}: ${side}`);
    const parts = [...src.matchAll(/<CardPart n=\{(\d)\}>/g)].map((m) => m[1]);
    assert.equal(new Set(parts).size, parts.length, `${f}: each part has its own place`);
  }
  const board = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(board, /const sides = long && shape\.kind !== 'plain';/, 'a question answered only in the box reads as one page');
});

test('a long question that leaves while wide: an answer started stays, else it closes and says why (T3)', () => {
  // Value: protects=2A for questions; fails_when=a withdrawn question takes a started answer with it, or a silent close; seam=source pin
  const board = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(board, /if \(leftRow\?\.key === wideKey\) \{ if \(!tookBack\) \{ st\.setWideCard\(null\); st\.setWideCardNote\(tookBackWords\); \} return; \}/);
  assert.match(board, /setOpenId\(undefined\); if \(wideOn\) useStore\.getState\(\)\.setWideCard\(null\); \}\} \/>/, 'Close lets it go');
});
