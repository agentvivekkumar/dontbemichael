/* The owner's day from their calendars (docs/designs/today-calendar.md): the
 * Today card's lists, the rule of 3 for tomorrow, dedupe across accounts,
 * countdowns, Join hosts and what waits for an event's people. */
process.env.TZ = 'America/New_York';
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const T = loadTs('src/shared/todayEvents.ts');

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 12, 16, 13, 0); // Wed 16 Dec, 1 pm
let seq = 0;
function row(over = {}) {
  seq += 1;
  return {
    accountId: 'g1', accountEmail: 'me@acme.example', calendarId: 'primary', primary: true,
    eventId: `e${seq}`, title: `Event ${seq}`, type: 'default', allDay: false,
    start: at(2026, 12, 16, 15), end: at(2026, 12, 16, 16), organizerSelf: false, outsideGuests: [],
    ...over
  };
}
const covered = (from = at(2026, 12, 16), to = at(2026, 12, 18)) => ({ from, to });
const acct = (rows, over = {}) => ({ accountId: 'g1', email: 'me@acme.example', rows, covered: covered(), ...over });

test('no account with Calendar shows nothing; nothing read yet says reading (2A)', () => {
  assert.equal(T.todaySections({ accounts: [] }, NOW).state, 'none');
  const s = T.todaySections({ accounts: [{ accountId: 'g1', email: 'a@x.example', rows: [] }] }, NOW);
  assert.equal(s.state, 'reading');
  assert.equal(s.todayEmpty, false, 'never a free day before a read');
});

test('tomorrow shows when fewer than 3 meetings or bookings are still to come (D2, D2a)', () => {
  const tomorrowRow = row({ title: 'Standup', start: at(2026, 12, 17, 9), end: at(2026, 12, 17, 9, 15) });
  const three = [row(), row({ type: 'fromGmail' }), row()];
  let s = T.todaySections({ accounts: [acct([...three, tomorrowRow])] }, NOW);
  assert.equal(s.today.length, 3);
  assert.equal(s.tomorrow, null, '3 left: no tomorrow');
  s = T.todaySections({ accounts: [acct([...three.slice(0, 2), tomorrowRow])] }, NOW);
  assert.deepEqual(s.tomorrow.map((e) => e.title), ['Standup'], '2 left: tomorrow shows');
});

test('ended events drop out and stop counting; a busy morning does not hide tomorrow (D2a)', () => {
  const morning = [1, 2, 3, 4].map((h) => row({ start: at(2026, 12, 16, 8 + h), end: at(2026, 12, 16, 8 + h, 30) }));
  const s = T.todaySections({ accounts: [acct([...morning, row()])] }, NOW);
  assert.equal(s.today.length, 1);
  assert.ok(s.tomorrow, 'only 1 left, so tomorrow shows');
});

test('the card asks only for meetings and bookings (owner 2026-12-17)', () => {
  // Value: protects=out of office and focus time are time blocks, not meetings; fails_when=either type is requested again; why_new=owner dropped ET1's muted rows; seam=shared list; no_claim=Google's filtering
  assert.deepEqual([...T.TODAY_EVENT_TYPES], ['default', 'fromGmail']);
});

test('all day events use the exclusive end date and come first', () => {
  const allDay = row({ allDay: true, startDate: '2026-12-16', endDate: '2026-12-17', title: 'Holiday', start: 0, end: 0 });
  const yesterday = row({ allDay: true, startDate: '2026-12-15', endDate: '2026-12-16', title: 'Old', start: 0, end: 0 });
  const multi = row({ allDay: true, startDate: '2026-12-14', endDate: '2026-12-18', title: 'Trip', start: 0, end: 0 });
  const s = T.todaySections({ accounts: [acct([allDay, yesterday, multi])] }, NOW);
  assert.deepEqual(s.today.map((e) => e.title).sort(), ['Holiday', 'Trip']);
  assert.ok(!s.today.some((e) => e.title === 'Old'));
  assert.ok(s.tomorrow.some((e) => e.title === 'Trip'), 'a multi day event shows tomorrow too');
});

