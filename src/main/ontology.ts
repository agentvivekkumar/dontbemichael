/**
 * The business dictionary's one writer (docs/designs/office-ontology.md). The
 * record lives in the app's private folder, out of every member's reach, and
 * only this class writes it. Members and Michael reach it through the hive
 * route `ontology`; the owner through the ontology card and the dictionary in
 * Settings. Nothing enters the approved dictionary without the owner.
 *
 *   member ─(add | refine | change | retire, quote, ref)─► handle()
 *     ├─ source: an owner message the app kept as reaching the sender, Michael, or the member
 *     ├─ gates (section 13): a need named; quiet until a second piece of work shows it
 *     ├─ matched on name, aliases or words: refine an open draft, never a second one
 *     ├─ a rule a foundation question asks for goes to Company foundations instead
 *     ├─ a new candidate ─► Michael raises its card (three a day one by one, then one daily list)
 *     └─ approved stays in force; a member's different words become a change card (B4)
 *   Michael ─(plain)─► short lines: on a draft for its card, on an approved entry for the owner's one check
 *   owner ─► decide() | ownerAdd/Edit/Retire/Merge ─► approved ─► publish the read only copy
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { privateRoot } from '../shared/agentPrivatePaths';
import { writeFileAtomic } from './atomicFile';
import { FOUNDATION_QUESTIONS, FOUNDATION_TERMS, isFoundationId, type FoundationId } from '../shared/foundations';
import {
  ALIASES_MAX, DEFINITION_MAX, NAME_MAX, NEED_MAX, ONTOLOGY_SINGLE_PER_DAY, WHY_MAX, ONTOLOGY_TAG, ONTOLOGY_TITLE, QUOTE_MAX, RULE_MAX, SEED_TYPES,
  cleanOntology, emptyOntology, isOntologyDoc, itemKey, itemLine, keyOf, line, localDay, ontologyContext, renderOntology, sameContent, termNamed,
  type ApprovedItem, type DraftItem, type DraftOp, type OntologyEvidence, type OntologyFields, type OntologyKind, type OntologyRecord, type OntologySource, type OntologyView, type PastItem
} from '../shared/ontology';
import { PLAIN_FIELDS, cleanPlain, readPlain, unwritten, type EntryPlain } from '../shared/ontologyPlain';

export interface OntologyDeps {
  /** The office's data folder; null while no office is open. */
  home: () => string | null;
  now?: () => number;
  /** Publish the copy into company knowledge, replacing the old one; returns its id. */
  publish?: (text: string, oldId: string | undefined) => string | undefined;
  exists?: (docId: string) => boolean;
  nameOf?: (id: string) => string;
  godId?: () => string | null;
  /** Whether a message with this id came from the owner and reached this agent. */
  ownerSaid?: (messageId: string, recipient: string) => boolean;
  /** An app message to Michael, sent as `ontology`. */
  tell?: (to: string, subject: string, body: string) => void;
  /** Whether a note to Michael can be delivered now (the hive is running). */
  canTell?: () => boolean;
  /** The team members (not Michael, not Research), for the first fill. */
  members?: () => string[];
  /** Distinct days since then on which the office got work done. */
  daysWorked?: (sinceMs: number) => number;
  changed?: () => void;
  publishDelayMs?: number;
}

/** What a member sends to `ontology`, as `"ontology": {...}`. */
export interface OntologyPayload {
  op?: unknown;
  kind?: unknown;
  name?: unknown;
  definition?: unknown;
  aliases?: unknown;
  type?: unknown;
  foundation?: unknown;
  subject?: unknown;
  verb?: unknown;
  object?: unknown;
  many?: unknown;
  text?: unknown;
  appliesTo?: unknown;
  /** refine, change, retire: the draft or approved item, by id or name. */
  target?: unknown;
  quote?: unknown;
  ref?: unknown;
  /** Gate 2: the recurring task, decision, rule or question that needs it. */
  need?: unknown;
  /** plain: short lines for entries already here, each with its "id". */
  entries?: unknown;
}

/** What the owner may set when approving with edits or editing in Settings. */
export interface OwnerFields {
  name?: unknown;
  definition?: unknown;
  aliases?: unknown;
  type?: unknown;
  verb?: unknown;
  many?: unknown;
  text?: unknown;
  /** Reject: the owner's reason, shown to the team as an example. */
  why?: unknown;
  /** Its short lines; null takes them away. */
  plain?: unknown;
}

export type DecideAction = 'approve' | 'reject' | 'merge';
export type OntologyError = 'no-office' | 'unknown' | 'invalid' | 'gone';

const questionText = (id: string): string | undefined => (isFoundationId(id) ? FOUNDATION_QUESTIONS[id].text : undefined);
const OWNER_REF = 'owner:dictionary';

/** Bumped when the team must be asked again: 2, offices the first ask left
 *  empty; 3, members with no entry on record (2026-12-25: on the first ask nine
 *  of ten guessed the format, and the app dropped what they sent). */
const FIRST_FILL_ROUND = 3;

/** The first ask comes as the office opens, before there is work to learn from.
 *  After this many days of real work since the last ask (about two weeks), an
 *  office with fewer entries than this has its team asked once more. */
const WORKED_DAYS = 10;
const WORKED_MAX_ENTRIES = 5;

/** Relationships are asked about once, with this many approved terms to relate,
 *  and once the owner has stopped approving terms for this long, so the team
 *  sees the whole list. */
const RELATIONS_MIN_TERMS = 5;
const RELATIONS_SETTLE_MS = 30 * 60_000;
/** A draft with one piece of work behind it waits this long for a second to
 *  come by itself before its sender is asked to look for one, and one message
 *  asks about this many at most. */
const SECOND_WAIT_MS = 24 * 60 * 60_000;
const SECOND_PER_MESSAGE = 15;
/** Approved entries with no short lines (every office from before 2026-12-25,
 *  and the ones the owner adds or rewords): Michael is asked once the owner has
 *  stopped approving for this long, this many at a time, the next lot once
 *  those came or this long passed. An entry is asked about again a day later,
 *  three times at most. */
const PLAIN_SETTLE_MS = 5 * 60_000;
const PLAIN_PER_MESSAGE = 25;
const PLAIN_NEXT_MS = 60 * 60_000;
const PLAIN_AGAIN_MS = 24 * 60 * 60_000;
const PLAIN_ASKS_MAX = 3;
/** A relationship's joining words. */
const VERB_MAX = 40;

/** A message to `ontology` the app can't read as one entry gets the format back. */
const ENTRY_FORMAT = 'Nothing saved: the app found no entry it can read in your message. Send one message per entry, each with its own "ontology" field, exactly like this: {"to": "ontology", "act": "inform", "subject": "one line", "body": "one line", "ontology": {"op": "add", "kind": "term", "name": "<the word>", "definition": "<what it means here, one sentence>", "type": "<its type>", "need": "<the task, decision, rule or question that needs it>", "quote": "<the words that showed it, under 200 characters>", "ref": "<message id, card id, file path or document id>"}}. A rule has "kind": "rule" and "text" in place of "name" and "definition". If that message held terms or rules, they are lost until you send them again: take them from your copy and send those that pass the five checks in your instructions. If it held none, such as a thank you, do nothing; no reply is needed.';
/** Where a member finds how to send an entry, in what Michael is asked to pass on. */
const WHERE = 'the five checks (a value goes to the foundations; a kind of thing, not one particular message or step or a screen of this app; a named need; ours, not generic; seen in the work) and the message format are in the paragraph of their instructions that starts "Business dictionary:", and PROTOCOL.md shows the format under "Messages the app answers"';
/** How often a day one member gets it, so two sides never answer each other all day. */
const FORMAT_PER_DAY = 3;

