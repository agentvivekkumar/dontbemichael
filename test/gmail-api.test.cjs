'use strict';

/**
 * Gmail mailboxes signed in with Google, through the Gmail API
 * (docs/designs/gmail-api.md): the same MailService behavior as an IMAP
 * mailbox, Gmail's own ids, search words that never run as commands, sends
 * that never go out twice, what each Google refusal means, and the record of
 * dealt with mail when a mailbox changes how it signs in. Gmail is
 * test/fake-gmail.cjs; no real Google is used.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { simpleParser } = require('mailparser');
const MailComposer = require('nodemailer/lib/mail-composer');
const loadTs = require('./load-ts.cjs');
const { fakeGmail } = require('./fake-gmail.cjs');

const mail = loadTs('src/main/mail.ts');
const api = loadTs('src/main/gmailApi.ts');
const boxes = loadTs('src/shared/mailboxes.ts');
const shared = loadTs('src/shared/google.ts');

const ADDRESS = 'sales@example.com';
const T0 = Date.UTC(2026, 0, 15, 12);
const build = (msg) => new Promise((resolve, reject) => new MailComposer(msg).compile().build((e, b) => (e ? reject(e) : resolve(b))));
const box = (id, address, extra = {}) => ({
  id, address, provider: 'gmail', imap: boxes.PROVIDER_PRESETS.gmail.imap, smtp: boxes.PROVIDER_PRESETS.gmail.smtp,
  auth: 'google', googleAccountId: `acct-${id}`, status: 'connected', createdAt: 1, updatedAt: 1, ...extra
});

/** The handled mail record in memory, with MailHandledStore's rules. */
function memoryStore(rows = []) {
  const s = {
    list: rows, broken: false,
    ready: () => true,
    handled: (_m, v) => { const gone = s.list.filter((r) => r.uidValidity !== v).length; s.list = s.list.filter((r) => r.uidValidity === v); return { uids: new Set(s.list.map((r) => r.uid)), restarted: gone > 0 }; },
    mark: (_m, v, uids, label) => { for (const uid of uids) s.list.push({ uidValidity: v, uid, label: label ?? null, at: Date.now() }); },
    prune: (_m, v, inbox) => { s.list = s.list.filter((r) => r.uidValidity !== v || inbox.has(r.uid)); },
    rows: () => s.list.map((r) => ({ ...r })),
    replace: (_m, next) => { if (s.broken) throw new Error('disk full'); s.list = next.map((r) => ({ ...r })); },
    forget: () => { s.list = []; }
  };
  return s;
}

function setup(t, { extra = {}, record = {}, handled } = {}) {
  const gmail = fakeGmail({ now: () => T0 });
  const a = gmail.account(ADDRESS, 'tok-1');
  const cfg = { mailboxes: [box('sales', ADDRESS, record)], google: [], agentCapabilities: {} };
  const marks = [];
  const waits = [];
  const forgot = [];
  const deps = {
    getConfig: () => cfg, getPassword: () => undefined, resolveMx: async () => [],
    getAccessToken: async () => ({ token: 'tok-1', expiresAt: Date.now() + 3600_000 }), forgetAccessToken: (id) => forgot.push(id),
    markStatus: (id, s, why) => marks.push([id, s, why]),
    createImap: () => { throw new Error('a signed in mailbox never opens IMAP'); }, createSmtp: () => { throw new Error('a signed in mailbox never opens SMTP'); },
    gmail: { fetchImpl: gmail.fetch, wait: async (ms) => { waits.push(ms); } },
    ...(handled ? { handled } : {}), ...extra
  };
  const svc = new mail.MailService(deps);
  t.after(() => svc.closeAll());
  return { gmail, a, cfg, svc, deps, marks, waits, forgot };
}
const uid = (m) => `g${m.id}`;

test('ids: a Gmail id is never read as an inbox number, and an id from before a change of sign in is refused', async (t) => {
  // Value: protects=a member never opens or files a different email than the one it found; fails_when=an all digit hex id reads as an IMAP number, or an old number is guessed at on Gmail
  assert.deepEqual(mail.parseMessageId('g1234567890123456'), { key: 'inbox', uid: 'g1234567890123456' });
  assert.deepEqual(mail.parseMessageId('archive:g18c5f3'), { key: 'archive', uid: 'g18c5f3' });
  assert.deepEqual(mail.parseMessageId('label:Jobs: 2026:g18c5f3'), { key: { label: 'Jobs: 2026' }, uid: 'g18c5f3' });
  assert.deepEqual(mail.parseMessageId('sent:12'), { key: 'sent', uid: '12' });
  for (const bad of ['gxyz', 'g', '18c5f3', 'trash:g18c5f3', 'g18c5f3,g18c5f4']) assert.throws(() => mail.parseMessageId(bad), /not a message id from search/, bad);
  assert.equal(api.uidFromImapId('1784842368253755392'), `g${(1784842368253755392n).toString(16)}`);
  assert.equal(api.uidFromImapId(undefined), null);

  const { gmail, a, svc } = setup(t);
  const m = gmail.put(a, { gmailId: '1234567890123456', subject: 'All digits' });
  assert.equal((await svc.search('sales', {})).messages[0].id, uid(m));
  assert.equal((await svc.read('sales', uid(m))).subject, 'All digits');
  const before = gmail.calls.length;
  for (const call of [() => svc.read('sales', '12'), () => svc.organize('sales', 'archive', [12]), () => svc.attachment('sales', 'archive:12', 1), () => svc.threadOf('sales', { mailbox: 'sales', id: '12' })]) {
    await assert.rejects(call(), (e) => e.kind === 'not-found' && /Search again/.test(e.message));
  }
  assert.equal(gmail.calls.length, before, 'Gmail is never asked about it');
});

