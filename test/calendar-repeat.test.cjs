/* Repeating events (owner, 2026-12-24): "why can't repeat events be created
 * like single events?" A weekly call took one approval per date, because the
 * calendar tool had no way to say an event repeats. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const loadTs = require('./load-ts.cjs');

const google = loadTs('src/main/google.ts');
const { CalendarHeldStore } = loadTs('src/main/calendarHeld.ts');
const { momentOf, moveSeries } = loadTs('src/shared/calendarRepeat.ts');

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const zone = 'America/Chicago';
const at = (dateTime) => ({ dateTime, timeZone: zone });

/** One office, with a weekly Wednesday call at 6 pm since 4 Nov ("ser"), its
 *  30 Dec date ("ser_1230") and an event that happens once ("one"). */
function office(sending = 'approval') {
  const dir = mkdtempSync(join(tmpdir(), 'cal-repeat-'));
  const cfg = {
    google: [{ id: 'g1', email: 'hello@acme.example', services: ['calendar'], keyFingerprint: 'fp', status: 'connected', createdAt: 1, updatedAt: 1 }],
    agentCapabilities: { pam: { google: { g1: { calendar: 'change' } }, email: { enabled: true, mailboxes: ['m1'], send: sending === 'send', sending } } }
  };
  const guests = [{ email: 'hello@acme.example', self: true }, { email: 'lee@other.example' }];
  const events = {
    ser: { id: 'ser', summary: 'Weekly call', start: at('2026-11-04T18:00:00-06:00'), end: at('2026-11-04T18:30:00-06:00'), recurrence: ['RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=WE'], attendees: guests },
    ser_1230: { id: 'ser_1230', recurringEventId: 'ser', summary: 'Weekly call', originalStartTime: at('2026-12-30T18:00:00-06:00'), start: at('2026-12-30T18:00:00-06:00'), end: at('2026-12-30T18:30:00-06:00'), attendees: guests },
    one: { id: 'one', summary: 'Intro', start: at('2026-12-30T09:00:00-06:00'), end: at('2026-12-30T09:30:00-06:00') }
  };
  const calls = []; const told = [];
  const fetchImpl = async (url, init) => {
    const method = init?.method ?? 'GET'; const body = init?.body ? JSON.parse(init.body) : undefined;
    const id = decodeURIComponent(/\/events\/([^?]+)/.exec(url)?.[1] ?? '');
    if (method !== 'GET') calls.push({ method, id, url, body });
    if (method === 'POST') { events.new = { id: 'new', ...body }; return json(200, events.new); }
    if (!events[id]) return json(404, { error: { code: 404, message: 'Not Found' } });
    if (method === 'DELETE') { delete events[id]; return new Response(null, { status: 204 }); }
    if (method === 'PATCH') events[id] = { ...events[id], ...body };
    return json(200, events[id]);
  };
  const deps = { getConfig: () => cfg, tokens: { get: async () => 'tok', forget: () => {} }, fetchImpl, sleep: async () => {} };
  const store = new CalendarHeldStore({ path: join(dir, 'held.json'), tell: (to, subject, body) => told.push(body), changed: () => {}, make: (h) => google.makeHeldCalendarChange(deps, h) });
  deps.hold = (h) => store.hold(h);
  return { events, calls, told, store, ask: (op, body) => google.handleGoogleRequest(deps, 'pam', op, body), done: () => rmSync(dir, { recursive: true, force: true }) };
}

const call = { title: 'Weekly call', start: '2026-12-30T18:00:00-06:00', end: '2026-12-30T18:30:00-06:00', time_zone: zone };

