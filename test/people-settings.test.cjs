'use strict';
// Settings, People (docs/designs/office-for-several-people.md, step 1).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const loadTs = require('./load-ts.cjs');

const team = { agents: [{ id: 'god', name: 'Michael', isGod: true }, { id: 'research', name: 'Pete' }, { id: 'ryan', name: 'Ryan' }, { id: 'kim', name: 'Kim', description: 'Bookkeeping' }], restorableAgents: [{ id: 'oscar', name: 'Oscar' }, { id: 'ryan', name: 'Ryan' }] };
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === '@/store/store' ? 'stub:store' : req.startsWith('@/') ? 'stub:other' : resolve.call(this, req, ...rest); };
require.cache['stub:other'] = { id: 'stub:other', filename: 'stub:other', loaded: true, exports: { departments: loadTs('src/renderer/src/design/tokens.ts').departments, useResolvedGodName: () => 'Michael', useAppTheme: () => 'light', family: (dept) => ({ wash: `wash-${dept}` }), PersonAvatar: () => null } };
require.cache['stub:store'] = { id: 'stub:store', filename: 'stub:store', loaded: true, exports: { useStore: (f) => f(team) } };
loadTs('src/renderer/src/i18n/index.ts');
const { PeopleView, PersonForm } = loadTs('src/renderer/src/components/PeopleSettings.tsx');

const org = {
  areas: [{ id: 'm', name: 'Marketing', members: ['ryan'], personId: 'p' }, { id: 'f', name: 'Finance', members: ['oscar'] }],
  people: [{ id: 'p', name: 'Priya', canView: ['f'] }, { id: 'a', name: 'Alex', canView: ['m'] }],
  mine: []
};
const words = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, '|').replace(/&#x27;/g, "'").replace(/\|+/g, '|');
const none = () => {};

test('a row for each person, the owner first, with the areas they run and nothing said twice', () => {
  const t = words(createElement(PeopleView, { org, open: null, setOpen: none, done: none }));
  assert.match(t, /\|Y\|You\|Finance\|Oscar\|P\|Priya\|Marketing\|Ryan\|Can view Finance\|Edit\|A\|Alex\|Can view Marketing\|Edit\|/);
  assert.doesNotMatch(t, /Run by|Runs /, 'the row says it');
  const html = renderToStaticMarkup(createElement(PeopleView, { org, open: null, setOpen: none, done: none }));
  assert.match(html, /<button [^>]*aria-label="Edit Finance, Oscar"/, 'a tile opens its area');
  assert.match(html, /aria-label="Add an area"/);
  assert.match(t, /\|Kim isn't in an area yet\. Add to Finance, where others can see its work\?\|Keep as mine\|Add\|Y\|You\|/);
  assert.doesNotMatch(t, /people\.|\{\{/);
});

test('an area can be dragged only when there is someone to drag it to and no form is open', () => {
  const html = (o, open = null) => renderToStaticMarkup(createElement(PeopleView, { org: o, open, setOpen: none, done: none }));
  const drags = (h) => (h.match(/draggable="true"/g) ?? []).length;
  assert.equal(drags(html(org)), 2, 'every area, and not the tile that adds one');
  assert.equal(drags(html({ ...org, areas: [{ ...org.areas[1] }], people: [] })), 0);
  assert.equal(drags(html(org, { kind: 'person', person: org.people[0] })), 0);
});

test('the list says so when the owner runs nothing, a person has nothing, or there are no agents', () => {
  const view = (o) => words(createElement(PeopleView, { org: { mine: [], ...o }, open: null, setOpen: none, done: none }));
  assert.match(view({ areas: [org.areas[0]], people: org.people.slice(0, 1) }), /\|You\|Others run every area\.\|Add an area\|P\|Priya\|Marketing\|/);
  assert.match(view({ areas: [org.areas[1]], people: [{ id: 'z', name: 'Zoe', canView: [] }] }), /\|Zoe\|No access yet\|/);
  const empty = view({ areas: [], people: [] });
  assert.match(empty, /\|You\|Add an area\|/);
  assert.doesNotMatch(empty, /Add a person/, 'there is nothing to give yet');
  const { agents, restorableAgents } = team;
  team.agents = agents.slice(0, 2); team.restorableAgents = [];
  try { assert.match(view({ areas: [], people: [] }), /\|No agents yet\. Areas fill in as you add them\.\|/); } finally { Object.assign(team, { agents, restorableAgents }); }
});

test('a form opens in its own row, and no other button can close it', () => {
  const html = renderToStaticMarkup(createElement(PeopleView, { org, open: { kind: 'person', person: org.people[0] }, setOpen: none, done: none }));
  assert.equal(html.match(/<form/g).length, 1);
  assert.match(html, /<section aria-label="Priya"(?:(?!<\/section>).)*<form/);
  assert.doesNotMatch(html, /aria-label="(Edit|Add an area)|>Add a person</);
  const area = renderToStaticMarkup(createElement(PeopleView, { org, open: { kind: 'area', area: org.areas[1] }, setOpen: none, done: none }));
  assert.match(area, /<section aria-label="You"(?:(?!<\/section>).)*<form/);
});

test('an area offers every agent once, never Michael or Research, and says which one it moves from', () => {
  const html = renderToStaticMarkup(createElement(PeopleView, { org, open: { kind: 'area' }, setOpen: none, done: none }));
  const ticks = html.match(/<label[^>]*><input type="checkbox".*?<\/label>/g);
  assert.equal(ticks.length, 3);
  assert.match(html, /now in Marketing, moves here/);
  assert.doesNotMatch(html, /Keep as mine/, 'nothing beside an open form can close it');
});

test('the form says in plain words what the person gets before it is saved', () => {
  const priya = words(createElement(PersonForm, { org, person: org.people[0], done: none, cancel: none }));
  assert.match(priya, /What Priya will be able to do\|.*Marketing: give work, approve.*Finance: read every task card and every file/);
  assert.doesNotMatch(priya, /give no work/);
  const alex = words(createElement(PersonForm, { org, person: org.people[1], done: none, cancel: none }));
  assert.match(alex, /Ask Michael questions about what they can view, but give no work\./);
  assert.doesNotMatch(alex.split('Can view')[0], /\|Marketing\|/, 'an area someone else runs is not offered');
});

test('a release shows it, and only the app window may change it', () => {
  const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
  assert.equal(loadTs('src/shared/buildFeatures.ts').SHOW_PEOPLE, true);
  assert.match(read('src/renderer/src/components/SettingsModal.tsx'), /if \(SHOW_PEOPLE \|\| import\.meta\.hot\) VISIBLE_SECTIONS\.splice/);
  const main = read('src/main/index.ts');
  assert.match(main, /const peopleCall = [\s\S]{0,200}?if \(!fromAppPage\(evt\)\) return/);
  assert.match(main, /agent:deleted[\s\S]{0,700}?officePeople\.dropMember\(id\)/);
});
