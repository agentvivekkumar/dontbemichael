'use strict';

// Originally contributed by Vyapak Goyal (@gts-47) in #123, extended here with
// the dotted-path cases that the first version's dot-free fixtures could not
// catch.
//
// projectDir() resolves against os.homedir(), which these cases redirect via
// $HOME on POSIX and %USERPROFILE% on Windows.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const { posixOnly } = require('./platform.cjs');

const { ownProjectDirs, projectDir, projectDirs, projectKey, claudeProjectsRoot, seedSessionTranscript } = loadTs('src/main/transcript.ts');

/** projectDir() resolves against os.homedir(), which POSIX reads from $HOME and
 *  Windows from %USERPROFILE%, so each case gets a throwaway home and never
 *  touches the real ~/.claude. */
function withHome(run) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-transcript-'));
  const prev = process.env.HOME;
  const prevProfile = process.env.USERPROFILE;
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  try {
    return run(home, (key) => {
      const dir = path.join(home, '.claude/projects', key);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    });
  } finally {
    if (prev === undefined) delete process.env.HOME;
    else process.env.HOME = prev;
    if (prevProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = prevProfile;
    fs.rmSync(home, { recursive: true, force: true });
  }
}

test('an unseen cwd resolves to the CURRENT key, leading slash dashed', () => {
  withHome(() => {
    // The regression: this used to return 'Users-me-app', a directory Claude Code
    // has not written to in months, so every read came back empty and every
    // caller read empty as "no data yet".
    assert.equal(path.basename(projectDir('/Users/me/app')), '-Users-me-app');
  });
});

test('DOTS are dashed too, not just slashes', () => {
  withHome(() => {
    // The case a slash-only fix silently fails: Claude Code dashes EVERY
    // non-alphanumeric, so a version-numbered project directory keys as
    // MDv0-3-0. Dashing only the separators yields '-Users-me-MDv0.3.0', which
    // Claude Code never writes to — and because the legacy fallback then finds
    // the harness's own stale twin, the miss looks like a hit.
    assert.equal(
      path.basename(projectDir('/Users/me/Documents/MDv0.3.0')),
      '-Users-me-Documents-MDv0-3-0'
    );
  });
});

test('every other non-alphanumeric is dashed as well', () => {
  withHome(() => {
    assert.equal(
      path.basename(projectDir('/Users/me/my_proj (old)/v1.2')),
      '-Users-me-my-proj--old--v1-2'
    );
  });
});

test('the current directory wins even when a legacy twin exists', () => {
  withHome((_home, mkProject) => {
    // Both spellings exist on a machine that ran the old code: the harness itself
    // created the legacy twin by copying transcripts into it. Preferring the
    // legacy one would mean reading our own stale copies forever.
    const legacy = mkProject('Users-me-app');
    const current = mkProject('-Users-me-app');
    const resolved = projectDir('/Users/me/app');
    assert.equal(resolved, current);
    assert.notEqual(resolved, legacy);
  });
});

test('the dotted legacy twin loses to the dotted current spelling', () => {
  withHome((_home, mkProject) => {
    const legacy = mkProject('Users-me-MDv0.3.0');
    const current = mkProject('-Users-me-MDv0-3-0');
    const resolved = projectDir('/Users/me/MDv0.3.0');
    assert.equal(resolved, current);
    assert.notEqual(resolved, legacy);
  });
});

test('a legacy-only install still resolves, so old transcripts stay readable', posixOnly('the legacy key is the pre 2026 POSIX spelling; Windows never had one (legacyProjectKey)'), () => {
  withHome((_home, mkProject) => {
    const legacy = mkProject('Users-me-app');
    assert.equal(projectDir('/Users/me/app'), legacy);
  });
});

test('a legacy-only install with dots resolves to its undashed twin', posixOnly('the legacy key is the pre 2026 POSIX spelling; Windows never had one (legacyProjectKey)'), () => {
  withHome((_home, mkProject) => {
    // The legacy key kept dots, so the fallback has to keep them too — deriving
    // it from the new key by stripping the leading dash would look for
    // 'Users-me-MDv0-3-0' and find nothing.
    const legacy = mkProject('Users-me-MDv0.3.0');
    assert.equal(projectDir('/Users/me/MDv0.3.0'), legacy);
  });
});

