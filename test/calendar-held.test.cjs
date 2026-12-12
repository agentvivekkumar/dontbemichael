/* Calendar changes held for the owner (owner, 2026-12-11): under Send on
 * approval a change that reaches outside guests waits on Needs you as the exact
 * change, and Approve has the app make it at Google and tell the member. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const loadTs = require('./load-ts.cjs');

const google = loadTs('src/main/google.ts');
const { CalendarHeldStore, CALENDAR_HELD_EXPIRE_MS } = loadTs('src/main/calendarHeld.ts');

const acct = (id, email) => ({ id, email, services: ['calendar', 'drive'], keyFingerprint: 'fp', status: 'connected', createdAt: 1, updatedAt: 1 });
const tokens = { get: async () => 'tok', forget: () => {} };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** One office: Pam on Send on approval with calendar change on hello@. */
function office() {
  const dir = mkdtempSync(join(tmpdir(), 'cal-held-'));
  const cfg = { google: [acct('g1', 'hello@acme.example')], agentCapabilities: { pam: { google: { g1: { calendar: 'change' } }, email: { enabled: true, mailboxes: ['m1'], send: false, sending: 'approval' } } } };
  const calls = [];
  const told = [];
  let changed = 0;
  let event = { id: 'ev1', summary: 'Intro call', htmlLink: 'https://calendar.google.com/ev1', attendees: [{ email: 'hello@acme.example', self: true }, { email: 'founder@client.example' }], hangoutLink: 'https://meet.google.com/abc' };
  const fetchImpl = async (url, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(init.body) : undefined });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    if (method === 'PATCH') { event = { ...event, ...JSON.parse(init.body) }; return json(200, event); }
    if (method === 'POST') return json(200, { id: 'ev9', htmlLink: 'https://calendar.google.com/ev9' });
    return json(200, event);
  };
  const deps = { getConfig: () => cfg, tokens, fetchImpl, sleep: async () => {} };
  const store = new CalendarHeldStore({
    path: join(dir, 'calendar-held.json'),
    tell: (to, subject, body) => told.push({ to, subject, body }),
    changed: () => { changed++; },
    make: (h) => google.makeHeldCalendarChange(deps, h)
  });
  deps.hold = (h) => store.hold(h);
  return { dir, cfg, deps, store, calls, told, changed: () => changed, guests: (list) => { event = { ...event, attendees: list.map((email) => ({ email })) }; }, done: () => rmSync(dir, { recursive: true, force: true }) };
}

const move = { account: 'hello@acme.example', event_id: 'ev1', start: '2026-12-11T14:30:00-06:00', end: '2026-12-11T15:00:00-06:00', time_zone: 'America/Chicago', description: 'Intro call. 2:30 PM Austin.', notify_attendees: true };

test('a move that emails outside guests is held as the exact change, and Approve makes it at Google and tells the member', async () => {
  const o = office();
  try {
    const r = await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    assert.equal(r.status, 200);
    assert.equal(r.body.waiting_for_owner, true);
    assert.match(r.body.why, /if they approve, the app makes it and tells you/);
    assert.equal(o.calls.filter((c) => c.method === 'PATCH').length, 0, 'nothing changed at Google yet');
    const [h] = o.store.waiting();
    assert.equal(h.kind, 'change');
    assert.equal(h.title, 'Intro call');
    assert.equal(h.link, 'https://calendar.google.com/ev1');
    assert.deepEqual(h.what, { start: move.start, end: move.end, timeZone: 'America/Chicago', description: move.description });
    assert.equal(h.notify, true);
    assert.ok(JSON.parse(readFileSync(join(o.dir, 'calendar-held.json'), 'utf8')).held.length === 1, 'kept in the app data folder');

    // The member asks again: still one card.
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    assert.equal(o.store.waiting().length, 1);

    const res = await o.store.decide(h.id, 'approve');
    assert.deepEqual(res, { ok: true });
    const patch = o.calls.find((c) => c.method === 'PATCH');
    assert.match(patch.url, /\/calendars\/primary\/events\/ev1\?sendUpdates=all$/);
    assert.deepEqual(patch.body.start, { dateTime: move.start, timeZone: 'America/Chicago' });
    assert.equal(patch.body.description, move.description);
    assert.equal(o.store.waiting().length, 0);
    assert.equal(o.told.length, 1);
    assert.equal(o.told[0].to, 'pam');
    assert.match(o.told[0].body, /approved your change to "Intro call" on hello@acme\.example, and the app made the change\. Google emailed the guests about it\. Do not make it again\./);
  } finally { o.done(); }
});

