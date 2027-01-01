'use strict';
/**
 * The words agents get about the KPIs (docs/designs/role-kpis.md, B1 to B7).
 * Each rule was tried on the real model in made up offices; these hold the
 * parts a later edit must not lose.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
const R = loadTs('src/shared/kpiRules.ts');
const { KNOWN_KINDS } = loadTs('src/shared/kpiFacts.ts');
const { michaelInstructions } = loadTs('src/main/hive.ts');
const { askWorkOrder } = loadTs('src/shared/personAsk.ts');

test('a member sends rows, never sums or a system\'s rows, and asks nobody', () => {
  const rule = R.kpiMemberRule('Michael');
  for (const re of [/write your record first/, /same id when the row changes/, /is enough: write it in your record as told by them/, /even while you still have to check/, /never its rows/, /never ask the owner, Michael or a teammate/, /no mention in your report/]) assert.match(rule, re);
  assert.match(R.KPI_PROTOCOL, /One thing can be more than one fact/);
  assert.match(R.KPI_PROTOCOL, /Send only those your own record keeps/);
  for (const k of Object.keys(KNOWN_KINDS)) assert.ok(R.KPI_PROTOCOL.includes(`"${k}"`), k);
});

test('Michael hands on what is mentioned in passing, keeps it when nobody does, and never asks or hires for it', () => {
  const him = michaelInstructions('Michael', { name: 'Harbor Paper' }, { inbox: '/i', inboxDone: '/d', outbox: '/o', protocol: '/p', hiveRoot: '/h' });
  assert.ok(him.includes(R.KPI_MICHAEL_RULE));
  for (const re of [/even when the owner asked for nothing/, /neither raise a card nor suggest hiring/, /Never ask the owner, or anyone/, /choose "work"/]) assert.match(R.KPI_MICHAEL_RULE, re);
});

test('someone who runs an area can simply tell Michael a fact; someone who only views gives no work', () => {
  const org = (person) => ({ mine: [], people: [{ id: 'p', name: 'Dana', canView: person ? [] : ['a'] }], areas: [{ id: 'a', name: 'Finance', members: ['omar'], ...(person ? { personId: 'p' } : {}) }] });
  const ask = (o) => askWorkOrder({ id: '1', org: o, person: o.people[0], agents: [{ id: 'omar', name: 'Omar' }], text: 'Lee paid', allowed: [], refused: null, nonce: 'n', time: '' });
  assert.match(ask(org(true)), /something that happened in their area/);
  assert.doesNotMatch(ask(org(false)), /something that happened in their area/);
});

test('the notes the app writes carry the rule themselves, for members started before it', () => {
  const first = R.watchNote(['sales'], 'Michael').body, week = R.weeklyNote(['sales'], ['the books'], 'Michael', '2026-12-24').body;
  assert.match(first, /From now on, do the same for each of these/); assert.match(first, /never guess/);
  assert.match(week, /since 2026-12-24/); assert.match(week, /Read the books again/); assert.match(week, /Send none when there is nothing new/);
  for (const b of [first, week]) { assert.match(b, /"quote" \(sales\)/); assert.doesNotMatch(b, /"bill" \(/, 'only the kinds of their work'); assert.doesNotMatch(b, /[\u2013\u2014]/); }
});

test('what to follow comes from the member\'s own job, and a mailbox or calendar is no reason to send nothing', () => {
  const b = R.watchNote(['front-desk'], 'Michael').body;
  for (const re of [/your own job description/, /not by your title/, /no reason to send nothing/, /a start, not a limit/, /"email" \(front-desk\)/, /"meeting" \(front-desk\)/, /"watch": \[\]/]) assert.match(b, re);
  assert.match(b, /never counting one you sent by name/); assert.match(R.weeklyNote(['front-desk'], [], 'Michael', null, ['email'], [], '2026-12-30').body, /leave it out of the counts/);
  assert.match(R.watchNote(['finance'], 'Michael').body, /cash in the bank/); assert.doesNotMatch(b, /cash in the bank/);
  assert.match(R.kpiMemberRule('Michael'), /An email from a person that has to wait for your answer/);
});

test('once history is in, one lesson and one tip at most, resting on facts, before the word that all is in', () => {
  const b = R.lookAgainNote(['sales'], ['sale: 3 in Dec'], ['sale']).body;
  assert.match(b, /one learned note.*a tip too: the one step to take/); assert.match(b, /by id/); assert.match(b, /never a guess at the cause/); assert.match(b, /When nothing stands out, send none/);
  assert.ok(b.indexOf('one learned note') < b.indexOf('that tells the app your numbers are complete'));
  assert.doesNotMatch(b, /[\u2013\u2014]/);
});

test('a connected system is read by the month and by the week, each week by its own days', () => {
  const weeks = [{ from: '2026-12-01', to: '2026-12-06' }, { from: '2026-12-07', to: '2026-12-13' }];
  const b = R.weeklyNote(['sales'], ['the books'], 'Michael', null, [], [], null, weeks).body, first = R.watchNote(['sales'], 'Michael', { weeks }).body;
  for (const x of [b, first]) { assert.match(x, /2026-12-01 to 2026-12-06, 2026-12-07 to 2026-12-13/); assert.match(x, /also when it is 0/); assert.doesNotMatch(x, /[\u2013\u2014]/); }
  assert.doesNotMatch(R.weeklyNote(['sales'], [], 'Michael', null, [], [], null, weeks).body, /2026-12-06/, 'nothing to read, nothing to cut');
});
