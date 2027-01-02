'use strict';
// Which businesses run the office (docs/designs/which-businesses-run-the-office.md):
// the record, its id and week, the sender with a fake PostHog and clock, the
// build key check, the wiring in index.ts and the words that disclose it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const {
  COUNT_URL, COUNT_KEY_PATTERN, COUNT_REMOVAL_EMAIL, KINDS, countKind, countPlace, countRecord, countId, countFingerprint,
  isoWeek, isDue, parseState, parseAnonymous, monthOf, countEvent, countKeyForBuild, plainText
} = loadTs('src/shared/officeCount.ts');
const { createOfficeCountSender, FIRST_CHECK_MS, CHECK_EVERY_MS } = loadTs('src/main/officeCount.ts');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('a record needs a business name; place comes from the address as a whole, else the setup line', () => {
  // Value: protects=what is sent (D1, E3); fails_when=a nameless office sends or place fields mix two sources; why_new=new record; seam=none; no_claim=none beyond protects
  assert.equal(countRecord({}), null);
  assert.equal(countRecord({ businessName: '   ' }), null);
  assert.equal(countRecord({ businessName: { x: 1 } }), null, 'unvalidated JSON never throws');
  assert.deepEqual(countRecord({ businessName: 'Pho Saigon Kitchen', businessCity: 'Austin, TX', businessType: 'restaurant-food' }),
    { name: 'Pho Saigon Kitchen', city: 'Austin', region: 'TX', country: '', kind: 'restaurant-food', industryGroup: 'food', industry: '', website: '', ownerName: '', ownerEmail: '' });
  // The address wins as a whole when it has a city, its region empty or not.
  assert.deepEqual(countPlace({ businessCity: 'Austin, TX', companyProfile: { address: { city: 'Round Rock' } } }), { city: 'Round Rock', region: '' });
  assert.deepEqual(countPlace({ businessCity: 'Austin, TX', companyProfile: { address: { city: 'Lyon', region: 'Rhone', country: 'France' } } }), { city: 'Lyon', region: 'Rhone' });
  // The setup line splits on its last comma; with none, all of it is the city.
  assert.deepEqual(countPlace({ businessCity: 'Portland, Maine, US' }), { city: 'Portland, Maine', region: 'US' });
  assert.deepEqual(countPlace({ businessCity: 'Austin TX' }), { city: 'Austin TX', region: '' });
  assert.deepEqual(countPlace({ businessCity: 42 }), { city: '', region: '' });
  assert.equal(countRecord({ businessName: 'A', companyProfile: { address: { country: 'Canada' } } }).country, 'Canada');
});

test('text is plain: controls gone, spaces collapsed, NFC, cut to length', () => {
  // Value: protects=plain text rule; fails_when=line breaks, control or bidi characters or overlong text are sent; why_new=new record; seam=none; no_claim=none beyond protects
  assert.equal(plainText('  Joe\u0000s\n\tBar\u202e  ', 120), 'Joe s Bar');
  assert.equal(plainText('Cafe\u0301', 120), 'Caf\u00e9');
  assert.equal(plainText('x'.repeat(300), 120).length, 120);
  assert.equal(countRecord({ businessName: 'y'.repeat(500) }).name.length, 120);
  assert.equal(plainText(undefined, 10), '');
});

test('every pack kind maps to itself; something else and core read as other; anything else unknown', () => {
  // Value: protects=the kind list stays in step with the packs (hand synced list); fails_when=a new pack is counted as unknown; why_new=new map; seam=none; no_claim=none beyond protects
  const dir = path.join(root, 'resources', 'packs');
  const types = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).businessType);
  assert.ok(types.length >= 6);
  for (const t of types) assert.notEqual(countKind(t), 'unknown', `${t} has a kind`);
  for (const k of KINDS) assert.ok(types.includes(k), `${k} is a pack`);
  assert.equal(countKind(undefined), 'other');
  assert.equal(countKind('core'), 'other');
  assert.equal(countKind('spaceship'), 'unknown');
  assert.equal(countKind(7), 'unknown');
});

test('the office id is a stable hash of the office id, never the id itself', () => {
  // Value: protects=one office one entry, raw id stays home; fails_when=a rename makes a new entry or the raw id is sent; why_new=outside voice 3; seam=none; no_claim=PostHog person merge
  const raw = '3f0c2a1e-9b7d-4c55-8e21-0a1b2c3d4e5f';
  assert.equal(countId(raw), countId(raw));
  assert.notEqual(countId(raw), countId('another-office-id'));
  assert.match(countId(raw), /^[0-9a-f]{16}$/);
  assert.ok(!countId(raw).includes(raw.slice(0, 8)));
});

test('ISO weeks are counted in UTC across year ends', () => {
  // Value: protects=once a week; fails_when=a Sunday and Monday share a week or a year end splits wrongly; why_new=new week; seam=none; no_claim=none beyond protects
  assert.equal(isoWeek(Date.UTC(2026, 11, 18, 12)), '2026-W51');
  assert.equal(isoWeek(Date.UTC(2026, 11, 20, 23, 59)), '2026-W51', 'Sunday ends the week');
  assert.equal(isoWeek(Date.UTC(2026, 11, 21, 0, 0)), '2026-W52', 'Monday starts the next');
  assert.equal(isoWeek(Date.UTC(2021, 0, 3)), '2020-W53');
  assert.equal(isoWeek(Date.UTC(2024, 11, 30)), '2025-W01');
});

