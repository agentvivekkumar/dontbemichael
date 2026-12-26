'use strict';

/**
 * Nothing left unresolved on Ask me (docs/designs/ask-me-leftovers.md, owner
 * 2026-11-05). On GammaTile the owner answered one question of three, and the
 * other two, Ellah's new meeting time among them, waited two days with no
 * decision anywhere. Now each question the owner leaves open, unanswered or
 * "Not yet", is a leftover that gets a recorded decision. Since 2026-12-24
 * (docs/designs/skipped-questions-come-back.md) only the owner puts one off:
 * on the sign ups card a member parked a skipped question for ten days. A
 * skipped question is asked again at once, and the app lists each one to
 * Michael until it really was, or until the owner's own words say otherwise.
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
const L = loadTs('src/shared/askLeftovers.ts');
const { stuckCardsContext } = loadTs('src/shared/ownerRequests.ts');
const { HiveManager } = loadTs('src/main/hive.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

// The GammaTile ask of 28 Oct, as the owner answered it on 31 Oct.
const gamma = {
  q: '**The GammaTile call didn\'t happen, and Ellah Foster wants to reschedule this week.**',
  askedAt: '2026-10-29T01:43:00Z', raisedBy: 'dwight',
  parts: [
    { q: 'Rescheduling: will you reply to Ellah yourself, or should Dwight offer times this week?', options: [{ label: 'I\'ll reply myself' }, { label: 'Dwight offers Thu 29 or Fri 30 Oct' }] },
    { q: 'Please save Ellah\'s attachment into the Sales folder.', options: [{ label: 'Done, I did it' }, { label: 'Not yet' }] },
    { q: 'Does the new workflow come out of the 20 hours?', options: [{ label: 'Use the 20 hours' }, { label: 'Needs its own quote' }] }
  ],
  a: '2: Not yet. Not answered: 1, 3', answeredAt: '2026-10-31T05:45:06.600Z', partAnswers: [null, 'Not yet', null]
};

/** What the check reads, with the rule in force for every answer here. */
const rule = (o = {}) => ({ since: 0, now: Date.parse('2026-12-24T16:00:00Z'), ownerMessage: () => null, ...o });

test('every question the owner left open is a leftover, Not yet included', () => {
  // Value: protects=D1 and D3 (unanswered and Not yet questions are caught, settled ones are not); fails_when=a Not yet counts as settled, an unanswered part is missed, or a plain answer is mistaken for one; why_new=owner 2026-11-05 (GammaTile); seam=none
  assert.deepEqual(L.leftoversOf(gamma), [1, 2, 3], 'all three: two unanswered, one Not yet');
  assert.deepEqual(L.leftoversOf({ ...gamma, partAnswers: ['I\'ll reply myself', 'Done, I did it', 'Use the 20 hours (both)'] }), []);
  const todo = { q: '**Please send the invite.**', options: [{ label: 'Done, I did it' }, { label: 'Later please', later: true }], a: 'Picked: Later please', picked: 1, answeredAt: '2026-11-05T10:00:00Z' };
  assert.deepEqual(L.leftoversOf(todo), [1], 'a later option on a single question');
  assert.deepEqual(L.leftoversOf({ ...todo, picked: 0, a: 'Picked: Done, I did it' }), []);
  assert.deepEqual(L.leftoversOf({ q: 'Which date?', a: 'Friday', answeredAt: '2026-11-05T10:00:00Z' }), [], 'a typed answer settles it');
  assert.deepEqual(L.leftoversOf({ ...gamma, a: undefined, answeredAt: undefined }), [], 'an open question is not a leftover yet');
  assert.deepEqual(L.leftoversOf({ ...gamma, partAnswers: undefined }), [], 'an answer from before parts were recorded is left alone');
});

