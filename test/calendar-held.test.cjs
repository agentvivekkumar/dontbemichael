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
  return { dir, cfg, deps, store, calls, told, changed: () => changed, done: () => rmSync(dir, { recursive: true, force: true }) };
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