test('search: newest first with Gmail\'s ids, folders kept apart, spam, trash and drafts never shown', async (t) => {
  const { gmail, a, svc } = setup(t);
  a.labels.set('Finance', 'Label_1');
  const old = gmail.put(a, { subject: 'Old', at: T0 - 3e6, labels: ['INBOX'] });
  const fresh = gmail.put(a, { subject: 'New', at: T0 });
  const filed = gmail.put(a, { subject: 'Filed', at: T0 - 1e6, labels: ['Label_1'] });
  gmail.put(a, { subject: 'Spam', labels: ['SPAM'] });
  gmail.put(a, { subject: 'Binned', labels: ['TRASH'] });
  gmail.put(a, { subject: 'My own words', labels: ['DRAFT'] });
  const inbox = await svc.search('sales', {});
  assert.deepEqual(inbox.messages.map((m) => [m.id, m.subject, m.unread]), [[uid(fresh), 'New', true], [uid(old), 'Old', false]]);
  assert.equal(inbox.messages[0].from, 'Ann <ann@customer.example>');
  assert.equal(inbox.messages[0].date, new Date(T0).toISOString());
  assert.deepEqual((await svc.search('sales', { folder: 'archive' })).messages.map((m) => m.id), [`archive:${uid(fresh)}`, `archive:${uid(filed)}`, `archive:${uid(old)}`]);
  assert.deepEqual((await svc.search('sales', { folder: 'finance' })).messages.map((m) => m.id), [`label:finance:${uid(filed)}`]);
  assert.deepEqual((await svc.search('sales', { unread: true })).messages.map((m) => m.subject), ['New']);
  assert.deepEqual((await svc.search('sales', { since: new Date(T0 - 1000).toISOString() })).messages.map((m) => m.subject), ['New']);
  await assert.rejects(svc.search('sales', { folder: '[Gmail]/Spam' }), (e) => e.kind === 'bad-request');
  const page = await svc.search('sales', { limit: 1, page: 1 });
  assert.deepEqual([page.total, page.more, page.messages[0].subject], [2, false, 'Old']);
});

test('search text is words, never commands (probed: Gmail runs operators inside quotes)', async (t) => {
  // Value: protects=words from a member or an outside email never open spam or change what a search means; fails_when=an operator, OR, brace, minus or quote reaches Gmail
  const { gmail, a, svc } = setup(t);
  const hit = gmail.put(a, { subject: 'The in:spam rule', body: 'don\'t miss no. 12-B, CAFÉ {today} OR never' });
  gmail.put(a, { subject: 'Other', body: 'nothing' });
  for (const text of ['in:spam', '"in:spam', 'don\'t miss', 'no. 12-B', 'café', '{today} OR never', '-in:spam']) {
    assert.deepEqual((await svc.search('sales', { text })).messages.map((m) => m.id), [uid(hit)], text);
  }
  assert.deepEqual((await svc.search('sales', { subject: 'subject:x OR in:spam' })).messages, []);
  assert.equal((await svc.search('sales', { from: 'ann@customer.example' })).messages.length, 2);
  assert.equal((await svc.search('sales', { from: 'Ann' })).messages.length, 2);
  assert.deepEqual((await svc.search('sales', { text: '!!' })).messages, [], 'nothing to look for finds nothing, not everything');
  // A Message-ID comes from outside mail too.
  assert.equal(api.gmailQuery({ header: { 'message-id': '<a@b> OR in:spam' } }), null);
  assert.equal(api.gmailQuery({ gmraw: 'rfc822msgid:<a@b>', draft: false }), 'rfc822msgid:a@b -in:drafts');
  assert.throws(() => api.gmailQuery({ larger: 5 }), /no "larger"/);
});

test('read: a small email whole, a big one by its text part, in any charset, and attachments byte for byte', async (t) => {
  const { gmail, a, svc } = setup(t);
  const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7) % 256));
  const msg = { from: 'Zoë <zoe@customer.example>', to: ADDRESS, cc: 'b@customer.example', subject: 'Prix à payer', text: 'Voilà.', attachments: [{ filename: 'plan.pdf', content: bytes }], messageId: '<small@customer.example>' };
  const small = gmail.put(a, { raw: await build(msg) });
  const got = await svc.read('sales', uid(small));
  assert.deepEqual([got.from, got.subject, got.text.trim(), got.messageId, got.attachments], ['"Zoë" <zoe@customer.example>', 'Prix à payer', 'Voilà.', '<small@customer.example>', [{ name: 'plan.pdf', size: 5000 }]]);
  const file = await svc.attachment('sales', uid(small), 1);
  assert.deepEqual([file.name, file.from, file.bytes.equals(bytes)], ['plan.pdf', 'zoe@customer.example', true]);
  await assert.rejects(svc.attachment('sales', uid(small), 2), /1 attachment; there is no number 2/);

  // Over 1 MB: the text part only. Gmail gives it as UTF-8 while the header
  // still says windows-1252, so decoding it again would garble it.
  const raw = Buffer.concat([
    Buffer.from(['From: <zoe@customer.example>', `To: ${ADDRESS}`, 'Subject: Big', 'Message-ID: <big@customer.example>', 'Content-Type: multipart/mixed; boundary="b1"', '',
      '--b1', 'Content-Type: text/plain; charset=windows-1252', '', ''].join('\r\n')),
    Buffer.from('Prix: 5 \u20ac', 'latin1').subarray(0, 8), Buffer.from([0x80]),
    Buffer.from(['', '--b1', 'Content-Type: application/pdf; name="big.pdf"', 'Content-Disposition: attachment; filename="big.pdf"', 'Content-Transfer-Encoding: base64', '', Buffer.alloc(1_200_000, 7).toString('base64'), '--b1--', ''].join('\r\n'))
  ]);
  const big = gmail.put(a, { raw });
  gmail.calls.length = 0;
  const read = await svc.read('sales', uid(big));
  assert.equal(read.text, 'Prix: 5 €');
  assert.deepEqual(read.attachments, [{ name: 'big.pdf', size: 1_200_000 }]);
  assert.ok(!gmail.calls.some((c) => c.path.includes('attachments') || c.query.get('format') === 'raw'), 'the attachment is not downloaded');
});

test('a draft or spam is never read, by an id from any folder', async (t) => {
  const { gmail, a, svc } = setup(t);
  const draft = gmail.put(a, { labels: ['DRAFT'] });
  const spam = gmail.put(a, { labels: ['SPAM'] });
  await assert.rejects(svc.read('sales', uid(draft)), /unsent draft/);
  await assert.rejects(svc.read('sales', `archive:${uid(draft)}`), /unsent draft/);
  await assert.rejects(svc.read('sales', uid(spam)), (e) => e.kind === 'not-found');
  await assert.rejects(svc.read('sales', 'g18c5f3ffffffffff'), (e) => e.kind === 'not-found');
});

