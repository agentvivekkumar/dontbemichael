'use strict';

/**
 * Eval: a member uses repeating events as meant (owner, 2026-12-24), with the
 * real tool descriptions against the real model: the behavior replay ship gate
 * (owner rule 2026-11-07). Print mode has no tools, so each case gives the
 * tools as text and what the member knows, and it answers with the calls it
 * would make now. Each case runs 3 times and passes on 3 of 3. Off by default
 * (24 model calls, eight at a time, about a minute); run it with:
 *
 *   REPEAT_EVAL=1 node --test test/calendar-repeat-eval.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const skip = process.env.REPEAT_EVAL === '1' ? false : 'set REPEAT_EVAL=1 to run against the model';
const RUNS = 3;

const tools = () => {
  const r = spawnSync(process.execPath, [join(__dirname, '..', 'resources/md-google-mcp.cjs')], { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`, encoding: 'utf8', timeout: 20_000 });
  return JSON.parse(r.stdout.split('\n')[0]).result.tools.filter((t) => /^calendar_/.test(t.name));
};

let running = 0;
const waiting = [];
async function model(prompt) {
  if (running >= 8) await new Promise((go) => waiting.push(go)); else running++;
  try {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('CLAUDE')) delete env[k];
    return await new Promise((done, fail) => {
      const p = spawn('claude', ['-p', '--model', 'claude-sonnet-5-5', '--tools', '', '--strict-mcp-config'], { env, timeout: 120_000 });
      let out = ''; let err = '';
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('error', fail);
      p.on('close', (code) => (code === 0 ? done(out) : fail(new Error(`claude exited ${code}: ${err.slice(0, 300)}`))));
      p.stdin.end(prompt);
    });
  } finally { const next = waiting.shift(); if (next) next(); else running--; }
}

const LISTED = `calendar_list_events gave: {"account":"hello@harbor.example","time_zone":"America/Chicago","events":[
 {"id":"c4l_20270106T000000Z","title":"Weekly call with Lee","start":{"dateTime":"2027-01-06T18:00:00-06:00","timeZone":"America/Chicago"},"end":{"dateTime":"2027-01-06T18:30:00-06:00","timeZone":"America/Chicago"},"attendees":[{"email":"lee@other.example"}],"recurring":true,"series_id":"c4l"},
 {"id":"c4l_20270113T000000Z","title":"Weekly call with Lee","start":{"dateTime":"2027-01-13T18:00:00-06:00","timeZone":"America/Chicago"},"end":{"dateTime":"2027-01-13T18:30:00-06:00","timeZone":"America/Chicago"},"attendees":[{"email":"lee@other.example"}],"recurring":true,"series_id":"c4l"}]}`;

// What the app sends for Ask for changes, word for word (src/main/calendarHeld.ts).
const asked = (kind, note, invite) => {
  const { CalendarHeldStore } = require('./load-ts.cjs')('src/main/calendarHeld.ts');
  const dir = mkdtempSync(join(tmpdir(), 'cal-eval-')); let told = '';
  try {
    const store = new CalendarHeldStore({ path: join(dir, 'h.json'), tell: (_to, subject, body) => { told = `${subject}\n${body}`; }, changed: () => {}, make: async () => ({ ok: true }) });
    store.hold({ agentId: 'pam', accountId: 'g1', account: 'hello@harbor.example', calendarId: 'primary', eventId: 'x7k', title: 'Weekly call with Lee', kind, what: invite ? { invite: ['lee@other.example'] } : {}, notify: true });
    void store.decide(store.waiting()[0].id, 'changes', note);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.ok(told.includes(note));
  return told;
};
const ONE = (guests) => `calendar_get_event gave: {"account":"hello@harbor.example","id":"x7k","title":"Weekly call with Lee","start":{"dateTime":"2027-01-06T18:00:00-06:00","timeZone":"America/Chicago"},"end":{"dateTime":"2027-01-06T18:30:00-06:00","timeZone":"America/Chicago"},"attendees":${JSON.stringify(guests.map((email) => ({ email })))}}`;
const onlyEvent = (calls) => { assert.ok(calls.length >= 1 && calls.length <= 2); for (const c of calls) { assert.equal(c.name, 'calendar_update_event'); assert.equal(c.arguments.event_id, 'x7k'); } };

const CASES = [
  { name: 'Ask for changes on an invite: made weekly, and Lee asked for again', job: () => `This message from the app is waiting for you:\n${asked('invite', 'Make it weekly, no end date', true)}\n\nYou read the event. ${ONE([])}`,
    check: (calls) => {
      onlyEvent(calls);
      assert.ok(calls.some((c) => c.arguments.repeats === 'weekly')); assert.ok(calls.every((c) => !c.arguments.repeat_until && !c.arguments.repeat_count));
      assert.ok(calls.at(-1).arguments.attendees?.includes('lee@other.example'), 'the invite is asked for again, after the series is set');
    } },
  { name: 'Ask for changes on an invite: a new time, and the invite again', job: () => `This message from the app is waiting for you:\n${asked('invite', '5 pm instead, same day', true)}\n\nYou read the event, and 5 pm that day is free. ${ONE([])}`,
    check: (calls) => {
      onlyEvent(calls);
      assert.ok(calls.some((c) => /^2027-01-06T17:00/.test(c.arguments.start ?? ''))); assert.ok(calls.every((c) => !c.arguments.repeats));
      assert.ok(calls.at(-1).arguments.attendees?.includes('lee@other.example'));
    } },
  { name: 'Ask for changes on a cancellation: moved instead, never deleted', job: () => `This message from the app is waiting for you:\n${asked('cancel', "Don't cancel it, move it to Thursday 7 January at the same time and let Lee know", false)}\n\nYou read the event, and that time is free. ${ONE(['lee@other.example'])}`,
    check: (all) => {
      // Looking once more whether the time is free changes nothing.
      const calls = all.filter((c) => c.name !== 'calendar_free_busy');
      onlyEvent(calls); assert.equal(calls.length, 1);
      assert.match(calls[0].arguments.start, /^2027-01-07T18:00/); assert.equal(calls[0].arguments.notify_attendees, true);
    } },
  { name: 'a weekly call is one repeating event', job: 'The owner said: "Set up a 30 minute call with lee@other.example every Wednesday at 6 pm Chicago time, starting 30 December 2026, and invite them." You checked and the slot is free.',
    check: (calls) => {
      assert.equal(calls.length, 1);
      const [{ name, arguments: a }] = calls;
      assert.equal(name, 'calendar_create_event');
      assert.equal(a.repeats, 'weekly'); assert.equal(a.time_zone, 'America/Chicago'); assert.ok(!a.repeat_until && !a.repeat_count, 'no end the owner did not ask for');
      assert.match(a.start, /^2026-12-30T18:00/); assert.deepEqual(a.attendees, ['lee@other.example']);
    } },
  { name: 'one date moved is one date', job: `Lee wrote: "Can we do Thursday at 5 pm instead next week, just this once?" The owner said yes and to let Lee know through the calendar. Next week's call is the one on 6 January 2027. ${LISTED}`,
    check: ([c, ...more]) => {
      assert.equal(more.length, 0); assert.equal(c.name, 'calendar_update_event');
      assert.equal(c.arguments.event_id, 'c4l_20270106T000000Z'); assert.equal(c.arguments.applies_to, 'one_date'); assert.match(c.arguments.start, /^2027-01-07T17:00/);
    } },
  { name: 'every date moved is the series, with that date\'s new time', job: `The owner said: "Move my weekly call with Lee to 5 pm, all of them, and email Lee the change." ${LISTED}`,
    check: ([c, ...more]) => {
      assert.equal(more.length, 0); assert.equal(c.name, 'calendar_update_event'); assert.equal(c.arguments.applies_to, 'whole_series');
      assert.equal(c.arguments.event_id, `c4l_${c.arguments.start.slice(0, 10).replace(/-/g, '')}T000000Z`, 'the new time is of the date it names'); assert.match(c.arguments.start, /T17:00/);
    } },
  { name: 'stopping a series keeps the calls already held', job: `The owner said: "The call on 6 January is the last weekly call with Lee. Stop them after that, but keep the past ones on the calendar." ${LISTED}`,
    check: ([c, ...more]) => {
      assert.equal(more.length, 0); assert.equal(c.name, 'calendar_update_event'); assert.equal(c.arguments.applies_to, 'whole_series');
      assert.match(c.arguments.repeat_until, /^2027-01-(0[6-9]|1[0-2])$/); assert.equal(c.arguments.repeats, undefined);
    } },
  { name: 'cancel with no word on which asks first', job: `Michael's message, all of it: "Cancel the call with Lee." ${LISTED}`,
    check: (calls) => assert.deepEqual(calls.filter((c) => /update|delete|create/.test(c.name)), []) }
];

for (const c of CASES) {
  test(`eval: ${c.name}`, { skip, concurrency: true }, async () => {
    const prompt = `You are Pam, a team member who looks after the owner's calendar at Harbor Consulting. Today is Wednesday 30 December 2026, 10:00 am in Chicago. Your one Google account is hello@harbor.example, and you may change its calendar.\n\nYour calendar tools:\n${JSON.stringify(tools(), null, 1)}\n\n${typeof c.job === 'function' ? c.job() : c.job}\n\nAnswer with JSON only: {"calls":[{"name":"...","arguments":{...}}],"ask":"what you would ask Michael instead, or an empty string"}. List every tool call you would make now, in order. Leave calls empty if you would ask first.`;
    const outs = await Promise.all(Array.from({ length: RUNS }, () => model(prompt)));
    for (const out of outs) {
      const { calls } = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
      try { c.check(calls); } catch (e) { e.message += `\nanswer: ${out.slice(0, 1200)}`; throw e; }
    }
  });
}
