/**
 * Cancelling the quit warning must un-stick restart-to-install.
 *
 * The bug: `quitAndInstall()` reports nothing. It ASKS the app to quit, and with
 * agents running the app refuses and puts up the quit warning. The IPC handler
 * returned `{ ok: true }` at that moment, so every surface that had disabled its
 * button was told the restart had succeeded — and then the user cancelled, the
 * app carried on living, and the button sat on "restarting…" forever with
 * nothing left to resolve it.
 *
 * Since 2027-01-01 the installer starts as the last step of closing
 * (docs/designs/update-on-close.md; test/update-install-at-close.test.cjs runs it).
 *
 * The fix is a wiring one and lives across two files, which is exactly why it is
 * worth pinning: the handler waits for an outcome, and the cancel path is the
 * thing that supplies it. Delete either half and the bug returns silently, with
 * every unit test still green, because nothing pure is involved.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = (rel) => readFileSync(join(__dirname, '..', rel), 'utf8');

test('the restart handler waits for an outcome instead of assuming one', () => {
  const src = read('src/main/updater.ts');
  const handler = src.slice(src.indexOf("ipcMain.handle('update:restartAndInstall'"));
  const body = handler.slice(0, handler.indexOf('\n  });'));

  assert.ok(body.includes('await cancelled'),
    'the handler must await the cancellation signal: returning straight after '
    + 'asking is what told the renderer a refused quit had succeeded');
  assert.ok(!/return \{ ok: true \}/.test(body),
    'there is no success to report here: either the process dies, or the quit was called off');
  assert.ok(/export function abortPendingRestart\(\): void/.test(src),
    'the cancel path needs a way in');
});

test('cancelling the quit warning is wired to the restart handler', () => {
  const src = read('src/main/index.ts');
  assert.match(src, /import \{[^}]*\babortPendingRestart\b[^}]*\} from '\.\/updater';/, 'index.ts must import the abort');
  // Both ways out of a close: the quit warning, and closing time once it runs.
  for (const channel of ['app:cancelClose', 'app:cancelClosingTime']) {
    const handler = src.slice(src.indexOf(`ipcMain.handle('${channel}'`));
    assert.ok(handler.slice(0, handler.indexOf('});')).includes('abortPendingRestart()'),
      `${channel} knows a requested quit was called off; if it stops calling this, the restart button hangs`);
  }
});

test('the renderer restores its notice when the restart reports a cancel', () => {
  // Michael's update card on Ask me holds the restart now (owner, 2026-11-04).
  const src = read('src/renderer/src/components/UpdateCard.tsx');
  const fn = src.slice(src.indexOf('const restart = async'));
  const body = fn.slice(0, fn.indexOf('\n  };'));
  assert.ok(/if \(!res\.ok\) setRestarting\(false\);/.test(body) && /catch \{ setRestarting\(false\); \}/.test(body),
    'a cancelled or failed restart has to bring the card back, or there is no way '
    + 'to retry; the card shows whatever status main pushed meanwhile');
});

test('a re-entry guard refuses a duplicate restart instead of firing quitAndInstall twice', () => {
  const src = read('src/main/updater.ts');
  const handler = src.slice(src.indexOf("ipcMain.handle('update:restartAndInstall'"));
  const body = handler.slice(0, handler.indexOf('\n  });'));
  assert.ok(/if \(pendingRestart\) return/.test(body), 'a second restart while one is pending must be refused');
  assert.ok(!body.includes('quitAndInstall'),
    'the handler only asks the app to close: the installer is started once, as the last step '
    + '(installThenQuit), so a cancelled restart leaves nothing behind that wedges the next one (issue 732)');
});