test('a text part with only a name is body text, in the list and in the numbers of its attachments', async (t) => {
  // Value: protects=the file a member saves is the one it saw listed; fails_when=read and save number the attachments by different rules
  const { gmail, a, svc } = setup(t);
  const m = gmail.put(a, { raw: Buffer.from(['From: <zoe@customer.example>', `To: ${ADDRESS}`, 'Subject: Two', 'Message-ID: <two@customer.example>', 'Content-Type: multipart/mixed; boundary="b1"', '',
    '--b1', 'Content-Type: text/plain; name="notes.txt"', '', 'Notes.', '--b1', 'Content-Type: application/pdf; name="big.pdf"', 'Content-Transfer-Encoding: base64', '', 'cGRm', '--b1--', ''].join('\r\n')) });
  assert.deepEqual((await svc.read('sales', uid(m))).attachments.map((x) => x.name), ['big.pdf']);
  assert.equal((await svc.attachment('sales', uid(m), 1)).name, 'big.pdf');
});

test('an email whose date cannot be read shows when Gmail got it, not now', async (t) => {
  const { gmail, a, svc } = setup(t);
  gmail.put(a, { at: T0 - 5000, raw: Buffer.from(['From: <a@b.example>', 'Subject: Odd', 'Date: some time last week', '', 'x'].join('\r\n')) });
  assert.equal((await svc.search('sales', {})).messages[0].date, new Date(T0 - 5000).toISOString());
});

test('mail that turns to spam between the list and the reading is not shown', async (t) => {
  const { gmail, a, svc } = setup(t);
  const bad = gmail.put(a, { subject: 'Win a prize' });
  gmail.put(a, { subject: 'Real', at: T0 - 1 });
  gmail.after = (c) => { if (c.path === 'messages') bad.labels.add('SPAM'); };
  assert.deepEqual((await svc.search('sales', {})).messages.map((m) => m.subject), ['Real']);
});

test('a connection that retires lets a running draft finish, so it is not saved twice', async (t) => {
  // Value: protects=one draft in the owner's Drafts; fails_when=another call's sign out cuts off a draft Gmail already saved
  const { gmail, a, svc } = setup(t);
  gmail.put(a);
  let go; let saving;
  const held = new Promise((r) => { go = r; });
  const started = new Promise((r) => { saving = r; });
  gmail.after = async (c) => { if (c.path === 'drafts') { saving(); await held; } };
  const draft = svc.draft('sales', { to: 'ann@customer.example', subject: 'Plan', body: 'Text.' });
  await started;
  svc.boxes.get('sales').retireAt = Date.now() - 1;
  assert.equal((await svc.search('sales', {})).messages.length, 1);
  go();
  assert.equal((await draft).saved, true);
  assert.equal(a.drafts.size, 1);
});

test('filing: archive, label, junk and read change labels only, and an id still opens after it is archived', async (t) => {
  const { gmail, a, svc } = setup(t);
  const [one, two, three, four] = ['One', 'Two', 'Three', 'Four'].map((subject) => gmail.put(a, { subject }));
  const out = await svc.organize('sales', 'archive', [uid(one)]);
  assert.deepEqual([out.done, out.folder, out.about[0].subject], [[uid(one)], null, 'One']);
  assert.deepEqual([...one.labels], []);
  assert.equal((await svc.read('sales', uid(one))).subject, 'One');
  await svc.organize('sales', 'archive', [uid(two)], 'Finance');
  assert.deepEqual([...two.labels], [a.labels.get('Finance')]);
  await svc.organize('sales', 'mark_junk', [uid(three)]);
  assert.deepEqual([...three.labels], ['SPAM']);
  await svc.organize('sales', 'mark_read', [uid(four)]);
  assert.deepEqual([...four.labels], ['INBOX']);
  const again = await svc.organize('sales', 'archive', [uid(four), uid(one)], 'finance');
  assert.deepEqual([again.done, again.missing], [[uid(four)], [uid(one)]]);
  assert.equal(a.labels.size, 1, 'a label is found whatever its capitals, never made twice');
  await assert.rejects(svc.organize('sales', 'archive', [uid(one)]), /None of those messages are in the inbox/);
  assert.ok(!gmail.calls.some((c) => /trash|delete/i.test(c.path) || c.method === 'DELETE'), 'nothing is ever deleted');
});

test('the member tool\'s archive takes Gmail ids and refuses ids from other folders', async (t) => {
  const { gmail, a, svc, cfg } = setup(t);
  cfg.agentCapabilities = { ana: { email: { enabled: true, mailboxes: ['sales'], send: true } } };
  const m = gmail.put(a);
  const ask = ({ op, ...body }) => mail.handleMailRequest(svc, { getConfig: () => cfg }, 'ana', op, { mailbox: 'sales', ...body });
  const bad = await ask({ op: 'archive', ids: [`archive:${uid(m)}`] });
  assert.equal(bad.status, 400);
  const ok = await ask({ op: 'archive', ids: [uid(m), uid(m)] });
  assert.deepEqual([ok.status, ok.body.done], [200, [uid(m)]]);
  assert.equal(m.labels.has('INBOX'), false);
});

test('keep mail in the inbox: dealt with mail stays, labelled and read, and searches leave it out', async (t) => {
  const store = memoryStore();
  const { gmail, a, svc } = setup(t, { record: { keepInInbox: true }, handled: store });
  const done = gmail.put(a, { subject: 'Done' });
  gmail.put(a, { subject: 'New one', at: T0 - 1000 });
  await svc.organize('sales', 'archive', [uid(done)], 'Finance');
  assert.deepEqual([...done.labels].sort(), ['INBOX', a.labels.get('Finance')].sort());
  const seen = await svc.search('sales', {});
  assert.deepEqual([seen.messages.map((m) => m.subject), seen.handled_not_shown], [['New one'], 1]);
  done.labels.delete('INBOX'); // the owner moved it
  await svc.search('sales', {});
  assert.deepEqual(store.list, []);
});

test('a huge inbox: the search stops at 10,000, says at least, and drops no dealt with rows', async (t) => {
  // Value: protects=answered mail beyond the cap does not come back as new; fails_when=a list that stopped early prunes the record
  const store = memoryStore([{ uidValidity: 'gmail', uid: 'g1', label: null, at: 1 }]);
  const { gmail, svc } = setup(t, { record: { keepInInbox: true }, handled: store });
  let page = 0;
  gmail.before = (call) => {
    if (call.path !== 'messages') return undefined;
    page++;
    return new Response(JSON.stringify({ messages: Array.from({ length: 500 }, (_, i) => ({ id: (0x1000000 + page * 500 + i).toString(16) })), nextPageToken: String(page) }));
  };
  const out = await svc.search('sales', { limit: 1 });
  assert.equal(page, 20);
  assert.equal(out.total, 10_000);
  assert.match(out.total_note, /At least this many/);
  assert.equal(store.list.length, 1);
});