/** How Michael sends short lines, for new cards and for entries that lack them. */
const plainAsk = (first: string): string => `${first} Send "ontology" one message with "to": "ontology", "act": "inform", a one line "subject" and "body", and "ontology": {"op": "plain", "entries": [{"id": "<its id>", "short": "<...>", "topic": "<...>", "stance": "<...>", "when": "<...>", "then": "<...>"}]}, with every entry in it. What each one is: ${PLAIN_FIELDS} The app answers only when one could not be kept.`;

/** What an entry says to the team, to tell a new wording from new short lines. */
const wordsOf = (i: OntologyFields): string => JSON.stringify([i.name, i.definition ?? '', i.aliases ?? [], i.type ?? '', i.text ?? '', i.verb ?? '', !!i.many]);

/** An entry without its short lines or any ask for them. */
function withoutPlain(i: ApprovedItem): ApprovedItem {
  const { plain: _p, plainDraft: _d, plainAskedAt: _a, plainAsks: _n, ...rest } = i;
  return rest;
}

export class Ontology {
  private cache: { home: string; rec: OntologyRecord } | null = null;
  /** Set while the file could not be read and no copy of it was kept: nothing
   *  is written over it until a read works again (ship review). */
  private unreadable = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private formatSent = new Map<string, { day: string; count: number }>();

  constructor(private readonly d: OntologyDeps) {}

