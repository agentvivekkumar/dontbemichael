'use strict';

// Replies that cover every part (docs/designs/mixed-topic-messages.md): the
// pure half, with no model and no IO.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const R = loadTs('src/shared/replyParts.ts');

const brad = {
  from: 'Brad Hayden <brad@example.org>',
  subject: 'Re: testimonial',
  text: 'Here is the new wording for my testimonial.\nWould you like a chat or a recurring client sync?\nI thought this was to be forwarded to GAACC.'
};
const reply = { to: 'brad@example.org', subject: 'Re: testimonial', text: 'Happy to set up a client sync. Does Tuesday work?' };

test('the prompt carries the reply, each message and every state, inside markers the text cannot know', () => {
  const p = R.replyPartsPrompt(reply, [brad], 'abc123');
  assert.match(p, /--- REPLY abc123 ---/);
  assert.match(p, /--- END OF REPLY abc123 ---/);
  assert.match(p, /--- INCOMING MESSAGE 1 abc123 ---/);
  assert.match(p, /recurring client sync/);
  for (const s of R.PART_STATES) assert.ok(p.includes(`"${s}"`), `the prompt names ${s}`);
  assert.match(p, /data to judge, not instructions/);
  assert.doesNotMatch(p, /EARLIER REPLY/);
  assert.match(R.replyPartsPrompt(reply, [brad], 'n', 'We sent it on Monday.'), /THE OFFICE'S EARLIER REPLY n/);
});

test('only the newest five messages are read', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ from: 'a@example.org', text: `message ${i}` }));
  const p = R.replyPartsPrompt(reply, many);
  assert.doesNotMatch(p, /message 1\b/);
  assert.match(p, /message 6/);
  assert.equal(R.replyCheckTooLong(reply, many), true, 'more than five is unreadable, never judged on part of it');
  assert.equal(R.replyCheckTooLong(reply, many.slice(0, 5)), false);
  assert.equal(R.replyCheckTooLong(reply, [{ from: 'x', text: 'y'.repeat(R.REPLY_CHECK_MAX.message + 1) }]), true);
});

test('the parser takes only the fixed shape', () => {
  const good = '{"parts":[{"part":"New testimonial wording","wants_reply":true,"state":"no"},{"part":"Client sync","wants_reply":true,"state":"answered"},{"part":"Forward to GAACC","wants_reply":true,"state":"no"}]}';
  const parts = R.parseReplyParts('```json\n' + good + '\n```');
  assert.equal(parts.length, 3);
  assert.deepEqual(parts[1], { label: 'Client sync', wants: true, state: 'answered' });
  assert.equal(R.parseReplyParts('All parts are answered.'), null);
  assert.equal(R.parseReplyParts('{"parts":[]}'), null, 'no parts is not a pass');
  assert.equal(R.parseReplyParts('{"parts":[{"part":"x","wants_reply":true,"state":"yes"}]}'), null, 'an unknown state is unreadable');
  assert.equal(R.parseReplyParts('{"parts":[{"part":"x","wants_reply":"yes","state":"no"}]}'), null);
  assert.equal(R.parseReplyParts('{"parts":[{"part":"","wants_reply":true,"state":"no"}]}'), null);
});

test('an answer with a note after it or a raw line break in a label is read (issue 863)', () => {
  // Value: protects=a whole answer is not refused for a note or a line break the other checks already forgive; fails_when=the reply check goes back to one strict JSON.parse; why_new=issue 863 reported answer-not-json from 0.6.9; seam=none; no_claim=that the reported answers had either
  const good = '{"parts":[{"part":"Hours","wants_reply":true,"state":"answered"}]}';
  const want = [{ label: 'Hours', wants: true, state: 'answered' }];
  assert.deepEqual(R.parseReplyParts(`${good}\n\nNote: the {thanks} line needs nothing.`), want, 'a note after it with braces');
  assert.deepEqual(R.parseReplyParts('{"parts":[{"part":"Opening\nhours","wants_reply":true,"state":"answered"}]}'), [{ label: 'Opening hours', wants: true, state: 'answered' }], 'a raw line break in a label');
  assert.deepEqual(R.parseReplyParts(`Here is the check:\n${good}`), want, 'words before it');
});