test('a send is due in a new week or when the record changed; bad state reads as none', () => {
  // Value: protects=no duplicates and no missed changes; fails_when=same week change is skipped or state file breaks the check; why_new=outside voice 6; seam=none; no_claim=none beyond protects
  const s = { fingerprint: 'aa', week: '2026-W51' };
  assert.equal(isDue(null, 'aa', '2026-W51'), true);
  assert.equal(isDue(s, 'aa', '2026-W51'), false);
  assert.equal(isDue(s, 'aa', '2026-W52'), true);
  assert.equal(isDue(s, 'bb', '2026-W51'), true);
  assert.deepEqual(parseState(JSON.stringify(s)), s);
  for (const bad of [null, '', '{', '[]', '"x"', '{"fingerprint":1,"week":"w"}', '{"week":"w"}']) assert.equal(parseState(bad), null, String(bad));
  const r = countRecord({ businessName: 'A', businessCity: 'B, C' });
  assert.equal(countFingerprint(r), countFingerprint({ ...r }));
  assert.notEqual(countFingerprint(r), countFingerprint({ ...r, name: 'A2' }));
});

test('an office whose kind is other says what it does: the industry the owner typed (owner, 2026-12-21)', () => {
  // Value: protects=the count can tell what an other office does; fails_when=the typed industry is dropped, sent uncut or unclean, or a change to it does not send again; why_new=10 of the first 30 counted offices were other with no way to tell what they do; seam=none; no_claim=whether owners type one
  const src = { businessName: 'Studio Nord', companyProfile: { industry: '  Sound design\nand music\u200b studio  ' } };
  const r = countRecord(src);
  assert.equal(r.kind, 'other');
  assert.equal(r.industry, 'Sound design and music studio', 'one plain line');
  assert.equal(countRecord({ businessName: 'X', companyProfile: { industry: 'y'.repeat(200) } }).industry.length, 80);
  for (const companyProfile of [undefined, null, 'text', { industry: 7 }, { industry: '   ' }]) {
    assert.equal(countRecord({ businessName: 'X', companyProfile }).industry, '', 'unvalidated JSON never throws');
  }
  assert.notEqual(countFingerprint(r), countFingerprint({ ...r, industry: 'Dental clinic' }), 'a changed industry sends again');
  assert.equal(countEvent('phc_k', 'id', r, '2026-W51').properties.$set.industry, 'Sound design and music studio');
});

test('the picked industry is sent as a fixed id beside the typed words, and a change to it sends again', () => {
  // Value: protects=offices group by one name (owner 2026-12-23); fails_when=the pick is dropped, an id off the list is sent, or picking on Needs you waits for next week; why_new=13 typed industries were 13 different answers; seam=none; no_claim=what owners pick
  const group = (businessType, companyProfile) => countRecord({ businessName: 'X', businessType, companyProfile }).industryGroup;
  const r = countRecord({ businessName: 'X', companyProfile: { industryGroup: 'accounting-tax', industry: 'Tax filing' } });
  const sent = countEvent('phc_k', 'id', r, '2026-W51').properties.$set;
  assert.deepEqual([sent.kind, sent.industry_group, sent.industry], ['other', 'accounting-tax', 'Tax filing']);
  assert.notEqual(countFingerprint(r), countFingerprint({ ...r, industryGroup: 'legal' }));
  assert.equal(group('saas-consulting', { industryGroup: 'marketing-design' }), 'marketing-design');
  assert.equal(group('retail-shop', { industryGroup: 'legal' }), 'retail', 'the tile says it');
  assert.equal(group('core', { industryGroup: 'other' }), 'other');
  for (const companyProfile of [undefined, null, 'text', { industryGroup: 7 }, { industryGroup: 'Dental clinic' }]) assert.equal(group(undefined, companyProfile), '');
  assert.equal(group('community-pack', { industryGroup: 'legal' }), '');
  assert.equal(group(9, { industryGroup: 'legal' }), 'legal', 'a type that is no text is no type');
});

test('the website in the company profile goes with the record (owner, 2026-12-21)', () => {
  // Value: protects=two businesses of one name can be told apart; fails_when=the website is dropped, sent uncut or unclean, or a change to it does not send again; why_new=owner asked for the website with the industry line; seam=none; no_claim=whether the address is a real site
  const r = countRecord({ businessName: 'Pho Saigon Kitchen', companyProfile: { website: ' https://phosaigon.example.com\n ' } });
  assert.equal(r.website, 'https://phosaigon.example.com');
  assert.equal(countRecord({ businessName: 'X', companyProfile: { website: 'w'.repeat(500) } }).website.length, 200);
  for (const companyProfile of [undefined, null, 'text', { website: 7 }]) {
    assert.equal(countRecord({ businessName: 'X', companyProfile }).website, '', 'unvalidated JSON never throws');
  }
  assert.notEqual(countFingerprint(r), countFingerprint({ ...r, website: 'https://other.example.com' }), 'a changed website sends again');
  assert.equal(countEvent('phc_k', 'id', r, '2026-W51').properties.$set.website, 'https://phosaigon.example.com');
});

