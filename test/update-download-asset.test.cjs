'use strict';
// pickDownloadAsset: the manual-update button should download the one asset
// that installs on this machine, and fall back to the releases page otherwise.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { pickDownloadAsset } = loadTs('src/main/updater.ts');

const assets = [
  { name: 'Dont-Be-Michael-0.5.0-mac-arm64.dmg', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-mac-arm64.dmg' },
  { name: 'Dont-Be-Michael-0.5.0-mac-arm64.zip', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-mac-arm64.zip' },
  { name: 'Dont-Be-Michael-0.5.0-mac-x64.dmg', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-mac-x64.dmg' },
  { name: 'Dont-Be-Michael-0.5.0-win-x64-setup.exe', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-win-x64-setup.exe' },
  { name: 'Dont-Be-Michael-0.5.0-win-x64-portable.exe', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-win-x64-portable.exe' },
  { name: 'Dont-Be-Michael-0.5.0-linux-x86_64.AppImage', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-linux-x86_64.AppImage' },
  { name: 'latest-mac.yml', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/latest-mac.yml' }
];

test('picks the dmg for the running mac arch, not the zip', () => {
  assert.match(pickDownloadAsset(assets, 'darwin', 'arm64'), /mac-arm64\.dmg$/);
  assert.match(pickDownloadAsset(assets, 'darwin', 'x64'), /mac-x64\.dmg$/);
});
test('picks the installer on windows, never the portable', () => {
  assert.match(pickDownloadAsset(assets, 'win32', 'x64'), /win-x64-setup\.exe$/);
});
test('picks the AppImage on linux', () => {
  // isDebian is passed: the default reads this machine's os-release, which is
  // Ubuntu on the Linux CI job.
  assert.match(pickDownloadAsset(assets, 'linux', 'x64', false), /AppImage$/);
});
test('an x86_64 Linux package is never offered on an ARM Linux machine', () => {
  const withDeb = [...assets, { name: 'Dont-Be-Michael-0.5.0-linux-x86_64.deb', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-linux-x86_64.deb' }];
  assert.equal(pickDownloadAsset(withDeb, 'linux', 'arm64', true), null);
  assert.equal(pickDownloadAsset(withDeb, 'linux', 'arm64', false), null);
});
test('null when nothing matches, so the button falls back to the releases page', () => {
  assert.equal(pickDownloadAsset(assets, 'freebsd', 'x64'), null);
  assert.equal(pickDownloadAsset([], 'darwin', 'arm64'), null);
  assert.equal(pickDownloadAsset(undefined, 'darwin', 'arm64'), null);
});

test('a universal Mac dmg serves both chips when no per-arch dmg exists', () => {
  // Value: protects=Mac users are offered the release they can install; fails_when=only -mac-<arch>.dmg matches, so the shipped universal dmg is never picked; why_new=releases ship mac-universal.dmg (RELEASE.md); seam=none
  const universal = [{ name: 'Dont-Be-Michael-0.1.1-mac-universal.dmg', browser_download_url: 'https://github.com/x/y/releases/download/v0.1.1/Dont-Be-Michael-0.1.1-mac-universal.dmg' }];
  assert.match(pickDownloadAsset(universal, 'darwin', 'arm64'), /mac-universal\.dmg$/);
  assert.match(pickDownloadAsset(universal, 'darwin', 'x64'), /mac-universal\.dmg$/);
  assert.match(pickDownloadAsset([...assets, ...universal], 'darwin', 'arm64'), /mac-arm64\.dmg$/, 'a per-arch dmg still wins');
  assert.equal(pickDownloadAsset(universal, 'win32', 'x64'), null, 'a release without Windows offers Windows nothing (R8)');
});

test('on Debian/Ubuntu-family Linux, prefers the deb over the AppImage', () => {
  const withDeb = [...assets, { name: 'Dont-Be-Michael-0.5.0-linux-x86_64.deb', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-linux-x86_64.deb' }];
  assert.match(pickDownloadAsset(withDeb, 'linux', 'x64', true), /\.deb$/);
});
test('off Debian/Ubuntu-family Linux, still picks the AppImage even when a deb exists', () => {
  const withDeb = [...assets, { name: 'Dont-Be-Michael-0.5.0-linux-x86_64.deb', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-linux-x86_64.deb' }];
  assert.match(pickDownloadAsset(withDeb, 'linux', 'x64', false), /AppImage$/);
});
test('on Debian/Ubuntu-family Linux, a release with no deb is not offered, never as the AppImage', () => {
  // The AppImage does not start on Ubuntu 23.10 and later; null means the release is not offered here.
  assert.equal(pickDownloadAsset(assets, 'linux', 'x64', true), null);
});

test('with no answer passed in, the machine itself decides whether the deb is offered', (t) => {
  // Value: protects=the update button offers the .deb on Debian and Ubuntu and the AppImage on a machine with no /etc/os-release, with nobody passing the answer in; fails_when=the default stops reading /etc/os-release or reads it wrong, so Ubuntu is offered the AppImage that does not start there, or a Mac or Windows machine is offered a .deb; why_new=every deb row above passes isDebian by hand, so the real check never runs; seam=none, the machine's own /etc/os-release; no_claim=distros other than Debian and Ubuntu (skipped), Ubuntu derivatives that list only ubuntu in ID_LIKE
  const fs = require('node:fs');
  let osRelease = null;
  try { osRelease = fs.readFileSync('/etc/os-release', 'utf8'); } catch { /* a Mac or Windows */ }
  const withDeb = [...assets, { name: 'Dont-Be-Michael-0.5.0-linux-x86_64.deb', browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/Dont-Be-Michael-0.5.0-linux-x86_64.deb' }];
  const picked = pickDownloadAsset(withDeb, 'linux', 'x64');
  if (osRelease === null) {
    assert.match(picked, /AppImage$/, 'no os-release file: the AppImage, never the deb');
    return;
  }
  const id = (/^ID="?([^"\n]*)"?$/m.exec(osRelease) || [])[1];
  if (id !== 'ubuntu' && id !== 'debian') {
    t.skip(`this machine is ${id}, not Debian or Ubuntu`);
    return;
  }
  assert.match(picked, /\.deb$/, `${id} is offered the deb`);
});

test('the deb is offered on Debian, Ubuntu and Ubuntu based systems, and nowhere else', () => {
  // Value: protects=which Linux systems are offered the .deb, read from /etc/os-release; fails_when=a system that names only ubuntu (elementary OS, Zorin OS) gets the AppImage that does not start there, or Fedora or a VERSION_ID line is read as Debian; why_new=the row above reads only this machine's own file; seam=none, the shared parser updater.ts calls; no_claim=the exact os-release text of each named distribution (samples written from their documented ID and ID_LIKE)
  const { isDebianFamilyOsRelease } = loadTs('src/shared/updateState.ts');
  const rows = [
    ['ID=debian\nVERSION_ID="12"\n', true],
    ['ID=ubuntu\nID_LIKE=debian\n', true],
    ['ID=linuxmint\nID_LIKE="ubuntu debian"\n', true],
    ['ID=elementary\nID_LIKE=ubuntu\n', true],
    ['ID=zorin\nID_LIKE=ubuntu\n', true],
    ['ID=fedora\nVERSION_ID=40\n', false],
    ['ID=arch\n', false],
    ['ID=opensuse-tumbleweed\nID_LIKE="opensuse suse"\n', false],
    ['NAME="Not debian"\nID=fedora\n', false],
    ['ID="debian"\n', true],
    ["ID_LIKE='ubuntu debian'\nID=pop\n", true],
    ['ID=ubuntu\r\nVERSION_ID="24.04"\r\n', true],
    ['ID=ubuntu-core\n', false],
    ['ID=raspbian-like\nID_LIKE=not-debian\n', false],
    ['ID=x\nID_LIKE=debian-lite ubuntu-based\n', false],
    ['VERSION_ID=debian\nUBUNTU_CODENAME=noble\n', false],
    ['', false]
  ];
  for (const [text, want] of rows) assert.equal(isDebianFamilyOsRelease(text), want, JSON.stringify(text));
});