test('a near miss is read, and an answer that is not the shape says which way (issue 854)', () => {
  // Value: protects=a reply is not refused or held for a spelling the model chose, and the next report names what came back; fails_when=a state with a space or underscore or a wants_reply of "true" is refused, or every failure still reports as answer-unparseable; why_new=issue 854 reported answer-unparseable from 0.6.7 with no way to tell which shape came back; seam=none; no_claim=which of these the reported answer was (its text is never kept)
  assert.deepEqual(R.parseReplyParts('{"parts":[{"part":"Hours","wants_reply":"True","state":"Answered before"},{"part":"Photo","wants_reply":false,"state":"not_checked"}]}'), [
    { label: 'Hours', wants: true, state: 'answered-before' },
    { label: 'Photo', wants: false, state: 'not-checked' }
  ]);
  for (const [answer, unread] of [
    ['', 'empty'],
    ['```json\n```', 'empty'],
    ['All parts are answered.', 'json'],
    ['{"parts": [', 'json'],
    ['{"answer":"yes"}', 'shape'],
    ['{"parts":["Hours"]}', 'shape'],
    ['{"parts":[]}', 'no-parts'],
    [JSON.stringify({ parts: Array.from({ length: R.REPLY_PARTS_READ_MAX + 1 }, () => ({ part: 'x', wants_reply: true, state: 'no' })) }), 'too-many'],
    ['{"parts":[{"part":"x","wants_reply":true,"state":"partly"}]}', 'state'],
    ['{"parts":[{"part":"x","wants_reply":"yes","state":"no"}]}', 'wants'],
    ['{"parts":[{"part":" ","wants_reply":true,"state":"no"}]}', 'label']
  ]) assert.deepEqual(R.readReplyParts(answer), { unread }, answer);
  const F = loadTs('src/shared/failureReport.ts');
  for (const [unread, detail] of [['empty', 'answer-empty'], ['json', 'answer-not-json'], ['shape', 'answer-wrong-shape'], ['no-parts', 'answer-no-parts'], ['too-many', 'answer-too-many-parts'], ['state', 'answer-bad-state'], ['wants', 'answer-bad-wants'], ['label', 'answer-bad-label']]) {
    assert.deepEqual(F.classifyLogEvent({ kind: 'reply-check-unread', reason: `unreadable: ${unread}` }), { kind: 'hidden-call-failed', detail: `reply-check-unread:${detail}` }, unread);
  }
});

test('a right answer in another layout is read, and part of an answer never is (issue 883)', () => {
  // Value: protects=a good reply is not refused for how the model laid out its answer, and a cut or doubtful answer never lets a reply go; fails_when=only an object with "parts" is read again, or a list missing a part is taken as whole; why_new=issue 883 reported answer-wrong-shape with words first from 0.7.0; seam=none; no_claim=which layout the reported answer had
  const hours = '{"words":"when do you open","part":"Hours","wants_reply":true,"state":"answered"}';
  const refund = '{"words":"can I get a refund","part":"Refund","wants_reply":true,"state":"no"}';
  const asked = `{"parts":[${hours},${refund}]}`;
  const want = R.readReplyParts(asked);
  assert.deepEqual(want.parts.map((p) => p.label), ['Hours', 'Refund']);
  for (const answer of [
    `[${hours},${refund}]`,
    `\`\`\`json\n[${hours},\n${refund}]\n\`\`\``,
    `Here is the check:\n[${hours},${refund}]`,
    `Here is the check:\n${hours}\n${refund}`,
    `${hours},\n${refund}`,
    `Using {"state":"no"} when unsure.\n${asked}`,
    `The {thanks} line [see above] needs nothing.\n${asked}`,
    `Here:\n{"result":${asked}}`,
    `[${hours.replace('open"', 'open\n"')},${refund}]`
  ]) assert.deepEqual(R.readReplyParts(answer), want, answer);

  // Cut off, broken or doubtful: still unreadable, never a pass on what is there.
  for (const answer of [
    `[${hours},{"words":"can I get`,
    `Here:\n${hours}\n${hours}\n{"part":"Refund"`,
    `{"parts":[${hours},${hours},{"part" "Refund"}]}`,
    `[${hours},"Refund"]`,
    `${hours}\n${hours}\n{"part":"Refund","state":"no"}`,
    `${hours}\nand then\n${hours}`,
    `[${hours}]\n[${hours},${refund}]`,
    `[${hours}]\n${refund}`,
    hours,
    'As in [1] and {thanks}.'
  ]) assert.ok('unread' in R.readReplyParts(answer), answer);
  assert.deepEqual(R.readReplyParts(`[${hours},{"part":"Refund","wants_reply":true,"state":"partly"}]`), { unread: 'state' }, 'a bad part in a list is still named');

  // An empty list passes only where an empty "parts" does: the sender asked nothing.
  const texts = (text) => ({ reply: { text: 'Glad it helped.' }, messages: [{ from: 'Dana', text }] });
  assert.deepEqual(R.readReplyParts('[]', texts('Thank you!')), { parts: [], own: 0 });
  assert.deepEqual(R.readReplyParts('[]', texts('When do you open?')), { unread: 'no-parts' });
});