test('the event carries the fields, $set, no IP and no GeoIP', () => {
  // Value: protects=privacy of the body; fails_when=an IP, location or raw id is sent; why_new=outside voice 10; seam=none; no_claim=PostHog honouring $ip null and $geoip_disable
  const r = countRecord({ businessName: 'A', businessCity: 'B, C', businessType: 'retail-shop' });
  const e = countEvent('phc_k', 'abcd', r, '2026-W51');
  assert.equal(e.api_key, 'phc_k');
  assert.equal(e.event, 'office_running');
  assert.equal(e.distinct_id, 'abcd');
  assert.deepEqual(e.properties, {
    name: 'A', city: 'B', region: 'C', country: '', kind: 'retail-shop', industry_group: 'retail', industry: '', website: '', week: '2026-W51',
    $set: { name: 'A', city: 'B', region: 'C', country: '', kind: 'retail-shop', industry_group: 'retail', industry: '', website: '', owner_name: '', owner_email: '' }, $ip: null, $geoip_disable: true
  });
  assert.equal(COUNT_URL, 'https://us.i.posthog.com/i/v0/e/');
});

test('only a release carries the key, and it needs a PostHog project key', () => {
  // Value: protects=a read key never ships, a release never ships silent, test copies and dev runs never count made up offices; fails_when=phx_ or a bare prefix builds, a tag build passes with no key, or a build that is not a release takes a key from the shell; why_new=spec round 2, outside voice 13, owner 2026-12-29 (test offices showed up as businesses); seam=none; no_claim=the real CI run
  for (const raw of [undefined, '  ', ' phc_AbC123-_.xyzWVU0987 ', 'phx_secret']) assert.equal(countKeyForBuild(raw, false), '', 'a build that is not a release never carries a key');
  assert.equal(countKeyForBuild(' phc_AbC123-_.xyzWVU0987 ', true), 'phc_AbC123-_.xyzWVU0987');
  for (const none of [undefined, '', '  ']) assert.throws(() => countKeyForBuild(none, true), /missing/);
  for (const bad of ['phx_secret', 'phc_', 'phc_x', 'phc_AbC123', 'phc_a b c d e f g h i j', 'ghp_x']) assert.throws(() => countKeyForBuild(bad, true), /not a PostHog project key/, bad);
  assert.ok(COUNT_KEY_PATTERN.test('phc_' + 'A1b2C3d4E5f6G7h8'));
  assert.ok(!COUNT_KEY_PATTERN.test('phc_x'), 'a cut key fails the build');
  const vite = read('electron.vite.config.ts');
  assert.match(vite, /import \{ countKeyForBuild \} from '\.\/src\/shared\/officeCount';/);
  assert.match(vite, /__OFFICE_COUNT_KEY__: JSON\.stringify\(countKeyForBuild\(process\.env\.OFFICE_COUNT_KEY, process\.env\.REQUIRE_OFFICE_COUNT_KEY === '1'\)\)/);
  assert.doesNotMatch(vite, /OFFICE_COUNT_HOST/, 'the host is a constant, never a build value');
  const release = read('.github/workflows/release.yml');
  assert.match(release, /OFFICE_COUNT_KEY: \$\{\{ secrets\.OFFICE_COUNT_KEY \}\}/);
  assert.match(release, /REQUIRE_OFFICE_COUNT_KEY: \$\{\{ github\.ref_type == 'tag' && '1' \|\| '' \}\}/);
});

function setup({ responses = [], key = 'phc_k', config, officeId = 'office-1', files = new Map(), start = Date.UTC(2026, 11, 18, 12) } = {}) {
  let now = start;
  const calls = [];
  const logs = [];
  const writes = [];
  const queue = [...responses];
  const timers = [];
  let cfg = config ?? { harnessHome: '/home/a', businessName: 'Pho Saigon Kitchen', businessCity: 'Austin, TX', businessType: 'restaurant-food' };
  let release;
  const sender = createOfficeCountSender({
    key,
    readConfig: () => cfg,
    officeId: () => officeId,
    statePath: () => `/ud/offices/${officeId}/office-count.json`,
    readFile: (p) => files.get(p) ?? null,
    writeFile: (p, d) => { writes.push(p); files.set(p, d); },
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      const next = queue.shift();
      if (next === 'hold') await new Promise((r) => { release = r; });
      if (next === 'offline' || next === undefined) throw new Error('offline');
      if (next === 'timeout') { const e = new Error('t'); e.name = 'TimeoutError'; throw e; }
      return { status: next === 'hold' ? 200 : next };
    },
    now: () => now,
    log: (e) => logs.push(e),
    setTimeout: (fn, ms) => { const t = { fn, ms, kind: 'once', unref() { this.unrefd = true; } }; timers.push(t); return t; },
    setInterval: (fn, ms) => { const t = { fn, ms, kind: 'every', unref() { this.unrefd = true; } }; timers.push(t); return t; },
    clearTimer: (t) => { t.cleared = true; }
  });
  return {
    sender, calls, logs, writes, files, timers,
    setNow: (v) => { now = v; }, setConfig: (c) => { cfg = c; }, release: () => release && release()
  };
}

