/** What the owner has in front of them for each decision, read before it is
 *  made (main/decisions.ts writes it down). */
import { basename } from 'node:path';
import type { HeldWrite } from '../shared/github';
import type { HeldCalendarChange } from '../shared/google';
import type { MailProposal } from '../shared/mailProposals';
import type { MemberAsk } from '../shared/memberAsks';
import type { ScheduledMission } from '../shared/missions';
import type { AreaHeld } from '../shared/areaCheck';
import { blankHeld } from '../shared/outgoingSecrets';
import type { OfficePeople } from '../shared/officePeople';
import type { ApprovedItem, DraftItem } from '../shared/ontology';
import type { PersonAskHeld } from '../shared/personAsk';
import type { ResearchKept } from '../shared/researchKept';
import { accessChanges, didOf, peopleChanges, type DecisionKind } from '../shared/decisions';
import type { DecisionChannel, Describe } from './decisions';

interface Card { id: string; title?: string; status?: string; description?: string; askedBy?: string; humanQA?: Array<{ q?: string; a?: string }> }
export interface DecisionSources {
  agentName: (id: string) => string;
  mail: (id: string) => MailProposal | undefined;
  github: () => HeldWrite[];
  calendar: () => HeldCalendarChange[];
  asks: () => MemberAsk[];
  research: () => ResearchKept[];
  areas: () => AreaHeld[];
  people: () => PersonAskHeld[];
  allowed: (personId: string) => Array<{ kind: string; ref: string; name: string }>;
  words: () => DraftItem[];
  rules: () => ApprovedItem[];
  cards: () => unknown[];
  missions: () => ScheduledMission[];
  org: () => OfficePeople;
  capabilities: () => Record<string, unknown>;
  connectorsOn: () => unknown;
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const lines = (...v: Array<string | false | null | undefined>): string => v.filter(Boolean).join('\n');
const cardOf = (list: unknown[], id: unknown): Card | undefined => (list as Card[]).find((x) => x?.id === id);
const find = <T extends { id: string }>(list: T[], id: unknown): T | undefined => list.find((x) => x.id === id);

export function describeDecisions(s: DecisionSources): Record<DecisionChannel, Describe> {
  const mail = (kind: DecisionKind): Describe => ([id, choice, edit, note]) => {
    const p = typeof id === 'string' ? s.mail(id) : undefined;
    if (!p) return null;
    const e = (edit && typeof edit === 'object' ? edit : {}) as { subject?: unknown; body?: unknown };
    const body = kind === 'whatsapp' ? text(edit) ?? text(e.body) : text(e.body);
    const changed = lines(text(e.subject) && e.subject !== p.subject && `Subject: ${e.subject as string}`, body && body !== p.body.trim() && body);
    return {
      // The record keeps what was decided, never a password, card, ID or code in it.
      kind, did: didOf(choice), about: blankHeld(p.subject) || p.toName || p.to,
      saw: blankHeld(lines(`From ${s.agentName(p.agentId)} to ${p.to}`, p.cc && `Cc: ${p.cc}`, p.subject && `Subject: ${p.subject}`, p.files?.items.length ? `Files: ${p.files.items.map((f) => f.name).join(', ')}` : '', '', p.body)),
      wrote: blankHeld(lines(changed, text(note)))
    };
  };
  const mission = (did: 'changed' | 'deleted'): Describe => ([arg]) => {
    const id = typeof arg === 'string' ? arg : (arg as { id?: string } | null)?.id;
    const show = (m?: ScheduledMission): string => (m ? JSON.stringify(m, null, 1) : '');
    const was = s.missions().find((m) => m.id === id);
    return () => {
      const now = did === 'deleted' ? undefined : s.missions().find((m) => m.id === id);
      return show(was) === show(now) ? null : { kind: 'schedule', did, about: (now ?? was)?.label ?? 'a schedule', saw: show(was), wrote: show(now) };
    };
  };
  const people: Describe = () => {
    const before = s.org();
    return () => { const c = peopleChanges(before, s.org(), s.agentName); return c.length ? { kind: 'people', did: 'changed', about: c[0], wrote: c.join('\n') } : null; };
  };
  const access: Describe = ([agentId]) => {
    if (typeof agentId !== 'string') return null;
    const before = s.capabilities()[agentId];
    return () => { const c = accessChanges(before, s.capabilities()[agentId]); return c.length ? { kind: 'access', did: 'changed', about: s.agentName(agentId), wrote: c.join('\n') } : null; };
  };
  const card = (did: 'closed' | 'moved'): Describe => ([id, a, b]) => {
    const c = cardOf(s.cards(), id);
    return c ? { kind: 'card', did, about: c.title ?? c.id, asked: c.askedBy, saw: lines(`It was: ${c.status ?? 'unknown'}`, c.description), wrote: lines(did === 'moved' && `Now: ${String(a)}`, text(did === 'moved' ? b : a)) } : null;
  };
  return {
    'mailProposals:decide': mail('email'),
    'whatsapp:decide': mail('whatsapp'),
    'githubHeld:decide': ([id, choice, note]) => {
      const h = find(s.github(), id);
      return h ? { kind: 'github', did: didOf(choice), about: `${s.agentName(h.agentId)}, ${h.repo}`, saw: lines(`${h.tool} on ${h.branch}`, h.files.length > 0 && `Files: ${h.files.join(', ')}`, h.says, JSON.stringify(h.input, null, 1)), wrote: text(note) } : null;
    },
    'calendarHeld:decide': ([id, choice, note]) => {
      const h = find(s.calendar(), id);
      return h ? { kind: 'calendar', did: didOf(choice), about: blankHeld(h.title), saw: lines(`${s.agentName(h.agentId)}, ${h.account}: ${h.kind}`, JSON.stringify(h.what, (_k, v: unknown) => (typeof v === 'string' ? blankHeld(v) : v), 1)), wrote: blankHeld(text(note) ?? '') || undefined } : null;
    },
    'memberAsks:decide': ([id, choice, note]) => {
      const a = find(s.asks(), id);
      return a ? { kind: 'command', did: didOf(choice), about: `${s.agentName(a.agentId)}: ${a.plain ?? a.says}`, saw: a.command, wrote: text(note) } : null;
    },
    'research:keptDecide': ([id, choice]) => {
      const k = find(s.research(), id);
      return k ? { kind: 'research', did: didOf(choice), about: k.subject || k.body, saw: k.body } : null;
    },
    'areas:decide': ([id, send]) => {
      const h = find(s.areas(), id);
      return h ? { kind: 'areas', did: send === true ? 'approved' : 'declined', about: `${h.fromName} to ${h.toNames.join(', ')}: ${h.subject}`, saw: lines(`For ${h.person}'s team${h.hidden ? `, from ${h.hidden}` : ''}`, h.files.length > 0 && `Files: ${h.files.join(', ')}`, h.note, '', h.body) } : null;
    },
    'personAsks:answer': ([id, choice, own]) => {
      const h = find(s.people(), id);
      return h ? {
        kind: 'ask', did: didOf(choice), asked: h.person, about: h.question,
        saw: lines(h.question, h.advice && `Michael: ${h.advice}`, h.agent && `For ${h.agent.name} to do`, h.answer && `Reply: ${h.answer}`, h.from.length > 0 && `Uses: ${h.from.map((f) => (f.area ? `${f.name} in ${f.area}` : f.name)).join(', ')}`),
        wrote: h.answer ? undefined : text(own)
      } : null;
    },
    'personAsks:disallow': ([personId, kind, ref]) => {
      if (typeof personId !== 'string') return null;
      const a = s.allowed(personId).find((x) => x.kind === kind && x.ref === ref);
      const name = s.org().people.find((p) => p.id === personId)?.name;
      return a ? { kind: 'standing', did: 'stopped', about: a.name, wrote: `${name ?? 'Someone'} no longer always has answers from ${a.kind === 'file' ? basename(a.ref) : a.name}` } : null;
    },
    'ontology:decide': ([id, action, , into, replaces]) => {
      const d = find(s.words(), id);
      const old = (Array.isArray(replaces) ? replaces as Array<{ id?: unknown } | null> : []).flatMap((x) => find(s.rules(), x?.id)?.text ?? []);
      return d ? { kind: 'word', did: didOf(action), about: d.name, saw: JSON.stringify(d, null, 1), wrote: lines(typeof action === 'string' && didOf(action) === 'decided' && action, text(into) && `Into: ${into as string}`, ...old.map((x) => `Retired: ${x}`)) } : null;
    },
    'ontology:cleanup': ([retire, keep]) => {
      const row = (did: string, v: unknown): string[] => (Array.isArray(v) ? v : []).flatMap((x: unknown) => {
        const d = find(s.words(), typeof x === 'string' ? x : (x as { id?: unknown } | null)?.id);
        return d ? [`${did}: ${d.text ?? d.name}`, `Newer: ${find(s.rules(), d.newer)?.text ?? 'gone'}`] : [];
      });
      const [gone, kept] = [row('Retired', retire), row('Kept', keep)];
      return gone.length || kept.length ? { kind: 'word', did: gone.length ? 'approved' : 'declined', about: 'Old rules to retire', saw: lines(...gone, ...kept) } : null;
    },
    'ontology:undo': () => ({ kind: 'word', did: 'changed', about: 'Took back the last dictionary decision' }),
    'hive:patchTask': ([id, patch, index]) => {
      const qa = (patch as { humanQA?: Card['humanQA'] } | null)?.humanQA?.[index as number];
      const c = cardOf(s.cards(), id);
      return qa && text(qa.a) ? { kind: 'question', did: 'answered', asked: c?.askedBy, about: c?.title ?? qa.q ?? '', saw: qa.q, wrote: qa.a } : null;
    },
    'hive:closeTask': card('closed'),
    'hive:moveTask': card('moved'),
    'mailStanding:revoke': ([id]) => ({ kind: 'standing', did: 'stopped', about: 'Sending without asking', wrote: text(id) }),
    'missions:upsert': mission('changed'),
    'missions:setEnabled': mission('changed'),
    'missions:delete': mission('deleted'),
    'agent:closedByOwner': ([id]) => (typeof id === 'string' ? { kind: 'team', did: 'closed', about: s.agentName(id) } : null),
    'agent:deleted': ([id]) => (typeof id === 'string' ? { kind: 'team', did: 'deleted', about: s.agentName(id) } : null),
    'people:keepMine': people, 'people:saveArea': people, 'people:moveArea': people, 'people:savePerson': people, 'people:removeArea': people, 'people:removePerson': people,
    'mail:setCapabilities': access, 'mail:setSendOnly': access, 'google:setCapability': access, 'whatsapp:setCapability': access,
    'integrations:setAccess': access, 'connectors:setGrant': access, 'github:setRepos': access, 'quickbooks:setAccess': access,
    'connectors:setOn': ([key]) => {
      const before = s.connectorsOn();
      return () => { const c = accessChanges(before, s.connectorsOn()); return c.length ? { kind: 'access', did: 'changed', about: String(key), wrote: c.join('\n') } : null; };
    }
  };
}
