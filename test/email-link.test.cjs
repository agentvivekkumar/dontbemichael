'use strict';

/**
 * The email link a mail read gives and a card's chip opens
 * (docs/designs/original-email-view.md): its format and parser, the Message-ID
 * guard (R8), the label, and the Open in Gmail address (E2).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { emailHref, parseEmailHref, readEmailLink, linkBareEmails, emailLinkFor, emailLabel, emailTabId, isSafeMessageId, gmailMessageUrl, senderName, EMAIL_IPC } = loadTs('src/shared/emailLink.ts');

test('a link round trips its mailbox and Message-ID', () => {
  const ref = { mailbox: 'sales', messageId: '<CAF+x.y=z@mail.example.com>' };
  const href = emailHref(ref);
  assert.match(href, /^email:sales\//);
  assert.deepEqual(parseEmailHref(href), ref);
  assert.deepEqual(parseEmailHref(href.replace('email:', 'EMAIL:')), ref, 'the scheme is case blind');
});

test('anything that is not one email link is refused, never guessed', () => {
  for (const bad of ['', 'email:', 'email:sales', 'email:/x', 'email:Sales/%3Ca%40b%3E', 'email:sales/%E0%A4%A', 'mailto:a@b.com', 'email:sales/a@b', 'email:../x/%3Ca%40b%3E']) {
    assert.equal(parseEmailHref(bad), null, bad);
  }
});

test('a Message-ID the searches cannot carry gets no link (R8)', () => {
  assert.equal(isSafeMessageId('<a@b>'), true);
  for (const id of ['a@b', '<a b@c>', '<"a"@b>', '<a\\b@c>', '<a@b>\r\nX: y', '<ab>', `<${'a'.repeat(995)}@b>`]) {
    assert.equal(isSafeMessageId(id), false, JSON.stringify(id.slice(0, 20)));
    assert.equal(emailHref({ mailbox: 'sales', messageId: id }), null);
  }
  assert.equal(emailLinkFor('sales', { from: 'Dana <d@x.com>', date: '2026-10-27T09:14:00Z', messageId: '' }), null, 'no Message-ID, no link');
});

test('the link a read gives names the sender and a short date', () => {
  const link = emailLinkFor('sales', { from: '"Dana Ortiz" <dana@northwind.example>', date: '2026-10-27T12:00:00Z', messageId: '<m1@northwind.example>' });
  assert.match(link, /^\[Dana Ortiz, 2[67] Oct\]\(email:sales\/%3Cm1%40northwind\.example%3E\)$/);
  assert.equal(senderName('dana@northwind.example'), 'dana@northwind.example');
  assert.equal(senderName('<dana@northwind.example>'), 'dana@northwind.example');
});

test('a quoted sender name with a comma is read whole', () => {
  assert.equal(senderName('"Ortiz, Dana" <dana@northwind.example>'), 'Ortiz, Dana');
  const link = emailLinkFor('sales', { from: '"Ortiz, Dana" <dana@northwind.example>', date: '2026-10-27T12:00:00Z', messageId: '<m1@northwind.example>' });
  assert.match(link, /^\[Ortiz, Dana, 2[67] Oct\]\(email:sales\//);
  assert.equal(senderName('"Ortiz, Dana" <dana@northwind.example>, "Lee, Rob" <rob@northwind.example>'), 'Ortiz, Dana', 'a list names only the first sender');
});

test('a sender name with quotes inside it keeps the name, never the raw header', () => {
  assert.equal(senderName('"Dana "DJ" Ortiz" <dana@northwind.example>'), 'Dana "DJ" Ortiz');
  assert.equal(senderName('"" <dana@northwind.example>'), 'dana@northwind.example');
  assert.equal(senderName('"Dana <dana@northwind.example>'), 'Dana', 'a quote that never closes');
  assert.equal(senderName('"Ortiz, "DJ" Dana" <dana@northwind.example>'), 'Ortiz, "DJ" Dana', 'a comma and a quote inside one name');
});

test('a long hostile From header is read in linear time', () => {
  // The old pattern backtracked on whitespace: 200k spaces with no "<" took about 18 s.
  for (const from of ['a' + ' '.repeat(200_000) + 'b', '"a' + ' '.repeat(200_000) + 'b <e@x.com>', '<'.repeat(1_000_000) + '>']) {
    const started = Date.now();
    senderName(from);
    assert.ok(Date.now() - started < 500, `took ${Date.now() - started} ms`);
  }
});

test('a label never breaks the markdown link it sits in, and is cut at 60 units', () => {
  const label = emailLabel('"Evil] (x) [y\nz" <e@x.com>', '');
  assert.ok(!/[[\]\r\n]/.test(label), label);
  const long = emailLabel(`${'😀'.repeat(40)} <e@x.com>`, '');
  assert.ok(long.length <= 60);
  assert.ok(!/[\uD800-\uDBFF]$/.test(long), 'never ends on half an emoji');
  assert.equal(emailLabel('', ''), 'Email');
});

test('two spellings of one email share a tab', () => {
  assert.equal(emailTabId({ mailbox: 'sales', messageId: '<AbC@x>' }), emailTabId({ mailbox: 'sales', messageId: '<abc@x>' }));
});

test('Open in Gmail searches for that exact email in that account (E2)', () => {
  const url = gmailMessageUrl('ops@business.example', '<m1@x.example>');
  assert.equal(url, 'https://mail.google.com/mail/?authuser=ops%40business.example#search/rfc822msgid%3A%3Cm1%40x.example%3E');
});

test('the preload uses the same channel names main answers (R9)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src/preload/index.ts'), 'utf8');
  for (const ch of Object.values(EMAIL_IPC)) assert.ok(preload.includes(`ipcRenderer.invoke('${ch}'`), ch);
});

test('a member\'s email link is read in each way it is written, and nothing else', () => {
  // Value: protects=the owner's card links the email a proposal answers; fails_when=the pasted [words](email:...) form or a bare link is refused; why_new=links were only parsed as hrefs in card markdown; seam=none
  const href = emailHref({ mailbox: 'hello-example-com', messageId: '<q1@mail.example>' });
  const ref = { mailbox: 'hello-example-com', messageId: '<q1@mail.example>' };
  assert.deepEqual(readEmailLink(`[Rob Lee, 8 Dec](${href})`), { ...ref, label: 'Rob Lee, 8 Dec' });
  assert.deepEqual(readEmailLink(`  ${href} `), ref);
  assert.deepEqual(readEmailLink(`<${href}>`), ref);
  assert.deepEqual(readEmailLink(`[  ](${href})`), ref, 'no words, no label');
  assert.ok(readEmailLink(`[${'x'.repeat(200)}](${href})`).label.length <= 60);
  for (const bad of [undefined, null, 42, '', 'Rob Lee, 8 Dec', 'https://mail.example', `see ${href}`, `[a](${href}) and more`, '[a](mailto:a@b.com)', 'email:Hello/%3Ca%40b%3E']) {
    assert.equal(readEmailLink(bad), null, String(bad));
  }
});

test('a bare email: address in a description becomes a link, so it shows as a chip', () => {
  // Value: protects=an older card description that names an email by its bare address shows an Email chip instead of a long encoded string; fails_when=the bare address stays text, a link already written is wrapped again, or a closing mark is swallowed; why_new=owner, 2026-12-11: a description with two bare email: addresses was hard to read; seam=none; no_claim=how the chip opens the email (email-chip tests)
  const href = emailHref({ mailbox: 'sales-example-com', messageId: '<abc123@example.com>' });
  assert.equal(linkBareEmails(`We promised Dana (email 'Re: Meeting', ${href}) that we would.`, 'Email'),
    `We promised Dana (email 'Re: Meeting', [Email](${href})) that we would.`);
  assert.equal(linkBareEmails(`Sent: ${href}.`, 'Email'), `Sent: [Email](${href}).`, 'the full stop stays outside');
  assert.equal(linkBareEmails(`${href}`, 'Email'), `[Email](${href})`, 'at the very start');
  // owner, 2026-12-11: the 3 Dec email on the GammaTile card sat in brackets and stayed raw.
  assert.equal(linkBareEmails(`reply sent (${href}), promising`, 'Email'), `reply sent ([Email](${href})), promising`, 'right after a bracket');
  const written = `See [Dana Ortiz, 27 Oct](${href}) and <${href}>.`;
  assert.equal(linkBareEmails(written, 'Email'), written, 'a link already written is left as it is');
  assert.equal(linkBareEmails('Write to email:not a link', 'Email'), 'Write to email:not a link', 'only a real address');
  assert.equal(linkBareEmails('No email here.', 'Email'), 'No email here.');
});
