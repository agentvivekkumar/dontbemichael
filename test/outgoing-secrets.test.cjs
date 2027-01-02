'use strict';

/**
 * A password or key, a card number, a government ID number or an access code
 * never leaves the business without the owner's yes, whatever the member's
 * Sending says (docs/designs/outgoing-secrets.md, owner 2026-12-31).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { heldKinds, heldWords, blankHeld, newHeldKinds } = loadTs('src/shared/outgoingSecrets.ts');
const { handleMailRequest } = loadTs('src/main/mail.ts');
const { MailApprovals } = loadTs('src/main/mailApprovals.ts');
const { describeDecisions } = loadTs('src/main/decisionCards.ts');
const google = loadTs('src/main/google.ts');
const { CalendarHeldStore } = loadTs('src/main/calendarHeld.ts');

const PASSWORD = 'Maple92x!';
const CARD = '4111 1111 1111 1111';
const IBAN = 'DE89370400440532013000';

const server = { host: 'h', port: 993, secure: true };
const box = (id) => ({ id, address: `${id}@acme.example`, provider: 'gmail', imap: server, smtp: server, status: 'connected', createdAt: 1, updatedAt: 1 });
const caps = () => ({
  kelly: { email: { enabled: true, mailboxes: ['support'], send: true, sending: 'send' } },
  pam: { email: { enabled: true, mailboxes: ['ceo'], send: false, sending: 'approval' } },
  nick: { email: { enabled: true, mailboxes: ['it'], send: false, sending: 'draft' } },
  dwight: { email: { enabled: false, mailboxes: [], send: false }, sendOnly: { mailbox: 'ceo', sending: 'send' } }
});

function office(t, { parent } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outgoing-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cfg = { mailboxes: [box('ceo'), box('support'), box('it')], agentCapabilities: caps() };
  const out = { messages: [], memory: [], toasts: [], sends: [], drafts: [], log: [], checks: 0 };
  const file = path.join(dir, 'mail-proposals.json');
  const approvals = new MailApprovals({
    path: file,
    send: (m) => { out.messages.push(m); },
    remember: (id, line, why) => out.memory.push([id, line, why]),
    toast: (b) => out.toasts.push(b),
    agentName: (id) => id, godId: () => 'god', changed: () => {},
    audit: (e) => out.log.push(e)
  });
  const svc = {
    send: async (agentId, id, input) => { out.sends.push(input); return { sent: true, messageId: `<m${out.sends.length}@acme.example>` }; },
    draft: async (id, input) => { out.drafts.push(input); return { saved: true }; },
    read: async () => { if (!parent) throw new Error('gone'); return parent; },
    threadOf: async () => ({ inReplyTo: '<p@client.example>', references: [] }),
    keepMessageId: async (_m, r) => r,
    lastFromThem: async () => ({ unread: 'unreadable' })
  };
  const item = { name: 'terms.pdf', size: 3, kind: 'pdf', sha256: 'x', from: '/f/terms.pdf' };
  const outgoing = { read: async () => ({ ok: true, files: [{ ...item, bytes: Buffer.from('abc') }] }), keep: () => ({ key: 'k', items: [item] }), settled: () => {}, drop: () => {} };
  const deps = { getConfig: () => cfg, outgoing, proposals: approvals, audit: (e) => out.log.push(e), fitCheck: async () => { out.checks++; return { fits: true }; } };
  const call = (agent, op, body) => handleMailRequest(svc, deps, agent, op, body);
  return { cfg, approvals, call, out, file, deps };
}

const mail = (more = {}) => ({ mailbox: 'support', to: 'rob@client.example', subject: 'Your account', body: `Hi Rob,\nYour password is ${PASSWORD}\nThanks`, ...more });

test('what is held, and what ordinary business mail carries', () => {
  // Value: protects=secrets are seen and invoices, links and meeting invites are not; fails_when=a pattern change holds ordinary mail or misses a secret; why_new=new rule; seam=pure
  const held = {
    secrets: [`The wifi password is ${PASSWORD}`, 'Use key sk-abcdefghijklmnop1234', 'Open https://x.example/?k=sk-abcdefghijklmnop1234', `Join https://zoom.us/j/123\nThe wifi password is ${PASSWORD}`, `Zoom: https://zoom.us/j/123\nAdmin login: bob\nPassword: ${PASSWORD}`],
    card: [`Card ${CARD} exp 12/27`],
    id: ['SSN 123-45-6789'],
    code: ['The gate code is 4471', 'Meeting ID: 812 3456 7890\nPasscode: 482913\nThe gate code is 4471']
  };
  for (const [kind, list] of Object.entries(held)) for (const s of list) assert.deepEqual(heldKinds(s), [kind], s);
  for (const s of [
    `Invoice 2291. Pay to IBAN ${IBAN}`, 'Wire to account number 12345678, routing 021000021', 'The card ends in 4242', 'Track 1Z999AA10123456784',
    'Reset it at https://app.example/reset/aB3dE5fG7hJ9kL1mN2pQ', 'Reset your password: https://app.example/r?token=aB3dE5fG7hJ9', 'Please sign https://docs.example/sign/aB3dE5fG7hJ9kL1mN2pQ',
    'Join Zoom Meeting\nhttps://us02web.zoom.us/j/81234567890?pwd=aB3dE5fG7hJ9kL1mN2\n\nMeeting ID: 812 3456 7890\nPasscode: 482913',
    'Microsoft Teams\nMeeting ID: 234 567 890 12\nPasscode: xY7zQ2', 'Dial in: +44 20 7946 0958 PIN: 482913#', 'Passcode 482913, meeting ID 812 3456 7890'
  ]) assert.deepEqual(heldKinds(s), [], s);
  assert.equal(heldWords(['code', 'secrets', 'card']), 'a password or key, a card number and an access code');
  assert.equal(blankHeld('Nothing here, 5–6 pm'), 'Nothing here, 5–6 pm', 'text without one is unchanged');
  // Keys made for this run, so none is written in the code.
  const pem = (type) => crypto.generateKeyPairSync('rsa', { modulusLength: 1024, privateKeyEncoding: { type, format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey.trim();
  assert.equal(blankHeld(`Key:\n${pem('pkcs1')}\nThanks`), 'Key:\n[removed]\nThanks', 'the whole key goes, not its first line');
  assert.equal(blankHeld(pem('pkcs8').split('\n').slice(0, -1).join('\n')), '[removed]', 'with no last line, the rest goes');
  assert.deepEqual(newHeldKinds(`a ${CARD} b SSN 123-45-6789`, `old ${CARD}`), ['id']);
  // Processor time, so a busy computer can't fail it.
  const t = process.cpuUsage();
  heldKinds('password: '.repeat(20000));
  heldKinds('Meeting ID: 1\nPasscode: 482913\n'.repeat(6000));
  const used = process.cpuUsage(t);
  assert.ok((used.user + used.system) / 1000 < 2000, 'the longest email is read quickly');
});

test('Can send: a secret waits on Needs you, the owner approves, and the exact email goes', async (t) => {
  // Value: protects=a Can send member can't email out a secret alone; fails_when=the send goes at once or the approved text loses the value; why_new=the gap this closes; seam=fake svc
  const o = office(t);
  const r = await o.call('kelly', 'send', mail());
  assert.equal(r.status, 200);
  assert.equal(r.body.sent, false);
  assert.equal(o.out.sends.length, 0);
  assert.match(r.body.why, /it holds a password or key, so the owner decides/);
  assert.ok(!JSON.stringify(r.body).includes(PASSWORD), 'the member is not told the value again');
  const [card] = o.approvals.waiting();
  assert.deepEqual(card.holds, ['secrets']);
  assert.ok(card.body.includes(PASSWORD), 'the owner sees it to judge it');
  assert.equal((await o.call('kelly', 'send', { mailbox: 'support', proposal: card.id })).status, 409, 'not before the owner decides');
  assert.deepEqual(o.approvals.decide(card.id, 'approve', {}, ''), { ok: true });
  const sent = await o.call('kelly', 'send', { mailbox: 'support', proposal: card.id });
  assert.equal(sent.body.sent, true);
  assert.ok(o.out.sends[0].body.includes(PASSWORD));
});

test('each kind is held, in the subject, on a Send only grant, and a file goes on the card', async (t) => {
  // Value: protects=every kind and field is read on every Can send path; fails_when=only the body, or only the own mailbox, is checked; why_new=new rule; seam=fake svc
  const o = office(t);
  for (const more of [{ body: `Card ${CARD}` }, { body: 'SSN 123-45-6789' }, { body: 'The gate code is 4471' }, { subject: 'The gate code is 4471', body: 'See above' }, { to: 'support@acme.example', cc: 'rob@client.example' }]) {
    assert.equal((await o.call('kelly', 'send', mail(more))).body.sent, false, JSON.stringify(more));
  }
  assert.equal((await o.call('dwight', 'send', mail({ mailbox: 'ceo' }))).body.sent, false);
  const withFile = await o.call('kelly', 'send', mail({ subject: 'With a file', attach_files: ['terms.pdf'] }));
  assert.equal(o.approvals.get(withFile.body.proposal).files.items[0].name, 'terms.pdf');
  assert.equal(o.out.sends.length, 0);
});

test('ordinary mail, an invoice with an IBAN, a meeting invite and mail inside the business go at once', async (t) => {
  // Value: protects=members keep working without asking; fails_when=ordinary mail lands on Needs you; why_new=new rule must not over hold; seam=fake svc
  const o = office(t);
  for (const more of [{ body: 'Thanks, all set.' }, { body: `Invoice 2291, please pay to IBAN ${IBAN}` }, { body: 'Zoom https://zoom.us/j/81234567890?pwd=aB3dE5fG7h\nMeeting ID: 812 3456 7890\nPasscode: 482913' }, { to: 'ceo@acme.example' }]) {
    assert.equal((await o.call('kelly', 'send', mail(more))).body.sent, true, JSON.stringify(more));
  }
  assert.equal(o.approvals.waiting().length, 0);
});

test('Send on approval marks the card, a standing approval never covers it, Draft only is as before', async (t) => {
  // Value: protects=the rule in the other three sending paths; fails_when=a standing send goes out, or a draft is refused; why_new=new rule; seam=fake svc
  const o = office(t);
  const first = await o.call('pam', 'propose', mail({ mailbox: 'ceo', body: 'Hello', offer_standing: 'account notes' }));
  o.approvals.decide(first.body.proposal, 'approve', {}, '', 'account notes');
  const rule = o.approvals.standing('pam')[0];
  const viaStanding = await o.call('pam', 'send', mail({ mailbox: 'ceo', standing: rule.id }));
  assert.equal(viaStanding.body.sent, false);
  assert.equal(o.out.checks, 0, 'no model reads it');
  assert.equal((await o.call('pam', 'send', mail({ mailbox: 'ceo', standing: rule.id, subject: 'Other', body: 'Plain' }))).body.sent, true);
  const p = await o.call('pam', 'propose', mail({ mailbox: 'ceo', subject: 'Third', offer_standing: 'passwords' }));
  assert.deepEqual(o.approvals.get(p.body.proposal).holds, ['secrets']);
  assert.equal(o.approvals.get(p.body.proposal).offerStanding, undefined);
  const group = await o.call('pam', 'propose', { mailbox: 'ceo', subject: 'Your visit', body: 'The gate code is {line}', people: [{ name: 'A', email: 'a@x.example', line: '4471' }, { name: 'B', email: 'b@x.example', line: '4472' }] });
  assert.deepEqual(o.approvals.get(group.body.proposal).holds, ['code'], 'read as each person gets it');
  assert.equal((await o.call('nick', 'draft', mail({ mailbox: 'it' }))).status, 200);
  assert.equal(o.out.drafts.length, 1);
});

test('a quoted value goes back only to people who were on the email it came from', async (t) => {
  // Value: protects=an answer to a customer who wrote their card is not held, and quote marks are no way out; fails_when=quoted text is skipped without looking; why_new=new rule; seam=fake svc.read
  const parent = { from: 'Rob <rob@client.example>', to: 'support@acme.example', cc: '', subject: 'My card', text: `Please use\n${CARD}\nRob` };
  const quoted = `Thanks Rob, on it.\n\nOn Mon, Rob wrote:\n> Please use\n> ${CARD}\n> Rob`;
  const o = office(t, { parent });
  const reply = (more) => o.call('kelly', 'send', mail({ subject: 'Re: My card', body: quoted, reply_to: { mailbox: 'support', id: '7' }, ...more }));
  assert.equal((await reply({})).body.sent, true);
  assert.equal((await reply({ cc: 'eve@other.example' })).body.sent, false, 'someone new would get it');
  assert.equal((await reply({ body: quoted.replace(CARD, '5555 5555 5555 4444') })).body.sent, false, 'not in the email it answers');
  assert.equal((await reply({ body: `Your card is ${CARD}` })).body.sent, false, 'its own words');
  assert.equal((await reply({ reply_to: undefined })).body.sent, false, 'answers nothing');
  const unread = office(t);
  assert.equal((await unread.call('kelly', 'send', mail({ body: quoted, reply_to: { mailbox: 'support', id: '7' } }))).body.sent, false, 'can\'t be read: held');
});

test('the value stays on the card: never in a message, memory, toast, log or decision record', async (t) => {
  // Value: protects=a held secret isn't copied around the office; fails_when=any decision path quotes the raw text; why_new=new rule; seam=MailApprovals with captured outputs
  const o = office(t);
  const describe = describeDecisions({ agentName: (id) => id, mail: (id) => o.approvals.get(id), calendar: () => [] })['mailProposals:decide'];
  const records = [];
  const file = async (n) => (await o.call('kelly', 'send', mail({ subject: `Door ${n}: the gate code is 4471` }))).body.proposal;
  const decide = (id, choice, edit, note) => { records.push(describe([id, choice, edit, note])); assert.deepEqual(o.approvals.decide(id, choice, edit, note), { ok: true }); };
  decide(await file(1), 'approve', { body: `Hi,\nYour password is ${PASSWORD} now` }, '');
  decide(await file(2), 'approve', { body: 'Hi Rob,\nI will call you with it.\nThanks' }, '');
  decide(await file(3), 'changes', { body: `New: password is ${PASSWORD}` }, 'shorter please');
  decide(await file(4), 'decline', {}, 'call them instead');
  decide(await file(5), 'decline', {}, '');
  o.approvals.cancel({ id: await file(6) }, 'gone');
  const all = JSON.stringify([o.out.messages, o.out.memory, o.out.toasts, o.out.log, records]);
  assert.ok(!all.includes(PASSWORD) && !all.includes('4471'), all);
  assert.match(all, /I will call you with it/, 'the owner\'s edit still teaches');
  const changes = o.out.messages.find((m) => m.subject === 'Changes asked');
  assert.match(changes.body, /send or propose it as your Sending setting says/, 'Can send may not propose');
  assert.ok(o.out.log.some((e) => e.kind === 'mail-held-secret' && e.holds.includes('secrets')));
});

test('what an approved email promised reaches Michael without the value', async (t) => {
  // Value: protects=the sent text in Michael's request; fails_when=promiseMessage gets the raw body; why_new=new rule; seam=MailApprovals.promised
  const o = office(t);
  o.approvals.promised({ agentId: 'kelly', mailbox: 'support', to: 'rob@client.example', subject: 'Hi', body: `Password: ${PASSWORD}\nInvoice follows`, messageId: '<a@b>', promises: ['send the invoice'] });
  assert.match(o.out.messages[0].body, /Invoice follows/);
  assert.ok(!o.out.messages[0].body.includes(PASSWORD));
});

test('a held email stays with the owner at launch and when Sending changes to Can send', async (t) => {
  // Value: protects=the one card Can send may leave on Needs you is not handed back to loop; fails_when=handBackCanSend or sendingChanged withdraws it; why_new=exception to the 2026-10-09 rule; seam=MailApprovals
  const o = office(t);
  const id = (await o.call('kelly', 'send', mail())).body.proposal;
  o.out.messages.length = 0;
  assert.equal(o.approvals.handBackCanSend(() => 'support@acme.example'), 0);
  o.approvals.sendingChanged('kelly', 'support', 'support@acme.example', 'send');
  assert.equal(o.approvals.get(id).state, 'waiting');
  assert.match(o.out.messages[0].body, /One exception: an email to someone outside the business/);
});

// ── Calendar ────────────────────────────────────────────────────────────────

function calendar(t, sending = 'send') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outgoing-cal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cfg = {
    google: [{ id: 'g1', email: 'hello@acme.example', services: ['calendar'], keyFingerprint: 'fp', status: 'connected', createdAt: 1, updatedAt: 1 }],
    agentCapabilities: { pam: { google: { g1: { calendar: 'change' } }, email: { enabled: true, mailboxes: ['m1'], send: sending === 'send', sending } } }
  };
  const o = { calls: [], told: [], event: { id: 'ev1', summary: 'Visit', attendees: [{ email: 'hello@acme.example' }] } };
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const deps = {
    getConfig: () => cfg, tokens: { get: async () => 'tok', forget: () => {} }, sleep: async () => {},
    fetchImpl: async (_url, init) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(init.body) : undefined;
      if (method !== 'GET') { o.calls.push({ method, body }); o.event = { ...o.event, ...body }; }
      return json(o.event);
    }
  };
  o.store = new CalendarHeldStore({ path: path.join(dir, 'held.json'), tell: (...a) => o.told.push(a), changed: () => {}, make: (h) => google.makeHeldCalendarChange(deps, h) });
  deps.hold = (h) => o.store.hold(h);
  o.call = (op, body) => google.handleGoogleRequest(deps, 'pam', op, { account: 'hello@acme.example', ...body });
  return o;
}
const when = { title: 'Visit', start: '2027-02-02T10:00:00-06:00', end: '2027-02-02T11:00:00-06:00' };

test('Can send: an invite that holds a code makes the event, and outside guests wait for the owner', async (t) => {
  // Value: protects=invites carry no secret out, and inside guests are not held up; fails_when=the outside guest is in the create; why_new=new rule; seam=fake Google
  const o = calendar(t);
  const r = await o.call('calendar_create_event', { ...when, description: 'The gate code is 4471', attendees: ['rob@client.example', 'ceo@acme.example'], notify_attendees: true });
  assert.deepEqual(r.body.guests_not_invited, ['rob@client.example']);
  assert.match(r.body.why, /The event holds an access code/);
  assert.ok(!JSON.stringify(r.body).includes('4471'));
  assert.deepEqual(o.calls[0].body.attendees, [{ email: 'ceo@acme.example' }]);
  const [h] = o.store.waiting();
  assert.deepEqual([h.kind, h.holds, h.says], ['invite', ['code'], 'The gate code is 4471'], 'the card shows what the guest would read');
  assert.equal((await o.store.decide(h.id, 'approve')).ok, true);
  assert.ok(o.event.attendees.some((a) => a.email === 'rob@client.example'));
  assert.ok(!JSON.stringify(o.told).includes('4471'));
});

test('an invite card shows the place once, and a code in the place still waits', async (t) => {
  // Value: protects=the owner reads each fact once and still sees all that is held; fails_when=the place stands under Event text too, or a code in it is refused at Approve as not shown; why_new=seen on screen 2026-12-31; seam=fake Google
  const o = calendar(t);
  await o.call('calendar_create_event', { ...when, location: 'Mill Street 4', description: 'The gate code is 4471', attendees: ['rob@client.example'] });
  const [notes] = o.store.waiting();
  assert.deepEqual([notes.event.location, notes.says], ['Mill Street 4', 'The gate code is 4471']);
  await o.call('calendar_create_event', { ...when, location: 'Side door, the gate code is 4471', description: 'Ring twice', attendees: ['rob@client.example'] });
  const [place] = o.store.waiting();
  assert.deepEqual([place.holds, place.event.location, place.says], [['code'], 'Side door, the gate code is 4471', undefined]);
  assert.equal((await o.store.decide(place.id, 'approve')).ok, true);
});

test('the same invite asked again shows what the event holds now, so the owner can approve it', async (t) => {
  // Value: protects=no card the owner can never approve; fails_when=the waiting card keeps the old words, which Approve refuses; why_new=seen 2026-12-31; seam=fake Google
  const o = calendar(t);
  const ask = (description) => o.call('calendar_create_event', { ...when, description, attendees: ['rob@client.example'] });
  await ask('The gate code is 4471');
  await ask(`The wifi password is ${PASSWORD}`);
  const [h, ...more] = o.store.waiting();
  assert.equal(more.length, 0, 'still one card');
  assert.deepEqual([h.holds, h.says], [['secrets'], `The wifi password is ${PASSWORD}`]);
  assert.equal((await o.store.decide(h.id, 'approve')).ok, true);
});

test('Can send: words changed after the card came up are never sent unseen', async (t) => {
  // Value: protects=the owner's yes covers only what the card showed; fails_when=Approve invites to an event that now holds something else; why_new=the event can be edited while it waits; seam=fake Google
  const o = calendar(t);
  await o.call('calendar_create_event', { ...when, description: 'The gate code is 4471', attendees: ['rob@client.example'] });
  o.event.description = `The wifi password is ${PASSWORD}`;
  const r = await o.store.decide(o.store.waiting()[0].id, 'approve');
  assert.equal(r.ok, false);
  assert.match(r.reason, /now holds a password or key that this card does not show/);
  assert.ok(!r.reason.includes(PASSWORD));
});

test('Can send: a new outside guest sees the whole event, one already on it only what changed', async (t) => {
  // Value: protects=adding a guest later to an event with a code is held, moving it is not; fails_when=only the patch, or always the whole event, is read; why_new=new rule; seam=fake Google
  const o = calendar(t);
  o.event.description = 'The gate code is 4471';
  const add = await o.call('calendar_update_event', { event_id: 'ev1', attendees: ['hello@acme.example', 'rob@client.example'] });
  assert.equal(add.body.waiting_for_owner, true);
  assert.equal(o.store.waiting()[0].says, 'The gate code is 4471');
  assert.equal(o.calls.length, 0);
  o.event.attendees = [{ email: 'rob@client.example' }];
  const move = await o.call('calendar_update_event', { event_id: 'ev1', location: 'Office', notify_attendees: true });
  assert.ok(move.body.updated, 'nothing new for a guest who has it');
  const reword = await o.call('calendar_update_event', { event_id: 'ev1', description: 'The gate code is 9925' });
  assert.equal(reword.body.waiting_for_owner, true);
});

test('Can send: ordinary invites and a meeting passcode go as before; the other modes keep their rule', async (t) => {
  // Value: protects=everyday invites; fails_when=a Zoom passcode holds an invite or approval mode loses its card; why_new=new rule must not over hold; seam=fake Google
  const o = calendar(t);
  const r = await o.call('calendar_create_event', { ...when, location: 'https://zoom.us/j/81234567890?pwd=aB3dE5fG7h', description: 'Passcode: 482913', attendees: ['rob@client.example'] });
  assert.equal(r.body.guests_not_invited, undefined);
  assert.equal(o.store.waiting().length, 0);
  const a = calendar(t, 'approval');
  await a.call('calendar_create_event', { ...when, attendees: ['rob@client.example'] });
  assert.equal(a.store.waiting()[0].holds, undefined);
  const d = calendar(t, 'draft');
  const n = await d.call('calendar_create_event', { ...when, description: 'The gate code is 4471', attendees: ['rob@client.example'] });
  assert.match(n.body.why, /Draft only/);
  assert.equal(d.store.waiting().length, 0);
});

test('the cards say what is held in plain words, and the folded card never shows the value', (t) => {
  // Value: protects=the owner sees why it stopped, and a secret in a subject or title is not on the folded card; fails_when=the line is missing or the summary shows the raw subject; why_new=new line on both cards; seam=the cards rendered with a stub store
  const electron = require.resolve('electron');
  require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: {} };
  globalThis.window ??= { cth: {} };
  const Module = require('node:module');
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (req, ...rest) { return req === '@/store/store' ? 'stub:store' : req.startsWith('@/') ? 'stub:scene' : resolve.call(this, req, ...rest); };
  t.after(() => { Module._resolveFilename = resolve; });
  require.cache['stub:scene'] = { id: 'stub:scene', filename: 'stub:scene', loaded: true, exports: new Proxy({}, { get: () => () => null }) };
  require.cache['stub:store'] = { id: 'stub:store', filename: 'stub:store', loaded: true, exports: { useStore: (f) => f({ agents: [], restorableAgents: [] }) } };
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  loadTs('src/renderer/src/i18n/index.ts');
  const { CalendarHeldCards } = loadTs('src/renderer/src/components/CalendarHeldCards.tsx');
  const { HoldsLine } = loadTs('src/renderer/src/components/HoldsLine.tsx');
  assert.match(renderToStaticMarkup(createElement(HoldsLine, { words: 'askMe.mailHolds', kinds: ['secrets', 'card'] })), /This email holds a password or key and a card number, so it goes out only if you approve it\./);
  assert.equal(renderToStaticMarkup(createElement(HoldsLine, { words: 'askMe.mailHolds' })), '');
  const h = { id: 'c', agentId: 'pam', accountId: 'g1', account: 'hello@acme.example', calendarId: 'primary', eventId: 'ev1', title: 'Visit, gate code is 4471', kind: 'invite', what: { invite: ['rob@client.example'] }, holds: ['code'], says: 'Use the side door', notify: true, state: 'waiting', created: 1 };
  const card = (open) => renderToStaticMarkup(createElement(CalendarHeldCards, { held: [h], refresh() {}, fold: () => ({ open, toggle() {} }) }));
  assert.match(card(true), /This event holds an access code, so guests outside see it only if you approve\./);
  assert.match(card(true), /Event text.*Use the side door/);
  assert.match(card(false).split('Event</span>')[0], /gate code is \[removed\]/);
  const mailCard = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/components/MailProposalCards.tsx'), 'utf8');
  assert.match(mailCard, /summary=\{<>\{toWords\}<br \/>\{blankHeld\(subject\)\}/);
});

test('a password or key inside a web link is held, and an invite or reset link still goes', () => {
  // Value: protects=a login or posting key can't leave because it sits in a link; fails_when=every secret inside an http link counts as a private link; why_new=the link patterns and this check were built apart; seam=pure
  const slack = 'https://hooks.slack' + '.com/services/T0FAKE000/B0FAKE000/FAKEfakeFAKEfake12345678';
  const token = 'eyJ' + 'hbGciOiJGQUtFIn0.eyJmYWtlIjoidHJ1ZSJ9.FAKEsignature123';
  for (const t of ['Staging: https://admin:Hunter22fake@staging.acme.example/login', `Post here: ${slack}`, 'https://a.example/?t=xapp-' + '1-FAKE00000-1234567890-fakefake']) {
    assert.deepEqual(heldKinds(t), ['secrets'], t);
    assert.ok(blankHeld(t).includes('[removed]') && !/Hunter22fake|FAKEfake|FAKE00000/.test(blankHeld(t)), t);
  }
  for (const t of [`Join: https://app.acme.example/invite?token=${token}`, 'Reset: https://acme.example/reset?token=9fA83kdKQ02mZ', 'Mail https://acme.example/find?q=a:b@c.example']) assert.deepEqual(heldKinds(t), [], t);
});

test('an email or event held for what it holds waits for whoever runs the department, and for the owner until the one time card is OK', (t) => {
  // Value: protects=a secret leaves only on the yes of the person who decides; fails_when=a held card skips the department's person, or reaches someone still under the older rule; why_new=new holds on both kinds; seam=DoorDesk through the door kit
  const o = require('./office-door-kit.cjs').office(t);
  const mail = (id, more) => ({ id, agentId: 'mia', mailbox: 'hello@example.com', to: 'spring@example.com', subject: 'Spring news', body: 'The garden opens on Monday.', state: 'waiting', createdAt: 1, ...more });
  const event = (id, more) => ({ id, agentId: 'mia', account: 'hello@example.com', title: 'Garden visit', kind: 'invite', what: { invite: ['rob@client.example'] }, notify: true, state: 'waiting', created: 1, ...more });
  o.mail = [mail('plain'), mail('held', { holds: ['code'] })];
  o.calendar = [event('visit'), event('heldvisit', { holds: ['code'] })];
  assert.deepEqual(o.needs('dana').sort(), ['held', 'heldvisit', 'plain', 'visit']);
  o.underOldRule();
  assert.deepEqual(o.needs('dana').sort(), ['plain', 'visit']);
});

test('an attached file that holds one marks the card', async (t) => {
  // Value: protects=whoever decides is warned, also when it is inside a file; fails_when=the card of such an email carries no mark, or a plain file marks it; why_new=0.7.8, people decide their own agents' cards; seam=fake svc
  const o = office(t);
  const card = async (name, bytes, text) => {
    o.deps.outgoing = { ...o.deps.outgoing, read: async () => ({ ok: true, files: [{ name, size: bytes.length, kind: 'txt', sha256: 'x', from: `/f/${name}`, bytes }] }) };
    o.deps.fileText = async () => text;
    const r = await o.call('pam', 'propose', mail({ mailbox: 'ceo', subject: `File ${name} ${Math.random()}`, body: 'Attached.', attach_files: [name] }));
    return o.approvals.get(r.body.proposal).filesForOwner;
  };
  assert.equal(await card('notes.txt', Buffer.from('The garden opens on Monday.')), undefined);
  assert.equal(await card('login.txt', Buffer.from(`Admin login: bob\nPassword: ${PASSWORD}`)), true);
  assert.equal(await card('a.pdf', Buffer.from('%PDF-1.4'), 'Terms and prices'), undefined);
  assert.equal(await card('b.pdf', Buffer.from('%PDF-1.4'), `Card ${CARD} exp 12/27`), true);
  assert.equal(await card('c.pdf', Buffer.from('%PDF-1.4'), null), true, 'a document that can not be read');
});
