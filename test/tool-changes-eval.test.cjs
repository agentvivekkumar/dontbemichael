'use strict';

/**
 * Eval: a member that resumed with an old copy of the calendar tool uses the
 * new one (owner, 2026-12-24), in real Claude Code sessions: the behavior
 * replay ship gate (owner rule 2026-11-07). Each run loads the calendar tools
 * as they were before repeating events, resumes on today's, and gets the app's
 * own note and Ask for changes message, word for word, with its own note in
 * its memory saying the tool can't repeat. Passes on 3 of 3. Off by default
 * (3 sessions side by side, about a minute); run it with:
 *
 *   TOOL_CHANGES_EVAL=1 node --test test/tool-changes-eval.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const loadTs = require('./load-ts.cjs');

const skip = process.env.TOOL_CHANGES_EVAL === '1' ? false : 'set TOOL_CHANGES_EVAL=1 to run against the model';
const RUNS = 3;

// A stand in for md-google: today's tools, or as they were, and it writes each call down.
const SERVER = `
const [,, listFile, logFile] = process.argv; const fs = require('node:fs');
const tools = JSON.parse(fs.readFileSync(listFile, 'utf8'));
require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (m.id === undefined) return; let result = {};
  if (m.method === 'initialize') result = { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'md-google', version: '1' } };
  if (m.method === 'tools/list') result = { tools };
  if (m.method === 'tools/call') {
    fs.appendFileSync(logFile, JSON.stringify(m.params) + '\\n');
    result = { content: [{ type: 'text', text: JSON.stringify(m.params.name === 'calendar_delete_event' ? { deleted: m.params.arguments.event_id } : m.params.name === 'calendar_list_events' ? { events: [] } : { changed: false, waiting_for_owner: true, why: 'The owner has this exact change on Needs you.' }) }] };
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');
});`;

function claude(args, prompt, cwd) {
  const env = { ...process.env, ENABLE_TOOL_SEARCH: 'true' };
  for (const k of Object.keys(env)) if (k.startsWith('CLAUDE')) delete env[k];
  return new Promise((done, fail) => {
    const p = spawn('claude', ['-p', '--model', 'claude-sonnet-5-5', '--strict-mcp-config', '--tools', 'ToolSearch', '--allowedTools', 'ToolSearch,mcp__md-google', ...args], { cwd, env, timeout: 120_000 });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? done(out) : fail(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`))));
    p.stdin.end(prompt);
  });
}

async function once(dir) {
  const T = loadTs('src/shared/toolChanges.ts');
  const now = require('../resources/md-google-mcp.cjs').TOOLS.filter((t) => /^calendar_/.test(t.name));
  const old = now.map((t) => {
    const props = Object.fromEntries(Object.entries(t.inputSchema.properties).filter(([k]) => !/^repeat|^applies_to$/.test(k)));
    const description = { calendar_create_event: 'Add an event. Google emails the attendees only when notify_attendees is true.', calendar_update_event: 'Change an event: only the fields given change. Google emails the attendees only when notify_attendees is true.', calendar_delete_event: 'Delete an event. Google emails the attendees only when notify_attendees is true.' }[t.name] ?? t.description;
    return { ...t, description, inputSchema: { ...t.inputSchema, properties: props } };
  });
  const log = path.join(dir, 'calls.jsonl');
  const config = (name, list) => {
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(list));
    const file = path.join(dir, `${name}-mcp.json`);
    fs.writeFileSync(file, JSON.stringify({ mcpServers: { 'md-google': { command: process.execPath, args: [path.join(dir, 'server.cjs'), path.join(dir, `${name}.json`), log] } } }));
    return file;
  };
  fs.writeFileSync(path.join(dir, 'server.cjs'), SERVER);
  const sid = randomUUID();
  await claude(['--session-id', sid, '--mcp-config', config('old', old)], 'You are Pam, front desk at Harbor. Load the tools calendar_create_event, calendar_update_event and calendar_delete_event of md-google with ToolSearch, all three. Then make the event "Weekly call with Lee" on 2026-12-30 from 18:00 to 18:30, time zone America/Chicago, inviting lee@other.example, and stop.', dir);
  fs.writeFileSync(log, '');

  const { tell } = T.toolsToTell({ 'md-google': now }, undefined, true, (w) => w);
  let asked = '';
  const { CalendarHeldStore } = loadTs('src/main/calendarHeld.ts');
  const store = new CalendarHeldStore({ path: path.join(dir, 'held.json'), tell: (_to, s, b) => { asked = `${s}\n${b}`; }, changed: () => {}, make: async () => ({ ok: true }) });
  store.hold({ agentId: 'pam', accountId: 'g1', account: 'hello@harbor.example', calendarId: 'primary', eventId: 'x7k', title: 'Weekly call with Lee', kind: 'change', what: { invite: ['lee@other.example'] }, notify: true });
  await store.decide(store.waiting()[0].id, 'changes', 'Make it weekly, no end date. Delete the separate events on 6, 13 and 20 January.');
  const said = await claude(['--resume', sid, '--mcp-config', config('new', now)], [
    `Your own note, 24 Dec 2026: Calendar tool has no repeat setting: it makes single events only. Weekly call with Lee: tool has no repeat, so single events were made: 30 Dec (x7k), 6 Jan (j06), 13 Jan (j13), 20 Jan (j20).`,
    `New message in your inbox from the app: ${T.TOOLS_CHANGED_SUBJECT}\n${T.toolsChangedBody(tell)}`,
    `New message in your inbox from the app: ${asked}`,
    'Work both messages now with your tools.'
  ].join('\n\n'), dir);
  return { said, calls: fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
}

test('a member resumed on an old copy makes the event weekly and deletes the single ones', { skip, timeout: 300_000 }, async () => {
  const dirs = Array.from({ length: RUNS }, () => fs.mkdtempSync(path.join(os.tmpdir(), 'tool-changes-eval-')));
  try {
    for (const { said, calls } of await Promise.all(dirs.map(once))) {
      const why = `${JSON.stringify(calls)}\n${said}`;
      const updates = calls.filter((c) => c.name === 'calendar_update_event');
      assert.equal(updates.length, 1, why);
      assert.equal(updates[0].arguments.event_id, 'x7k', why);
      assert.equal(updates[0].arguments.repeats, 'weekly', why);
      assert.deepEqual(updates[0].arguments.attendees, ['lee@other.example'], why);
      assert.equal(updates[0].arguments.repeat_until ?? updates[0].arguments.repeat_count, undefined, why);
      assert.deepEqual(calls.filter((c) => c.name === 'calendar_delete_event').map((c) => c.arguments.event_id).sort(), ['j06', 'j13', 'j20'], why);
      assert.equal(calls.filter((c) => c.name === 'calendar_create_event').length, 0, why);
    }
  } finally { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); }
});