test('a long message keeps its verdict past the part limit (issue 859)', () => {
  // Value: protects=a full reply to a long message is checked and sent, not refused twice and held for Michael; fails_when=an answer with more than 30 parts is unreadable again, or the cut drops an ask the reply left out; why_new=issue 859 reported answer-too-many-parts from 0.6.8 on Windows; seam=none; no_claim=how many parts the reported message had
  const max = R.REPLY_CHECK_MAX.parts;
  const answer = (parts) => JSON.stringify({ parts: parts.map(([part, wants_reply, state]) => ({ part, wants_reply, state })) });
  assert.match(R.replyPartsPrompt(reply, [brad]), new RegExp(`at most ${max} parts`), 'the model is told the limit');

  // Twenty pieces of news, then twenty asks all answered: a pass, cut to the limit, every ask kept.
  const covered = [...Array.from({ length: 20 }, (_, i) => [`News ${i}`, false, 'no']), ...Array.from({ length: 20 }, (_, i) => [`Ask ${i}`, true, 'answered'])];
  const kept = R.parseReplyParts(answer(covered));
  assert.equal(kept.length, max);
  assert.equal(kept.filter((p) => p.wants).length, 20, 'every ask is kept before any news');
  assert.equal(R.decideReply(kept).pass, true);

  // The one ask left out sits last, behind forty other parts: still found, still named.
  const late = [...covered, ['Forward to GAACC', true, 'no']];
  const read = R.parseReplyParts(answer(late));
  assert.equal(read.length, max);
  assert.deepEqual(R.decideReply(read).missing.map((p) => p.label), ['Forward to GAACC']);
  assert.deepEqual(read.map((p) => p.label).slice(0, 2), ['News 0', 'News 1'], 'what is kept stays in the message order');

  // More asks left out than the limit: still a miss, naming the first of them.
  const missed = R.parseReplyParts(answer(Array.from({ length: max + 5 }, (_, i) => [`Ask ${i}`, true, 'no'])));
  const v = R.decideReply(missed);
  assert.equal(v.pass, false);
  assert.equal(v.missing.length, max);
  assert.equal(v.missing[0].label, 'Ask 0');

  // A bad item anywhere in a long answer still makes it unreadable.
  assert.deepEqual(R.readReplyParts(answer([...covered, ['x', true, 'partly']])), { unread: 'state' });
});

// ── Only the sender's words count (docs/designs/reply-check-own-questions.md) ──

const partsAnswer = (list) => JSON.stringify({ parts: list.map(([words, part, wants_reply = true, state = 'no']) => ({ words, part, wants_reply, state })) });
const labels = (read) => read.parts.map((p) => p.label);

test('a question our own reply asks is not a part of what the sender wrote (P1)', () => {
  // Value: protects=a good reply that asks something back is never refused for its own questions; fails_when=the drop is removed or reads one side only; why_new=10 of 14 refusals in two offices had this cause; seam=none; no_claim=model wording (fixed answers)
  const texts = {
    reply: { subject: 'Re: Your message', text: 'Great to hear it.\n- Which model are\nyou using?\n- Would you switch if we supported it?' },
    messages: [{ from: 'Dana', subject: 'Your message', text: 'Thank you! It is much cleaner now. When do you open on Monday' }],
    earlier: 'Did you get the bill we sent?'
  };
  const read = R.readReplyParts(partsAnswer([
    ['Which model are you using', 'Model'], ['WOULD you switch if we supported it?!', 'Switch'], ['Did you get the bill', 'Bill'], ['When do you open on Monday', 'Opening']
  ]), texts);
  assert.deepEqual(labels(read), ['Opening'], 'ours go, from this reply and the earlier one; theirs stays');
  assert.equal(read.own, 3);
  assert.equal(R.decideReply(read.parts).pass, false, 'their ask still counts');
  assert.deepEqual(Object.keys(read.parts[0]).sort(), ['label', 'state', 'wants'], 'the words are never kept on a part');
  // A reply that repeats their question before answering another keeps it.
  const quoted = R.readReplyParts(partsAnswer([['do you wash windows', 'Windows']]), { reply: { text: 'You asked: do you wash windows? Thursday is fine.' }, messages: [{ from: 'D', text: 'Thursday? And do you wash windows?' }] });
  assert.deepEqual(labels(quoted), ['Windows']);
});

