'use strict';

/**
 * A person's stage decides who keeps them (docs/designs/contact-stage-keeper.md,
 * owner D3 and D5, 2026-12-14): Michael routes by each ask and the person's
 * stage, never by the open card; a member tells Michael when a person moves
 * outside its job; a job naming a role the team lacks names the work instead.
 * Prompt text only; the opt in eval (contact-stage-eval) replays the cases on
 * the model.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { CONTACT_STAGE_RULE, PROSPECT_ROUTING_RULE, REPLY_ASK_RULE, replyMemberRule, stageChangeMemberRule, REGULAR_STEPS_RULE, regularStepsMemberRule, missingRoleRule, michaelInstructions, teamMemberInstructions } = loadTs('src/main/hive.ts');

const paths = { inbox: 'i', inboxDone: 'd', outbox: 'o', protocol: 'p', hiveRoot: 'h' };
const business = { name: 'Northwind Cafe', city: 'Austin' };
const NO_DASHES = /[–—]| - /;

test('Michael routes by the stage, right after the prospect rule', () => {
  // Value: protects=Michael's prompt carries the stage rule beside the prospect rule; fails_when=the rule leaves the prompt or moves away from routing; why_new=a lead who said he uses the product stayed with Marketing's open card (owner, 2026-12-14); seam=none; no_claim=Michael's live routing (prompt text only)
  const text = michaelInstructions('Michael', business, paths);
  assert.ok(text.includes(PROSPECT_ROUTING_RULE + ' ' + CONTACT_STAGE_RULE), 'right after the prospect rule');
});

test('the stage rule moves the person in one turn, splits mixed asks and never holds', () => {
  // Value: protects=each part of D3 part 2 and D5 stays in the rule; fails_when=a clause is dropped; why_new=Michael kept a new customer with the open card and told Customer Support to hold; seam=none; no_claim=none beyond protects
  assert.match(CONTACT_STAGE_RULE, /for each relationship they have with the business \(prospect, customer, partner, supplier, candidate\), by the member whose role covers that relationship/);
  assert.match(CONTACT_STAGE_RULE, /not by who has an open card for them/);
  assert.match(CONTACT_STAGE_RULE, /a prospect now buys, books, signs or says they use what the business offers, unless the business dictionary defines a customer otherwise/, 'D5');
  assert.match(CONTACT_STAGE_RULE, /as new to that record, with the link and what the old keeper knew, and no hold/);
  assert.match(CONTACT_STAGE_RULE, /tell the old keeper to close their row with the new stage, the date and who keeps them now, and to stop their standing follow ups for that relationship/);
  assert.match(CONTACT_STAGE_RULE, /so an open card keeps only its own ask/);
  assert.match(CONTACT_STAGE_RULE, /add the change to each affected card's timeline/);
  assert.match(CONTACT_STAGE_RULE, /Start each of those messages "Stage change:"/, 'so the hive log shows them');
  assert.match(CONTACT_STAGE_RULE, /the old keeper keeps the closed row, and only work that still needs someone goes to When no one fits/);
  assert.doesNotMatch(CONTACT_STAGE_RULE, NO_DASHES);
});

test('the prospect rule ends when they buy, book, sign or start using', () => {
  // Value: protects=a prospect stops being one; fails_when=the definition loses its end; why_new=the prospect rule had no end, so a customer stayed Sales work (2026-12-14); seam=none; no_claim=none beyond protects
  assert.match(PROSPECT_ROUTING_RULE, /^A prospect, someone who has not yet bought, booked, signed or started using what the business offers and is deciding whether to/);
});

test('every member tells Michael when a person moves outside its job, and names work, not a missing role', () => {
  // Value: protects=members carry D3 parts 1 and 3; fails_when=either leaves the member prompt or loses a clause; why_new=the card holder never asked whether a person was still theirs, and a report named a Sales Director the team never hired (2026-12-14); seam=none; no_claim=a member's live behavior
  const text = teamMemberInstructions('Sam', 'Marketing Lead', 'Michael', business, { inbox: 'IN', inboxDone: 'DONE', outbox: 'OUT', protocol: 'p', hiveRoot: 'h' });
  const stage = stageChangeMemberRule('Michael');
  const missing = missingRoleRule('Michael');
  assert.ok(text.includes(stage), 'stage change rule');
  assert.ok(text.includes(missing), 'missing role rule');
  assert.ok(text.indexOf(stage) > text.indexOf('Feedback from outside and news for another role\'s record'), 'beside the outside feedback rule');
  assert.match(stage, /a prospect now buys, books, signs or says they use what the business offers; a customer leaves; a candidate accepts/);
  assert.match(stage, /tell Michael in your next message, with the email's link, what is still open on your card and what you would hand over/);
  assert.match(stage, /What counts as a customer follows the business dictionary when it defines one/);
  assert.match(stage, /Hand nothing on yourself: keep doing only your open step until Michael answers\. Report each change once\./);
  assert.match(missing, /When your job names a role the team does not have \(like "leads to Sales Director" with no one in Sales\), name the work, not the missing role/);
  for (const s of [stage, missing]) assert.doesNotMatch(s, NO_DASHES);
});

// docs/designs/email-reply-ownership.md (owner R1, D3, D4, D5, D6, 2026-12-17):
// an email from a person that is not a question still gets a reply.
test('Michael asks one member to reply to an email nobody answered, after the feeling news rule', () => {
  // Value: protects=praise, complaints and offers nobody answered get one reply request; fails_when=a clause leaves Michael's prompt; why_new=Brad's praise was only filed on 8, 14 and 17 Dec; seam=none; no_claim=model behavior (contact-stage-eval cases 7 to 13)
  const text = michaelInstructions('Michael', business, paths);
  assert.ok(text.includes('that does not make them the keeper of any record. ' + REPLY_ASK_RULE), 'beside the feeling news hand off');
  assert.match(REPLY_ASK_RULE, /does not say a reply went out or is being written, ask one member to reply, with the email's link as written/, 'O2: a missing status still asks');
  assert.match(REPLY_ASK_RULE, /a customer before a lead or partner; a lead or partner by the prospect rule above\), else the member who read the email, saying the owner's rules assign it to them/, 'O6 order, D5, O7');
  assert.match(REPLY_ASK_RULE, /Ask once per email: that member writes one reply covering every part of it, and when the same member also gets the feeling news, put both in one request/, 'F3, E3');
  assert.match(REPLY_ASK_RULE, /Ask for no reply to words quoted from an email the office already answered, or to an answer to our own thank you that asks nothing/, 'O5, O13');
  assert.match(REPLY_ASK_RULE, /ask the member who reads that mailbox to send it word for word as a reply to that email, as its Sending setting allows and with any promises lines, and tell the writer how it went/, 'D4, O1, O3');
  assert.match(REPLY_ASK_RULE, /put it on Needs you now, in this turn, as an ask with options, never as a notice and without waiting for its reply/, 'O4: the card does not wait for the reply text');
  assert.match(REPLY_ASK_RULE, /add that text to that ask so it goes with the owner's answer, folding the reply's promise into that card; after the answer, ask that member to send it, or the changed version/, 'D6, O12');
  assert.doesNotMatch(REPLY_ASK_RULE, NO_DASHES);
});

test('every member says whether a reply went out, replies in the thread as Sending allows, and holds an offer reply', () => {
  // Value: protects=the member side of replies reaches every member; fails_when=a clause leaves the member protocol; why_new=no member rule covered replies to praise or offers; seam=none; no_claim=model behavior
  const text = teamMemberInstructions('Kelly', 'Customer Support', 'Michael', business, paths);
  const rule = replyMemberRule('Michael');
  assert.ok(text.includes(rule), 'in the member protocol');
  assert.ok(text.indexOf(rule) > text.indexOf('Feedback from outside and news for another role'), 'right after the feedback rule');
  assert.match(rule, /check its thread and the sent folder first and say whether a reply went out/, 'rule 1, O11');
  assert.match(rule, /When your role answers that person and you read that mailbox, reply yourself and say so, except to an offer/, 'O11');
  assert.match(rule, /An offer \(a partnership, a deal, an introduction\) is an ask for the owner, never a notice/, 'O4');
  assert.match(rule, /Never promise money, a refund, a credit, a date or a yes the owner has not given, and set promises/, 'F4');
  assert.match(rule, /with reply_to when you read the mailbox it came to, or by proposing with answers set to its link when you may propose from that mailbox. Otherwise send Michael the reply's exact text, its promises lines and the email's link/, 'D4, O1');
  assert.match(rule, /A reply to an offer under Can send also goes to Michael as text, never sent/, 'D6');
  assert.match(rule, /send it as written, not a new reply/, 'O14');
  assert.doesNotMatch(rule, NO_DASHES);
});

// ── Every part of a message (docs/designs/mixed-topic-messages.md, T5) ───────

test('rule 14 names every way a reply covers a part, and every agent and channel (R1, R3, A7)', () => {
  // Value: protects=the house rule and the app's check agree on what covers a part; fails_when=a state is added to the check but not the rule, or the rule narrows to email; why_new=R3, A7; seam=none
  const { EVERY_PART_HOUSE_RULE, OFFICE_HOUSE_RULES } = loadTs('src/main/hive.ts');
  const { PART_STATES } = loadTs('src/shared/replyParts.ts');
  assert.ok(OFFICE_HOUSE_RULES.split('\n').includes(EVERY_PART_HOUSE_RULE));
  assert.match(EVERY_PART_HOUSE_RULE, /^14\. /);
  const said = {
    answered: /answer it/, acknowledged: /say what happens next and when \(a bare "we got your message" is not enough\)/,
    declined: /say no to it and why/, 'answered-before': /A part an earlier reply in the same conversation already answered needs nothing new/,
    no: /A part skipped with no reason is the failure/, 'not-checked': /A part sent as a picture, voice note or file still counts/
  };
  assert.deepEqual(Object.keys(said).sort(), [...PART_STATES].sort(), 'a new state needs its words in rule 14');
  for (const st of PART_STATES) assert.match(EVERY_PART_HOUSE_RULE, said[st], st);
  assert.match(EVERY_PART_HOUSE_RULE, /from anyone \(the owner, Michael, a teammate, a customer\) and on any channel/);
  assert.match(EVERY_PART_HOUSE_RULE, /write the whole reply again covering it/);
  assert.match(EVERY_PART_HOUSE_RULE, /A question of your own in the reply is fine and is never a skipped part/);
  assert.doesNotMatch(EVERY_PART_HOUSE_RULE, /[–—]| - /);
});

test('Michael hands on every part and names one writer; members list parts, report each, and feed the writer (R2a, D8, S18, S19, S23)', () => {
  // Value: protects=a mixed message gets every part handed on and one reply; fails_when=a rule drops out of a prompt; why_new=R2a, D8, S18, S19, S23; seam=none
  const { MESSAGE_PARTS_RULE, messagePartsMemberRule } = loadTs('src/main/hive.ts');
  const michael = michaelInstructions('Michael', business, paths);
  assert.ok(michael.includes(' ' + CONTACT_STAGE_RULE + ' ' + MESSAGE_PARTS_RULE + ' '));
  assert.match(MESSAGE_PARTS_RULE, /Give each part that needs work to the member whose role covers it, in this turn/);
  assert.match(MESSAGE_PARTS_RULE, /name one member to write the sender's one reply covering every part: one who can reply on that channel and mailbox \(on WhatsApp, the member who has WhatsApp\)/);
  assert.match(MESSAGE_PARTS_RULE, /Never ask two members to reply to the same message\./);
  const member = teamMemberInstructions('Pam', 'Marketing', 'Michael', business, paths);
  assert.ok(member.includes(messagePartsMemberRule('Michael')));
  assert.match(messagePartsMemberRule('Michael'), /list its parts first; one message can hold several unrelated asks/);
  assert.match(messagePartsMemberRule('Michael'), /say for each part of the request whether it is done, handed on, asked about, waiting until a time, or skipped and why/);
  assert.match(messagePartsMemberRule('Michael'), /send that teammate what your part needs said and by when, and do not reply to that message yourself/);
  assert.match(member, /Do not report the same feeling or item again: keep what you reported in your memory notes\. A request or question in that message is not feeling news: always hand it on, even when the feeling repeats\./);
  for (const t of [MESSAGE_PARTS_RULE, messagePartsMemberRule('Michael')]) assert.doesNotMatch(t, /[–—]| - /);
});

test('a limit on one hand off never drops a regular step, and Michael answers a reported one', () => {
  // Value: protects=a member's regular check with a teammate keeps running after one hand off with a limit; fails_when=either side of the rule leaves its prompt, sits away from the hand off wording, or names a person or record; why_new=a check stopped for good on 2026-12-29; seam=prompt text, the real behavior is test/standing-steps-eval.test.cjs
  const michael = michaelInstructions('Olive', { name: 'Harbor Scheduling' }, paths);
  assert.ok(michael.includes('and what is out of scope. ' + REGULAR_STEPS_RULE + ' '), 'right after the hand off says what is out of scope');
  assert.match(REGULAR_STEPS_RULE, /covers that hand off only/);
  assert.match(REGULAR_STEPS_RULE, /name the step and say whether for this time or for good/);
  assert.match(REGULAR_STEPS_RULE, /answer that member in the same turn/);
  const rule = regularStepsMemberRule('Olive');
  assert.ok(teamMemberInstructions('Lee', 'Customer Support', 'Olive', { name: 'Harbor Scheduling' }, paths).includes(rule));
  assert.match(rule, /only when it names that step/);
  assert.match(rule, /The next request of that kind gets every regular step again/);
  for (const text of [REGULAR_STEPS_RULE, rule]) {
    assert.doesNotMatch(text, NO_DASHES);
    assert.doesNotMatch(text, /\b(Michael|Kelly|Ryan|lead|customer)\b/i, 'names nobody and no one kind of record');
  }
});