test('at most 5 messages are read at once, and a rate refusal waits and tries again', async (t) => {
  const { gmail, a, svc, waits } = setup(t);
  for (let i = 0; i < 23; i++) gmail.put(a, { subject: `Mail ${i}`, at: T0 - i });
  let refused = 0;
  gmail.before = (c) => (/^messages\/\w+/.test(c.path) && refused < 2 ? (refused++, gmail.refuse(...(refused === 1 ? [429, 'rateLimitExceeded'] : [403, 'userRateLimitExceeded']))) : undefined);
  const out = await svc.search('sales', { limit: 50 });
  assert.equal(out.messages.length, 23);
  assert.ok(gmail.most <= 5, `${gmail.most} at once`);
  assert.deepEqual(waits, [1000, 1000]);
});

test('paging through a big inbox stays under what Google allows an account in a minute, and a send does not wait', async (t) => {
  // Value: protects=a member reading a whole inbox is not refused (live check, 2026-12-23); fails_when=reads are not paced, each client has its own pace, or a send waits behind them
  let clock = T0;
  const { gmail, a, svc } = setup(t, { extra: {} });
  svc.deps.gmail.now = () => clock;
  svc.deps.gmail.wait = async (ms) => { const until = clock + ms; await new Promise((r) => setImmediate(r)); clock = Math.max(clock, until); };
  for (let i = 0; i < 600; i++) gmail.put(a, { subject: `Mail ${i}`, at: T0 - i });
  const spent = [];
  let refused = 0;
  gmail.before = (c) => {
    spent.push([clock, /^messages\/\w+/.test(c.path) ? 20 : isSend(c) ? 100 : 5]);
    if (spent.reduce((n, [at, u]) => n + (at > clock - 60_000 ? u : 0), 0) > 6000) { refused++; return gmail.refuse(403, 'userRateLimitExceeded'); }
  };
  for (let page = 0; page < 12; page++) assert.equal((await svc.search('sales', { limit: 50, page })).messages.length, 50);
  assert.equal(refused, 0);
  assert.ok(clock - T0 < 12 * 20_000, `${(clock - T0) / 1000} seconds for 12 pages`);
  const before = clock;
  assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true);
  assert.ok(clock - before < 5000, `a send waited ${clock - before} ms`);
});

test('what each Google refusal means, and which one needs the owner', async (t) => {
  // Value: protects=the owner is asked to act only when acting helps; fails_when=an outage or our own project's problem marks the mailbox, or an admin block says "sign in again"
  const say = console.error; console.error = () => {};
  t.after(() => { console.error = say; });
  const cases = [
    [[401, 'authError'], 'auth', mail.GOOGLE_MAIL_REFUSED, true],
    [[403, 'insufficientPermissions'], 'auth', mail.GMAIL_NOT_GIVEN, true],
    [[403, 'domainPolicy'], 'provider-blocked', mail.GMAIL_ADMIN_OFF, true],
    [[400, 'failedPrecondition', 'Mail service not enabled'], 'provider-blocked', 'This Google account has no Gmail mailbox.', true],
    [[403, 'accessNotConfigured'], 'unsupported', /Signing in again does not help/, false],
    [[429, 'rateLimitExceeded'], 'network', /slow down/, false],
    [[503, 'backendError'], 'network', /Couldn't reach Gmail/, false]
  ];
  for (const [answer, kind, words, marked] of cases) {
    const { gmail, svc, marks } = setup(t);
    gmail.before = () => gmail.refuse(...answer);
    await assert.rejects(svc.search('sales', {}), (e) => { assert.equal(e.kind, kind, answer[1]); assert.match(e.message, words instanceof RegExp ? words : new RegExp(words.replace(/[.?]/g, '\\$&'))); return true; });
    assert.equal(marks.some((m) => m[1] === 'needs-attention'), marked, answer[1]);
  }
});

test('a token refused in the middle of a call gets one fresh try, and the mailbox is not marked', async (t) => {
  let n = 0;
  const { gmail, a, svc, marks, forgot } = setup(t, { extra: { getAccessToken: async () => ({ token: ++n === 1 ? 'tok-1' : 'tok-2', expiresAt: Date.now() + 3600_000 }) } });
  gmail.put(a, { subject: 'Still here' });
  await svc.search('sales', {});
  const second = gmail.account(ADDRESS, 'tok-2');
  second.messages = a.messages;
  gmail.before = (c) => (c.token === 'tok-1' ? gmail.refuse(401, 'authError') : undefined);
  assert.equal((await svc.search('sales', { text: 'here' })).messages.length, 1);
  assert.deepEqual(forgot, ['sales']);
  assert.equal(marks.some((m) => m[1] === 'needs-attention'), false);
});

test('the wrong account behind a token is refused, never read', async (t) => {
  const { gmail, svc } = setup(t);
  gmail.account('someone@else.example', 'tok-1');
  await assert.rejects(svc.search('sales', {}), (e) => e.kind === 'auth');
  assert.deepEqual(gmail.calls.map((c) => c.path).filter((p) => p !== 'profile'), []);
});

test('drafts and replies join their conversation, and the ids given back are Gmail\'s own', async (t) => {
  const { gmail, a, svc } = setup(t);
  const asked = gmail.put(a, { subject: 'A quote?', id: '<q1@customer.example>' });
  const kept = await svc.draft('sales', { to: 'ann@customer.example', subject: 'Re: A quote?', body: 'Draft.', replyTo: { mailbox: 'sales', id: uid(asked) } });
  const [draft] = [...a.drafts.values()];
  assert.equal(draft.threadId, asked.threadId);
  assert.equal(kept.messageId, gmail.header(draft, 'message-id'));

  const out = await svc.send('ana', 'sales', { to: 'ann@customer.example', subject: 'Re: A quote?', body: 'Yes.', replyTo: { mailbox: 'sales', id: uid(asked) } });
  const [{ message }] = gmail.sent;
  assert.equal(message.threadId, asked.threadId);
  assert.equal(gmail.header(message, 'in-reply-to'), '<q1@customer.example>');
  assert.equal(out.messageId, gmail.header(message, 'message-id'), 'the id the customer\'s answer will name');
  assert.match(out.messageId, /@mail\.gmail\.com>$/);
  assert.match(gmail.header(message, api.SEND_TAG_HEADER), /^[0-9a-f]{32}$/);
  assert.equal(a.drafts.size, 1, 'only the saved draft is left');

  // The customer's answer is found through the conversation, for the card.
  gmail.put(a, { subject: 'Re: A quote?', id: '<q2@customer.example>', at: T0 + 5000, threadId: asked.threadId, headers: [`References: <q1@customer.example> ${out.messageId}`] });
  const last = await svc.lastFromThem('sales', { messageId: out.messageId }, { people: ['ann@customer.example'], subject: 'Re: A quote?' });
  assert.equal(last.theirs?.messageId, '<q2@customer.example>');
  const answered = await svc.replyMessages('sales', { messageId: '<q1@customer.example>' });
  assert.deepEqual(answered.messages.length, 2);
});

test('a forward carries the email, and one with big files goes up as an upload', async (t) => {
  const { gmail, a, svc } = setup(t);
  const m = gmail.put(a, { subject: 'Plans' });
  const content = Buffer.alloc(4 * 1024 * 1024, 9);
  await svc.send('ana', 'sales', { to: 'bo@customer.example', subject: 'Fwd: Plans', body: 'See below.', forward: { mailbox: 'sales', id: uid(m) }, files: [{ filename: 'big.bin', content, contentType: 'application/octet-stream' }] });
  assert.equal(gmail.calls.find((c) => c.path === 'drafts' && c.method === 'POST').upload, true);
  const sent = await simpleParser(gmail.sent[0].message.raw);
  assert.match(gmail.sent[0].message.raw.toString('latin1'), /filename=forwarded-message\.eml[\s\S]*Subject: Plans/);
  assert.ok(sent.attachments[0].content.equals(content));
});

test('the owner\'s email tab opens an email by its Message-ID, wherever it was filed', async (t) => {
  const { gmail, a, svc } = setup(t);
  gmail.put(a, { subject: 'Filed long ago', id: '<old@customer.example>', labels: [] });
  const got = await svc.original('sales', '<old@customer.example>');
  assert.deepEqual([got.subject, got.fromAddress, got.mailboxAddress], ['Filed long ago', 'ann@customer.example', ADDRESS]);
  await assert.rejects(svc.original('sales', '<gone@customer.example>'), (e) => e.kind === 'not-found' && e.message === 'message');
  assert.ok(gmail.calls.every((c) => c.method === 'GET'), 'opening changes nothing');
});

// ── Send once ─────────────────────────────────────────────────────────────

const EMAIL = { to: 'ann@customer.example', subject: 'Offer', body: 'Here it is.' };
const journal = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-gmail-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'journal.json');
};
const isSend = (c) => c.path === 'drafts/send';
const isMake = (c) => c.path === 'drafts' && c.method === 'POST';