  private now(): number { return this.d.now ? this.d.now() : Date.now(); }
  private iso(): string { return new Date(this.now()).toISOString(); }
  private newId(prefix: string): string { return `${prefix}${this.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }
  private nameOf(id: string): string { return id === 'owner' ? 'the owner' : this.d.nameOf ? this.d.nameOf(id) : id; }
  private godId(): string { return this.d.godId?.() ?? 'god'; }
  private isMichael(id: string): boolean { return id === this.godId() || id === 'god'; }
  private michaelName(): string { return this.nameOf(this.godId()); }

  file(): string | null {
    const home = this.d.home();
    return home ? join(privateRoot(home), 'ontology.json') : null;
  }

  read(): OntologyRecord {
    const home = this.d.home();
    if (!home) return emptyOntology();
    if (this.cache?.home === home) { this.unreadable = false; return this.cache.rec; }
    const file = this.file()!;
    let rec = emptyOntology();
    let text: string | null = null;
    try { if (existsSync(file)) text = readFileSync(file, 'utf8'); } catch (e) {
      // A file that cannot be read now (locked, a disk hiccup) is never written
      // over: nothing is cached, so the next read tries again (ship review).
      console.error('[ontology] ontology.json could not be read; nothing is saved until it can be', e);
      this.unreadable = true;
      return rec;
    }
    if (text !== null) {
      try {
        const raw: unknown = JSON.parse(text);
        // JSON that is not a dictionary record is as broken as bad JSON (ship review).
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not a dictionary record');
        rec = cleanOntology(raw);
      } catch {
        // Kept beside it first, so the approved items it held can be put back;
        // without that copy, nothing is written over it.
        try {
          copyFileSync(file, `${file}.broken-${this.iso().replace(/[:.]/g, '-')}`);
          console.error('[ontology] ontology.json could not be read; kept a copy beside it and started empty');
        } catch (e) {
          console.error('[ontology] ontology.json could not be read or copied; nothing is saved until it can be', e);
          this.unreadable = true;
          return rec;
        }
      }
    }
    this.unreadable = false;
    this.cache = { home, rec };
    return rec;
  }

  /** True while this office's file cannot be read: nothing is saved, told or
   *  published, and every caller says so instead of reporting success. */
  private unreadableNow(): boolean { this.read(); return this.unreadable; }

  private save(rec: OntologyRecord): void {
    const file = this.file();
    if (!file) return;
    if (this.unreadable) { console.error('[ontology] not saved: ontology.json could not be read'); return; }
    mkdirSync(dirname(file), { recursive: true });
    writeFileAtomic(file, JSON.stringify(rec, null, 2));
    this.cache = { home: this.d.home()!, rec };
    try { this.d.changed?.(); } catch { /* the view refreshes on its next read */ }
  }

  /** The copy agents read. */
  document(): string { return renderOntology(this.read(), questionText); }

  /** What every agent carries beside its foundations, or null. */
  context(): string | null { return ontologyContext(this.read(), questionText); }

  view(): OntologyView | null {
    const r = this.read();
    // Not readable now: no view, so a card waits instead of reading every
    // candidate as decided elsewhere (ship review, final round).
    if (this.unreadable) return null;
    // A quiet draft does not ask for the owner (gate 4); the Dictionary lists it
    // apart. One the owner already turned down stays out until it is raised.
    const turnedDown = new Set(r.rejected.map((x) => x.key));
    return {
      approved: r.approved, history: r.history, unmarked: r.unmarked ?? [],
      drafts: r.drafts.filter((d) => !d.quiet),
      once: r.drafts.filter((d) => d.quiet && !(d.op === 'add' && turnedDown.has(itemKey(d))))
    };
  }

  /** At launch: the file made, the copy published when it changed, and the
   *  first fill asked once it can be. */
  seed(): void {
    const file = this.file();
    if (!file) return;
    if (!existsSync(file)) this.save(this.read());
    if (this.unreadableNow()) return;
    const rec = this.read();
    const gone = !!rec.publishedId && !!this.d.exists && !this.d.exists(rec.publishedId);
    if (rec.approved.length && (rec.publishedText !== this.document() || !rec.publishedId || gone)) this.publishSoon(0);
    this.tick();
  }

  /** The fleet beat: yesterday's held candidates go to Michael as one list,
   *  the first fill goes out once the hive runs, and once more after days of
   *  real work when the dictionary is still nearly empty, each stuck draft's sender is
   *  asked once for a second piece of work, the one ask about relationships
   *  goes out once there are terms to relate, and Michael writes the short
   *  lines that approved entries lack. */
  tick(): void {
    if (!this.file() || (this.d.canTell && !this.d.canTell()) || this.unreadableNow()) return;
    this.flushHeld();
    this.firstFill();
    this.askAfterWork();
    this.askSecond();
    this.askRelations();
    this.askPlain();
  }

  // ─── Members and Michael ─────────────────────────────────────────────────

  /** A message to `ontology`. Returns the reply for the sender; null only for
   *  one more message without an entry, once the format went out enough today. */
  handle(from: string, payload: unknown): string | null {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return this.formatFor(from);
    if (!this.file()) return 'The business dictionary is not open. Try again later.';
    if (this.unreadableNow()) return 'Nothing saved: the business dictionary could not be read just now. Send it again later.';
    const p = payload as OntologyPayload;
    const op = typeof p.op === 'string' ? p.op : 'add';
    if (!['add', 'refine', 'change', 'retire', 'plain'].includes(op)) return `Nothing saved: "op" is one of add, refine, change, retire or plain.`;
    if (op === 'plain') return this.isMichael(from) ? this.takePlain(p) : 'Nothing saved: short lines are written by the manager only.';
    const quote = line(p.quote, QUOTE_MAX);
    const ref = line(p.ref, 200);
    if (!quote || !ref) return 'Nothing saved: every item needs "quote" (the words that showed it, under 200 characters) and "ref" (the message id, card id, file path or company knowledge document id it came from).';
    const ev: OntologyEvidence = { by: from, source: this.sourceOf(from, ref), ref, quote, at: this.iso() };
    if (op === 'refine') return this.refine(p, ev);
    // Gate 2 (section 13): the owner's own words are need enough; anyone else names it.
    const need = line(p.need, NEED_MAX) || (ev.source === 'owner' ? 'The owner said so.' : '');
    if (!need) return 'Not saved: name the need first. Send "need": the recurring task, decision, rule or question in this office that you or a teammate would get wrong without this. If you cannot name one, it does not belong in the business dictionary.';
    if (op === 'change' || op === 'retire') return this.changeApproved(op, p, ev, need);
    return this.add(p, ev, need);
  }

  /** Short lines for entries already here: on a draft its card shows them, on
   *  an approved entry they wait for the owner's one check. Never over lines
   *  the owner approved. Null when all were kept: nothing to answer. */
  private takePlain(p: OntologyPayload): string | null {
    const rec = this.read();
    const rows = (Array.isArray(p.entries) ? p.entries : []).map((e) => (e && typeof e === 'object' ? e : {}) as Record<string, unknown>);
    if (!rows.length) return 'Nothing saved: "op": "plain" needs "entries", a list with one object per entry, each with its "id" and its short lines.';
    const wrong: string[] = [];
    const kept = new Map<string, EntryPlain>();
    for (const e of rows) {
      const id = line(e.id, 60);
      const item = rec.drafts.find((d) => d.id === id) ?? rec.approved.find((i) => i.id === id);
      if (!item) { wrong.push(`${id || 'an entry with no "id"'}: no such entry`); continue; }
      if ('approvedAt' in item && item.plain) { wrong.push(`${id}: the owner already approved its short lines`); continue; }
      const got = readPlain(item.kind, e.plain && typeof e.plain === 'object' ? e.plain : e);
      if ('problem' in got) wrong.push(`${id}: ${got.problem}`); else kept.set(id, got.plain);
    }
    if (kept.size) {
      this.save({
        ...rec,
        drafts: rec.drafts.map((d) => (kept.has(d.id) ? { ...d, plain: kept.get(d.id) } : d)),
        approved: rec.approved.map((i) => (kept.has(i.id) ? { ...i, plainDraft: kept.get(i.id) } : i))
      });
    }
    return wrong.length ? `Short lines saved for ${kept.size} of ${rows.length}. Send these again with the fix: ${wrong.join('; ')}.` : null;
  }

  private formatFor(from: string): string | null {
    const day = localDay(this.now());
    const last = this.formatSent.get(from);
    const count = last?.day === day ? last.count : 0;
    if (count >= FORMAT_PER_DAY) return null;
    this.formatSent.set(from, { day, count: count + 1 });
    return ENTRY_FORMAT;
  }

  /** The owner's words only when the app's own list shows that owner message
   *  reaching the sender; otherwise Michael or the member. */
  private sourceOf(from: string, ref: string): OntologySource {
    if (this.d.ownerSaid?.(ref, from)) return 'owner';
    return this.isMichael(from) ? 'michael' : 'member';
  }

  /** The fields a payload proposes, checked; a string is why not. */
  private fields(p: OntologyPayload, kind: OntologyKind, rec: OntologyRecord): OntologyFields | string {
    if (kind === 'term') {
      const name = line(p.name, NAME_MAX);
      if (!name) return 'Nothing saved: a term needs "name".';
      const f: OntologyFields = { kind, name };
      const definition = line(p.definition, DEFINITION_MAX);
      if (definition) f.definition = definition;
      const aliases = this.aliases(p.aliases, name);
      if (aliases.length) f.aliases = aliases;
      const type = line(p.type, 40).toLowerCase();
      f.type = (SEED_TYPES as readonly string[]).includes(type) ? type : 'other';
      const foundation = typeof p.foundation === 'string' && isFoundationId(p.foundation) ? p.foundation : this.foundationFor(name);
      if (foundation) f.foundation = foundation;
      return f;
    }
    if (kind === 'rule') {
      const text = line(p.text, RULE_MAX);
      if (!text) return 'Nothing saved: a rule needs "text", the rule as one plain sentence.';
      const f: OntologyFields = { kind, name: line(p.name, NAME_MAX) || text.slice(0, NAME_MAX), text };
      const applies = (Array.isArray(p.appliesTo) ? p.appliesTo : []).map((n) => this.approvedTerm(rec, n)?.id).filter((x): x is string => !!x);
      if (applies.length) f.appliesTo = [...new Set(applies)];
      return f;
    }
    const s = this.approvedTerm(rec, p.subject), o = this.approvedTerm(rec, p.object);
    const verb = line(p.verb, 200);
    if (!s || !o) return 'Not saved: both terms of a relationship must be in the business dictionary first. Propose the missing term, and send the relationship once the owner approved it.';
    if (!verb) return 'Nothing saved: a relationship needs "verb", such as "belongs to".';
    // Never cut mid word: the owner reads it as a sentence.
    if (verb.length > VERB_MAX) return `Nothing saved: "verb" is a few words that join the two terms, up to ${VERB_MAX} characters, such as "belongs to". Send it again with one link in it.`;
    const many = p.many === true;
    return { kind, name: `${s.name} ${verb} ${many ? 'many' : 'one'} ${o.name}`.slice(0, NAME_MAX), subject: s.id, verb, object: o.id, many };
  }

  private aliases(v: unknown, name: string): string[] {
    const k = keyOf(name);
    const out: string[] = [];
    for (const a of Array.isArray(v) ? v : []) {
      const t = line(a, NAME_MAX);
      if (t && keyOf(t) !== k && !out.some((x) => keyOf(x) === keyOf(t))) out.push(t);
    }
    return out.slice(0, ALIASES_MAX);
  }

  /** The foundation question whose term this is (F2). */
  private foundationFor(name: string): FoundationId | undefined {
    const k = keyOf(name);
    return (Object.keys(FOUNDATION_TERMS) as FoundationId[]).find((id) => keyOf(FOUNDATION_TERMS[id] ?? '') === k);
  }

  private approvedTerm(rec: OntologyRecord, v: unknown): ApprovedItem | undefined {
    if (typeof v !== 'string' || !v.trim()) return undefined;
    return rec.approved.find((i) => i.kind === 'term' && (i.id === v || termNamed(i, v)));
  }

  /** The approved item a payload means: by id, a term by name or alias, or a rule or relationship by its key. */
  private approvedMatch(rec: OntologyRecord, f: OntologyFields): ApprovedItem | undefined {
    if (f.kind === 'term') return rec.approved.find((i) => i.kind === 'term' && (termNamed(i, f.name) || (f.aliases ?? []).some((a) => termNamed(i, a))));
    const k = itemKey(f);
    return rec.approved.find((i) => itemKey(i) === k);
  }

  private draftMatch(rec: OntologyRecord, f: OntologyFields, op: DraftOp, target?: string): DraftItem | undefined {
    if (op !== 'add') return rec.drafts.find((d) => d.op === op && d.target === target);
    if (f.kind === 'term') return rec.drafts.find((d) => d.op === 'add' && d.kind === 'term' && (termNamed(d, f.name) || (f.aliases ?? []).some((a) => termNamed(d, a))));
    const k = itemKey(f);
    return rec.drafts.find((d) => d.op === 'add' && itemKey(d) === k);
  }

  private add(p: OntologyPayload, ev: OntologyEvidence, need: string): string {
    const rec = this.read();
    const kind = (['term', 'relation', 'rule'] as const).find((k) => k === p.kind);
    if (!kind) return 'Nothing saved: "kind" is term, relation or rule.';
    // A rule a foundation question asks for has one home: Company foundations.
    if (kind === 'rule' && typeof p.foundation === 'string' && isFoundationId(p.foundation)) {
      return `Not saved here: this belongs in Company foundations, under "${FOUNDATION_QUESTIONS[p.foundation].text}". Send it to "foundations" as that question's answer instead.`;
    }
    const f = this.fields(p, kind, rec);
    if (typeof f === 'string') return f;
    const approved = this.approvedMatch(rec, f);
    if (approved) {
      if (sameContent(f, approved) || (f.kind === 'term' && !f.definition)) return `Already in the business dictionary: ${itemLine(approved, rec.approved)}.`;
      // Different words for what the owner approved: a change card, the approved item stays (B4).
      return this.proposeChange(rec, 'change', approved, f, ev, need);
    }
    const open = this.draftMatch(rec, f, 'add');
    if (open) return this.mergeInto(rec, open, f, ev, false, need);
    const key = itemKey(f);
    const turned = rec.rejected.find((r) => r.key === key);
    if (turned && turned.by.includes(ev.by)) return `The owner turned "${turned.name}" down on ${turned.at.slice(0, 10)}. Send it again only with new evidence from someone else.`;
    // Gate 4: one piece of work is not enough; the owner's own words are.
    const quiet = ev.source !== 'owner';
    const draft: DraftItem = { ...f, id: this.newId('o'), op: 'add', evidence: [ev], createdAt: this.iso(), need, ...(quiet ? { quiet: true } : {}) };
    // The turned down entry stays until the draft is raised to the owner.
    const next = { ...rec, drafts: [...rec.drafts, draft], rejected: turned && !quiet ? rec.rejected.filter((r) => r !== turned) : rec.rejected };
    this.save(next);
    if (quiet) return `Kept as a draft: ${itemLine(draft, rec.approved)}. It goes to the owner once a second, separate piece of work shows it too; then send it again with that work's quote and ref. Keep working from the approved copy.`;
    this.announce(draft.id);
    return `Sent to the owner for approval: ${itemLine(draft, rec.approved)}. It is not in the business dictionary until the owner approves it; keep working from the approved copy.`;
  }

  /** Refine an open draft: better words, an alias, or more evidence. No new card. */
  private refine(p: OntologyPayload, ev: OntologyEvidence): string {
    const rec = this.read();
    const t = typeof p.target === 'string' ? p.target : typeof p.name === 'string' ? p.name : '';
    const draft = rec.drafts.find((d) => d.id === t) ?? rec.drafts.find((d) => d.kind === 'term' && termNamed(d, t)) ?? rec.drafts.find((d) => keyOf(d.name) === keyOf(t));
    if (!draft) return `No open draft "${t.slice(0, 60)}". Use "op": "add" for something new.`;
    const f: OntologyFields = { kind: draft.kind, name: draft.name };
    const definition = line(p.definition, DEFINITION_MAX);
    if (definition) f.definition = definition;
    const text = line(p.text, RULE_MAX);
    if (text) f.text = text;
    const aliases = this.aliases(p.aliases, draft.name);
    if (aliases.length) f.aliases = aliases;
    return this.mergeInto(rec, draft, f, ev, true, line(p.need, NEED_MAX));
  }

  /** More for a draft already waiting: its evidence grows, and newer words
   *  replace the older ones only when `replace` (an explicit refine). */
  private mergeInto(rec: OntologyRecord, draft: DraftItem, f: OntologyFields, ev: OntologyEvidence, replace = false, need = ''): string {
    const aliases = this.aliases([...(draft.aliases ?? []), ...(f.aliases ?? []), ...(f.kind === 'term' && keyOf(f.name) !== keyOf(draft.name) ? [f.name] : [])], draft.name);
    const next: DraftItem = {
      ...draft,
      ...(f.definition && (replace || !draft.definition) ? { definition: f.definition } : {}),
      ...(f.text && (replace || !draft.text) ? { text: f.text } : {}),
      ...(aliases.length ? { aliases } : {}),
      ...(need && (replace || !draft.need) ? { need } : {}),
      evidence: draft.evidence.some((e) => e.by === ev.by && e.quote === ev.quote) ? draft.evidence : [...draft.evidence, ev]
    };
    // Short lines written for words that were since replaced say the old thing.
    if (next.definition !== draft.definition || next.text !== draft.text) delete next.plain;
    // Gate 4: a second, separate piece of work (another ref), or the owner's words, raises a quiet draft.
    const raise = !!draft.quiet && (ev.source === 'owner' || !draft.evidence.some((e) => e.ref === ev.ref));
    if (raise) delete next.quiet;
    const key = itemKey(draft);
    this.save({ ...rec, drafts: rec.drafts.map((d) => (d === draft ? next : d)), rejected: raise ? rec.rejected.filter((r) => r.key !== key) : rec.rejected });
    if (raise) { this.announce(draft.id); return `Sent to the owner for approval: ${draft.name}, now that more than one piece of work shows it.`; }
    return draft.quiet ? `Added to the draft: ${draft.name}. It goes to the owner once a separate piece of work shows it too.` : `Added to the draft waiting for the owner: ${draft.name}.`;
  }

  private changeApproved(op: 'change' | 'retire', p: OntologyPayload, ev: OntologyEvidence, need: string): string {
    const rec = this.read();
    const t = typeof p.target === 'string' ? p.target : typeof p.name === 'string' ? p.name : '';
    const target = rec.approved.find((i) => i.id === t) ?? this.approvedTerm(rec, t) ?? rec.approved.find((i) => keyOf(i.name) === keyOf(t));
    if (!target) return `No approved item "${t.slice(0, 60)}" in the business dictionary. Use "op": "add" for something new.`;
    if (op === 'retire') return this.proposeChange(rec, 'retire', target, { kind: target.kind, name: target.name }, ev, need);
    const f = this.fields({ ...p, kind: target.kind, name: p.name ?? target.name, subject: p.subject ?? target.subject, object: p.object ?? target.object, verb: p.verb ?? target.verb, many: p.many ?? target.many }, target.kind, rec);
    if (typeof f === 'string') return f;
    if (sameContent(f, target) && (f.kind !== 'term' || keyOf(f.definition ?? '') === keyOf(target.definition ?? ''))) return `The business dictionary already says this: ${itemLine(target, rec.approved)}.`;
    return this.proposeChange(rec, 'change', target, f, ev, need);
  }

  /** A change or retirement of an approved item: one draft per item, the
   *  approved item in force until the owner decides. */
  private proposeChange(rec: OntologyRecord, op: 'change' | 'retire', target: ApprovedItem, f: OntologyFields, ev: OntologyEvidence, need: string): string {
    const open = this.draftMatch(rec, f, op, target.id);
    if (open) return this.mergeInto(rec, open, f, ev, false, need);
    // A change adds names; the approved ones stay (ship review, final round).
    const aliases = f.kind === 'term' ? this.aliases([...(target.aliases ?? []), ...(f.aliases ?? [])], f.name) : [];
    const keep = f.kind === 'term' ? { ...(target.foundation ? { foundation: target.foundation } : {}), ...(f.type === 'other' && target.type ? { type: target.type } : {}), ...(aliases.length ? { aliases } : {}) } : {};
    const quiet = ev.source !== 'owner';
    const draft: DraftItem = { ...f, ...keep, id: this.newId('o'), op, target: target.id, evidence: [ev], createdAt: this.iso(), need, ...(quiet ? { conflict: true, quiet: true } : {}) };
    this.save({ ...rec, drafts: [...rec.drafts, draft] });
    if (quiet) return `Kept as a draft: ${op === 'retire' ? `retire "${target.name}"` : `a change to "${target.name}"`}. It goes to the owner once a second, separate piece of work shows it too. Keep following the approved words.`;
    this.announce(draft.id);
    return op === 'retire'
      ? `Sent to the owner: retire "${target.name}". Keep following it until the owner decides.`
      : `Sent to the owner: a change to "${target.name}". Keep following the approved words until the owner decides.`;
  }

  // ─── Michael ─────────────────────────────────────────────────────────────

  private toMichael(subject: string, body: string): void { this.tell(this.godId(), subject, body); }
  private tell(to: string, subject: string, body: string): void {
    try { this.d.tell?.(to, subject, body); } catch (e) { console.error('[ontology] tell', e); }
  }

  /** A new candidate: Michael raises its card, three a day one by one; after
   *  that they wait for one list the next day (open question 2). */
  private announce(id: string): void {
    const rec = this.read();
    const day = localDay(this.now());
    const count = rec.toldDay === day ? (rec.toldCount ?? 0) : 0;
    if (count >= ONTOLOGY_SINGLE_PER_DAY) {
      if (!rec.held.includes(id)) this.save({ ...rec, held: [...rec.held, id], toldDay: day, toldCount: count });
      return;
    }
    const draft = rec.drafts.find((d) => d.id === id);
    if (!draft) return;
    this.save({ ...rec, toldDay: day, toldCount: count + 1, drafts: rec.drafts.map((d) => (d.id === id ? { ...d, toldAt: this.iso() } : d)) });
    this.toMichael(draft.op === 'add' ? 'Business dictionary candidate' : 'Business dictionary change', `${this.describe(rec, draft)}\n\nRaise one card for it on Needs you: title it "${draft.op === 'add' ? 'New in the business dictionary' : 'Change to the business dictionary'}: ${draft.name.slice(0, 50)}", assign it to ${this.nameOf(draft.evidence[0]?.by ?? this.godId())}, and give it one humanQA entry {"kind": "ontology", "ontology": "${draft.id}", "q": "<one bold sentence on what it would add or change and why it matters to the work>", "askedAt": "<time>", "raisedBy": "${draft.evidence[0]?.by ?? this.godId()}"}. The card shows the owner the words, who said them and where; the app applies what the owner decides, so close the card as done when the answer comes.${this.plainWith([draft])}`);
  }

  /** The short lines Michael writes with a new card, so the owner approves them together. */
  private plainWith(drafts: DraftItem[]): string {
    const ids = drafts.filter((d) => d.op !== 'retire' && d.kind !== 'relation' && !d.plain).map((d) => d.id);
    return ids.length ? `\n\n${plainAsk(`The card also shows the few plain words the owner's Dictionary will use, so write them for ${ids.join(', ')} at the same time, from the words above alone.`)}` : '';
  }

  /** Yesterday's held candidates, as one list card. */
  private flushHeld(): void {
    const rec = this.read();
    const day = localDay(this.now());
    if (!rec.held.length || rec.toldDay === day) return;
    const ids = rec.held.filter((id) => rec.drafts.some((d) => d.id === id));
    this.save({ ...rec, held: [], toldDay: day, toldCount: 0, drafts: rec.drafts.map((d) => (ids.includes(d.id) ? { ...d, toldAt: this.iso() } : d)) });
    if (!ids.length) return;
    const rows = ids.map((id) => `- ${this.describe(rec, rec.drafts.find((d) => d.id === id)!)}`);
    this.toMichael('Business dictionary candidates', `${ids.length} more items wait for the owner's approval:\n${rows.join('\n')}\n\nRaise one card for all of them on Needs you: title it "Business dictionary: ${ids.length} to approve", assign it to yourself, and give it one humanQA entry {"kind": "ontology", "ontology": ${JSON.stringify(ids)}, "q": "<one bold sentence naming what they cover>", "askedAt": "<time>", "raisedBy": "${this.godId()}"}. The app applies what the owner decides on each; close the card as done when the answer comes.${this.plainWith(ids.map((id) => rec.drafts.find((d) => d.id === id)!))}`);
  }

  private describe(rec: OntologyRecord, d: DraftItem): string {
    const target = d.target ? rec.approved.find((i) => i.id === d.target) : undefined;
    const what = d.op === 'retire' ? `Retire "${target?.name ?? d.name}"` : d.op === 'change' && target ? `Change "${itemLine(target, rec.approved)}" to "${itemLine(d, rec.approved)}"` : `${d.kind === 'term' ? 'Term' : d.kind === 'rule' ? 'Rule' : 'Relationship'}: ${itemLine(d, rec.approved)}`;
    const e = d.evidence[0];
    const refs = new Set(d.evidence.map((x) => x.ref)).size;
    return `${what} (${d.id}). Needed for: ${d.need ?? 'not given'}. From ${e ? `${this.nameOf(e.by)} (${e.source === 'owner' ? "the owner's words" : e.source === 'michael' ? 'you' : 'seen at work'}), "${e.quote}", ref ${e.ref}` : 'no evidence'}${refs > 1 ? `, and ${refs - 1} more piece${refs > 2 ? 's' : ''} of work` : ''}.`;
  }

  /** Once, after the dictionary ships: Michael asks each member for what it
   *  already knows (open question 3). An office asked before is asked once more
   *  per round, only the members with no entry on record: on the first ask
   *  PROTOCOL.md showed no format, so members held (owner 2026-12-07) or
   *  guessed one the app dropped without a word (owner 2026-12-25). */
  private firstFill(): void {
    const rec = this.read();
    if ((rec.firstFillRound ?? 0) >= FIRST_FILL_ROUND) return;
    const again = !!rec.firstFillAt;
    const team = this.d.members?.() ?? [];
    if (!team.length) return;
    const heard = new Set([...rec.approved, ...rec.drafts, ...rec.history].flatMap((i) => i.evidence.map((e) => e.by)).concat(rec.rejected.flatMap((r) => r.by)));
    const members = again ? team.filter((m) => !heard.has(m)) : team;
    if (!members.length) { this.save({ ...rec, firstFillRound: FIRST_FILL_ROUND }); return; }
    this.save({ ...rec, ...(again ? { fillAskedAt: this.iso() } : { firstFillAt: this.iso() }), firstFillRound: FIRST_FILL_ROUND });
    const names = members.map((m) => this.nameOf(m)).join(', ');
    const where = WHERE;
    if (!again) {
      this.toMichael('Business dictionary: first fill', `The office now keeps a business dictionary: what words mean in this business, how they relate, and the rules that hold, each approved by the owner. Ask each team member once (${names}) to send "ontology" the terms and rules their work already relies on, from their own memory and files, and only those that pass the five checks, each with its need, quote and source; when two separate pieces of past work show one, send it once for each, because the owner is asked about it only after the second. Tell them where: ${where}. One message to each; no reply is needed. The app sends the candidates to you as they come.`);
      return;
    }
    this.toMichael('Business dictionary: ask the team again', `The business dictionary has no entry from these team members: ${names}. In the first days of the dictionary the message format was not written down: some members were told to hold, and others guessed a format the app could not read, so anything they sent then may have been lost without a word. The format is written down now: ${where}. Ask each of them once more to send "ontology" the terms and rules their work already relies on that pass the five checks, one entry per message, each with its need, quote and source, and once for each when two separate pieces of past work show it, because the owner is asked about it only after the second. Tell them that anything they sent before may have been lost, that their own copy of it is in outbox/.sent in their folder, to check each entry still holds before sending it again, and to drop any note that says to wait for the app. One message to each; no reply is needed. If you raised a card telling the owner the instructions were missing, withdraw it with "dismissedAt" and "dismissedReason": nothing is missing now.`);
  }

  /** The first ask went out as the office opened, when there was hardly any
   *  work to learn from, and nobody was asked again: an office of 13 working
   *  days had nothing the owner could see (owner, 2026-12-25). Once, after days
   *  of real work since the last ask, when little is approved or waiting on the
   *  owner, Michael asks every member again. */
  private askAfterWork(): void {
    const rec = this.read();
    if (rec.workedAskedAt || !rec.firstFillAt) return;
    if (rec.approved.length + rec.drafts.filter((d) => !d.quiet).length >= WORKED_MAX_ENTRIES) return;
    const last = Math.max(Date.parse(rec.firstFillAt) || 0, Date.parse(rec.fillAskedAt ?? '') || 0);
    if ((this.d.daysWorked?.(last) ?? 0) < WORKED_DAYS) return;
    const team = this.d.members?.() ?? [];
    if (!team.length) return;
    this.save({ ...rec, workedAskedAt: this.iso() });
    this.toMichael('Business dictionary: ask the team again, now there is work behind it', `The team was last asked for the business dictionary when there was little work to learn from, and it still has only ${rec.approved.length} approved ${rec.approved.length === 1 ? 'entry' : 'entries'}. Ask each team member once (${team.map((m) => this.nameOf(m)).join(', ')}) to go through the work they have done since then, in their own memory, files, past messages and cards, and send "ontology" the terms and rules that work relies on. Tell them: look before answering, not from what comes to mind; only what passes the five checks, one entry per message, each with its need, quote and source; when two separate pieces of work show one, send it once for each, because the owner is asked about it only after the second; one they sent before that still waits for a second piece of work counts too, so send it again with that work's quote and ref; and having nothing to add is a fine answer and needs no message. Where to look: ${WHERE}. One message to each; no reply to you is needed. Do not suggest terms or rules yourself in the message: that would put words in their mouth.`);
  }

  /** Each draft only one piece of work shows: its sender is asked once to look
   *  through past work for a second. An office that worked for months before the
   *  dictionary came often has it already, and nothing else ever moves such a
   *  draft or shows it to the owner (owner, 2026-12-25: three of three in one
   *  office waited since the first day). A follow up to the app's own "Kept as a
   *  draft" answer, so it goes to the sender and names the draft by its id. */
  private askSecond(): void {
    const rec = this.read();
    const team = new Set(this.d.members?.() ?? []);
    if (!team.size) return;
    const due = new Map<string, DraftItem[]>();
    for (const d of rec.drafts) {
      const by = d.evidence[0]?.by;
      if (!d.quiet || d.secondAskedAt || !by || !(team.has(by) || this.isMichael(by))) continue;
      if (this.now() - (Date.parse(d.createdAt) || 0) < SECOND_WAIT_MS) continue;
      const mine = due.get(by) ?? [];
      if (mine.length < SECOND_PER_MESSAGE) due.set(by, [...mine, d]);
    }
    if (!due.size) return;
    const asked = new Set([...due.values()].flat());
    const at = this.iso();
    this.save({ ...rec, drafts: rec.drafts.map((d) => (asked.has(d) ? { ...d, secondAskedAt: at } : d)) });
    for (const [by, drafts] of due) {
      const rows = drafts.map((d) => `- ${d.id}: ${d.op === 'add' ? '' : `${d.op} an approved item: `}${itemLine(d, rec.approved)} (shown so far by ${d.evidence[0].ref})`);
      this.tell(this.isMichael(by) ? this.godId() : by, 'Business dictionary: is there a second piece of work?', `Only one piece of work shows each of these drafts of yours, so the owner has not been asked about them:\n${rows.join('\n')}\n\nGo through your own memory, files, past messages and cards once, and look for a second, separate piece of work that shows each one. For each you find, send "ontology" one message with "act": "inform" and "ontology": {"op": "refine", "target": "<the draft's id above>", "quote": "<the words in that work that show it, under 200 characters>", "ref": "<that work's message id, card id, file path or document id>"}. It must be different work, not the same piece described again somewhere else. Where there is none, leave the draft as it is; it waits for new work to show it. The app asks this once for each draft, and no reply is needed.`);
    }
  }

  /** Michael asks each member once whether the approved terms are related: the
   *  first fill came before there was a term to relate, and nothing asked again,
   *  so no office ever had one proposed (owner, 2026-12-25). Never when one was
   *  already proposed. */
  private askRelations(): void {
    const rec = this.read();
    if (rec.relationsAskedAt) return;
    const terms = rec.approved.filter((i) => i.kind === 'term');
    if (terms.length < RELATIONS_MIN_TERMS) return;
    if (this.now() - Math.max(...terms.map((i) => Date.parse(i.approvedAt) || 0)) < RELATIONS_SETTLE_MS) return;
    if ([...rec.approved, ...rec.drafts, ...rec.history].some((i) => i.kind === 'relation') || rec.rejected.some((r) => r.key.startsWith('relation:'))) return;
    const team = this.d.members?.() ?? [];
    if (!team.length) return;
    this.save({ ...rec, relationsAskedAt: this.iso() });
    this.toMichael('Business dictionary: relationships', `The business dictionary has ${terms.length} approved terms and no relationship between any of them; until now there was little to relate, so nobody was asked. Ask each team member once (${team.map((m) => this.nameOf(m)).join(', ')}) to go through their own memory, files and recent cards with the list of approved terms beside them, and send "ontology" any two terms their work ties together in a way that decides who does what or where work goes, such as who a kind of job goes to. Tell them: look before answering, not from what comes to mind; both terms must be in the approved copy they already have; the work must show it, with a quote and source, and when two separate pieces of work show it, send it once for each, because the owner is asked about it only after the second; one link per entry, joined by a short verb of at most ${VERB_MAX} characters that says exactly what the work shows and no more, and a second link between the same two terms is an entry of its own; one that only repeats what a definition or a rule already says does not count; and most members will have none, so having none is a fine answer and needs no message. The format is in the paragraph of their instructions that starts "Business dictionary:", and PROTOCOL.md shows it under "Messages the app answers". One message to each; no reply to you is needed. Do not suggest relationships yourself in the message: that would put words in their mouth.`);
  }

  /** Michael writes the short lines that approved entries lack, so an office
   *  older than them gets the easy screens too (owner, 2026-12-25). He writes
   *  from the approved words alone; the owner checks them in one pass. */
  private askPlain(): void {
    const rec = this.read();
    const lacking = unwritten(rec.approved);
    const since = (at?: string): number => this.now() - (Date.parse(at ?? '') || 0);
    if (!lacking.length || lacking.some((i) => since(i.approvedAt) < PLAIN_SETTLE_MS || since(i.plainAskedAt) < PLAIN_NEXT_MS)) return;
    const due = lacking.filter((i) => (i.plainAsks ?? 0) < PLAIN_ASKS_MAX && since(i.plainAskedAt) >= PLAIN_AGAIN_MS).slice(0, PLAIN_PER_MESSAGE);
    if (!due.length) return;
    const at = this.iso();
    this.save({ ...rec, approved: rec.approved.map((i) => (due.includes(i) ? { ...i, plainAskedAt: at, plainAsks: (i.plainAsks ?? 0) + 1 } : i)) });
    this.toMichael('Business dictionary: short lines to write', `The owner's Dictionary shows each entry in a few plain words: by the situation it decides, as a house rule and in a handbook. These ${due.length} approved entries have no such words yet:\n${due.map((i) => `- ${i.id} (${i.kind}): ${itemLine(i, rec.approved)}`).join('\n')}\n\n${plainAsk('Write them yourself from the approved words above; ask nobody and raise no card.')} The owner checks them in the Dictionary before they show, so there is nothing to tell the owner. The approved words themselves do not change, and the team keeps following those.`);
  }

  // ─── The owner ───────────────────────────────────────────────────────────

  /** The owner's decision on a card. `fields` are the owner's edits; `into` the term a merge joins. */
  decide(draftId: unknown, action: unknown, fields?: OwnerFields, into?: unknown): { ok: true } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const rec = this.read();
    const draft = rec.drafts.find((d) => d.id === draftId);
    if (!draft) return { ok: false, error: 'gone' };
    const drafts = rec.drafts.filter((d) => d !== draft);
    const held = rec.held.filter((h) => h !== draft.id);
    const at = this.iso();
    if (action === 'reject') {
      // A turned down change or retirement leaves the approved item as it is;
      // only a new item's name goes on the turned down list (ship review).
      if (draft.op !== 'add') { this.save({ ...rec, drafts, held }); return { ok: true }; }
      const key = itemKey(draft);
      const by = [...new Set(draft.evidence.map((e) => e.by))];
      const why = line(fields?.why, WHY_MAX);
      this.save({ ...rec, drafts, held, rejected: [...rec.rejected.filter((r) => r.key !== key), { key, name: draft.name, at, by, ...(why ? { why } : {}) }] });
      return { ok: true };
    }
    if (action === 'merge') {
      const target = rec.approved.find((i) => i.id === into && i.kind === 'term');
      if (draft.kind !== 'term' || draft.op !== 'add' || !target) return { ok: false, error: 'invalid' };
      const aliases = this.aliases([...(target.aliases ?? []), draft.name, ...(draft.aliases ?? [])], target.name);
      this.save(this.replaceApproved({ ...rec, drafts, held }, target, { ...target, aliases, evidence: [...target.evidence, ...draft.evidence] }, 'changed'));
      this.publishSoon();
      return { ok: true };
    }
    if (action !== 'approve') return { ok: false, error: 'invalid' };
    const edited = this.ownerEdits(draft, fields);
    if (typeof edited === 'string') return { ok: false, error: 'invalid' };
    // Words the owner changed on the card leave the lines written for the old ones behind.
    if (!('plain' in edited) && wordsOf({ ...draft, ...edited }) !== wordsOf(draft)) edited.plain = undefined;
    let next: OntologyRecord = { ...rec, drafts, held };
    if (draft.op === 'add') {
      if (draft.kind === 'relation' && !(rec.approved.some((i) => i.id === draft.subject) && rec.approved.some((i) => i.id === draft.object))) return { ok: false, error: 'invalid' };
      // Never two approved items with one name: the owner merges instead (ship review).
      if (this.approvedMatch(rec, { ...draft, ...edited } as OntologyFields)) return { ok: false, error: 'invalid' };
      const { op: _op, target: _t, createdAt: _c, toldAt: _told, conflict: _conf, quiet: _q, secondAskedAt: _s, ...item } = { ...draft, ...edited };
      next = { ...next, approved: [...next.approved, { ...item, id: this.newId('a'), approvedAt: at, version: 1 }] };
    } else {
      const target = rec.approved.find((i) => i.id === draft.target);
      if (!target) return { ok: false, error: 'gone' };
      if (draft.op === 'retire') next = this.retire(next, target);
      else {
        const { op: _op, target: _t, createdAt: _c, toldAt: _told, conflict: _conf, quiet: _q, secondAskedAt: _s, id: _id, ...all } = { ...draft, ...edited };
        // Only what the change says: a field the card's form left empty keeps
        // the approved item's own (ship review, final round).
        const fresh = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))) as typeof all;
        if (target.kind === 'term' && fresh.name && rec.approved.some((i) => i.id !== target.id && i.kind === 'term' && termNamed(i, fresh.name))) return { ok: false, error: 'invalid' };
        // Its short lines go with the old words, unless the change brings new ones.
        next = this.replaceApproved(next, target, { ...withoutPlain(target), ...fresh, evidence: [...target.evidence, ...draft.evidence] }, 'changed');
      }
    }
    this.save(next);
    this.publishSoon();
    return { ok: true };
  }

  /** The owner's edits, checked against the item's kind; a string is why not. */
  private ownerEdits(item: OntologyFields, f?: OwnerFields): Partial<OntologyFields> | string {
    if (!f) return {};
    const out: Partial<OntologyFields> = {};
    if (f.name !== undefined) { const n = line(f.name, NAME_MAX); if (!n) return 'empty'; out.name = n; }
    if (item.kind === 'term') {
      if (f.definition !== undefined) { const d = line(f.definition, DEFINITION_MAX); if (d) out.definition = d; else out.definition = undefined; }
      if (f.aliases !== undefined) out.aliases = this.aliases(f.aliases, out.name ?? item.name);
      if (f.type !== undefined && line(f.type, 40)) { const t = line(f.type, 40).toLowerCase(); out.type = (SEED_TYPES as readonly string[]).includes(t) ? t : 'other'; }
    }
    if (item.kind === 'rule' && f.text !== undefined) { const t = line(f.text, RULE_MAX); if (!t) return 'empty'; out.text = t; if (f.name === undefined) out.name = t.slice(0, NAME_MAX); }
    if (f.plain !== undefined && item.kind !== 'relation') {
      const plain = f.plain === null ? undefined : cleanPlain(item.kind, f.plain);
      if (f.plain !== null && !plain) return 'invalid';
      out.plain = plain;
    }
    if (item.kind === 'relation') {
      if (f.verb !== undefined) { const v = line(f.verb, 40); if (!v) return 'empty'; out.verb = v; }
      if (typeof f.many === 'boolean') out.many = f.many;
    }
    return out;
  }

  private replaceApproved(rec: OntologyRecord, target: ApprovedItem, next: ApprovedItem, why: PastItem['why']): OntologyRecord {
    const past: PastItem = { ...target, until: this.iso(), why };
    return { ...rec, approved: rec.approved.map((i) => (i.id === target.id ? { ...next, id: target.id, approvedAt: this.iso(), version: target.version + 1 } : i)), history: [...rec.history, past] };
  }

  /** Retire an item; relationships and rules that only stood on a retired term go with it. */
  private retire(rec: OntologyRecord, target: ApprovedItem): OntologyRecord {
    const until = this.iso();
    const gone = new Set([target.id]);
    if (target.kind === 'term') {
      for (const i of rec.approved) if (i.kind === 'relation' && (i.subject === target.id || i.object === target.id)) gone.add(i.id);
    }
    const approved = rec.approved
      .filter((i) => !gone.has(i.id))
      .map((i) => (i.kind === 'rule' && i.appliesTo?.includes(target.id) ? { ...i, appliesTo: i.appliesTo.filter((x) => x !== target.id) } : i));
    const past = rec.approved.filter((i) => gone.has(i.id)).map((i): PastItem => ({ ...i, until, why: 'retired' }));
    // A draft about a retired item has nothing left to change.
    const drafts = rec.drafts.filter((d) => !(d.target && gone.has(d.target)) && !(d.kind === 'relation' && (gone.has(d.subject ?? '') || gone.has(d.object ?? ''))));
    return { ...rec, approved, drafts, history: [...rec.history, ...past] };
  }

  /** The owner adds an item in Settings: approved at once (the owner is the approver). */
  ownerAdd(kind: unknown, fields: OwnerFields & { subject?: unknown; object?: unknown; appliesTo?: unknown; foundation?: unknown }): { ok: true; id: string } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const k = (['term', 'relation', 'rule'] as const).find((x) => x === kind);
    if (!k) return { ok: false, error: 'invalid' };
    const rec = this.read();
    const f = this.fields({ ...fields, kind: k }, k, rec);
    if (typeof f === 'string') return { ok: false, error: 'invalid' };
    if (this.approvedMatch(rec, f)) return { ok: false, error: 'invalid' };
    const id = this.newId('a');
    const ev: OntologyEvidence = { by: 'owner', source: 'owner', ref: OWNER_REF, quote: 'Added by the owner', at: this.iso() };
    this.save({ ...rec, approved: [...rec.approved, { ...f, id, evidence: [ev], approvedAt: this.iso(), version: 1 }] });
    this.publishSoon();
    return { ok: true, id };
  }

  /** The owner edits or renames an approved item in Settings. */
  ownerEdit(id: unknown, fields: OwnerFields): { ok: true } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const rec = this.read();
    const target = rec.approved.find((i) => i.id === id);
    if (!target) return { ok: false, error: 'gone' };
    const edited = this.ownerEdits(target, fields);
    if (typeof edited === 'string') return { ok: false, error: 'invalid' };
    const same = wordsOf({ ...target, ...edited }) === wordsOf(target);
    const next: ApprovedItem = 'plain' in edited ? { ...withoutPlain(target), ...edited } : same ? { ...target } : { ...withoutPlain(target), ...edited };
    // Only how it shows changed: the approved words, their version and the copy stay.
    if (same) {
      this.save({ ...rec, approved: rec.approved.map((i) => (i === target ? next : i)) });
      return { ok: true };
    }
    if (target.kind === 'relation') next.name = `${this.approvedTerm(rec, next.subject)?.name ?? ''} ${next.verb} ${next.many ? 'many' : 'one'} ${this.approvedTerm(rec, next.object)?.name ?? ''}`.trim().slice(0, NAME_MAX);
    if (target.kind === 'term' && rec.approved.some((i) => i.id !== target.id && i.kind === 'term' && termNamed(i, next.name))) return { ok: false, error: 'invalid' };
    this.save(this.replaceApproved(rec, target, next, 'changed'));
    this.publishSoon();
    return { ok: true };
  }

  /** The owner checked the short lines, all in one pass: they show from now on. */
  ownerPlain(rows: unknown): { ok: true; count: number } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const rec = this.read();
    const kept = new Map<string, EntryPlain>();
    for (const e of Array.isArray(rows) ? rows : []) {
      const o = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
      const item = rec.approved.find((i) => i.id === o.id);
      // Retired, or its words changed, while they were being read: not shown.
      if (!item || item.version !== o.version) continue;
      const plain = cleanPlain(item.kind, o.plain);
      if (!plain) return { ok: false, error: 'invalid' };
      kept.set(item.id, plain);
    }
    if (!kept.size) return { ok: false, error: 'gone' };
    this.save({ ...rec, approved: rec.approved.map((i) => (kept.has(i.id) ? { ...withoutPlain(i), plain: kept.get(i.id) } : i)) });
    return { ok: true, count: kept.size };
  }

  ownerRetire(id: unknown): { ok: true } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const rec = this.read();
    const target = rec.approved.find((i) => i.id === id);
    if (!target) return { ok: false, error: 'gone' };
    this.save(this.retire(rec, target));
    this.publishSoon();
    return { ok: true };
  }

  /** Two terms are one: `from` becomes an alias of `into`, and what pointed at it points at `into`. */
  ownerMerge(fromId: unknown, intoId: unknown): { ok: true } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    const rec = this.read();
    const from = rec.approved.find((i) => i.id === fromId && i.kind === 'term');
    const into = rec.approved.find((i) => i.id === intoId && i.kind === 'term');
    if (!from || !into || from === into) return { ok: false, error: 'invalid' };
    const until = this.iso();
    const swap = (x?: string): string | undefined => (x === from.id ? into.id : x);
    let next: OntologyRecord = {
      ...rec,
      approved: rec.approved.filter((i) => i !== from).map((i) => ({
        ...i,
        ...(i.subject ? { subject: swap(i.subject) } : {}),
        ...(i.object ? { object: swap(i.object) } : {}),
        ...(i.appliesTo ? { appliesTo: [...new Set(i.appliesTo.map((x) => swap(x)!))] } : {})
      })),
      drafts: rec.drafts.filter((d) => d.target !== from.id).map((d) => ({
        ...d,
        ...(d.subject ? { subject: swap(d.subject) } : {}),
        ...(d.object ? { object: swap(d.object) } : {}),
        ...(d.appliesTo ? { appliesTo: [...new Set(d.appliesTo.map((x) => swap(x)!))] } : {})
      })),
      history: [...rec.history, { ...from, until, why: 'merged' }]
    };
    const target = next.approved.find((i) => i.id === into.id)!;
    const aliases = this.aliases([...(into.aliases ?? []), from.name, ...(from.aliases ?? [])], into.name);
    next = this.replaceApproved(next, target, { ...target, aliases, evidence: [...into.evidence, ...from.evidence], ...(!into.foundation && from.foundation ? { foundation: from.foundation } : {}) }, 'changed');
    this.save(next);
    this.publishSoon();
    return { ok: true };
  }

  /** Whether this term is marked where the owner reads (dictionary-screen.md).
   *  About the screen only: the copy the team reads does not change. */
  ownerMark(id: unknown, on: unknown): { ok: true } | { ok: false; error: OntologyError } {
    if (!this.file()) return { ok: false, error: 'no-office' };
    if (this.unreadableNow()) return { ok: false, error: 'unknown' };
    if (typeof on !== 'boolean') return { ok: false, error: 'invalid' };
    const rec = this.read();
    if (!rec.approved.some((i) => i.id === id && i.kind === 'term')) return { ok: false, error: 'gone' };
    // Ids of terms retired or merged since go too, so the list never grows stale.
    const kept = (rec.unmarked ?? []).filter((x) => x !== id && rec.approved.some((i) => i.id === x));
    this.save({ ...rec, unmarked: on ? kept : [...kept, id as string] });
    return { ok: true };
  }

  // ─── Company foundations (F1) ────────────────────────────────────────────

  /** The approved words a foundation question's answer must not contradict:
   *  the rules on its term. A term's meaning alone holds no value, so a
   *  question with no rules is never held. */
  rulesFor(question: FoundationId): string[] {
    // Throws while the file cannot be read, so Foundations holds the answer
    // for Michael instead of reading "no rules" (ship review).
    if (this.unreadableNow()) throw new Error('the business dictionary could not be read');
    const rec = this.read();
    const terms = rec.approved.filter((i) => i.kind === 'term' && (i.foundation === question || (FOUNDATION_TERMS[question] && termNamed(i, FOUNDATION_TERMS[question]!))));
    if (!terms.length) return [];
    const ids = new Set(terms.map((t) => t.id));
    return rec.approved.filter((i) => i.kind === 'rule' && (i.appliesTo ?? []).some((x) => ids.has(x))).map((r) => r.text || r.name);
  }

  // ─── The copy ────────────────────────────────────────────────────────────

  publishSoon(delay = this.d.publishDelayMs ?? 5000): void {
    if (!this.d.publish) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.publishNow(); }, delay);
    (this.timer as { unref?: () => void }).unref?.();
  }

  publishNow(): void {
    if (!this.d.publish || !this.file() || this.unreadableNow()) return;
    const rec = this.read();
    // Nothing approved and no copy of its own (a broken file was set aside):
    // never publish an empty copy over the last good one (ship review).
    if (!rec.approved.length && !rec.publishedId) return;
    const text = this.document();
    const present = !rec.publishedId || !this.d.exists || this.d.exists(rec.publishedId);
    if (rec.publishedId && rec.publishedText === text && present) return;
    try {
      const id = this.d.publish(text, rec.publishedId);
      if (id) this.save({ ...this.read(), publishedId: id, publishedText: text });
    } catch (e) { console.error('[ontology] publish', e); }
  }
}

/** What publishing the copy needs from company knowledge. */
export interface OntologyCopyStore {
  ingestText: (text: string, opts: { title?: string; tags?: string[] }) => { docId?: string } | unknown;
  list: () => Array<{ id: string; tags?: unknown }>;
  remove: (id: string) => unknown;
}

/** Publish the Business dictionary copy: one copy in the store, every older one removed. */
export function publishOntologyCopy(store: OntologyCopyStore, text: string, changed?: () => void): string | undefined {
  const r = store.ingestText(text, { title: ONTOLOGY_TITLE, tags: [ONTOLOGY_TAG] }) as { docId?: string } | undefined;
  // No new copy, no removal: the last good copy stays (ship review).
  if (!r?.docId) return undefined;
  for (const d of store.list()) {
    if (d.id !== r?.docId && isOntologyDoc(d)) { try { store.remove(d.id); } catch { /* gone already */ } }
  }
  try { changed?.(); } catch { /* the next pass indexes it */ }
  return r?.docId;
}
