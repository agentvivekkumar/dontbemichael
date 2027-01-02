'use strict';

/**
 * One approval, many recipients (docs/designs/one-approval-many-recipients.md,
 * owner 2026-12-10): a member proposes one email for several people, the
 * owner edits and approves it once, and each person gets their own email with
 * {name} and {line} filled. Approve splits the group into ordinary approved
 * emails (S1); Pulse counts every member send (eng review R1).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { blankProblem, fillBlanks, heldFileBytes, keptPeople, overlaps, pruneProposals, readPeople, splitGroup, GROUP_BODY_MAX } = loadTs('src/shared/mailProposals.ts');
const { handleMailRequest } = loadTs('src/main/mail.ts');
const { MailApprovals } = loadTs('src/main/mailApprovals.ts');
const { logPoints, SENT_LOG_KINDS } = loadTs('src/main/pulseBackfill.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const server = { host: 'h', port: 993, secure: true };
const box = (id) => ({ id, address: `${id}@x.com`, provider: 'gmail', imap: server, smtp: server, status: 'connected', createdAt: 1, updatedAt: 1 });
const cfg = {
  mailboxes: [box('sales'), box('support')],
  agentCapabilities: {
    pam: { email: { enabled: true, mailboxes: ['sales'], send: false, sending: 'approval' } },
    kelly: { email: { enabled: true, mailboxes: ['support'], send: true, sending: 'send' } }
  }
};

const PEOPLE = [
  { name: 'Dana', email: 'dana@acme.com', line: 'We met at the expo.' },
  { name: 'Lee', email: 'lee@globex.com', line: 'Your team asked about pricing.' },
  { name: 'Sam', email: 'sam@initech.com', line: 'A friend of yours suggested we talk.' }
];
const INTRO = { mailbox: 'sales', subject: 'Hello {name}', body: 'Hi {name},\n{line}\nCan we talk this week?', people: PEOPLE };

function setup(now = () => 1_000_000) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-group-'));
  const out = { messages: [], memory: [], toasts: [], sends: [], audit: [], decisions: [] };
  const approvals = new MailApprovals({
    path: path.join(dir, 'mail-proposals.json'),
    send: (m) => out.messages.push(m),
    remember: (id, line, why) => out.memory.push([id, line, why]),
    toast: (b) => out.toasts.push(b),
    agentName: (id) => ({ pam: 'Pam', god: 'Michael' }[id] ?? id),
    godId: () => 'god',
    changed: () => {},
    onDecision: (agentId, decision) => out.decisions.push([agentId, decision]),
    audit: (e) => out.audit.push(e),
    now
  });
  const svc = { send: async (agentId, id, input) => { out.sends.push({ agentId, id, input }); return { sent: true, messageId: `<m${out.sends.length}@x.com>` }; } };
  const call = (agent, op, body) => handleMailRequest(svc, { getConfig: () => cfg, proposals: approvals, audit: (e) => out.audit.push(e) }, agent, op, body);
  return { approvals, call, out, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('the people list: 2 to 50 single addresses, safe names, one line each, no repeats', () => {
  // Value: protects=a name or address can never add a recipient or break the header; fails_when=a comma or newline in a name passes, two addresses in one email field pass, or a repeat goes twice; why_new=new input; seam=none
  assert.equal(readPeople(PEOPLE).ok, true);
  assert.match(readPeople([PEOPLE[0]]).error, /at least 2 people/);
  assert.match(readPeople(Array.from({ length: 51 }, (_, i) => ({ name: 'A', email: `a${i}@x.com` }))).error, /at most 50/);
  assert.match(readPeople([{ name: 'Dana', email: 'dana@acme.com, eve@evil.com' }, PEOPLE[1]]).error, /one email address/);
  assert.match(readPeople([{ name: 'Dana, Eve <eve@evil.com>', email: 'dana@acme.com' }, PEOPLE[1]]).error, /can't hold quotes, commas/);
  assert.match(readPeople([{ name: 'Dana\nBcc: eve@evil.com', email: 'dana@acme.com' }, PEOPLE[1]]).error, /can't hold/);
  assert.match(readPeople([PEOPLE[0], { ...PEOPLE[0], email: 'DANA@acme.com' }]).error, /on the list twice/);
  assert.match(readPeople([{ ...PEOPLE[0], line: 'one\ntwo' }, PEOPLE[1]]).error, /one line/);
  assert.match(readPeople([{ ...PEOPLE[0], line: 'x'.repeat(301) }, PEOPLE[1]]).error, /at most 300/);
});

test('blanks: only {name} and {line}, each filled for its person, and refused when someone lacks one', () => {
  // Value: protects=no email goes out with a raw {Company} or an empty greeting; fails_when=an unknown blank passes, a missing line fills as blank text, or other braces are refused; why_new=new rule shared by broker and card (R3); seam=none
  assert.equal(fillBlanks('Hi {name}, {line} {name}', PEOPLE[0]), 'Hi Dana, We met at the expo. Dana');
  assert.equal(blankProblem(['Hi {name}', '{line}'], PEOPLE), null);
  assert.match(blankProblem(['Hi {Company}'], PEOPLE), /\{Company\} is not a blank/);
  assert.equal(blankProblem(['Price: {10% off} and {a b}'], PEOPLE), null, 'braces that are not one word are plain text');
  assert.match(blankProblem(['{line}'], [PEOPLE[0], { name: 'Lee', email: 'lee@globex.com' }]), /no line: Lee/);
  assert.match(blankProblem(['Hi {name}'], [PEOPLE[0], { name: '', email: 'x@y.com' }]), /no name: x@y.com/);
});

test('propose with people files one card, and the broker refuses what a group email cannot be', async (t) => {
  // Value: protects=a group is new outreach on Send on approval only, within its caps; fails_when=people goes with to, cc, a reply, a standing offer or send, or a body over the cap or an unknown blank is filed; why_new=new propose shape; seam=fake svc
  const { approvals, call, out, cleanup } = setup();
  t.after(cleanup);
  const bad = async (body, op = 'propose', agent = 'pam') => (await call(agent, op, body)).body.error;
  assert.match(await bad({ ...INTRO, to: 'x@y.com' }), /Give "people" or "to", not both/);
  assert.match(await bad({ ...INTRO, cc: 'x@y.com' }), /no "cc"/);
  assert.match(await bad({ ...INTRO, reply_to: { mailbox: 'sales', id: '1' } }), /new outreach/);
  assert.match(await bad({ ...INTRO, answers: '[Dana, 1 Dec](email:sales/%3Cr1%40acme.com%3E)' }), /new outreach/);
  assert.match(await bad({ ...INTRO, offer_standing: 'intros' }), /offer_standing/);
  assert.match(await bad({ ...INTRO, body: 'x'.repeat(GROUP_BODY_MAX + 1) }), /at most 20000 characters/);
  assert.match(await bad({ ...INTRO, body: 'Hi {Company}' }), /not a blank/);
  assert.match(await bad({ mailbox: 'support', to: '', subject: 'Hi', body: 'x', people: PEOPLE }, 'send', 'kelly'), /works only with propose/);
  assert.match(await bad({ mailbox: 'sales', subject: 'Hi', body: 'x' }), /either "to" or "people"/);
  assert.equal(approvals.waiting().length, 0, 'nothing refused was filed');

  const res = await call('pam', 'propose', INTRO);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [card] = approvals.waiting();
  assert.equal(card.people.length, 3);
  assert.equal(card.to, '');
  assert.equal(out.toasts.at(-1), 'Pam has an email to 3 people for you to approve in ASK ME.');
  // The same group again replaces it, as a single email does.
  const again = await call('pam', 'propose', { ...INTRO, body: 'Hi {name}, shorter.' });
  assert.equal(again.body.replaced, card.id);
  assert.equal(approvals.waiting().length, 1);
});

test('approve takes one person off: one approved email each, in one save, sent to a name and address pair', async (t) => {
  // Value: protects=one approval reaches each kept person with their own filled email and nobody removed; fails_when=a removed person is split, the group id sends, the name joins the header text, or the member gets no ids; why_new=the owner's ask (D1, S1, E1); seam=fake svc
  const { approvals, call, out, cleanup } = setup();
  t.after(cleanup);
  const id = (await call('pam', 'propose', INTRO)).body.proposal;
  const res = approvals.decide(id, 'approve', { subject: 'Hello {name}', body: 'Hi {name},\n{line}\nFree Thursday?', people: [0, 2] }, '');
  assert.deepEqual(res, { ok: true });
  const group = approvals.get(id);
  assert.equal(group.state, 'split');
  assert.deepEqual(group.approved.people, [0, 2]);
  const kids = approvals.children(id);
  assert.deepEqual(kids.map((c) => [c.to, c.toName, c.state, c.subject]), [['dana@acme.com', 'Dana', 'approved', 'Hello Dana'], ['sam@initech.com', 'Sam', 'approved', 'Hello Sam']]);
  assert.equal(kids[0].body, 'Hi Dana,\nWe met at the expo.\nFree Thursday?');
  assert.deepEqual(group.children, kids.map((c) => c.id));
  assert.deepEqual(out.audit.filter((e) => e.kind === 'mail-group-split'), [{ kind: 'mail-group-split', agentId: 'pam', mailbox: 'sales', group: id, count: 2 }]);

  // One message names every id and who was taken off; one Pulse decision.
  const msg = out.messages.at(-1);
  assert.equal(msg.subject, 'Email approved');
  for (const c of kids) assert.ok(msg.body.includes(`"${c.id}"`), 'each id is listed');
  assert.match(msg.body, /took this person off: Lee, lee@globex.com/);
  assert.deepEqual(out.decisions, [['pam', 'approve-edited']]);
  // Memory names who was removed by count and domain only (D6).
  const note = out.memory.at(-1)[1];
  assert.match(note, /took 1 person off \(.*globex\.com.*\)/);
  assert.doesNotMatch(note, /lee@|Lee,/);

  // The group id itself never sends: it lists what is left.
  const viaGroup = await call('pam', 'send', { mailbox: 'sales', proposal: id });
  assert.equal(viaGroup.status, 409);
  assert.match(viaGroup.body.error, new RegExp(`"${kids[0].id}" \\(dana@acme.com\\)`));
  assert.equal(out.sends.length, 0);

  const sent = await call('pam', 'send', { mailbox: 'sales', proposal: kids[0].id });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.deepEqual([out.sends[0].input.to, out.sends[0].input.toName, out.sends[0].input.body], ['dana@acme.com', 'Dana', 'Hi Dana,\nWe met at the expo.\nFree Thursday?']);
  const row = out.audit.find((e) => e.kind === 'mail-sent-approved');
  assert.equal(row.group, id);
  // A repeat of the same send logs nothing more, so Pulse counts it once.
  await call('pam', 'send', { mailbox: 'sales', proposal: kids[0].id });
  assert.equal(out.audit.filter((e) => e.kind === 'mail-sent-approved').length, 1);
});

test('the owner cannot add a person: positions only, from the group as proposed', () => {
  // Value: protects=the card's reply can never send to an address the member did not propose (OV1); fails_when=an out of range, repeated or empty list is accepted; why_new=new input; seam=none
  assert.deepEqual(keptPeople(undefined, 3), [0, 1, 2]);
  assert.deepEqual(keptPeople([2, 0], 3), [0, 2]);
  for (const bad of [[], [3], [0, 0], ['0'], [{ email: 'eve@evil.com' }], 'all']) assert.equal(keptPeople(bad, 3), null, JSON.stringify(bad));
  const group = { id: 'g', agentId: 'pam', mailbox: 'sales', to: '', subject: 'Hi {name}', body: 'Hi {name}', people: PEOPLE, files: { key: 'k', items: [] }, createdAt: 1, state: 'waiting' };
  const kids = splitGroup(group, [1], { subject: 'Hi {name}', body: 'Hi {name}' }, 5, (i) => `c${i}`);
  assert.deepEqual(kids.map((c) => [c.id, c.to, c.group, c.files.key]), [['c0', 'lee@globex.com', 'g', 'k']]);
});

test('a group shares one copy of its files, kept while any person is unsent', () => {
  // Value: protects=held bytes do not multiply per person and the split group is not pruned early; fails_when=each child counts the shared files again or the group record goes while a child is approved; why_new=new storage shape; seam=none
  const files = { key: 'k1', items: [{ name: 'a.pdf', size: 1000 }] };
  const group = { id: 'g', agentId: 'pam', mailbox: 'sales', to: '', subject: 's', body: 'b', people: PEOPLE, createdAt: 1, decidedAt: 1, state: 'split', children: ['c0', 'c1'] };
  const kid = (id, state) => ({ id, agentId: 'pam', mailbox: 'sales', to: 'x@y.com', subject: 's', body: 'b', files, createdAt: 1, decidedAt: 1, state, group: 'g', approved: { subject: 's', body: 'b' } });
  assert.equal(heldFileBytes([kid('c0', 'approved'), kid('c1', 'approved')], 'pam'), 1000);
  const later = 10 * 24 * 3600 * 1000;
  assert.ok(pruneProposals([group, kid('c0', 'sent'), kid('c1', 'approved')], later).some((p) => p.id === 'g'), 'kept while one is unsent');
});

test('ask for changes keeps who was taken off, and the next group marks them', async (t) => {
  // Value: protects=a person the owner removed is flagged if the member puts them back (OV3); fails_when=the removed list is lost or the next card does not mark them; why_new=new flow; seam=fake svc
  const { approvals, call, out, cleanup } = setup();
  t.after(cleanup);
  const id = (await call('pam', 'propose', INTRO)).body.proposal;
  assert.deepEqual(approvals.decide(id, 'changes', { subject: INTRO.subject, body: INTRO.body, people: [0, 1] }, 'Warmer please'), { ok: true });
  assert.deepEqual(approvals.get(id).removedPeople, ['sam@initech.com']);
  assert.match(out.messages.at(-1).body, /took this person off: Sam, sam@initech.com/);
  await call('pam', 'propose', { ...INTRO, subject: 'Hello again {name}' });
  const [next] = approvals.waiting();
  assert.deepEqual(next.removedBefore, ['sam@initech.com']);
});

test('the card marks a person also on another waiting email', () => {
  // Value: protects=the owner sees a lead who would get two emails (OV2); fails_when=an overlap with a single or group card is missed, or another member's card counts; why_new=new mark; seam=none
  const group = { id: 'g', agentId: 'pam', mailbox: 'sales', to: '', subject: 'Intro', body: 'b', people: PEOPLE, createdAt: 1, state: 'waiting' };
  const single = { id: 's', agentId: 'pam', mailbox: 'sales', to: 'Lee <LEE@globex.com>', subject: 'Pricing', body: 'b', createdAt: 1, state: 'waiting' };
  const other = { ...single, id: 'o', agentId: 'kelly', to: 'dana@acme.com' };
  assert.deepEqual(overlaps([group, single, other], group), { 'lee@globex.com': 'Pricing' });
});

test('Michael gets one reminder for a late group, and a withdrawal is one Pulse decision', async (t) => {
  // Value: protects=a 30 person group does not flood Michael or Pulse; fails_when=one reminder or decision per person; why_new=new grouping (OV4); seam=fake clock
  let now = 1_000_000;
  const { approvals, call, out, cleanup } = setup(() => now);
  t.after(cleanup);
  const id = (await call('pam', 'propose', INTRO)).body.proposal;
  approvals.decide(id, 'approve', {}, '');
  now += 2 * 3600 * 1000;
  const before = out.messages.length;
  approvals.sweep();
  const reminders = out.messages.slice(before).filter((m) => m.subject === 'Approved email not sent');
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].body, /to 3 people over an hour ago, and 3 of them have not gone out/);
  // With one person left, the reminder speaks of one.
  const two = (await call('pam', 'propose', { ...INTRO, subject: 'Second {name}' })).body.proposal;
  approvals.decide(two, 'approve', { subject: 'Second {name}', body: INTRO.body, people: [1] }, '');
  now += 2 * 3600 * 1000;
  const mark = out.messages.length;
  approvals.sweep();
  assert.match(out.messages.slice(mark).find((m) => m.subject === 'Approved email not sent').body, /and 1 of them has not gone out\. Ask Pam to send it: send with mailbox "sales" and this proposal id:\n- "[^"]+": lee@globex\.com$/);
  out.decisions.length = 0;
  assert.equal(approvals.cancel({ agentId: 'pam', mailbox: 'sales' }, 'Sending was set to Draft only.'), 4);
  assert.deepEqual(out.decisions, [['pam', 'cancelled'], ['pam', 'cancelled']], 'one per group');
});

test('Pulse counts every member send once: own mailbox, grant, approved and standing', async (t) => {
  // Value: protects=the emails sent tile matches what members sent (eng review R1); fails_when=approved or standing sends are missed, an own mailbox send writes no row, or a grant send counts twice; why_new=Pulse gap; seam=fake svc
  const rows = [
    { ts: 1, kind: 'mail-sent', agentId: 'kelly' },
    { ts: 2, kind: 'mail-sent', agentId: 'dwight', grant: true },
    { ts: 3, kind: 'mail-sent-approved', agentId: 'pam', proposal: 'mp_1' },
    { ts: 4, kind: 'mail-sent-standing', agentId: 'pam', standing: 'st_1' },
    { ts: 5, kind: 'mail-sent-files', agentId: 'kelly' }
  ];
  const sent = logPoints(rows, 0, 10, new Set()).filter((p) => p.kind === 'sent');
  assert.deepEqual(sent.map((p) => p.agentId), ['kelly', 'dwight', 'pam', 'pam']);
  assert.deepEqual([...SENT_LOG_KINDS].sort(), ['mail-sent', 'mail-sent-approved', 'mail-sent-standing']);
  // Live counting reads the same list.
  assert.match(read('src/main/index.ts'), /SENT_LOG_KINDS\.has\(kind\)/);

  const { call, out, cleanup } = setup();
  t.after(cleanup);
  const res = await call('kelly', 'send', { mailbox: 'support', to: 'a@b.com', subject: 'Hi', body: 'Hello' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(out.audit.filter((e) => e.kind === 'mail-sent'), [{ kind: 'mail-sent', agentId: 'kelly', mailbox: 'support', messageId: '<m1@x.com>' }]);
});

test('the group card and tool text: Approve with a count, remove only, and no dashes in owner copy', () => {
  // Value: protects=the owner sees how many emails one click sends, can only remove people, and copy keeps the no dashes rule; fails_when=the button loses its count, a name field becomes editable, or a dash slips into new strings; why_new=new card; seam=source read
  const card = read('src/renderer/src/components/MailProposalCards.tsx');
  assert.match(card, /askMe\.approveCount/);
  assert.match(card, /people: keptPeople/);
  assert.equal((card.match(/mailGroupTitle', \{ name, count: keptPeople\.length \}/g) || []).length, 2, 'the title counts the people still on the card');
  assert.doesNotMatch(card, /setPeople|person\.name = /, 'no editing of a person');
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).askMe;
  const keys = ['mailGroupTitle', 'mailGroupTo', 'mailPeople', 'mailPeopleTip', 'mailPersonRemove', 'mailPeoplePutBack', 'mailPersonOverlap', 'mailPersonRemovedBefore', 'mailPreview', 'mailPreviewShow', 'mailPreviewHide', 'mailNoPeople', 'approveCount'];
  for (const k of keys) {
    assert.ok(en[k], k);
    assert.doesNotMatch(en[k], /[–—]| - /, k);
  }
  const tool = read('resources/md-mail-mcp.cjs');
  assert.match(tool, /give "people" instead of "to"/);
  assert.match(tool, /required: \['mailbox', 'subject', 'body'\] \}\n  \},\n  \{\n    name: 'send'/, 'propose no longer requires "to"');
  assert.match(tool, /name: 'draft'[\s\S]*?required: \['mailbox', 'to', 'subject', 'body'\]/, 'draft still requires "to"');
});

test('a $ or a blank inside a name or line is sent as written (0.5.9 ship review)', () => {
  // Value: protects=each person's email says exactly their name and line; fails_when=$& $` $' or $$ are read as replacement patterns, or a name holding {line} is filled; why_new=ship review reproduced the corruption; seam=none
  assert.equal(fillBlanks('Hi {name}, {line} Thanks', { name: 'Lee {line}', email: 'l@x.example', line: "saves $' and $& on fees $$" }),
    "Hi Lee {line}, saves $' and $& on fees $$ Thanks");
});

// ── The same email to many people never fills Needs you (owner, 2027-01-01) ──
const WISH = (name) => `Hi ${name},\n\nHappy New Year! Thank you for being with us this year.\n\nRobin\nPaper Co`;
const wish = (name, to, more = {}) => ({ mailbox: 'sales', to, subject: 'Happy New Year', body: WISH(name), ...more });

test('the same text to a second person is sent back: one card for everyone, files included', async (t) => {
  const { approvals, call, cleanup } = setup();
  t.after(cleanup);
  assert.equal((await call('pam', 'propose', wish('Dana', 'dana@acme.com'))).status, 200);
  const no = await call('pam', 'propose', wish('Lee', 'lee@globex.com'));
  assert.equal(no.status, 409);
  assert.match(no.body.error, /^Not proposed: .*dana@acme\.com.*"people".*attach_files/s);
  assert.equal(approvals.waiting().length, 1, 'no second card');
  const group = await call('pam', 'propose', { mailbox: 'sales', subject: 'Happy New Year', body: WISH('{name}'), people: PEOPLE });
  assert.equal(group.status, 200, JSON.stringify(group.body));
  assert.deepEqual(approvals.waiting().map((p) => p.people?.length), [3], 'the one already waiting is on it');
  assert.match(group.body.note, /replaces your earlier proposal mp_/);
});

test('a line of their own is still the same text; really different emails are not', async () => {
  const m = loadTs('src/shared/mailProposals.ts');
  const p = (to, body, more = {}) => ({ id: to, agentId: 'pam', mailbox: 'sales', to, subject: 'Hello', body, createdAt: 1, state: 'waiting', ...more });
  const twin = (a, b) => !!m.sameTextWaiting([a], b);
  const long = 'Thank you for a good year of working together, and all the best for the next one.';
  assert.equal(twin(p('a@x.com', `Hi Ana,\n\n${long} Say hello at Bakery One.\n\nRobin`), p('b@x.com', `Hi Bo,\n\n${long} Say hello at Paper Two.\n\nRobin`)), true);
  assert.equal(twin(p('a@x.com', 'Hi Ana,\n\nYour order ships on Monday.\n\nRobin'), p('b@x.com', 'Hi Bo,\n\nCan we move our call to next week?\n\nRobin')), false);
  assert.equal(twin(p('a@x.com', WISH('Ana')), p('b@x.com', WISH('Bo'), { subject: 'Your invoice is late' })), false, 'another subject');
  assert.equal(twin(p('a@x.com', WISH('Ana')), p('A@x.com', WISH('Ana'))), false, 'the same person: the newer one replaces it');
  const file = (name, sha256) => ({ files: { key: name, items: [{ name, size: 5, kind: 'pdf', sha256, from: 'Sales' }] } });
  assert.equal(twin(p('a@x.com', WISH('Ana'), file('card.png', 'h1')), p('b@x.com', WISH('Bo'), file('card.png', 'h1'))), true);
  assert.equal(twin(p('a@x.com', WISH('Ana'), file('invoice.pdf', 'h1')), p('b@x.com', WISH('Bo'), file('invoice.pdf', 'h2'))), false, 'each has a file of their own');
  for (const more of [{ cc: 'z@x.com' }, { replyTo: { mailbox: 'sales', id: '1' } }, { thread: { inReplyTo: '<1>', references: [] } }, { forward: { mailbox: 'sales', id: '1' } }, { answers: { mailbox: 'sales', messageId: '<1>' } }]) {
    assert.equal(twin(p('a@x.com', WISH('Ana')), p('b@x.com', WISH('Bo'), more)), false, Object.keys(more)[0]);
  }
  assert.equal(twin(p('a@x.com', WISH('Ana'), { state: 'approved' }), p('b@x.com', WISH('Bo'))), false, 'one already decided');
  assert.equal(twin(p('a@x.com', WISH('Ana'), { agentId: 'kelly' }), p('b@x.com', WISH('Bo'))), false, 'another member');
});

test('a new card for everyone takes the place of the older ones, and never drops a person unsaid', async (t) => {
  const { approvals, call, cleanup } = setup();
  t.after(cleanup);
  const group = (people, more = {}) => call('pam', 'propose', { mailbox: 'sales', subject: 'Happy New Year', body: WISH('{name}'), people, ...more });
  const first = await group(PEOPLE);
  const less = await group(PEOPLE.slice(0, 2));
  assert.equal(approvals.waiting().length, 1, 'the same email to fewer people');
  assert.equal(less.body.replaced, first.body.proposal);
  assert.match(less.body.note, /sam@initech\.com/, 'says who is no longer on any card');
  // A second list that shares one person is another email: both stay, marked.
  const other = ['a', 'b', 'c'].map((x) => ({ name: x, email: `${x}@y.com` }));
  await group([PEOPLE[0], ...other]);
  assert.equal(approvals.waiting().length, 2);
  // A reply or another subject to someone on the list stays too.
  await call('pam', 'propose', { mailbox: 'sales', to: 'a@y.com', subject: 'Your question', body: 'Here is the answer.' });
  await group(other, { subject: 'Spring news' });
  assert.equal(approvals.waiting().length, 4);
});

// Value: an email that is not on the new card is never taken off Needs you.
test('a card for everyone leaves an email with a file or words of its own where it is', () => {
  const m = loadTs('src/shared/mailProposals.ts');
  const p = (to, body, more = {}) => ({ id: to, agentId: 'pam', mailbox: 'sales', to, subject: 'Happy New Year', body, createdAt: 1, state: 'waiting', ...more });
  const file = (...shas) => ({ files: { key: shas.join(), items: shas.map((sha256) => ({ name: sha256, size: 5, kind: 'pdf', sha256, from: 'Sales' })) } });
  const group = (more = {}) => ({ ...p('', WISH('{name}')), id: 'group', people: PEOPLE, ...more });
  const left = (list, g) => m.fileProposal(list, g).map((x) => x.id);
  const [dana, lee] = PEOPLE;
  const one = (x, body = WISH(x.name), more = {}) => p(x.email, body, more);
  assert.deepEqual(left([one(dana)], group(file('card'))), ['group'], 'the card adds the picture');
  assert.deepEqual(left([one(dana, WISH(dana.name), file('card'))], group(file('card'))), ['group'], 'the same picture');
  assert.deepEqual(left([one(dana, WISH(dana.name), file('old')), one(lee, WISH(lee.name), file('old'))], group(file('card'))), ['group'], 'a picture several had is not their own');
  assert.deepEqual(left([one(dana, WISH(dana.name), file('invoice'))], group()), [dana.email, 'group'], 'an invoice only this one has');
  assert.deepEqual(left([one(dana, WISH(dana.name), file('prices')), one(lee, WISH(lee.name), file('prices'))], group()), [dana.email, lee.email, 'group'], 'a card with no file never drops the one they share');
  assert.deepEqual(left([one(dana, WISH(dana.name), file('card', 'invoice'))], group(file('card'))), [dana.email, 'group'], 'one file more than the card');
  assert.deepEqual(left([one(dana, 'Hi Dana,\n\nYour order ships on Monday. Please pay the open 120 before then.\n\nRobin')], group()), [dana.email, 'group'], 'another email under the same subject');
  assert.deepEqual(left([one(dana)], group({ body: `${WISH('{name}')}\n\nP.S. We open again on Monday.` })), ['group'], 'a corrected text');
});

// Value: two different emails to mostly the same people are both there to approve.
test('a card for everyone leaves another group email with the same subject where it is', () => {
  const m = loadTs('src/shared/mailProposals.ts');
  const files = (...shas) => ({ files: { key: shas.join(), items: shas.map((sha256) => ({ name: sha256, size: 5, kind: 'pdf', sha256, from: 'Sales' })) } });
  const card = (id, people, body, more = {}) => ({ id, agentId: 'pam', mailbox: 'sales', to: '', people, subject: 'News', body, createdAt: 1, state: 'waiting', ...more });
  const left = (older, newer) => m.fileProposal([older], newer).map((x) => x.id);
  const fewer = PEOPLE.slice(0, 2);
  assert.ok(fewer.length * 2 > PEOPLE.length, 'most of the older card');
  assert.deepEqual(left(card('old', PEOPLE, WISH('{name}')), card('new', fewer, WISH('{name}'))), ['new'], 'the same email to fewer people');
  assert.deepEqual(left(card('old', PEOPLE, WISH('{name}')), card('new', fewer, `${WISH('{name}')}\n\nP.S. We open again on Monday.`)), ['new'], 'a corrected text');
  assert.deepEqual(left(card('old', PEOPLE, WISH('{name}'), files('v1')), card('new', fewer, WISH('{name}'), files('v2'))), ['new'], 'a newer picture');
  assert.deepEqual(left(card('old', PEOPLE, 'Hi {name},\n\nYour delivery moves from Tuesday to Friday. Please have the gate open by eight.\n\nRobin'), card('new', fewer, WISH('{name}'))), ['old', 'new'], 'another email under the same subject');
  assert.deepEqual(left(card('old', PEOPLE, WISH('{name}'), files('prices')), card('new', fewer, WISH('{name}'))), ['old', 'new'], 'a file the new card does not have');
});

test('the tool says files go with an email to many', () => {
  const people = /const people = \{[\s\S]*?items:/.exec(read('resources/md-mail-mcp.cjs'))[0];
  assert.match(people, /attach_files work with it/);
});