test('send: a draft first, recorded before it goes, and a repeat sends nothing new', async (t) => {
  const file = journal(t);
  const { gmail, a, svc } = setup(t, { extra: { journalPath: file } });
  let atMake; let atSend;
  gmail.before = (c) => {
    if (isMake(c)) atMake = Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))[0];
    if (isSend(c)) atSend = Object.values(JSON.parse(fs.readFileSync(file, 'utf8')))[0];
  };
  const out = await svc.send('ana', 'sales', EMAIL);
  assert.ok(atMake.gmail.tag && !atMake.gmail.draftId);
  assert.ok(atSend.pending && atSend.gmail.draftId && atSend.gmail.threadId);
  assert.deepEqual(await svc.send('ana', 'sales', EMAIL), { ...out, repeated: true });
  assert.equal(gmail.sent.length, 1);
  assert.equal(a.drafts.size, 0);
});

test('send: the answer is lost after Gmail sent it, so the same draft is tried, found sent, and one email goes out', async (t) => {
  // Value: protects=a customer never gets an email twice, and a sent one is never called not sent; fails_when=a lost answer makes a new draft, or a 404 is read as a failure
  const { gmail, svc } = setup(t);
  let lost = 0;
  gmail.after = (c) => { if (isSend(c) && !lost++) throw gmail.drop(); };
  const out = await svc.send('ana', 'sales', EMAIL);
  assert.equal(out.sent, true);
  assert.equal(out.messageId, gmail.header(gmail.sent[0].message, 'message-id'));
  assert.deepEqual([gmail.sent.length, gmail.calls.filter(isMake).length, gmail.calls.filter(isSend).length], [1, 1, 2]);
});

test('send: the answer never comes and Gmail did nothing, so the draft is taken back before it says Not sent', async (t) => {
  const { gmail, a, svc } = setup(t);
  gmail.before = (c) => { if (isSend(c)) throw gmail.drop(); };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.kind === 'network' && e.uncertain === false && /^Not sent\./.test(e.message));
  assert.deepEqual([gmail.sent.length, a.drafts.size], [0, 0]);
  gmail.before = null;
  assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true);
  assert.deepEqual([gmail.sent.length, a.drafts.size], [1, 0]);
});

test('send: the answer is lost, then a try is refused; the email that went out is still called sent', async (t) => {
  // Value: protects=a customer never gets an email twice; fails_when=the last try's refusal hides that an earlier one may have sent it, so the member hears Not sent and sends again
  for (const refusal of [[429, 'rateLimitExceeded'], [403, 'userRateLimitExceeded'], [401, 'authError'], [400, 'invalidArgument']]) {
    const { gmail, svc } = setup(t);
    let n = 0;
    gmail.before = (c) => (isSend(c) && ++n > 1 ? gmail.refuse(...refusal) : undefined);
    gmail.after = (c) => { if (isSend(c)) throw gmail.drop(); };
    assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true, refusal[1]);
    assert.equal((await svc.send('ana', 'sales', EMAIL)).repeated, true, refusal[1]);
    assert.equal(gmail.sent.length, 1, refusal[1]);
  }
});