test('a weekly call with an outside guest is one event and one approval, for every date', async () => {
  // Value: protects=one approval covers the series and says so; fails_when=the pattern is dropped, or only one date is held; why_new=owner 2026-12-24; seam=handleGoogleRequest and the store with a fake Google
  const o = office();
  try {
    const r = await o.ask('calendar_create_event', { ...call, repeats: 'weekly', repeat_until: '2027-03-31', attendees: ['lee@other.example'], notify_attendees: true });
    assert.equal(r.status, 200);
    assert.equal(r.body.created.whole_series, true);
    // The last day whole, in the call's zone: daylight time by then.
    assert.deepEqual(o.calls[0].body.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270401T045959Z']);
    assert.equal(o.calls[0].body.start.timeZone, zone);
    const [h] = o.store.waiting();
    assert.equal(o.store.waiting().length, 1);
    assert.deepEqual(h.event.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270401T045959Z']);
    assert.deepEqual(await o.store.decide(h.id, 'approve'), { ok: true });
    assert.equal(o.calls.at(-1).id, 'new', 'the guest is added to the series itself');
    assert.match(o.told[0], /the app invited the guests, for every date in the series\./);
  } finally { o.done(); }
});

test('each pattern and end, and what is refused before Google is called', async () => {
  // Value: protects=Google gets exactly the pattern asked for; fails_when=a pattern maps wrong, an end is lost, or a series is made with no zone and drifts when the clocks change; why_new=owner 2026-12-24; seam=handleGoogleRequest with a fake Google
  const o = office('send');
  try {
    const made = async (more) => { const r = await o.ask('calendar_create_event', { ...call, ...more }); return r.status === 200 ? o.calls.at(-1).body.recurrence?.[0] : r.body.error; };
    assert.equal(await made({}), undefined, 'an event that happens once is as before');
    assert.equal(await made({ repeats: 'daily', repeat_count: 5 }), 'RRULE:FREQ=DAILY;COUNT=5');
    assert.equal(await made({ repeats: 'daily', repeat_count: '5' }), 'RRULE:FREQ=DAILY;COUNT=5', 'a member whose copy of the tool is old may send text');
    assert.equal(await made({ repeats: 'every_2_weeks' }), 'RRULE:FREQ=WEEKLY;INTERVAL=2');
    assert.equal(await made({ repeats: 'monthly' }), 'RRULE:FREQ=MONTHLY');
    assert.equal(await made({ repeats: 'yearly', start: '2026-12-30', end: '2026-12-31', time_zone: undefined, repeat_until: '2030-12-30' }), 'RRULE:FREQ=YEARLY;UNTIL=20301230', 'all day needs no zone');
    const before = o.calls.length;
    assert.match(await made({ repeats: 'weekly', time_zone: undefined }), /needs time_zone/);
    assert.match(await made({ repeats: 'weekly', time_zone: 'Central' }), /IANA/);
    assert.match(await made({ repeats: 'fortnightly' }), /repeats must be one of daily, weekly, every_2_weeks, monthly, yearly/);
    assert.match(await made({ repeats: 'constructor' }), /repeats must be one of/);
    assert.match(await made({ repeats: 'weekly', repeat_until: '2026-12-29' }), /before the event's first date/);
    assert.match(await made({ repeats: 'weekly', repeat_until: '2027-03-31', repeat_count: 4 }), /not both/);
    assert.match(await made({ repeats: 'weekly', repeat_count: 1 }), /from 2 to 730/);
    assert.match(await made({ repeat_until: '2027-03-31' }), /Give repeats/);
    assert.equal(o.calls.length, before, 'nothing was made');
  } finally { o.done(); }
});

test('a date that is not on the calendar is refused, never moved into the next month', async () => {
  // Value: protects=a series ends on the day asked for; fails_when=February 30 passes and becomes a day in March, for a new series, a changed one or a start; why_new=0.7.4 outside review; seam=calendar tools with a fake Google
  const o = office('send');
  try {
    const made = async (more) => { const r = await o.ask('calendar_create_event', { ...call, ...more }); return r.status === 200 ? o.calls.at(-1).body.recurrence?.[0] : r.body.error; };
    assert.match(await made({ repeats: 'weekly', repeat_until: '2028-02-29' }), /UNTIL=202803/, 'a real leap day');
    const before = o.calls.length;
    for (const day of ['2027-02-30', '2027-04-31', '2027-02-29']) assert.match(await made({ repeats: 'weekly', repeat_until: day }), /repeat_until must be a date/, day);
    assert.match(await made({ start: '2027-02-30T10:00:00', end: '2027-02-30T11:00:00' }), /start must be a date/);
    assert.equal(o.calls.length, before, 'nothing was made');
  } finally { o.done(); }
});

test('an event that repeats is never changed or deleted until the member says one date or all', async () => {
  // Value: protects=no series is cancelled by mistake; fails_when=a missing or wrong applies_to reaches Google; why_new=owner 2026-12-24; seam=handleGoogleRequest with a fake Google
  const o = office('send');
  try {
    for (const [op, more] of [['calendar_delete_event', {}], ['calendar_update_event', { title: 'New' }]]) {
      for (const event_id of ['ser_1230', 'ser']) {
        const r = await o.ask(op, { event_id, ...more });
        assert.equal(r.status, 400);
        assert.match(r.body.error, /This event repeats\. Nothing was (deleted|changed)\. Say which with applies_to/);
      }
      assert.match((await o.ask(op, { event_id: 'ser', applies_to: 'one_date', ...more })).body.error, /This id is the whole series/);
      assert.match((await o.ask(op, { event_id: 'ser_1230', applies_to: 'all', ...more })).body.error, /one_date or whole_series/);
    }
    assert.equal(o.calls.length, 0);
    assert.equal((await o.ask('calendar_delete_event', { event_id: 'ser_1230', applies_to: 'one_date' })).status, 200);
    assert.deepEqual(o.calls.map((c) => [c.method, c.id]), [['DELETE', 'ser_1230']]);
    assert.ok(o.events.ser, 'the series stays');
    assert.equal((await o.ask('calendar_delete_event', { event_id: 'one' })).status, 200, 'an event that happens once asks nothing');
  } finally { o.done(); }
});

test('cancelling all dates from one date\'s id: the card holds the series, and Approve cancels it', async () => {
  // Value: protects=the card and Google act on the same thing; fails_when=the card shows the series but one date is deleted, or the other way; why_new=owner 2026-12-24; seam=handleGoogleRequest and the store with a fake Google
  const o = office();
  try {
    await o.ask('calendar_delete_event', { event_id: 'ser_1230', applies_to: 'whole_series', notify_attendees: true });
    await o.ask('calendar_delete_event', { event_id: 'ser_1230', applies_to: 'one_date', notify_attendees: true });
    const [all, one] = o.store.waiting();
    assert.equal(all.eventId, 'ser'); assert.ok(all.event.recurrence);
    assert.equal(one.eventId, 'ser_1230'); assert.equal(one.event.oneDate, true); assert.equal(one.event.recurrence, undefined);
    // Its pattern changed while the card waited: shown first, nothing cancelled.
    o.events.ser.recurrence = ['RRULE:FREQ=WEEKLY;BYDAY=WE;INTERVAL=2'];
    assert.equal((await o.store.decide(all.id, 'approve')).ok, false);
    assert.equal(o.calls.length, 0);
    // The same pattern with its parts in another order is no change.
    o.events.ser.recurrence = ['RRULE:INTERVAL=2;FREQ=WEEKLY;BYDAY=WE'];
    assert.deepEqual(await o.store.decide(all.id, 'approve'), { ok: true });
    assert.deepEqual(o.calls.map((c) => [c.method, c.id]), [['DELETE', 'ser']]);
    assert.match(o.told[0], /cancelled the event, for every date in the series\./);
  } finally { o.done(); }
});

test('a new time for the whole series moves every date by the same clock time, and keeps its first date', async () => {
  // Value: protects=earlier dates are not wiped; fails_when=the given date's time is written as the series start (which drops every date before it), or the named weekday is left behind; why_new=owner 2026-12-24; seam=handleGoogleRequest with a fake Google
  const o = office('send');
  try {
    const move = (start, end, more = {}) => o.ask('calendar_update_event', { event_id: 'ser_1230', applies_to: 'whole_series', start, end, ...more });
    await move('2026-12-30T17:00:00-06:00', '2026-12-30T18:00:00-06:00');
    assert.equal(o.calls[0].id, 'ser');
    assert.deepEqual(o.calls[0].body, { start: at('2026-11-04T17:00:00'), end: at('2026-11-04T18:00:00') });
    o.events.ser.start = at('2026-11-04T18:00:00-06:00'); o.events.ser.end = at('2026-11-04T18:30:00-06:00');
    await move('2026-12-31T18:00:00-06:00', '2026-12-31T18:30:00-06:00');
    assert.equal(o.calls[1].body.start.dateTime, '2026-11-05T18:00:00');
    assert.deepEqual(o.calls[1].body.recurrence, ['RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=TH']);
    const n = o.calls.length;
    assert.match((await move('2027-01-20T18:00:00-06:00', '2027-01-20T18:30:00-06:00')).body.error, /a whole repeat or more away/);
    assert.match((await move('2026-12-30', '2026-12-31')).body.error, /stays all day, or stays timed/);
    o.events.ser = { ...o.events.ser, start: at('2026-11-04T18:00:00-06:00'), end: at('2026-11-04T18:30:00-06:00'), recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'] };
    assert.match((await move('2026-12-31T18:00:00-06:00', '2026-12-31T18:30:00-06:00')).body.error, /pattern of its own/);
    assert.equal(o.calls.length, n, 'none of those reached Google');
  } finally { o.done(); }
});

test('clock time holds across a clock change, whatever zone this computer is in', () => {
  // Value: protects=a series moved in winter is right in summer; fails_when=the shift is done in elapsed time and lands an hour out; why_new=owner 2026-12-24; seam=moveSeries
  const summer = { start: '2026-07-01T18:00:00-05:00', end: '2026-07-01T18:30:00-05:00', timeZone: zone, recurrence: ['RRULE:FREQ=WEEKLY'] };
  const m = moveSeries(summer, '2026-12-30T18:00:00-06:00', { start: '2026-12-30T17:00:00-06:00', end: '2026-12-30T17:30:00-06:00' });
  assert.deepEqual(m, { ok: true, start: '2026-07-01T17:00:00', end: '2026-07-01T17:30:00' });
  assert.equal(momentOf('2026-12-30T15:00:00', 'America/New_York').toISOString(), '2026-12-30T20:00:00.000Z');
});

test('one event made to repeat, a series given an end, and what waits for the owner', async () => {
  // Value: protects=a series can be ended without losing its past, and outside guests never get new dates unseen; fails_when=the end replaces the pattern, the zone Google needs is missing, or a quiet repeat skips the owner; why_new=owner 2026-12-24; seam=handleGoogleRequest with a fake Google
  const o = office();
  try {
    const r = await o.ask('calendar_update_event', { event_id: 'one', repeats: 'weekly', repeat_count: 4 });
    assert.equal(r.status, 200);
    assert.deepEqual(o.calls[0].body, { recurrence: ['RRULE:FREQ=WEEKLY;COUNT=4'], start: at('2026-12-30T09:00:00-06:00'), end: at('2026-12-30T09:30:00-06:00') });
    // The series has an outside guest: held even with no email to them.
    const end = await o.ask('calendar_update_event', { event_id: 'ser_1230', applies_to: 'whole_series', repeat_until: '2027-01-06' });
    assert.equal(end.body.waiting_for_owner, true);
    const [h] = o.store.waiting();
    assert.equal(h.eventId, 'ser');
    assert.deepEqual(h.what, { recurrence: ['RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=WE;UNTIL=20270107T055959Z'] }, 'no new time on the card');
    await o.store.decide(h.id, 'approve');
    assert.deepEqual(o.calls.at(-1).body, { recurrence: h.what.recurrence });
    assert.match((await o.ask('calendar_update_event', { event_id: 'ser_1230', applies_to: 'one_date', repeats: 'daily' })).body.error, /belongs to the whole series/);
    delete o.events.one.recurrence;
    assert.match((await o.ask('calendar_update_event', { event_id: 'one', repeat_until: '2027-01-06' })).body.error, /does not repeat yet/);
  } finally { o.done(); }
});

test('a moved series takes its skipped dates and its last day along, so no date comes back and none is lost', async () => {
  // Value: protects=guests never get a date that was taken out, or lose the last one; fails_when=EXDATE, RDATE or UNTIL keep the old time after a move, or a line that can't be read is sent on; why_new=0.7.4 ship review; seam=handleGoogleRequest with a fake Google
  const o = office('send');
  try {
    const rule = 'RRULE:FREQ=WEEKLY;UNTIL=20270401T045959Z;BYDAY=WE';
    const set = (recurrence) => { o.events.ser = { ...o.events.ser, start: at('2026-11-04T18:00:00-06:00'), end: at('2026-11-04T18:30:00-06:00'), recurrence }; };
    const move = async (id, day, from, to, more = {}) => { const n = o.calls.length; const r = await o.ask('calendar_update_event', { event_id: id, applies_to: 'whole_series', start: `${day}T${from}:00-06:00`, end: `${day}T${to}:00-06:00`, ...more }); assert.equal(o.calls.length, n + (r.status === 200 ? 1 : 0)); return r.status === 200 ? o.calls.at(-1).body.recurrence : r.body.error; };
    // An hour earlier: the skipped date follows, the last day is as it was.
    set([rule, `EXDATE;TZID=${zone}:20261125T180000,20261223T180000`]);
    assert.deepEqual(await move('ser_1230', '2026-12-30', '17:00', '17:30'), [rule, `EXDATE;TZID=${zone}:20261125T170000,20261223T170000`]);
    // A day later, by the series' own id: a Wednesday that ended 31 March ends Thursday 1 April.
    set([rule, 'EXDATE:20261126T000000Z']);
    assert.deepEqual(await move('ser', '2026-11-05', '18:00', '18:30'), ['RRULE:FREQ=WEEKLY;UNTIL=20270402T045959Z;BYDAY=TH', `EXDATE;TZID=${zone}:20261126T180000`]);
    // An end written as the last date's own start: moving later must not cut it off.
    set(['RRULE:FREQ=WEEKLY;UNTIL=20270331T230000Z;BYDAY=WE']);
    assert.deepEqual(await move('ser_1230', '2026-12-30', '19:00', '19:30'), ['RRULE:FREQ=WEEKLY;UNTIL=20270401T045959Z;BYDAY=WE']);
    // An end earlier in the day than the call never counted that day, and still doesn't.
    set(['RRULE:FREQ=WEEKLY;UNTIL=20270331T150000Z;BYDAY=WE']);
    assert.deepEqual(await move('ser_1230', '2026-12-30', '09:00', '09:30'), ['RRULE:FREQ=WEEKLY;UNTIL=20270331T045959Z;BYDAY=WE']);
    // A new pattern keeps the skipped dates, at the new time.
    set([rule, `EXDATE;TZID=${zone}:20261223T180000`]);
    assert.deepEqual(await move('ser_1230', '2026-12-30', '17:00', '17:30', { repeats: 'every_2_weeks' }), ['RRULE:FREQ=WEEKLY;INTERVAL=2', `EXDATE;TZID=${zone}:20261223T170000`]);
    set([rule, 'RDATE;VALUE=PERIOD:20261224T180000/PT30M']);
    assert.match(await move('ser_1230', '2026-12-30', '17:00', '17:30'), /pattern of its own/, 'not sent on half moved');
  } finally { o.done(); }
  // Another zone, and an all day series.
  const m = moveSeries({ start: '2026-11-04T18:00:00-06:00', end: '2026-11-04T18:30:00-06:00', timeZone: zone, recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=20270401T045959Z`, 'EXDATE:20261126T000000Z'] }, '2026-12-30T18:00:00-06:00', { start: '2026-12-30T18:00:00', end: '2026-12-30T18:30:00', timeZone: 'America/New_York' });
  assert.deepEqual(m.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270401T035959Z', 'EXDATE;TZID=America/New_York:20261125T180000']);
  const day = moveSeries({ start: '2026-11-04', end: '2026-11-05', recurrence: ['RRULE:FREQ=WEEKLY;UNTIL=20270331', 'EXDATE;VALUE=DATE:20261125'] }, '2026-12-30', { start: '2026-12-31', end: '2027-01-01' });
  assert.deepEqual(day, { ok: true, start: '2026-11-05', end: '2026-11-06', recurrence: ['RRULE:FREQ=WEEKLY;UNTIL=20270401', 'EXDATE;VALUE=DATE:20261126'] });
});

test('a change to one date reaches that date only', async () => {
  // Value: protects=the other dates and their guests; fails_when=one_date is sent to the series; why_new=owner 2026-12-24, only delete was covered; seam=handleGoogleRequest with a fake Google
  const o = office('send');
  try {
    assert.equal((await o.ask('calendar_update_event', { event_id: 'ser_1230', applies_to: 'one_date', start: '2026-12-31T10:00:00-06:00', end: '2026-12-31T10:30:00-06:00' })).status, 200);
    assert.deepEqual(o.calls.map((c) => [c.method, c.id]), [['PATCH', 'ser_1230']]);
    assert.equal(o.calls[0].body.recurrence, undefined);
  } finally { o.done(); }
});