test('a timed event that began yesterday shows today until it ends', () => {
  const overnight = row({ title: 'Overnight', start: at(2026, 12, 15, 22), end: at(2026, 12, 16, 14) });
  assert.ok(T.todaySections({ accounts: [acct([overnight])] }, NOW).today.some((e) => e.title === 'Overnight'));
  assert.ok(!T.todaySections({ accounts: [acct([overnight])] }, at(2026, 12, 16, 14, 1)).today.length);
});

test('empty lines only for a day every account read (no false free day)', () => {
  let s = T.todaySections({ accounts: [acct([])] }, NOW);
  assert.equal(s.todayEmpty, true);
  assert.equal(s.tomorrowEmpty, true);
  // A second account that never covered tomorrow: no "Nothing tomorrow".
  s = T.todaySections({ accounts: [acct([]), { accountId: 'g2', email: 'b@x.example', rows: [], covered: covered(at(2026, 12, 16), at(2026, 12, 17)), failure: { signIn: false } }] }, NOW);
  assert.equal(s.todayEmpty, true);
  assert.equal(s.tomorrowEmpty, false);
  assert.deepEqual(s.failures, [{ accountId: 'g2', email: 'b@x.example', signIn: false, retry: false }]);
  // Never read and failing: only the line.
  s = T.todaySections({ accounts: [{ accountId: 'g1', email: 'a@x.example', rows: [], failure: { signIn: true } }] }, NOW);
  assert.equal(s.state, 'ready');
  assert.equal(s.todayEmpty, false);
  assert.equal(s.tomorrowEmpty, false);
});

test('midnight turns tomorrow into today without a new read', () => {
  const standup = row({ title: 'Standup', start: at(2026, 12, 17, 9), end: at(2026, 12, 17, 9, 15) });
  const s = T.todaySections({ accounts: [acct([standup])] }, at(2026, 12, 17, 0, 1));
  assert.deepEqual(s.today.map((e) => e.title), ['Standup']);
  assert.equal(s.tomorrowEmpty, false, 'the day after was never read');
});

test('DST: the day of a clock change is 23 or 25 hours', () => {
  assert.equal(T.dayStart(at(2026, 3, 8, 12), 1) - T.dayStart(at(2026, 3, 8, 12), 0), 23 * 3600_000);
  assert.equal(T.dayStart(at(2026, 11, 1, 12), 1) - T.dayStart(at(2026, 11, 1, 12), 0), 25 * 3600_000);
  assert.equal(T.ymd(at(2026, 3, 8, 23, 30)), '2026-03-08');
});

test('dedupe: one row per iCalUID and start, organizer copy kept, every copy listed', () => {
  const a = row({ iCalUID: 'u1', accountId: 'g1', eventId: 'a1', title: 'Acme call', outsideGuests: ['x@client.example'] });
  const b = row({ iCalUID: 'u1', accountId: 'g2', accountEmail: 'b@acme.example', eventId: 'b1', title: 'Acme call (theirs)', organizerSelf: true, start: a.start, end: a.end });
  const other = row({ iCalUID: 'u1', accountId: 'g1', eventId: 'a2', start: at(2026, 12, 16, 17), end: at(2026, 12, 16, 18) });
  const s = T.todaySections({ accounts: [acct([a, other]), { accountId: 'g2', email: 'b@acme.example', rows: [b], covered: covered() }] }, NOW);
  assert.equal(s.today.length, 2, 'same uid at another start is another occurrence');
  const kept = s.today[0];
  assert.equal(kept.title, 'Acme call (theirs)');
  assert.deepEqual(kept.copies.map((c) => c.eventId).sort(), ['a1', 'b1']);
  assert.deepEqual(kept.outsideGuests, ['x@client.example']);
});