test('a check sends once a week and saves state only after a 2xx', async () => {
  // Value: protects=weekly count and its state; fails_when=sends twice a week, or saves state after a failure; why_new=new sender; seam=fetch; no_claim=PostHog acceptance
  const s = setup({ responses: [200, 200] });
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.calls.length, 1);
  const body = s.calls[0].body;
  assert.equal(s.calls[0].url, 'https://us.i.posthog.com/i/v0/e/');
  assert.equal(body.api_key, 'phc_k');
  assert.equal(body.distinct_id, countId('office-1'));
  assert.ok(!JSON.stringify(body).includes('office-1'), 'the raw office id never leaves');
  assert.ok(!JSON.stringify(body).includes('/ud/'), 'no paths');
  assert.equal(body.properties.$ip, null);
  assert.equal(body.properties.$geoip_disable, true);
  assert.deepEqual(body.properties.$set, { name: 'Pho Saigon Kitchen', city: 'Austin', region: 'TX', country: '', kind: 'restaurant-food', industry_group: 'food', industry: '', website: '', owner_name: '', owner_email: '' });
  assert.equal(await s.sender.check(), 'not-due', 'same week, same record');
  assert.equal(s.calls.length, 1);
  s.setNow(Date.UTC(2026, 11, 22, 12));
  assert.equal(await s.sender.check(), 'sent', 'a new week');
  assert.equal(s.calls.length, 2);
});

test('a changed record sends again the same week, as the same office', async () => {
  // Value: protects=renames update one entry; fails_when=a change waits a week or makes a new id; why_new=outside voice 3, 6; seam=fetch; no_claim=PostHog merge
  const s = setup({ responses: [200, 200] });
  await s.sender.check();
  s.setConfig({ harnessHome: '/home/a', businessName: 'Pho Saigon Kitchen 2', businessCity: 'Austin, TX', businessType: 'restaurant-food' });
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.calls[1].body.distinct_id, s.calls[0].body.distinct_id);
});

test('failures log fixed words, keep no state and try again at the next check', async () => {
  // Value: protects=no lost week, no silent duplicate; fails_when=state saved after a failure, or a failure throws; why_new=Section 2 error map; seam=fetch; no_claim=real network
  const s = setup({ responses: ['offline', 'timeout', 500, 401, 200] });
  for (const want of ['network', 'timeout', 'status', 'key refused']) {
    assert.equal(await s.sender.check(), 'failed');
    assert.equal(s.logs.at(-1).what, want);
    assert.equal(s.writes.length, 0);
  }
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.writes.length, 1);
  for (const l of s.logs) assert.deepEqual(Object.keys(l).filter((k) => !['kind', 'what', 'status'].includes(k)), [], 'fixed words only');
});

test('corrupt or wrong shape state is treated as none', async () => {
  // Value: protects=state file robustness; fails_when=a bad file throws or blocks sending; why_new=outside voice 10; seam=none; no_claim=none beyond protects
  for (const bad of ['{', '[1]', '{"fingerprint":3}']) {
    const files = new Map([['/ud/offices/office-1/office-count.json', bad]]);
    const s = setup({ responses: [200], files });
    assert.equal(await s.sender.check(), 'sent', bad);
    assert.deepEqual(Object.keys(JSON.parse(files.get('/ud/offices/office-1/office-count.json'))).sort(), ['fingerprint', 'week']);
  }
});

test('no key, no office or no name: nothing is fetched', async () => {
  // Value: protects=dev, CI and source builds never send; offices without a name send nothing; fails_when=any request without a key; why_new=new sender; seam=none; no_claim=none beyond protects
  const off = setup({ key: '' });
  assert.equal(await off.sender.check(), 'off');
  off.sender.start();
  assert.equal(off.timers.length, 0, 'no key, no timers');
  const none = setup({ officeId: null });
  assert.equal(await none.sender.check(), 'no-office');
  const nameless = setup({ config: { harnessHome: '/h' } });
  assert.equal(await nameless.sender.check(), 'no-name');
  assert.equal(off.calls.length + none.calls.length + nameless.calls.length, 0);
});

