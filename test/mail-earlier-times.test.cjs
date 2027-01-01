'use strict';

/**
 * Find earlier times (owner, 2026-12-11): Michael limited Kenneth's demo
 * slots to the next week on his own, and the owner wanted the earliest free
 * time. An email that offers times is marked by the member when proposed,
 * and its card gets a Find earlier times button that asks for changes with a
 * fixed note: the first free times from now, even within two hours.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const { EARLIER_TIMES_NOTE } = loadTs('src/shared/mailProposals.ts');
const { handleMailRequest } = loadTs('src/main/mail.ts');
const { MailApprovals } = loadTs('src/main/mailApprovals.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const server = { host: 'h', port: 993, secure: true };
const cfg = {
  mailboxes: [{ id: 'hello', address: 'hello@x.com', provider: 'gmail', imap: server, smtp: server, status: 'connected', createdAt: 1, updatedAt: 1 }],
  agentCapabilities: { pam: { email: { enabled: true, mailboxes: ['hello'], send: false, sending: 'approval' } } }
};

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-earlier-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const messages = [];
  const approvals = new MailApprovals({
    path: path.join(dir, 'mail-proposals.json'),
    send: (m) => { messages.push(m); return true; },
    remember: () => {},
    toast: () => {},
    agentName: (id) => ({ pam: 'Pam', god: 'Michael' }[id] ?? id),
    godId: () => 'god',
    changed: () => {},
    now: () => 1_000_000
  });
  const svc = { send: async () => ({ sent: true, messageId: '<m1@x.com>' }) };
  const call = (op, body) => handleMailRequest(svc, { getConfig: () => cfg, proposals: approvals }, 'pam', op, body);
  return { approvals, call, messages };
}

const EMAIL = { mailbox: 'hello', to: 'dana@client.com', subject: 'Re: a demo', body: 'Would Mon 14 Dec at 10:00 AM work?' };

test('an email that offers times is marked on its card; one that does not, or says so loosely, is not', async (t) => {
  // Value: protects=only emails the member marks as offering times get the button; fails_when=propose drops offers_times or marks every email; why_new=owner 2026-12-11; seam=fake mail service
  const { approvals, call } = setup(t);
  const marked = await call('propose', { ...EMAIL, offers_times: true });
  assert.equal(marked.status, 200);
  assert.equal(approvals.get(marked.body.proposal).offersTimes, true);
  const plain = await call('propose', { ...EMAIL, to: 'lee@client.com' });
  assert.equal(approvals.get(plain.body.proposal).offersTimes, undefined);
  const loose = await call('propose', { ...EMAIL, to: 'kim@client.com', body: 'Here is the recording you asked for.', offers_times: 'yes' });
  assert.equal(approvals.get(loose.body.proposal).offersTimes, undefined, 'only true marks it');
});

test('Find earlier times asks the member for the first free times from now, and the email waits for a new version', async (t) => {
  // Value: protects=pressing the button sends the member the fixed note through Ask for changes, so the changed email comes back before it goes; fails_when=the note is lost or the card is approved instead; why_new=owner 2026-12-11; seam=fake mail service
  const { approvals, call, messages } = setup(t);
  const p = await call('propose', { ...EMAIL, offers_times: true });
  assert.deepEqual(approvals.decide(p.body.proposal, 'changes', { subject: EMAIL.subject, body: EMAIL.body }, EARLIER_TIMES_NOTE), { ok: true });
  assert.equal(approvals.get(p.body.proposal).state, 'changes');
  const told = messages.find((m) => m.to === 'pam');
  assert.ok(told, 'Pam is told');
  assert.ok(told.body.includes(EARLIER_TIMES_NOTE), 'with the note as written');
  assert.match(EARLIER_TIMES_NOTE, /first free times in the calendar starting now, even within the next two hours/);
  assert.match(EARLIER_TIMES_NOTE, /unless the other person gave a window that rules them out/);
  assert.match(EARLIER_TIMES_NOTE, /Ask the teammate who reads the calendar when that is not you, then propose the email again/);
  assert.doesNotMatch(EARLIER_TIMES_NOTE, /[–—]| - /);
});

test('the propose tool offers offers_times, and only a marked card shows Find earlier times', () => {
  // Value: protects=members can mark an email and the owner sees the button only on those cards, sending the fixed note; fails_when=the schema loses the field, the button shows on every card, or it sends the typed note; why_new=owner 2026-12-11; seam=tool list over stdio and a source pin; no_claim=layout
  const res = execFileSync(process.execPath, [path.resolve(__dirname, '../resources/md-mail-mcp.cjs')], { input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n', timeout: 5000 }).toString();
  const tools = Object.fromEntries(JSON.parse(res.split('\n')[0]).result.tools.map((x) => [x.name, x.inputSchema.properties]));
  assert.equal(tools.propose.offers_times.type, 'boolean');
  assert.match(tools.propose.offers_times.description, /Find earlier times/);
  const card = read('src/renderer/src/components/MailProposalCards.tsx');
  assert.match(card, /\{p\.offersTimes && !asking && \(\n\s*<button type="button" data-mail-earlier onClick=\{\(\) => void decide\('changes', EARLIER_TIMES_NOTE\)\} disabled=\{busy\}[^\n]*>\n\s*\{t\('askMe\.mailEarlierTimes'\)\}/);
  // The card's parts are one list in the column, in this order (open-wide-everywhere.md, D3).
  const partOf = (src, needle) => { const at = src.indexOf(needle); assert.ok(at > 0, needle); return Number([...src.slice(0, at).matchAll(/<CardPart n=\{(\d)\}>/g)].at(-1)[1]); };
  assert.equal(partOf(card, 'data-mail-earlier'), partOf(card, "t('askMe.mailBody')"), 'with the message');
  assert.ok(partOf(card, 'data-mail-earlier') < partOf(card, 'data-mail-promises'), 'under the message, beside the times');
  assert.match(card, /decision === 'changes' \|\| decision === 'decline' \? changeNote : undefined/, 'the note goes with changes, and with a decline as its reason (dont-send-reason.md)');
  const L = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).askMe;
  assert.equal(L.mailEarlierTimes, 'Find earlier times');
});
