'use strict';

/**
 * The closed business reminder (docs/designs/idle-business-reminder.md):
 * what waits in a closed business (saved while it was open, D10), when it is
 * due and reminded (D5, D8), the marks and row line (D6), what Needs you sends
 * (D9, EOV1, EOV2), and the isolation limit (no agent ever hears about another
 * business, no closed business's folder is read).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const loadTs = require('./load-ts.cjs');

process.env.TZ = 'UTC';

const C = loadTs('src/shared/closedBusiness.ts');
const R = loadTs('src/main/closedBusinessReminder.ts');
const F = loadTs('src/shared/foundations.ts');
const rows = loadTs('src/renderer/src/shell/businessMenuRows.ts');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 14, 9, 0); // a Monday, 09:00 UTC
const iso = (ms) => new Date(ms).toISOString();
const saved = (over = {}) => ({ v: 1, savedAt: T0, needsYou: 1, needsYouReturns: [], followUpDue: [], catchUpDue: [], ...over });

/* ─────────────────────────── what waits ─────────────────────────── */

test('whatWaits: nothing sound saved gives unknown counts; times count once passed', () => {
  // Value: protects=a closed business never shows made up counts, and follow ups and catch ups count only once due; fails_when=a missing or bad file reads as zero, or future due times count early; why_new=new module; seam=none; no_claim=none beyond protects
  assert.equal(C.whatWaits(null, T0), null);
  assert.equal(C.whatWaits({ v: 2 }, T0), null);
  assert.equal(C.whatWaits(saved({ needsYou: -1 }), T0), null);
  assert.equal(C.whatWaits(saved({ followUpDue: ['x'] }), T0), null);
  const w = saved({ needsYou: 2, followUpDue: [T0 - HOUR, T0 + 2 * HOUR], catchUpDue: [T0, T0 + DAY] });
  assert.deepEqual(C.whatWaits(w, T0), { needsYou: 2, followUps: 1, catchUps: 1 });
  assert.deepEqual(C.whatWaits(w, T0 + 3 * HOUR), { needsYou: 2, followUps: 2, catchUps: 1 });
  assert.deepEqual(C.whatWaits(w, T0 + DAY), { needsYou: 2, followUps: 2, catchUps: 2 });
});

test('whatWaits: an owner item hidden at close counts once its Not now ends (EOV1)', () => {
  // Value: protects=a foundation card snoozed when the business closed reappears in the count when its snooze ends; fails_when=needsYouReturns is ignored; why_new=new path; seam=none; no_claim=none beyond protects
  const w = saved({ needsYou: 1, needsYouReturns: [T0 + 5 * HOUR] });
  assert.equal(C.whatWaits(w, T0 + 4 * HOUR).needsYou, 1);
  assert.equal(C.whatWaits(w, T0 + 5 * HOUR).needsYou, 2);
});

test('returnsAt: a Not now gives its end, a whole list its shelf life end, a single answer never', () => {
  // Value: protects=the return times Needs you sends match when the board shows the card again; fails_when=returnsAt drifts from isSnoozed or isSettled; why_new=new helper; seam=none; no_claim=none beyond protects
  const empty = F.emptyRecord();
  assert.equal(F.returnsAt(empty, 'team', T0), null, 'shown now: nothing to return');
  const snoozed = { ...empty, snoozed: { team: iso(T0 + 7 * DAY) } };
  assert.equal(F.returnsAt(snoozed, 'team', T0), T0 + 7 * DAY);
  const complete = { ...empty, answers: { team: { text: 'x', by: 'owner', source: 'owner', at: iso(T0 - DAY), coverage: 'complete', completeAt: iso(T0 - DAY), v: 1 } } };
  assert.equal(F.isSettled(complete, 'team', T0), true);
  assert.equal(F.returnsAt(complete, 'team', T0), T0 - DAY + 180 * DAY, 'team keeps 180 days');
  const answered = { ...empty, answers: { hours: { text: '9 to 5', by: 'owner', source: 'owner', at: iso(T0) } } };
  assert.equal(F.returnsAt(answered, 'hours', T0), null, 'a single answer stays answered');
});

/* ─────────────────────────── due times at save ─────────────────────────── */