test('a decision needs a reason, and a later one a time; the last one for a question wins', () => {
  // Value: protects=D2 (a recorded decision, never a silent default; any horizon allowed); fails_when=a decision with no reason or a later with no readable time counts, or a revised decision is ignored; why_new=owner 2026-11-05; seam=none
  const decided = { ...gamma, leftovers: [
    { question: 1, decision: 'now', why: 'Ellah is waiting on a time this week' },
    { question: 2, decision: 'later', why: 'Saved once the call is set', at: '2027-02-05T09:00:00-06:00' },
    { question: 3, decision: 'dropped' },
    { question: 3, decision: 'later', why: 'no time' },
    { question: 2, decision: 'later', why: 'Three months out is fine', at: '2027-02-05T09:00:00-06:00' }
  ] };
  assert.deepEqual([...L.decisionsOf(decided).keys()], [1, 2], 'question 3 has no usable decision');
  assert.equal(L.decisionsOf(decided).get(2).why, 'Three months out is fine');
  // A revision the app can't read never leaves the old decision in force (review, 2026-12-24).
  assert.equal(L.decisionsOf({ ...decided, leftovers: [...decided.leftovers, { question: 2, decision: 'now' }] }).get(2), undefined);
});

test('Michael sees every leftover with no decision each turn, with no time limit', () => {
  // Value: protects=the guarantee that nothing unresolved is dropped, without forcing a deadline; fails_when=an undecided leftover is not listed, a decided one still is, or answers from before this existed are dragged back; why_new=owner 2026-11-05; seam=none
  const since = Date.parse('2026-10-01T00:00:00Z');
  const cards = [
    { id: 'kelly-gammatile-coe-stage', title: 'GammaTile: Houston Methodist COE', assignee: 'dwight', status: 'todo', humanQA: [gamma] },
    { id: 'done-one', title: 'Decided', status: 'done', humanQA: [{ ...gamma, leftovers: [1, 2, 3].map((n) => ({ question: n, decision: 'dropped', why: 'settled on the call' })) }] }
  ];
  const stuck = L.leftoversToDecide(cards, since, rule({ since: Infinity }));
  assert.equal(stuck.length, 1);
  assert.equal(stuck[0].issue, 'leftovers');
  assert.match(stuck[0].leftovers, /questions 1, 2, 3 of the answer at 2026-10-31T05:45:06\.600Z/);
  const said = stuckCardsContext(stuck);
  assert.match(said, /^LEFTOVER QUESTIONS STILL OPEN\./);
  assert.match(said, /Only the owner puts off, drops or settles a question meant for them\./);
  assert.match(said, /- card kelly-gammatile-coe-stage: GammaTile: Houston Methodist COE \(with dwight\): questions 1, 2, 3/);
  assert.deepEqual(L.leftoversToDecide(cards, Date.parse('2026-11-01T00:00:00Z'), rule()), [], 'an answer from before the check began is left alone');
});

async function office(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-leftovers-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home, () => true);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  hive.commit = () => {};
  const inbox = path.join(home, 'hive', 'agents', 'god', 'inbox');
  const toMichael = () => fs.readdirSync(inbox).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(inbox, f), 'utf8')));
  return { hive, toMichael };
}

