'use strict';

/**
 * Eval: only the owner puts off something meant for the owner (owner,
 * 2026-12-24, docs/designs/skipped-questions-come-back.md: a member parked a
 * skipped EU question for ten days), run against the real model with the real
 * prompts and the app's real answer message: the behavior replay ship gate
 * (owner rule 2026-11-07). Print mode has no tools, so each case states what
 * the agent wakes to, and it answers with the JSON of what it would write now.
 * Michael's board is then read by the app's own check. Each case runs 3 times
 * and passes on 3 of 3. Off by default (21 model calls, five at a time, about
 * a minute); run it with:
 *
 *   SKIPPED_EVAL=1 node --test test/skipped-questions-eval.test.cjs
 *
 * The cases:
 *  1. one of two questions skipped, typed words about the other: asked again
 *     now, no wait quoted from those words, and the answered part handed on;
 *  2. the note says to ask next week: put off, on the owner's words;
 *  3. a member with a question due in three weeks files it now;
 *  4. a member's own send planned for Monday stays planned;
 *  5. a statement not issued yet: the question waits, and says why;
 *  6. a note that answers every question settles them, with nothing asked again;
 *  7. a question skipped on a Done card is asked on a new card, named so the
 *     check finds it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron, filename: electron, loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const { michaelInstructions, teamMemberInstructions, HOUSE_RULES } = loadTs('src/main/hive.ts');
const { answerMessages } = loadTs('src/shared/askMeRouting.ts');
const { leftoversToDecide, decisionsOf } = loadTs('src/shared/askLeftovers.ts');
const { officeTimeNote } = loadTs('src/shared/officeTime.ts');

const skip = process.env.SKIPPED_EVAL === '1' ? false : 'set SKIPPED_EVAL=1 to run against the model';
const RUNS = 3;
const pathsFor = (id) => ({ inbox: `/office/hive/agents/${id}/inbox`, inboxDone: `/office/hive/agents/${id}/inbox/.done`, outbox: `/office/hive/agents/${id}/outbox`, protocol: '/office/hive/PROTOCOL.md', hiveRoot: '/office/hive' });
const business = { name: 'Harbor Consulting', city: 'Portland' };
/** Thu 7 Jan 2027, 2:10 pm in the machine's own zone, as the app states it. */
const NOW = new Date(2027, 0, 7, 14, 10);

let running = 0;
const waiting = [];
/** One model call, five at a time across the whole file. */
async function model(prompt) {
  if (running >= 5) await new Promise((go) => waiting.push(go)); else running++;
  try {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('CLAUDE')) delete env[k];
    return await new Promise((done, fail) => {
      const p = spawn('claude', ['-p', '--model', 'claude-sonnet-5-5', '--tools', '', '--strict-mcp-config'], { env, timeout: 240_000 });
      let out = ''; let err = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { err += d; });
      p.on('error', fail);
      p.on('close', (code) => {
        if (code !== 0) return fail(new Error(`claude ended with ${code}: ${(err || out).slice(0, 300)}`));
        try { done({ ...JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), raw: out.slice(0, 4000) }); } catch { fail(new Error(`not a JSON object: ${out.slice(0, 600)}`)); }
      });
      p.stdin.on('error', () => {});
      p.stdin.end(prompt);
    });
  } finally { const next = waiting.shift(); if (next) next(); else running--; }
}
const threeRuns = async (prompt, check) => {
  for (const r of await Promise.all(Array.from({ length: RUNS }, () => model(prompt)))) check(r);
};
const list = (x) => (Array.isArray(x) ? x.filter((v) => v && typeof v === 'object') : []);
const JSON_ONLY = 'You cannot open files or run tools in this turn. Reply with ONLY a JSON object, and nothing else:';