test('followUpTimes: To do next steps and Waiting check backs, never a bad time', () => {
  // Value: protects=follow ups counted while closed are the ones Michael would chase; fails_when=an invalid nextAt counts, or Waiting cards ignore their clocks; why_new=new path; seam=none; no_claim=the hive's own clock writes (read only here)
  const tasks = [
    { id: 'a', status: 'todo', nextAt: iso(T0 + HOUR) },
    { id: 'b', status: 'todo', nextAt: 'tomorrow' },
    { id: 'c', status: 'doing', nextAt: iso(T0 + HOUR) },
    { id: 'd', status: 'waiting', nextAt: iso(T0 + 2 * HOUR) },
    { id: 'e', status: 'waiting' }
  ];
  const clocks = { d: { since: iso(T0 - DAY), nextAt: iso(T0 + 2 * HOUR), seenAt: iso(T0 - DAY), checkAt: iso(T0 + 2 * HOUR), followUps: 0 } };
  const out = C.followUpTimes(tasks, clocks, T0);
  assert.equal(out.length, 3, 'a, d and e; b has no sound time, c is not parked');
  assert.equal(out[0], T0 + HOUR);
  assert.equal(out[1], T0 + 2 * HOUR, 'the stored clock');
  assert.ok(out[2] > T0 + DAY, 'a Waiting card with no time checks back after three business days');
});

