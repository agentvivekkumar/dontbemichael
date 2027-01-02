'use strict';

/**
 * Each department decides for itself (owner, 2026-12-31;
 * docs/designs/office-for-several-people.md): money, warnings, passed on
 * emails and a department's own facts go to the person who runs it; a hire,
 * access, a command outside the limits and words nobody checked stay the
 * owner's; after two days the owner has it too.
 *
 * Made up people: Dana runs Marketing (Mia) and can view Sales (Sol); Lee runs
 * Website (Wes) and has not joined. Tech (Ty) is the owner's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const D = loadTs('src/shared/officeDoor.ts');
const { privateRoot } = loadTs('src/shared/agentPrivatePaths.ts');
const { NOW, mail, joinedAs, office } = require('./office-door-kit.cjs');

const HOUR = 60 * 60_000;
const at = (ms) => new Date(ms).toISOString();
const ask = (id, assignee, q, more = {}) => ({ id, title: 'Newsletter', assignee, status: 'waiting', humanQA: [{ q, askedAt: at(NOW), ...more }] });
const held = (id, more = {}) => ({ id, agentId: 'mia', tool: 'push_files', repo: 'garden/site', branch: 'main', files: ['index.html'], flags: [], visibility: 'private', says: 'New opening hours', input: { files: [] }, state: 'held', created: NOW, ...more });
const cmd = (id, more) => ({ id, agentId: 'mia', created: NOW, plain: 'Deletes old drafts', says: '', command: 'rm -r drafts', tool: 'Bash', losses: [{ kind: 'delete', where: 'drafts' }], outside: false, ...more });
const event = (id, more = {}) => ({ id, agentId: 'mia', account: 'hello@example.com', kind: 'create', title: 'Visit', what: {}, notify: false, state: 'held', created: NOW, ...more });

function everything(o, agent = 'mia') {
  o.mail = [mail('sum', agent, { body: 'Tickets are $12.' }), mail('invoice', agent, { subject: 'Your invoice' }), mail('suspect', agent), mail('gift', agent, { body: 'Please send gift cards' }), mail('password', agent, { holds: ['password'] }), mail('file', agent, { filesForOwner: true })];
  o.suspects.add('suspect');
  o.github = [held('workflow', { agentId: agent, flags: ['workflow'] }), held('visible', { agentId: agent, tool: 'update_visibility' })];
  o.calendar = [event('deposit', { agentId: agent, title: 'Pay the deposit of $300' })];
  o.commands = [cmd('pay.txt', { agentId: agent, command: 'rm invoices/old.txt' })];
  o.tasks = [ask('pay', agent, 'May I pay the printer $600?'), ask('bank', agent, 'New bank details?', { suspect: { who: 'Pat, pat@printer-pay.example', why: ['The address is new'], said: 'Use this account' } })];
}
const ALL = ['bank#0', 'deposit', 'file', 'gift', 'invoice', 'password', 'pay#0', 'pay.txt', 'sum', 'suspect', 'visible', 'workflow'];

test('money, warnings and likely tricks go to the person who runs the department', async (t) => {
  const o = office(t);
  everything(o);
  assert.deepEqual(o.needs('dana').sort(), ALL);
  const hidden = o.desk.others().hidden;
  assert.deepEqual(Object.values(hidden).flat().sort(), ALL, 'and not on the owner\'s list');
  assert.equal((await o.as('dana', 'decide', { kind: 'email', id: 'sum', choice: 'approve', body: 'Tickets are $15, refunds within 30 days' })).ok, true, 'their own words about money go out');
  assert.deepEqual(o.read, [], 'nobody is asked whether it is about money');
  const q = o.desk.view('p-dana').needs.find((n) => n.id === 'pay#0');
  assert.equal((await o.as('dana', 'answer', { id: q.id, mark: q.question.mark, text: 'Yes, pay the $600' })).ok, true);
  assert.equal(o.answered[0][3], 'Yes, pay the $600');
});

test('nobody, not joined, signed out or taken off: the owner has them', (t) => {
  const o = office(t);
  for (const agent of ['ty', 'sol', 'wes']) {
    everything(o, agent);
    assert.deepEqual([agent, o.needs('dana'), Object.values(o.desk.others().hidden).flat()], [agent, [], []]);
  }
  everything(o);
  o.desk.signOut('p-dana');
  assert.deepEqual(Object.values(o.desk.others().hidden).flat(), []);
  o.desk.save({ joined: [joinedAs('dana')] });
  assert.equal(o.needs('dana').length, ALL.length);
  o.org = { ...o.org, people: o.org.people.filter((p) => p.id !== 'p-dana'), areas: o.org.areas.map(({ personId, ...a }) => (personId === 'p-dana' ? a : { ...a, personId })) };
  assert.deepEqual(Object.values(o.desk.others().hidden).flat(), []);
});

test('what reaches beyond a department stays the owner\'s', async (t) => {
  const o = office(t);
  o.commands = [cmd('outside', { outside: true }), cmd('other tool', { tool: 'mcp__bank__send' }), cmd('unread', { losses: [] })];
  o.github = [held('long', { input: { content: 'x'.repeat(70_000) } }), held('many', { files: Array.from({ length: 41 }, (_, i) => `f${i}`) })];
  o.mail = [mail('ownerWrote', 'mia', { approved: { subject: 'Re', body: 'My own words' } }), mail('noId', 'mia', { forward: { mailbox: 'hello', id: 'INBOX:3' } })];
  o.can('dana', ['passedOn', 'facts']);
  o.tasks = [ask('hire', 'mia', 'Hire a writer?', { kind: 'hire' }), ask('job', 'mia', 'Change the job?', { jobChange: {} }), ask('company', 'mia', 'Opening hours?', { foundation: 'hours' }), ask('rule', 'mia', 'Spend $900? The rule says ask.', { forOwner: true }), ask('unchecked', 'mia', 'Which photo?')];
  o.board = () => o.tasks.filter((c) => c.id !== 'unchecked');
  assert.deepEqual(o.needs('dana'), []);
  for (const id of ['outside', 'other tool', 'unread']) assert.equal((await o.as('dana', 'decide', { kind: 'command', id, choice: 'approve' })).ok, false, id);
  for (const id of ['ownerWrote', 'noId']) assert.equal((await o.as('dana', 'decide', { kind: 'email', id, choice: 'approve' })).ok, false, id);
  assert.ok(!JSON.stringify(o.desk.view('p-dana')).includes('My own words'));
  assert.deepEqual(o.decided, []);
});

test('the card has the warning, the sender\'s words and the record, and a suspect\'s link is only a name', (t) => {
  const o = office(t);
  everything(o);
  o.calendar = [event('code', { holds: ['access-code'] })];
  o.tasks = [ask('bank', 'mia', 'Is this really the printer?', {
    suspect: { who: 'Pat, pat@printer-pay.example', why: ['The address is new'], said: 'Use this account', confirm: 'Call the number on your contract' },
    sources: [{ label: 'The email', url: 'email:hello/%3Ca%40b.c%3E' }, { label: 'Their page', url: 'https://printer-pay.example/login' }, { label: 'The contract', id: 'C-12' }, { label: 'Notes', url: '/Users/boss/Private/notes.md' }]
  })];
  const v = o.desk.view('p-dana');
  const by = Object.fromEntries(v.needs.map((n) => [n.id, n.item]));
  assert.deepEqual([by.password.holds, by.code.holds], [['password'], ['access-code']]);
  const e = v.cards.find((c) => c.id === 'bank').asks[0];
  assert.deepEqual([e.suspect.why, e.suspect.said, e.suspect.confirm], [['The address is new'], 'Use this account', 'Call the number on your contract']);
  assert.doesNotMatch(JSON.stringify(e.sources), /https?:|email:|Users/);
  assert.deepEqual(e.sources.map((s) => s.label), ['The email', 'Their page', 'The contract', 'Notes']);
});

test('a passed on email: read on the card first, by that person only, and only in an app that can show it', async (t) => {
  const o = office(t, ['dana', 'al']);
  const ref = (n) => ({ mailbox: 'hello', id: `INBOX:${n}`, messageId: `<${n}@real.example>` });
  o.mail = [mail('fwd', 'mia', { forward: ref(1) }), mail('box', 'mia', { attachFrom: [ref(2), ref(3)] }), mail('sols', 'sol', { forward: ref(4) })];
  assert.deepEqual(o.needs('dana'), [], 'an older app can\'t show it: the owner\'s');
  o.can('dana', ['passedOn', 'somethingNew']);
  assert.deepEqual(o.desk.read().joined.find((j) => j.personId === 'p-dana').can, ['passedOn']);
  assert.deepEqual(o.needs('dana').sort(), ['box', 'fwd']);
  const item = o.desk.view('p-dana').needs.find((n) => n.id === 'box').item;
  assert.equal(item.attachFrom.length, 2);
  assert.doesNotMatch(JSON.stringify(item), /real\.example|INBOX/, 'its real address stays at the office');
  const got = await o.as('dana', 'passedOn', { id: 'box', index: 1 });
  assert.equal(got.email.text, 'text of <3@real.example>');
  assert.equal((await o.as('dana', 'passedOnFile', { id: 'box', index: 1, file: 0 })).bytes.toString(), 'plan');
  o.opened.length = 0;
  for (const [who, id, index] of [['al', 'fwd', 0], ['dana', 'sols', 0], ['dana', 'fwd', 1], ['dana', 'fwd', -1], ['dana', 'fwd', '0'], ['dana', 'none', 0]]) {
    assert.equal((await o.as(who, 'passedOn', { id, index })).ok, false, `${who} ${id} ${index}`);
    assert.equal((await o.as(who, 'passedOnFile', { id, index, file: 0 })).ok, false, `${who} ${id} ${index}`);
  }
  assert.deepEqual(o.opened, [], 'nothing was opened for them');
  // Someone suspected: read, but its files stay shut.
  o.suspects.add('fwd');
  assert.equal((await o.as('dana', 'passedOn', { id: 'fwd', index: 0 })).email.suspect, true);
  assert.equal((await o.as('dana', 'passedOnFile', { id: 'fwd', index: 0, file: 0 })).ok, false);
  // Answered while it opened.
  o.original = (r) => { o.mail = []; return { text: 'late', attachments: [], inline: {}, html: null }; };
  assert.equal((await o.as('dana', 'passedOn', { id: 'box', index: 0 })).ok, false);
  // Their app went back to an older one.
  o.can('dana', undefined);
  o.mail = [mail('fwd', 'mia', { forward: ref(1) })];
  assert.deepEqual(o.needs('dana'), []);
});

test('a very large passed on email still fits in one answer', async (t) => {
  const o = office(t);
  o.can('dana', ['passedOn']);
  o.mail = [mail('fwd', 'mia', { forward: { mailbox: 'hello', id: 'INBOX:1', messageId: '<1@real.example>' } })];
  o.original = () => ({ text: 'Hello', html: '<p>Hello</p>', inline: { a: 'x'.repeat(9_000_000) }, attachments: [], subject: 's' });
  const a = await o.as('dana', 'passedOn', { id: 'fwd', index: 0 });
  assert.deepEqual([a.email.html, a.email.inline], ['<p>Hello</p>', {}]);
  o.original = () => ({ text: 'y'.repeat(9_000_000), html: 'z'.repeat(9_000_000), inline: {}, attachments: [], subject: 's' });
  const b = await o.as('dana', 'passedOn', { id: 'fwd', index: 0 });
  assert.ok(b.email.large && JSON.stringify(b).length < 7_000_000);
});

test('after two days the owner has it too, and a new version starts again', (t) => {
  const o = office(t);
  o.mail = [mail('m1', 'mia'), mail('m2', 'mia')];
  o.tasks = [ask('t1', 'mia', 'Which photo?')];
  const see = (h) => { o.now = NOW + h * HOUR; const r = o.desk.others(); return [r.hidden.email, r.hidden.question, r.late, r.people[0]?.count ?? 0]; };
  assert.deepEqual(see(47), [['m1', 'm2'], ['t1#0'], {}, 3]);
  o.now = NOW + 49 * HOUR;
  assert.deepEqual(see(49), [[], [], { m1: 'Dana', m2: 'Dana', 't1#0': 'Dana' }, 0]);
  assert.deepEqual(o.needs('dana').sort(), ['m1', 'm2', 't1#0'], 'still theirs: the first answer counts');
  o.mail = [mail('m1b', 'mia', { createdAt: NOW + 49 * HOUR })];
  assert.deepEqual(see(50)[0], ['m1b']);
  // Someone who joined just now has two days, however old the card is.
  o.mail = [mail('m1', 'mia')];
  o.desk.save({ joined: [{ ...joinedAs('dana'), since: NOW + 49 * HOUR }] });
  assert.deepEqual(see(50), [['m1'], ['t1#0'], {}, 2]);
});

test('one department\'s facts wait for its person, once they may read the words', async (t) => {
  const o = office(t);
  const item = { id: 'h1', at: NOW, from: 'mia', fromName: 'Mia', toNames: ['Wes'], person: 'Lee', because: 'area', hidden: 'Marketing', subject: 'Budget', body: 'We have $600 left', files: [], note: null };
  const reply = { id: 'pa-1', at: NOW, person: 'Lee', question: 'What is the budget?', because: 'hidden', advice: null, answer: '$600', agent: null, from: [{ name: 'Budget', area: 'Marketing' }] };
  const fact = (kind, areaId, it) => ({ kind, areaId, agent: kind === 'areaHeld' ? 'mia' : '', item: it, text: JSON.stringify(it) });
  o.facts = [fact('areaHeld', 'a-mkt', item), fact('personAsk', 'a-mkt', reply), fact('areaHeld', 'a-web', { ...item, id: 'h2' }), fact('areaHeld', 'a-tech', { ...item, id: 'h3' })];
  assert.deepEqual(o.needs('dana'), [], 'an older app has no card for it: the owner\'s');
  o.can('dana', D.APP_CAN);
  let may = false;
  o.factsFit = (id) => id === 'p-dana' && may;
  assert.deepEqual(o.needs('dana'), [], 'the owner\'s while nobody has checked the words for her');
  may = true;
  assert.deepEqual(o.needs('dana').sort(), ['h1', 'pa-1']);
  assert.deepEqual([o.desk.others().hidden.areaHeld, o.desk.others().hidden.personAsk], [['h1'], ['pa-1']]);
  assert.equal(D.readParts({ needs: o.desk.view('p-dana').needs }).needs.length, 2, 'their window draws them');
  assert.equal((await o.as('dana', 'decide', { kind: 'areaHeld', id: 'h1', choice: 'approve' })).ok, true);
  assert.equal((await o.as('dana', 'decide', { kind: 'personAsk', id: 'pa-1', choice: 'decline' })).ok, true);
  for (const [kind, id, choice] of [['areaHeld', 'h2', 'approve'], ['areaHeld', 'h3', 'approve'], ['personAsk', 'pa-1', 'changes'], ['personAsk', 'pa-1', 'always']]) assert.equal((await o.as('dana', 'decide', { kind, id, choice })).ok, false, `${id} ${choice}`);
  assert.deepEqual(o.decided.map((d) => d.slice(2, 5)), [['areaHeld', 'h1', 'approve'], ['personAsk', 'pa-1', 'decline']]);
  o.underOldRule();
  assert.deepEqual(o.needs('dana'), [], 'until the owner said OK');
});

test('people who had joined before are asked about once; nobody else is', (t) => {
  const o = office(t, ['dana', 'al']);
  // As 0.7.8 left the file: no word on the rule.
  const file = path.join(privateRoot(o.home), 'door.json');
  const { before: _b, ...old } = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify(old));
  o.mail = [mail('sum', 'mia', { body: 'Tickets are $12.' }), mail('ok', 'mia')];
  assert.deepEqual(o.desk.rule(), [{ personId: 'p-dana', person: 'Dana', areas: ['Marketing'] }], 'Al runs nothing');
  assert.deepEqual([o.needs('dana'), o.desk.decidesAll('p-dana')], [['ok'], false]);
  // Someone who joins after the update is under the new rule at once.
  o.desk.save({ joined: [...o.desk.read().joined, joinedAs('lee')] });
  assert.deepEqual([o.desk.decidesAll('p-lee'), o.desk.decidesAll('p-dana'), o.desk.rule().length], [true, false, 1]);
  o.desk.acceptRule(['p-nobody']);
  assert.equal(o.desk.rule().length, 1);
  o.desk.acceptRule(['p-dana']);
  assert.deepEqual([o.desk.rule(), o.desk.decidesAll('p-dana'), o.needs('dana').sort()], [[], true, ['ok', 'sum']]);
  assert.match(o.records.at(-1)[2], /Dana decides everything in Marketing, money included/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).before.includes('p-dana'), false, 'also after a restart');
});

test('an office with nobody else never has the card', (t) => {
  const o = office(t, []);
  o.org = { people: [], mine: [], areas: [] };
  everything(o);
  assert.deepEqual([o.desk.rule(), o.desk.others().people, o.desk.others().late], [[], [], {}]);
});

test('Michael hears that this yes is enough, and who still comes first', () => {
  const p = { person: 'Dana', area: 'Marketing', card: 't1', title: 'Ads', raiser: 'Mia', q: 'Spend $600?', a: 'Yes', nonce: 'n' };
  const all = D.personAnswered({ ...p, all: true }).body;
  assert.match(all, /money included: this answer is enough, so don't ask the owner again/);
  assert.match(all, /"forOwner": true/);
  assert.doesNotMatch(D.personAnswered(p).body, /money included/, 'not before the owner said OK');
});

test('the one time card counts as one thing for the owner, however many people it names', () => {
  const { ownerItems } = loadTs('src/renderer/src/shell/useNeedsYou.ts');
  const none = { tasks: [], foundations: null, requests: [], researchKept: [], offers: [], proposals: [], githubHeld: [], calendarHeld: [] };
  const door = (rule) => ({ joining: [], others: [], elsewhere: [], late: {}, rule });
  const who = (id) => ({ personId: id, person: id, areas: ['Finance'] });
  assert.deepEqual([[], [who('a')], [who('a'), who('b')]].map((rule) => ownerItems({ ...none, door: door(rule) })), [0, 1, 1]);
  assert.equal(ownerItems(none), 0, 'an office without people');
});

test('a file that may hold a password says so to whoever decides, on both cards', (t) => {
  const o = office(t);
  o.mail = [mail('file', 'mia', { filesForOwner: true }), mail('plain', 'mia')];
  const marked = Object.fromEntries(o.desk.view('p-dana').needs.map((n) => [n.id, n.item.filesForOwner === true]));
  assert.deepEqual(marked, { file: true, plain: false });
  const card = fs.readFileSync(path.join(__dirname, '../src/renderer/src/components/MailProposalCards.tsx'), 'utf8');
  assert.match(card, /p\.filesForOwner && <WarnLine>\{t\('askMe\.mailFileHolds'\)\}/);
});