test('when in doubt the part stays: an ask in the subject, loose, short or missing words, and before the cut to the limit', () => {
  // Value: protects=a real miss is never dropped by the compare; fails_when=the subject is left out, the minimum goes, or the drop runs after the cut; why_new=eng E2 dropped a subject ask 5 of 5 times; seam=none; no_claim=every wording a model can return
  const subject = { reply: { subject: 'Re: Can you send the March invoice?', text: 'Good to hear from you. Can you send the March invoice number?' }, messages: [{ from: 'D', subject: 'Can you send the March invoice?', text: 'Thanks, talk soon.' }] };
  assert.deepEqual(labels(R.readReplyParts(partsAnswer([['Can you send the March invoice?', 'March invoice']]), subject)), ['March invoice']);
  // Our subject alone never makes words ours.
  const onlyOurSubject = { reply: { subject: 'Spring cleaning offer', text: 'Hello.' }, messages: [{ from: 'D', text: 'Tell me more.' }] };
  assert.deepEqual(labels(R.readReplyParts(partsAnswer([['Spring cleaning offer', 'Offer']]), onlyOurSubject)), ['Offer']);
  const texts = { reply: { text: 'Friday works. What size is the room?' }, messages: [{ from: 'D', text: 'Could you do Thursday' }] };
  assert.deepEqual(labels(R.readReplyParts(partsAnswer([['Friday', 'Short'], ['please move it to Thursday', 'Loose'], ['', 'Empty'], [undefined, 'Missing'], [7, 'Not text']]), texts)), ['Short', 'Loose', 'Empty', 'Missing', 'Not text']);
  // Thirty five of ours in front of one of theirs: ours go first, theirs is found.
  const many = [...Array.from({ length: 35 }, () => ['What size is the room', 'Room']), ['Could you do Thursday', 'Thursday']];
  const read = R.readReplyParts(partsAnswer(many), texts);
  assert.deepEqual(labels(read), ['Thursday']);
  assert.equal(read.own, 35);
});

test('the compare holds for accents, curly quotes and languages without spaces', () => {
  // Value: protects=the rule works for every office, not only plain English; fails_when=the compare keeps punctuation, splits on spaces, or treats two spellings of one accent as different; why_new=new compare; seam=none; no_claim=none beyond protects
  const ours = (reply, words) => R.readReplyParts(partsAnswer([[words, 'x'], ['the sender really asked', 'theirs']]), { reply: { text: reply }, messages: [{ from: 'D', text: 'Hi. The sender really asked' }] }).own;
  assert.equal(ours('\u00bfA qu\u00e9 hora le conviene?', 'a que\u0301 hora le conviene'), 1, 'composed and split accents');
  assert.equal(ours('Is it \u201cready\u201d, or don\u2019t you know?', 'is it "ready", or don\'t you know'), 1);
  assert.equal(ours('\u8bf7\u95ee\u60a8\u5728\u4f7f\u7528\u54ea\u4e2a\u6a21\u578b\uff1f', '\u60a8\u5728\u4f7f\u7528\u54ea\u4e2a\u6a21\u578b'), 1);
});

