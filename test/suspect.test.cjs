'use strict';

/**
 * Asks about someone the team suspects, and changes to where money goes
 * (docs/designs/suspected-scam-cards.md; owner, 2026-12-22). Names are made up;
 * the wording follows real asks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const S = loadTs('src/shared/suspect.ts');
const R = loadTs('src/shared/ownerRequests.ts');

const RECORD = 'https://app.hubspot.com/contacts/1/record/0-1/271861355305';
const suspect = { who: 'Sam Porter, billing@nortthwind.example', why: ['The address copies Northwind with an extra letter'], said: 'May I send the requirements? See https://nortthwind.example/brief' };
const ask = (extra = {}) => ({ q: '**May we block Sam Porter in HubSpot?**', suspect, sources: [{ label: 'Sam Porter', url: RECORD }], ...extra });

test('a suspect ask with reasons, words and a record needs nothing; each missing part is named', () => {
  // Value: protects=the owner sees why, what was said and the record (D1); fails_when=an address or a name passes as a record number, or a part goes unchecked; why_new=the HubSpot card; seam=none; no_claim=whether Michael then adds it
  assert.equal(S.suspectNeeds(ask()), '');
  assert.match(S.suspectNeeds(ask({ suspect: { ...suspect, why: [] } })), /"why"/);
  assert.match(S.suspectNeeds(ask({ suspect: { ...suspect, said: '' } })), /"said"/);
  assert.match(S.suspectNeeds(ask({ sources: [{ label: 'Sam', id: 'HubSpot contact billing@nortthwind.example' }] })), /record/);
  assert.match(S.suspectNeeds(ask({ sources: [] })), /record/);
  assert.equal(S.suspectNeeds(ask({ sources: [], noSource: true })), '', 'a phone call has no record');
  assert.match(S.suspectNeeds(ask({ sources: [{ label: "The enquiry's record in HubSpot", id: '271861355305' }] })), /own link/, 'HubSpot gives a link, so its number alone lost it');
  assert.equal(S.suspectNeeds(ask({ sources: [{ label: 'Vendor', id: 'QuickBooks vendor 1042' }] })), '');
  assert.equal(S.suspectNeeds({ q: 'x', suspect: { ...suspect, said: '' }, sources: [{ label: 'Email', url: 'email:sales/%3Ca%40b.example%3E' }] }), '', 'the email itself shows their words');
  const { sourcesOf } = loadTs('src/shared/askSources.ts');
  assert.equal(sourcesOf({ sources: [{ label: 'Their email', id: 'email:sales/%3Ca%40b.example%3E' }] }).items[0].kind, 'email', 'a link written in the id opens (seen live)');
  for (const bad of [true, 'Sam Porter', { why: 'one reason' }, []]) assert.match(S.suspectNeeds({ q: 'x', suspect: bad }), /needs/, 'marked in any shape is a suspect with parts missing');
  for (const none of [null, undefined, 4, { q: 'x' }, { q: 'x', suspect: null }]) assert.equal(S.suspectNeeds(none), '');
});

test('a change to where money goes needs someone to check with, whatever the flag says', () => {
  // Value: protects=a fake bank change always names who to check with (D4); fails_when=only "money": true asks for confirm; why_new=new rule; seam=none; no_claim=that the contact named is real
  const said = 'We changed banks. Please pay the new account from now on.';
  for (const money of [true, false, undefined]) assert.match(S.suspectNeeds(ask({ suspect: { ...suspect, said, money } })), /"confirm"/, String(money));
  assert.equal(S.suspectNeeds(ask({ suspect: { ...suspect, said, money: true, confirm: 'Dana, on the number in QuickBooks' } })), '');
  const beside = ask({ suspect: { ...suspect, said }, money: true, confirm: 'Dana, on the number in QuickBooks' });
  assert.equal(S.suspectNeeds(beside), '', 'written beside the suspect, as Michael did live, it still shows');
  assert.equal(S.suspectOf(beside).confirm, 'Dana, on the number in QuickBooks');
});

test('scam or bank change words ask Michael to mark the ask, and ordinary words do not', () => {
  // Value: protects=an unmarked fake is caught and ordinary bank asks are left alone; fails_when=a pattern is dropped or widened; why_new=new words; seam=none; no_claim=a request in other words
  const marks = (q, title) => /^mark it/.test(S.suspectNeeds({ q }, title));
  for (const q of ['Northwind asks us to pay a new bank account', 'Their bank details have changed', 'We changed banks, please pay here from now on', 'Use the updated payment instructions in the email',
    "Dana's direct deposit account changed", 'New IBAN for the landlord', 'Please wire to a different account', 'The supplier sent a new Zelle number', 'Pay the invoice through this new link',
    'A likely phishing email', 'Fake emails from a sender']) assert.ok(marks(q), q);
  assert.ok(marks('Block them?', 'Block a suspected scam contact'), 'the title counts');
  for (const q of ['Open a new bank account for payroll?', 'Approve payment of $400 to Northwind', 'Update the bank feed in QuickBooks', 'Change the account manager for Northwind', 'New account for the CRM',
    'Did the bank statement arrive?', 'Move the Stripe account to the new email', 'Update our own payment details at Mailgun: the card expired', 'Update the account details in Stessa', 'Changes ready: the bank page']) assert.ok(!marks(q), q);
  assert.equal(S.suspectNeeds({ q: 'Turn on phishing protection?', notSuspect: true }), '');
});

test("a record's own number, never its name, address or date", () => {
  // Value: protects=an id the owner can find the record by; fails_when=any words in id count (the bug behind the card); why_new=new rule; seam=none; no_claim=that the number exists
  for (const id of ['HubSpot contact 271861355305', 'QuickBooks invoice 1042', 'Stripe customer cus_NffrFeUfNV2Hib', 'Salesforce lead 00Q5g00000AbCdE', 'GitHub issue #782']) assert.ok(S.isRecordId(id), id);
  for (const id of ['HubSpot contact billing@nortthwind.example', 'HubSpot deal, Northwind training', 'Read by Pete, 16 Dec 2026', 'Systems list, 21 Nov 2026', 'HubSpot deal search, 287 results, 15 Dec', 'HubSpot contact sam12345@x.example']) assert.ok(!S.isRecordId(id), id);
});

test("only the card's own sources open, never the stranger's site, words or a page anyone can make", () => {
  // Value: protects=no click on a suspect card reaches the suspect (D3), and the real record still opens; fails_when=a quoted, look-alike or shared page opens, or a fake HubSpot alert closes HubSpot; why_new=new rule; seam=none; no_claim=the click itself
  assert.equal(S.suspectLinks([{ q: 'x', sources: [{ label: 'a', url: RECORD }] }]), null, 'an ordinary card is untouched');
  const opens = (url, s = suspect) => S.suspectLinks([{ q: 'x', suspect: s, sources: [{ label: 'a', url }] }])(url);
  assert.ok(opens(RECORD));
  assert.ok(opens('https://www.linkedin.com/in/sam'));
  for (const url of ['https://nortthwind.example/', 'https://pay.nortthwind.example/x', 'https://docs.google.com/document/d/1', 'https://buy.stripe.com/abc', 'https://acme.sharepoint.com/x', 'https://bit.ly/x']) assert.ok(!opens(url), url);
  assert.ok(!opens('https://evil.example/', { who: 'Sam', why: ['x'], said: 'see evil[.]example' }), 'an address written so it cannot be clicked');
  const fake = { who: 'HubSpot, alerts@hubspot.com', why: ['x'], said: 'Sign in at https://app.hubspot.com/fake now' };
  assert.ok(opens(RECORD, fake), 'the real record opens');
  assert.ok(!opens('https://app.hubspot.com/fake', fake), 'the address they sent does not');
  const rule = S.suspectLinks([ask(), { q: 'older', sources: [{ label: 'b', url: 'https://nortthwind.example/a' }] }]);
  assert.ok(!rule('https://example.com/other'), 'a link that is no source');
  assert.ok(!rule('https://nortthwind.example/a'), "another ask's source on the stranger's site");
  for (const f of ['/a/log.md', '/a/x.TXT', '/a/b.csv']) assert.ok(S.suspectFileOpens(f));
  for (const f of ['/a/invoice.pdf', '/a/x.docx', '/a/page.html', '/a/x.md.zip', '/a/y.svg']) assert.ok(!S.suspectFileOpens(f), f);
});

test('an email is locked only by a suspect ask that cites it', () => {
  // Value: protects=the suspect's email locks and every other email is unchanged (D3); fails_when=another ask on the card locks its email, or an answered suspect unlocks; why_new=new rule; seam=none; no_claim=the frame
  const src = (id) => [{ label: 'e', url: `email:sales/%3C${id}%40b.example%3E` }];
  const { emailIdsIn } = loadTs('src/shared/emailLink.ts');
  const [id] = emailIdsIn(JSON.stringify(src('one')));
  const [other] = emailIdsIn(JSON.stringify(src('two')));
  const cards = [{ humanQA: [{ q: 'x', a: 'Block', suspect, sources: src('one') }, { q: 'y', sources: src('two') }] }, {}];
  assert.equal(S.emailIsSuspect(cards, id.toUpperCase()), true);
  assert.equal(S.emailIsSuspect(cards, other), false);
});

test('Michael is told each turn what a suspect ask lacks, once, with the card', () => {
  // Value: protects=a poor card goes back to Michael; fails_when=the check is not wired to his list, or the plain source check repeats it; why_new=new head; seam=none; no_claim=agent behavior
  const card = { id: 'c1', title: 'Block a suspected scam contact in HubSpot', status: 'blocked', humanQA: [{ q: '**May we block them in HubSpot?**', askedAt: '2026-12-22T16:28:00Z', suspect: { ...suspect, why: [] }, sources: [] }] };
  const stuck = R.asksToTidy([card]);
  assert.deepEqual(stuck.map((s) => s.issue), ['suspect']);
  assert.match(R.stuckCardsContext(stuck), /ASKS ABOUT SOMEONE THE TEAM SUSPECTS[\s\S]*card c1: .*: needs "why", a source/);
  assert.deepEqual(R.asksToTidy([{ ...card, humanQA: [{ ...card.humanQA[0], a: 'Yes', answeredAt: '2026-12-22T17:00:00Z' }] }]).filter((s) => s.issue === 'suspect'), [], 'an answered ask is left alone');
});

test('the card, its detail, its links and its files all follow the one rule', () => {
  // Value: protects=every place a suspect card draws text is covered (E4, E7); fails_when=a surface loses the rule or the stranger's words go through markdown; why_new=new wiring; seam=source pins; no_claim=a rendered card (looked at in Chrome at build)
  const fs = require('node:fs'); const path = require('node:path');
  const read = (p) => fs.readFileSync(path.resolve(__dirname, '../src/renderer/src', p), 'utf8');
  assert.match(read('components/AskMeTab.tsx'), /<CardLinks\.Provider key=\{row\.key\} value=\{suspectLinks\(\[open\]\)\}>/);
  assert.match(read('components/AskMeTab.tsx'), /<SuspectBlock entry=\{open\}/);
  assert.match(read('components/TasksKanban.tsx'), /<CardLinks\.Provider value=\{suspectLinks\(task\.humanQA\)\}>/);
  assert.match(read('markdown/MarkdownPreview.tsx'), /if \(card && opens && isExternal\(h\) && !opens\(h\)\)/);
  assert.match(read('components/SourceRow.tsx'), /s\.kind === 'web' && opens && !opens\(s\.url\)/);
  assert.match(read('components/FileChip.tsx'), /const shut = EMPLOYEE && !check\?\.tab \|\| suspectCard && !folder && !!check && !missing && !\(check\.tab && suspectFileOpens\(check\.path\)\);/);
  assert.ok(!/MarkdownPreview|FileText|dangerouslySetInnerHTML/.test(read('components/SuspectBlock.tsx')));
  assert.ok(!/openExternal|mailto/.test(read('markdown/cardLinks.tsx')));
});

test('members and Michael are told what a suspect ask carries', () => {
  // Value: protects=the reasons, words and link reach the card from whoever read them (B1, B2, B4); fails_when=a rule is dropped; why_new=new rules; seam=source pins; no_claim=agent behavior (checked live at build)
  const hive = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../src/main/hive.ts'), 'utf8');
  assert.match(hive, /When you think someone may be a scammer or a sender may be fake, on any system, or someone asks to change where money goes/);
  assert.match(hive, /also carries "suspect": \{"who"/);
  assert.match(hive, /nothing is paid or changed before the owner answers/);
});
