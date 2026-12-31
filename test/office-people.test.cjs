'use strict';
// People and areas (docs/designs/office-for-several-people.md, step 1).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const P = loadTs('src/shared/officePeople.ts');
const { OfficePeopleStore, PEOPLE_FILE } = loadTs('src/main/officePeople.ts');

const org = () => ({
  areas: [
    { id: 'mkt', name: 'Marketing', members: ['ryan'], personId: 'priya' },
    { id: 'fin', name: 'Finance', members: ['oscar'], personId: 'sam' },
    { id: 'ops', name: 'Operations', members: ['pam'] }
  ],
  people: [
    { id: 'priya', name: 'Priya', canView: ['fin'] },
    { id: 'sam', name: 'Sam', canView: [] },
    { id: 'alex', name: 'Alex', canView: ['mkt', 'fin', 'ops'] }
  ],
  mine: []
});
const ALL = [...P.VIEW_ACTIONS, ...P.RUN_ACTIONS];
const allowed = (person, member) => ALL.filter((a) => P.personMay(org(), person, a, member));

test('a person does everything in the area they run, and only reads cards and files in one they view', () => {
  assert.deepEqual(allowed('priya', 'ryan'), ALL);
  assert.deepEqual(allowed('priya', 'oscar'), ['seeCards', 'readFiles', 'seeAgent', 'seeKpis']);
  assert.deepEqual(allowed('alex', 'ryan'), ['seeCards', 'readFiles', 'seeAgent', 'seeKpis']);
});

test('anything not given is a no', () => {
  assert.deepEqual(allowed('sam', 'ryan'), [], 'another area');
  assert.deepEqual(allowed('priya', 'pam'), [], "the owner's area");
  assert.deepEqual(allowed('alex', 'nobody'), [], 'an agent in no area');
  assert.deepEqual(allowed('stranger', 'ryan'), [], 'an unknown person');
  assert.equal(P.personMay(org(), 'priya', 'deleteEverything', 'ryan'), false, 'an unknown action, even in their own area');
  assert.equal(P.personMay(org(), 'priya', 'constructor', 'ryan'), false);
});

// Owner, 2026-12-28: someone who can only view may ask, and gives no work.
test('anyone with an area to run or view can message Michael; only someone who runs one gives work', () => {
  assert.equal(P.personMayMessageMichael(org(), 'priya'), true);
  assert.equal(P.personMayMessageMichael(org(), 'alex'), true);
  assert.deepEqual([P.personMayGiveWork(org(), 'priya'), P.personMayGiveWork(org(), 'alex')], [true, false]);
  assert.equal(P.personMayMessageMichael(org(), 'stranger'), false);
});

test('a saved file that breaks the rules gives less access, never more', () => {
  const o = P.cleanPeople({
    areas: [
      { id: 'a', name: 'A', members: ['x', 'x', 7], personId: 'p' },
      { id: 'b', name: 'B', members: ['x', 'y'], personId: 'ghost' },
      { id: 'b', name: 'Again', members: ['z'] }, null, { id: '../c', name: 'C' }
    ],
    people: [{ id: 'p', name: ' P ', canView: ['a', 'b', 'gone'] }, { id: 'p', name: 'Twin' }, { id: 'q' }],
    mine: ['kept', 'x', 4]
  });
  assert.deepEqual(o, { areas: [{ id: 'a', name: 'A', members: ['x'], personId: 'p' }, { id: 'b', name: 'B', members: ['y'] }], people: [{ id: 'p', name: 'P', canView: ['b'] }], mine: ['kept'] });
  for (const bad of [null, 'x', [], { areas: {}, people: 3 }]) assert.deepEqual(P.cleanPeople(bad), P.emptyPeople());
});