test('Don\'t change tells the member and changes nothing; a second press finds no card', async () => {
  const o = office();
  try {
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    const [h] = o.store.waiting();
    assert.deepEqual(await o.store.decide(h.id, 'decline'), { ok: true });
    assert.equal(o.calls.filter((c) => c.method === 'PATCH').length, 0);
    assert.match(o.told[0].body, /did not approve your change to "Intro call".*Nothing was changed\. Do not make it another way\./);
    assert.deepEqual(await o.store.decide(h.id, 'approve'), { ok: false });
  } finally { o.done(); }
});

test('when Google refuses, the card stays with the reason and the member hears nothing yet; a press while making does nothing', async () => {
  const o = office();
  try {
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    const [h] = o.store.waiting();
    const base = o.deps.fetchImpl;
    o.deps.fetchImpl = async (url, init) => ((init?.method ?? 'GET') === 'PATCH' ? json(404, {}) : base(url, init));
    const res = await o.store.decide(h.id, 'approve');
    assert.equal(res.ok, false);
    assert.match(res.reason, /found nothing with that id/);
    assert.equal(o.store.waiting().length, 1);
    assert.equal(o.told.length, 0);

    o.deps.fetchImpl = base;
    let release;
    const slow = new Promise((r) => { release = r; });
    o.deps.fetchImpl = async (url, init) => { if ((init?.method ?? 'GET') === 'PATCH') await slow; return base(url, init); };
    const first = o.store.decide(h.id, 'approve');
    assert.deepEqual(await o.store.decide(h.id, 'approve'), { ok: false }, 'the second press does nothing');
    release();
    assert.deepEqual(await first, { ok: true });
    assert.equal(o.told.length, 1);
  } finally { o.done(); }
});

test('a member who lost calendar access since: Approve changes nothing and says why', async () => {
  const o = office();
  try {
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    const [h] = o.store.waiting();
    o.cfg.agentCapabilities.pam.google.g1.calendar = 'read';
    const before = o.calls.length;
    const res = await o.store.decide(h.id, 'approve');
    assert.equal(res.ok, false);
    assert.match(res.reason, /no longer has calendar access/);
    assert.equal(o.calls.length, before, 'Google was not called');
  } finally { o.done(); }
});

test('cancel and invite: Approve deletes with a notice, and adds the held guests to today\'s list', async () => {
  const o = office();
  try {
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_delete_event', { event_id: 'ev1', notify_attendees: true });
    const made = await google.handleGoogleRequest(o.deps, 'pam', 'calendar_create_event', { title: 'Demo', start: '2026-12-14T10:00:00-06:00', end: '2026-12-14T10:30:00-06:00', attendees: ['lee@other.example'], notify_attendees: true });
    assert.deepEqual(made.body.guests_not_invited, ['lee@other.example']);
    assert.match(made.body.why, /if they approve, the app invites them/);
    const [cancel, invite] = o.store.waiting();
    assert.equal(cancel.kind, 'cancel');
    assert.equal(invite.kind, 'invite');
    assert.equal(invite.eventId, 'ev9');
    await o.store.decide(cancel.id, 'approve');
    assert.ok(o.calls.some((c) => c.method === 'DELETE' && /events\/ev1\?sendUpdates=all$/.test(c.url)));
    await o.store.decide(invite.id, 'approve');
    const patch = o.calls.filter((c) => c.method === 'PATCH').pop();
    assert.match(patch.url, /events\/ev9\?sendUpdates=all$/);
    assert.deepEqual(patch.body.attendees.map((a) => a.email), ['hello@acme.example', 'founder@client.example', 'lee@other.example'], 'guests already there stay');
    assert.match(o.told[0].body, /the app cancelled the event/);
    assert.match(o.told[1].body, /the app invited the guests/);
  } finally { o.done(); }
});

