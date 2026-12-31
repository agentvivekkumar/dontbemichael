/**
 * Whether this computer may let other people into its office
 * (docs/designs/office-for-several-people.md, "What the office computer needs"). Areas
 * are kept apart by the sandbox around the agents' commands, and Claude Code
 * runs without one, saying nothing to the app, where it is missing. So nobody
 * is invited there. Windows has none. On Linux it is bubblewrap with socat,
 * and some systems have bubblewrap but don't let it start, so it is tried.
 */
import { execFile } from 'child_process';
import { existsSync } from 'fs';

export type CantHost = 'windows' | 'linux';

const BINS = ['/usr/bin', '/usr/local/bin', '/bin'];

/** Starts one harmless command the way the sandbox starts an agent's. */
function starts(bwrap: string): Promise<boolean> {
  return new Promise((done) => {
    execFile(bwrap, ['--ro-bind', '/', '/', '--unshare-net', '--unshare-pid', '--dev', '/dev', '--proc', '/proc', 'true'], { timeout: 5000 }, (err) => done(!err));
  });
}

export async function cantHost(o: {
  platform: NodeJS.Platform;
  exists?: (path: string) => boolean;
  starts?: (bwrap: string) => Promise<boolean>;
}): Promise<CantHost | null> {
  if (o.platform === 'win32') return 'windows';
  if (o.platform !== 'linux') return null;
  const find = (name: string): string | undefined => BINS.map((dir) => `${dir}/${name}`).find(o.exists ?? existsSync);
  const bwrap = find('bwrap');
  if (!bwrap || !find('socat')) return 'linux';
  return (await (o.starts ?? starts)(bwrap)) ? null : 'linux';
}