test('dropping one account keeps the event the other still holds', () => {
  const a = row({ iCalUID: 'u2', accountId: 'g1', eventId: 'a1', organizerSelf: true });
  const b = row({ iCalUID: 'u2', accountId: 'g2', eventId: 'b1', start: a.start, end: a.end });
  const s = T.todaySections({ accounts: [{ accountId: 'g2', email: 'b@x.example', rows: [b], covered: covered() }] }, NOW);
  assert.equal(s.today.length, 1);
  assert.equal(s.today[0].eventId, 'b1');
});

test('countdowns: running events say now, the next one says in N (E3)', () => {
  const now = at(2026, 12, 16, 14, 52);
  const running = row({ start: at(2026, 12, 16, 14), end: at(2026, 12, 16, 15) });
  const next = row({ start: at(2026, 12, 16, 15), end: at(2026, 12, 16, 16) });
  const later = row({ start: at(2026, 12, 16, 17), end: at(2026, 12, 16, 18) });
  const s = T.todaySections({ accounts: [acct([running, next, later])] }, now);
  const c = T.countdowns(s.today, now);
  assert.deepEqual(c.get(0), { kind: 'now' });
  assert.deepEqual(c.get(1), { kind: 'min', n: 8 });
  assert.equal(c.get(2), undefined);
  assert.deepEqual(T.countdown(later, now), { kind: 'hour', n: 2, m: 8 }, 'the minutes are kept: 2 h 8 min is not "in 2 h"');
  assert.deepEqual(T.countdown(later, later.start - 3 * 3600_000 + 60_000), { kind: 'hour', n: 2, m: 59 });
  assert.deepEqual(T.countdown(later, later.start - 3600_000), { kind: 'hour', n: 1, m: 0 });
  assert.deepEqual(T.countdown(later, later.start - 3600_000 + 1), { kind: 'min', n: 59 });
  assert.deepEqual(T.countdown(next, next.start - 30_000), { kind: 'min', n: 1 });
});

test('the chip picks the next meeting or booking, never an all day event', () => {
  const allDay = row({ allDay: true, startDate: '2026-12-16', endDate: '2026-12-17', start: 0, end: 0 });
  const call = row({ title: 'Acme call', start: at(2026, 12, 16, 15), end: at(2026, 12, 16, 16) });
  const s = T.todaySections({ accounts: [acct([allDay, call])] }, NOW);
  assert.equal(T.nextEvent(s.today, NOW).title, 'Acme call');
  assert.equal(T.nextEvent([], NOW), null);
});

test('Join shows from 10 minutes before until the end (E1)', () => {
  const e = row({ join: 'https://meet.google.com/abc-defg-hij' });
  assert.equal(T.joinOpen(e, e.start - 11 * 60_000), false);
  assert.equal(T.joinOpen(e, e.start - 10 * 60_000), true);
  assert.equal(T.joinOpen(e, e.end), false);
  assert.equal(T.joinOpen({ ...e, join: undefined }, e.start), false);
});

test('Join opens only known video hosts over https (S3)', () => {
  assert.ok(T.joinLink('https://meet.google.com/abc'));
  assert.ok(T.joinLink('https://us02web.zoom.us/j/123'));
  assert.ok(T.joinLink('https://zoom.us/j/1'));
  assert.ok(T.joinLink('https://teams.microsoft.com/l/meetup-join/x'));
  assert.ok(T.joinLink('https://acme.webex.com/meet/x'));
  assert.equal(T.joinLink('http://meet.google.com/abc'), null, 'not https');
  assert.equal(T.joinLink('https://meet.google.com.evil.example/x'), null);
  assert.equal(T.joinLink('https://evilzoom.us/j/1'), null, 'not a subdomain');
  assert.equal(T.joinLink('https://user:pw@zoom.us/j/1'), null);
  assert.equal(T.joinLink('https://evil.example/zoom.us'), null);
  assert.equal(T.firstHttpsLink('Room 4, or https://evil.example then https://acme.zoom.us/j/9 ok'), 'https://acme.zoom.us/j/9');
  assert.equal(T.firstHttpsLink('no link'), undefined);
});

