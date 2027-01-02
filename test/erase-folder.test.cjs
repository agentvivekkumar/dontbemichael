'use strict';
/**
 * Reset & start over and a memory reset delete all they say, on Windows too
 * (2027-01-01: the app's own Node stops there at a read only file, and the
 * office's history is full of them).
 * Run under Electron's Node, the one the app deletes with.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

if (!process.env.ERASE_UNDER_ELECTRON) {
  let bin = null;
  try { bin = require('electron'); } catch { bin = null; }
  const ok = typeof bin === 'string' && fs.existsSync(bin);
  test('deleting a folder whole (run under Electron\'s Node)', { skip: ok ? false : 'no Electron binary' }, (t) => {
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ERASE_UNDER_ELECTRON: '1' };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(bin, ['--test', '--test-reporter=tap', __filename], { env, encoding: 'utf8', timeout: 120_000 });
    for (const line of r.stdout.split('\n').filter((l) => l.includes('plain delete'))) t.diagnostic(line.trim());
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /# fail 0/, 'the nested run reported its own results');
  });
  return;
}

const loadTs = require('./load-ts.cjs');
const { eraseFolder } = loadTs('src/main/eraseFolder.ts');
const { eraseOfficeData } = loadTs('src/main/factoryReset.ts');
const { eraseMemoryTargets } = loadTs('src/main/memoryReset.ts');

function temp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'md-erase-')));
  t.after(() => eraseFolder(dir));
  return dir;
}
/** A folder with a history, as the office's is: git marks each object read only. */
function withHistory(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...a], { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'registry.json'), '{"agents":{}}');
  git('add', '-A'); git('commit', '-qm', 'one');
  const objects = path.join(dir, '.git', 'objects');
  const file = fs.readdirSync(objects, { recursive: true }).map((f) => path.join(objects, String(f))).find((f) => /[0-9a-f]{38}$/.test(f));
  assert.equal(fs.statSync(file).mode & 0o200, 0, 'git marked it read only');
}

test('a reset takes the office\'s history with it', (t) => {
  const dir = temp(t);
  withHistory(path.join(dir, 'plain'));
  let plain = 'deletes it';
  try { fs.rmSync(path.join(dir, 'plain'), { recursive: true, force: true }); } catch (e) { plain = `stops with ${e.code}`; }
  t.diagnostic(`a plain delete on ${process.platform} with Node ${process.version} ${plain}`);
  const home = path.join(dir, 'office'), userData = path.join(dir, 'data');
  fs.mkdirSync(userData);
  withHistory(path.join(home, 'hive'));
  assert.deepEqual(eraseOfficeData({ home, userData }), []);
  assert.equal(fs.existsSync(path.join(home, 'hive')), false);
});

test('a memory reset takes read only files too', (t) => {
  const dir = temp(t), notes = path.join(dir, 'notes');
  withHistory(notes);
  assert.deepEqual(eraseMemoryTargets([notes], [dir]), { removed: 1, failed: [], refused: [] });
  assert.equal(fs.existsSync(notes), false);
});

test('the marks come off only on Windows, and never through a link', { skip: process.platform === 'win32' ? 'a locked folder is a POSIX thing' : process.getuid?.() === 0 ? 'root passes every lock' : false }, (t) => {
  const dir = temp(t), folder = path.join(dir, 'folder'), locked = path.join(folder, 'locked'), other = path.join(dir, 'other.txt');
  fs.mkdirSync(locked, { recursive: true });
  fs.writeFileSync(path.join(locked, 'a.txt'), 'a'); fs.writeFileSync(other, 'b');
  fs.symlinkSync(other, path.join(locked, 'link'));
  fs.chmodSync(other, 0o400); fs.chmodSync(locked, 0o500);
  assert.throws(() => eraseFolder(folder, 'linux'));
  assert.equal(fs.existsSync(path.join(locked, 'a.txt')), true, 'the owner\'s lock stands');
  eraseFolder(folder, 'win32');
  assert.equal(fs.existsSync(folder), false);
  assert.equal(fs.statSync(other).mode & 0o777, 0o400, 'what a link points to is left alone');
  eraseFolder(path.join(dir, 'never there'));
});
