'use strict';

/**
 * Which of Michael's job change asks become a job change card on Needs you
 * (docs/designs/job-change-after-assignment.md, review M3, M5, M8). A bad one
 * is still shown, as an ordinary question, never dropped.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { jobChangeAsk, jobChangeProblem, sortJobChangeAsks, JOB_CHANGE_DUTY_MIN, JOB_CHANGE_DUTY_MAX } = loadTs('src/shared/askMeRouting.ts');

const team = [
  { id: 'god', name: 'Michael', isGod: true },
  { id: 'helper', name: 'Angela', isAssistant: true },
  { id: 'ryan', name: 'Ryan' },
  { id: 'pam', name: 'Pam' },
  { id: 'research', name: 'Pete' }
];
const duty = 'Follow up replies from leads within a day and book the demo.';
const ask = (o = {}) => ({ kind: 'job-change', member: 'ryan', duty, q: '**Ryan now follows up leads.**', askedAt: '2026-12-10T10:00:00Z', raisedBy: 'god', ...o });

test('a job change ask is read only from its own kind with a member and a duty', () => {
  // Value: protects=only kind job-change with string member and duty is read as one; fails_when=another kind or a missing field is taken as a job change; why_new=new predicate; seam=none; no_claim=none beyond protects
  assert.deepEqual(jobChangeAsk(ask()), { member: 'ryan', duty });
  assert.equal(jobChangeAsk(ask({ kind: 'foundation' })), null);
  assert.equal(jobChangeAsk(ask({ member: 7 })), null);
  assert.equal(jobChangeAsk(ask({ duty: undefined })), null);
  assert.equal(jobChangeAsk(null), null);
  assert.deepEqual(jobChangeAsk(ask({ member: ' ryan ', duty: `  ${duty}  ` })), { member: 'ryan', duty });
});

test('a job change ask names a current member who is not Michael or his assistant, with a duty that fits', () => {
  // Value: protects=cards only for members whose job the owner can change; fails_when=Michael, the assistant, an unknown or archived id, or a duty out of bounds passes; why_new=new check (M3: Research may get one); seam=none; no_claim=none beyond protects
  assert.equal(jobChangeProblem({ member: 'ryan', duty }, team), null);
  assert.equal(jobChangeProblem({ member: 'research', duty: 'Watch competitor prices each week and say what moved.' }, team), null);
  assert.equal(jobChangeProblem({ member: 'god', duty }, team), 'lead');
  assert.equal(jobChangeProblem({ member: 'helper', duty }, team), 'lead');
  assert.equal(jobChangeProblem({ member: 'kevin', duty }, team), 'unknown-member');
  assert.equal(JOB_CHANGE_DUTY_MIN, 10);
  assert.equal(JOB_CHANGE_DUTY_MAX, 600);
  assert.equal(jobChangeProblem({ member: 'ryan', duty: 'x'.repeat(9) }, team), 'duty-short');
  assert.equal(jobChangeProblem({ member: 'ryan', duty: 'x'.repeat(10) }, team), null);
  assert.equal(jobChangeProblem({ member: 'ryan', duty: 'x'.repeat(600) }, team), null);
  assert.equal(jobChangeProblem({ member: 'ryan', duty: 'x'.repeat(601) }, team), 'duty-long');
});

test('a duty names roles, never teammates', () => {
  // Value: protects=a job never bakes in a teammate's name (it goes stale on rename); fails_when=a duty naming a member passes; why_new=owner rule, no agent names in job text; seam=none; no_claim=none beyond protects
  assert.equal(jobChangeProblem({ member: 'pam', duty: 'Send lead mail to Ryan for follow up.' }, team), 'names-someone');
  assert.equal(jobChangeProblem({ member: 'pam', duty: 'Tell Michael when a lead replies.' }, team), null, 'the manager\'s name may stay');
  assert.equal(jobChangeProblem({ member: 'pam', duty: 'Ask Angela to book the room for each demo.' }, team), 'names-someone');
  assert.equal(jobChangeProblem({ member: 'pam', duty: 'Send lead mail to sales and marketing for follow up.' }, team), null);
  assert.equal(jobChangeProblem({ member: 'pam', duty: 'Keep the pamphlet stock list current.' }, team), null, 'a name inside a word is not a name');
});

test('one card per member: the oldest open job change ask, later ones are questions', () => {
  // Value: protects=the owner reviews one change per member and a second ask is still shown; fails_when=two cards draw for one member or the later one vanishes; why_new=M8; seam=none; no_claim=none beyond protects
  const rows = [
    { key: 'b#0', ask: ask({ askedAt: '2026-12-10T12:00:00Z' }) },
    { key: 'a#0', ask: ask({ askedAt: '2026-12-10T09:00:00Z' }) },
    { key: 'c#1', ask: ask({ member: 'pam', duty: 'Send lead mail to sales and marketing.' }) },
    { key: 'd#0', ask: ask({ member: 'god' }) },
    { key: 'e#0', ask: { q: 'An ordinary question', raisedBy: 'god' } }
  ];
  const { cards, questions } = sortJobChangeAsks(rows, team);
  assert.deepEqual(cards.map((r) => r.key), ['a#0', 'c#1']);
  assert.deepEqual(questions.map((q) => [q.row.key, q.reason]), [['d#0', 'lead'], ['b#0', 'second-ask']]);
});

test('Michael is told once why a job change ask is shown as a question', () => {
  // Value: protects=each bad job change ask gets one note to Michael with its reason; fails_when=a note repeats every tick, is skipped, or a valid ask gets one; why_new=E2 (main board pass); seam=none; no_claim=delivery (guardBoard wiring checked by source)
  const { jobChangeAskNotes } = loadTs('src/shared/askMeRouting.ts');
  const cards = [
    { id: 'leads', humanQA: [ask(), ask({ askedAt: '2026-12-10T12:00:00Z' })] },
    { id: 'mine', humanQA: [ask({ member: 'god' })] },
    { id: 'done-one', humanQA: [ask({ member: 'kevin', a: 'Used: ok' })] },
    { id: 'plain', humanQA: [{ q: 'Which vendor?' }] }
  ];
  const notes = jobChangeAskNotes(cards, team, new Set());
  assert.deepEqual(notes.map((n) => [n.key, n.taskId, n.reason]), [['mine#0', 'mine', 'lead'], ['leads#1', 'leads', 'second-ask']]);
  for (const n of notes) {
    assert.match(n.subject, /Job change ask/);
    assert.match(n.body, /The owner sees it as an ordinary question/);
    assert.doesNotMatch(n.body, /[–—]/);
  }
  assert.match(notes[1].body, /Ryan already has an open job change ask/);
  assert.deepEqual(jobChangeAskNotes(cards, team, new Set(['mine#0', 'leads#1'])), [], 'told once');
});

test('the board pass sends the job change notes and remembers them', () => {
  // Value: protects=guardBoard calls jobChangeAskNotes, posts to Michael, logs and records the key; fails_when=the wiring is removed; why_new=E2; seam=none; no_claim=runtime timing of the tick
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/main/hive.ts'), 'utf8');
  const guard = src.slice(src.indexOf('private guardBoard(): void {'), src.indexOf('const reminders = dueReminders('));
  assert.match(guard, /jobChangeAskNotes\(/);
  assert.match(guard, /jobChangeTold/);
  assert.match(guard, /kind: 'job-change-ask-invalid'/);
  assert.match(src, /jobChangeTold: before\.jobChangeTold|before\.jobChangeTold \? \{ jobChangeTold/);
});

test('archiving a member withdraws the job change ask Michael raised for them', async (t) => {
  // Value: protects=a job change card leaves Needs you when its member is deleted; fails_when=memberDeleted only looks at who raised an ask; why_new=M9 (Michael raises these as god); seam=none; no_claim=none beyond protects
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const electron = require.resolve('electron');
  require.cache[electron] = require.cache[electron] || { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
  const { HiveManager } = loadTs('src/main/hive.ts');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-jobchange-del-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'ryan', name: 'Ryan', provider: 'claude', cwd: home });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', provider: 'claude', cwd: home });
  fs.writeFileSync(path.join(home, 'hive', 'tasks.json'), JSON.stringify({ tasks: [
    { id: 'ryan-job', title: 'Change to Ryan\'s job', status: 'blocked', assignee: 'ryan', humanQA: [ask()] },
    { id: 'pam-job', title: 'Change to Pam\'s job', status: 'blocked', assignee: 'ryan', humanQA: [ask({ member: 'pam', duty: 'Send lead mail to sales and marketing.' })] }
  ] }));
  const r = hive.memberDeleted('pam');
  assert.equal(r.withdrawn, 1);
  const cards = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(home, 'hive', 'tasks.json'), 'utf8')).tasks.map((c) => [c.id, c]));
  assert.equal(cards['pam-job'].humanQA[0].dismissedBy, 'member-deleted');
  assert.equal(cards['ryan-job'].humanQA[0].dismissedAt, undefined);
});

test('the answer to a job change ask goes to Michael, on the member\'s card', () => {
  // Value: protects=Used or Not now reaches Michael, who closes the card and tells the member; fails_when=the answer goes to the member the card is assigned to; why_new=outside voice OV1 claimed it would go to the member (disproved, now pinned); seam=none; no_claim=delivery
  const { raiserOf, answerMessages, MICHAEL_ID } = loadTs('src/shared/askMeRouting.ts');
  const raiser = raiserOf(ask(), { assignee: 'ryan' }, new Set(['god', 'ryan']));
  assert.equal(raiser, MICHAEL_ID);
  const [m] = answerMessages({ raiser, raiserName: 'Michael', taskId: 'ryan-job', title: 'Change to Ryan\'s job', q: ask().q, a: 'Used: Ryan\'s job now covers it.' });
  assert.equal(m.to, MICHAEL_ID);
});

test('Needs you draws the job change card for a valid ask and answers it like any ask', () => {
  // Value: protects=the oldest valid ask per member becomes the card, wearing the member's department, answered through sendAnswer; fails_when=the card is not drawn, a bad ask is drawn as the card, or the answer skips the usual path; why_new=T4; seam=source pin; no_claim=layout
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/components/AskMeTab.tsx'), 'utf8');
  assert.match(src, /const jobCards = new Set\(sortJobChangeAsks\(asks, agents\)\.cards\.map\(\(r\) => r\.key\)\);/);
  assert.match(src, /if \(jobCards\.has\(r\.key\)\) return deptOf\(jobChangeAsk\(r\.ask\)\?\.member\);/);
  assert.match(src, /<JobChangeAskCard[\s\S]*?onAnswer=\{\(text\) => sendAnswer\(row, text\)\}/);
});

test('the card runs the duty as an owner change, saves through the shared steps, and answers what was decided', () => {
  // Value: protects=E1 (no update flag, Edit agent's run), M2 overlap note, E3 no second task, the duty in the change history, Used after the save, Not now saves nothing, M6 one time work, M10 a failed answer goes again without a second save; fails_when=any of those wires is dropped; why_new=T4, T5; seam=source pin; no_claim=what Claude writes
  const fs = require('node:fs');
  const path = require('node:path');
  const card = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/components/JobChangeAskCard.tsx'), 'utf8');
  assert.match(card, /const job = useJobChange\(member\);/);
  assert.match(card, /run=\{\(r\) => job\.run\(\{ \.\.\.r, typed: duty \}\)\}/);
  assert.doesNotMatch(card, /update: true|workStyleRevise|adoptWorkStyleOffer/, 'never an app update or the pack save (E1, M1)');
  assert.match(card, /checkOverlap=\{job\.checkOverlap\}/);
  assert.match(card, /const r = await job\.apply\(ok, \[duty, change\]\.filter\(Boolean\)\.join\(' '\), at, \{ sendOneTime: false \}\);\s*if \(r === 'applied'\) void answer\(t\('jobChange\.askUsedAnswer'/);
  assert.match(card, /sendsTask=\{false\}/);
  assert.match(card, /const notNow = <PixelButton[^\n]*?onClick=\{\(\) => void answer\(notNowText\)\}>/, 'Not now only answers');
  assert.match(card, /shown\?\.oneTimeTask\s*\? <PixelButton[^\n]*?answer\(t\('jobChange\.askOneTimeAnswer'/);
  assert.match(card, /setUnsent\(ok \? null : text\);/);
  assert.match(card, /onClick=\{\(\) => void answer\(unsent\)\}/, 'a failed answer goes again, nothing saves twice');
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/i18n/locales/en.json'), 'utf8')).jobChange;
  for (const k of ['askTitle', 'askNotNow', 'askNotNowAnswer', 'askOneTimeAnswer', 'askCoveredAnswer', 'askUsedAnswer', 'askAnswerFailed', 'askTryAgain']) {
    assert.equal(typeof en[k], 'string', k);
    assert.doesNotMatch(en[k], /[–—]| - /, `${k} has no dash`);
    assert.doesNotMatch(en[k], /\bMichael\b/, `${k} uses the manager's name as set`);
  }
  assert.match(en.askNotNowAnswer, /^Not now: /);
  assert.match(en.askUsedAnswer, /^Used: /);
});
