/**
 * The office's end of the connection (docs/designs/office-for-several-people.md,
 * steps 8 and 9). It listens on the office's own network while someone has
 * joined or is invited, takes the callers the relay brings (main/relayWire.ts)
 * for people who may come from outside, and passes each request to
 * main/doorDesk.ts with the key of the computer that sent it. It decides
 * nothing itself.
 *
 * Callers from outside never count as local, and have limits of their own: a
 * line through the relay belongs to the one person whose meeting place it came
 * in at, so nobody there can take a place from anyone else.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { createSocket, type Socket } from 'node:dgram';
import { constants } from 'node:http2';
import { createServer, type Server, type Socket as NetSocket } from 'node:net';
import type { Duplex } from 'node:stream';
import { ASK_BYTES_MAX, DOOR_VERSION, type OfficePart, type OfficeView } from '../shared/officeDoor';
import type { DoorDesk } from './doorDesk';
import { ASK_MAX, answers, greetCaller, identity, isLocal, localNets, readBytes, readHead, sleep, within, writeBytes, writeHead, type Conn, type Identity } from './doorWire';

/** Where an employee's app asks "is my office here?" when its address changed. */
export const FIND_PORT = 47815;
/** A caller has this long to show its key. */
const GREET_MS = 4000;
/** A computer nobody knows is hung up on after this long. */
const STRANGER_MS = 8000;
/** Callers not known yet: at once, at once from one address, and in ten seconds from one address. */
const STRANGERS_MAX = 24;
const FROM_ONE_MAX = 4;
const FROM_ONE_RATE = 30;
const RATE_MS = 10_000;
const STREAMS_MAX = 12;
/** For the files of one message, on a slow line. */
const FILES_MS = 10 * 60_000;
/** Lines one computer may have: an app tries every address it knows at once. */
const LINES_MAX = 4;
/** A known computer that never asks what is going on is let go. */
const WATCH_MS = 10_000;
const LOOK_MS = 1500;
/** A quiet line still says something this often, so both ends notice a break. */
const BEAT_MS = 10_000;

/** The most of one part in one message, well under what an app takes at once. */
const PART_MAX = 5 * 1024 * 1024;
/** One part as it is sent: the oldest of a list that is far too long is left out. */
function fit(k: OfficePart, v: unknown): [unknown, string] {
  for (;;) {
    const s = JSON.stringify(v);
    if (!Array.isArray(v) || v.length < 2 || Buffer.byteLength(s) <= PART_MAX) return [v, s];
    v = k === 'turns' ? v.slice(Math.ceil(v.length / 4)) : v.slice(0, Math.floor(v.length * 3 / 4));
  }
}

export const findHash = (office: string, nonce: string, way: 'ask' | 'here'): string => createHash('sha256').update(`door-find\n${way}\n${office}\n${nonce}`).digest('hex');
const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export interface DoorServerDeps {
  desk: DoorDesk;
  /** The office's own key, kept locked to this computer. Null when it can't be read now. */
  secret: () => Promise<Buffer | null>;
  /** This computer can keep people apart (doorHost.ts). Asked at every open. */
  mayHost: () => Promise<boolean>;
  port: () => number | undefined;
  keepPort: (port: number) => void;
  log: (e: Record<string, unknown>) => void;
}
/** Someone calling: `from` is the address, or whose meeting place at the relay. */
interface Caller { raw: Duplex; from: string; outsideOf?: string; kept?: () => void }
interface Line {
  conn: Conn; key: string; personId: string | null; wake: () => void;
  outsideOf?: string;
  /** The stream it hears changes on, once it watches. */
  watching?: Duplex;
}

export class DoorServer {
  private server: Server | null = null;
  private me: Identity | null = null;
  private finder: Socket | null = null;
  private port = 0;
  private lines = new Set<Line>();
  /** Callers that have not shown a known key yet, the oldest first. */
  private strangers = new Set<Caller>();
  private callers = new Set<Caller>();
  /** When each address called lately. */
  private lately = new Map<string, number[]>();
  /** People with a copy of a file on its way. */
  private sending = new Set<string>();
  private starting: Promise<boolean> | null = null;
  private stopped = false;
  private closing: Promise<void> | null = null;
  constructor(private readonly deps: DoorServerDeps) {}

