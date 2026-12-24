/* Where the Today card sits and what it never changes (docs/designs/today-calendar.md):
 * not counted in Needs you, behind a blocker's rest line, outside the closing
 * lock; the chip never closes an All clear column first; plain copy. AskMeTab
 * needs the store and window.api, so these read its source, as the other
 * AskMe tests do. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const src = (p) => readFileSync(join(__dirname, '..', p), 'utf8');
const askMe = src('src/renderer/src/components/AskMeTab.tsx');

test('the card sits in the unfolded branch, before the closing lock', () => {
  const folded = askMe.indexOf('{restFolded ? (');
  const card = askMe.indexOf('<TodayCard ');
  const lock = askMe.indexOf('data-askme-locked=');
  assert.ok(folded > 0 && card > folded, 'after the rest line branch opens, so a blocker folds it');
  assert.ok(lock > card, 'outside the inert lock');
});

test('the card never counts: Needs you, All clear and the board count leave it out', () => {
  const boardEmpty = askMe.match(/const boardEmpty = [^\n]+/)[0];
  assert.doesNotMatch(boardEmpty, /today/i);
  const needs = src('src/renderer/src/shell/useNeedsYou.ts');
  assert.doesNotMatch(needs, /today/i);
});

test('the chip opens the column without the All clear click closing it first', () => {
  assert.match(src('src/renderer/src/App.tsx'), /\[data-today-chip\]/);
  assert.match(src('src/renderer/src/components/TodayCard.tsx'), /data-today-chip=""/);
  assert.match(askMe, /focusReq\.focus === 'today'/);
});

test('the Today strings have no dashes and no markup', () => {
  const en = JSON.parse(src('src/renderer/src/i18n/locales/en.json')).today;
  for (const [k, v] of Object.entries(en)) {
    assert.doesNotMatch(v, /[–—]| - /, `${k} has a dash`);
    assert.doesNotMatch(v, /[<>*_`]/, `${k} has markup`);
  }
});

test('from an hour out the time left shows its minutes, on the card, the chip and read aloud', () => {
  // Value: protects=a meeting 2 h 50 min away never reads "in 2 h"; fails_when=one of the three drops the minutes again
  const card = src('src/renderer/src/components/TodayCard.tsx');
  for (const [withMinutes, whole] of [['inHourMin', 'inHour'], ['chipInHourMin', 'chipInHour']]) {
    assert.ok(card.includes(`c.m ? t('today.${withMinutes}', { h: c.n, m: c.m }) : t('today.${whole}', { h: c.n })`), withMinutes);
  }
  assert.ok(card.includes("c.m ? t('today.spokenHourMin', { count: c.m, hours }) : hours"));
  const en = JSON.parse(src('src/renderer/src/i18n/locales/en.json')).today;
  assert.equal(en.inHourMin, 'in {{h}}h {{m}}m');
  assert.equal(en.chipInHourMin, 'In {{h}}h {{m}}m');
  assert.equal(en.spokenHourMin_other, '{{hours}} {{count}} minutes');
});

test('event text is rendered as text, never as HTML or markdown', () => {
  const card = src('src/renderer/src/components/TodayCard.tsx');
  assert.doesNotMatch(card, /dangerouslySetInnerHTML|MarkdownPreview/);
});

test('the day\'s events open Needs you once, and a click outside leaves it open while they show', () => {
  const app = src('src/renderer/src/App.tsx');
  assert.match(app, /if \(todayEvents && !had && useStore\.getState\(\)\.rightColumn === 'closed'\) useStore\.getState\(\)\.setRightColumn\('board', \{ claim: false \}\);/);
  assert.match(app, /const allClear = [^;]*&& !todayEvents &&[^;]*;/);
});

test('the quiet pill opens the Today card when it has events, and stays a label otherwise', () => {
  const bar = src('src/renderer/src/shell/TopBar.tsx');
  assert.match(bar, /if \(todayCard\) \{\s*return slot\(<button id=\{NEEDS_YOU_PILL_ID\} onClick=\{\(\) => useStore\.getState\(\)\.openNeedsYou\(\{ focus: 'today' \}\)\}/);
  assert.match(bar, /return slot\(<span id=\{NEEDS_YOU_PILL_ID\} className="cth-titlebar-nodrag" style=\{quietPill\}>\{t\('shell\.nothingNeedsYou'\)\}<\/span>\);/);
});

test('no empty lines: nothing to show and nothing failed hides the card', () => {
  const card = src('src/renderer/src/components/TodayCard.tsx');
  assert.match(card, /if \(s\.state === 'ready' && !s\.today\.length && !s\.tomorrow\?\.length && !s\.failures\.length\) return null;/);
  assert.doesNotMatch(card, /nothingToday|nothingTomorrow/);
  const en = JSON.parse(src('src/renderer/src/i18n/locales/en.json')).today;
  assert.equal(en.nothingToday, undefined);
  assert.equal(en.more, '{{count}} more');
});

test('the Today card unfolds the column only past a blocker that is up, and its tomorrow date is the next calendar day', () => {
  // Value: protects=a blocker that arrives after the chip or a waiting link was used still shows alone, and the Tomorrow heading never shows today's date on a clock change day; fails_when=the chip or "N waiting on you" sets the unfold with no blocker up, or the heading adds 24 hours to now; why_new=ship review of 0.6.4 found both; seam=source read, as the other AskMe tests; no_claim=how the column looks
  const unfolds = askMe.match(/setShowRest\(true\)/g) ?? [];
  const guarded = askMe.match(/if \(blockers > 0\) setShowRest\(true\)/g) ?? [];
  // The rest line's own "show" link is the only unguarded one: it is there only while a blocker is up.
  assert.equal(unfolds.length - guarded.length, 1, 'only the rest line link unfolds without a check');
  assert.equal(guarded.length, 2, 'the chip focus and the waiting link both check for a blocker');
  const card = src('src/renderer/src/components/TodayCard.tsx');
  assert.match(card, /const tomorrowAt = dayStart\(now, 1\);/);
  assert.doesNotMatch(card, /24 \* 3600_000/, 'no 24 hour step for a calendar day');
});

// ─── Manual refresh (docs/designs/today-calendar-refresh.md) ─────────────────

test('Refresh and Try again use aria-disabled while a press reads, never disabled, never dimmed; the arrow spins', () => {
  // Value: protects=DR1 as changed by the owner 2026-12-17 (a dimmed arrow read as switched off) and R2 (keyboard focus stays, the spin follows the press only); fails_when=disabled drops focus, a press dims the control, or tick reads spin it; why_new=owner asked for a spin; seam=source read; no_claim=rendered pixels
  const card = src('src/renderer/src/components/TodayCard.tsx');
  const refresh = card.slice(card.indexOf('id={REFRESH_ID}'), card.indexOf('</button>', card.indexOf('id={REFRESH_ID}')));
  const retry = card.slice(card.indexOf('data-today-retry='), card.indexOf('</button>', card.indexOf('data-today-retry=')));
  for (const [name, part] of [['Refresh', refresh], ['Try again', retry]]) {
    assert.ok(part.length > 0, `${name} is in the card`);
    assert.match(part, /aria-disabled=\{pressing/, `${name} uses aria-disabled`);
    assert.doesNotMatch(part, /\sdisabled=/, `${name} never uses disabled`);
    assert.doesNotMatch(part, /ink-4/, `${name} never dims to ink-4`);
    assert.match(part, /cursor: pressing \? 'progress'/, `${name} shows a busy pointer while a press reads`);
    assert.doesNotMatch(part, /view\.reading|\.reading\b/, `${name} never reacts to view.reading`);
  }
  assert.match(refresh, /className=\{pressing \? 'cth-today-refresh-spin' : undefined\}/, 'the arrow spins only while a press reads');
  const css = src('src/renderer/src/design/global.css');
  assert.match(css, /\.cth-today-refresh-spin \{ animation: cth-spin [^}]*infinite; \}/, 'the spin runs until the read ends');
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.cth-today-refresh-spin \{ animation: none; opacity: 0\.45; \}/, 'reduced motion fades instead of spinning');
  assert.match(card, /marginBlock: -5/, 'the 28 px button keeps the 18 px header row (DR3)');
});

test('Try again shows only where the view says retry, and not beside Sign in again', () => {
  // Value: protects=E1 (needs attention accounts are never read); fails_when=Try again shows on every failure; why_new=new link; seam=source read; no_claim=main status mapping
  const card = src('src/renderer/src/components/TodayCard.tsx');
  assert.match(card, /\{f\.retry && !f\.signIn && \(/);
});

test('the press status line is always mounted in the Needs you column, not in the card', () => {
  // Value: protects=DR2 and R1 (Calendar read is spoken even when the card hides); fails_when=the line moves into the card; why_new=new status line; seam=source read; no_claim=screen reader speech
  const card = src('src/renderer/src/components/TodayCard.tsx');
  const body = card.slice(card.indexOf('export function TodayCard('), card.indexOf('function hostOf('));
  assert.doesNotMatch(body, /TodayPressStatus|refreshDone/, 'not inside the card');
  assert.match(askMe, /<TodayPressStatus \/>/);
  const root = askMe.indexOf('id={NEEDS_YOU_COLUMN_ID}');
  assert.ok(root > 0 && askMe.indexOf('<TodayPressStatus />') > root, 'inside the column root');
  assert.ok(askMe.indexOf('<TodayPressStatus />') < askMe.indexOf('{restFolded ? ('), 'outside any branch that unmounts it');
  assert.match(askMe, /role="region" aria-label=\{translate\('today\.column'\)\} tabIndex=\{-1\}/);
});

test('after a press focus goes to the column when the card hides, to Refresh when the Try again line goes', () => {
  // Value: protects=eng outside voice 8 and re-run OV3; fails_when=focus is lost on the body; why_new=new focus moves; seam=source read; no_claim=browser focus
  const card = src('src/renderer/src/components/TodayCard.tsx');
  const fn = card.slice(card.indexOf('async function pressAndFocus'), card.indexOf('const quiet'));
  assert.match(fn, /getElementById\(NEEDS_YOU_COLUMN_ID\)\?\.focus\(\)/);
  assert.match(fn, /getElementById\(REFRESH_ID\)\?\.focus\(\)/);
});

test('closing time asks for a fresh read without setting Reading', () => {
  // Value: protects=E3 (fresh Tomorrow line as the owner leaves); fails_when=closing keeps the stale only read or uses a press; why_new=new option; seam=source read; no_claim=closing timing
  const card = src('src/renderer/src/components/TodayCard.tsx');
  const closing = card.slice(card.indexOf('export function ClosingTomorrow('));
  assert.match(closing, /refreshToday\(\{ maxAgeMs: 0, wait: true, waitMs: 5_000 \}\)/);
  assert.doesNotMatch(closing, /pressToday|asked/);
});
