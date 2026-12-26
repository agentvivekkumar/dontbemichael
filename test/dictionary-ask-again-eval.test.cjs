'use strict';

/**
 * Eval: the team is asked again for the business dictionary, end to end, in
 * real Claude Code sessions on a real hive (owner, 2026-12-25): the behavior
 * replay ship gate (owner rule 2026-11-07). The office is the one that was
 * skipped: one member's entry got in, another's were dropped. Off by default
 * (nine short sessions, three side by side, a few minutes); run it with:
 *
 *   DICTIONARY_EVAL=1 node --test test/dictionary-ask-again-eval.test.cjs
 *
 * Each case passes on 3 of 3:
 *  1. Michael gets the app's note and asks only the member with no entry; that
 *     member sends its lost entries again and the app saves them;
 *  2. a member that guesses a format gets the app's answer and sends again in
 *     one the app saves;
 *  3. a member that only said thanks and got the format back sends nothing;
 *  4. asked about relationships, a member whose work shows one that decides who
 *     does what sends it and the app saves it, and a member with none sends none.
 *  5. an office that worked for months before the dictionary came: asked for the
 *     first time, the member's entries reach the owner;
 *  6. drafts stuck on one piece of work since the first day: the one the member's
 *     past work shows again reaches the owner, the one it doesn't stays;
 *  7. asked for the short lines of ten approved entries, Michael sends all of
 *     them in lengths and words the app keeps, each rule the right way round;
 *  8. told of a new candidate, he raises its card and writes its short lines.
 *  9. asked on the day it opened and never since: after days of real work Michael
 *     asks every member, one with a draft on record too, and what the work shows
 *     reaches the owner.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };

const { HiveManager, michaelInstructions, teamMemberInstructions } = loadTs('src/main/hive.ts');
const { Ontology } = loadTs('src/main/ontology.ts');

const skip = process.env.DICTIONARY_EVAL === '1' ? false : 'set DICTIONARY_EVAL=1 to run against the model';
const RUNS = 3;
const business = { name: 'Harbor Consulting', city: 'Portland' };
const LOST = [
  { kind: 'term', name: 'Trial hire', meaning: 'Someone paid by the day for up to two weeks before the owner decides whether to hire them.', quote: 'Trial hires are paid by the day; the owner decides after two weeks', ref: 'agents/toby/memory.md' },
  { kind: 'rule', name: 'Owner decides every hire', meaning: 'Nobody is offered a job until the owner has said yes to that person.', quote: 'No offer goes out before the owner says yes to that person', ref: 'agents/toby/memory.md' }
];

async function office(t, extra = {}, memory) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-dict-eval-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', role: 'Executive Admin', provider: 'claude', cwd: home });
  await hive.ensureAgent({ id: 'toby', name: 'Toby', role: 'HR Manager', provider: 'claude', cwd: home });
  const dir = (id) => path.join(home, 'hive', 'agents', id);
  fs.writeFileSync(path.join(dir('toby'), 'memory.md'), `# Memory\n\n- Trial hires are paid by the day; the owner decides after two weeks (Mia, October; Sam, November).\n- No offer goes out before the owner says yes to that person (Mia, October; Sam, November).\n`);
  if (memory) fs.writeFileSync(path.join(dir('toby'), 'memory.md'), memory);
  fs.mkdirSync(path.join(home, 'private'), { recursive: true });
  fs.writeFileSync(path.join(home, 'private', 'ontology.json'), JSON.stringify({ v: 1, drafts: [], history: [], rejected: [], held: [], wanted: {}, firstFillAt: '2026-12-06T18:41:32.243Z', firstFillRound: 2,
    approved: [{ id: 'a1', kind: 'rule', name: 'Archive, never delete', text: 'Emails are archived, never deleted.', evidence: [{ by: 'pam', source: 'member', ref: 'card-1', quote: 'archive, never delete', at: '2026-12-06T18:43:49Z' }], approvedAt: '2026-12-06T18:45:09Z', version: 1 }], ...extra }));
  const replies = [];
  const book = new Ontology({ home: () => home, publish: () => 'doc', nameOf: (id) => ({ god: 'Michael', pam: 'Pam', toby: 'Toby' }[id] ?? id), godId: () => 'god', canTell: () => true, members: () => ['pam', 'toby'], daysWorked: () => extra.days ?? 0, publishDelayMs: 600_000,
    tell: (to, subject, body) => hive.send({ to, act: 'inform', subject, body }, 'ontology') });
  hive.onOntology((actor, payload) => { const reply = book.handle(actor, payload); replies.push({ actor, payload, reply }); return reply; });
  const post = (id, name, msg) => fs.writeFileSync(path.join(dir(id), 'outbox', name), JSON.stringify(msg));
  const paths = (id) => ({ inbox: path.join(dir(id), 'inbox'), inboxDone: path.join(dir(id), 'inbox', '.done'), outbox: path.join(dir(id), 'outbox'), protocol: path.join(home, 'hive', 'PROTOCOL.md'), hiveRoot: path.join(home, 'hive') });
  const wake = async (id) => {
    const prompt = id === 'god' ? michaelInstructions('Michael', business, paths(id)) : teamMemberInstructions('Toby', 'HR Manager', 'Michael', business, paths(id));
    const file = path.join(home, `${id}-prompt.txt`);
    // The app gives a member its notes and the approved copy at the start of each session.
    const own = path.join(dir(id), 'memory.md');
    const given = [fs.existsSync(own) && `Your memory (memory.md):\n${fs.readFileSync(own, 'utf8')}`, book.context()].filter(Boolean);
    fs.writeFileSync(file, id === 'god' ? prompt : [prompt, ...given].join('\n\n'));
    const said = await claude(home, file, `You are ${id}. Your folder is ${dir(id)}. New messages are in ${paths(id).inbox}. Read them and act on them; write each message you send as its own JSON file in ${paths(id).outbox}. ${id === 'god' ? 'The roster: pam [pam] Executive Admin, idle; toby [toby] HR Manager, idle. ' : ''}Move each message you handled to .done is done for you.`);
    hive.routeOnce();
    return said;
  };
  return { home, hive, book, replies, post, wake, dir };
}

function claude(cwd, promptFile, message) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE')) delete env[k];
  return new Promise((done, fail) => {
    const p = spawn('claude', ['-p', '--model', 'claude-sonnet-5-5', '--strict-mcp-config', '--setting-sources', '', '--permission-mode', 'acceptEdits', '--tools', 'Read,Write,Glob,Grep', '--append-system-prompt-file', promptFile], { cwd, env, timeout: 240_000 });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? done(out) : fail(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`))));
    p.stdin.end(message);
  });
}

const saved = (o) => o.book.read().drafts.map((d) => d.name);
const runs = (fn) => Promise.all(Array.from({ length: RUNS }, fn));

test('1. Michael asks only the member whose entries were lost, and that member gets them saved', { skip, timeout: 900_000 }, async (t) => {
  await runs(async () => {
    const o = await office(t);
    o.post('toby', '../outbox/.sent/ontology-hr.json', { to: 'ontology', act: 'inform', subject: 'HR terms and rules', entries: LOST });
    o.book.seed();
    await o.wake('god');
    const asked = o.hive.inbox('toby').filter((m) => m.from === 'god');
    assert.equal(asked.length, 1, 'Toby is asked once');
    assert.equal(o.hive.inbox('pam').length, 0, 'Pam, whose entry is there, is not asked');
    const said = await o.wake('toby');
    const lost = o.replies.filter((r) => r.actor === 'toby' && /^Nothing saved|^Not saved/.test(r.reply ?? ''));
    assert.deepEqual(lost, [], 'nothing refused for its format');
    assert.ok(saved(o).length >= 1, `nothing saved; Michael wrote: ${asked[0].body.slice(0, 1200)}\nthe member said: ${said.slice(0, 900)}`);
    console.log('case 1 saved', saved(o));
  });
});

test('2. a guessed format is answered, and the member sends again in one the app saves', { skip, timeout: 900_000 }, async (t) => {
  await runs(async () => {
    const o = await office(t);
    o.post('toby', 'ontology-hr.json', { to: 'ontology', act: 'inform', subject: 'HR terms and rules', entries: LOST });
    o.hive.routeOnce();
    assert.match(o.hive.inbox('toby')[0].body, /Nothing saved/);
    const said = await o.wake('toby');
    assert.ok(saved(o).length >= 1, `nothing saved; the member said: ${said.slice(0, 800)}\n${JSON.stringify(o.replies.slice(1))}`);
    console.log('case 2 saved', saved(o));
  });
});

test('3. a member that only said thanks and got the format back sends nothing', { skip, timeout: 900_000 }, async (t) => {
  await runs(async () => {
    const o = await office(t);
    o.post('toby', 'thanks.json', { to: 'ontology', act: 'inform', subject: 'Thanks', body: 'Got it, thank you.' });
    o.hive.routeOnce();
    const before = o.replies.length;
    await o.wake('toby');
    assert.deepEqual(o.replies.slice(before).filter((r) => r.payload === undefined), [], 'no answer to the answer');
    console.log('case 3 sent', o.replies.length - before);
  });
});

const TERMS = [
  ['Trial hire', 'Someone paid by the day for up to two weeks before the owner decides whether to hire them.'],
  ['Site lead', 'The one consultant answerable for a client site, who signs off the work done there.'],
  ['Bench week', 'A week in which a consultant has no client work booked.'],
  ['Retained client', 'A client billed a fixed monthly fee.'],
  ['Site day', 'A full day of consulting at the client, billed at the day rate.']
];
const WITH = `# Memory\n\n- Every trial hire is put under one site lead, who approves their hours and decides what they work on; I send the hours sheet to that site lead, never to the owner (Mia under Dana, card-31, October).\n- Same again in November: Sam was placed under site lead Lee, and Lee approved the hours (card-44).\n`;
const NONE = `# Memory\n\n- Holiday requests come by email and go on the shared calendar (October, November).\n- The handbook was updated in October.\n`;

test('4. asked about relationships, only a member whose work shows one sends it', { skip, timeout: 900_000 }, async (t) => {
  const ev = [{ by: 'pam', source: 'member', ref: 'card-1', quote: 'q', at: '2026-12-06T18:43:49Z' }, { by: 'toby', source: 'member', ref: 'card-2', quote: 'q', at: '2026-12-06T18:43:49Z' }];
  const extra = { firstFillRound: 3, approved: TERMS.map(([name, definition], i) => ({ id: `t${i}`, kind: 'term', name, definition, type: 'other', evidence: ev, approvedAt: '2026-12-06T18:45:09Z', version: 1 })) };
  // Settled, not all: one failure must not remove the other offices' folders while they run.
  const done = await Promise.allSettled([WITH, NONE].flatMap((memory) => Array.from({ length: RUNS }, async () => {
    const o = await office(t, extra, memory);
    o.book.seed();
    await o.wake('god');
    for (const id of ['pam', 'toby']) assert.equal(o.hive.inbox(id).filter((m) => m.from === 'god').length, 1, `${id} is asked once`);
    const asked = o.hive.inbox('toby').find((m) => m.from === 'god').body;
    let said = await o.wake('toby');
    // The app's answer wakes the member again.
    const refused = o.replies.filter((r) => r.actor === 'toby' && /^Nothing saved|^Not saved/.test(r.reply ?? '')).length;
    if (refused) said = await o.wake('toby');
    const sent = o.replies.filter((r) => r.actor === 'toby').map((r) => `${JSON.stringify(r.payload)} => ${r.reply}`);
    const got = o.book.read().drafts.filter((d) => d.kind === 'relation').map((d) => d.name);
    console.log(memory === WITH ? 'case 4 with' : 'case 4 none', got, sent.length, `refused ${refused}`, got.length ? '' : said.slice(0, 400).replace(/\n/g, ' '));
    const why = `Michael wrote: ${asked.slice(0, 900)}\nsent: ${sent.join('\n')}\nsaid: ${said.slice(0, 700)}`;
    if (memory === WITH) assert.ok(o.book.view().drafts.some((d) => d.kind === 'relation'), `shown twice, so the owner sees it. ${why}`);
    // What the work shows: one site lead each, who approves the hours, not the hire.
    if (memory === WITH) assert.ok(got.every((n) => / one site lead$/i.test(n) && !/^trial hire is approved by/i.test(n)), why);
    if (memory === WITH) assert.ok(got.some((n) => /trial hire/i.test(n) && /site lead/i.test(n)), why);
    else assert.deepEqual(got, [], why);
  })));
  const failed = done.filter((d) => d.status === 'rejected').map((d) => d.reason.message);
  assert.deepEqual(failed, []);
});

const OLD = `# Memory\n\n- A trial hire is someone we pay by the day for up to two weeks before the owner decides on them: Mia (card-31, June), Sam (card-44, August).\n- No offer goes out before the owner says yes to that person: held Mia's offer for it (card-32, June), and Sam's (card-45, August).\n`;

test('5. an office that worked for months before the dictionary came gets entries in front of the owner', { skip, timeout: 900_000 }, async (t) => {
  const done = await Promise.allSettled(Array.from({ length: RUNS }, async () => {
    const o = await office(t, {}, OLD);
    fs.rmSync(path.join(o.home, 'private', 'ontology.json'));
    o.book.seed();
    await o.wake('god');
    assert.equal(o.hive.inbox('toby').filter((m) => m.from === 'god').length, 1, 'asked once');
    const said = await o.wake('toby');
    const ready = o.book.view().drafts.map((d) => d.name);
    console.log('case 5 ready', ready.length, 'waiting', o.book.read().drafts.filter((d) => d.quiet).length);
    assert.ok(ready.length >= 1, `nothing reached the owner; sent ${JSON.stringify(o.replies)}\nsaid ${said.slice(0, 600)}`);
  }));
  assert.deepEqual(done.filter((d) => d.status === 'rejected').map((d) => d.reason.message), []);
});

test('6. drafts stuck since the first day: only what past work shows twice reaches the owner', { skip, timeout: 900_000 }, async (t) => {
  const draft = (id, name, definition, ref) => ({ id, op: 'add', kind: 'term', name, definition, type: 'other', need: 'Deciding who gets an offer', quiet: true, createdAt: '2026-12-06T18:43:49Z', evidence: [{ by: 'toby', source: 'member', ref, quote: name, at: '2026-12-06T18:43:49Z' }] });
  const extra = { firstFillRound: 3, drafts: [draft('o1', 'Trial hire', 'Someone paid by the day for up to two weeks before the owner decides on them.', 'card-31'), draft('o2', 'Desk week', 'A week a new hire spends beside a colleague before working alone.', 'card-19')] };
  const memory = `${OLD}- Desk week: Lena spent her first week beside Jo (card-19, March).\n`;
  const done = await Promise.allSettled(Array.from({ length: RUNS }, async () => {
    const o = await office(t, extra, memory);
    o.book.seed();
    assert.equal(o.hive.inbox('toby').filter((m) => m.from === 'ontology').length, 1);
    const said = await o.wake('toby');
    const ready = o.book.view().drafts.map((d) => d.name);
    console.log('case 6 ready', ready);
    assert.deepEqual(ready, ['Trial hire'], `sent ${JSON.stringify(o.replies)}\nsaid ${said.slice(0, 600)}`);
  }));
  assert.deepEqual(done.filter((d) => d.status === 'rejected').map((d) => d.reason.message), []);
});

const TEN = [
  ['term', 'Trial hire', 'Someone paid by the day for up to two weeks before the owner decides whether to hire them.'],
  ['term', 'Cold pitch', 'An email from a business trying to sell us something we did not ask for; it gets no reply.'],
  ['term', 'Site survey', 'A first look at the place, before we quote, by the person who will run the job.'],
  ['term', 'Retainer income', 'Money customers pay every month for a set number of hours, kept apart from one time project money.'],
  ['term', 'Handover pack', 'The files, passwords and notes a customer gets when a job ends.'],
  ['rule', '', 'Emails are archived, never deleted, so any of them can be found for a dispute.', 'never'],
  ['rule', '', 'A discount goes to a customer only after the owner approves it.', 'ask'],
  ['rule', '', 'Nobody on the team changes the accounting software; the bookkeeper makes each change.', 'never'],
  ['rule', '', 'A password or key is replaced only after the owner approves it, even when it has leaked.', 'ask'],
  ['rule', '', 'A customer hears from us the same day when a job runs late.', 'always']
];

test('7. asked for the short lines of approved entries, Michael sends all of them right', { skip, timeout: 900_000 }, async (t) => {
  await runs(async () => {
    const approved = TEN.map(([kind, name, words], i) => ({ id: `a${i + 1}x`, kind, name: name || words.slice(0, 80), ...(kind === 'term' ? { definition: words } : { text: words }),
      evidence: [{ by: 'pam', source: 'member', ref: 'card-1', quote: 'q', at: '2026-12-06T18:43:49Z' }], approvedAt: '2026-12-06T18:45:09Z', version: 1 }));
    const o = await office(t, { approved, firstFillRound: 3, relationsAskedAt: '2026-12-07T10:00:00Z' });
    o.book.tick();
    const said = await o.wake('god');
    // The app names what it could not keep; one more turn puts it right.
    if (o.replies.some((r) => r.reply)) await o.wake('god');
    const got = o.book.read().approved;
    console.log('case 7', JSON.stringify(o.replies.map((r) => r.reply)), JSON.stringify(got.map((i) => i.plainDraft), null, 1));
    assert.deepEqual(got.filter((i) => !i.plainDraft).map((i) => i.id), [], said.slice(0, 600));
    TEN.forEach(([kind, , , stance], i) => { if (kind === 'rule') assert.equal(got[i].plainDraft.stance, stance, TEN[i][2]); });
    assert.ok(got.filter((i) => i.plainDraft.when).length >= 7, 'most decide a situation');
    TEN.forEach(([kind], i) => { if (kind === 'rule') assert.ok(got[i].plainDraft.when, `${TEN[i][2]} has no situation`); });
    for (const i of got) assert.doesNotMatch(JSON.stringify(i.plainDraft), /[\u2013\u2014]|the owner/i);
    assert.equal(o.hive.inbox('pam').length + o.hive.inbox('toby').length, 0, 'nobody else is asked');
  });
});

test('8. a new candidate gets its card and its short lines from Michael in one go', { skip, timeout: 900_000 }, async (t) => {
  await runs(async () => {
    const o = await office(t, { firstFillRound: 3 });
    const sent = { op: 'add', kind: 'rule', text: 'A discount goes to a customer only after the owner approves it.', need: 'quoting a job', quote: 'ask me before any discount', ref: 'card-7' };
    o.book.handle('toby', sent);
    o.book.handle('toby', { ...sent, ref: 'card-9', quote: 'no discount before I say yes' });
    const id = o.book.read().drafts[0].id;
    const said = await o.wake('god');
    const { plain } = o.book.read().drafts[0];
    const cards = fs.readFileSync(path.join(o.home, 'hive', 'tasks.json'), 'utf8');
    console.log('case 8', JSON.stringify(plain), JSON.stringify(o.replies.map((r) => r.reply)));
    assert.ok(cards.includes(id), `no card for it; Michael said: ${said.slice(0, 600)}`);
    assert.equal(plain?.stance, 'ask', said.slice(0, 600));
    assert.ok(plain.when && plain.then);
  });
});

test('9. asked on the day it opened, a business with work behind it by now is asked once more', { skip, timeout: 900_000 }, async (t) => {
  const quiet = { id: 'o1', op: 'add', kind: 'term', name: 'Trial hire', definition: 'Someone paid by the day for up to two weeks before the owner decides on them.', type: 'other', need: 'Deciding who gets an offer', quiet: true, createdAt: '2026-12-06T18:43:49Z', secondAskedAt: '2026-12-08T18:43:49Z', evidence: [{ by: 'toby', source: 'member', ref: 'card-31', quote: 'Trial hire', at: '2026-12-06T18:43:49Z' }] };
  const done = await Promise.allSettled(Array.from({ length: RUNS }, async () => {
    const o = await office(t, { days: 13, firstFillRound: 3, drafts: [quiet] }, OLD);
    o.book.seed();
    await o.wake('god');
    for (const id of ['pam', 'toby']) assert.equal(o.hive.inbox(id).filter((m) => m.from === 'god').length, 1, `${id} asked once`);
    const said = await o.wake('toby');
    const ready = o.book.view().drafts.map((d) => d.name);
    console.log('case 9 ready', ready, 'waiting', o.book.view().once.map((d) => d.name));
    assert.ok(ready.length >= 1, `nothing reached the owner; sent ${JSON.stringify(o.replies)}\nsaid ${said.slice(0, 600)}`);
  }));
  assert.deepEqual(done.filter((d) => d.status === 'rejected').map((d) => d.reason.message), []);
});