test('changes are refused with a reason the screen can say', () => {
  const area = (i) => P.withArea(org(), i, (m) => m !== 'god', () => 'new');
  assert.equal(area({ name: ' ', members: ['x'] }).problem, 'name');
  assert.equal(area({ name: 'marketing', members: ['x'] }).problem, 'nameTaken');
  assert.equal(area({ name: 'HR', members: [] }).problem, 'noAgents');
  assert.equal(area({ name: 'HR', members: ['god'] }).problem, 'badAgent');
  assert.equal(area({ id: 'zz', name: 'HR', members: ['x'] }).problem, 'gone');
  const person = (i) => P.withPerson(org(), { runs: [], canView: [], ...i }, () => 'new');
  assert.equal(person({ name: 'Priya', runs: ['ops'] }).problem, 'nameTaken');
  assert.equal(person({ name: 'Jo' }).problem, 'nothing');
  assert.equal(person({ name: 'Jo', runs: ['fin'] }).problem, 'areaTaken');
  assert.equal(person({ name: 'Jo', canView: ['zz'] }).problem, 'badArea');
});

const dept = (id, d, deptName) => ({ id, dept: d, deptName });
const fill = (o, team) => { let n = 0; return P.withDepartments(o, team, (m) => m !== 'god', () => `n${++n}`); };

test('areas come filled in from the departments, so the owner only adds people', () => {
  const o = fill(P.emptyPeople(), [dept('oscar', 'finance', 'Finance'), dept('ryan', 'marketing', 'Marketing'), dept('kim', 'finance', 'Finance'), dept('god', 'it', 'IT')]);
  assert.deepEqual(o.areas.map((a) => [a.name, a.members]), [['Finance', ['oscar', 'kim']], ['Marketing', ['ryan']]]);
  assert.equal(fill(o, [dept('oscar', 'sales', 'Sales')]), o, 'an agent whose job words change stays where it is');
  const renamed = P.withArea(o, { id: o.areas[0].id, name: 'Money', members: ['oscar', 'kim'] }, () => true, () => 'x').org;
  assert.deepEqual(fill(renamed, [dept('ann', 'finance', 'Finance')]).areas[0].members, ['oscar', 'kim', 'ann'], 'a renamed area is still that department');
});

test('a guess never shows anyone more: a new agent waits for the owner once an area is shared', () => {
  const team = [dept('kim', 'finance', 'Finance'), dept('jo', 'operations', 'Operations')];
  const viewed = org();
  assert.equal(fill(viewed, team), viewed, 'Sam runs Finance and Alex views Operations');
  assert.deepEqual(P.agentsToPlace(viewed, team).map((x) => [x.id, x.area.id]), [['kim', 'fin'], ['jo', 'ops']]);
  const kept = P.withMine(viewed, 'kim').org;
  assert.deepEqual(P.agentsToPlace(kept, team).map((x) => x.id), ['jo'], 'kept as mine is not asked again');
});

test("the owner's own moves stay: an agent moves areas, and one taken out is not put back", () => {
  const team = [dept('oscar', 'finance', 'Finance'), dept('ryan', 'marketing', 'Marketing'), dept('kim', 'marketing', 'Marketing')];
  const o = fill(P.emptyPeople(), team);
  const mkt = o.areas[1];
  const moved = P.withArea(o, { id: mkt.id, name: 'Marketing', members: ['ryan', 'oscar'] }, () => true, () => 'x').org;
  assert.deepEqual(moved.areas.map((a) => [a.name, a.members]), [['Marketing', ['ryan', 'oscar']]], 'an empty area with nobody in it goes');
  assert.deepEqual(moved.mine, ['kim']);
  assert.equal(fill(moved, team), moved);
  const removed = P.withoutArea(o, mkt.id).org;
  assert.equal(fill(removed, team), removed, 'a removed area does not come back');
  const taken = P.withArea(org(), { id: 'mkt', name: 'Marketing', members: ['ryan', 'oscar'] }, () => true, () => 'x').org;
  assert.equal(P.personMay(taken, 'sam', 'seeCards', 'oscar'), false, 'who ran the old area loses it');
  assert.ok(taken.areas.some((a) => a.id === 'fin'), 'an area someone runs stays, empty');
});