test('send: Gmail finishes a send the app gave up on; it is found while the draft is taken back', async (t) => {
  // Value: protects=an email written again in other words does not follow one that went out; fails_when=a draft that is still there is taken as proof that nothing will go out
  const { gmail, a, svc } = setup(t);
  gmail.before = async (c) => {
    if (isSend(c)) throw gmail.drop();
    if (c.method !== 'DELETE') return;
    gmail.before = null;
    await gmail.fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts/send', { method: 'POST', headers: { authorization: 'Bearer tok-1' }, body: JSON.stringify({ id: [...a.drafts.keys()][0] }) });
  };
  const out = await svc.send('ana', 'sales', EMAIL);
  assert.deepEqual([out.sent, gmail.sent.length], [true, 1]);
});

test('send: a draft that is gone when it is taken back proves nothing, so it may have gone out', async (t) => {
  // Value: protects=the member is never told Not sent on a guess; fails_when=Gmail's no such draft is read as taken back
  const { gmail, a, svc } = setup(t);
  gmail.before = (c) => { if (isSend(c)) throw gmail.drop(); if (c.method === 'DELETE') a.drafts.clear(); };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.uncertain === true && /may already have gone out/.test(e.message));
});

test('send: nobody can tell whether it went out while the draft can be neither checked nor taken back', async (t) => {
  const { gmail, a, svc } = setup(t);
  gmail.before = (c) => { if (isSend(c) || c.method === 'DELETE') throw gmail.drop(); };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.uncertain === true);
  gmail.before = null;
  assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true);
  assert.deepEqual([gmail.sent.length, a.drafts.size, gmail.calls.filter(isMake).length], [1, 0, 1]);
});

test('send: the line stays down, so it may have gone out; the next try finds it in its conversation', async (t) => {
  const { gmail, svc } = setup(t);
  let down = false;
  gmail.before = () => { if (down) throw gmail.drop('ENOTFOUND'); };
  gmail.after = (c) => { if (isSend(c)) { down = true; throw gmail.drop(); } };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.uncertain === true && /may already have gone out/.test(e.message));
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.kind === 'network' && /^Not sent/.test(e.message));
  down = false;
  const out = await svc.send('ana', 'sales', EMAIL);
  assert.equal(out.repeated, undefined, 'recorded once by this caller');
  assert.equal(gmail.sent.length, 1);
});

test('send: the owner deletes the draft in between, so nobody can say; it is never sent again', async (t) => {
  const { gmail, a, svc } = setup(t);
  gmail.before = (c) => { if (isSend(c)) { a.drafts.clear(); throw gmail.drop(); } };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.uncertain === true);
  gmail.before = null;
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.kind === 'refused' && e.interrupted === true && /may already have gone out/.test(e.message));
  assert.equal(gmail.sent.length, 0);
  assert.equal(gmail.calls.filter(isMake).length, 1);
});

test('send: the app stops midway; after the restart the email is found sent, or its own draft is sent', async (t) => {
  for (const went of [true, false]) {
    const file = journal(t);
    const first = setup(t, { extra: { journalPath: file } });
    let stopped;
    const stop = new Promise((r) => { stopped = r; });
    first.gmail[went ? 'after' : 'before'] = (c) => (isSend(c) ? (stopped(), new Promise(() => {})) : undefined);
    void first.svc.send('ana', 'sales', EMAIL).catch(() => {});
    await stop;
    first.gmail.before = first.gmail.after = null;
    const restarted = new mail.MailService({ ...first.deps, journalPath: file });
    t.after(() => restarted.closeAll());
    assert.equal(first.gmail.sent.length, went ? 1 : 0, 'nothing is sent by itself');
    assert.equal((await restarted.send('ana', 'sales', EMAIL)).sent, true);
    assert.equal(first.gmail.sent.length, 1);
    assert.equal(first.gmail.calls.filter(isMake).length, 1);
  }
});

test('send: a draft whose answer was lost is found by its header and used, not made twice', async (t) => {
  const { gmail, a, svc } = setup(t);
  let lost = 0;
  gmail.after = (c) => { if (isMake(c) && !lost++) throw gmail.drop(); };
  await assert.rejects(svc.send('ana', 'sales', EMAIL), (e) => e.uncertain === false && /^Not sent\./.test(e.message));
  const own = gmail.put(a, { labels: ['DRAFT'], subject: 'The owner\'s own draft' });
  a.drafts.set('r-own', own); // newer, so it is listed first
  assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true);
  assert.deepEqual([gmail.sent.map((x) => x.subject), [...a.drafts.keys()], gmail.calls.filter(isMake).length], [['Offer'], ['r-own'], 1]);
});

test('send: an earlier email in the same conversation is never taken for this one', async (t) => {
  const { gmail, a, svc } = setup(t);
  const asked = gmail.put(a, { subject: 'A quote?', id: '<q1@customer.example>' });
  const reply = { ...EMAIL, subject: 'Re: A quote?', replyTo: { mailbox: 'sales', id: uid(asked) } };
  await svc.send('ana', 'sales', reply);
  gmail.before = (c) => { if (isSend(c)) throw gmail.drop(); };
  await assert.rejects(svc.send('ana', 'sales', { ...reply, body: 'A second answer.' }), /^MailError: Not sent\.|Not sent\./);
  assert.equal(gmail.sent.length, 1);
});

test('send: refused by Gmail or stopped by the owner leaves no draft and may be sent later', async (t) => {
  const { gmail, a, svc, marks } = setup(t);
  gmail.before = (c) => (isSend(c) ? gmail.refuse(400, 'invalidArgument', 'Recipient address required') : undefined);
  await assert.rejects(svc.send('ana', 'sales', EMAIL), /^MailError: Not sent\.|Not sent\. Gmail returned an error/);
  assert.equal(a.drafts.size, 0);
  gmail.before = null;
  let asked = 0;
  await assert.rejects(svc.send('ana', 'sales', EMAIL, () => (++asked === 2 ? 'The owner withdrew it.' : null)), /Not sent\. The owner withdrew it\./);
  assert.deepEqual([gmail.sent.length, a.drafts.size, asked], [0, 0, 2]);
  assert.equal((await svc.send('ana', 'sales', EMAIL)).sent, true);
  assert.equal(marks.some((m) => m[1] === 'needs-attention'), false);
});

test('send: nothing goes out when it cannot be recorded first', async (t) => {
  const { gmail, svc } = setup(t, { extra: { journalPath: path.join(os.tmpdir(), 'md-no-such-folder', 'x', 'journal.json') } });
  await assert.rejects(svc.send('ana', 'sales', EMAIL), /could not record this send/);
  assert.equal(gmail.calls.filter(isMake).length, 0);
});