test('the saved follow ups leave out cards still in triage (EOV6)', () => {
  // Value: protects=a member's triage filing never counts as the owner's follow up; fails_when=main passes the raw board; why_new=new path; seam=none; no_claim=none beyond protects
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const r = makeReminder(dir, { board: { tasks: [{ id: 't', status: 'triage', nextAt: iso(T0 - HOUR) }, { id: 'u', status: 'todo', nextAt: iso(T0 - HOUR) }], clocks: {} } });
    r.reminder.report({ needsYou: 0, returns: [] });
    r.reminder.saveOpen(T0);
    assert.equal(r.saved('open1').followUpDue.length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('catchUpTimes: a missed slot counts at the save time, upkeep and switched off jobs never', () => {
  // Value: protects=jobs that will run late on reopening count, and the office's own upkeep does not; fails_when=nextRunAt (future slots only) is used, or the standup counts; why_new=new path (EOV3); seam=none; no_claim=the scheduler's live firing
  const ms = [
    { id: 'daily', label: 'Daily check', to: 'pam', body: '', enabled: true, intervalMs: 0, weekly: { days: [1, 2, 3, 4, 5], minute: 8 * 60 }, scheduledSince: T0 - 7 * DAY, lastFiredAt: T0 - 2 * DAY },
    { id: 'later', label: 'Evening', to: 'pam', body: '', enabled: true, intervalMs: 0, weekly: { days: [1, 2, 3, 4, 5], minute: 18 * 60 }, scheduledSince: T0 - 7 * DAY, lastFiredAt: T0 - 15 * HOUR },
    { id: 'beat', kind: 'heartbeat', label: 'Beat', to: 'god', body: '', enabled: true, intervalMs: HOUR },
    { id: 'ops-standup', label: 'Standup', to: 'god', body: '', enabled: true, intervalMs: HOUR },
    { id: 'off', label: 'Off', to: 'pam', body: '', enabled: false, intervalMs: HOUR }
  ];
  const out = C.catchUpTimes(ms, T0, 'ops-standup');
  assert.equal(out.length, 2);
  assert.equal(out[0], T0, 'the 08:00 run was missed: it runs as soon as the business opens');
  assert.equal(out[1], T0 + 9 * HOUR, 'the 18:00 run is still ahead');
});

/* ─────────────────────────── due and reminded ─────────────────────────── */

const entry = (over = {}) => ({ id: 'b', name: 'Northgate Realty', closedAt: T0, waits: { needsYou: 1, followUps: 0, catchUps: 0 }, ...over });

test('a business is due at exactly 4 hours closed, never when snoozed or never closed', () => {
  // Value: protects=the owner's 4 hour rule and per business snooze; fails_when=the boundary moves or a snooze is ignored; why_new=new rule (D5); seam=none; no_claim=none beyond protects
  assert.equal(C.isDue(entry(), T0 + 4 * HOUR - 1), false);
  assert.equal(C.isDue(entry(), T0 + 4 * HOUR), true);
  assert.equal(C.isDue(entry({ snooze: T0 + DAY }), T0 + 5 * HOUR), false);
  assert.equal(C.isDue(entry({ snooze: T0 + DAY }), T0 + DAY), true, 'a timed snooze ends');
  assert.equal(C.isDue(entry({ snooze: 'off' }), T0 + 30 * DAY), false);
  assert.equal(C.isDue(entry({ closedAt: undefined }), T0 + 30 * DAY), false, 'never opened on this install');
  assert.equal(C.isDue(entry(), T0 - HOUR), false, 'a clock set back is not due');
});

test('reminderPlan: once per closed spell, again every 4 hours, kept across a relaunch', () => {
  // Value: protects=one notice every 4 hours while closed, never early after a relaunch, fresh for a new closed spell; fails_when=lastRemindedAt is ignored or compared to the wrong spell; why_new=new rule (D8); seam=none; no_claim=a real OS notice
  assert.equal(C.reminderPlan([entry()], T0 + 4 * HOUR).length, 1);
  assert.equal(C.reminderPlan([entry({ lastRemindedAt: T0 + 4 * HOUR })], T0 + 7 * HOUR).length, 0, 'three hours after: not yet');
  assert.equal(C.reminderPlan([entry({ lastRemindedAt: T0 + 4 * HOUR })], T0 + 8 * HOUR).length, 1, 'four hours after');
  assert.equal(C.reminderPlan([entry({ lastRemindedAt: T0 - DAY })], T0 + 4 * HOUR).length, 1, 'a reminder from an earlier closed spell');
  assert.equal(C.reminderPlan([entry({ snooze: 'off' })], T0 + DAY).length, 0);
  assert.equal(C.reminderPlan([entry({ lastRemindedAt: T0 + 4 * HOUR, snooze: T0 + 2 * DAY })], T0 + 2 * DAY).length, 1, 'a snooze ends: reminded at the next check');
});

test('the button shows owner items and follow ups of due businesses, else a dot', () => {
  // Value: protects=the business button's number (D6); fails_when=catch ups or not due businesses count, or unknown counts give a number; why_new=new; seam=none; no_claim=none beyond protects
  assert.equal(C.buttonMark([{ due: false, waits: { needsYou: 3, followUps: 0, catchUps: 0 } }]), null);
  assert.equal(C.buttonMark([{ due: true, waits: { needsYou: 1, followUps: 2, catchUps: 5 } }, { due: true, waits: null }]), 3);
  assert.equal(C.buttonMark([{ due: true, waits: null }]), 'dot');
  assert.equal(C.buttonMark([{ due: true, waits: { needsYou: 0, followUps: 0, catchUps: 4 } }]), 'dot');
});

test('the row line and the notice say the time and the parts above zero, with no dashes', () => {
  // Value: protects=the owner reads what waits in plain words; fails_when=a zero part shows, the unit is wrong, or a dash slips into copy; why_new=new copy; seam=none; no_claim=the renderer's translation lookup
  const row = { id: 'b', home: '/x', name: 'B', state: 'closed', closedAt: T0, due: true, waits: { needsYou: 1, followUps: 2, catchUps: 3 } };
  assert.deepEqual(rows.waitParts(row, T0 + 6 * HOUR), [
    { key: 'businessMenu.closedHours', count: 6 }, { key: 'businessMenu.waitsNeedsYou', count: 1 },
    { key: 'businessMenu.waitsFollowUps', count: 2 }, { key: 'businessMenu.waitsCatchUps', count: 3 }
  ]);
  assert.deepEqual(rows.waitParts({ ...row, waits: null }, T0 + 3 * DAY), [{ key: 'businessMenu.closedDays', count: 3 }]);
  assert.deepEqual(rows.waitParts({ ...row, due: false }, T0 + 6 * HOUR), []);
  assert.equal(C.reminderBody(entry({ waits: { needsYou: 1, followUps: 2, catchUps: 0 } }), T0 + 6 * HOUR), 'Closed 6 hours. 1 on Needs you and 2 follow ups wait.');
  assert.equal(C.reminderBody(entry({ waits: { needsYou: 1, followUps: 0, catchUps: 0 } }), T0 + DAY), 'Closed 24 hours. 1 on Needs you waits.');
  assert.equal(C.reminderBody(entry({ waits: null }), T0 + 3 * DAY), 'Closed 3 days. Its mail and schedules wait.');
  assert.equal(C.groupedBody([{ name: 'A' }, { name: 'B' }, { name: null }]), 'A, B and New business have been closed a while. Open the business menu to see what waits.');
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  const copy = [...Object.entries(en.businessMenu), ...Object.entries(en.settings.business)].map(([, v]) => v).join('\n');
  const body = [C.reminderBody(entry(), T0 + 5 * HOUR), C.groupedTitle([{}, {}]), C.groupedBody([{ name: 'A' }, { name: 'B' }])].join('\n');
  for (const text of [copy, body]) assert.doesNotMatch(text, /[–—]| - /, 'no dashes in owner copy');
});

/* ─────────────────────────── main: saving and reminding ─────────────────────────── */

function makeReminder(dir, opts = {}) {
  let offices = opts.offices ?? {
    open1: { home: '/biz/open', settings: { onboardingComplete: true } },
    b1: { home: '/biz/b1', settings: { onboardingComplete: true }, closedAt: T0 },
    b2: { home: '/biz/b2', settings: { onboardingComplete: true }, closedAt: T0 }
  };
  const notices = [];
  const opened = [];
  let menu = 0, changed = 0;
  const list = () => ({
    perOffice: true,
    businesses: Object.entries(offices).map(([id, e]) => ({ id, home: e.home, name: id.toUpperCase(), state: id === 'open1' ? 'open' : (opts.states?.[id] ?? 'closed'), ...(e.closedAt ? { closedAt: e.closedAt } : {}) }))
  });
  const reminder = R.createClosedBusinessReminder({
    store: {
      openId: () => 'open1',
      list,
      offices: () => offices,
      saveOffices: (next) => { offices = next; },
      waitsPath: (id) => (/^[a-z0-9]+$/.test(id) ? path.join(dir, id, R.CLOSED_WAITS_FILE) : null)
    },
    followUps: () => (opts.board === undefined ? { tasks: [], clocks: {} } : opts.board),
    missions: () => (opts.missions === undefined ? [] : opts.missions),
    standupId: 'ops-standup',
    notify: (title, body, onOpen) => notices.push({ title, body, onOpen }),
    openBusiness: (home) => opened.push(home),
    openMenu: () => { menu++; },
    rowsChanged: () => { changed++; }
  });
  const savedFile = (id) => JSON.parse(fs.readFileSync(path.join(dir, id, R.CLOSED_WAITS_FILE), 'utf8'));
  const put = (id, w) => { fs.mkdirSync(path.join(dir, id), { recursive: true }); fs.writeFileSync(path.join(dir, id, R.CLOSED_WAITS_FILE), JSON.stringify(w)); };
  return { reminder, notices, opened, get menu() { return menu; }, get changed() { return changed; }, get offices() { return offices; }, saved: savedFile, put };
}

test('the open business saves the window\'s number and fresh due times; nothing before a report', () => {
  // Value: protects=what the reminder shows later is what Needs you showed; fails_when=a save happens with no number, or due times are not recomputed; why_new=new module (D10); seam=none; no_claim=the window's real report timing
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const r = makeReminder(dir, { board: { tasks: [{ id: 'a', status: 'todo', nextAt: iso(T0 + HOUR) }], clocks: {} } });
    r.reminder.saveOpen(T0);
    assert.equal(fs.existsSync(path.join(dir, 'open1', R.CLOSED_WAITS_FILE)), false, 'no number heard yet');
    r.reminder.report({ needsYou: 2, returns: [T0 + DAY, T0 - DAY] }, T0);
    r.reminder.saveOpen(T0);
    const w = r.saved('open1');
    assert.equal(w.needsYou, 2);
    assert.deepEqual(w.needsYouReturns, [T0 + DAY], 'a passed return is already in the number');
    // One that passes after the report but before a save (the window hidden,
    // so no new report) is still owed: whatWaits counts it.
    r.reminder.saveOpen(T0 + DAY + HOUR);
    assert.deepEqual(r.saved('open1').needsYouReturns, [T0 + DAY], 'kept past its time');
    assert.equal(C.whatWaits(r.saved('open1'), T0 + DAY + HOUR).needsYou, 3);
    assert.deepEqual(w.followUpDue, [T0 + HOUR]);
    r.reminder.report({ needsYou: 'many' });
    r.reminder.saveOpen(T0 + 1);
    assert.equal(r.saved('open1').needsYou, 2, 'a bad report is ignored');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an unreadable board or schedule list keeps the previous saved values (EOV5)', () => {
  // Value: protects=a board caught mid write never saves zero follow ups; fails_when=a null board is read as no tasks; why_new=new path; seam=none; no_claim=none beyond protects
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const r = makeReminder(dir, { board: null, missions: null });
    r.put('open1', saved({ followUpDue: [T0 + HOUR], catchUpDue: [T0 + 2 * HOUR] }));
    r.reminder.report({ needsYou: 4, returns: [] });
    r.reminder.saveOpen(T0 + 10);
    const w = r.saved('open1');
    assert.equal(w.needsYou, 4);
    assert.deepEqual(w.followUpDue, [T0 + HOUR]);
    assert.deepEqual(w.catchUpDue, [T0 + 2 * HOUR]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('after the office is noted closed, nothing more is saved from this process (E4)', () => {
  // Value: protects=a late report from the closing window never lands on the business opened next; fails_when=the closed flag is removed; why_new=new path; seam=none; no_claim=a real switch relaunch
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const r = makeReminder(dir);
    r.reminder.report({ needsYou: 1, returns: [] });
    r.reminder.closeNow();
    assert.equal(r.saved('open1').needsYou, 1, 'the last save at close');
    r.reminder.report({ needsYou: 9, returns: [] });
    r.reminder.saveOpen();
    assert.equal(r.saved('open1').needsYou, 1);
    assert.equal(r.reminder.isClosed(), true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the check sends one notice for one due business, one grouped notice for several', () => {
  // Value: protects=one notice per check, its click opening the business or the menu, and the time kept for the 4 hour repeat; fails_when=each business notifies alone, or lastRemindedAt is not saved; why_new=new path (D4, D8); seam=none; no_claim=the OS showing it
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const one = makeReminder(dir, { states: { b2: 'missing' } });
    one.put('b1', saved({ needsYou: 1, followUpDue: [T0 + HOUR, T0 + 2 * HOUR] }));
    one.reminder.check(T0 + 6 * HOUR);
    assert.equal(one.notices.length, 1);
    assert.equal(one.notices[0].title, 'B1');
    assert.equal(one.notices[0].body, 'Closed 6 hours. 1 on Needs you and 2 follow ups wait.');
    one.notices[0].onOpen();
    assert.deepEqual(one.opened, ['/biz/b1']);
    assert.equal(one.offices.b1.lastRemindedAt, T0 + 6 * HOUR);
    one.reminder.check(T0 + 7 * HOUR);
    assert.equal(one.notices.length, 1, 'not again within 4 hours');

    const two = makeReminder(dir);
    two.reminder.check(T0 + 5 * HOUR);
    assert.equal(two.notices.length, 1);
    assert.equal(two.notices[0].title, '2 businesses are waiting');
    two.notices[0].onOpen();
    assert.equal(two.menu, 1, 'the grouped notice opens the business menu');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rows carry due, what waits and the snooze; snooze saves and turns back on', () => {
  // Value: protects=the menu and Settings read the same due state, and Remind me again sticks per business; fails_when=decorate or snooze writes the wrong entry; why_new=new path (D5); seam=none; no_claim=the renderer's select control
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cbr-'));
  try {
    const r = makeReminder(dir);
    r.put('b1', saved({ needsYou: 2 }));
    const list = r.reminder.decorate({ perOffice: true, businesses: [{ id: 'open1', home: '/biz/open', name: 'O', state: 'open' }, { id: 'b1', home: '/biz/b1', name: 'B', state: 'closed', closedAt: T0 }] }, T0 + 5 * HOUR);
    assert.equal(list.businesses[0].due, undefined, 'the open business is never due');
    assert.equal(list.businesses[1].due, true);
    assert.deepEqual(list.businesses[1].waits, { needsYou: 2, followUps: 0, catchUps: 0 });
    assert.equal(r.reminder.snooze('b1', T0 + DAY), true);
    assert.equal(r.offices.b1.remindSnoozedUntil, T0 + DAY);
    assert.equal(r.reminder.snooze('b1', 'off'), true);
    assert.equal(r.offices.b1.remindSnoozedUntil, 'off');
    assert.equal(r.reminder.snooze('b1', null), true);
    assert.equal('remindSnoozedUntil' in r.offices.b1, false);
    assert.equal(r.reminder.snooze('b1', 'soon'), false);
    assert.equal(r.reminder.snooze('nobody', 'off'), false);
    r.reminder.snooze('b1', 'off');
    r.reminder.snooze('b2', 'off');
    r.reminder.check(T0 + DAY);
    assert.equal(r.notices.length, 0, 'snoozed businesses send nothing');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('snooze times: a day, a week, a month, or off', () => {
  // Value: protects=Remind me again's choices; fails_when=a choice maps to the wrong span; why_new=new; seam=none; no_claim=none beyond protects
  assert.equal(rows.snoozeUntil('day', T0), T0 + DAY);
  assert.equal(rows.snoozeUntil('week', T0), T0 + 7 * DAY);
  assert.equal(rows.snoozeUntil('month', T0), T0 + 30 * DAY);
  assert.equal(rows.snoozeUntil('off', T0), 'off');
  assert.equal(rows.remindersPaused({ snooze: T0 + DAY }, T0), true);
  assert.equal(rows.remindersPaused({ snooze: T0 - 1 }, T0), false);
});

/* ─────────────────────────── Needs you's report ─────────────────────────── */

function runFeed(body) {
  const script = `
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    const docListeners = {};
    globalThis.document = { hidden: false, addEventListener: (k, f) => { docListeners[k] = f; }, removeEventListener: () => {} };
    const reports = [];
    let taskReads = 0;
    globalThis.window = { cth: {
      hiveTasks: () => { taskReads++; return Promise.resolve(globalThis.board ?? { tasks: [] }); },
      listScheduleRequests: () => Promise.resolve([]),
      onScheduleRequestsUpdated: () => () => {},
      engineSetupStatus: () => Promise.resolve(globalThis.engine ?? null),
      foundationsGet: () => Promise.resolve(globalThis.foundations ?? null),
      reportNeedsYou: (r) => { reports.push(r); return Promise.resolve(); }
    } };
    const feed = require(${JSON.stringify(path.join(__dirname, 'load-ts.cjs'))})('src/renderer/src/shell/useNeedsYou.ts');
    const tick = () => new Promise((r) => setImmediate(r));
    const out = {};
    (async () => { ${body}; process.stdout.write(JSON.stringify(out)); })().catch((e) => { console.error(e); process.exit(1); });`;
  return JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' }));
}

test('Needs you sends main its owner items, without running office cards, and when hidden ones return', () => {
  // Value: protects=the saved number is the owner items Needs you shows, minus cards about a running office, and the shown count is unchanged; fails_when=count and the report drift, or engine setup is saved for a closed business; why_new=new report (D9, D10, EOV1); seam=none; no_claim=main's handling (tested above)
  const until = new Date(Date.now() + 7 * DAY).toISOString();
  const r = runFeed(`
    globalThis.engine = { applies: true, needed: true };
    globalThis.foundations = { answers: {}, seen: {}, snoozed: { team: ${JSON.stringify(until)} } };
    globalThis.board = { tasks: [
      { id: 'a', title: 'a', status: 'blocked', humanQA: [{ q: 'Which bank?', askedAt: '2026-12-01T09:00:00Z' }] },
      { id: 'f', title: 'f', status: 'blocked', humanQA: [{ q: 'Who handles what?', askedAt: '2026-12-01T09:00:00Z', kind: 'foundation', foundation: 'team' }] }
    ] };
    feed.refreshNeedsYou();
    for (let i = 0; i < 6; i++) await tick();
    const f = feed.getNeedsYouFeed();
    out.count = f.count;
    out.last = reports[reports.length - 1];
  `);
  assert.equal(r.count, 2, 'one ask plus the engine setup card');
  assert.equal(r.last.needsYou, 1, 'the engine setup card is about a running office');
  assert.deepEqual(r.last.returns, [Date.parse(until)], 'the snoozed foundation card comes back then');
});

test('Needs you reads the board again when the window shows (EOV2)', () => {
  // Value: protects=a switch from a window that was hidden saves a fresh number; fails_when=the visibilitychange read is removed; why_new=new path; seam=none; no_claim=a real window hide
  const r = runFeed(`
    const off = feed.subscribeNeedsYou(() => {});
    await tick();
    const before = taskReads;
    document.hidden = true; docListeners.visibilitychange();
    const hidden = taskReads;
    document.hidden = false; docListeners.visibilitychange();
    out.reads = [hidden - before, taskReads - hidden];
    off();
  `);
  assert.deepEqual(r.reads, [0, 1]);
});

/* ─────────────────────────── wiring and isolation ─────────────────────────── */

test('no agent, hive message or prompt hears about another business; no business folder is read', () => {
  // Value: protects=the owner's limit that no agent tracks other businesses (D6) and business isolation; fails_when=the reminder module imports the hive, sends a message, or reads a business home; why_new=new module; seam=none; no_claim=runtime file access (source scan)
  const mod = read('src/main/closedBusinessReminder.ts');
  const code = mod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /from '\.\/hive'|from 'electron'|from '\.\/config'|sendMessage|routeMessage|appendLog|harnessHome/);
  // A business's folder is only ever handed to openBusiness (the switch), never read.
  const homeUses = code.replace(/home: r\.home/g, '').replace(/deps\.openBusiness\(e\.home\)/g, '').replace(/openBusiness: \(home: string\)/g, '').replace(/& \{ home: string \}/g, '');
  assert.doesNotMatch(homeUses, /\bhome\b/, 'home is only passed to openBusiness');
  assert.equal((code.match(/readFileSync\(/g) ?? []).length, 1, 'one read: the saved waits file, by waitsPath');
  const idx = read('src/main/index.ts');
  const start = idx.indexOf('const closedReminder = createClosedBusinessReminder(');
  const wiring = idx.slice(start, idx.indexOf('\n});', start));
  assert.match(wiring, /followUps: \(\) => \(hive\.enabled\(\) \? hive\.followUpSnapshot\(\) : null\)/, 'only the open office\'s board');
  assert.doesNotMatch(wiring, /sendMessage|routeMessage|post\(|inbox/);
});

test('the background check never looks at a closed business\'s folder', () => {
  // Value: protects=a business on a drive that is gone never blocks the main process every 15 minutes; fails_when=the reminder's list stats each closed folder again; why_new=ship adversarial review 2026-12-13; seam=none; no_claim=office:list, which still marks a missing folder for the menu
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'index.ts'), 'utf8');
  assert.match(main, /list: \(\) => listBusinesses\(\{ folders: false \}\),/);
  const os_ = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'officeSettings.ts'), 'utf8');
  assert.match(os_, /: opts\.folders !== false && !homeFolderStatus\(entry\.home\)\.hasOffice \? 'missing'/);
});

test('a switch saves what waits before noting the office closed; Open it goes through the same switch', () => {
  // Value: protects=the last save at close (D10) and Open it doing what the menu row does (OV4); fails_when=the order flips or Open it gets its own switch; why_new=new wiring; seam=none; no_claim=a real relaunch
  const idx = read('src/main/index.ts');
  const sw = idx.slice(idx.indexOf('function switchOffice('), idx.indexOf('function switchOffice(') + 900);
  assert.ok(sw.indexOf('closedReminder.closeNow()') > 0 && sw.indexOf('closedReminder.closeNow()') < sw.indexOf('noteOfficeClosed()'));
  assert.match(idx, /ipcMain\.handle\('config:changeHome', \(_evt, payload: unknown\) => changeHome\(payload\)\);/);
  assert.match(idx, /void changeHome\(\{ newHome: home, mode: 'fresh' \}\)/);
  assert.match(idx, /if \(!row \|\| row\.state !== 'closed'\) \{ openBusinessMenu\(\); return; \}/, 'missing or in setup since: the menu');
  assert.match(idx, /ipcMain\.handle\('office:list', \(\) => closedReminder\.decorate\(listBusinesses\(\)\)\);/);
  const quit = idx.slice(idx.indexOf('function stopTheOffice('), idx.indexOf('function stopTheOffice(') + 500);
  assert.ok(quit.indexOf('closedReminder.closeNow()') < quit.indexOf('noteOfficeClosed()'));
  const menu = read('src/renderer/src/shell/BusinessMenu.tsx');
  assert.match(menu, /onBusinessMenuOpen\?\.\(\(\) => \{ load\(\); setOpen\(true\); \}\)/);
});
