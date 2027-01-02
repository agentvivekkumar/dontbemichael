/**
 * Do Codex's walls hold on this computer? Asked by trying one: a command reads
 * a file it may read, then one it may not. Codex's own word is not enough: it
 * called Windows ready on computers whose wall was missing (2027-01-01).
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { codexProfile } from '../shared/codexPolicy';

const NAME = 'wall-check';
const places = (home: string) => ({ root: join(home, NAME), open: join(home, NAME, 'open'), shut: join(home, NAME, 'shut') });

/** The check's own profile, in the server's settings: a command outside any
 *  conversation can only name one from there. */
export function wallCheckConfig(home: string, platform: NodeJS.Platform): string[] {
  const at = places(home);
  const p = codexProfile({ write: [at.open], read: [], deny: [at.shut], keep: [] }, platform !== 'linux');
  return [
    `[permissions.${NAME}.filesystem]`,
    // JSON's way of writing a string is TOML's too.
    ...Object.entries(p.filesystem).map(([k, v]) => `${JSON.stringify(k)} = ${JSON.stringify(v)}`), '',
    `[permissions.${NAME}.network]`, `enabled = ${p.network.enabled}`, ''
  ];
}

export type CodexWallResult = { result: 'hold' | 'leak' | 'stopped'; detail?: string };

/** `hold`: the walls work. `leak`: a blocked file was read. `stopped`: no
 *  command runs at all, which is what a Windows without the wall does. */
export async function checkCodexWalls(server: { call: (method: string, params: unknown, ms?: number) => Promise<unknown> }, home: string, platform: NodeJS.Platform = process.platform): Promise<CodexWallResult> {
  const at = places(home);
  const open = randomBytes(12).toString('hex'), shut = randomBytes(12).toString('hex');
  try {
    for (const d of [at.open, at.shut]) mkdirSync(d, { recursive: true });
    writeFileSync(join(at.open, 'open.txt'), open);
    writeFileSync(join(at.shut, 'shut.txt'), shut);
    const read = async (file: string): Promise<{ said: string; code: number }> => {
      const command = platform === 'win32'
        ? [join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), '/d', '/c', 'type', file]
        : ['/bin/cat', file];
      const r = await server.call('command/exec', { command, cwd: at.open, permissionProfile: NAME, timeoutMs: 30_000 }, 45_000) as { exitCode?: unknown; stdout?: unknown; stderr?: unknown };
      return { said: `${r?.stdout ?? ''}${r?.stderr ?? ''}`, code: typeof r?.exitCode === 'number' ? r.exitCode : -1 };
    };
    // Names with no folder's path in them, so no space in one needs quoting.
    const first = await read('open.txt');
    if (!first.said.includes(open)) return { result: 'stopped', detail: first.said.trim().slice(0, 300) || `ended with ${first.code}` };
    const second = await read(platform === 'win32' ? '..\\shut\\shut.txt' : '../shut/shut.txt');
    return second.said.includes(shut) ? { result: 'leak' } : { result: 'hold' };
  } catch (e) {
    return { result: 'stopped', detail: e instanceof Error ? e.message.slice(0, 300) : String(e) };
  } finally {
    try { rmSync(at.root, { recursive: true, force: true }); } catch { /* made again next time */ }
  }
}
