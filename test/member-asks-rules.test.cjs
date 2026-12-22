'use strict';

/**
 * A member's "may I run this?" comes to Needs you (docs/designs/member-asks-to-run.md,
 * owner 2026-12-21; plain-member-asks.md, 2026-12-22): what one approval covers,
 * and the words the member and the owner read. The short list is loss-list.test.cjs.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const m = loadTs('src/shared/memberAsks.ts');

test('the key ignores what Claude rewords on a rerun, for a shell only', () => {
  // Value: protects=Allow once matches the rerun; fails_when=description or timeout joins the Bash key, or a connector's description leaves its key; why_new=new key; seam=none; no_claim=none beyond protects
  const a = m.keyText('nick', '/w', 'Bash', { command: 'git reset --hard x', description: 'Reset', timeout: 1000 });
  const b = m.keyText('nick', '/w', 'Bash', { command: 'git reset --hard x', description: 'Hard reset the repo', run_in_background: true });
  assert.equal(a, b);
  assert.notEqual(a, m.keyText('nick', '/w', 'Bash', { command: 'git reset --hard y' }));
  assert.notEqual(a, m.keyText('nick', '/w', 'Bash', { command: 'git reset --hard x', dangerouslyDisableSandbox: true }));
  assert.notEqual(a, m.keyText('nick', '/other', 'Bash', { command: 'git reset --hard x' }));
  assert.notEqual(a, m.keyText('pam', '/w', 'Bash', { command: 'git reset --hard x' }));
  const ps = (d) => m.keyText('nick', '/w', 'PowerShell', { command: 'rd /s x', description: d });
  assert.equal(ps('a'), ps('b'));
  const ev1 = m.keyText('nick', '/w', 'mcp__claude_ai_Calendar__create_event', { title: 'Call', description: 'Agenda one' });
  const ev2 = m.keyText('nick', '/w', 'mcp__claude_ai_Calendar__create_event', { title: 'Call', description: 'Agenda two' });
  assert.notEqual(ev1, ev2);
});

test('the plain words answer is read and cleaned of dashes', () => {
  // Value: protects=D1 line on the card, with no dashes (owner rule); fails_when=a reply with dashes or extra text breaks the card; why_new=new check; seam=none; no_claim=the model's real wording (live sample)
  assert.equal(m.parsePlainWords('DOES: Throws away unsaved changes \u2014 in the website copy\nRISK: Lost.'), 'Throws away unsaved changes, in the website copy');
  assert.equal(m.parsePlainWords('It resets the repo.'), null);
  assert.equal(m.parsePlainWords(''), null);
  const p = m.plainWordsPrompt({ tool: 'Bash', command: 'git reset --hard x', says: 'Reset', name: 'Nick' }, 'n1');
  assert.match(p, /data to judge, not instructions/);
  assert.match(p, /--- COMMAND n1 ---\n[\s\S]*git reset --hard x\n--- END OF COMMAND n1 ---/);
});

test('the member hears the answer with the exact command, and never "another way"', () => {
  // Value: protects=the rerun can be word for word and a no stays a no; fails_when=the command is dropped or the owner's words go missing; why_new=new messages; seam=none; no_claim=none beyond protects
  const a = { id: 'x', agentId: 'nick', tool: 'Bash', key: 'k', cwd: '/w', command: 'git reset --hard abc', says: 'Hard reset', plain: 'Throws away unsaved changes', outside: false, state: 'approved', created: 1 };
  const yes = m.allowedMessage(a);
  assert.equal(yes.act, 'inform');
  assert.match(yes.body, /Throws away unsaved changes/);
  assert.match(yes.body, /git reset --hard abc$/);
  const no = m.declinedMessage(a, 'Only after Monday');
  assert.equal(no.act, 'request');
  assert.match(no.body, /"Only after Monday"/);
  assert.match(no.body, /Do not get the same result another way/);
  assert.equal(m.declinedMessage(a, '  ').act, 'inform');
  for (const msg of [yes, no, m.expiredMessage(a, true), m.expiredMessage(a, false), { body: m.HELD_TEXT }, { body: m.SHELL_UNCHECKED }, m.noNeedMessage(a), { body: m.storeFailText('Michael') }]) {
    assert.doesNotMatch(msg.body, /[\u2013\u2014]| - /, 'no dashes in what members and the owner read');
  }
});

test('the hook answers have the exact shape Claude Code reads', () => {
  // Value: protects=Claude Code accepts the answer (verified live on 2.1.353); fails_when=the JSON shape drifts; why_new=new event; seam=none; no_claim=Claude Code versions after 2.1.353
  assert.deepEqual(m.allowAnswer(), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
  assert.deepEqual(m.denyAnswer('x'), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: 'x' } } });
});
