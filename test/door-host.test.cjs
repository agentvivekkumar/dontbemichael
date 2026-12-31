'use strict';
// Which computers may let people into their office (src/main/doorHost.ts).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { cantHost } = loadTs('src/main/doorHost.ts');
const has = (...paths) => (p) => paths.includes(p);

// Value: protects=areas kept apart in a shared office; fails_when=a computer without the command sandbox can invite people
test('nobody is invited where agents can not be kept apart', async () => {
  let tried = null;
  const starts = (ok) => async (b) => { tried = b; return ok; };
  assert.equal(await cantHost({ platform: 'darwin' }), null);
  assert.equal(await cantHost({ platform: 'win32' }), 'windows');
  const linux = (exists, ok) => cantHost({ platform: 'linux', exists, starts: starts(ok) });
  assert.equal(await linux(has(), true), 'linux', 'no bubblewrap');
  assert.equal(await linux(has('/usr/bin/bwrap'), true), 'linux', 'no socat');
  assert.equal(tried, null, 'nothing is started before both are there');
  assert.equal(await linux(has('/usr/bin/bwrap', '/usr/bin/socat'), false), 'linux', 'bubblewrap is there but not allowed to run');
  assert.equal(await linux(has('/usr/local/bin/bwrap', '/usr/bin/socat'), true), null);
  assert.equal(tried, '/usr/local/bin/bwrap');
});

test('an invite asks first, and every reason has its words', () => {
  const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
  assert.match(read('src/main/index.ts'), /'door:invite'[\s\S]{0,420}?await cantHost\(\{ platform: process\.platform \}\)[\s\S]{0,80}?return \{ ok: false, why: cant \}/);
  const { door } = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).people;
  for (const why of ['network', 'windows', 'linux', 'failed']) assert.ok(door.problem[why], why);
  for (const tip of [door.tip, door.tipHere]) assert.match(tip, /Invite only people you trust\./);
});