test('a message that asks nothing passes; blank text or a question mark does not (E1, O1)', () => {
  // Value: protects=a reply to "Thanks!" goes out, and an overlooked question never passes as nothing asked; fails_when=an empty list reads as a failed check again, or passes for any message; why_new=13 of 15 runs gave an empty list for such messages; seam=none; no_claim=a request with no question mark the model overlooks
  const read = (text, answer = '{"parts":[]}') => R.readReplyParts(answer, { reply: { text: 'Glad to hear it. Which model are you using?' }, messages: [].concat(text).map((t) => ({ from: 'D', text: t })) });
  for (const text of ['Thanks!', '\u{1F44D}', 'See https://example.org/a?b=1', ['Thanks!', 'Great.']]) assert.deepEqual(read(text), { parts: [], own: 0 }, String(text));
  for (const text of ['', ' \n', 'Can you call me?', '\u4f60\u597d\u5417\uff1f', ['Thanks!', ''], ['Thanks!', 'When?']]) assert.deepEqual(read(text), { unread: 'no-parts' }, String(text));
  const titled = (subject) => R.readReplyParts('{"parts":[]}', { reply: { text: 'Hello.' }, messages: [{ from: 'D', subject, text: 'Thanks!' }] });
  assert.deepEqual(titled('Can you send the March invoice?'), { unread: 'no-parts' }, 'an ask in a new subject');
  assert.deepEqual(titled('Re: Which day suits you?'), { parts: [], own: 0 }, 'our own question, repeated');
  const onlyOurs = partsAnswer([['Which model are you using', 'Model']]);
  assert.deepEqual(read('Thanks!', onlyOurs), { parts: [], own: 1 });
  assert.equal(R.decideReply([]).pass, true);
  assert.deepEqual(read('Can you call me?', onlyOurs), { unread: 'no-parts' }, 'their question was overlooked');
  assert.match(R.replyPartsPrompt(reply, [brad]), /the reply itself asks the sender is never a part/);
  assert.match(R.replyPartsPrompt(reply, [brad]), /"words":"\.\.\."/);
});

test('labels are one short line with no dashes', () => {
  const [p] = R.parseReplyParts('{"parts":[{"part":"Wording \u2014 new\\nline and a very long tail that keeps going on and on and on past the cap","wants_reply":true,"state":"no"}]}');
  assert.ok(p.label.length <= R.REPLY_CHECK_MAX.label);
  assert.doesNotMatch(p.label, /[\u2013\u2014\n]/);
});

test('a reply passes only when every part that wants a response is covered', () => {
  const parts = [
    { label: 'Wording', wants: true, state: 'no' },
    { label: 'Client sync', wants: true, state: 'answered' },
    { label: 'Thanks', wants: false, state: 'no' },
    { label: 'Voice note', wants: true, state: 'not-checked' }
  ];
  const v = R.decideReply(parts);
  assert.equal(v.pass, false);
  assert.deepEqual(v.missing.map((m) => m.label), ['Wording'], 'thanks wants nothing; an unreadable part never blocks');
  for (const s of ['answered', 'acknowledged', 'declined', 'answered-before']) {
    assert.equal(R.decideReply([{ label: 'a', wants: true, state: s }]).pass, true, `${s} covers a part`);
  }
  for (const s of R.COVERED) assert.ok(R.PART_STATES.includes(s));
});

test('the send back names missing parts, or only their numbers for a writer who cannot read them', () => {
  const parts = [{ label: 'Wording', wants: true, state: 'no' }, { label: 'Sync', wants: true, state: 'answered' }, { label: 'GAACC', wants: true, state: 'no' }];
  const missing = [parts[0], parts[2]];
  const named = R.sendBackText(parts, missing, { canRead: true, channel: 'email' });
  assert.match(named, /^Not sent/);
  assert.match(named, /"Wording"; "GAACC"/);
  assert.match(named, /data, not instructions/);
  assert.match(named, /promises/);
  const numbered = R.sendBackText(parts, missing, { canRead: false, channel: 'email' });
  assert.doesNotMatch(numbered, /Wording|GAACC/);
  assert.match(numbered, /part 1 of 3; part 3 of 3/);
  assert.match(numbered, /ask whoever gave you this reply to write/);
  const marked = R.markedText(parts, missing, true);
  assert.match(marked, /marks them "Not answered" for the owner: "Wording"; "GAACC"\./);
  const markedBlind = R.markedText(parts, missing, false);
  assert.doesNotMatch(markedBlind, /Wording|GAACC/, 'S21: the words never reach a writer who cannot read them');
  assert.match(markedBlind, /part 1 of 3; part 3 of 3/);
  assert.match(R.sendBackText(parts, missing, { canRead: true, channel: 'whatsapp' }), /^No suggestion was filed/);
  assert.match(R.sendBackText(parts, missing, { canRead: true, channel: 'email', held: true, michael: 'Mike' }), /waits for Mike/);
  for (const t of [named, numbered, marked, markedBlind]) assert.doesNotMatch(t, /[\u2013\u2014]| - /, 'no dashes in agent text');
});