test('Open goes only to Google Calendar, with the account (E2)', () => {
  const u = T.openLink('https://www.google.com/calendar/event?eid=abc', 'b@acme.example');
  assert.equal(new URL(u).searchParams.get('authuser'), 'b@acme.example');
  assert.ok(T.openLink('https://calendar.google.com/calendar/r/eventedit/x', ''));
  assert.equal(T.openLink('https://www.google.com/search?q=x', 'a@x'), null);
  assert.equal(T.openLink('https://calendar.google.com.evil.example/x', 'a@x'), null);
  assert.equal(T.openLink('javascript:alert(1)', 'a@x'), null);
});

test('waitingFor: guests match emails by address or business domain, never a public one (E4)', () => {
  const e = { outsideGuests: ['Founder@Client.example', 'friend@gmail.com'], copies: [{ accountId: 'g1', eventId: 'ev1' }] };
  const mail = [
    { id: 'm1', to: 'Founder <founder@client.example>' },
    { id: 'm2', to: 'ops@client.example' },
    { id: 'm3', to: 'someone@gmail.com' },
    { id: 'm4', to: '', people: [{ email: 'founder@client.example' }, { email: 'cfo@client.example' }] },
    { id: 'm5', to: 'x@other.example', cc: 'friend@gmail.com' }
  ];
  assert.deepEqual(T.waitingFor(e, mail, []), ['mail:m1', 'mail:m2', 'mail:m4', 'mail:m5']);
});

test('waitingFor: held changes on any copy, the series, or a guest (E4)', () => {
  const e = { outsideGuests: ['x@client.example'], recurringEventId: 'series1', copies: [{ accountId: 'g1', eventId: 'ev1' }, { accountId: 'g2', eventId: 'ev2' }] };
  const holds = [
    { id: 'h1', accountId: 'g2', eventId: 'ev2', what: {} },
    { id: 'h2', accountId: 'g1', eventId: 'series1', what: {} },
    { id: 'h3', accountId: 'g1', eventId: 'other', what: { invite: ['X@client.example'] } },
    { id: 'h4', accountId: 'g1', eventId: 'other', what: { remove: ['y@client.example'] } },
    { id: 'h5', accountId: 'g9', eventId: 'ev1', what: {} }
  ];
  assert.deepEqual(T.waitingFor(e, [], holds), ['calendar:h1', 'calendar:h2', 'calendar:h3']);
});

test('the card shows 3 events across today and tomorrow, the rest behind one more (owner 2026-12-16)', () => {
  const day = [row(), row(), row(), row()];
  const next = [row(), row()];
  // Busy today: 3 of today, none of tomorrow, 3 more.
  let f = T.todayFold(day, next, false);
  assert.deepEqual([f.today.length, f.tomorrow.length, f.rest], [3, 0, 3]);
  // One left today: it plus 2 of tomorrow, 0 more.
  f = T.todayFold(day.slice(0, 1), next, false);
  assert.deepEqual([f.today.length, f.tomorrow.length, f.rest], [1, 2, 0]);
  // Nothing left today: tomorrow's first 3, the rest behind more (the 8 pm case).
  f = T.todayFold([], [row(), row(), row(), row(), row(), row()], false);
  assert.deepEqual([f.today.length, f.tomorrow.length, f.rest], [0, 3, 3]);
  // Tomorrow not shown yet.
  f = T.todayFold(day, null, false);
  assert.deepEqual([f.today.length, f.tomorrow.length, f.rest], [3, 0, 1]);
  // More opened: everything.
  f = T.todayFold(day, next, true);
  assert.deepEqual([f.today.length, f.tomorrow.length, f.rest], [4, 2, 0]);
  assert.equal(T.TODAY_SHOWN, 3);
});

test('slot rules (owner rule 2026-12-01)', () => {
  assert.equal(T.todayCardSlot(1, false), 'folded');
  assert.equal(T.todayCardSlot(1, true), 'top');
  assert.equal(T.todayCardSlot(0, false), 'top');
});

