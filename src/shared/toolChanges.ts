/**
 * Changed tools reach a resumed conversation (owner, 2026-12-24).
 *
 * Claude Code keeps the copy of a tool a conversation first loaded until that
 * conversation is compacted, and loading the tool again returns the same old
 * copy (checked on 2.1.358). The app resumes every member's conversation, so
 * after an update a member goes on seeing the old tool. Seen live: Pam booked
 * four single events because her copy of the calendar tool, and her own note,
 * said it could not repeat. So a member that resumes gets one inbox note with
 * the changed tools as they are now.
 *
 * No electron / node imports: main calls it, tests load it directly.
 */

export const TOOLS_CHANGED_SUBJECT = 'Your tools changed';

export interface AppTool { name: string; description: string; inputSchema: unknown }

/** Tools that changed before the app kept a record of what each member has:
 *  a member that resumes with no record is told these. Never add to it. */
const CHANGED_BEFORE_RECORDS = new Set([
  'mcp__md-google__calendar_create_event',
  'mcp__md-google__calendar_update_event',
  'mcp__md-google__calendar_delete_event'
]);

/**
 * What to tell a member as it starts. `servers` is the app's own tool servers
 * it holds, by name; `seen` is each tool's words as recorded at its last
 * start, or undefined with no record. A fresh conversation loads every tool as
 * it is now, and so does a tool it never had, so neither is told. A tool it no
 * longer holds stays recorded: its conversation still has the old copy.
 */
export function toolsToTell(servers: Record<string, readonly AppTool[]>, seen: Record<string, string> | undefined, resumed: boolean, digest: (words: string) => string): { tell: AppTool[]; seen: Record<string, string> } {
  const tell: AppTool[] = [];
  const now: Record<string, string> = resumed ? { ...seen } : {};
  for (const [server, tools] of Object.entries(servers)) {
    for (const t of tools) {
      const name = `mcp__${server}__${t.name}`;
      const words = digest(JSON.stringify([t.description, t.inputSchema]));
      if (resumed && (seen ? seen[name] !== undefined && seen[name] !== words : CHANGED_BEFORE_RECORDS.has(name))) tell.push({ ...t, name });
      now[name] = words;
    }
  }
  return { tell, seen: now };
}

export function toolsChangedBody(tell: readonly AppTool[]): string {
  return [
    'An app update changed these tools of yours. The copy you see in this conversation may still be the old one, and loading the tool again does not refresh it. Go by the words below: every setting listed here works, even one your copy does not show.',
    '',
    ...tell.flatMap((t) => [`${t.name}: ${t.description}`, `Settings: ${JSON.stringify(t.inputSchema)}`, '']),
    'If a note of yours says one of these tools cannot do something it now can, correct the note. Do not reply to this message.'
  ].join('\n');
}
