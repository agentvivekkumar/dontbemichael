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
 *  3. a member that only said thanks and got the format back sends nothing.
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

async function office(t) {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-dict-eval-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true });
  await hive.ensureAgent({ id: 'pam', name: 'Pam', role: 'Executive Admin', provider: 'claude', cwd: home });
  await hive.ensureAgent({ id: 'toby', name: 'Toby', role: 'HR Manager', provider: 'claude', cwd: home });
  const dir = (id) => path.join(home, 'hive', 'agents', id);
  fs.writeFileSync(path.join(dir('toby'), 'memory.md'), `# Memory\n\n- Trial hires are paid by the day; the owner decides after two weeks (Mia, October; Sam, November).\n- No offer goes out before the owner says yes to that person (Mia, October; Sam, November).\n`);
  fs.mkdirSync(path.join(home, 'private'), { recursive: true });
  fs.writeFileSync(path.join(home, 'private', 'ontology.json'), JSON.stringify({ v: 1, drafts: [], history: [], rejected: [], held: [], wanted: {}, firstFillAt: '2026-12-06T18:41:32.243Z', firstFillRound: 2,
    approved: [{ id: 'a1', kind: 'rule', name: 'Archive, never delete', text: 'Emails are archived, never deleted.', evidence: [{ by: 'pam', source: 'member', ref: 'card-1', quote: 'archive, never delete', at: '2026-12-06T18:43:49Z' }], approvedAt: '2026-12-06T18:45:09Z', version: 1 }] }));
  const replies = [];
  const book = new Ontology({ home: () => home, publish: () => 'doc', nameOf: (id) => ({ god: 'Michael', pam: 'Pam', toby: 'Toby' }[id] ?? id), godId: () => 'god', canTell: () => true, members: () => ['pam', 'toby'], publishDelayMs: 600_000,
    tell: (to, subject, body) => hive.send({ to, act: 'inform', subject, body }, 'ontology') });
  hive.onOntology((actor, payload) => { const reply = book.handle(actor, payload); replies.push({ actor, payload, reply }); return reply; });
  const post = (id, name, msg) => fs.writeFileSync(path.join(dir(id), 'outbox', name), JSON.stringify(msg));
  const paths = (id) => ({ inbox: path.join(dir(id), 'inbox'), inboxDone: path.join(dir(id), 'inbox', '.done'), outbox: path.join(dir(id), 'outbox'), protocol: path.join(home, 'hive', 'PROTOCOL.md'), hiveRoot: path.join(home, 'hive') });
  const wake = async (id) => {
    const prompt = id === 'god' ? michaelInstructions('Michael', business, paths(id)) : teamMemberInstructions('Toby', 'HR Manager', 'Michael', business, paths(id));
    const file = path.join(home, `${id}-prompt.txt`);
    fs.writeFileSync(file, prompt);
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