test('editing keeps the person on an area, and moving or removing someone hands areas back to the owner', () => {
  const renamed = P.withArea(org(), { id: 'mkt', name: 'Growth', members: ['ryan', 'kelly'] }, () => true, () => 'new').org;
  assert.deepEqual(renamed.areas[0], { id: 'mkt', name: 'Growth', members: ['ryan', 'kelly'], personId: 'priya' });
  const moved = P.withPerson(org(), { id: 'priya', name: 'Priya', runs: ['ops'], canView: ['ops', 'mkt'] }, () => 'new').org;
  assert.equal('personId' in moved.areas[0], false);
  assert.equal(moved.areas[2].personId, 'priya');
  assert.deepEqual(moved.people[0].canView, ['mkt'], 'an area they run is not also one they view');
  const left = P.withoutPerson(org(), 'priya').org;
  assert.equal('personId' in left.areas[0], false);
  assert.equal(P.personMay(left, 'priya', 'seeCards', 'ryan'), false);
  assert.deepEqual(P.withoutArea(org(), 'fin').org.people.map((p) => p.canView), [[], [], ['mkt', 'ops']]);
});

test('a dropped area changes hands in one step, and Undo puts back exactly what was there', () => {
  const may = (o, person, member) => ALL.filter((a) => P.personMay(o, person, a, member));
  const start = org();
  const given = P.withAreaMoved(start, { id: 'mkt', to: 'alex' }).org;
  assert.deepEqual(may(given, 'alex', 'ryan'), ALL);
  assert.deepEqual(may(given, 'priya', 'ryan'), [], 'whoever ran it keeps nothing of it');
  assert.deepEqual(given.people.find((p) => p.id === 'alex').canView, ['fin', 'ops'], 'running it is not viewing it');
  assert.deepEqual(given.people.find((p) => p.id === 'priya').canView, ['fin'], 'the rest of what they have stays');
  const back = P.withAreaMoved(given, { id: 'mkt', to: 'priya', view: 'alex' }).org;
  for (const p of ['priya', 'sam', 'alex']) for (const m of ['ryan', 'oscar', 'pam']) assert.deepEqual(may(back, p, m), may(start, p, m), `${p} ${m}`);
  const mine = P.withAreaMoved(start, { id: 'fin' }).org;
  assert.equal('personId' in mine.areas[1], false);
  assert.deepEqual(may(mine, 'sam', 'oscar'), []);
  assert.deepEqual(P.withAreaMoved(start, { id: 'nope', to: 'alex' }), { ok: false, problem: 'gone' });
  assert.deepEqual(P.withAreaMoved(start, { id: 'mkt', to: 'nope' }), { ok: false, problem: 'gone' }, 'someone removed meanwhile is given nothing');
});

test('the store survives a restart, keeps a broken file, and forgets a deleted agent', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'people-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const make = (h = home) => new OfficePeopleStore({ home: () => h, assignable: (m) => m !== 'god', now: () => 5 });
  assert.deepEqual(make().get(), P.emptyPeople());
  const areaId = make().open([dept('ryan', 'marketing', 'Marketing')]).org.areas[0].id;
  assert.equal(make().open([dept('ryan', 'marketing', 'Marketing')]).org.areas[0].id, areaId, 'kept from the first look');
  const saved = make().savePerson({ name: 'Priya', runs: [areaId], canView: [] }).org;
  assert.deepEqual(make().get(), saved);
  const file = path.join(home, 'private', PEOPLE_FILE);
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(make().saveArea({ name: 'Two', members: ['god'] }).ok, false);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'a refused change writes nothing');
  make().dropMember('ryan');
  assert.equal(P.personMay(make().get(), saved.people[0].id, 'seeCards', 'ryan'), false, 'a new hire under this id is not shared');
  fs.writeFileSync(file, '{half');
  assert.deepEqual(make().get(), P.emptyPeople());
  assert.equal(fs.readFileSync(`${file}.unreadable-5`, 'utf8'), '{half');
  fs.mkdirSync(file);
  assert.throws(() => make().saveArea({ name: 'X', members: ['x'] }), 'a file that cannot be read is never written over');
  assert.throws(() => make(null).saveArea({ name: 'X', members: ['x'] }), /no office/);
});