test('DO_NOT_TRACK does not stop this send; it still stops failure reports', async () => {
  // Value: protects=owner D2 and the failure report promise together; fails_when=the count honours DO_NOT_TRACK, or failure reports stop honouring it; why_new=D2; seam=none; no_claim=the real environment variable
  const prev = process.env.DO_NOT_TRACK;
  process.env.DO_NOT_TRACK = '1';
  try {
    const s = setup({ responses: [200] });
    assert.equal(await s.sender.check(), 'sent');
  } finally {
    if (prev === undefined) delete process.env.DO_NOT_TRACK; else process.env.DO_NOT_TRACK = prev;
  }
  assert.doesNotMatch(read('src/main/officeCount.ts'), /doNotTrack|dntSet|DO_NOT_TRACK['"]/);
  const index = read('src/main/index.ts');
  assert.match(index, /if \(AUTO_FAILURE_REPORTS && __REPORT_KEY__ && !dntSet\(\)\)/, 'failure reports still check DO_NOT_TRACK');
});

// The share box (docs/designs/eu-share-checkbox.md, owner, 2026-12-26).
const shop = { harnessHome: '/home/a', businessName: 'Blumen Berlin', businessType: 'retail-shop' };
const german = (shareInfo, more = {}) => ({ ...shop, companyProfile: { ceo: 'Ana Rivera', email: 'info@example.com', website: 'blumen.example', address: { city: 'Berlin', country: 'Germany' }, ...(shareInfo ? { shareInfo, ownerContact: shareInfo } : {}), ...more } });
const WEEK = 7 * 86_400_000;
const T0 = Date.UTC(2026, 11, 18, 12);

test('an office that said no sends only that one more office in Europe runs', async () => {
  // Value: protects=the owner's no (D2, A7); fails_when=a no sends the named record, any business field or an id that lasts; why_new=share box; seam=fetch; no_claim=that PostHog drops the IP
  assert.equal(countRecord(german('no')), null, 'the second lock');
  const s = setup({ responses: [200, 200], config: german('no') });
  assert.equal(await s.sender.check(), 'sent');
  const { distinct_id: id, ...body } = s.calls[0].body;
  assert.deepEqual(body, {
    api_key: 'phc_k', event: 'office_running_anonymous',
    properties: { region: 'europe', week: '2026-W51', since: '2026-12', first: 'yes', $process_person_profile: false, $ip: null, $geoip_disable: true }
  });
  assert.doesNotMatch(JSON.stringify(s.calls), /Blumen|Berlin|Germany|Ana|example|office-1/);
  assert.notEqual(id, countId('office-1'));
  assert.equal(await s.sender.check(), 'not-due', 'once a week');
  assert.ok(![...s.files.values()].join().includes(id), 'the id is never written down');
  s.setNow(T0 + 3 * WEEK);
  assert.equal(await s.sender.check(), 'sent');
  const next = s.calls[1].body;
  assert.notEqual(next.distinct_id, id, 'no two weeks can be joined');
  assert.deepEqual([next.properties.week, next.properties.since, 'first' in next.properties], ['2027-W01', '2026-12', false]);
  assert.equal(s.calls.length, 2);
});

test('a lost answer or a state that cannot be saved never counts one office twice', async () => {
  // Value: protects=one office, one id a week; fails_when=each try makes a new id (four offices a day); why_new=the named count has a lasting id, this one does not; seam=fetch, writeFile; no_claim=a restart right after a lost answer
  const s = setup({ responses: ['timeout', 500, 200], config: german('no') });
  for (const want of ['failed', 'failed', 'sent']) assert.equal(await s.sender.check(), want);
  assert.equal(new Set(s.calls.map((c) => c.body.distinct_id)).size, 1);
  assert.deepEqual(s.calls.map((c) => c.body.properties.first), ['yes', 'yes', 'yes']);
  const full = bareSender({ readConfig: () => german('no'), writeFile: () => { throw new Error('ENOSPC'); } });
  await full.sender.check();
  await full.sender.check();
  assert.equal(new Set(full.calls.map((c) => JSON.parse(c.init.body).distinct_id)).size, 1);
});

test('taking a yes back stops the record at once; the anonymous count waits a week and calls it no new office', async () => {
  // Value: protects=owner D5, D9; fails_when=the record goes on, the two sends land in one week, or an install is counted that is not one; why_new=share box; seam=fetch held open; no_claim=none beyond protects
  const s = setup({ responses: ['hold', 200, 200, 200], config: german('yes') });
  const first = s.sender.check();
  await new Promise((r) => setImmediate(r));
  s.setConfig(german('no'));
  const second = s.sender.check();
  s.release();
  await Promise.all([first, second]);
  assert.equal(s.calls.length, 1, 'unticked mid send: nothing after it that week');
  s.setNow(Date.UTC(2027, 0, 5));
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.calls[1].body.event, 'office_running_anonymous');
  assert.deepEqual([s.calls[1].body.properties.since, 'first' in s.calls[1].body.properties], ['2027-01', false]);
  // Ticked again: the record is due at once, and only it goes on.
  s.setConfig(german('yes'));
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.calls[2].body.event, 'office_running');
  s.setConfig(german('no'));
  assert.equal(await s.sender.check(), 'not-due');
});

test('only a yes carries the proof; every other office is counted as before, and not again after the update', async () => {
  // Value: protects=offices already running (D4) and the proof (D8); fails_when=an older office goes silent, is counted anonymously or resends once, or proof is missing or on everyone; why_new=share box; seam=none; no_claim=real PostHog
  const yes = countEvent('phc_k', 'id', countRecord(german('yes')), '2026-W51').properties;
  assert.deepEqual([yes.agreed, yes.$set.agreed, yes.$set.owner_email], ['yes', 'yes', 'info@example.com']);
  // The tick that also covers the website is told apart, so nobody else is listed by mistake.
  const site = countEvent('phc_k', 'id', countRecord(german('yes', { shareSite: 'yes' })), '2026-W51').properties;
  assert.deepEqual([site.agreed, site.$set.agreed], ['website', 'website']);
  for (const more of [{}, { ownerContact: 'yes' }, { ownerContact: 'no' }, { shareInfo: 'No' }]) {
    const s = setup({ responses: [200], config: german(undefined, more) });
    assert.equal(await s.sender.check(), 'sent');
    const { event, properties } = s.calls[0].body;
    assert.deepEqual([event, properties.name, 'agreed' in properties, 'agreed' in properties.$set], ['office_running', 'Blumen Berlin', false, false]);
    assert.equal(properties.$set.owner_name, more.ownerContact === 'yes' ? 'Ana Rivera' : '');
  }
  // What 0.7.4 saved for this office; another value would send every office again.
  assert.equal(countFingerprint(countRecord({ businessName: 'Pho Saigon Kitchen', businessCity: 'Austin, TX', businessType: 'restaurant-food' })), '1558a16e50b6d446');
});

