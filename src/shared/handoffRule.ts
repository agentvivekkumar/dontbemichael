/**
 * Only Michael assigns work (owner, 2026-09-27: "yes never break this promise.
 * only michael should be the assigner. agent should feel free to check other
 * agents without michael for extra info to do their job. if they still cant
 * then they should tell michael to hand off").
 *
 * The router enforces it, so an agent that ignores its instructions still can't
 * hand a teammate a job: a `request` or `propose` from one team member to
 * another (or to everyone) is delivered to Michael instead, who decides who
 * does it. A `query` and its `inform` answer go straight through, because
 * asking for a fact does not move a job. `done` and `inform` are terminal and
 * pass as well. Nothing here touches messages from Michael, the owner, the
 * scheduler or the app.
 *
 * No electron or node imports: hive.ts calls it, tests load it directly.
 */

export const ASSIGNING_ACTS: ReadonlySet<string> = new Set(['request', 'propose']);

interface RosterEntry { name?: string; isGod?: boolean; isAssistant?: boolean }

/** True when `from` is handing `to` a job and only Michael may do that. */
export function isPeerAssignment(
  msg: { from: string; to: string; act: string },
  agents: Record<string, RosterEntry | undefined>,
  godId: string,
  resolvedTo: string
): boolean {
  if (!ASSIGNING_ACTS.has(msg.act)) return false;
  const sender = agents[msg.from];
  if (!sender || sender.isGod || msg.from === godId) return false;
  if (msg.to === 'broadcast') return true;
  if (resolvedTo === godId || resolvedTo === msg.from) return false;
  const target = agents[resolvedTo];
  return !!target && !target.isGod;
}

/** The message as Michael receives it: who asked whom, and his choice. */
export function rerouteToMichael<M extends { from: string; to: string; subject: string; body: string; first_to?: string[] }>(
  msg: M,
  agents: Record<string, RosterEntry | undefined>,
  godId: string
): M {
  const name = (id: string) => agents[id]?.name?.trim() || id;
  const asker = name(msg.from);
  const target = msg.to === 'broadcast' ? 'the whole team' : name(msg.to);
  return {
    ...msg,
    to: godId,
    first_to: [msg.to],
    subject: `[handoff: ${asker} asked ${target}] ${msg.subject}`.slice(0, 200),
    body: `${asker} asked ${target} to do this. Only you assign work: hand it to the right teammate, or answer ${asker} yourself.\n\n${msg.body}`
  };
}

/** The hop count the app gives a message an agent sent (HIVE.md section 4);
 *  a number the agent wrote is never used. A reply is one more than the
 *  message it answers, so a chain of replies between agents reaches the loop
 *  guard. A message that answers nothing starts a new chain at 0, and one
 *  answering a message the app no longer remembers (sent before this run)
 *  counts that message as 0. Michael's answers to the owner stay at 0: the
 *  owner is not an agent, so that chain cannot loop, and the guard must never
 *  drop an answer the owner is waiting for. */
export function replyHops(inReplyTo: unknown, parentHops: number | undefined, toOwner: boolean): number {
  if (toOwner || typeof inReplyTo !== 'string' || !inReplyTo) return 0;
  return (parentHops ?? 0) + 1;
}

/** The note Michael gets when the loop guard drops a runaway message, so a
 *  ping pong is never silent. It carries the message's own words: the reply
 *  that met the cap can be the finished work itself, and nobody else has it
 *  (issue 870). `to` is the roster id it was for. */
export function hopDropNotice(
  msg: { from: string; to: string; subject: string; hops: number; body: string },
  agents: Record<string, RosterEntry | undefined>
): { subject: string; body: string } {
  const from = agentName(msg.from, agents);
  const to = agentName(msg.to, agents);
  const what = agents[msg.from]?.isGod
    ? `Your message to ${to} was reply number ${msg.hops} in one thread, so the app stopped it and ${to} did not get it. If it still matters, settle it once in a new message, not as a reply in that thread.`
    : `A message from ${from} to ${agents[msg.to]?.isGod ? 'you' : to} was reply number ${msg.hops} in one thread, so the app stopped it. ${from} was told not to send it again. Decide what happens next and tell them once, in a new message.`;
  return {
    subject: `Dropped a message going in circles: ${msg.subject}`.slice(0, 200),
    body: `${what}\n\nSubject: ${msg.subject}\n\n${msg.body}`
  };
}

/** Said in Michael's note when the stopped message had a file with it. */
export const FILE_STAYED = 'A file came with this message. It was not handed over: the sender still has it, so ask them for it if it is needed.';

/** The note the sender gets for the same drop: its file is archived as sent,
 *  so without this it believes the message arrived, and tries again (issue
 *  870). Not for Michael, whose own note says it. */
export function hopDropSenderNote(
  msg: { to: string; subject: string; hops: number },
  agents: Record<string, RosterEntry | undefined>,
  michael: string
): { subject: string; body: string } {
  const toMichael = !!agents[msg.to]?.isGod;
  const to = agentName(msg.to, agents);
  return {
    subject: `Message not delivered: ${msg.subject}`.slice(0, 200),
    body: `Your message to ${to} was reply number ${msg.hops} in one thread, so the app stopped it, with any file it carried. ${toMichael ? `${michael} has its words in a note from the app` : `${to} did not get it; ${michael} has its words`} and decides what happens next. Do not send it again. Go on with your other work.`
  };
}

function agentName(id: string, agents: Record<string, RosterEntry | undefined>): string {
  return id === 'broadcast' ? 'the whole team' : agents[id]?.name?.trim() || id;
}