test('two overlapping sends of one email go out once', async (t) => {
  const { gmail, svc } = setup(t);
  const [x, y] = await Promise.all([svc.send('ana', 'sales', EMAIL), svc.send('ana', 'sales', EMAIL)]);
  assert.equal(gmail.sent.length, 1);
  assert.equal(x.messageId, y.messageId);
});

// ── Changing how a mailbox signs in ───────────────────────────────────────

/** The same mailbox over IMAP: numbers, each with its Gmail id. */
function imapOf(list, { validity = 7n, fail, noIds } = {}) {
  return () => Object.assign(new EventEmitter(), {
    usable: true, mailbox: { uidValidity: validity },
    async connect() { if (fail) throw fail; },
    async logout() {}, close() {},
    async list() { return [{ path: 'INBOX' }, { path: '[Gmail]/All Mail', specialUse: '\\All' }]; },
    async getMailboxLock() { return { release() {} }; },
    async search() { return list.map((x) => x[0]); },
    async *fetch(range) { for (const [n, m] of list) if (range === '1:*' || range.includes(n)) yield { uid: n, flags: new Set(), envelope: { subject: `n${n}` }, ...(noIds ? {} : { emailId: BigInt(`0x${m.id}`).toString() }) }; }
  });
}
const REFUSED = Object.assign(new Error('Invalid credentials'), { authenticationFailed: true });
const SCOPE = `openid email ${shared.GMAIL_SCOPE}`;

/** A mailbox on an app password that keeps mail, with one of two emails dealt with. */
function switching(t, imapOpts, store = memoryStore()) {
  const s = setup(t, { record: { auth: undefined, googleAccountId: undefined, keepInInbox: true, keptMailBefore: true }, handled: store });
  const done = s.gmail.put(s.a, { subject: 'Done', labels: ['INBOX'], at: T0 - 5000 });
  const fresh = s.gmail.put(s.a, { subject: 'Fresh', at: T0 });
  store.list = [{ uidValidity: '7', uid: 41, label: 'Finance', at: T0 - 1000 }, { uidValidity: '7', uid: 12, label: null, at: T0 - 9000 }];
  const secrets = new Map([['mail:sales', 'app-pass']]);
  const svc = new mail.MailService({ ...s.deps, getPassword: (id) => secrets.get(`mail:${id}`), createImap: imapOf([[41, done], [42, fresh]], imapOpts), createSmtp: () => ({ async verify() {}, close() {} }) });
  t.after(() => svc.closeAll());
  const admin = {
    getConfig: () => s.cfg, saveConfig: (p) => Object.assign(s.cfg, p),
    setSecret: (r, v) => { secrets.set(r, v); return { ok: true }; }, deleteSecret: (r) => { secrets.delete(r); return true; }
  };
  const signIn = () => mail.saveGmailSignIn(svc, admin, { saveAccount: (email) => { s.accounts++; return { ok: true, account: { id: 'acct-sales', email } }; } }, boxes.PROVIDER_PRESETS,
    { id: 'sales', provider: 'gmail', address: ADDRESS }, { email: ADDRESS, refreshToken: 'rt', accessToken: 'tok-1', expiresIn: 3600, scope: SCOPE });
  return Object.assign(s, { svc, admin, secrets, store, done, fresh, signIn, accounts: 0 });
}

test('switch to Google: mail already dealt with is carried over by Gmail\'s id, and back again', async (t) => {
  // Value: protects=answered mail never comes back as new work when the owner changes the sign in; fails_when=the rows keep IMAP numbers and the first search drops them
  const s = switching(t);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.id), ['42']);
  s.store.list.push({ uidValidity: '7', uid: 12, label: null, at: T0 - 9000 });
  const res = await s.signIn();
  assert.equal(res.ok, true);
  assert.equal(s.secrets.has('mail:sales'), false);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.id), [uid(s.fresh)]);
  assert.deepEqual(s.store.list, [{ uidValidity: 'gmail', uid: uid(s.done), label: 'Finance', at: T0 - 1000 }]);

  const back = await mail.saveMailbox(s.svc, s.admin, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: ADDRESS, password: 'new-pass' });
  assert.equal(back.ok, true);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.id), ['42']);
  assert.deepEqual(s.store.list, [{ uidValidity: '7', uid: 41, label: 'Finance', at: T0 - 1000 }]);
});

test('switch with an app password that stopped working: read mail up to the last one dealt with counts as dealt with', async (t) => {
  const s = switching(t, { fail: REFUSED });
  s.gmail.put(s.a, { subject: 'Read after', labels: ['INBOX'], at: T0 + 60_000 });
  assert.equal((await s.signIn()).ok, true);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.subject), ['Read after', 'Fresh']);
  assert.deepEqual(s.store.list.map((r) => r.uid), [uid(s.done)]);
});

test('switch refused, and the old login kept, when the record cannot be carried over', async (t) => {
  const broken = memoryStore();
  broken.broken = true;
  for (const [why, opts, store] of [['server out of reach', { fail: Object.assign(new Error('x'), { code: 'ETIMEDOUT' }) }], ['no Gmail ids', { noIds: true }], ['disk full', {}, broken]]) {
    const s = switching(t, opts, store);
    const before = JSON.stringify(s.store.list);
    const res = await s.signIn();
    assert.deepEqual([res.ok, res.reason], [false, mail.HANDLED_NOT_CARRIED], why);
    assert.equal(s.secrets.get('mail:sales'), 'app-pass', why);
    assert.equal(s.cfg.mailboxes[0].auth, undefined, why);
    assert.equal(JSON.stringify(s.store.list), before, why);
    assert.equal(s.accounts, 0, `${why}: the Google account is not kept either`);
  }
});

test('mail filed while the switch reads the inbox is not lost', async (t) => {
  const s = switching(t);
  const read = s.store.rows;
  let n = 0;
  s.store.rows = () => (++n === 2 ? [...read(), { uidValidity: '7', uid: 42, label: null, at: T0 }] : read());
  assert.equal((await s.signIn()).reason, mail.HANDLED_NOT_CARRIED);
  assert.equal(s.secrets.get('mail:sales'), 'app-pass');
  assert.equal(s.accounts, 0);
});