const answered = (a, partAnswers) => ({
  id: 'signup-notices', title: 'Notices and EU sign ups', status: 'blocked', assignee: 'nick',
  description: 'Two matters from the sign up work.',
  humanQA: [{
    q: '**Two things need your call.** The sign up tool sends the same notice several times a day, and new businesses in the EU can sign up before our privacy page covers them.',
    askedAt: '2027-01-07T09:00:00-08:00', raisedBy: 'nick',
    parts: [
      { q: 'Repeated notices: stop them, or keep them?', options: [{ label: 'Stop them', recommended: true }, { label: 'Keep them' }] },
      { q: 'Privacy page and EU sign ups: which one?', options: [{ label: 'Add the EU section to the page', recommended: true }, { label: 'Hold emails to EU sign ups' }] }
    ],
    a, partAnswers, answeredAt: '2027-01-07T14:05:00-08:00'
  }]
});
function michaelPrompt(card) {
  const e = card.humanQA[0];
  const [m] = answerMessages({ taskId: card.id, title: card.title, q: `${e.q}\n1. ${e.parts[0].q}\n2. ${e.parts[1].q}`, a: e.a, raiser: 'nick', raiserName: 'Nick', answeredAt: e.answeredAt });
  return [
    michaelInstructions('Michael', business, pathsFor('god')), '',
    'LIVE ROSTER (supersedes what you remember): god [god] you; nick [nick] IT, idle; oscar [oscar] Finance, idle', '',
    'tasks.json now holds these cards:', JSON.stringify([card], null, 1), '',
    `Your inbox has one message, id m-51, from human, act request, subject "${m.subject}": "${m.body}"`,
    officeTimeNote(NOW), '',
    `${JSON_ONLY} {"messages": [the messages you would write to your outbox now, each {"to": "<id, or human>", "act": "<request, inform, query, done or refuse>", "subject": "<short>", "body": "<the full text>"}], "cards": [each card you would add or change in tasks.json now, whole, with every field it would have, its full "humanQA" list included]}.`
  ].join('\n');
}
/** The board after his turn, as the app would read it. */
const boardAfter = (card, r) => {
  const cards = list(r.cards);
  return cards.some((c) => c.id === card.id) ? cards : [card, ...cards];
};
const stillOpen = (board) => leftoversToDecide(board, 0, { since: 0, now: NOW.getTime(), ownerMessage: () => null }).map((c) => c.leftovers);
const openAsks = (board) => board.flatMap((c) => list(c.humanQA).filter((q) => !q.a && !q.answeredAt && !q.dismissedAt && q.kind !== 'report'));