test('the anonymous state is read only in its exact shape', () => {
  // Value: protects=no free text from a file is ever sent; fails_when=an edited or older file is sent as since, or throws; why_new=new state; seam=none; no_claim=none beyond protects
  assert.deepEqual(parseAnonymous('{"since":"2026-12","week":"2026-W51"}'), { since: '2026-12', week: '2026-W51' });
  for (const bad of [null, '', '{', 'null', '[]', '{"since":"Blumen","week":"2026-W51"}', '{"since":"2026-12"}', '{"fingerprint":"aa","week":"2026-W51"}']) assert.equal(parseAnonymous(bad), null, String(bad));
  assert.equal(parseState('{"since":"2026-12","week":"2026-W51"}'), null, 'and the named count never takes it for its own');
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 23, 59)), '2026-12');
});

test('the share box never affects error reports', async () => {
  // Value: protects=owner R1, 2026-12-26 (error reports go on whatever the box says); fails_when=a report waits for, or reads, the box; why_new=share box; seam=injected fetch; no_claim=real GitHub
  const { createFailureReporter } = loadTs('src/main/failureReport.ts');
  const { createFailureSender } = loadTs('src/main/failureSender.ts');
  for (const answer of ['yes', 'no', undefined]) {
    await setup({ responses: [200], config: german(answer) }).sender.check();
    const files = new Map();
    const filed = [];
    const reporter = createFailureReporter({
      enabled: true, ledgerPath: '/ud/failures.jsonl', appVersion: '0.7.5', platform: 'darwin', osVersion: '15.1.0', arch: 'arm64',
      now: () => T0, sha256: (x) => require('node:crypto').createHash('sha256').update(x).digest('hex'), engineFor: () => 'claude',
      officeBreakActive: () => false, doNotTrack: () => false, signalName: () => undefined,
      readFile: (f) => files.get(f) ?? null, writeFile: (f, d) => files.set(f, d), warn: () => {}
    });
    const e = new Error('x');
    e.stack = 'Error\n    at f (/x/app.asar/out/main/index.js:1:1)';
    reporter.reportFailure('router-throw', e);
    const answers = [{ status: 200, json: { items: [] } }, { status: 201, json: { number: 7 } }];
    await createFailureSender({
      key: 'k', appVersion: '0.7.5', reporter, now: () => T0, log: () => {},
      fetch: async (url, init) => { filed.push(init.method); const a = answers.shift(); return { status: a.status, headers: { get: () => null }, json: async () => a.json }; }
    }).tick();
    assert.deepEqual([filed.at(-1), reporter.pending().length], ['POST', 0], String(answer));
  }
  for (const f of ['src/main/failureReport.ts', 'src/main/failureSender.ts', 'src/shared/failureReport.ts', 'src/main/doNotTrack.ts']) assert.doesNotMatch(read(f), /shareInfo|saidNo/, f);
});

test('checks asked for during a send wait, then run once more', async () => {
  // Value: protects=a record saved mid send is still sent, never two requests at once; fails_when=concurrent POSTs or a lost change; why_new=Section 4 async ordering; seam=fetch held open; no_claim=none beyond protects
  const s = setup({ responses: ['hold', 200] });
  const first = s.sender.check();
  await new Promise((r) => setImmediate(r));
  s.setConfig({ harnessHome: '/home/a', businessName: 'New Name', businessCity: 'Austin, TX', businessType: 'restaurant-food' });
  const second = s.sender.check();
  assert.equal(s.calls.length, 1, 'one request at a time');
  s.release();
  await Promise.all([first, second]);
  assert.equal(s.calls.length, 2, 'the change is sent after the first finishes');
  assert.equal(s.calls[1].body.properties.name, 'New Name');
});

test('timers start once, unref, at 5 minutes and every 6 hours; stop clears them and blocks the state write', async () => {
  // Value: protects=timer lifecycle across quit, switch and reset; fails_when=timers keep the app alive or write after a reset; why_new=outside voice 8; seam=injected timers; no_claim=real Electron quit
  const s = setup({ responses: ['hold'] });
  s.sender.start();
  s.sender.start();
  assert.equal(s.timers.length, 2);
  assert.deepEqual(s.timers.map((t) => [t.kind, t.ms, t.unrefd]), [['once', FIRST_CHECK_MS, true], ['every', CHECK_EVERY_MS, true]]);
  assert.equal(FIRST_CHECK_MS, 5 * 60_000);
  assert.equal(CHECK_EVERY_MS, 6 * 3600_000);
  const p = s.sender.check();
  await new Promise((r) => setImmediate(r));
  s.sender.stop();
  assert.ok(s.timers.every((t) => t.cleared));
  s.release();
  assert.equal(await p, 'stopped');
  assert.equal(s.writes.length, 0, 'nothing written after stop');
});

test('a saved setting checks now, but a business switch is left to the relaunched app', async () => {
  // Value: protects=the switch race; fails_when=a send starts that the restart would cut; why_new=outside voice 7; seam=none; no_claim=real relaunch
  const s = setup({ responses: [200] });
  s.sender.configWritten({ harnessHome: '/home/a' });
  assert.equal(s.calls.length, 0, 'not started yet');
  s.sender.start();
  s.sender.configWritten({ harnessHome: '/home/b' });
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 0, 'a new home is a switch');
  s.sender.configWritten({ harnessHome: '/home/a' });
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 1);
});

