/**
 * How to open a terminal window at a folder, per platform
 * (docs/designs/windows-11-installer.md, item 3). Tried in order: a launcher
 * that is missing (spawn ENOENT) falls through to the next.
 *
 * Windows: Windows Terminal (`wt.exe -d <cwd>`), else a cmd window started in
 * the folder. cmd parses its own command line, so the second form is passed
 * verbatim (`windowsVerbatimArguments`); Node's usual quoting would mangle the
 * empty window title `""` and a quoted folder path with spaces. A path holding a
 * quote or a control character is refused before either runs: Windows forbids
 * those in folder names, and verbatim arguments must never carry them. On
 * Windows a path holding ';', '%', '^' or '!' is refused too (see below).
 *
 * Linux: the desktop's terminals, each given the folder the way that one
 * spells it (`--working-directory=`, `--workdir`, `--directory`), then plain
 * xterm running a shell that cd's first. Every entry is arguments-only, never
 * a command line, so a folder name is only ever a string. They are marked
 * `detached` because most desktops hand the window to an already running
 * terminal server and exit: the caller then answers on spawn instead of
 * waiting for a terminal that will stay open all session.
 */
import type { ProcessLaunch } from './pty';

/** The desktop terminals we know how to start at a folder, most likely first.
 *  `x-terminal-emulator` is Debian/Ubuntu's alternatives symlink, so on those
 *  systems it covers whatever terminal the machine actually ships. xterm is
 *  the last resort: it has no working-directory flag, so its shell cd's. */
function linuxTerminals(cwd: string): ProcessLaunch[] {
  const shellCd = ['-e', 'sh', '-c', 'cd "$1" && exec "${SHELL:-/bin/sh}"', 'sh', cwd];
  return [
    { file: 'x-terminal-emulator', args: [`--working-directory=${cwd}`], detached: true },
    { file: 'gnome-terminal', args: [`--working-directory=${cwd}`], detached: true },
    { file: 'konsole', args: ['--workdir', cwd], detached: true },
    { file: 'xfce4-terminal', args: [`--working-directory=${cwd}`], detached: true },
    { file: 'mate-terminal', args: [`--working-directory=${cwd}`], detached: true },
    { file: 'tilix', args: [`--working-directory=${cwd}`], detached: true },
    { file: 'kitty', args: ['--directory', cwd], detached: true },
    { file: 'alacritty', args: ['--working-directory', cwd], detached: true },
    { file: 'xterm', args: shellCd, detached: true }
  ];
}

export function terminalLaunches(platform: NodeJS.Platform, cwd: string, comSpec = 'cmd.exe'): ProcessLaunch[] | { error: string } {
  if (!cwd || /["\u0000-\u001f]/.test(cwd)) return { error: 'invalid cwd' };
  // Windows Terminal splits its command line at ';' into separate commands, cmd
  // expands %VAR% even inside quotes, and ^ and ! are its escape and delayed
  // expansion characters, so a folder name holding one could change what runs.
  if (platform === 'win32' && /[;%^!]/.test(cwd)) return { error: 'invalid cwd' };
  if (platform === 'darwin') return [{ file: 'open', args: ['-a', 'Terminal', cwd] }];
  if (platform === 'win32') {
    return [
      { file: 'wt.exe', args: ['-d', cwd] },
      { file: comSpec, args: [`/c start "" /D "${cwd}" cmd`], windowsVerbatimArguments: true }
    ];
  }
  if (platform === 'linux') return linuxTerminals(cwd);
  return { error: 'Opening a terminal at a folder is not supported on this system yet.' };
}