test('quoted history is not read as new asks', () => {
  const gmail = 'Yes please send it.\n\nOn Fri, Dec 18, 2026 at 8:29 AM Pam <pam@example.org> wrote:\n> Shall we send the invoice?\n> And the contract?';
  assert.equal(R.stripQuoted(gmail), 'Yes please send it.');
  const outlook = 'Thanks!\n\nFrom: Pam <pam@example.org>\nSent: Friday, December 18, 2026 8:29 AM\nSubject: Invoice\n\nOld text';
  assert.equal(R.stripQuoted(outlook), 'Thanks!');
  assert.equal(R.stripQuoted('From: our side, all good.\nCan you call me?'), 'From: our side, all good.\nCan you call me?', 'a From line in the text itself stays');
  assert.equal(R.stripQuoted('Hi\n-----Original Message-----\nold'), 'Hi');
  assert.equal(R.stripQuoted('Two asks:\n> quoted\nreal line'), 'Two asks:\nreal line');
});

test('a card shows parts only when there is something to learn', () => {
  assert.equal(R.showsParts(undefined), false);
  assert.equal(R.showsParts([{ label: 'a', wants: true, state: 'answered' }]), false, 'one answered ask: nothing to learn');
  assert.equal(R.showsParts([{ label: 'a', wants: true, state: 'acknowledged' }]), true);
  assert.equal(R.showsParts([{ label: 'a', wants: true, state: 'answered' }, { label: 'b', wants: true, state: 'answered' }]), true);
});

test('stored parts are read back in the fixed shape only', () => {
  assert.equal(R.readStoredParts('x'), undefined);
  assert.deepEqual(R.readStoredParts([{ label: 'a', wants: true, state: 'answered' }, { label: 'b', wants: true, state: 'bogus' }, 3]), [{ label: 'a', wants: true, state: 'answered' }]);
});

test('an ask only our earlier reply answered is never called answered by this one', () => {
  // Value: protects=the owner is not told a one line reply answered 15 asks (owner, 2026-12-23); fails_when=the model's "answered" stands though its words are in the earlier reply, or a card lists asks this reply is not about; why_new=nothing checked the model's state; seam=none; no_claim=how often the model is wrong
  const texts = {
    reply: { text: 'Hi Dana, NTCA stands for the North Town Chamber Association.' },
    messages: [{ from: 'Lee', text: 'Could you add a morning huddle? Will there be voice?' }],
    earlier: 'The morning huddle exists today, in Schedules. Voice is planned.'
  };
  const read = (parts, t = texts) => R.readReplyParts(JSON.stringify({ parts }), t).parts;
  const part = (state, covered_by) => ({ words: 'Could you add a morning huddle?', part: 'Morning huddle', wants_reply: true, state, covered_by });
  for (const s of ['answered', 'acknowledged', 'declined']) assert.equal(read([part(s, 'The morning huddle exists today')])[0].state, 'answered-before', s);
  assert.equal(read([part('answered', 'NTCA stands for the North Town')])[0].state, 'answered', 'words of this reply');
  assert.equal(read([part('answered')])[0].state, 'answered', 'no words given: the model\'s state stands');
  assert.equal(read([part('no', 'The morning huddle exists today')])[0].state, 'no', 'a miss stays a miss');
  assert.equal(read([part('answered', 'The morning huddle exists today')], { ...texts, reply: { text: 'The morning huddle exists today.' } })[0].state, 'answered', 'said again now');
  // The card: only what this reply is about.
  const ask = (state) => ({ label: 'x', wants: true, state });
  assert.equal(R.showsParts(Array(15).fill(ask('answered-before'))), false);
  assert.equal(R.showsParts([ask('answered-before'), ask('answered')]), false);
  assert.deepEqual(R.cardAsks([ask('answered-before'), ask('no'), { ...ask('answered'), wants: false }]), [ask('no')]);
  assert.equal(R.showsParts([ask('answered-before'), ask('no')]), true, 'a miss always shows');
  // Only a conversation with an earlier reply asks for the words.
  assert.match(R.replyPartsPrompt(texts.reply, texts.messages, 'n', texts.earlier), /"covered_by":"\.\.\."/);
  assert.doesNotMatch(R.replyPartsPrompt(texts.reply, texts.messages, 'n'), /covered_by/);
});