test('undecided after a day: taken off and the member told; a change being made when the app stopped shows again', async () => {
  const o = office();
  try {
    let now = 1_000;
    const store = new CalendarHeldStore({ path: join(o.dir, 'calendar-held.json'), tell: (to, s, b) => o.told.push({ to, b }), changed: () => {}, make: async () => ({ ok: true }), now: () => now });
    assert.equal(store.hold({ agentId: 'pam', accountId: 'g1', account: 'hello@acme.example', calendarId: 'primary', eventId: 'ev1', title: 'Intro call', kind: 'change', what: { title: 'New' }, notify: true, patch: { summary: 'New' } }), true);
    const raw = JSON.parse(readFileSync(join(o.dir, 'calendar-held.json'), 'utf8'));
    raw.held[0].state = 'making';
    require('node:fs').writeFileSync(join(o.dir, 'calendar-held.json'), JSON.stringify(raw));
    const again = new CalendarHeldStore({ path: join(o.dir, 'calendar-held.json'), tell: (to, s, b) => o.told.push({ to, b }), changed: () => {}, make: async () => ({ ok: true }), now: () => now });
    assert.equal(again.waiting()[0].state, 'waiting');
    now += CALENDAR_HELD_EXPIRE_MS + 1;
    assert.equal(again.waiting().length, 0);
    assert.match(o.told[0].b, /did not decide your change to "Intro call".*within a day, so it was not made/);
  } finally { o.done(); }
});

