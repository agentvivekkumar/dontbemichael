'use strict';
// Platform seams on Windows (docs/designs/windows-11-installer.md, item 3): the
// one Mac only launcher gets a Windows path, and the five seams that already
// branch for Windows keep doing so.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const { terminalLaunches } = loadTs('src/main/terminalAtFolder.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

test('a terminal opens at a folder on Windows: Windows Terminal, else cmd, never with a quoted injection', () => {
  // Value: protects=Open in terminal works on Windows and cannot run a crafted command; fails_when=the Windows branch is dropped, cmd args lose verbatim quoting, or a quote, ';' or '%' passes; why_new=open -a Terminal was Mac only; seam=none
  const cwd = 'C:\\Users\\José García\\My Office';
  assert.deepEqual(terminalLaunches('win32', cwd, 'C:\\Windows\\system32\\cmd.exe'), [
    { file: 'wt.exe', args: ['-d', cwd] },
    { file: 'C:\\Windows\\system32\\cmd.exe', args: [`/c start "" /D "${cwd}" cmd`], windowsVerbatimArguments: true }
  ]);
  assert.deepEqual(terminalLaunches('darwin', '/Users/x/Office'), [{ file: 'open', args: ['-a', 'Terminal', '/Users/x/Office'] }]);
  assert.deepEqual(terminalLaunches('win32', 'C:\\x" & calc & "'), { error: 'invalid cwd' });
  assert.deepEqual(terminalLaunches('win32', 'C:\\x\nnext'), { error: 'invalid cwd' });
  // Windows Terminal reads ';' as a new command; cmd expands %VAR% inside quotes.
  for (const bad of ['C:\\x; new-tab calc', 'C:\\%COMSPEC%', 'C:\\x^&calc', 'C:\\x!PATH!']) {
    assert.deepEqual(terminalLaunches('win32', bad), { error: 'invalid cwd' }, bad);
  }
  assert.deepEqual(terminalLaunches('darwin', '/Users/x/50% done; final'), [{ file: 'open', args: ['-a', 'Terminal', '/Users/x/50% done; final'] }], 'only Windows refuses them');
  const main = read('src/main/index.ts');
  assert.match(main, /if \(!statSync\(cwd\)\.isDirectory\(\)\) return \{ ok: false, error: 'not a folder' \}/, 'only an existing folder reaches a launcher');
  assert.match(main, /if \(r\.ok \|\| !r\.missing\) return/, 'a missing launcher falls through to the next');
});

test('a terminal opens at a folder on Linux: each desktop terminal, with the folder as one argument', () => {
  // Value: protects=Open in terminal works on Linux instead of dead-ending; fails_when=the Linux branch is dropped, a launcher gets a command line instead of arguments, or a detached terminal is waited on; why_new=the Linux beta shipped "not supported on this system yet"; seam=none
  const cwd = '/home/ana/My Office';
  const launches = terminalLaunches('linux', cwd);
  assert.ok(Array.isArray(launches), 'Linux has launchers, not the old refusal');
  assert.deepEqual(launches.map((l) => l.file), [
    'x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal', 'mate-terminal',
    'tilix', 'kitty', 'alacritty', 'xterm'
  ]);
  for (const l of launches) {
    assert.ok(l.args.includes(cwd) || l.args.includes(`--working-directory=${cwd}`), `${l.file} is told the folder`);
    assert.equal(l.detached, true, `${l.file} is not waited on: a terminal stays open all session`);
    assert.equal(l.windowsVerbatimArguments, undefined, 'no cmd.exe line on Linux');
  }
  // The shell fallback (xterm) cd's, and quotes the folder inside the script
  // rather than pasting it into one.
  const xterm = launches.find((l) => l.file === 'xterm');
  assert.deepEqual(xterm.args, ['-e', 'sh', '-c', 'cd "$1" && exec "${SHELL:-/bin/sh}"', 'sh', cwd]);
  // The shared guard still refuses a quote or a control character: a folder
  // name is only ever a string here too.
  assert.deepEqual(terminalLaunches('linux', '/home/x" & touch /tmp/pwned'), { error: 'invalid cwd' });
  assert.deepEqual(terminalLaunches('linux', '/home/x\nnext'), { error: 'invalid cwd' });
  assert.deepEqual(terminalLaunches('linux', '/home/50% done; final').length, 9, 'only Windows refuses % and ;');
  const main = read('src/main/index.ts');
  assert.match(main, /if \(l\.detached\) \{/, 'the caller answers on spawn for a detached terminal');
  assert.match(main, /detached: true, stdio: 'ignore'/, 'a detached terminal gets its own session and no pipes');
});

test('the five already branched seams keep their Windows paths', async () => {
  // Value: protects=Windows keeps working where it already did; fails_when=a refactor drops a win32 branch; why_new=CEO review audit (spec review corrected); seam=none
  const procKill = read('src/main/procKill.ts');
  assert.match(procKill, /if \(process\.platform === 'win32'\) \{\n\s+const t = setTimeout\(\(\) => hardKillTree\(pid\), graceMs\);/, 'kill uses taskkill on Windows, never ps');
  assert.match(procKill, /taskkill/);
  assert.match(read('src/main/memory.ts'), /spawnSync\('where', \['mempalace'\]/, 'mempalace lookup uses where on Windows');
  assert.match(read('src/main/docText.ts'), /if \(process\.platform !== 'darwin'\) \{\n\s+return \{\n\s+kind: 'unreadable',\n\s+reason: `\.\$\{ext\} files can only be read on a Mac for now/);
  const { macOcr } = loadTs('src/main/macOcr.ts');
  const real = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    assert.deepEqual(await macOcr('C:\\x.png', 'image'), { ok: false, reason: 'unsupported' });
  } finally {
    Object.defineProperty(process, 'platform', real);
  }
  const hive = read('src/main/hive.ts');
  // Antigravity's hook command carried this seam until it was removed (owner,
  // 2026-11-11); Gemini's carries the same branch.
  assert.match(hive, /command: process\.platform === 'win32'\n\s+\? this\.nodeRunUnquoted\(shim\)/, 'hook commands run the shim through node on Windows');
});
