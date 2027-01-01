'use strict';
/**
 * Employees and the KPIs (docs/designs/role-kpis.md, R10): the office computer
 * counts a page from the areas someone runs or can view, money included, and
 * from nothing else.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { office } = require('./office-door-kit.cjs');
const P = loadTs('src/shared/officePeople.ts');

test('the job decides whose numbers someone sees: areas they run or can view', async (t) => {
  const o = office(t, ['dana', 'al', 'lee']);
  // Dana runs Marketing (mia) and can view Sales (sol); Lee runs Website (wes).
  assert.equal((await o.as('dana', 'kpis', { who: ['sol'], period: 'month' })).kpis.readOnly, true, 'only looks at Sales');
  assert.deepEqual(o.kpiAsked.who, ['sol']); assert.equal(o.kpiAsked.period, 'month');
  const { viewer } = o.kpiAsked;
  assert.equal(viewer.id, 'p-dana');
  assert.deepEqual(['mia', 'sol', 'wes', 'ty', 'god', 'nobody'].filter(viewer.keeper), ['mia', 'sol']);
  assert.deepEqual(['a-mkt', 'a-sales', 'a-web', 'a-tech'].filter(viewer.area), ['a-mkt', 'a-sales']);
  await o.as('dana', 'kpis', { who: ['sol', 'wes'], period: 'last-quarter' });
  assert.equal(o.kpiAsked.period, 'last-quarter', 'the period before is theirs to pick too'); assert.equal(o.kpiAsked.viewer.keeper('wes'), false, 'and opens nothing more');
  assert.equal((await o.as('dana', 'kpis', { period: 'nonsense' })).kpis.readOnly, undefined, 'runs one of them');
  assert.equal(o.kpiAsked.who, null); assert.equal(o.kpiAsked.period, 'quarter');
  assert.equal(o.kpiAsked.compare, false, 'compared only when asked');
  await o.as('dana', 'kpis', { period: 'month', compare: true });
  assert.equal(o.kpiAsked.compare, true); assert.deepEqual(['mia', 'sol', 'wes'].filter(o.kpiAsked.viewer.keeper), ['mia', 'sol'], 'and opens nothing more');
  await o.as('dana', 'kpis', { compare: 'yes' }); assert.equal(o.kpiAsked.compare, false);
  assert.equal((await o.as('al', 'kpis', {})).kpis.readOnly, true, 'Al runs nothing');
  assert.equal((await o.as('dana', 'kpis', { who: ['sol', 'mia'] })).kpis.readOnly, undefined, 'a department with one agent they run');
  assert.equal(o.kpiAsked.viewer.keeper('wes'), false, 'asking for more names opens nothing');
});

test('an area handed over takes its numbers along, and leaves the one before with nothing', async (t) => {
  const o = office(t, ['dana', 'lee']);
  o.org = P.withAreaMoved(o.org, { id: 'a-mkt', to: 'p-lee', view: false }).org;
  await o.as('dana', 'kpis'); assert.equal(o.kpiAsked.viewer.keeper('mia'), false);
  await o.as('lee', 'kpis'); assert.equal(o.kpiAsked.viewer.keeper('mia'), true);
});

test('looking again is work, so only for agents someone runs; hiding is their own', async (t) => {
  const o = office(t, ['dana', 'al']);
  assert.equal((await o.as('dana', 'kpiUpdate')).asked, 1);
  assert.deepEqual(o.kpiUpdated, ['mia'], 'not Sales, which they only view, and never Michael');
  o.kpiUpdated = null;
  o.now += 20_000;
  assert.equal((await o.as('dana', 'kpiUpdate', { who: ['sol'] })).asked, 0);
  assert.equal((await o.as('al', 'kpiUpdate')).asked, 0);
  assert.equal(o.kpiUpdated, null);
  await o.as('al', 'kpiHide', { id: 'sales:sale:total', hidden: true });
  assert.deepEqual(o.kpiHid, ['sales:sale:total', true, 'p-al']);
});

test('money is no reason to keep a KPI from the person whose job it is', () => {
  const src = require('node:fs').readFileSync('src/main/doorDesk.ts', 'utf8');
  assert.doesNotMatch(src.slice(src.indexOf('// — KPIs —'), src.indexOf('// — files —')), /aboutMoney|readMoney|deps\.money/);
});

test('an app on 0.7.8 and an office with KPIs still work together, both ways', async (t) => {
  const o = office(t, ['dana']);
  const D = loadTs('src/shared/officeDoor.ts');
  assert.equal(D.DOOR_VERSION, 4, '0.7.8 went out with 4: a new action needs no new number, and one locks everyone out until both update');
  assert.equal((await o.as('dana', 'hello', { v: 4 })).ok, true);
  const older = await o.as('dana', 'something a later app asks');
  assert.deepEqual(older, { ok: false, why: 'no' }, 'refused, and nobody is signed out');
  assert.equal((await o.as('dana', 'hello')).ok, true);
});