test('the card is on Needs you with Approve and Don\'t change, and its words have no dashes', () => {
  const read = (p) => readFileSync(join(__dirname, '..', p), 'utf8');
  const tab = read('src/renderer/src/components/AskMeTab.tsx');
  assert.match(tab, /<CalendarHeldCards held=\{calendarHeld\}/);
  const card = read('src/renderer/src/components/CalendarHeldCards.tsx');
  assert.match(card, /decideCalendarHeld\(h\.id, decision\)/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).calendarHeld;
  assert.equal(en.approve, 'Approve');
  assert.equal(en.decline, 'Don\'t change');
  for (const v of Object.values(en)) assert.doesNotMatch(v, /[–—]| - /);
  const main = read('src/main/index.ts');
  assert.match(main, /ipcMain\.handle\('calendarHeld:decide', async \(evt, id: unknown, decision: unknown\) => \{\n  if \(!fromAppPage\(evt\)/);
});

test('Approve on a guest change keeps a guest added or taken off since it was held (ship review)', async () => {
  // Value: protects=Approve does only what the card showed, against today's guests; fails_when=the guest list saved at hold time is sent back, dropping a new guest or re-adding a removed one; why_new=0.5.9 ship review; seam=fake Google
  const o = office();
  try {
    const r = await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', { account: 'hello@acme.example', event_id: 'ev1', attendees: ['hello@acme.example', 'lee@other.example'], notify_attendees: true });
    assert.equal(r.body.waiting_for_owner, true);
    const [h] = o.store.waiting();
    assert.deepEqual(h.what.invite, ['lee@other.example']);
    assert.deepEqual(h.what.remove, ['founder@client.example']);
    // Since then, someone added Kim and took the owner's own address off.
    o.guests(['founder@client.example', 'kim@partner.example']);
    assert.deepEqual(await o.store.decide(h.id, 'approve'), { ok: true });
    const patch = o.calls.filter((c) => c.method === 'PATCH').pop();
    assert.deepEqual(patch.body.attendees.map((a) => a.email), ['kim@partner.example', 'lee@other.example'], 'Kim stays, founder goes as the card said, the owner is not put back');
  } finally { o.done(); }
});

test('the held list is never saved over when it could not be read, a failed save keeps nothing, and a change past its day is not made (0.5.9 ship review)', async () => {
  // Value: protects=held changes survive a passing read failure, a card the member was told could not be made never shows, and Approve after a day makes nothing; fails_when=an unreadable file is replaced by an empty list, a failed hold lingers, or a late Approve reaches Google; why_new=ship review (Windows lock wipes the store); seam=real files, fake Google
  const { writeFileSync } = require('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'cal-held-read-'));
  try {
    const path = join(dir, 'calendar-held.json');
    const keep = { held: [{ id: 'cal-1', agentId: 'pam', accountId: 'g1', account: 'a@x.example', calendarId: 'primary', eventId: 'ev1', title: 'T', kind: 'cancel', what: {}, notify: false, state: 'waiting', created: Date.now() }] };
    writeFileSync(path, '{"held": [');
    const told = [];
    let made = 0;
    const store = new CalendarHeldStore({ path, tell: (...a) => told.push(a), changed: () => {}, make: async () => { made++; return { ok: true }; } });
    const input = { agentId: 'pam', accountId: 'g1', account: 'a@x.example', calendarId: 'primary', eventId: 'ev2', title: 'U', kind: 'cancel', what: {}, notify: false };
    assert.equal(store.hold(input), false, 'not kept while the list cannot be read');
    assert.equal(readFileSync(path, 'utf8'), '{"held": [', 'the file is never saved over');
    assert.deepEqual(store.waiting(), []);
    writeFileSync(path, JSON.stringify(keep));
    assert.deepEqual(store.waiting().map((h) => h.id), ['cal-1'], 'read once it can be');

    // A save that fails takes the new card back out.
    // (Its folder is missing: read as empty, then the write fails.)
    const blocked = join(dir, 'nowhere', 'calendar-held.json');
    const s2 = new CalendarHeldStore({ path: blocked, tell: () => {}, changed: () => {}, make: async () => ({ ok: true }) });
    assert.equal(s2.hold(input), false);
    assert.deepEqual(s2.waiting(), [], 'the card the member was told could not be made never shows');

    // Past its day before the sweep: Approve makes nothing and the member hears it expired.
    let now = Date.now();
    const s3 = new CalendarHeldStore({ path: join(dir, 'late.json'), now: () => now, tell: (...a) => told.push(a), changed: () => {}, make: async () => { made++; return { ok: true }; } });
    assert.equal(s3.hold(input), true);
    const [h] = s3.waiting();
    now += CALENDAR_HELD_EXPIRE_MS + 1;
    assert.deepEqual(await s3.decide(h.id, 'approve'), { ok: false });
    assert.equal(made, 0);
    assert.match(told.pop()[1], /expired/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a member set to Draft only since the change was held: Approve makes nothing and says why (0.5.9 ship review)', async () => {
  // Value: protects=Approve never reaches outside guests for a member who may no longer do so, as a waiting email is withdrawn; fails_when=only calendar access is checked; why_new=ship review; seam=fake Google
  const o = office();
  try {
    await google.handleGoogleRequest(o.deps, 'pam', 'calendar_update_event', move);
    const [h] = o.store.waiting();
    o.cfg.agentCapabilities.pam.email.sending = 'draft';
    const res = await o.store.decide(h.id, 'approve');
    assert.equal(res.ok, false);
    assert.match(res.reason, /Draft only/);
    assert.equal(o.calls.filter((c) => c.method === 'PATCH').length, 0);
  } finally { o.done(); }
});