test('todayHasEvents: rest of today or tomorrow once shown; never while reading or on failures alone', () => {
  const evening = at(2026, 12, 16, 20, 15);
  const tomorrowMeeting = row({ eventId: 't1', start: at(2026, 12, 17, 9), end: at(2026, 12, 17, 10) });
  // 8 pm, nothing left today, a meeting tomorrow: Needs you opens with it.
  assert.equal(T.todayHasEvents({ accounts: [acct([tomorrowMeeting])] }, evening), true);
  // Nothing left today and nothing tomorrow.
  assert.equal(T.todayHasEvents({ accounts: [acct([])] }, evening), false);
  // A meeting still to come today.
  assert.equal(T.todayHasEvents({ accounts: [acct([row({ start: at(2026, 12, 16, 15), end: at(2026, 12, 16, 16) })])] }, NOW), true);
  // Not read yet, failures alone, no view.
  assert.equal(T.todayHasEvents({ accounts: [{ accountId: 'g1', email: 'me@acme.example', rows: [] }] }, evening), false);
  assert.equal(T.todayHasEvents({ accounts: [acct([], { covered: undefined, failure: { signIn: true } })] }, evening), false);
  assert.equal(T.todayHasEvents(null, evening), false);
});

test('a link at the end of a sentence loses the punctuation, and a failed read alone makes the card show but never opens the column', () => {
  // Value: protects=Join opens the meeting, not a URL with a trailing comma; the quiet pill can open a card that only says a calendar could not be read; fails_when=the comma stays on the link, or a failure alone counts as events (it would open the column by itself); why_new=0.6.4 adversarial review; seam=none; no_claim=which hosts are allowed (tested above)
  assert.equal(T.firstHttpsLink('Join https://zoom.us/j/123, please.'), 'https://zoom.us/j/123');
  assert.equal(T.firstHttpsLink('Call at https://meet.google.com/abc-defg-hij.'), 'https://meet.google.com/abc-defg-hij');
  const failed = { accounts: [{ accountId: 'g1', email: 'me@acme.example', rows: [], covered: { from: T.dayStart(NOW, 0), to: T.dayStart(NOW, 2) }, failure: { signIn: false } }] };
  assert.equal(T.todayHasEvents(failed, NOW), false, 'a failure alone never opens the column by itself');
  assert.equal(T.todayCardShows(failed, NOW), true, 'but the quiet pill can open the card that says so');
  const empty = { accounts: [{ accountId: 'g1', email: 'me@acme.example', rows: [], covered: { from: T.dayStart(NOW, 0), to: T.dayStart(NOW, 2) } }] };
  assert.equal(T.todayCardShows(empty, NOW), false, 'nothing to show, nothing to open');
});

// ─── Manual refresh helpers (docs/designs/today-calendar-refresh.md) ─────────

test('refreshAge: just now, minutes, hours; none when no account was read cleanly', () => {
  // Value: protects=E2 tooltip words; fails_when=the age uses the newest read or counts failed accounts; why_new=new helper; seam=none; no_claim=i18n output
  const a = (readAt, failure) => ({ accountId: 'x', email: 'x@x.example', rows: [], readAt, ...(failure ? { failure } : {}) });
  assert.deepEqual(T.refreshAge({ accounts: [a(NOW - 30_000)] }, NOW), { kind: 'now' });
  assert.deepEqual(T.refreshAge({ accounts: [a(NOW - 60_000), a(NOW - 4 * 60_000)] }, NOW), { kind: 'min', n: 4 });
  assert.deepEqual(T.refreshAge({ accounts: [a(NOW - 2 * 3_600_000 - 5)] }, NOW), { kind: 'hour', n: 2 });
  assert.deepEqual(T.refreshAge({ accounts: [a(NOW - 60_000), a(NOW - 9 * 60_000, { signIn: false, retry: true })] }, NOW), { kind: 'min', n: 1 });
  assert.equal(T.refreshAge({ accounts: [a(NOW - 60_000, { signIn: true })] }, NOW), null);
  assert.equal(T.refreshAge({ accounts: [{ accountId: 'x', email: 'x', rows: [] }] }, NOW), null);
  assert.equal(T.refreshAge(null, NOW), null);
});