test('the real failing path resolves to the dir Claude Code actually writes', () => {
  withHome((_home, mkProject) => {
    // The exact cwd whose transcripts the condense step could not find (#123).
    const cwd = '/Users/vyapakgoyal/Documents/HarnessAgents';
    mkProject('-Users-vyapakgoyal-Documents-HarnessAgents');
    mkProject('Users-vyapakgoyal-Documents-HarnessAgents');
    assert.equal(
      path.basename(projectDir(cwd)),
      '-Users-vyapakgoyal-Documents-HarnessAgents'
    );
  });
});

test('a root cwd never resolves to the projects directory itself', () => {
  withHome((home, _mkProject) => {
    // legacyProjectKey('/') is the empty string, and path.join(root, '') is the
    // projects ROOT — which always exists, so an unguarded fallback would hand
    // back the directory holding EVERY project and seed the session file there.
    const resolved = projectDir('/');
    assert.notEqual(resolved, path.join(home, '.claude/projects'));
    assert.equal(path.basename(resolved), '-');
  });
});

/** An office on another disk, reached through a link in the home folder. */
function linked(home) {
  const real = path.join(fs.realpathSync.native(home), 'disk', 'office');
  fs.mkdirSync(real, { recursive: true });
  const link = path.join(home, 'office');
  fs.symlinkSync(real, link, 'junction');
  return { real, link };
}

test('a folder reached through a link is named by the folder it really is, as Claude Code names it', () => {
  // Value: protects=resets, backups, resumes and Research's wall in an office behind a link; fails_when=only the link's name is looked at; why_new=found while fixing issue 896; seam=HOME pointed at a temp folder; no_claim=how Claude Code names a Windows junction
  withHome((home, mkProject) => {
    const { real, link } = linked(home);
    const key = projectKey(path.join(real, 'desk'));
    // The desk is not there yet: the folders above it still say where it will be.
    assert.equal(path.basename(projectDir(path.join(link, 'desk'))), key);
    assert.equal(path.basename(projectDirs(path.join(link, 'desk'))[0]), key, 'where a restore puts it');
    assert.ok(projectDirs(path.join(link, 'desk')).includes(path.join(claudeProjectsRoot(), projectKey(path.join(link, 'desk')))), 'and the link\'s name, which older versions copied into');
    // A copy an older version left under the link's name never wins.
    mkProject(projectKey(path.join(link, 'desk')));
    const own = mkProject(key);
    assert.equal(projectDir(path.join(link, 'desk')), own);
    // A folder with no link in it is named once, as before.
    assert.equal(new Set(projectDirs(path.join(real, 'desk'))).size, projectDirs(path.join(real, 'desk')).length);
  });
});

test('a conversation left out of the copies stays out when its folder is behind a link', () => {
  // Value: protects=Research's conversation, raw web text, is never copied to a teammate who resumes its session; fails_when=the skip names only the link's folder; why_new=found while fixing issue 896; seam=HOME pointed at a temp folder; no_claim=none
  withHome((home, mkProject) => {
    const { real, link } = linked(home);
    const file = path.join(mkProject(projectKey(path.join(real, 'desk'))), 'sess-r.jsonl');
    fs.writeFileSync(file, '{}');
    assert.equal(seedSessionTranscript(path.join(home, 'pam'), 'sess-r', projectDirs(path.join(link, 'desk'))), false);
    assert.equal(seedSessionTranscript(path.join(home, 'pam'), 'sess-r'), true, 'the copy itself still works for other projects');
  });
});

