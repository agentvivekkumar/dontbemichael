'use strict';
// The Drawerrr challenge's add on (tools/drawerrr-guard) is Python, so npm test
// did not run it. This does: its own tests, and that its copy of the fixed
// patterns still reads every example as dataClasses.ts does. A pattern changed
// in one and not the other fails here.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const python = spawnSync('python3', ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']);
const skip = process.platform === 'win32' || python.status !== 0 ? 'needs python3 3.10 or later on a Mac or Linux' : false;

test('the add on passes its own tests', { skip }, () => {
  const r = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py'],
    { cwd: path.join(root, 'tools/drawerrr-guard'), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

if (!skip) require('../tools/drawerrr-guard/tests/parity.test.cjs');
