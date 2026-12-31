'use strict';

/**
 * The short list of real losses (docs/designs/plain-member-asks.md, owner
 * 2026-12-22): only these commands ask the owner, and everything else runs.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { lossOf } = loadTs('src/shared/lossList.ts');
const places = { own: ['/O/hive/agents/pam', '/O/agent-tmp/pam', '/tmp'], temp: '/tmp', home: '/Users/me', path: path.posix };
const kinds = (c, cwd = '/o/site', p = places, tool) => [...new Set(lossOf(c, cwd, p, tool).losses.map((l) => l.kind))].join();
const table = (rows, cwd, p, tool) => { for (const [c, want] of rows) assert.equal(kinds(c, cwd, p, tool), want, c); };

test('each command on the list asks, as its own kind of loss', () => {
  // Value: protects=the owner is asked before work is lost; fails_when=a listed command runs unasked or under the wrong title; why_new=new list; seam=none; no_claim=commands not listed
  table([
    ['git reset --hard', 'unsaved'], ['git reset --har HEAD~1', 'unsaved'], ['git -C /o/s reset -q --hard abc', 'unsaved'],
    ['git checkout -- a', 'unsaved'], ['git checkout .', 'unsaved'], ['git checkout -f main', 'unsaved'],
    ['git switch --discard-changes main', 'unsaved'], ['git restore a', 'unsaved'], ['git restore -S -W a', 'unsaved'],
    ['git clean -fd', 'unsaved'], ['git worktree remove --force ../x', 'unsaved'],
    ['git stash drop', 'aside'], ['git stash clear', 'aside'],
    ['git push --force', 'history'], ['git push -f origin main', 'history'], ['git push --force-with-lease', 'history'], ['git push origin +main', 'history'],
    ['git push origin :old', 'history'], ['git push origin --delete old', 'history'], ['git branch -D x', 'history'], ['git branch -d -f x', 'history'],
    ['git filter-branch --all', 'history'], ['git reflog expire --all', 'history'],
    ['rm -rf old', 'folder'], ['rm -r -- -x', 'folder'], ['rm --recursive old', 'folder'], ['/bin/rm -rf x', 'folder'], ['\\rm -rf x', 'folder'],
    ['rm *.txt', 'many'], ['rm -rf ./*', 'many'], ['ls | xargs rm', 'many'], ['ls | xargs -I {} rm {}', 'many'], ['ls | xargs rm -rf', 'folder'],
    ["find . -name '*.log' -delete", 'many'], ['find /o/a -type f -exec rm {} \\;', 'many'],
    ["sqlite3 a.db 'DROP TABLE x'", 'data'], ['sqlite3 a.db "DELETE FROM x"', 'data'], ["echo 'drop table x' | psql", 'data'], ['psql <<E\ntruncate x;\nE', 'data'],
    ['cat <<E | mysql\ndrop database x;\nE', 'data'], ["mongosh --eval 'db.a.drop()'", 'data'], ["mongosh --eval 'db.a.deleteMany({})'", 'data'], ['dropdb shop', 'data'],
    ['rm -rf old && git push -f && psql -c "drop table a"', 'data,history,folder']
  ]);
});

test('ordinary work never asks', () => {
  // Value: protects=owners see almost no cards; fails_when=a harmless command is read as a loss; why_new=owner 2026-12-22, raw command cards; seam=none; no_claim=none beyond protects
  table([
    'git status', 'git reset abc', 'git stash', 'git checkout main', 'git checkout -b x', 'git checkout --theirs .', 'git restore --staged a', 'git clean -nfd',
    'git push -u origin main', 'git push --dry-run --force', 'git branch -d x', 'git commit -m "rm -rf old"', "git commit -m 'git reset --hard'", 'git worktree remove ../x',
    'rm one.txt', 'rm -f one.txt', 'mv a b', 'mkdir -p a', 'rmdir a', 'rm -rf node_modules', 'rm -rf dist && git add -A', 'rm -rf site/build/', 'find . -name __pycache__ -exec rm -rf {} +',
    'find . -type f', 'find . -exec grep -l rm {} \\;', "sqlite3 a.db 'select * from x'", 'sqlite3 a.db "DELETE FROM x WHERE id=1"', 'sqlite3 a.db "PRAGMA wal_checkpoint(TRUNCATE)"', "grep 'drop table' a.sql",
    "mongosh --eval 'db.a.deleteMany({old: true})'", 'echo "git reset --hard"', 'command -v rm', 'cat a > b', ''
  ].map((c) => [c, '']));
});

test('the asks an owner was shown before the list all run', () => {
  // Value: protects=the complaint itself: none of these could lose anything; fails_when=one of the recorded shapes makes a card again; why_new=owner 2026-12-22; seam=none; no_claim=none beyond protects
  table([
    ["python3 - <<'EOF'\np='/O/Systems list.md'\ns=open(p).read()\ns=s.replace('x','run git reset --hard; then rm -rf old')\nopen(p,'w').write(s)\nEOF", ''],
    ['cd "/o/site" && for f in $(git ls-files | head); do grep -c "a{2}" "$f"; done', ''],
    ['cd /O/hive/agents/pam && mv inbox/a.json inbox/.done/ && rm -rf outbox/x', ''],
    ["jq -r '.items[] | \"\\(.id) \\(.name)\"' a.json | sort -u", '']
  ]);
});

test('a loss is found however it is wrapped', () => {
  // Value: protects=a real loss inside a wrapper still asks; fails_when=quotes, a subshell or a starter word hides it; why_new=new reader; seam=none; no_claim=an alias, a script run by name, code that deletes
  table([
    ["bash -c 'git reset --hard'", 'unsaved'], ['bash -lc "rm -rf x"', 'folder'], ['bash <<E\nrm -rf x\nE', 'folder'], ['echo "rm -rf x" | sh', 'folder'], ['eval "rm -rf x"', 'folder'],
    ['echo "$(rm -rf /o/r)"', 'folder'], ['echo `rm -rf x`', 'folder'], ['cat <<E\n$(rm -rf x)\nE', 'folder'], ["cat <<'E'\n$(rm -rf x)\nE", ''], ['cat <<E\nrm -rf x\nE', ''],
    ['(cd /o; rm -rf x)', 'folder'], ['{ rm -rf x; }', 'folder'], ['if true; then rm -rf x; fi', 'folder'], ['for f in a b; do rm -rf $f; done', 'folder'],
    ['nice -n 5 rm -rf x', 'folder'], ['timeout -k 2 5 rm -rf x', 'folder'], ['env A=1 rm -rf x', 'folder'], ['sudo -u me rm -rf x', 'folder'], ['command rm -rf x', 'folder'], ['A=1 rm -rf x', 'folder'],
    ['true; rm -rf "$X"', 'folder'], ['rm -rf {a,b}', 'folder'], ['rm -rf x > /dev/null 2>&1', 'folder'], ['echo hi # rm -rf x', '']
  ]);
});

test('the member\'s own folders and temp folders never ask, and nothing slips out of them', () => {
  // Value: protects=scratch work runs, and a path out of a scratch folder still asks; fails_when=a link, .., a loop, a reused name or a subshell makes an office folder look like the member's own; why_new=new reader; seam=none; no_claim=links made after the check
  table([
    ['rm -rf /tmp/x', ''], ['rm -rf /tmp/x > /dev/null', ''], ['T=$(mktemp -d); rm -rf "$T"', ''], ['rm -rf "$TMPDIR/x"', ''], ['cd /O/hive/agents/pam && rm -rf inbox/x', ''], ['cd /tmp/x && git reset --hard', ''], ['rm -rf /O/agent-tmp/pam/*', ''],
    ["sqlite3 /tmp/a.db 'drop table x'", ''], ["sqlite3 :memory: 'drop table x'", ''],
    ['rm -rf /tmp', 'folder'], ['rm -rf /tmp/../o/x', 'folder'], ['rm -rf /O/hive/agents/nick/x', 'folder'], ['T=/o/a; rm -rf $T', 'folder'],
    ['T=/tmp/a; T=/o/a; rm -rf $T', 'folder'], ['f=/tmp/a; for f in /o/*; do rm -rf "$f"; done', 'folder'], ["X=/tmp/a; bash -c 'X=/o; rm -rf $X'", 'folder'],
    ['(cd /tmp/x); rm -rf y', 'folder'], ['cd /tmp/x; cd -; rm -rf y', 'folder'], ['cd "$D" && rm -rf y', 'folder'], ['cd /tmp && rm -rf ~bob/x', 'folder'], ['rm -rf /tmp/{a,/o/b}', 'folder'], ['rm -rf /tmp/x/.?', 'many'],
    ['cd /tmp/x && git push --force', 'history'], ['rm -rf node_module*', 'many']
  ]);
});

test('a link in a temp folder leads where it really leads', { skip: process.platform === 'win32' }, (t) => {
  // Value: protects=a link in a scratch folder is no way round the question; fails_when=the path is judged by its name; why_new=new reader; seam=real disk; no_claim=Windows links
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'loss-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'own')); fs.mkdirSync(path.join(dir, 'office'));
  fs.symlinkSync(path.join(dir, 'office'), path.join(dir, 'own', 'k'));
  const p = { ...places, own: [path.join(dir, 'own')], real: (x) => { try { return fs.realpathSync(x); } catch { return x; } } };
  assert.equal(kinds(`rm -rf ${dir}/own/k/old`, '/o', p), 'folder');
  assert.equal(kinds(`rm -rf ${dir}/own/old`, '/o', p), '');
});

test('PowerShell and cmd deletes ask too', () => {
  // Value: protects=Windows with no Git Bash, where nothing else stands behind the list; fails_when=Remove-Item, rd or del is not read, or a Windows temp path asks; why_new=E4; seam=none; no_claim=a real Windows machine
  const win = { own: ['C:\\O\\hive\\agents\\pam', 'C:\\Temp'], temp: 'C:\\Temp', home: 'C:\\Users\\me', path: path.win32 };
  table([
    ['Remove-Item -Recurse -Force .\\old', 'folder'], ['Remove-Item -Path "C:\\o\\a b" -Recurse', 'folder'], ['rm -r old', 'folder'], ['rd /s /q old', 'folder'], ['cmd /c "rd /s /q old"', 'folder'],
    ['del *.txt', 'many'], ['Get-ChildItem *.log | Remove-Item', 'many'], ['Get-ChildItem | ForEach-Object { Remove-Item $_ }', 'many'], ['git reset --hard', 'unsaved'],
    ['Remove-Item one.txt', ''], ['Remove-Item -Recurse C:\\Temp\\x', ''], ['Remove-Item -Recurse $env:TEMP\\x', ''], ['Get-ChildItem', '']
  ], 'C:\\o\\site', win, 'PowerShell');
  assert.equal(kinds('rm -rf /c/O/hive/agents/pam/x', 'C:\\o', win), '');
  assert.equal(kinds('rm -rf /c/O/other', 'C:\\o', win), 'folder');
});

test('a loss names its folder, and text that can\'t be read says so', () => {
  // Value: protects=the card names the right folder, and an unreadable old card is never cleared; fails_when=a cd is ignored or an open quote reads as harmless; why_new=new reader; seam=none; no_claim=none beyond protects
  assert.deepEqual(lossOf('cd /o/shop && git reset --hard', '/o', places).losses, [{ kind: 'unsaved', where: '/o/shop' }]);
  assert.deepEqual(lossOf('rm -rf "Slides old" b/*.txt', '/o', places).losses, [{ kind: 'folder', where: '/o/Slides old' }, { kind: 'many', where: '/o/b' }]);
  assert.deepEqual(lossOf('rm -rf "$X"', '/o', places).losses, [{ kind: 'folder' }]);
  assert.equal(lossOf('echo "open', '/o', places).unread, true);
  assert.equal(lossOf('git status', '/o', places).unread, false);
  for (const odd of ['$(', '`', '<<', '<<E', '((', '\\', '| | |', ')))', '>', '"$(', "'"]) lossOf(odd, '/o', places);
});

test('a yes travels only with a command that nothing about the folder can change', () => {
  // Value: protects=issue 895, a yes for one folder never lets work in another go; fails_when=a value from the folder, xargs, a git work tree or a relative name still counts from anywhere; why_new=outside review 2026-12-30; seam=none; no_claim=scripts, aliases and code the list never reads
  const { losesTheSameAnywhere } = loadTs('src/shared/lossList.ts');
  const p = require('node:path').posix;
  const same = (c) => losesTheSameAnywhere(c, { own: ['/hive/kit'], temp: '/tmp-x', home: '/Users/o', path: p });
  for (const c of [
    'rm -rf /o/a', 'rm -rf /o/a /o/b', 'rm -rf ~/a', 'D=/o/a; rm -rf "$D"', 'cd /o/site && rm -rf old', 'rm /o/a/*.log',
    'git -C /o/a reset --hard', 'cd /o/a && git clean -fd', 'find /o/a -delete', 'find /o/a -name "*.log" -exec rm {} +', "bash -c 'rm -rf /o/a'"
  ]) assert.equal(same(c), true, c);
  for (const c of [
    'git -C /o/a --work-tree "$PWD" reset --hard', 'git -C /o/a --work-tree="$PWD" reset --hard', 'git -C /o/a -c core.worktree="$PWD" reset --hard',
    'git -C /o/a --work-tree ~+ reset --hard', 'GIT_WORK_TREE=$PWD git -C /o/a reset --hard', 'export GIT_WORK_TREE=$(pwd); git -C /o/a reset --hard',
    'git --git-dir /o/a/.git --work-tree "$PWD" reset --hard', "bash -c 'git -C /o/a --work-tree $PWD reset --hard'", "W=~+; git -C /o/a --work-tree $W reset --hard",
    'ls | xargs rm -rf /o/a', 'find /o/a -exec rm -rf old {} +', 'rm /o/a/*.log notes.txt', 'rm -rf /o/a old', 'rm -rf /o/a "$1"', 'rm -rf /o/a $@', 'rm -rf old', 'ls', 'dropdb x',
    "rm -rf '~/a'", 'rm -rf "~/a"', 'rm -rf \\~/a', 'D="~/a"; rm -rf $D', 'cd /o/site; rm -rf old', 'cd /o/site && ls; rm -rf old', 'cd /o/site\nrm -rf old', '(cd /o/x; rm -rf b); rm -rf /o/a'
  ]) assert.equal(same(c), false, c);
  // A quoted ~ is a folder of that name, not the home folder, so the card names the right one.
  assert.deepEqual(lossOf("rm -rf '~/a'", '/w', { own: [], temp: '/tmp-x', home: '/Users/o', path: p }).losses, [{ kind: 'folder', where: '/w/~/a' }]);
  const win = (c) => losesTheSameAnywhere(c, { own: ['D:\\hive\\kit'], temp: 'C:\\T', home: 'C:\\Users\\o', path: require('node:path').win32 }, 'PowerShell');
  assert.equal(win('Remove-Item -Recurse C:\\o\\a'), true);
  assert.equal(win('Remove-Item C:\\o\\*.log,notes.txt'), false);
});