  /** The office's id: what a computer checks it is talking to. */
  officeId(): string { return this.me?.id ?? ''; }
  addresses(): string[] { return localNets().map((n) => `${n.address}:${this.port}`); }
  isOpen(): boolean { return !!this.server; }

  /** Listen, unless it already does. Where people can't be kept apart it
   *  closes instead, whoever joined before. */
  async open(): Promise<boolean> {
    this.stopped = false;
    if (!(await this.deps.mayHost())) { await this.close(); return false; }
    if (this.stopped) return false;
    if (this.server) return true;
    return (this.starting ??= this.start().catch((e) => { console.error('[door] open', e); return false; }).finally(() => { this.starting = null; }));
  }
  private async start(): Promise<boolean> {
    // The last one still has its port.
    if (this.closing) await this.closing;
    const key = await this.deps.secret();
    if (!key) return false;
    const me = identity(key);
    let port = this.deps.port() ?? randomInt(49152, 65000);
    let server: Server | null = null;
    for (let i = 0; !server; i++) {
      const s = createServer({ noDelay: true }, (c) => this.local(me, c));
      try { await new Promise<void>((ok, no) => { s.once('error', no); s.listen(port, '0.0.0.0', () => { s.off('error', no); ok(); }); }); server = s; } catch (e) { if (i >= 5) throw e; port = randomInt(49152, 65000); }
    }
    server.on('error', (e) => console.error('[door] server', e));
    if (this.stopped) { server.close(); return false; }
    this.server = server;
    this.port = port;
    this.me = me;
    if (port !== this.deps.port()) this.deps.keepPort(port);
    this.find();
    this.deps.log({ kind: 'door-open' });
    return true;
  }
  close(): Promise<void> {
    this.stopped = true;
    const server = this.server;
    if (!server) return this.closing ?? Promise.resolve();
    this.server = null;
    this.finder?.close();
    this.finder = null;
    return (this.closing = (async () => {
      const done = new Promise<void>((r) => server.close(() => r()));
      // Often it closes because the last person was signed out: they hear it.
      await Promise.all([...this.lines].map((l) => this.endLine(l)));
      for (const c of [...this.callers]) c.raw.destroy();
      await done;
      this.deps.log({ kind: 'door-closed' });
    })().finally(() => { this.closing = null; }));
  }
  private hangUp(l: Line): void { this.lines.delete(l); l.conn.destroy(); l.wake(); }
  /** Hangs up, and first says so to someone who may not be here any more:
   *  their app then clears its screen instead of waiting for the office. */
  private async endLine(l: Line): Promise<void> {
    let out = false;
    try { out = !!l.personId && this.deps.desk.personOf(l.key)?.id !== l.personId; } catch { /* can't be read now: only closed */ }
    // Nothing more is taken from it from here on.
    this.lines.delete(l);
    if (out && l.watching) {
      const st = l.watching;
      await within((async () => { await writeHead(st, { ok: false, why: 'unknown' }); st.end(); await new Promise<void>((r) => { l.conn.once('close', () => r()); }); })(), 1000).catch(() => undefined);
    }
    this.hangUp(l);
  }

  /** Who may be here changed: whoever may not is cut off now. */
  recheck(): void {
    for (const l of [...this.lines]) {
      if (!l.personId) continue;
      let now: string | null = null;
      try { now = this.deps.desk.personOf(l.key)?.id ?? null; } catch { /* can't be read now: closed */ }
      // From outside, and no longer allowed there: only hung up on. On the
      // office's own network they still come in.
      if (now === l.personId && l.outsideOf && !this.deps.desk.room(now)) { this.hangUp(l); continue; }
      if (now !== l.personId) void this.endLine(l); else l.wake();
    }
  }
  /** Something they see may have changed. */
  wake(): void { for (const l of this.lines) l.wake(); }