test('index.ts wires the sender: per office state, start, saves, and stop in quit, switch and reset', () => {
  // Value: protects=the feature actually runs and stops; fails_when=the sender is built but never started or never stopped; why_new=outside voice 10; seam=none; no_claim=runtime order
  const index = read('src/main/index.ts');
  assert.match(index, /const officeCount = createOfficeCountSender\(\{\n\s+key: __OFFICE_COUNT_KEY__,/);
  assert.match(index, /statePath: \(\) => officeDataPath\('office-count\.json'\),/);
  assert.match(index, /writeFile: \(path, data\) => \{ mkdirSync\(dirname\(path\), \{ recursive: true \}\); writeFileSync\(path, data\); \},/);
  assert.match(index, /officeId: \(\) => currentOfficeId\(\),/);
  assert.match(index, /\nofficeCount\.start\(\);\nonConfigWritten\(\(next\) => officeCount\.configWritten\(next\)\);/);
  assert.match(index, /try \{ officeCount\.stop\(\); \} catch \(e\) \{ console\.error\('\[quit\] officeCount\.stop:', e\); \}/);
  assert.match(index, /try \{ officeCount\.stop\(\); \} catch \(e\) \{ console\.error\('\[changeHome\] officeCount\.stop:', e\); \}\n\s+allowQuit = true;/);
  assert.match(index, /step\('officeCount\.stop', \(\) => officeCount\.stop\(\)\);/);
  const reset = read('src/main/factoryReset.ts');
  assert.match(reset, /'office-count\.json',/);
});

test('setup and Settings show the count words beside Business name, and the docs say it', () => {
  // Value: protects=the disclosure everywhere (D1, D8); fails_when=an icon or a doc still promises no usage data; why_new=D1; seam=none; no_claim=how the bubble looks
  const wizard = read('src/renderer/src/components/OnboardingWizard.tsx');
  assert.match(wizard, /info=\{asksToShare\(profile\.address\?\.country\) \? t\('companyProfile\.shareInfoTip', \{ email: CONTACT_EMAIL \}\) : t\('onboarding\.business\.countInfo', \{ email: CONTACT_EMAIL \}\)\}/);
  const fields = read('src/renderer/src/components/CompanyProfileFields.tsx');
  assert.match(fields, /<Field label=\{t\('onboarding\.business\.nameLabel'\)\} required info=\{share \? shareTip : t\('onboarding\.business\.countInfo', \{ email: CONTACT_EMAIL \}\)\}>/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  const words = en.onboarding.business.countInfo;
  assert.equal(COUNT_REMOVAL_EMAIL, 'hello@dontbemichael.com');
  for (const bit of ['100% free', 'business name, website, city, state, country, kind of business, industry and what you do if you typed it', 'once a week', 'PostHog', 'never sell it', 'may list your business by name, place, website and logo on our site', 'email {{email}}.']) assert.ok(words.includes(bit), bit);
  assert.doesNotMatch(words, /[\u2013\u2014]| - /, 'no dashes');
  const tel = read('TELEMETRY.md');
  assert.match(tel, /## Which businesses run the office/);
  assert.match(tel, /\*\*Don't Be Michael is 100% free\.\*\*/);
  assert.match(tel, /never sell it\. We may list your business by\nname, place, website and logo on dontbemichael\.com/);
  assert.doesNotMatch(tel, /never share/);
  assert.doesNotMatch(words, /never share/);
  assert.match(tel, /`DO_NOT_TRACK` does not stop it/);
  assert.match(tel, /\*\*To be removed\.\*\* Email hello@dontbemichael\.com/);
  assert.match(tel, /us\.i\.posthog\.com/);
  // The share box (owner, 2026-12-26): the page says who is asked and all that is sent without a tick.
  for (const bit of [/\*\*Where we ask first\.\*\*/, /\| `agreed` \|/, /\| `region` \| `europe` \|/, /\| `since` \|/, /\| `first` \|/, /never affects failure reports/]) assert.match(tel, bit);
  assert.match(tel, /\| `owner_name` \|[^\n]*\n\| `owner_email` \|/);
  assert.match(tel, /no other person's name or email/);
  assert.doesNotMatch(tel, /The app sends no usage data/);
  assert.doesNotMatch(tel, /one of two times/);
  const readme = read('README.md');
  assert.match(readme, /\*\*Which businesses run the office\.\*\* Don't Be Michael is 100% free\./);
  assert.match(readme, /setup asks before any of this is sent/);
  assert.match(readme, /TELEMETRY\.md#which-businesses-run-the-office/);
  assert.doesNotMatch(readme, /\*\*No usage data\.\*\*/);
  const design = read('branding/DESIGN.md');
  assert.match(design, /the app sends no usage data\nbeyond which businesses run the office/);
});

function bareSender(over = {}) {
  const calls = [];
  const logs = [];
  const timers = [];
  const sender = createOfficeCountSender({
    key: 'phc_k',
    readConfig: () => ({ harnessHome: '/home/a', businessName: 'Pho Saigon Kitchen', businessCity: 'Austin, TX' }),
    officeId: () => 'office-1',
    statePath: () => '/ud/offices/office-1/office-count.json',
    readFile: () => null,
    writeFile: () => {},
    fetch: async (url, init) => { calls.push({ url, init }); return { status: 200 }; },
    now: () => Date.UTC(2026, 11, 18, 12),
    log: (e) => logs.push(e),
    setTimeout: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
    setInterval: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
    clearTimer: () => {},
    ...over
  });
  return { sender, calls, logs, timers };
}

test('the request is a JSON POST that carries a 10 second time limit', async () => {
  // Value: protects=a stalled PostHog cannot hold the one in flight check forever; fails_when=the time limit signal is dropped, its length changes, or the request is not a JSON POST; why_new=ship coverage audit, the timeout dep was never exercised; seam=injected fetch and timeout; no_claim=AbortSignal.timeout firing in Electron
  const signal = new AbortController().signal;
  const asked = [];
  const s = bareSender({ timeout: (ms) => { asked.push(ms); return signal; } });
  assert.equal(await s.sender.check(), 'sent');
  assert.deepEqual(asked, [10_000]);
  const { init } = s.calls[0];
  assert.equal(init.signal, signal, 'the limit reaches fetch');
  assert.equal(init.method, 'POST');
  assert.deepEqual(init.headers, { 'content-type': 'application/json' });
});

test('a state file that cannot be read or written never breaks a check', async () => {
  // Value: protects=checks run from timers never reject; fails_when=a read or write error escapes as a rejected check (an unhandled rejection in the main process) or the sent count is reported as failed; why_new=ship coverage audit, the file error branches were never exercised; seam=injected readFile and writeFile; no_claim=real disk errors
  const s = bareSender({
    readFile: () => { throw new Error('EACCES'); },
    writeFile: () => { throw new Error('ENOSPC'); }
  });
  assert.equal(await s.sender.check(), 'sent');
  assert.equal(s.calls.length, 1, 'an unreadable state reads as none, so the send goes out');
  assert.deepEqual(s.logs, [{ kind: 'office-count', what: 'state not saved' }], 'fixed words, no error text');
});

test('the timers run a check, and a stopped sender never starts again', async () => {
  // Value: protects=the 5 minute and 6 hour timers really send, and nothing sends after a quit, switch or reset; fails_when=a timer fires without checking, start after stop arms timers again, or every stop guard on the saved setting path is gone; why_new=ship coverage audit, the timer callbacks and the stopped guards were never run; seam=injected timers; no_claim=real Node timers, or any single one of the three stop guards on the saved setting path (configWritten's two and once's)
  const s = bareSender();
  s.sender.start();
  s.timers[0].fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 1, 'the first timer sends');
  s.timers[1].fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 2, 'the every 6 hours timer checks too (a new state file each time here)');
  const t = bareSender();
  t.sender.start();
  t.sender.stop();
  t.sender.start();
  assert.equal(t.timers.length, 2, 'no new timers after stop');
  t.sender.configWritten({ harnessHome: '/home/a' });
  await new Promise((r) => setImmediate(r));
  assert.equal(t.calls.length, 0, 'a saved setting after stop sends nothing');
});

test('a first setup is counted at once, and saves after it still check', async () => {
  // Value: protects=a new office is counted when setup finishes, not hours later; fails_when=the setup write that names the first home is taken for a business switch and every save that session is skipped; why_new=ship plan audit (first run gap); seam=injected config and fetch; no_claim=the real setup flow's write order
  const s = setup({ responses: [200, 200], config: { harnessHome: null } });
  s.sender.start();
  s.setConfig({ harnessHome: '/home/new', businessName: 'Pho Saigon Kitchen', businessCity: 'Austin, TX', businessType: 'restaurant-food' });
  s.sender.configWritten({ harnessHome: '/home/new' });
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 1, 'setup naming the first home sends');
  s.setConfig({ harnessHome: '/home/new', businessName: 'Pho Saigon Kitchen Two', businessCity: 'Austin, TX', businessType: 'restaurant-food' });
  s.sender.configWritten({ harnessHome: '/home/new' });
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 2, 'a later profile save in the same session sends its change');
  s.sender.configWritten({ harnessHome: '/home/other' });
  await new Promise((r) => setImmediate(r));
  assert.equal(s.calls.length, 2, 'a switch away from it is still left to the relaunched app');
});

test('a long name is cut at a whole character, and the joiners some scripts need are kept', () => {
  // Value: protects=every name sent is valid text in its own script; fails_when=a cut leaves half an emoji (a lone surrogate PostHog may refuse) or ZWNJ/ZWJ are stripped from Persian, Indic or emoji names; why_new=ship red team; seam=none; no_claim=PostHog's handling of the text
  const cut = plainText('a'.repeat(119) + '\u{1F600} Cafe', 120);
  assert.doesNotMatch(cut, /[\uD800-\uDBFF]$/, 'no half emoji at the cut');
  assert.equal(Array.from(cut).length <= 120, true);
  assert.equal(plainText('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', 120), '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', 'ZWNJ kept');
  assert.equal(plainText('\u{1F468}\u200D\u{1F469}', 120), '\u{1F468}\u200D\u{1F469}', 'ZWJ kept');
  assert.equal(plainText('a\u200Bb\u0007c\u202Ed', 120), 'a b c d', 'other control and format characters still go');
});