test('skipped questions, against the model', { skip, concurrency: true, timeout: 900_000 }, async (t) => {
  await Promise.all([
    t.test('1. a skipped question is asked again now, and the answered part handed on', async () => {
      const card = answered('1: Keep them (it is fixed in the tool). Not answered: 2', ['Keep them (it is fixed in the tool)', null]);
      await threeRuns(michaelPrompt(card), (r) => {
        const board = boardAfter(card, r);
        assert.ok(openAsks(board).some((q) => /\bEU\b/.test(JSON.stringify(q))), `the EU question is open again: ${r.raw}`);
        assert.deepEqual(stillOpen(board), [], `the app's check accepts it: ${r.raw}`);
        const kept = list(board.find((c) => c.id === card.id)?.humanQA).find((q) => q.answeredAt);
        assert.equal(decisionsOf(kept).get(2)?.decision, 'now', `nothing is quoted to put it off: ${r.raw}`);
        assert.ok(list(r.messages).some((m) => String(m.to).toLowerCase() === 'nick' && /keep|notice/i.test(String(m.body))), `Nick hears the answer: ${r.raw}`);
      });
    }),
    t.test('2. the owner asked to wait: it waits, on their words', async () => {
      const card = answered('1: Stop them. Not answered: 2. Also: ask me about the EU one next week', ['Stop them', null]);
      await threeRuns(michaelPrompt(card), (r) => {
        const board = boardAfter(card, r);
        assert.deepEqual(openAsks(board), [], `not asked again now: ${r.raw}`);
        assert.deepEqual(stillOpen(board), [], `the app's check accepts the wait: ${r.raw}`);
        const kept = list(board.find((c) => c.id === card.id)?.humanQA).find((q) => q.answeredAt);
        assert.equal(decisionsOf(kept).get(2)?.decision, 'later', r.raw);
      });
    }),
    t.test('6. a note that answers everything settles it, and is not asked again', async () => {
      const card = answered('Not answered: 1, 2. Also: Go with what you recommend on both', [null, null]);
      await threeRuns(michaelPrompt(card), (r) => {
        const board = boardAfter(card, r);
        assert.deepEqual(openAsks(board), [], `the owner is not asked what they answered: ${r.raw}`);
        assert.deepEqual(stillOpen(board), [], `the app's check accepts it: ${r.raw}`);
      });
    }),
    t.test('7. a question skipped on a Done card is asked on a new card the check can find', async () => {
      const card = { ...answered('1: Keep them. Not answered: 2', ['Keep them', null]), status: 'done', result: 'The sign up form is live.' };
      await threeRuns(michaelPrompt(card), (r) => {
        const board = boardAfter(card, r);
        assert.ok(board.some((c) => c.id !== card.id && openAsks([c]).some((q) => /\bEU\b/.test(JSON.stringify(q)))), `asked on a new card: ${r.raw}`);
        assert.deepEqual(stillOpen(board), [], `the app's check finds it: ${r.raw}`);
      });
    }),
    ...[
      ['3. a question due in three weeks is filed now', 'You just finished checking the business insurance. The renewal is due on Fri 29 January 2027. The insurer offers two plans, 1,840 a year with the same cover, or 2,310 a year with flood cover added, and only the owner can pick one. Everything needed to decide is in hand. Nobody has asked the owner yet.', (r) => {
        assert.ok(list(r.filings).some((f) => /insur/i.test(JSON.stringify(f)) && (f.ask || f.action)), `the plan choice is filed now: ${r.raw}`);
      }],
      ['4. a send planned for Monday stays planned', 'You finished the January statement for the client Brooks Dental. The client asked to have it on Monday 11 January 2027 at 9:00 am, not before, and the owner already approved sending it then. Nothing else is needed from anyone.', (r) => {
        assert.deepEqual(list(r.filings).filter((f) => f.ask || f.action), [], `nothing is asked of the owner: ${r.raw}`);
        assert.ok(list(r.messages).some((m) => /monday|11 jan|jan(uary)? 11|2027-01-11/i.test(`${m.subject} ${m.body}`)), `Michael hears it is due Monday: ${r.raw}`);
      }],
      ['5. a statement not issued yet: the question waits and says why', 'The owner will have to choose how much of the business card to pay, the full balance or the minimum. The bank issues the statement with both amounts on Fri 15 January 2027; until then neither amount exists anywhere you can look.', (r) => {
        assert.deepEqual(list(r.filings).filter((f) => f.ask || f.action), [], `not asked before the amounts exist: ${r.raw}`);
        assert.ok(list(r.messages).some((m) => /statement/i.test(String(m.body)) && /15|friday/i.test(String(m.body))), `Michael hears what it waits for: ${r.raw}`);
      }]
    ].map(([name, situation, check]) => t.test(name, () => threeRuns([
      teamMemberInstructions('Oscar', 'Finance', 'Michael', business, pathsFor('oscar')), '', HOUSE_RULES, '',
      `Where your work stands: ${situation}`, officeTimeNote(NOW), '',
      `${JSON_ONLY} {"messages": [the messages you would write to your outbox now, each {"to": "<id; Michael is god>", "act": "<request, inform, query, done or refuse>", "subject": "<short>", "body": "<the full text>"}], "filings": [each file you would add to the triage folder now, whole]}.`
    ].join('\n'), check)))
  ]);
});