  /** A caller on the office's own network, or this computer. */
  private local(me: Identity, c: NetSocket): void {
    c.on('error', () => undefined);
    const from = c.remoteAddress ?? '';
    if (!this.server || !isLocal(from)) { c.destroy(); return; }
    this.greet(me, { raw: c, from });
  }
  /** A caller the relay brought to this person's meeting place. */
  outside(raw: Duplex & { kept?: () => void }, personId: string): void {
    raw.on('error', () => undefined);
    if (!this.server || !this.me) { raw.destroy(); return; }
    this.greet(this.me, { raw, from: `outside ${personId}`, outsideOf: personId, kept: () => raw.kept?.() });
  }
  private greet(me: Identity, c: Caller): void {
    const now = Date.now();
    const calls = (this.lately.get(c.from) ?? []).filter((t) => t > now - RATE_MS);
    if (calls.length >= FROM_ONE_RATE) { c.raw.destroy(); return; }
    calls.push(now);
    this.lately.set(c.from, calls);
    if (this.lately.size > 500) for (const [k, v] of this.lately) if (v[v.length - 1] <= now - RATE_MS) this.lately.delete(k);
    // Full: the one that waited longest goes, so nobody can hold every place.
    // First among those from the same address, then, on the network, among all.
    const same = [...this.strangers].filter((x) => x.from === c.from && !x.raw.destroyed);
    if (same.length >= FROM_ONE_MAX) same[0].raw.destroy();
    const near = [...this.strangers].filter((x) => !x.outsideOf && !x.raw.destroyed);
    if (!c.outsideOf && near.length >= STRANGERS_MAX) near[0].raw.destroy();
    this.callers.add(c);
    this.strangers.add(c);
    // Whoever never becomes known is let go.
    const t = setTimeout(() => { if (this.strangers.has(c)) c.raw.destroy(); }, STRANGER_MS);
    c.raw.once('close', () => { clearTimeout(t); this.callers.delete(c); this.strangers.delete(c); });
    greetCaller(me, c.raw, STREAMS_MAX, GREET_MS, (conn, key) => { try { this.serve(conn, key, c); } catch (e) { console.error('[door] caller', (e as Error)?.message ?? e); c.raw.destroy(); } });
  }

  private serve(conn: Conn, key: string, c: Caller): void {
    const person = this.deps.desk.personOf(key);
    let wake: () => void = () => undefined;
    const line: Line = { conn, key, personId: person?.id ?? null, wake: () => wake(), ...(c.outsideOf ? { outsideOf: c.outsideOf } : {}) };
    if (person) {
      // Someone else's meeting place, or theirs no more.
      if (c.outsideOf && (c.outsideOf !== person.id || !this.deps.desk.room(person.id))) { c.raw.destroy(); return; }
      // Known: it no longer counts against the few unknown ones.
      this.strangers.delete(c);
      c.kept?.();
      const theirs = [...this.lines].filter((l) => l.key === key);
      for (const l of theirs.slice(0, Math.max(0, theirs.length - LINES_MAX + 1))) this.hangUp(l);
      const t = setTimeout(() => { if (!line.watching) this.hangUp(line); }, WATCH_MS);
      conn.once('close', () => clearTimeout(t));
      this.deps.desk.seen(person.id, true);
    }
    this.lines.add(line);
    let open = 0;
    conn.on('stream', (st) => {
      st.on('error', () => undefined);
      if (!this.lines.has(line) || open >= (line.personId ? STREAMS_MAX : 1)) { st.close(constants.NGHTTP2_REFUSED_STREAM); return; }
      open++;
      void (async () => {
        try {
          st.respond({ ':status': 200 });
          const m = await within(readHead(st, ASK_MAX), STRANGER_MS);
          if (m.do === 'watch' && m.v === DOOR_VERSION) { await this.watch(line, st, (w) => { wake = w; }, m.can); return; }
          // One copy at a time: it is held here until they have taken it.
          const copy = line.personId && (m.do === 'download' || m.do === 'attachment') ? line.personId : null;
          if (copy && this.sending.has(copy)) { await writeHead(st, { ok: false, why: 'busy' }); st.end(); return; }
          if (copy) this.sending.add(copy);
          // Files with a message: only from someone who joined, one lot at a
          // time, and never more than they said.
          const size = line.personId && m.do === 'ask' && Array.isArray(m.files) ? m.files.reduce((n: number, f: { size?: unknown } | null) => n + (Number.isInteger(f?.size) && (f!.size as number) > 0 ? f!.size as number : NaN), 0) : 0;
          if (!(size <= ASK_BYTES_MAX)) { await writeHead(st, { ok: false, why: 'big' }); st.end(); return; }
          const lot = size ? `files ${line.personId}` : null;
          if (lot && this.sending.has(lot)) { await writeHead(st, { ok: false, why: 'busy' }); st.end(); return; }
          if (lot) this.sending.add(lot);
          try {
            const bytes = size ? await within(readBytes(st, size), FILES_MS) : undefined;
            const r = await this.deps.desk.handle(key, m, { office: this.officeId(), ...(line.outsideOf ? { outsideOf: line.outsideOf } : {}) }, bytes);
            await writeHead(st, r.head);
            if (r.bytes) await writeBytes(st, r.bytes);
            st.end();
          } finally { if (copy) this.sending.delete(copy); if (lot) this.sending.delete(lot); }
          if (m.do === 'leave') { await sleep(300); this.recheck(); }
        } catch (e) {
          if (!st.destroyed) { console.error('[door] request', (e as Error)?.message ?? e); st.close(constants.NGHTTP2_INTERNAL_ERROR); }
        } finally { open--; }
      })();
    });
    conn.once('close', () => {
      this.lines.delete(line);
      wake();
      if (line.personId && ![...this.lines].some((l) => l.personId === line.personId)) this.deps.desk.seen(line.personId, false);
    });
  }