test('todaySections carries retry into its failures', () => {
  // Value: protects=E1 Try again only on connected failures; fails_when=retry is dropped; why_new=new field; seam=none; no_claim=card markup
  const s = T.todaySections({ accounts: [
    { accountId: 'g1', email: 'a@x.example', rows: [], failure: { signIn: false, retry: true } },
    { accountId: 'g2', email: 'b@x.example', rows: [], failure: { signIn: true } }
  ] }, NOW);
  assert.deepEqual(s.failures.map((f) => [f.accountId, f.signIn, f.retry]), [['g1', false, true], ['g2', true, false]]);
});

test('boardOpened: the board shown after it was not; never the first evaluation', () => {
  // Value: protects=D1 read on open (OV9 person mode with no person); fails_when=other changes read or person mode is missed; why_new=new helper; seam=none; no_claim=app store wiring
  const closed = { open: false, minimized: false, floorView: 'office', rightColumn: 'closed', personPicked: false };
  const board = { ...closed, open: true, rightColumn: 'board' };
  assert.equal(T.boardOpened(null, board), false);
  assert.equal(T.boardOpened(closed, board), true, 'closed to board');
  assert.equal(T.boardOpened({ ...board, minimized: true }, board), true, 'un-minimize');
  assert.equal(T.boardOpened({ ...board, floorView: 'tasks' }, board), true, 'back to the office from another view');
  assert.equal(T.boardOpened({ ...board, rightColumn: 'person', personPicked: true }, board), true, 'person to board');
  assert.equal(T.boardOpened(closed, { ...board, rightColumn: 'person', personPicked: false }), true, 'person mode with no person shows the board');
  assert.equal(T.boardOpened(closed, { ...board, rightColumn: 'person', personPicked: true }), false, 'a person panel is not the board');
  assert.equal(T.boardOpened(board, { ...board, floorView: 'file' }), false, 'a change while shown');
  assert.equal(T.boardOpened(closed, { ...board, floorView: 'pulse' }), false, 'not shown on pulse');
});

test('todayGetArgs: only a finite maxAgeMs up to 15 minutes and asked true pass', () => {
  // Value: protects=the IPC boundary (a page cannot force odd reads); fails_when=bad values reach main; why_new=new options; seam=none; no_claim=Electron IPC
  assert.deepEqual(T.todayGetArgs({ wait: true, waitMs: 99_000, maxAgeMs: 0, asked: true }), { wait: true, waitMs: 15_000, maxAgeMs: 0, asked: true });
  assert.deepEqual(T.todayGetArgs({ maxAgeMs: -1, asked: 'yes' }), { wait: false });
  assert.deepEqual(T.todayGetArgs({ maxAgeMs: T.TODAY_STALE_MS + 1 }), { wait: false });
  assert.deepEqual(T.todayGetArgs({ maxAgeMs: Infinity, waitMs: NaN }), { wait: false });
  assert.deepEqual(T.todayGetArgs(null), { wait: false });
  assert.deepEqual(T.todayGetArgs({ maxAgeMs: T.TODAY_LOOK_AGE_MS }), { wait: false, maxAgeMs: 60_000 });
});

test('pressResult: done, failed, or nothing read', () => {
  // Value: protects=DR2 and OV11 status words; fails_when=a needs attention account blocks done; why_new=new helper; seam=none; no_claim=speech
  const c = { accountId: 'g1', email: 'a', rows: [] };
  const needs = { accountId: 'g2', email: 'b', rows: [], failure: { signIn: true } };
  assert.equal(T.pressResult({ accounts: [c, needs] }, false), 'done');
  assert.equal(T.pressResult({ accounts: [{ ...c, failure: { signIn: false, retry: true } }] }, false), 'failed');
  assert.equal(T.pressResult({ accounts: [needs] }, false), null);
  assert.equal(T.pressResult({ accounts: [c] }, true), 'failed');
  assert.equal(T.pressResult(null, false), null);
});