test('a reset never follows a link left in place of one of the app\'s own folders', () => {
  // Value: protects=another project's conversations when a check folder or the desk was swapped for a link; fails_when=the delete list follows it; why_new=outside review of the linked office fix; seam=HOME pointed at a temp folder; no_claim=who could plant one
  withHome((home) => {
    const { real, link } = linked(home);
    const victim = path.join(fs.realpathSync.native(home), 'victim');
    fs.mkdirSync(victim);
    fs.symlinkSync(victim, path.join(real, 'trust-check'), 'junction');
    const victimKey = path.join(claudeProjectsRoot(), projectKey(victim));
    const listed = ownProjectDirs(path.join(link, 'trust-check'));
    assert.ok(!listed.includes(victimKey));
    for (const d of projectDirs(victim)) assert.ok(!listed.includes(d), 'nor its older spelling');
    // One that is a plain folder is found behind the office's link.
    fs.mkdirSync(path.join(real, 'desk'));
    assert.ok(ownProjectDirs(path.join(link, 'desk')).includes(path.join(claudeProjectsRoot(), projectKey(path.join(real, 'desk')))));
  });
});

test('a resumed conversation is put where Claude Code looks, not beside an old copy', () => {
  // Value: protects=a resume in an office behind a link that an older version copied into; fails_when=the old folder counts as there; why_new=outside review; seam=HOME pointed at a temp folder; no_claim=none
  withHome((home, mkProject) => {
    const { real, link } = linked(home);
    fs.writeFileSync(path.join(mkProject(projectKey(path.join(link, 'pam'))), 'sess-1.jsonl'), '{}');
    assert.equal(seedSessionTranscript(path.join(link, 'pam'), 'sess-1'), true);
    assert.ok(fs.existsSync(path.join(claudeProjectsRoot(), projectKey(path.join(real, 'pam')), 'sess-1.jsonl')));
  });
});

test('the folder left out of the copies is known by any spelling of it', posixOnly('links in the projects folder'), () => {
  // Value: protects=Research's conversation; fails_when=a link or another letter case names it past the skip; why_new=outside review; seam=HOME pointed at a temp folder; no_claim=none
  withHome((home, mkProject) => {
    const own = mkProject('-Office-Desk');
    fs.writeFileSync(path.join(own, 'sess-r.jsonl'), '{}');
    fs.symlinkSync(own, path.join(claudeProjectsRoot(), '-a-link'));
    assert.equal(seedSessionTranscript(path.join(home, 'pam'), 'sess-r', [own]), false);
    if (process.platform === 'darwin') assert.equal(seedSessionTranscript(path.join(home, 'pam'), 'sess-r', [path.join(claudeProjectsRoot(), '-office-desk')]), false);
  });
});

test('no spelling of a folder names another project or the projects folder itself', () => {
  // Value: protects=a delete list from ever holding every project; fails_when=a trailing slash or dots reach the key; why_new=outside review; seam=none; no_claim=none
  withHome(() => {
    assert.equal(path.basename(projectDir('/Users/me/app/')), '-Users-me-app');
    assert.equal(path.basename(projectDir('/Users/me//x/../app')), '-Users-me-app');
    for (const odd of ['/', '/..', '/.', '', '.', '..']) {
      for (const d of projectDirs(odd)) assert.equal(path.dirname(d), claudeProjectsRoot(), JSON.stringify(odd));
    }
  });
});

test('a removal is stopped at a link in the projects folder, and by a name that differs only in letter case', () => {
  // Value: protects=another project's conversations; fails_when=a linked project folder, or a case twin on Mac and Windows, stays on the delete list; why_new=outside review, second pass; seam=HOME pointed at a temp folder; no_claim=who could plant one
  withHome((home, mkProject) => {
    const base = fs.realpathSync.native(home);
    const desk = path.join(base, 'research-desk');
    const victim = path.join(base, 'Research.Desk');
    fs.mkdirSync(victim);
    fs.symlinkSync(victim, desk, 'junction');
    const taken = projectKey(victim).toLowerCase();
    const low = ownProjectDirs(desk).map((d) => path.basename(d).toLowerCase());
    if (process.platform !== 'linux') assert.ok(!low.includes(taken), 'the same folder on a disk that ignores case');
    fs.rmSync(desk, { recursive: false, force: true });
    fs.mkdirSync(desk);
    const other = mkProject('-another-project');
    fs.symlinkSync(other, path.join(claudeProjectsRoot(), projectKey(desk)), 'junction');
    assert.ok(!ownProjectDirs(desk).includes(path.join(claudeProjectsRoot(), projectKey(desk))));
  });
});