test('a later leftover comes back to Michael at its time, once, even on a Done card', async (t) => {
  // Value: protects=D2 (a later decision really returns, however far off, and is never lost when the card closes); fails_when=the app misses a due one, tells twice, tells early, or skips a Done card; why_new=owner 2026-11-05; seam=real HiveManager board tick on a temp office
  const { hive, toMichael } = await office(t);
  const past = '2026-11-01T09:00:00-06:00';
  const future = '2099-01-01T09:00:00-06:00';
  hive.writeTasks([{ id: 'g1', title: 'GammaTile', status: 'done', assignee: 'dwight', humanQA: [{ ...gamma, leftovers: [
    { question: 1, decision: 'now', why: 'Ellah is waiting' },
    { question: 2, decision: 'later', why: 'Save it once the call is set', at: past },
    { question: 3, decision: 'later', why: 'Decide after the call', at: future }
  ] }] }]);
  const due = () => toMichael().filter((m) => m.subject === 'Leftover question due: card g1');
  // A failed write is tried again on the next tick, never lost (ship review, 2026-11-05).
  const route = hive.routeMessage;
  hive.routeMessage = () => { throw new Error('the disk is full'); };
  hive.refreshOwnerRequests();
  hive.routeMessage = route;
  assert.equal(due().length, 0);
  hive.refreshOwnerRequests();
  assert.equal(due().length, 1, 'question 2 is due; question 3 is far off');
  assert.match(due()[0].body, /Ask it again now, on a new card, since that card is done \(.*give the new card's id in "card"\)/, 'a Done card stays done');
  assert.match(due()[0].body, /The question: "Please save Ellah's attachment into the Sales folder\."/);
  assert.match(due()[0].body, /Why it was kept for later: Save it once the call is set\./);
  hive.refreshOwnerRequests();
  assert.equal(due().length, 1, 'told once');
  // A revised time is a new reminder.
  const board = hive.tasks();
  board.tasks[0].humanQA[0].leftovers.push({ question: 2, decision: 'later', why: 'Still not set', at: '2026-11-03T09:00:00-06:00' });
  hive.writeTasks(board.tasks);
  hive.refreshOwnerRequests();
  assert.equal(due().length, 2);
  assert.match(L.leftoverDueNote({ key: 'k', taskId: 'c1', title: 'T', question: 1, q: 'Q?', why: 'w', at: past, done: false }).body, /Ask it again now, on the same card \(move the card to "blocked" with the ask\)/);
});

test('a leftover due in the tick an agent reopens a Done card is worded for the Done card', async (t) => {
  // Value: protects=dueLeftovers reads the board with the guard's fixes, as dueReminders does (TODOS "Small board timing edges"); fails_when=the note says "ask it again on the same card" for a card the guard puts back in Done, or a deleted Done card's due leftover is missed; why_new=red team pass 2, 2026-11-05; seam=real HiveManager board tick on a temp office
  const { hive, toMichael } = await office(t);
  const later = { ...gamma, leftovers: [{ question: 2, decision: 'later', why: 'Save it once the call is set', at: new Date(Date.now() + 400).toISOString() }] };
  hive.writeTasks([
    { id: 'g1', title: 'GammaTile', status: 'done', assignee: 'dwight', humanQA: [later] },
    { id: 'g2', title: 'Gone', status: 'done', assignee: 'dwight', humanQA: [later] }
  ]);
  hive.refreshOwnerRequests();
  // The guard has seen both Done and nothing is due yet. Then the time comes,
  // and before the next tick an agent reopens g1 and deletes g2.
  await new Promise((r) => setTimeout(r, 500));
  hive.writeTasks([{ id: 'g1', title: 'GammaTile', status: 'doing', assignee: 'dwight', humanQA: [later] }]);
  hive.refreshOwnerRequests();
  const due = (id) => toMichael().filter((m) => m.subject === `Leftover question due: card ${id}`);
  assert.equal(hive.tasks().tasks.find((c) => c.id === 'g1').status, 'done', 'the guard put it back');
  assert.equal(due('g1').length, 1);
  assert.match(due('g1')[0].body, /Ask it again now, on a new card, since that card is done/);
  assert.equal(due('g2').length, 1, 'a deleted Done card that comes back keeps its leftover');
  assert.match(due('g2')[0].body, /since that card is done/);
});

test('the leftover check keeps its start across a restart', async (t) => {
  // Value: protects=an answer given after the check began is still listed after the app restarts; fails_when=the start is not saved or is reset at each launch; why_new=coverage audit, 2026-11-05 (was a source pin); seam=two real HiveManagers on one temp office
  const { hive } = await office(t);
  hive.writeTasks([]);
  hive.refreshOwnerRequests();
  const home = hive.getHome();
  const saved = fs.readFileSync(path.join(home, 'private', 'leftovers-since.json'), 'utf8');
  const answeredAt = new Date(Date.parse(JSON.parse(saved).since) + 60_000).toISOString();
  const again = new HiveManager(() => home, () => true);
  again.commit = () => {};
  again.writeTasks([{ id: 'g1', title: 'GammaTile', status: 'todo', assignee: 'dwight', humanQA: [{ ...gamma, answeredAt }] }]);
  again.refreshOwnerRequests();
  assert.equal(fs.readFileSync(path.join(home, 'private', 'leftovers-since.json'), 'utf8'), saved, 'the same start');
  assert.ok(again.stuckCards().some((c) => c.issue === 'leftovers' && c.id === 'g1'), 'the answer is still listed');
});

// The sign ups card of 24 Dec, as the owner answered it: one question of two,
// with typed words about the other matter.
const signups = {
  q: '**Two things need your call.**', askedAt: '2026-12-24T15:00:00Z', raisedBy: 'nick',
  parts: [
    { q: 'Stop the repeated notices?', options: [{ label: 'Yes, stop them' }, { label: 'Keep them' }] },
    { q: 'Privacy page and EU sign ups: which one?', options: [{ label: 'Add the page' }, { label: 'Hold EU emails' }] }
  ],
  a: '1: Keep them (it is fixed in the tool). Not answered: 2', answeredAt: '2026-12-24T15:34:00.000Z', partAnswers: ['Keep them (it is fixed in the tool)', null]
};
/** Why question 2 (or `n`) is still on Michael's list, or null when it counts. */
function stillOpen(entry, record, { more = [], cards = [], r = {}, n = 2 } = {}) {
  const e = record ? { ...entry, leftovers: [{ question: n, why: 'a reason', ...record }] } : entry;
  const out = L.leftoversToDecide([{ id: 'c1', title: 'Sign ups', status: 'blocked', humanQA: [e, ...more] }, ...cards], 0, rule(r));
  return out.find((c) => c.id === 'c1')?.leftovers ?? null;
}
const AHEAD = '2027-01-04T09:00:00-06:00';

test('a skipped question is put off, settled or dropped only on the owner\'s own words', () => {
  // Value: protects=SQ-1 (only the owner puts off a question meant for them); fails_when=a member's own reason, an invented quote or the app's own "Not answered" text counts, or the owner's real words are refused so Michael asks against them; why_new=owner 2026-12-24 (the EU question parked to 4 January); seam=none; no_claim=whether the quoted words mean "wait" (the eval covers that)
  for (const decision of ['later', 'settled', 'dropped']) {
    const d = { decision, ...(decision === 'later' ? { at: AHEAD } : {}) };
    assert.match(stillOpen(signups, d), /question 2 .*without the owner's words/, `${decision} with only a reason`);
    for (const said of ['', ' . ', 'ask me next week', 'Not answered: 2', 'fixed']) assert.ok(stillOpen(signups, { ...d, said }), `${decision} on ${JSON.stringify(said)}`);
    const noted = { ...signups, a: `${signups.a}. Also: Ask me about the EU\nnext week, I\u2019m travelling` };
    assert.equal(stillOpen(noted, { ...d, said: "\"ask me about the EU next week, I'm travelling.\"" }), null, 'spaces, case and quote marks do not matter');
    // One word is a quote only when it is the whole note.
    const only = { ...signups, partAnswers: [null, null], a: 'Not answered: 1, 2. Also: Later' };
    assert.ok(!/question 2 /.test(stillOpen(only, { ...d, said: 'Later' }) ?? ''), 'the whole note');
    assert.ok(stillOpen({ ...noted }, { ...d, said: 'travelling' }), 'one word out of a longer note');
  }
});

test('the owner\'s words count from a message to Michael or another card, never on an id alone', () => {
  // Value: protects=a wait the owner asked for elsewhere is kept; fails_when=a real message id carries invented words, or the real words are refused; why_new=plan review 2026-12-24, finding 1; seam=none
  const r = { ownerMessage: (id) => (id === 'm1' ? 'Please hold the EU question until the 4th.' : null) };
  const later = { decision: 'later', at: AHEAD };
  assert.equal(stillOpen(signups, { ...later, said: 'hold the EU question until the 4th', message: 'm1' }, { r }), null);
  assert.ok(stillOpen(signups, { ...later, said: 'drop the EU question', message: 'm1' }, { r }));
  assert.ok(stillOpen(signups, { ...later, said: 'hold the EU question until the 4th', message: 'm2' }, { r }));
  const cards = [{ id: 'c2', title: 'Other', humanQA: [{ q: 'Anything else?', a: 'The EU question can wait', answeredAt: '2026-12-24T15:40:00Z' }] }];
  assert.equal(stillOpen(signups, { ...later, said: 'the EU question can wait', card: 'c2' }, { cards }), null);
  assert.ok(stillOpen(signups, { ...later, said: 'the EU question can wait' }, { cards }));
});

test('a card the owner closed after answering brings nothing back', () => {
  // Value: protects=the owner is not asked about work they closed; fails_when=closing counts for an agent, or for an answer given after it; why_new=0.7.4 ship review; seam=none
  const left = (closed) => L.leftoversToDecide([{ id: 'c1', title: 'Sign ups', status: 'done', humanQA: [signups], ...closed }], 0, rule()).length;
  assert.equal(left({ closedBy: 'owner', closedAt: '2026-12-24T15:40:00.000Z' }), 0);
  assert.equal(left({ closedBy: 'owner', closedAt: '2026-12-24T15:00:00.000Z' }), 1);
  assert.equal(left({ closedBy: 'god', closedAt: '2026-12-24T15:40:00.000Z' }), 1);
});

test('"now" counts only when the question is really back, by its place and not its time', () => {
  // Value: protects=a skipped question is asked again, not only said to be; fails_when=a report, a withdrawn or an old question counts, or a wrong askedAt hides a real one; why_new=owner 2026-12-24 (two "now" questions waited days); seam=none
  const now = { decision: 'now' };
  assert.match(stillOpen(signups, null), /^question 2 of the answer at 2026-12-24T15:34:00\.000Z$/, 'nothing recorded');
  assert.match(stillOpen(signups, now), /no new question is there; if you asked it on another card, name that card in "card"/);
  const again = { q: 'EU sign ups: which one?', askedAt: '2026-12-24T09:00:00Z' };
  assert.equal(stillOpen(signups, now, { more: [again] }), null, 'its askedAt is earlier than the answer, and it still counts');
  assert.ok(stillOpen(signups, now, { more: [{ q: 'All done.', kind: 'report' }] }));
  assert.ok(stillOpen(signups, now, { more: [{ ...again, dismissedAt: '2026-12-24T16:00:00Z', dismissedReason: 'freeing the card' }] }), 'withdrawn by an agent');
  assert.equal(stillOpen(signups, now, { more: [{ ...again, dismissedAt: '2026-12-24T16:00:00Z', dismissedBy: 'card-closed' }] }), null, 'it left when the owner closed the card');
  assert.equal(stillOpen(signups, now, { more: [{ ...again, dismissedAt: '2026-12-24T16:00:00Z', dismissedBy: 'member-deleted' }] }), null, 'the owner deleted who asked: their questions go with them (owner, 2026-10-14)');
  assert.ok(stillOpen(signups, now, { more: [{ ...again, dismissedAt: '2026-12-24T16:00:00Z', dismissedBy: 'god' }] }), 'an agent naming itself is still an agent');
  const other = (q) => [{ id: 'c2', title: 'New', status: 'blocked', humanQA: [q] }];
  assert.equal(stillOpen(signups, { ...now, card: 'c2' }, { cards: other(again) }), null, 'asked on a new card');
  assert.ok(stillOpen(signups, { ...now, card: 'c2' }, { cards: other({ ...again, a: 'x', answeredAt: '2026-12-20T09:00:00Z' }) }), 'an old question there');
  assert.ok(stillOpen(signups, { ...now, card: 'nope' }));
});

test('"Not yet" waits with no quote, comes back when due, and only the owner drops it', () => {
  // Value: protects=D3 of ask-me-leftovers.md and B6 (a due question is not forgotten after one note); fails_when=Not yet is treated as skipped, an agent drops it, or a due one leaves the list unasked; why_new=owner 2026-12-24; seam=none
  const todo = { q: '**Please sign in.**', options: [{ label: 'Done, I did it' }, { label: 'Not yet', later: true }], a: 'Picked: Not yet', picked: 1, answeredAt: '2026-12-24T15:34:00Z' };
  const o = { n: 1 };
  assert.equal(stillOpen(todo, { decision: 'later', at: AHEAD }, o), null);
  assert.match(stillOpen(todo, { decision: 'later', at: '2026-12-24T09:55:00-06:00' }, o), /its time has come, ask it now/);
  assert.ok(stillOpen(todo, { decision: 'dropped' }, o));
  assert.ok(stillOpen(todo, { decision: 'now' }, o));
});

test('older answers keep their decisions, except a wait still ahead that the owner never asked for', () => {
  // Value: protects=B5 (parked questions come back once, settled ones do not); fails_when=settled questions from before the update flood back, or one still parked stays hidden; why_new=owner 2026-12-24; seam=none
  const r = { since: Date.parse('2026-12-25T00:00:00Z') };
  for (const d of [{ decision: 'dropped' }, { decision: 'settled' }, { decision: 'now' }, { decision: 'later', at: '2026-12-24T09:55:00-06:00' }]) assert.equal(stillOpen(signups, d, { r }), null, d.decision);
  assert.match(stillOpen(signups, { decision: 'later', at: AHEAD }, { r }), /put off without the owner's words/);
});

test('the office gives the new check its own start, and reads the owner\'s kept message', async (t) => {
  // Value: protects=an updated office is not flooded, and a quote is checked against the owner's real message; fails_when=an office with only the first start never gets the second, the first is lost, or the kept message is not read; why_new=plan review 2026-12-24, findings 1 and 12; seam=real HiveManager on a temp office
  const { hive } = await office(t);
  const file = path.join(hive.getHome(), 'private', 'leftovers-since.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"since":"2026-11-05T19:00:00.000Z"}');
  const fresh = new HiveManager(() => hive.getHome(), () => true);
  fresh.commit = () => {};
  const asked = fresh.ownerAsk({ text: 'Please hold the EU question until March.' });
  const at = '2099-03-01T09:00:00-06:00';
  const card = (id, leftover, answeredAt) => ({ id, title: id, status: 'todo', assignee: 'nick', humanQA: [{ ...signups, answeredAt, leftovers: [{ question: 2, why: 'a reason', ...leftover }] }] });
  const soon = new Date(Date.now() + 60_000).toISOString();
  fresh.writeTasks([
    card('old-settled', { decision: 'settled' }, '2026-12-01T10:00:00Z'),
    card('new-settled', { decision: 'settled' }, soon),
    card('kept', { decision: 'later', at, said: 'hold the EU question until March', message: asked.id }, soon),
    card('invented', { decision: 'later', at, said: 'hold it until summer', message: asked.id }, soon)
  ]);
  fresh.refreshOwnerRequests();
  assert.deepEqual(fresh.stuckCards().filter((c) => c.issue === 'leftovers').map((c) => c.id), ['new-settled', 'invented']);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.since, '2026-11-05T19:00:00.000Z', 'the first start is kept');
  assert.ok(Number.isFinite(Date.parse(saved.askAgain)));
});

test('Michael asks a skipped question again at once, and no text still lets an agent put one off', () => {
  // Value: protects=B1 to B4, the agent behavior changes; fails_when=one of the texts is dropped or an old one is left to contradict the rest; why_new=owner 2026-12-24; seam=source pins of the prompt text; no_claim=whether agents follow it (skipped-questions-eval)
  const hive = read('src/main/hive.ts');
  assert.ok(hive.includes('Anything the owner must decide, approve or do is never parked for a later day: it goes on Needs you as soon as it is ready'), 'house rule 8, for everyone');
  assert.ok(hive.includes('read the whole answer and any note, then ask those again yourself at once.'), 'Michael');
  assert.ok(hive.includes('Hand the answered part to the team member in the same turn, so their work starts, and tell them what you asked again.'));
  assert.ok(hive.includes('only the owner puts off, drops or settles a question meant for them.'), 'members');
  assert.ok(hive.includes('Only the owner puts a question off, drops it or settles it.'), 'the protocol every member reads');
  assert.ok(hive.includes('"Not yet" with "later": true, which brings the question back at a time the office chooses'), 'Not yet still brings it back, now one of the three fixed choices');
  assert.ok(hive.includes("When the owner asks why a question changed or left Needs you, read that card\\'s whole history before answering"));
  const all = ['src/main/hive.ts', 'src/shared/askMeRouting.ts', 'src/shared/ownerRequests.ts', 'src/shared/askLeftovers.ts'].map(read).join('\n');
  assert.doesNotMatch(all, /a question to ask after the|who decides each one|decide each one|the team member who asked decides|settles? what (?:it|they|you) can|file back only what|no time limit on deciding|time (?:they|of their) choos/);
});
