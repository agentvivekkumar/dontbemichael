/**
 * The md-mail server entry for an Antigravity member (GHSA-79h5-wcf9-rg9p).
 *
 * agy reads its MCP servers from a file in the member's own folder, which a
 * teammate may share. So that file never holds the broker token: the token goes
 * in the app's private folder, shut to every member, and the entry names only
 * where it is. The server reads it when agy starts it, outside agy's sandbox.
 */
import { chmodSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { agyMailBrokerPath } from '../shared/agentPrivatePaths';

export function agyMailServer(harnessHome: string, agentId: string, broker: { url: string; token: string }, command: string, script: string): Record<string, unknown> {
  // The id names a folder in the app's private one, and is removed by the same rule.
  if (!/^[\w.-]+$/.test(agentId) || /^\.+$/.test(agentId)) throw new Error('not a member id');
  const file = agyMailBrokerPath(harnessHome, agentId);
  mkdirSync(dirname(file), { recursive: true });
  // A new file renamed over the old, so an old file's wider mode never carries the token.
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(broker), { mode: 0o600 });
  try { chmodSync(tmp, 0o600); } catch { /* Windows */ }
  renameSync(tmp, file);
  return { command, args: [script], env: { MD_BROKER_FILE: file } };
}
