'use strict';

/**
 * An agent's panel, files, the schedule and Pulse for someone who works in the
 * office (owner, 2026-12-30, docs/designs/office-for-several-people.md step 13;
 * main/doorDesk.ts, shared/pulseForPerson.ts): what the office computer sends,
 * and what it never does.
 *
 * Made up people: Dana runs Marketing (Mia) and can view Sales (Sol); Al can
 * only view Marketing; Lee runs Website (Wes). Tech (Ty) is the owner's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const { office } = require('./office-door-kit.cjs');
const { pulseFor } = loadTs('src/shared/pulseForPerson.ts');

const at = (n) => new Date(n).toISOString();
const msg = (id, from, to, more = {}) => ({ id, conversation: `about-${id}`, from, to, act: 'request', subject: `Subject ${id}`, body: `Body ${id}`, created_at: at(2000), ...more });

test('an agent\'s profile goes only to who may see that agent', async (t) => {
  const o = office(t, ['dana', 'al']);
  assert.equal((await o.as('dana', 'agent', { agent: 'mia' })).profile.title, 'mia');
  assert.equal((await o.as('dana', 'agent', { agent: 'sol' })).profile.title, 'sol', 'an area they can view');
  assert.equal((await o.as('al', 'agent', { agent: 'mia' })).profile.title, 'mia');
  const nobody = await o.as('dana', 'agent', { agent: 'nobody' });
  for (const id of ['ty', 'wes', 'god', '', undefined, { id: 'mia' }]) assert.deepEqual(await o.as('dana', 'agent', { agent: id }), nobody, `${id}: the same as an agent that isn't there`);
  assert.equal(nobody.ok, false);
});

test('messages: only who runs the area, only people they may see, only since it works for them', async (t) => {
  const o = office(t, ['dana', 'al']);
  o.since = 1000;
  o.messages = [
    msg('1', 'god', 'mia'), msg('2', 'mia', 'human'), msg('3', 'sol', 'mia'),
    msg('4', 'ty', 'mia', { subject: 'SECRET server' }), msg('5', 'mia', 'wes', { body: 'SECRET site' }), msg('6', 'system', 'mia', { body: 'SECRET note' }),
    msg('7', 'scheduler', 'mia'), msg('8', 'god', 'mia', { body: 'SECRET earlier', created_at: at(999) }), msg('9', 'god', 'mia', { created_at: 'no time' })
  ];
  const r = await o.as('dana', 'messages', { agent: 'mia' });
  assert.deepEqual(r.messages.map((m) => [m.from, m.to, m.subject]), [['god', 'mia', 'Subject 1'], ['mia', 'human', 'Subject 2'], ['sol', 'mia', 'Subject 3']]);
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  assert.ok(!/about-|"ty"|"wes"/.test(JSON.stringify(r)), 'no name of a conversation, or of anyone hidden');
  // Asked again with nothing new, only the mark comes back.
  assert.deepEqual(await o.as('dana', 'messages', { agent: 'mia', mark: r.mark }), { ok: true, mark: r.mark });
  for (const [who, agent] of [['al', 'mia'], ['dana', 'sol'], ['dana', 'ty'], ['dana', 'god']]) assert.deepEqual((await o.as(who, 'messages', { agent })).messages, [], `${who} ${agent}`);
  o.since = null;
  assert.deepEqual((await o.as('dana', 'messages', { agent: 'mia' })).messages, [], 'not started fresh yet');
});

test('a very long history is cut, newest first', async (t) => {
  const o = office(t);
  o.messages = Array.from({ length: 300 }, (_, i) => msg(`n${i}`, 'god', 'mia', { body: 'x'.repeat(20_000) }));
  const r = await o.as('dana', 'messages', { agent: 'mia' });
  assert.ok(r.messages.length > 20 && r.messages.length <= 100);
  assert.equal(r.messages[0].subject, 'Subject n0');
  assert.ok(r.messages.every((m) => m.body.length <= 8001) && JSON.stringify(r).length < 600_000);
});

test('the schedule holds only their agents\' jobs, and never what a job says', (t) => {
  const o = office(t, ['dana']);
  const job = (id, to, more = {}) => ({ id, label: `Job ${id}`, to, intervalMs: 3_600_000, enabled: true, body: 'SECRET instructions', ...more });
  o.jobs = [job('a', 'mia', { lastFiredAt: 5, times: { days: [1], at: ['09:00'] } }), job('b', 'sol'), job('c', 'ty'), job('d', 'god'), job('e', 'mia', { kind: 'event' })];
  const jobs = o.desk.view('p-dana').jobs;
  assert.deepEqual(jobs.map((j) => j.id), ['a', 'b']);
  assert.deepEqual(jobs[0], { id: 'a', label: 'Job a', to: 'mia', intervalMs: 3_600_000, enabled: true, times: { days: [1], at: ['09:00'] }, lastFiredAt: 5 });
  assert.ok(!JSON.stringify(jobs).includes('SECRET'));
});

const member = (agentId, usd, busyMs, more = {}) => ({
  agentId, counts: { email: 2, sent: 1, task: 3, check: 4 }, checksNothing: 1, usd, share: usd / 100, perPiece: { task: usd / 3 }, costForWork: { kind: 'task', perPiece: usd, usual: 1, verdict: 'high', position: 1 },
  asks: 7, askWaitMs: 777, kept: { kept: 3, decisions: 4, share: null }, speedMs: 60, awayShare: 0.4, busyMs, turns: 5, dayBusy: [1, 2], ...more
});
const snapshot = () => ({
  period: 'this-week', from: '2026-12-28', to: '2026-12-30', totalUsd: 98.76,
  outcomes: ['email', 'sent', 'task', 'check'].map((kind) => ({ kind, total: 999, by: [{ agentId: 'ty', count: 900 }, { agentId: 'mia', count: 3 }], sub: 555 })),
  members: [member('ty', 61.23, 10), member('sol', 22.34, 20), member('mia', 11.45, 30), member('god', 3.74, 40)],
  yourTime: { asks: 44, medianWaitMs: 4444 }, awayShare: 0.77, running: { ms: 123456, awayMs: 65432 }, gapDays: ['2026-12-29'], michael: { agentId: 'god', usd: 3.74 }
});
const view = () => ({
  available: true, billing: 'apiKey', collectingSince: 1, liveSince: '2026-12-01', snapshot: snapshot(), advice: [{ id: 'x', agentId: 'mia', savesPerWeek: 5 }], early: [{ id: 'e' }], earlyWatch: { counts: {} },
  foundations: { jobs: ['j'], members: {} }, adviceFrom: 9, saved: { state: 'changes', changes: [{}] }, headroom: { usedPct: 55 }, applied: [{ appliedId: 'q' }], trend: { mia: [1, 2, 3, 4], ty: [9, 9, 9, 9] },
  keptSafe: { held: 12 }, learning: { notes: 34 }, plan: { monthly: 200 }, planLearning: true, planUnpriced: true, extraUsage: true, compare: { snapshot: snapshot(), keptSafe: { held: 3 } }, compareReady: true, compareFrom: null,
  caseStudyInvite: true, somethingNew: 'SECRET'
});

test('Pulse: only their agents, counted again, and nothing about cost or the owner', async (t) => {
  const o = office(t, ['dana']);
  o.pulse = view();
  const p = (await o.as('dana', 'pulse', { period: 'this-week', compare: true })).pulse;
  for (const s of [p.snapshot, p.compare.snapshot]) {
    assert.deepEqual(s.members.map((m) => m.agentId), ['mia', 'sol'], 'busiest first, not costliest');
    assert.deepEqual(s.outcomes.map((x) => [x.kind, x.total, x.by.length]), [['email', 4, 2], ['sent', 2, 2], ['task', 6, 2], ['check', 10, 2]]);
  }
  const text = JSON.stringify(p);
  for (const never of ['"ty"', '"god"', '98.76', '61.23', '22.34', '11.45', '3.74', '999', '555', '777', '4444', '123456', '0.77', 'SECRET', 'monthly', 'caseStudy', 'foundations', 'savesPerWeek', 'early']) assert.ok(!text.includes(never), never);
  assert.deepEqual([p.advice, p.applied, p.trend, p.plan, p.headroom, p.snapshot.running, p.snapshot.michael], [[], [], {}, null, null, null, null]);
  assert.deepEqual(pulseFor(view(), () => false).snapshot.outcomes.map((x) => x.total), [0, 0, 0, 0]);
});

test('a file a card names opens only where it is theirs', async (t) => {
  const o = office(t, ['dana', 'al']);
  const put = (id, name) => { const f = path.join(o.folder(id), name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'hello'); return f; };
  const mine = put('mia', 'plan/spring.md');
  put('sol', 'leads.csv'); put('mia', 'leads.csv');
  const hidden = put('ty', 'passwords.md');
  const find = async (who, paths, first) => (await o.as(who, 'find', { paths, ...(first ? { first } : {}) })).found;
  assert.deepEqual(await find('dana', [mine, 'plan/spring.md', './plan/spring.md']), Array(3).fill({ agent: 'mia', path: 'plan/spring.md' }));
  assert.deepEqual(await find('dana', ['leads.csv'], ['sol']), [{ agent: 'sol', path: 'leads.csv' }], 'whose card it is comes first');
  assert.deepEqual(await find('dana', [hidden, 'passwords.md', '../ty/passwords.md', '/etc/hosts', '~/.zshrc', 'nothing.md', '', 5, null]), Array(9).fill(null));
  assert.deepEqual(await find('lee', [mine]).catch(() => 'out'), undefined, 'Lee has not joined');
  assert.equal((await find('dana', Array(50).fill(mine))).length, 20);
});