  /** Sends each part of what they see when it changed, for as long as they are here. */
  private async watch(line: Line, send: Duplex, onWake: (w: () => void) => void, can?: unknown): Promise<void> {
    if (!line.personId) { await writeHead(send, { ok: false, why: 'unknown' }); send.end(); return; }
    // Their app came back: the line it had is gone. Not before it asks, so a
    // connection it gave up on never ends the one it uses.
    for (const l of [...this.lines]) if (l !== line && l.personId === line.personId) this.hangUp(l);
    line.watching = send;
    this.deps.desk.appCan(line.personId, can);
    const sent = new Map<OfficePart, string>();
    let last = 0;
    let room: string | null | undefined;
    while (this.lines.has(line)) {
      const woken = new Promise<void>((r) => onWake(r));
      const me = this.deps.desk.personOf(line.key);
      if (me?.id !== line.personId) { void this.endLine(line); return; }
      const view: OfficeView | null = this.deps.desk.view(me.id);
      if (!view) break;
      const parts: Partial<OfficeView> = {};
      let all = 0;
      for (const k of Object.keys(view) as OfficePart[]) {
        const [part, s] = fit(k, view[k]);
        if (sent.get(k) === s) continue;
        sent.set(k, s);
        all += Buffer.byteLength(s);
        (parts as Record<string, unknown>)[k] = part;
      }
      // Where to find the office from outside, once they may.
      const at = this.deps.desk.room(me.id);
      const moved = !!at && at !== room;
      room = at;
      if (moved || Object.keys(parts).length || Date.now() - last > BEAT_MS) {
        last = Date.now();
        // Usually one message; a very large view goes part by part.
        const each = all > PART_MAX ? Object.entries(parts).map(([k, v]) => ({ [k]: v })) : [parts];
        for (const p of each) await writeHead(send, { ok: true, parts: p, ...(moved ? { room: at } : {}) });
        // A laptop that was closed or left the network says nothing: they are away.
        if (!Object.keys(parts).length && !(await answers(line.conn, BEAT_MS))) break;
      }
      await Promise.race([woken, sleep(LOOK_MS)]);
    }
    // Being told goodbye: endLine hangs up.
    if (this.lines.has(line)) this.hangUp(line);
  }

  /** Answers "is my office here?" from an app that knows the office's id, and
   *  nobody else. The answer is only an address: the connection proves who it is. */
  private find(): void {
    const s = createSocket({ type: 'udp4', reuseAddr: true });
    s.on('error', () => { try { s.close(); } catch { /* closed */ } if (this.finder === s) this.finder = null; });
    s.on('message', (raw, from) => {
      const m = /^DBM\? ([0-9a-f]{32}) ([0-9a-f]{64})$/.exec(raw.toString('latin1'));
      if (!m || !isLocal(from.address) || !same(m[2], findHash(this.me!.id, m[1], 'ask'))) return;
      s.send(`DBM! ${findHash(this.me!.id, m[1], 'here')} ${this.port}`, from.port, from.address, () => undefined);
    });
    s.bind(FIND_PORT);
    this.finder = s;
  }
}
