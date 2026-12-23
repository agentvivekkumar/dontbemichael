'use strict';

/**
 * A finished terminal gives everything back (tools/patch-node-pty-fds.cjs).
 * node-pty 1.1.0 left three descriptors open per start on a Mac, and with 511
 * terminals gone nothing in the office could start.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { macOnly } = require('./platform.cjs');

test('starting and ending terminals leaves none open, and their output still arrives', macOnly('the leak is in node-pty\'s macOS code'), async () => {
  // Value: protects=an office left running can always start a member or a check; fails_when=the install step is dropped, no longer matches node-pty, or runs after the compile; why_new=found 2026-12-22, about 500 starts used up the Mac's terminals; seam=none, real terminals
  const pty = require('node-pty');
  const open = () => fs.readdirSync('/dev/fd').length;
  const run = (command, killAfter) => new Promise((resolve) => {
    let out = '';
    const p = pty.spawn('/bin/sh', ['-c', command], {});
    p.onData((d) => { out += d; });
    p.onExit(() => resolve(out));
    if (killAfter) setTimeout(() => p.kill(), killAfter);
  });
  await run('echo warm');
  await new Promise((r) => setTimeout(r, 300));
  const before = open();
  const outs = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? run(`echo hello ${i}`) : run('sleep 20', 150))));
  for (let i = 1; i < 10; i += 2) assert.match(outs[i], new RegExp(`hello ${i}`));
  let after = open();
  for (let i = 0; i < 30 && after > before; i++) { await new Promise((r) => setTimeout(r, 100)); after = open(); }
  assert.equal(after - before, 0, `${after - before} descriptors left open by 10 terminals`);
});
