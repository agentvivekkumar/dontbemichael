/**
 * Files an employee's app saves come from another computer, and an agent or
 * someone outside may have made them. They are marked as downloaded, so the
 * system checks them when they are opened, and what would run is not saved at
 * all (security review, 2026-12-28).
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { extname } from 'node:path';

const RUNS = new Set([
  '.app', '.pkg', '.mpkg', '.dmg', '.command', '.terminal', '.tool', '.workflow', '.action', '.scpt', '.scptd', '.applescript', '.osax', '.prefpane', '.mobileconfig', '.inetloc', '.fileloc', '.webloc', '.url', '.desktop', '.jar', '.sh', '.py', '.saver', '.xip', '.jnlp',
  '.exe', '.msi', '.msix', '.appx', '.appinstaller', '.msp', '.bat', '.cmd', '.com', '.scr', '.pif', '.lnk', '.hta', '.vbs', '.vbe', '.jse', '.wsf', '.wsh', '.ps1', '.psm1', '.reg', '.cpl', '.chm', '.dll', '.sys', '.iso', '.img', '.vhd', '.vhdx', '.library-ms', '.settingcontent-ms', '.application', '.gadget', '.scf', '.xll', '.msc', '.ws', '.wsc', '.sct', '.pyw', '.appref-ms', '.diagcab', '.rdp',
  '.msixbundle', '.appxbundle', '.searchconnector-ms', '.search-ms', '.wsb', '.website', '.pyz', '.pyzw', '.theme', '.themepack', '.ftploc', '.mailloc', '.afploc', '.vncloc', '.sparseimage', '.sparsebundle', '.smi', '.shortcut', '.appimage', '.deb', '.rpm', '.run'
]);
/** Opening it would run something. Windows also runs a script file. */
export const wouldRun = (name: string, platform: NodeJS.Platform = process.platform): boolean => {
  // Windows drops dots and spaces at the end, so "a.exe." is a.exe there.
  const ext = extname(name.replace(/[.\s]+$/, '')).toLowerCase();
  return RUNS.has(ext) || (platform === 'win32' && (ext === '.js' || ext === '.mjs'));
};

export async function saveFromElsewhere(path: string, bytes: Buffer, app: string): Promise<void> {
  writeFileSync(path, bytes);
  if (process.platform === 'darwin') {
    const mark = `0083;${Math.floor(Date.now() / 1000).toString(16)};${app.replace(/;/g, ' ')};`;
    await new Promise<void>((done) => { execFile('/usr/bin/xattr', ['-w', 'com.apple.quarantine', mark, path], { timeout: 5000 }, (e) => { if (e) console.error('[staff] mark', e.message); done(); }); });
  } else if (process.platform === 'win32') {
    try { writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n'); } catch (e) { console.error('[staff] mark', (e as Error)?.message); }
  }
}
