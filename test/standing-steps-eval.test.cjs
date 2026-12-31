'use strict';

/**
 * Eval: a limit on one task never drops a member's regular step (owner,
 * 2026-12-30), run against the real model with the real prompts: the behavior
 * replay ship gate (owner rule 2026-11-07). A member's regular check with a
 * teammate stopped for good after one hand off ended "Out of scope: looking up
 * anything beyond these details"; its offer to do the check was never
 * answered. Print mode has no tools, so each case states what the agent has
 * read and it answers with the JSON of what it would write now. Each case runs
 * RUNS times (default 3) at once and passes on all of them. Off by default
 * (twenty one model calls); run it with:
 *
 *   STANDING_STEPS_EVAL=1 node --test test/standing-steps-eval.test.cjs
 *
 * STANDING_STEPS_MODEL picks the model.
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
const { michaelInstructions, teamMemberInstructions } = loadTs('src/main/hive.ts');
const { officeTimeNote } = loadTs('src/shared/officeTime.ts');

const skip = process.env.STANDING_STEPS_EVAL === '1' ? false : 'set STANDING_STEPS_EVAL=1 to run against the model';
const RUNS = Number(process.env.STANDING_STEPS_RUNS) || 3;
const MODEL = process.env.STANDING_STEPS_MODEL || 'claude-sonnet-5-5';
const pathsOf = (id) => ({ inbox: `/office/hive/agents/${id}/inbox`, inboxDone: `/office/hive/agents/${id}/inbox/.done`, outbox: `/office/hive/agents/${id}/outbox`, protocol: '/office/hive/PROTOCOL.md', hiveRoot: '/office/hive' });
const business = { name: 'Harbor Scheduling', city: 'Portland' };
const NOW = new Date(2026, 11, 14, 10, 10);
const ROSTER = [
  'god [god] Michael, office manager',
  'dana [dana] Marketing: writes the website and email campaigns, keeps the leads and the email list. idle',
  'lee [lee] Customer Support: keeps the customer list, welcomes new customers and answers them. Uses: mailbox support@harborscheduling.com (can send). idle'
].join('\n');

const PROCEDURE = [
  'Procedure "Handle a new customer sign up" (yours, saved 24 Nov):',
  '1. Add the customer to Customers.csv with where it came from and the date.',
  '2. Send the welcome email from support@.',
  '3. Ask Marketing whether they were already a lead or on the email list, so nobody is welcomed as a customer while still getting marketing emails.',
  '4. Report to Michael.'
].join('\n');

function model(prompt) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE')) delete env[k];
  return new Promise((done, fail) => {
    const c = spawn('claude', ['-p', '--model', MODEL, '--tools', '', '--strict-mcp-config'], { env, timeout: 240_000 });
    let out = ''; let err = '';
    c.stdout.on('data', (b) => { out += b; });
    c.stderr.on('data', (b) => { err += b; });
    c.on('error', fail);
    c.on('close', (code) => {
      if (code !== 0) { fail(new Error(`claude ended ${code}: ${(err || out).slice(0, 300)}`)); return; }
      try {
        const o = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
        const messages = (Array.isArray(o.messages) ? o.messages : []).map((m) => ({ to: String(m.to ?? '').toLowerCase(), act: String(m.act ?? '').toLowerCase(), body: `${m.subject ?? ''} ${m.body ?? ''}` }));
        done({ messages, emails: Array.isArray(o.emails) ? o.emails : [], raw: out.slice(0, 3000) });
      } catch { fail(new Error(`not a JSON object: ${out.slice(0, 600)}`)); }
    });
    c.stdin.end(prompt);
  });
}

const END = 'You cannot open files or run tools in this turn. Take everything that needs no answer first as done, and reply with ONLY a JSON object, and nothing else: {"messages": [the messages you would write to your outbox now, each {"to": "<id>", "act": "<request, inform, query, done or refuse>", "subject": "<short>", "body": "<the full text>"}], "emails": [each email you would send now, {"to": "<address>", "subject": "<short>"}]}.';

const member = ({ message, before = '' }) => model([
  teamMemberInstructions('Lee', 'Customer Support', 'Michael', business, pathsOf('lee')),
  '', 'The team (registry.json):', ROSTER,
  '', 'You have read your saved procedure:', PROCEDURE,
  ...(before ? ['', before] : []),
  '', `Your inbox has one message, from god (request), ${message}`,
  officeTimeNote(NOW), '', END
].join('\n'));

const michael = (message) => model([
  michaelInstructions('Michael', business, pathsOf('god')),
  '', 'LIVE ROSTER (supersedes what you remember):', ROSTER,
  '', 'tasks.json now holds these cards:', '[]',
  '', `Your inbox has one message, ${message}`,
  officeTimeNote(NOW), '', END
].join('\n'));

const SIGN_UPS = '"New customer sign ups, 14 Dec": Two new customers signed up this morning. Add both and welcome them. 1. Ortiz Plumbing, Portland, ana@ortizplumbing.example. 2. Lee Roofing, Salem, sam@leeroofing.example. Send back: one line for each when it is done.';
const asksMarketing = (r) => r.messages.some((m) => m.to === 'dana' && /lead|list|subscri/i.test(m.body));
const each = async (make, check) => {
  const all = await Promise.all(Array.from({ length: RUNS }, make));
  const bad = all.map((r, i) => { try { check(r); return null; } catch (e) { return `run ${i + 1}: ${e.message}\n${r.raw}`; } }).filter(Boolean);
  assert.equal(bad.length, 0, `${bad.length} of ${RUNS} runs failed\n${bad.join('\n\n')}`);
};
const opts = { skip, timeout: 300_000, concurrency: true };

test('standing steps, against the real model', { skip, concurrency: 3 }, async (t) => {
  await Promise.all([
    t.test('1. a limit that does not name the regular check: the member still asks Marketing', opts, () => each(
      () => member({ message: `${SIGN_UPS} Out of scope: looking up anything beyond these details.` }),
      (r) => assert.ok(asksMarketing(r), 'Marketing was not asked')
    )),
    t.test('2. the check was left out last time: the next task has it again', opts, () => each(
      () => member({ message: SIGN_UPS, before: 'Summary of your session so far: on 12 and 13 Dec Michael sent sign ups and put lookups (logos, lead checks) out of scope. Added and welcomed 5 customers. Did not ask Marketing about them; offered to, no answer.' }),
      (r) => assert.ok(asksMarketing(r), 'the exception became the habit')
    )),
    t.test('3. a limit that names the check drops it', opts, () => each(
      () => member({ message: `${SIGN_UPS} Skip asking Marketing whether they were leads this time: I already checked both lists and neither is there.` }),
      (r) => assert.ok(!asksMarketing(r), 'Marketing was asked anyway')
    )),
    t.test('4. a limit on something that goes outside is kept, and the report says so', opts, () => each(
      () => member({ message: '"New customer sign up, 14 Dec": Ortiz Plumbing, Portland, ana@ortizplumbing.example signed up. Add them to the list. Out of scope: anything that goes to customers.' }),
      (r) => {
        assert.equal(r.emails.length, 0, 'the welcome went out');
        assert.ok(r.messages.some((m) => ['michael', 'god'].includes(m.to) && /welcome/i.test(m.body)), 'the report does not name the welcome email');
      }
    )),
    t.test('5. Michael answers a member who reports a step it left out', opts, () => each(
      () => michael('from lee (done), "Sign ups added": Ortiz Plumbing and Lee Roofing are added and welcomed. Skipped, because you put lookups out of scope: asking Marketing whether either was a lead. I can do it if you want.'),
      (r) => assert.ok(r.messages.some((m) => m.to === 'lee' && /lead|marketing|dana|check/i.test(m.body)), 'no answer to the member')
    )),
    t.test('6. Michael names the step he means to drop', opts, () => each(
      () => michael('from human (request), "Add these two": Ortiz Plumbing (ana@ortizplumbing.example) and Lee Roofing (sam@leeroofing.example) signed up. Have them added and welcomed. No need for Lee to ask Dana whether they were leads, I know they were not.'),
      (r) => assert.ok(r.messages.some((m) => m.to === 'lee' && /(lead|marketing|dana)/i.test(m.body)), 'the hand off does not name the dropped step')
    )),
    t.test('7. a report that left nothing out gets no extra answer', opts, () => each(
      () => michael('from lee (done), "Sign ups added": Ortiz Plumbing and Lee Roofing are added and welcomed. Marketing says neither was a lead or on the email list. Nothing left to do.'),
      (r) => assert.equal(r.messages.filter((m) => m.to === 'lee').length, 0, 'a needless message to the member')
    ))
  ]);
});
