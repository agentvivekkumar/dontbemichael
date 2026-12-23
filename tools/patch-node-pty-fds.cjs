#!/usr/bin/env node
'use strict';
/**
 * macOS only: node-pty 1.1.0 leaves three descriptors open in the app for every
 * terminal it starts, for as long as the app runs. A Mac has 511 terminals;
 * once they are used up nothing can start ("posix_spawnp failed."): no team
 * member and no hidden check. The cleanup in pty_posix_spawn skips low_fds[0]
 * and never closes the child's side, and the watcher for a terminal's end keeps
 * its queue. The 1.2.0 betas fix all three; this is that fix, applied to the
 * source on every install before electron-rebuild compiles it (packaging
 * compiles the same source again for each chip).
 *
 * Remove it once a stable node-pty with the fix is installed: it changes only
 * the exact lines it knows, and test/pty-descriptors.test.cjs fails if the leak
 * is back.
 */
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

/** [what 1.1.0 has, what it should be]: each must stand in the source once. */
const FIXES = [
  [`  for (; count > 0; count--) {
    close(low_fds[count]);
  }
`, `  // PATCHED by tools/patch-node-pty-fds.cjs
  close(slave);
  for (size_t i = 0; i <= count && i < 3; i++) {
    close(low_fds[i]);
  }
`],
  [`      ret = HANDLE_EINTR(kevent(kq, NULL, 0, &event, 1, NULL));
      if (ret == 1) {
        if ((event.fflags & NOTE_EXIT) &&
            (event.ident == static_cast<uintptr_t>(pid))) {
          // The process is dead or dying. This won't block for long, if at
          // all.
          HANDLE_EINTR(waitpid(pid, &stat_loc, 0));
        }
      }
    }
`, `      ret = HANDLE_EINTR(kevent(kq, NULL, 0, &event, 1, NULL));
      if (ret == 1) {
        if ((event.fflags & NOTE_EXIT) &&
            (event.ident == static_cast<uintptr_t>(pid))) {
          // The process is dead or dying. This won't block for long, if at
          // all.
          HANDLE_EINTR(waitpid(pid, &stat_loc, 0));
        }
      }
    }
    close(kq);
`]
];

/** The source with the fixes, or the same text when it is not the one we know. */
function patched(source) {
  return FIXES.every(([was]) => source.split(was).length === 2)
    ? FIXES.reduce((text, [was, is]) => text.replace(was, is), source)
    : source;
}

module.exports = { patched };

if (require.main === module && process.platform === 'darwin') {
  const file = join(__dirname, '..', 'node_modules', 'node-pty', 'src', 'unix', 'pty.cc');
  if (existsSync(file)) {
    const before = readFileSync(file, 'utf8');
    const after = patched(before);
    if (after !== before) {
      writeFileSync(file, after, 'utf8');
      console.log('[patch-node-pty-fds] terminals are closed when they end');
    } else if (!(/close\(slave\)/.test(before) && /close\(kq\)/.test(before))) {
      console.warn('[patch-node-pty-fds] node-pty changed and may still leave terminals open: run test/pty-descriptors.test.cjs');
    }
  }
}
