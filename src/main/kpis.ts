/**
 * Keeps what members tell the app for the KPIs and counts a page from it
 * (docs/designs/role-kpis.md). In harness.db, in the app's own data folder,
 * where no agent writes: a member only sends a message to `kpi`, and every
 * entry is read by shared/kpiFacts.ts first.
 *
 *  - A member's own record stays the record. This is what it said about it:
 *    one small fact for each row, replaced when the member sends it again.
 *  - Nothing is dropped silently: what can't be read is answered with why.
 *  - Who may see what is asked for every page (`Viewer`), and the page is
 *    counted from only those facts, never cut down afterwards.
 */
import { randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import { FACTS_MAX, isKnownKind, KNOWN_KINDS, NO_ROW_KINDS, kindName, kindStem, nameKey, readFact, readNote, readReading, readWatch, wholeWords, type Fact, type Part, type Reading, type Sender, type Work } from '../shared/kpiFacts';
import { countPage, LEARNED_DAYS, type KpiPage, type StoredFact, type StoredNote, type StoredReading } from '../shared/kpiCount';
import { addDays, monthWeeks, readPick, type KpiPick, type Span } from '../shared/kpiPeriods';
import { dayKey } from '../shared/teamPerformance';
import { KPI_FORMAT, lookAgainNote, watchNote, weeklyNote } from '../shared/kpiRules';

const READINGS_MAX = 120;
const NOTES_MAX = 10;
/** Open facts named to their member in a note, the oldest first. */
const OPEN_LISTED = 60;
/** Rows of one office: far past any real one, and a stop for a member that loops. */
const ROWS_MAX = 100_000;
const WAS_MAX = 5;
/** A fact that may be someone else's too is counted once nobody said after this. */
const HELD_MS = 3 * 86_400_000;
const DAY_MS = 86_400_000;
/** A member hired just now settles in first. */
const FIRST_ASK_DAYS = 1;
/** A job edited several times in a day is asked about once. */
const ASK_AGAIN_MS = DAY_MS;
/** The next member is asked once the one before has answered, or after this long. */
const ANSWER_MS = 10 * 60_000;
/** Never two in the same minute, so a large office does not all start at once. */
const BETWEEN_MS = 60_000;
/** A member that never said what it follows is asked this often, a day apart. */
const ASKS_MAX = 3;
/** "Update now" again for the same member. */
const UPDATE_GAP_MS = 10 * 60_000;
/** Older days are only read for what is still going on. */
const YEARS_DAYS = 800;
/** In December, the year before last year began this long ago. */
const LAST_YEARS_DAYS = 1130;
/** Things that are one of a kind on a day: sent again word for word under a new
 *  id, it is the same one. */
const ONCE_KINDS = new Set(['post', 'draft', 'project', 'job application', 'improvement', 'security risk', 'problem', 'mistake', 'quality check', 'safety check', 'access review', 'backup test']);
const OWNER = 'owner';

/** Who looks. The owner sees everything; anyone else only what these say. */
export interface Viewer { id: string; keeper: (memberId: string) => boolean; area: (areaId: string) => boolean }

export interface KpisDeps {
  db: () => Database.Database | null;
  office: () => string | null;
  now?: () => number;
  /** The work this member handles; null when it can't send any (Research, a stranger). */
  sender: (id: string) => Sender | null;
  members: () => string[];
  godId: () => string;
  nameOf: (id: string) => string;
  areaOf: (memberId: string) => string | null;
  /** Who runs this member's area; null is the owner. */
  personOf: (memberId: string) => string | null;
  settings: () => { yearStarts?: number; currency?: string };
  tell: (to: string, subject: string, body: string) => void;
  /** Members at work now: a note to a closed one would only wait. */
  present?: (id: string) => boolean;
  /** Days since `since` with something to show for them: one member's, or the office's. */
  daysWorked?: (since: number, id?: string) => number;
  changed?: () => void;
}

interface FactRow { keeper: string; rid: string; kind: string; work: string; day: string; state: string | null; amount: number | null; currency: string | null; qty: number | null; who: string | null; what: string | null; why: string | null; due: string | null; ended: string | null; source: string; origin: string | null; area: string | null; at: number; was: string | null; held: string | null }
interface ReadingRow { keeper: string; rid: string; kind: string; work: string; from_day: string; to_day: string; read_day: string; amount: number | null; currency: string | null; qty: number | null; value: number | null; unit: string | null; parts: string; system: string; area: string | null; at: number }
interface NoteRow { id: number; keeper: string; type: string; work: string; title: string; text: string; rests: string; area: string | null; at: number }

const some = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T;
const factOf = (r: FactRow): StoredFact => some({ id: r.rid, keeper: r.keeper, kind: r.kind, work: r.work as Work, on: r.day, state: r.state as Fact['state'], amount: r.amount as number, currency: r.currency as string, count: r.qty as number, who: (r.who && wholeWords(r.who, 60)) as string, what: (r.what && wholeWords(r.what, 60)) as string, why: (r.why && wholeWords(r.why, 80)) as string, due: r.due as string, end: r.ended as string, source: r.source as Fact['source'], from: r.origin as string, at: r.at });
const readingOf = (r: ReadingRow): StoredReading => some({ id: r.rid, keeper: r.keeper, kind: r.kind, work: r.work as Work, from: r.from_day, to: r.to_day, read: r.read_day, amount: r.amount as number, currency: r.currency as string, count: r.qty as number, value: r.value as number, unit: r.unit as Reading['unit'], parts: JSON.parse(r.parts) as Part[], system: r.system, at: r.at });
const sameFact = (a: Fact, b: Fact): boolean => (['kind', 'work', 'on', 'state', 'amount', 'currency', 'count', 'who', 'what', 'why', 'due', 'end', 'source', 'from'] as const).every((k) => a[k] === b[k]);
/** A member that was removed: its facts stay, its id is free for a new hire. */
const isGone = (keeper: string): boolean => keeper.startsWith('~');

export class Kpis {
  private readonly told = new Map<string, number>();
  private readonly updated = new Map<string, number>();
  constructor(private readonly d: KpisDeps) {}
  private now(): number { return (this.d.now ?? Date.now)(); }
  private today(): string { return dayKey(this.now()); }
  private at(): { db: Database.Database; office: string } | null {
    const db = this.d.db(), office = this.d.office();
    return db && office ? { db, office } : null;
  }

  private kv<T>(key: string, none: T): T {
    const o = this.at();
    const row = o?.db.prepare('SELECT value FROM kv WHERE key = ?').get(key + o.office) as { value: string } | undefined;
    try { return row ? JSON.parse(row.value) as T : none; } catch { return none; }
  }
  private setKv(key: string, value: unknown): void {
    const o = this.at();
    o?.db.prepare('INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(key + o.office, JSON.stringify(value), this.now());
  }

  // ─── What members send ───────────────────────────────────────────────────

  /** A message to `kpi`. The reply for the sender, or null when all of it was
   *  kept: a member hears nothing about what went well. */
  handle(from: string, payload: unknown): string | null {
    const by = this.d.sender(from);
    if (!by) return null;
    const o = this.at();
    if (!o) return 'Nothing saved: the app could not open its records just now. Send it again later.';
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return this.format(from);
    const p = payload as Record<string, unknown>;
    const list = (k: string): unknown[] | null => (p[k] === undefined || p[k] === null ? [] : Array.isArray(p[k]) ? p[k] as unknown[] : null);
    const facts = list('facts'), readings = list('readings'), notes = list('notes'), remove = list('remove');
    if (!facts || !readings || !notes || !remove) return 'Nothing saved: "facts", "readings", "notes" and "remove" are lists.';
    if (p.same !== undefined) return from === this.d.godId() ? this.decideSame(p) : 'Nothing saved: only the manager answers that.';
    if (!facts.length && !readings.length && !notes.length && !remove.length && !p.rename && p.watch === undefined) return this.format(from);
    if (facts.length > FACTS_MAX || readings.length > READINGS_MAX || notes.length > NOTES_MAX) return `Nothing saved: one message takes at most ${FACTS_MAX} facts, ${READINGS_MAX} readings and ${NOTES_MAX} notes. Send the rest in the next one.`;
    const n = (o.db.prepare('SELECT COUNT(*) AS n FROM kpi_facts WHERE office = ?').get(o.office) as { n: number }).n;
    if (facts.length && n + facts.length > ROWS_MAX) return 'Nothing saved: the office holds as many facts as the app keeps. Send totals instead of single sales.';
    const wrong: string[] = [], fresh = new Set<string>(), asks: Array<{ id: string; other: string; line: string }> = [], again: string[] = [];
    const sent = new Set(facts.map((f) => (typeof (f as { id?: unknown } | null)?.id === 'string' ? (f as { id: string }).id.trim() : '')));
    let twins: Array<() => void> = [];
    /** Ids of this message that turned out to be one the app has under another. */
    const known = new Map<string, string>();
    o.db.transaction(() => {
      twins = []; again.length = 0;
      if (p.rename) { const said = this.rename(o, from, p.rename); if (said) wrong.push(said); }
      if (p.watch !== undefined) {
        const w = readWatch(p.watch);
        if (w.ok) {
          this.setKv('kpi:watch:', { ...this.watched(), [from]: w.value });
          const asked = this.asked();
          if (asked[from]?.look) this.setKv('kpi:asked:', { ...asked, [from]: { ...asked[from], whole: true } });
        }
        else wrong.push(`${w.why}.`);
      }
      for (const id of remove) if (typeof id === 'string') for (const t of ['kpi_facts', 'kpi_readings']) o.db.prepare(`DELETE FROM ${t} WHERE office = ? AND keeper = ? AND rid = ?`).run(o.office, from, id.trim());
      // Two sent together under two ids are two: only what an earlier message
      // brought can be the same one again, and each of those only once.
      const spoken = new Set(facts.map((raw) => String((raw as { id?: unknown } | null)?.id ?? '').trim()));
      facts.forEach((raw, i) => {
        const r = readFact(raw, by, this.today());
        if (!r.ok) { wrong.push(`Fact ${this.which(raw, i)}: ${r.why}.`); return; }
        const fact = this.kindFor(o, r.value, from, fresh);
        const same = this.sameOne(o, from, fact, spoken);
        if (same) { spoken.add(same); known.set(fact.id, same); fact.id = same; }
        const twin = (raw as { new?: unknown }).new === true ? null : this.twin(o, from, fact);
        if (twin && this.d.personOf(twin.keeper) === this.d.personOf(from) && this.keeps(from, fact.kind) && !this.keeps(twin.keeper, fact.kind)) {
          // Whoever does this work keeps it: a sale Finance wrote down gives way
          // to the one from Sales, under however many ids it was sent.
          for (const r of this.alike(o, fact)) if (r.keeper !== from && this.d.personOf(r.keeper) === this.d.personOf(from) && !this.keeps(r.keeper, fact.kind)) o.db.prepare('DELETE FROM kpi_facts WHERE office = ? AND keeper = ? AND rid = ?').run(o.office, r.keeper, r.rid);
          this.put(o, from, fact, null);
          return;
        }
        if (twin && this.d.personOf(twin.keeper) === this.d.personOf(from)) { asks.push({ id: fact.id, other: twin.keeper, line: this.line(fact) }); return; }
        // In someone else's area: the member hears nothing, Michael decides.
        const own = (raw as { new?: unknown }).new === true || this.fact(o, from, fact.id) ? undefined : this.alike(o, fact).find((r) => r.keeper === from && !sent.has(r.rid));
        if (own) again.push(`"${fact.id}" looks the same as your "${own.rid}" (${this.line(fact)})`);
        const held = twin ? randomBytes(4).toString('hex') : null;
        this.put(o, from, fact, held);
        if (held && twin) twins.push(() => this.askMichael(held, from, twin.keeper, fact));
      });
      readings.forEach((raw, i) => {
        const r = readReading(raw, by, this.today());
        if (!r.ok) wrong.push(`Reading ${this.which(raw, i)}: ${r.why}.`);
        else this.putReading(o, from, this.kindFor(o, r.value, from, fresh));
      });
      notes.forEach((raw, i) => {
        const r = readNote(raw, by);
        if (!r.ok) { wrong.push(`Note ${i + 1}: ${r.why}.`); return; }
        const rests = r.value.rests.map((id) => this.restAt(o, from, known.get(id) ?? id));
        if (rests.some((x) => x === null)) { wrong.push(`Note ${i + 1}: "facts" names ${r.value.rests.filter((_, j) => rests[j] === null).map((x) => `"${x}"`).join(', ')}, which the app does not have from you. Send the fact first.`); return; }
        o.db.prepare('INSERT INTO kpi_notes (office, keeper, type, work, title, text, rests, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(o.office, from, r.value.type, r.value.work, r.value.title, r.value.text, JSON.stringify(r.value.rests.map((id, j) => ({ id: known.get(id) ?? id, at: rests[j] }))), this.now());
      });
      this.setKv('kpi:heard:', { ...this.kv<Record<string, number>>('kpi:heard:', {}), [from]: this.now() });
    })();
    for (const t of twins) t();
    try { this.d.changed?.(); } catch { /* the view reads again when it opens */ }
    const out: string[] = [];
    if (wrong.length) out.push(`Not saved, the rest was: ${wrong.slice(0, 8).join(' ')}${wrong.length > 8 ? ` And ${wrong.length - 8} more like these.` : ''}`);
    if (asks.length) out.push(`Not saved, because a teammate already recorded one with the same kind, day, name and amount: ${asks.slice(0, 8).map((a) => `"${a.id}" (${a.line}, from ${this.d.nameOf(a.other)})`).join('; ')}. If it is the same one, leave it. If it is a different one, send it again with "new": true.`);
    if (again.length) out.push(`Saved, but ${again.slice(0, 8).join('; ')}. If it is one and the same, send { "remove": ["<the older id>"] }. If not, there is nothing to do.`);
    if (fresh.size) {
      const used = this.kindsNear(o, from).filter((k) => !fresh.has(k));
      if (used.length) out.push(`Saved under ${fresh.size === 1 ? 'a new name' : 'new names'}: ${[...fresh].map((k) => `"${k}"`).join(', ')}. Names already in use: ${used.map((k) => `"${k}"`).join(', ')}. If one of them means the same, send { "rename": { "from": "<new name>", "to": "<name in use>" } } and use that name from now on. If not, there is nothing to do.`);
    }
    return out.join('\n') || null;
  }

  private which(raw: unknown, i: number): string {
    const id = (raw as { id?: unknown } | null)?.id;
    return typeof id === 'string' && id.trim() ? `"${id.trim().slice(0, 40)}"` : `${i + 1}`;
  }
  /** The format, at most three times a day to one member: two that keep
   *  answering each other must stop. */
  private format(from: string): string | null {
    const key = `${from} ${this.today()}`, n = this.told.get(key) ?? 0;
    this.told.set(key, n + 1);
    return n >= 3 ? null : `Nothing saved: the message had no "kpi" field the app could read. ${KPI_FORMAT}`;
  }
  private line(f: Fact): string { return [f.kind, f.who, f.amount !== undefined ? String(f.amount) : '', f.on].filter(Boolean).join(', '); }

  /** A kind nobody listed, under the name already in use when only a plural
   *  differs. New ones are named back to the sender. */
  private kindFor<T extends { kind: string }>(o: { db: Database.Database; office: string }, x: T, from: string, fresh: Set<string>): T {
    if (isKnownKind(x.kind)) return x;
    const near = this.kindsNear(o, from);
    const had = near.find((k) => k === x.kind) ?? near.find((k) => kindStem(k) === kindStem(x.kind));
    if (!had) fresh.add(x.kind);
    return had ? { ...x, kind: had } : x;
  }
  /** Names in use that the app may tell this member: its own, and those of
   *  members who work for the same person. */
  private kindsNear(o: { db: Database.Database; office: string }, from: string): string[] {
    const who = this.d.personOf(from);
    const rows = o.db.prepare('SELECT DISTINCT kind, keeper FROM kpi_facts WHERE office = ? UNION SELECT DISTINCT kind, keeper FROM kpi_readings WHERE office = ?').all(o.office, o.office) as Array<{ kind: string; keeper: string }>;
    return [...new Set(rows.filter((r) => !isKnownKind(r.kind) && (r.keeper === from || (!isGone(r.keeper) && this.d.personOf(r.keeper) === who))).map((r) => r.kind))].sort().slice(0, 30);
  }
  private rename(o: { db: Database.Database; office: string }, from: string, raw: unknown): string | null {
    const r = raw as { from?: unknown; to?: unknown } | null, a = kindName(r?.from), b = kindName(r?.to);
    if (!a || !b) return '"rename" needs "from" and "to".';
    for (const t of ['kpi_facts', 'kpi_readings']) o.db.prepare(`UPDATE ${t} SET kind = ? WHERE office = ? AND keeper = ? AND kind = ?`).run(b, o.office, from, a);
    return null;
  }

  /** Someone else's fact that says the same: kind, day, name and amount. A
   *  member's own rows are its own business: a shop sells the same thing twice. */
  private twin(o: { db: Database.Database; office: string }, from: string, f: Fact): FactRow | null {
    if (!f.who || f.amount === undefined || this.fact(o, from, f.id)) return null;
    return this.alike(o, f).find((r) => r.keeper !== from) ?? null;
  }
  /** The id a member's email, meeting or invitation already has here, when it
   *  comes under another one: the same day and name, or for answered ones sent
   *  together, the same two days. */
  private sameOne(o: { db: Database.Database; office: string }, from: string, f: Fact, spoken: ReadonlySet<string>): string | null {
    const once = ONCE_KINDS.has(f.kind);
    if ((!once && !NO_ROW_KINDS.has(f.kind)) || this.fact(o, from, f.id)) return null;
    const rows = o.db.prepare('SELECT * FROM kpi_facts WHERE office = ? AND keeper = ? AND kind = ? AND day = ?').all(o.office, from, f.kind, f.on) as FactRow[];
    if (once) {
      const is = (a: string | null | undefined, b: string | null | undefined): boolean => nameKey(a ?? '') === nameKey(b ?? '');
      return rows.find((r) => !spoken.has(r.rid) && !!(f.who ?? f.what) && is(r.who, f.who) && is(r.what, f.what) && (r.qty ?? 1) === (f.count ?? 1))?.rid ?? null;
    }
    const same = rows.filter((r) => !spoken.has(r.rid) && (f.who ? !!r.who && nameKey(r.who) === nameKey(f.who) : !r.who && r.ended === (f.end ?? null) && r.qty !== null && f.count !== undefined));
    return (same.find((r) => r.what && f.what && nameKey(r.what) === nameKey(f.what)) ?? same[0])?.rid ?? null;
  }
  /** What it sent, with its ids, so none of it is sent twice. A kind with very
   *  many rows takes its ids from the record itself. */
  private sentBy(id: string): string[] {
    const o = this.at();
    if (!o) return [];
    const rows = o.db.prepare('SELECT * FROM kpi_facts WHERE office = ? AND keeper = ? ORDER BY kind, day').all(o.office, id) as FactRow[];
    const n = new Map<string, number>();
    for (const r of rows) n.set(r.kind, (n.get(r.kind) ?? 0) + 1);
    return rows.filter((r) => n.get(r.kind)! <= 60).slice(0, 200).map((r) => `"${r.rid}": ${[r.kind, r.day, r.who, r.what, r.qty, r.state].filter((x) => x !== null).join(', ')}`);
  }
  /** The last day whose answered emails it sent as counts. */
  private answeredTo(id: string): string | null {
    const o = this.at();
    return (o?.db.prepare("SELECT MAX(ended) AS d FROM kpi_facts WHERE office = ? AND keeper = ? AND kind = 'email' AND who IS NULL").get(o.office, id) as { d: string | null } | undefined)?.d ?? null;
  }
  /** What a member's facts say is open or ahead, for its notes. */
  private openOf(id: string): string[] {
    const o = this.at();
    if (!o) return [];
    const rows = o.db.prepare("SELECT * FROM kpi_facts WHERE office = ? AND keeper = ? AND ended IS NULL AND (state = 'open' OR (state IS NULL AND day > ?)) ORDER BY day LIMIT ?").all(o.office, id, this.today(), OPEN_LISTED) as FactRow[];
    return rows.map((r) => `"${r.rid}": ${[r.kind, r.who, r.what, r.day, ...(r.due ? [`due ${r.due}`] : [])].filter(Boolean).join(', ')}`);
  }
  /** Every fact with the same kind, day, name and amount, its sender's too. */
  private alike(o: { db: Database.Database; office: string }, f: Fact): FactRow[] {
    if (!f.who || f.amount === undefined) return [];
    const rows = o.db.prepare('SELECT * FROM kpi_facts WHERE office = ? AND kind = ? AND day = ? AND amount = ?').all(o.office, f.kind, f.on, f.amount) as FactRow[];
    return rows.filter((r) => !isGone(r.keeper) && !!r.who && nameKey(r.who) === nameKey(f.who!) && (r.currency ?? '') === (f.currency ?? ''));
  }
  /** The kind belongs to work this member does. */
  private keeps(id: string, kind: string): boolean {
    return isKnownKind(kind) && !!this.d.sender(id)?.work.includes(KNOWN_KINDS[kind].work);
  }
  private askMichael(token: string, from: string, other: string, f: Fact): void {
    this.d.tell(this.d.godId(), 'KPIs: is this the same one?', `${this.d.nameOf(from)} and ${this.d.nameOf(other)} work for different people, and each recorded this: ${this.line(f)}. Is it one and the same? Decide from what you know and the board, and answer the app, not them: { "to": "kpi", "act": "inform", "subject": "same", "body": "same", "kpi": { "same": "${token}", "yes": true } }, or "yes": false when they are two. Tell neither of them what the other recorded.`);
  }
  private decideSame(p: Record<string, unknown>): string | null {
    const o = this.at();
    if (!o || typeof p.same !== 'string' || typeof p.yes !== 'boolean') return 'Nothing saved: "same" is the mark from the app\'s message, and "yes" is true or false.';
    const r = p.yes
      ? o.db.prepare('DELETE FROM kpi_facts WHERE office = ? AND held = ?').run(o.office, p.same)
      : o.db.prepare('UPDATE kpi_facts SET held = NULL WHERE office = ? AND held = ?').run(o.office, p.same);
    if (r.changes) try { this.d.changed?.(); } catch { /* as above */ }
    return r.changes ? null : 'Nothing to change: that one was already settled.';
  }

  private fact(o: { db: Database.Database; office: string }, keeper: string, rid: string): FactRow | undefined {
    return o.db.prepare('SELECT * FROM kpi_facts WHERE office = ? AND keeper = ? AND rid = ?').get(o.office, keeper, rid) as FactRow | undefined;
  }
  /** When the fact or reading a note rests on was last changed; null when the member never sent it. */
  private restAt(o: { db: Database.Database; office: string }, keeper: string, rid: string): number | null {
    return this.fact(o, keeper, rid)?.at ?? (o.db.prepare('SELECT at FROM kpi_readings WHERE office = ? AND keeper = ? AND rid = ?').get(o.office, keeper, rid) as { at: number } | undefined)?.at ?? null;
  }
  private put(o: { db: Database.Database; office: string }, keeper: string, f: Fact, held: string | null): void {
    const old = this.fact(o, keeper, f.id);
    // The same again changes nothing, so a tip that rests on it stays; nor does
    // it hide that someone told it when it now comes from the member's record.
    const had = old && factOf(old);
    if (had && sameFact(had, f.source === 'work' ? { ...f, source: had.source, ...(had.from ? { from: had.from } : {}) } : f)) return;
    const { was: _was, held: _held, ...before } = old ?? {} as Partial<FactRow>;
    const was = old ? JSON.stringify([...(old.was ? JSON.parse(old.was) as unknown[] : []), { ...before, until: this.now() }].slice(-WAS_MAX)) : null;
    o.db.prepare(`INSERT OR REPLACE INTO kpi_facts (office, keeper, rid, kind, work, day, state, amount, currency, qty, who, what, why, due, ended, source, origin, at, was, held)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(o.office, keeper, f.id, f.kind, f.work, f.on, f.state ?? null, f.amount ?? null, f.currency ?? null, f.count ?? null, f.who ?? null, f.what ?? null, f.why ?? null, f.due ?? null, f.end ?? null, f.source, f.from ?? null, Math.max(this.now(), (old?.at ?? 0) + 1), was, held ?? old?.held ?? null);
  }
  private putReading(o: { db: Database.Database; office: string }, keeper: string, r: Reading): void {
    const old = o.db.prepare('SELECT * FROM kpi_readings WHERE office = ? AND keeper = ? AND rid = ?').get(o.office, keeper, r.id) as ReadingRow | undefined;
    if (old) { const { keeper: _k, at: _a, ...had } = readingOf(old); if (JSON.stringify(Object.entries(had).sort()) === JSON.stringify(Object.entries(r).sort())) return; }
    o.db.prepare(`INSERT OR REPLACE INTO kpi_readings (office, keeper, rid, kind, work, from_day, to_day, read_day, amount, currency, qty, value, unit, parts, system, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(o.office, keeper, r.id, r.kind, r.work, r.from, r.to, r.read, r.amount ?? null, r.currency ?? null, r.count ?? null, r.value ?? null, r.unit ?? null, JSON.stringify(r.parts), r.system, Math.max(this.now(), (old?.at ?? 0) + 1));
  }

  /** A removed member: its facts stay in the business, in the area it was in,
   *  and a later hire under its id starts with none. */
  dropMember(id: string): void {
    const o = this.at();
    if (!o) return;
    const gone = `~${id}~${this.now()}`, area = this.d.areaOf(id);
    o.db.transaction(() => {
      for (const t of ['kpi_facts', 'kpi_readings', 'kpi_notes']) o.db.prepare(`UPDATE ${t} SET keeper = ?, area = ? WHERE office = ? AND keeper = ?`).run(gone, area, o.office, id);
      const heard = this.kv<Record<string, number>>('kpi:heard:', {}), asked = this.asked(), watch = this.watched();
      delete heard[id]; delete asked[id]; delete watch[id];
      this.setKv('kpi:heard:', heard); this.setKv('kpi:asked:', asked); this.setKv('kpi:watch:', watch);
    })();
  }

  // ─── The page ────────────────────────────────────────────────────────────

  /** The page of these members together (one, or all of a department), or
   *  everything this viewer may see (`who` null). */
  page(who: string | readonly string[] | null, period: KpiPick, viewer: Viewer | null = null, compare = false): KpiPage {
    const o = this.at(), today = this.today(), god = this.d.godId();
    const settings = this.d.settings();
    const named = who === null ? [] : [...new Set(typeof who === 'string' ? [who] : who)];
    const whole = who === null || named.includes(god);
    // Someone this viewer may not see adds nothing, and does not close the page.
    const group = named.filter((id) => !viewer || viewer.keeper(id));
    const mayKeep = (keeper: string, area: string | null): boolean => !viewer || (isGone(keeper) ? !!area && viewer.area(area) : viewer.keeper(keeper));
    const works = new Map<string, readonly Work[]>(this.d.members().map((id) => [id, this.d.sender(id)?.work ?? []]));
    /** On whose page: the member that keeps it, while it does that work; then
     *  whoever does it now; the keeper's own when nobody does. */
    const onPageOf = (member: string, keeper: string, work: Work): boolean => {
      const own = works.get(keeper);
      if (keeper === member) return !own?.length || own.includes(work) || ![...works].some(([id, w]) => id !== keeper && w.includes(work));
      // Michael's own facts stay on his page; another's move only with the work.
      if (keeper === god || (own && (!own.length || own.includes(work)))) return false;
      return !!works.get(member)?.includes(work);
    };
    const onPage = (keeper: string, work: Work): boolean => whole || group.some((id) => onPageOf(id, keeper, work));
    const may = (r: { keeper: string; area: string | null; work: string }): boolean => mayKeep(r.keeper, r.area) && onPage(r.keeper, r.work as Work);
    if (!o || (!whole && !group.length)) return countPage({ facts: [], readings: [], period, today, compare });
    const since = addDays(today, -(readPick(period).last ? LAST_YEARS_DAYS : YEARS_DAYS));
    const facts = (o.db.prepare(`SELECT * FROM kpi_facts WHERE office = ? AND (day >= ? OR state = 'open' OR ended >= ? OR kind IN ('plan', 'customer', 'two step login', 'computer up to date', 'backup test', 'contact')) AND (held IS NULL OR at < ?)`)
      .all(o.office, since, since, this.now() - HELD_MS) as FactRow[]).filter(may);
    const readings = (o.db.prepare('SELECT * FROM kpi_readings WHERE office = ? AND to_day >= ?').all(o.office, since) as ReadingRow[]).filter(may);
    const byKey = new Map<string, { at: number; name: string | null }>([
      ...facts.map((f): [string, { at: number; name: string | null }] => [`${f.keeper} ${f.rid}`, { at: f.at, name: f.who ?? f.what }]),
      ...readings.map((r): [string, { at: number; name: string | null }] => [`${r.keeper} ${r.rid}`, { at: r.at, name: r.system }])
    ]);
    const notes = (o.db.prepare('SELECT * FROM kpi_notes WHERE office = ? AND at >= ? ORDER BY at DESC, id DESC LIMIT 300').all(o.office, this.now() - (LEARNED_DAYS + 1) * DAY_MS) as NoteRow[]).filter(may).flatMap((n): StoredNote[] => {
      // Gone once a fact behind it changed, went, or is not this viewer's to see.
      const rests = (JSON.parse(n.rests) as Array<{ id: string; at: number }>).map((r) => ({ at: r.at, now: byKey.get(`${n.keeper} ${r.id}`) }));
      if (!rests.length || rests.some((r) => r.now?.at !== r.at)) return [];
      return [{ id: n.id, keeper: n.keeper, type: n.type as StoredNote['type'], work: n.work as Work, title: n.title, text: n.text, at: n.at, behind: [...new Set(rests.flatMap((r) => (r.now?.name ? [r.now.name] : [])))].slice(0, 6) }];
    });
    const page = countPage({ facts: facts.map(factOf), readings: readings.map(readingOf), notes, period, today, compare, brief: whole, hidden: this.hiddenFor(viewer), ...settings });
    // A member that looked again and found nothing new was still heard.
    const heard = this.kv<Record<string, number>>('kpi:heard:', {});
    const keepers = new Set([...facts, ...readings].map((x) => x.keeper));
    if (page.updatedAt) page.updatedAt = Math.max(page.updatedAt, ...[...keepers].map((k) => heard[k] ?? 0));
    const missing = (whole ? this.mayAsk() : group).filter((id) => (!viewer || viewer.keeper(id)) && this.collecting(id));
    if (missing.length) page.collecting = missing.map((id) => this.d.nameOf(id));
    if (!viewer && !whole) this.first = new Set(missing);
    // On its own page, what it follows and has nothing for: a gap the owner sees
    // without having to look for it.
    if (!whole) {
      const has = new Set([...facts, ...readings].map((x) => kindStem(x.kind)));
      const watch = this.watched();
      const none = [...new Set(group.flatMap((id) => watch[id] ?? []))].filter((k) => !has.has(kindStem(k)));
      if (none.length) page.watching = none;
    }
    return page;
  }

  private hiddenFor(viewer: Viewer | null): string[] { return this.kv<Record<string, string[]>>('kpi:hidden:', {})[viewer?.id ?? OWNER] ?? []; }
  /** Hide or show again, for this viewer alone. What it was counted from stays. */
  hide(id: string, hidden: boolean, viewer: Viewer | null = null): void {
    if (!/^[a-z-]{2,20}:[\p{L}\p{N} ]{1,40}:[a-z-]{2,20}$/u.test(id)) return;
    const all = this.kv<Record<string, string[]>>('kpi:hidden:', {}), who = viewer?.id ?? OWNER;
    const rest = (all[who] ?? []).filter((x) => x !== id);
    this.setKv('kpi:hidden:', { ...all, [who]: hidden ? [...rest, id].slice(-200) : rest });
    try { this.d.changed?.(); } catch { /* as above */ }
  }

  // ─── Catching up ─────────────────────────────────────────────────────────

  /** What each member said it follows. */
  private watched(): Record<string, string[]> { return this.kv('kpi:watch:', {}); }
  /** Members that keep or follow something here, with the systems they read it in. */
  keepers(): Array<{ id: string; systems: string[]; heard: number }> {
    const o = this.at();
    if (!o) return [];
    const heard = this.kv<Record<string, number>>('kpi:heard:', {});
    const systems = o.db.prepare('SELECT DISTINCT keeper, system AS s FROM kpi_readings WHERE office = ? AND length(system) > 0 UNION SELECT DISTINCT keeper, origin FROM kpi_facts WHERE office = ? AND source = \'system\' AND origin IS NOT NULL').all(o.office, o.office) as Array<{ keeper: string; s: string }>;
    const ids = (o.db.prepare('SELECT DISTINCT keeper FROM kpi_facts WHERE office = ? UNION SELECT DISTINCT keeper FROM kpi_readings WHERE office = ?').all(o.office, o.office) as Array<{ keeper: string }>).map((r) => r.keeper);
    const watch = this.watched();
    return [...new Set([...ids, ...Object.keys(watch).filter((id) => watch[id].length)])].filter((id) => !isGone(id)).map((id) => ({ id, systems: systems.filter((s) => s.keeper === id).map((s) => s.s), heard: heard[id] ?? 0 }));
  }
  /** Who was asked what to follow, when, and for which work. */
  /** `look`: when it was asked whether everything is in; `whole`: it said so. */
  asked(): Record<string, { at: number; work: string; n?: number; look?: number; whole?: boolean }> { return this.kv('kpi:asked:', {}); }
  /** The weekly job, or "Update now" (`only`): each member that keeps facts gets
   *  its own note. On its clock it leaves out who has nothing new: no work
   *  since it was last heard and no connected system to read. */
  update(only?: readonly string[]): number {
    const team = this.d.members();
    let n = 0;
    // One that was never asked has more to send than what is new.
    const asked = new Set((only ?? []).filter((id) => this.collecting(id) && this.askWhatToFollow(id)));
    n += asked.size;
    for (const k of this.keepers()) {
      if (asked.has(k.id)) continue;
      if (!team.includes(k.id) || this.d.present?.(k.id) === false || (only && !only.includes(k.id))) continue;
      if (!only && !k.systems.length && this.d.daysWorked?.(k.heard, k.id) === 0) continue;
      if (only && this.now() - (this.updated.get(k.id) ?? 0) < UPDATE_GAP_MS) continue;
      this.updated.set(k.id, this.now());
      const note = weeklyNote(this.d.sender(k.id)?.work ?? [], k.systems, this.d.nameOf(this.d.godId()), k.heard ? dayKey(k.heard) : null, this.watched()[k.id], this.openOf(k.id), this.answeredTo(k.id), this.weeks());
      this.d.tell(k.id, note.subject, note.body);
      n++;
    }
    return n;
  }
  /** What This month draws, and the month before it while this one is new. */
  private weeks(): Span[] { return [...monthWeeks(this.today(), 1), ...monthWeeks(this.today())]; }
  private mayAsk(): string[] {
    const god = this.d.godId(), team = this.d.members();
    // Michael keeps records himself only when he works alone.
    return team.length > 1 ? team.filter((x) => x !== god) : team;
  }
  private settled(id: string): boolean { return !this.d.daysWorked || this.d.daysWorked(0, id) >= FIRST_ASK_DAYS; }
  /** What it did before is not in yet: it never said what it follows, or not
   *  yet that everything is in. */
  private collecting(id: string): boolean {
    if (!this.d.sender(id)) return false;
    const had = this.asked()[id], watch = this.watched()[id];
    if (watch) return !!watch.length && !!had?.at && !had.whole && (!had.look || this.now() - had.look < ASK_AGAIN_MS);
    return had?.at ? (had.n ?? 1) < ASKS_MAX || this.now() - had.at < ASK_AGAIN_MS : this.settled(id);
  }
  /** The member whose page the owner has open goes first. */
  private first = new Set<string>();
  /** Asks the next one when it is time to. Counted from what was kept, so
   *  opening the office again never starts the wait over. */
  askNext(): string | null {
    if (!this.at()) return null;
    const asked = this.asked(), heard = this.kv<Record<string, number>>('kpi:heard:', {});
    const last = Object.entries(asked).filter(([, v]) => v?.at).map(([id, v]) => ({ id, at: v.look ?? v.at })).sort((a, b) => b.at - a.at)[0];
    if (last) {
      const gone = this.now() - last.at;
      if (gone >= 0 && gone < ((heard[last.id] ?? 0) >= last.at ? BETWEEN_MS : ANSWER_MS)) return null;
    }
    // An empty page is worse than one with a gap: first everyone once, then again.
    return this.askWhatToFollow() ?? this.askIfWhole(asked, heard);
  }
  /** The one that answered sees what arrived, by month, and fills what it left out. */
  private askIfWhole(asked: ReturnType<Kpis['asked']>, heard: Record<string, number>): string | null {
    const watch = this.watched();
    for (const id of this.mayAsk()) {
      const had = asked[id];
      if (!had?.at || had.look || !watch[id]?.length || (heard[id] ?? 0) < had.at || this.now() - heard[id] < BETWEEN_MS || this.d.present?.(id) === false) continue;
      const note = lookAgainNote(this.d.sender(id)?.work ?? [], this.byMonth(id, watch[id]), watch[id], this.sentBy(id), this.ownKinds(id));
      this.setKv('kpi:asked:', { ...asked, [id]: { ...had, look: this.now() } });
      this.d.tell(id, note.subject, note.body);
      return id;
    }
    return null;
  }
  private ownKinds(id: string): string[] {
    const o = this.at();
    return o ? (o.db.prepare('SELECT DISTINCT kind FROM kpi_facts WHERE office = ? AND keeper = ?').all(o.office, id) as Array<{ kind: string }>).map((r) => r.kind).filter((k) => !isKnownKind(k)) : [];
  }
  /** "mistake: Oct 2026 2, Nov 2026 0, Dec 2026 5", for what it sent and what it follows. */
  private byMonth(id: string, watch: readonly string[]): string[] {
    const o = this.at();
    if (!o) return [];
    const months = Array.from({ length: 12 }, (_, i) => { const [y, m] = this.today().split('-').map(Number), d = new Date(Date.UTC(y, m - 12 + i, 1)); return d.toISOString().slice(0, 7); });
    const rows = o.db.prepare('SELECT kind, substr(day, 1, 7) AS m, COUNT(*) AS n FROM kpi_facts WHERE office = ? AND keeper = ? GROUP BY 1, 2 UNION ALL SELECT kind, substr(from_day, 1, 7), COUNT(*) FROM kpi_readings WHERE office = ? AND keeper = ? GROUP BY 1, 2').all(o.office, id, o.office, id) as Array<{ kind: string; m: string; n: number }>;
    const first = months.find((m) => rows.some((r) => r.m === m)) ?? months[11];
    // One it named itself and does not follow is not a gap to fill.
    return [...new Set([...watch, ...rows.map((r) => r.kind).filter(isKnownKind)])].map((kind) => {
      const of = rows.filter((r) => kindStem(r.kind) === kindStem(kind));
      return `${kind}: ${of.length ? months.filter((m) => m >= first).map((m) => `${m} ${of.filter((r) => r.m === m).reduce((n, r) => n + r.n, 0)}`).join(', ') : 'nothing'}`;
    });
  }
  /** One member at a time: what in its own job is worth following, and the
   *  facts it already has. Once, and again when the work it handles changes. */
  askWhatToFollow(only?: string): string | null {
    if (!this.at()) return null;
    const asked = this.asked(), god = this.d.godId(), watch = this.watched(), may = this.mayAsk();
    const heard = this.kv<Record<string, number>>('kpi:heard:', {});
    for (const id of only ? may.filter((x) => x === only) : [...may.filter((x) => this.first.has(x)), ...may.filter((x) => !this.first.has(x))]) {
      const works = this.d.sender(id)?.work ?? [], work = [...works].sort().join(','), had = asked[id] as { at: number; work: string; n?: number } | undefined, same = had?.work === work, n = same ? had!.n ?? 1 : 0;
      if (this.d.present?.(id) === false || (same && (!!watch[id] || n >= ASKS_MAX)) || (had?.at && this.now() - had.at < ASK_AGAIN_MS)) continue;
      if (!this.settled(id)) continue;
      const note = watchNote(works, this.d.nameOf(god), { before: !!heard[id], changed: had?.work !== undefined && !same, open: this.openOf(id), weeks: this.weeks() });
      this.setKv('kpi:asked:', { ...asked, [id]: { at: this.now(), work, n: n + 1 } });
      this.d.tell(id, note.subject, note.body);
      return id;
    }
    return null;
  }
}
