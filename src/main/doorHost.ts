/**
 * Whether this computer may let other people into its office
 * (docs/designs/office-for-several-people.md, "What the office computer needs"). Areas
 * are kept apart by the sandbox around the agents' commands, and Claude Code
 * runs without one, saying nothing to the app, where it is missing. So nobody
 * is invited or let in there. Windows has none. On Linux it is bubblewrap with
 * socat, and either can be there without being able to run, so both are tried.
 */
import { execFile } from 'child_process';
import { existsSync } from 'fs';

export type CantHost = 'windows' | 'linux';

const BINS = ['/usr/bin', '/usr/local/bin', '/bin'];

/** One harmless command each: bubblewrap the way the sandbox starts an
 *  agent's. */
const TRY = {
  bwrap: ['--ro-bind', '/', '/', '--unshare-net', '--unshare-pid', '--dev', '/dev', '--proc', '/proc', 'true'],
  socat: ['-V']
};
function starts(tool: keyof typeof TRY, path: string): Promise<boolean> {
  return new Promise((done) => { execFile(path, TRY[tool], { timeout: 5000 }, (err) => done(!err)); });
}

export async function cantHost(o: {
  platform: NodeJS.Platform;
  exists?: (path: string) => boolean;
  starts?: (tool: 'bwrap' | 'socat', path: string) => Promise<boolean>;
}): Promise<CantHost | null> {
  if (o.platform === 'win32') return 'windows';
  if (o.platform !== 'linux') return null;
  const find = (name: string): string | undefined => BINS.map((dir) => `${dir}/${name}`).find(o.exists ?? existsSync);
  const bwrap = find('bwrap');
  const socat = find('socat');
  if (!bwrap || !socat) return 'linux';
  const run = o.starts ?? starts;
  return (await run('bwrap', bwrap)) && (await run('socat', socat)) ? null : 'linux';
}
