/**
 * Pulse for someone who works in the office (docs/designs/office-for-several-people.md,
 * step 13): only the agents they may see, and never what anything costs. Built
 * from a list of what may go, so a figure added to Pulse later stays the
 * owner's until it is added here. Pure.
 */
import { keptSafe } from './pulseSafety';
import type { PulseView } from './pulseView';
import type { MemberMeasures, PulseSnapshot } from './teamPerformance';

const member = (m: MemberMeasures): MemberMeasures => ({
  agentId: m.agentId, counts: { email: m.counts.email, sent: m.counts.sent, task: m.counts.task, check: m.counts.check }, checksNothing: m.checksNothing,
  usd: 0, share: 0, perPiece: {}, costForWork: { kind: null, perPiece: null, usual: null, verdict: 'too-few', position: 0.5 },
  // What the agent asked the owner, and what happened while the owner was away, is the owner's.
  asks: 0, askWaitMs: null, awayShare: null,
  kept: { kept: m.kept.kept, decisions: m.kept.decisions, share: m.kept.share }, speedMs: m.speedMs, busyMs: m.busyMs, turns: m.turns, dayBusy: [...m.dayBusy]
});

function snapshotFor(s: PulseSnapshot, sees: (agentId: string) => boolean): PulseSnapshot {
  // Counted again from their own agents, and in an order that says nothing
  // about cost: the office's own list has the costliest first.
  const members = s.members.filter((m) => sees(m.agentId)).map(member).sort((a, b) => b.busyMs - a.busyMs || a.agentId.localeCompare(b.agentId));
  return {
    period: s.period, from: s.from, to: s.to, totalUsd: 0,
    outcomes: (['email', 'sent', 'task', 'check'] as const).map((kind) => {
      const by = members.map((m) => ({ agentId: m.agentId, count: m.counts[kind] })).filter((b) => b.count > 0).sort((a, b) => b.count - a.count);
      const looked = kind === 'check' ? members.reduce((n, m) => n + m.checksNothing, 0) : 0;
      const did = by.reduce((n, b) => n + b.count, 0);
      return { kind, total: did + looked, by, ...(kind === 'check' ? { sub: did } : {}) };
    }),
    members, yourTime: { asks: 0, medianWaitMs: null }, awayShare: null, running: null, gapDays: [...s.gapDays], michael: null
  };
}

export function pulseFor(v: PulseView, sees: (agentId: string) => boolean): PulseView {
  return {
    available: v.available, billing: 'account', collectingSince: v.collectingSince, liveSince: v.liveSince, snapshot: snapshotFor(v.snapshot, sees),
    advice: [], adviceFrom: null, saved: { state: 'none' }, headroom: null, applied: [], trend: {}, keptSafe: keptSafe([]),
    learning: { period: { added: { you: 0, job: 0, michael: 0 }, asks: 0, turns: 0, per100: null }, previous: null, notes: 0, procedures: 0, knows: {} },
    plan: null, compare: v.compare ? { snapshot: snapshotFor(v.compare.snapshot, sees), keptSafe: keptSafe([]) } : null, compareReady: v.compareReady, compareFrom: v.compareFrom
  };
}
