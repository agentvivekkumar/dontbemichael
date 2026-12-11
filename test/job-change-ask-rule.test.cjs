'use strict';

/**
 * When the owner gives standing work to a team member, Michael raises a job
 * change ask so the member's job says so (docs/designs/job-change-after-assignment.md,
 * owner 2026-12-10, D1 to D3). Before this, the decision lived only in a closed
 * card and Michael's messages, and a restarted Michael routed by the old job.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const electron = require.resolve('electron');
require.cache[electron] = {
  id: electron, filename: electron, loaded: true,
  exports: { Notification: class { show() {} static isSupported() { return false; } } }
};

const { HiveManager, HOUSE_RULES, NO_FIT_OPTIONS, JOB_CHANGE_RULE } = loadTs('src/main/hive.ts');
const promptOf = require('./prompt-of.cjs');

async function michael(t, business) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-jobchange-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const biz = path.join(home, 'Documents', 'Shop');
  fs.mkdirSync(biz, { recursive: true });
  const hive = new HiveManager(() => home);
  const opts = business ? { businessFolder: biz, business, docTextCliPath: '/App/docText.js' } : {};
  return promptOf(await hive.ensureAgent({ id: 'god', name: 'Michael', provider: 'claude', cwd: biz, isGod: true }, opts));
}

test('the job change rule says what to raise, for whom, and what each answer means', () => {
  // Value: protects=Michael raises a job change ask after a member pick, one per other member whose job sends the work elsewhere, Not now means once only, a mismatch found later raises it, and the owner is told the buttons by name; fails_when=any part of the rule is dropped; why_new=no rule existed (Kenneth Chuah, 2026-12-10); seam=none; no_claim=Michael's live behavior (prompt text only)
  assert.match(JOB_CHANGE_RULE, /in an option or in their own words/);
  assert.match(JOB_CHANGE_RULE, /"kind": "job-change", "member": "<their id>", "duty": "/);
  assert.match(JOB_CHANGE_RULE, /"raisedBy": "god"/);
  // The owner is told the buttons by their names (2026-12-11 try: Michael said "Choose Used" for a button that reads Use it).
  assert.match(JOB_CHANGE_RULE, /The card's buttons are Use it and Not now, so name those when you tell the owner about it\./);
  assert.match(JOB_CHANGE_RULE, /each other member whose job sends that work to another role/);
  assert.match(JOB_CHANGE_RULE, /naming roles, never people/);
  assert.match(JOB_CHANGE_RULE, /one open job change ask per member/);
  assert.match(JOB_CHANGE_RULE, /While a job change ask is open for a member, route that work to them/);
  assert.match(JOB_CHANGE_RULE, /"Not now" means the job stays as it is and this hand off was once only/);
  assert.match(JOB_CHANGE_RULE, /route that work by the jobs/);
  assert.match(JOB_CHANGE_RULE, /doing work its job says is not theirs, or pointing work at a role nobody holds/);
  assert.doesNotMatch(JOB_CHANGE_RULE, /[–—]/, 'no dashes in owner readable agent text');
});

test('the no fit option no longer leaves the job change to Edit agent alone', () => {
  // Value: protects=the member option points at the job change card; fails_when=the option goes back to "the owner does in Edit agent"; why_new=that wording is how the 21 Nov decision leaked; seam=none; no_claim=none beyond protects
  assert.doesNotMatch(NO_FIT_OPTIONS, /which the owner does in Edit agent/);
  assert.match(NO_FIT_OPTIONS, /give it to an existing team member \(name them; for work that recurs[^)]*job change ask/);
});

test('both of Michael\'s prompts carry the job change rule', async (t) => {
  // Value: protects=the rule reaches Michael in a business office and in a plain office; fails_when=either prompt drops it; why_new=Michael has two no fit texts (hive.ts michaelInstructions and NO_FIT_LINE); seam=ensureAgent prompt; no_claim=none beyond protects
  const biz = await michael(t, { name: 'Shop', city: 'Austin, TX', typeName: 'Retail', briefing: '{Business} sells things.' });
  const own = biz.replace(HOUSE_RULES, '');
  const fit = own.slice(own.indexOf('## When no one fits'), own.indexOf('## Systems the team can only read'));
  assert.ok(fit.includes(JOB_CHANGE_RULE), 'business office: When no one fits carries the rule');
  const plain = await michael(t);
  assert.ok(plain.includes(JOB_CHANGE_RULE), 'plain office: WHEN NO ONE FITS carries the rule');
});
