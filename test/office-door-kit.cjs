'use strict';
/** A made up office and its door, for office-door.test.cjs and
 *  office-relay.test.cjs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const loadTs = require('./load-ts.cjs');
const D = loadTs('src/shared/officeDoor.ts');
const { DoorDesk } = loadTs('src/main/doorDesk.ts');
const { DoorServer } = loadTs('src/main/doorServer.ts');
const { StaffLink } = loadTs('src/main/staffLink.ts');
const W = loadTs('src/main/doorWire.ts');

const ORG = () => ({
  people: [{ id: 'p-dana', name: 'Dana', canView: ['a-sales'] }, { id: 'p-lee', name: 'Lee', canView: [] }, { id: 'p-al', name: 'Al', canView: ['a-mkt'] }], mine: [],
  areas: [
    { id: 'a-mkt', name: 'Marketing', members: ['mia'], personId: 'p-dana' }, { id: 'a-web', name: 'Website', members: ['wes'], personId: 'p-lee' },
    { id: 'a-sales', name: 'Sales', members: ['sol'] }, { id: 'a-tech', name: 'Tech', members: ['ty'] }
  ]
});
const NOW = 1_000_000_000_000;
const KEY = { dana: 'd'.repeat(64), al: 'a'.repeat(64), lee: 'e'.repeat(64) };
const mail = (id, agentId, more = {}) => ({ id, agentId, mailbox: 'hello@example.com', to: 'spring@example.com', subject: 'Spring news', body: 'The garden opens on Monday.', state: 'waiting', createdAt: NOW, ...more });
const joinedAs = (n) => ({ personId: `p-${n}`, key: KEY[n], computer: 'Laptop', since: 1 });

function office(t, joined = ['dana']) {
  // The full name, as the app has it: Windows can give the short one (RUNNER~1).
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-door-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const folder = (id) => { const d = path.join(home, 'work', id); fs.mkdirSync(d, { recursive: true }); return d; };
  const o = { opened: [], facts: [], factsFit: () => true, home, folder, org: ORG(), mail: [], github: [], calendar: [], commands: [], tasks: [], suspects: new Set(), decided: [], answered: [], asked: [], records: [], read: [], jobs: [], messages: [], since: 0, pulse: null, money: false, now: NOW };
  const agents = ['mia', 'wes', 'sol', 'ty'].map((id) => ({ id, name: id, role: '', cwd: folder(id) }));
  o.desk = new DoorDesk({
    home: () => home, org: () => o.org, agents: () => [{ id: 'god', name: 'Michael', cwd: path.join(home, 'work') }, ...agents], godId: () => 'god', michael: () => 'Michael', business: () => 'Garden', now: () => o.now,
    tasks: () => o.tasks, boardOf: (id) => (o.board ? o.board(id) : o.tasks), isWork: (p) => p.startsWith(path.join(home, 'work')), readText: async () => 'text',
    mail: () => o.mail, github: () => o.github, calendar: () => o.calendar, commands: () => o.commands, suspectMail: (p) => o.suspects.has(p.id),
    attachment: (id, i) => (i === 0 ? { name: 'a.pdf', bytes: Buffer.from(id) } : null),
    original: async (ref) => { o.opened.push(ref); return o.original?.(ref) ?? { mailboxAddress: ref.mailbox, fromName: 'Pat', fromAddress: 'pat@example.com', to: 'hello@example.com', cc: '', subject: 'Plan', date: '', html: null, text: `text of ${ref.messageId}`, attachments: [{ name: 'plan.pdf', size: 4 }], inline: {}, large: false }; },
    originalFile: async (ref, i) => { o.opened.push({ ...ref, i }); return i === 0 ? { name: 'plan.pdf', bytes: Buffer.from('plan') } : null; },
    facts: () => o.facts, factsFit: (id, text) => o.factsFit(id, text),
    money: async (text) => { o.read.push(text); return o.money; },
    decide: async (person, area, kind, id, choice, words) => { o.decided.push([person.id, area, kind, id, choice, words]); return { ok: true }; },
    answer: (person, _area, card, index, words, picked) => { o.answered.push([person.id, card.id, index, words, picked]); return true; },
    desk: { ask: (id, text, files) => { o.asked.push([id, text, files]); return { ok: true }; }, askOwner: () => true, conversation: () => [] },
    jobs: () => o.jobs, profile: (id) => ({ title: id, summary: '', does: [], asksFirst: [], workStyle: '', model: '', access: [], connections: [] }),
    messages: (id) => o.messages.filter((m) => m.from === id || m.to === id), worksSince: () => o.since, pulse: () => o.pulse,
    kpis: { page: (who, period, viewer, compare) => { o.kpiAsked = { who, period, viewer, compare }; return { period, sections: [] }; }, hide: (id, hidden, viewer) => { o.kpiHid = [id, hidden, viewer.id]; }, keepers: () => ['mia', 'wes', 'sol', 'god'].map((id) => ({ id })), update: (ids) => { o.kpiUpdated = ids; return ids.length; } },
    record: (by, did, about) => o.records.push([by?.id ?? 'owner', did, about]), changed: () => o.changed?.()
  });
  o.desk.save({ joined: joined.map(joinedAs) });
  /** Joined while money was still the owner's; the owner has not said OK yet. */
  o.underOldRule = () => o.desk.save({ before: o.desk.read().joined.map((j) => j.personId) });
  /** Their app says it shows these (APP_CAN). */
  o.can = (who, can) => o.desk.appCan(`p-${who}`, can);
  o.as = (who, act, args = {}, bytes) => o.desk.handle(KEY[who] ?? who, { v: D.DOOR_VERSION, do: act, ...args }, undefined, bytes).then((r) => ({ ...r.head, ...(r.bytes ? { bytes: r.bytes } : {}) }));
  o.needs = (who) => o.desk.view(`p-${who}`).needs.map((n) => n.id);
  return o;
}

async function line(t, relay = null) {
  const o = office(t, []);
  const secret = randomBytes(32);
  let port;
  const server = new DoorServer({ desk: o.desk, secret: async () => secret, mayHost: async () => o.mayHost !== false, port: () => port, keepPort: (p) => { port = p; }, log: () => undefined });
  o.changed = () => server.recheck();
  o.port = () => port;
  t.after(() => server.close());
  const person = () => {
    let saved = null, key = null;
    const p = { parts: [] };
    p.link = new StaffLink({ load: () => saved, save: (s) => { saved = s; return true; }, key: (fresh) => (fresh || !key ? (key = randomBytes(32)) : key), computer: 'Laptop', relay, state: () => undefined, parts: (x) => p.parts.push(x), waits: [50, 100, 200] });
    p.saved = () => saved;
    t.after(() => p.link.stop());
    return p;
  };
  const until = async (what, f, ms = 20_000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) assert.fail(`never: ${what}`); await W.sleep(25); } };
  const invite = (id) => o.desk.invite(id, server.officeId(), [`127.0.0.1:${port}`]);
  return { o, server, person, until, invite };
}
const status = (p) => p.link.now().state.status;
module.exports = { NOW, KEY, ORG, mail, joinedAs, office, line, status };
