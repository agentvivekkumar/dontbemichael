'use strict';

/**
 * Open cards written before the description layout get it once
 * (docs/designs/card-description-layout.md D1, owner 2026-12-11).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron, filename: electron, loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const R = loadTs('src/shared/descriptionRelayout.ts');
const { HiveManager } = loadTs('src/main/hive.ts');

const LONG = 'Ellah said go ahead on 24 Nov. '.repeat(12);
const LAID = `Ellah agreed. **Waiting on you:** how we answer her.\n\n**Timeline**\n- **7 Dec:** ${LONG}`;

test('the cards to rewrite are the open ones with an old long paragraph', () => {
  // Value: protects=only open cards with an old paragraph are listed; fails_when=a Done card, a short note, an already laid out one or a bad entry is listed; why_new=owner D1, 2026-12-11; seam=none
  const ledger = { tasks: [
    { id: 'a', title: 'GammaTile  stuck', status: 'blocked', description: LONG },
    { id: 'b', title: 'Done one', status: 'done', description: LONG },
    { id: 'c', title: 'Short', status: 'todo', description: 'Ask Dana for the invoice.' },
    { id: 'd', title: 'Laid out', status: 'in_progress', description: LAID },
    { id: 'e', title: 'No text', status: 'todo' },
    null, 'x', { title: 'No id', status: 'todo', description: LONG }
  ] };
  assert.deepEqual(R.cardsToRelayout(ledger), [{ id: 'a', title: 'GammaTile stuck' }]);
  assert.deepEqual(R.cardsToRelayout(null), []);
  assert.deepEqual(R.cardsToRelayout({ tasks: 'nope' }), []);
  const many = { tasks: Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, status: 'todo', description: LONG })) };
  assert.equal(R.cardsToRelayout(many).length, R.RELAYOUT_MAX_CARDS, 'capped');
  const body = R.descriptionRelayoutBody([{ id: 'a', title: 'GammaTile stuck' }]);
  assert.match(body, /^- a: GammaTile stuck$/m);
  assert.match(body, /Keep every fact, date, name, figure and link it has/);
  assert.match(body, /Change nothing else on the cards\./);
  assert.doesNotMatch(body, /[–—]| - /);
});

test('Michael is asked once to rewrite the old descriptions, and never again', async (t) => {
  // Value: protects=after the update Michael gets one note listing the open cards to rewrite, and a later start sends nothing; fails_when=the note never sends, repeats, lists Done cards, or is marked done before it is delivered; why_new=owner D1, 2026-12-11; seam=a missing inbox makes delivery fail
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-relayout-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  fs.writeFileSync(path.join(hive.root(), 'tasks.json'), JSON.stringify({ tasks: [
    { id: 'gamma', title: 'GammaTile', status: 'blocked', description: LONG },
    { id: 'old', title: 'Old', status: 'done', description: LONG }
  ] }));
  const inboxDir = path.join(hive.root(), 'agents', 'god', 'inbox');
  const notes = () => fs.readdirSync(inboxDir).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(inboxDir, f), 'utf8')))
    .filter((m) => m.subject === R.DESCRIPTION_RELAYOUT_SUBJECT);

  // Not delivered: not marked, so the next start tries again.
  fs.rmSync(inboxDir, { recursive: true, force: true });
  fs.writeFileSync(inboxDir, 'not a folder');
  assert.deepEqual(hive.tellDescriptionRelayout(), []);
  assert.equal(fs.existsSync(path.join(home, 'private', 'description-relayout.json')), false);
  fs.rmSync(inboxDir);
  fs.mkdirSync(inboxDir);

  assert.deepEqual(hive.tellDescriptionRelayout(), ['gamma']);
  assert.equal(notes().length, 1);
  assert.match(notes()[0].body, /^- gamma: GammaTile$/m);
  assert.doesNotMatch(notes()[0].body, /old: Old/, 'a Done card is left as it is');
  assert.deepEqual(hive.tellDescriptionRelayout(), [], 'never twice');
  assert.equal(notes().length, 1);
});

test('an office with nothing to rewrite is marked done without a note', async (t) => {
  // Value: protects=a new office or one with only short or laid out descriptions never hears about it; fails_when=an empty note is sent or the check runs at every start; why_new=owner D1, 2026-12-11; seam=none
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-relayout-empty-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  assert.deepEqual(hive.tellDescriptionRelayout(), []);
  assert.ok(fs.existsSync(path.join(home, 'private', 'description-relayout.json')));
  fs.writeFileSync(path.join(hive.root(), 'tasks.json'), JSON.stringify({ tasks: [{ id: 'late', status: 'todo', description: LONG }] }));
  assert.deepEqual(hive.tellDescriptionRelayout(), [], 'once checked, an office is not asked again');
});

test('a board that does not parse yet leaves the note for later, and a long title is cut (0.5.9 ship review)', async (t) => {
  // Value: protects=a half-written tasks.json never marks the relayout done with nothing sent, and an outside title stays short in the app's note; fails_when=the marker is written on an unreadable board or a title runs unbounded; why_new=ship review; seam=none
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-relayout-bad-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  fs.writeFileSync(path.join(hive.root(), 'tasks.json'), '{"tasks": [');
  assert.deepEqual(hive.tellDescriptionRelayout(), []);
  assert.equal(fs.existsSync(path.join(home, 'private', 'description-relayout.json')), false, 'tried again at the next opening');
  const [c] = R.cardsToRelayout({ tasks: [{ id: 'x', title: 'Re: '.repeat(100), status: 'todo', description: LONG }] });
  assert.ok(c.title.length <= 120);
});
