'use strict';

/**
 * What the owner sees of reply coverage (docs/designs/mixed-topic-messages.md,
 * design D18 to D20, eng T8, T9): the asks list on the email and WhatsApp
 * cards, and cards from one email showing each other.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const L = loadTs('src/shared/emailLink.ts');
const P = loadTs('src/shared/replyParts.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const link = (mailbox, id) => L.emailHref({ mailbox, messageId: id });

test('cards join by the email they cite, across mailboxes and spellings, newest first (E1, S13)', () => {
  // Value: protects=the owner sees every card from Brad's email from any one of them; fails_when=the join misses a card or lists the card itself; why_new=E1 (the owner saw one card of two); seam=none
  const brad = '<b1@example.com>';
  const sync = { id: 'c1', title: 'Client sync', createdAt: '2026-12-18T10:00:00Z', humanQA: [{ q: `Brad offered a call. [Brad, 18 Dec](${link('pam', brad)})` }] };
  const words = { id: 'c2', title: 'Brad testimonial wording', createdAt: '2026-12-18T11:00:00Z', description: `From ${link('nick', brad.toUpperCase().replace('EXAMPLE.COM', 'example.com'))}.` };
  const done = { id: 'c3', title: 'Old card', status: 'done', createdAt: '2026-12-01T10:00:00Z', humanQA: [{ q: 'x', sources: [{ label: 'Brad', url: link('pam', brad) }] }] };
  const other = { id: 'c4', title: 'Another email', createdAt: '2026-12-18T12:00:00Z', description: link('pam', '<z@example.com>') };
  const all = [sync, words, done, other];
  const index = L.cardsByEmail(all, (c) => JSON.stringify(c));
  const siblings = L.cardsCiting(index, L.emailIdsIn(JSON.stringify(sync)), sync, (c) => c.createdAt);
  assert.deepEqual(siblings.map((c) => c.id), ['c2', 'c3'], 'newest first, Done kept, itself and other emails left out');
  assert.deepEqual(L.cardsCiting(index, [brad], null, (c) => c.createdAt).map((c) => c.id), ['c2', 'c1', 'c3'], 'the email view lists them all');
  assert.equal(L.emailIdsIn(`see ${link('pam', brad)}.`).size, 1, 'a sentence\'s full stop is not part of the link');
  assert.equal(L.emailIdsIn('email:Bad Mailbox/<x@y>').size, 0);
});

test('the asks list shows only when there is something to learn (design Pass 2)', () => {
  const ask = (label, state, wants = true) => ({ label, wants, state });
  assert.equal(P.showsParts(undefined), false);
  assert.equal(P.showsParts([ask('Ship date', 'answered')]), false, 'one ask simply answered');
  assert.equal(P.showsParts([ask('Ship date', 'acknowledged')]), true);
  assert.equal(P.showsParts([ask('Wording', 'answered'), ask('Sync', 'acknowledged')]), true);
  assert.equal(P.showsParts([ask('Wording', 'answered'), ask('Thanks', 'answered', false)]), false, 'a part wanting no reply does not count');
  assert.deepEqual(P.readStoredParts([{ label: 'Wording', wants: true, state: 'answered' }, { label: 'x', wants: true, state: 'made-up' }, 'junk']), [{ label: 'Wording', wants: true, state: 'answered' }]);
});

test('the asks sit under the message, grey out after an edit, and every state has a word (D18, D19)', () => {
  // Value: protects=the owner reads coverage beside the reply and never trusts a stale list; fails_when=the list moves, keeps its colors after an edit, or a state has no words; why_new=D18, D19; seam=source
  const mail = read('src/renderer/src/components/MailProposalCards.tsx');
  const i = mail.indexOf('<ReplyAsks parts={readStoredParts(p.parts)} unchecked={p.partsUnchecked === true} edited={body !== p.body} heading={label} />');
  // The card's parts are one list in the column, in this order (open-wide-everywhere.md, D3).
  const partOf = (src, needle) => { const at = src.indexOf(needle); assert.ok(at > 0, needle); return Number([...src.slice(0, at).matchAll(/<CardPart n=\{(\d)\}>/g)].at(-1)[1]); };
  assert.ok(partOf(mail, '<ReplyAsks ') > partOf(mail, "t('askMe.mailBody')"), 'under Message');
  assert.ok(i > 0 && partOf(mail, '<ReplyAsks ') === partOf(mail, 'data-mail-promises') && i < mail.indexOf('data-mail-promises'), 'above Promises');
  const wa = read('src/renderer/src/components/WhatsAppSuggestionCard.tsx');
  assert.match(wa, /<ReplyAsks parts=\{readStoredParts\(p\.parts\)\} unchecked=\{p\.partsUnchecked === true\} edited=\{text !== \(p\.approved\?\.body \?\? p\.body\)\} heading=\{label\} \/>/);
  const asks = read('src/renderer/src/components/ReplyAsks.tsx');
  assert.match(asks, /if \(!showsParts\(parts\)\) return null;/);
  assert.match(asks, /color: edited \? 'var\(--cth-ink-3\)' : STATE_COLOR\[p\.state\]/);
  assert.match(asks, /\{edited && <span[^>]*>\{t\('askMe\.asksBeforeEdit'\)\}<\/span>\}/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  for (const st of P.PART_STATES) assert.ok(en.askMe.askState[st], st);
  assert.equal(en.askMe.asksBeforeEdit, 'Checked before your edit');
  assert.equal(en.askMe.asksNotChecked, 'Asks not checked');
  assert.equal(en.kanban.sameEmail, 'Same email');
  for (const v of [en.askMe.asks, en.askMe.asksTip, en.askMe.asksNotCheckedTip, ...Object.values(en.askMe.askState)]) assert.doesNotMatch(v, /[–—]| - /);
});

test('Same email rows open each card; the email view lists its cards (D20)', () => {
  const kanban = read('src/renderer/src/components/TasksKanban.tsx');
  assert.match(kanban, /<SameEmailRows task=\{task\} all=\{all\} heading=\{label\(t\('kanban\.sameEmail'\)\)\} \/>/);
  assert.match(kanban, /onClick=\{\(\) => openTaskDetail\(d\.id\)\}\n\s+aria-label=\{\[d\.title, who, status\]\.filter\(Boolean\)\.join\(', '\)\}/);
  assert.match(kanban, /others\.slice\(0, SAME_EMAIL_SHOWN\)/);
  assert.match(kanban, /export const SAME_EMAIL_SHOWN = 5;/);
  const view = read('src/renderer/src/components/EmailTabView.tsx');
  assert.match(view, /\{tab\.email && <EmailCardsRow email=\{tab\.email\} label=\{label\} value=\{value\} \/>\}\n\s+\{!locked && <WordsHere [^\n]+\n\s+<\/dl>/);
  assert.match(view, /onClick=\{\(\) => openTaskDetail\(c\.id\)\}/);
});