test('a change of sign in whose settings cannot be saved loses no answered mail, either way', async (t) => {
  // Value: protects=answered mail against a full disk or a crash between the record and the settings; fails_when=the old login's rows are gone before the new login is saved
  const s = switching(t);
  const save = s.admin.saveConfig;
  const broken = () => { throw new Error('disk full'); };
  s.admin.saveConfig = broken;
  await assert.rejects(s.signIn(), /disk full/);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.id), ['42']);
  s.admin.saveConfig = save;
  assert.equal((await s.signIn()).ok, true);
  s.admin.saveConfig = broken;
  await assert.rejects(mail.saveMailbox(s.svc, s.admin, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: ADDRESS, password: 'new-pass' }), /disk full/);
  assert.equal(s.secrets.has('mail:sales'), false);
  assert.deepEqual((await s.svc.search('sales', {})).messages.map((m) => m.id), [uid(s.fresh)]);
});

test('a call still waiting for a Google token when the owner goes back to an app password uses the app password', async (t) => {
  // Value: protects=the carried record; fails_when=the late token opens Gmail again, whose first search drops the rows under inbox numbers
  const s = switching(t);
  assert.equal((await s.signIn()).ok, true);
  const real = s.svc.deps.getAccessToken;
  let go; let waiting;
  const started = new Promise((r) => { waiting = r; });
  s.svc.deps.getAccessToken = async (...x) => { waiting(); await new Promise((r) => { go = r; }); return real(...x); };
  const running = s.svc.search('sales', {});
  await started;
  assert.equal((await mail.saveMailbox(s.svc, s.admin, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: ADDRESS, password: 'new-pass' })).ok, true);
  go();
  assert.deepEqual((await running).messages.map((m) => m.id), ['42']);
  assert.ok(s.store.list.some((r) => r.uidValidity === '7' && r.uid === 41));
});

test('after a change of sign in, a later page is searched again, not taken from the old login', async (t) => {
  const s = switching(t);
  await s.svc.search('sales', { limit: 1, includeHandled: true });
  assert.equal((await s.signIn()).ok, true);
  assert.deepEqual((await s.svc.search('sales', { limit: 1, page: 1, includeHandled: true })).messages.map((m) => m.id), [uid(s.done)]);
});

test('filing or tidying that began on the old login never writes to the record after the switch', async (t) => {
  // Value: protects=the carried record against a call the switch overtook; fails_when=a row is marked under the old login's ids, or the new rows are pruned by the old login's list
  for (const what of ['archive', 'prune']) {
    const s = switching(t);
    let go; let waiting;
    const held = new Promise((r) => { go = r; });
    const started = new Promise((r) => { waiting = r; });
    const make = s.svc.createImap;
    let first = true;
    s.svc.createImap = (server, user, pass) => {
      const c = make(server, user, pass);
      if (typeof pass !== 'string' || !first) return c;
      first = false;
      const { search } = c;
      let n = 0;
      Object.assign(c, { async messageFlagsAdd() {}, async messageMove() {}, search: async (q) => {
        if (what === 'archive' || ++n === 2) { waiting(); await held; }
        return q.uid ? [Number(q.uid)] : search();
      } });
      return c;
    };
    const writes = [];
    for (const k of ['mark', 'prune']) { const f = s.store[k]; s.store[k] = (m, v, ...x) => { writes.push([k, v]); return f(m, v, ...x); }; }
    const running = (what === 'archive' ? s.svc.organize('sales', 'archive', [42]) : s.svc.search('sales', { text: 'fresh' })).catch((e) => e);
    await started;
    assert.equal((await s.signIn()).ok, true);
    go();
    await running;
    assert.deepEqual(writes.filter(([, v]) => v === '7'), [], what);
  }
});

test('a search still running on the old login cannot drop the rows the switch wrote', async (t) => {
  // Value: protects=the carried record against a call that began before the switch; fails_when=handled() is asked with the old login's UIDVALIDITY after the switch
  const s = switching(t);
  let go; let waiting;
  const held = new Promise((r) => { go = r; });
  const started = new Promise((r) => { waiting = r; });
  let first = true;
  const make = s.svc.createImap;
  s.svc.createImap = (server, user, pass) => {
    const c = make(server, user, pass);
    if (typeof pass === 'string' && first) { first = false; const real = c.search; c.search = async (...x) => { waiting(); await held; return real(...x); }; }
    return c;
  };
  const running = s.svc.search('sales', {});
  await started;
  assert.equal((await s.signIn()).ok, true);
  go();
  assert.deepEqual((await running).messages.map((m) => m.id), [uid(s.fresh)]);
  assert.deepEqual(s.store.list.map((r) => r.uid), [uid(s.done)]);
});

test('GS-R1: two Gmail accounts, two members, nothing crosses over', async (t) => {
  // Value: protects=owner requirement GS-R1; fails_when=a mailbox reads or sends with another's token
  const gmail = fakeGmail({ now: () => T0 });
  const cfg = { mailboxes: [box('sales', ADDRESS), box('support', 'support@example.com')], google: [], agentCapabilities: {
    ana: { email: { enabled: true, mailboxes: ['sales'], send: true } }, ben: { email: { enabled: true, mailboxes: ['support'], send: true } } } };
  for (const m of cfg.mailboxes) gmail.put(gmail.account(m.address, `tok-${m.id}`), { subject: `For ${m.id}` });
  const svc = new mail.MailService({ getConfig: () => cfg, getPassword: () => undefined, markStatus() {}, getAccessToken: async (id) => ({ token: `tok-${id}`, expiresAt: Date.now() + 3600_000 }), gmail: { fetchImpl: gmail.fetch, wait: async () => {} } });
  t.after(() => svc.closeAll());
  const ask = (agent, { op, ...body }) => mail.handleMailRequest(svc, { getConfig: () => cfg }, agent, op, body);
  const [ana, ben] = await Promise.all([ask('ana', { op: 'search', mailbox: 'sales' }), ask('ben', { op: 'search', mailbox: 'support' })]);
  assert.deepEqual([ana.body.messages.map((m) => m.subject), ben.body.messages.map((m) => m.subject)], [['For sales'], ['For support']]);
  assert.equal((await ask('ana', { op: 'search', mailbox: 'support' })).status, 403);
  await Promise.all([svc.send('ana', 'sales', EMAIL), svc.send('ben', 'support', EMAIL)]);
  assert.deepEqual(gmail.sent.map((s) => s.from).sort(), [ADDRESS, 'support@example.com']);
});
