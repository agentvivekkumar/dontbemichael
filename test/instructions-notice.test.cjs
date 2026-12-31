'use strict';

/**
 * Changed start instructions reach a conversation that goes on (owner,
 * 2026-12-31). Claude Code keeps the instructions a conversation began with, so
 * Pete, restarted with the way to hand over a file, still said he attached none.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = { id: electron, filename: electron, loaded: true, exports: { Notification: class { show() {} static isSupported() { return false; } } } };
const { HiveManager } = loadTs('src/main/hive.ts');
const N = loadTs('src/shared/houseRulesNotice.ts');
const U = loadTs('src/shared/upkeep.ts');

async function office(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-instr-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  const biz = { businessFolder: path.join(home, 'biz') };
  fs.mkdirSync(biz.businessFolder);
  await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: home, isGod: true }, biz);
  await hive.ensureAgent({ id: 'nick', name: 'Nick', provider: 'claude', cwd: home, role: 'IT' }, biz);
  await hive.ensureAgent({ id: 'research', name: 'Pete', provider: 'claude', cwd: path.join(home, 'research-desk'), isResearch: true }, biz);
  let checks = 0;
  hive.setResearchEnabled(() => true);
  hive.setTrustLayer({ inbound: async (m) => { checks++; return { decision: 'pass', subject: String(m.subject), body: String(m.body) }; }, outbound: async () => ({ decision: 'deny', reason: 'x' }) });
  const notes = (id) => {
    const dir = path.join(hive.root(), 'agents', id, 'inbox');
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((m) => m.subject === N.HOUSE_RULES_CHANGED_SUBJECT);
  };
  const seenFile = path.join(home, 'private', 'instructions-seen.json');
  const forget = (id, re) => {
    const seen = JSON.parse(fs.readFileSync(seenFile, 'utf8'));
    const before = seen[id].length;
    seen[id] = seen[id].filter((l) => !re.test(l));
    assert.equal(seen[id].length, before - 1);
    fs.writeFileSync(seenFile, JSON.stringify(seen));
  };
  return { hive, notes, forget, checks: () => checks };
}

test('Research, resumed on old instructions, is told how to hand over a file, with no paid check', async (t) => {
  const o = await office(t);
  const told = o.hive.tellHouseRules('research', true);
  assert.ok(told.some((l) => /public file itself/.test(l) && /"file"/.test(l)));
  assert.equal(o.notes('research').length, 1);
  assert.match(o.notes('research')[0].body, /"file" set to its full path/);
  assert.equal(o.checks(), 0);
  assert.equal(o.hive.researchWaiting(), 0, 'not a question waiting');
  assert.deepEqual(o.hive.tellHouseRules('research', true), [], 'once');
  // Only what changed since is told.
  o.forget('research', /public file itself/);
  assert.equal(o.hive.tellHouseRules('research', true).length, 1);
  assert.equal(o.notes('research').length, 2);
});

test('a member and Michael hear a changed part of their own instructions; a fresh conversation hears nothing', async (t) => {
  const o = await office(t);
  assert.deepEqual(o.hive.tellHouseRules('nick', false), []);
  assert.deepEqual(o.hive.tellHouseRules('god', false), []);
  assert.deepEqual(o.hive.tellHouseRules('nick', true), []);
  o.forget('nick', /^Only Michael assigns work\./);
  const told = o.hive.tellHouseRules('nick', true);
  assert.equal(told.length, 1);
  const [n] = o.notes('nick');
  assert.match(n.body, /^Your own instructions changed/);
  assert.match(n.body, /correct that note/);
  assert.doesNotMatch(n.body, /Your house rules changed/);
});

test('only the app\'s own note counts as one', () => {
  assert.equal(U.isFixedUpkeep('rules', N.HOUSE_RULES_CHANGED_SUBJECT, N.houseRulesNoticeBody(['1. x'])), true);
  assert.equal(U.isFixedUpkeep('rules', N.HOUSE_RULES_CHANGED_SUBJECT, N.houseRulesNoticeBody([], ['x'])), true);
  assert.equal(U.isFixedUpkeep('rules', N.HOUSE_RULES_CHANGED_SUBJECT, 'Look up this customer'), false);
  assert.equal(U.isFixedUpkeep('office-open', N.HOUSE_RULES_CHANGED_SUBJECT, N.houseRulesNoticeBody(['1. x'])), false);
});
