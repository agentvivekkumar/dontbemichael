/**
 * An employee's end of the connection (docs/designs/office-for-several-people.md,
 * step 8): one app, one office. It keeps this computer's key and where the
 * office was last found, comes back by itself after a break, and holds only
 * what the office last sent. It keeps nothing of the office's on disk.
 */
import { randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { APP_CAN, DOOR_VERSION, type JoinProblem, type OfficePart, type OfficeView, type StaffState, readParts } from '../shared/officeDoor';
import { FIND_PORT, findHash } from './doorServer';
import { TELL_MAX, checkNumber, identity, isLocal, isSalt, localNets, newSalt, openStream, promiseOf, reachOffice, readBytes, readHead, readInvite, sleep, within, writeBytes, writeHead, type Conn, type Identity } from './doorWire';
import { callOffice } from './relayWire';

export interface StaffOffice { office: string; addrs: string[]; joined: boolean; code?: string; business?: string; person?: string;
  /** Where the relay brings this computer and the office together, when they may come from outside. */
  room?: string;
  /** While it waits to be let in: the number picked here, whether it was shown, and the office's. */
  salt?: string; ours?: string }
export interface StaffLinkDeps {
  load: () => StaffOffice | null;
  /** False when it could not be kept. */
  save: (o: StaffOffice | null) => boolean;
  /** This computer's key for the office; made once for each office. */
  key: (fresh: boolean) => Promise<Buffer | null>;
  computer: string;
  /** The relay's address, in the app itself; null while there is none. */
  relay?: string | null;
  state: (s: StaffState) => void;
  parts: (p: Partial<OfficeView>) => void;
  /** Milliseconds to wait before trying again; the tests make it short. */
  waits?: number[];
}
const WAITS = [500, 1000, 2000, 4000];
const CONNECT_MS = 3000;
/** The office's own network first: it is faster and needs nobody else. */
const RELAY_AFTER_MS = 1200;
const RELAY_MS = 9000;
const ASK_MS = 45_000;
/** Longer than the office's own beat. */
const QUIET_MS = 25_000;

export class StaffLink {
  private conn: Conn | null = null;
  private state: StaffState = { status: 'none' };
  private view: Partial<OfficeView> = {};
  private round = 0;
  private nudge: () => void = () => undefined;
  constructor(private readonly deps: StaffLinkDeps) {}

  now(): { state: StaffState; view: Partial<OfficeView> } { return { state: this.state, view: this.view }; }
  private say(s: StaffState): void {
    if (JSON.stringify(s) === JSON.stringify(this.state)) return;
    this.state = s;
    this.deps.state(s);
  }
  private named(o: StaffOffice): Pick<StaffState, 'business' | 'person' | 'seen'> { return { ...(o.business ? { business: o.business } : {}), ...(o.person ? { person: o.person } : {}), ...(this.view.me ? { seen: true } : {}) }; }

  /** With an office saved, go to it. */
  start(): void {
    const o = this.deps.load();
    if (o) void this.run(o);
  }
  /** Use an invite: true when it is one, and the way there has begun. */
  async join(text: string): Promise<JoinProblem | null> {
    const i = readInvite(text);
    if (!i) return 'code';
    this.stop();
    const round = this.round;
    const key = await this.deps.key(true);
    if (round !== this.round) return null;
    if (!key) return 'notSaved';
    const o: StaffOffice = { office: i.office, addrs: i.addrs, joined: false, code: i.code, salt: newSalt(), ...(i.room ? { room: i.room } : {}) };
    if (!this.deps.save(o)) return 'notSaved';
    this.view = {};
    this.stop();
    void this.run(o);
    return null;
  }
  /** Try now instead of after the wait: the computer woke, or the person asked. */
  again(): void { this.nudge(); }
  stop(): void {
    this.round++;
    this.nudge();
    this.hangUp();
  }
  /** The person leaves the office: told when it can be, forgotten either way. */
  async leave(): Promise<void> {
    try { await within(this.ask('leave', {}), 3000); } catch { /* the owner can sign this computer out too */ }
    this.stop();
    this.view = {};
    this.deps.save(null);
    this.say({ status: 'none' });
  }

  private async run(first: StaffOffice): Promise<void> {
    const round = ++this.round;
    const live = (): boolean => round === this.round;
    let o = first;
    const keep = (patch: Partial<StaffOffice>): void => { o = { ...o, ...patch }; this.deps.save(o); };
    // Said first: unlocking the key can wait for the person (macOS keychain).
    this.say({ status: o.joined ? 'connecting' : 'joining', ...this.named(o) });
    const secret = await this.deps.key(false);
    if (!live()) return;
    if (!secret) { this.say({ status: 'ended', problem: 'notSaved', ...this.named(o) }); return; }
    const me = identity(secret);
    const waits = this.deps.waits ?? WAITS;
    let tries = 0;
    const number = (): StaffState => ({ status: 'waiting', check: checkNumber(o.office, me.id, o.salt ?? '', o.ours ?? ''), ...this.named(o) });
    // Started again while the owner had yet to confirm: the same number.
    if (!o.joined && o.ours) this.say(number());
    while (live()) {
      this.say(o.joined ? { status: this.view.me ? 'away' : 'connecting', ...this.named(o) } : this.state.status === 'waiting' ? this.state : { status: 'joining', ...this.named(o) });
      const conn = await this.reach(me, o);
      if (!live()) { conn?.conn.destroy(); return; }
      if (!conn) {
        tries++;
        if (!o.joined && !o.ours && tries >= 3) { this.say({ status: 'none', problem: 'notFound' }); this.deps.save(null); return; }
        if (o.joined) this.say({ status: 'away', ...this.named(o) });
        await this.pause(waits[Math.min(tries, waits.length) - 1]);
        continue;
      }
      tries = 0;
      if (conn.at && conn.at !== o.addrs[0]) keep({ addrs: [conn.at!, ...o.addrs.filter((a) => a !== conn.at)].slice(0, 8) });
      this.conn = conn.conn;
      try {
        if (!o.joined) {
          const salt = o.salt ?? '';
          let r = await this.ask('join', { code: o.code ?? '', computer: this.deps.computer, promise: promiseOf(salt), again: !!o.ours });
          // The office's number is taken once and kept before ours is shown:
          // whoever is in between can't change theirs after they saw it.
          // Nor is anyone let in without one: the owner compares it first.
          if (r.head.ok === true && r.head.state === 'in' ? !o.ours : r.head.ok === true && r.head.ours !== o.ours) {
            if (o.ours || !isSalt(r.head.ours)) { this.say({ status: 'none', problem: 'refused' }); this.deps.save(null); return; }
            keep({ ours: r.head.ours });
          }
          if (r.head.ok === true && r.head.state === 'number') r = await this.ask('join', { shown: salt });
          if (r.head.why === 'version') { this.say({ status: 'none', problem: 'version' }); this.deps.save(null); return; }
          if (r.head.ok !== true) { this.say({ status: 'none', problem: r.head.why === 'refused' ? 'refused' : 'used' }); this.deps.save(null); return; }
          keep({ business: typeof r.head.business === 'string' ? r.head.business : undefined });
          if (r.head.state !== 'in') {
            this.say(number());
            this.hangUp();
            await this.pause(this.deps.waits ? 60 : 2500);
            continue;
          }
          keep({ joined: true, code: undefined, salt: undefined, ours: undefined });
          this.hangUp();
          continue;
        }
        const end = await this.watch(conn.conn, o, keep, live);
        if (!live()) return;
        if (end) { this.say({ status: end, ...this.named(o) }); if (end === 'ended') this.view = {}; return; }
      } catch (e) { if (live()) console.error('[staff] line', (e as Error)?.message ?? e); }
      this.hangUp();
      if (live()) await this.pause(waits[0]);
    }
  }
  private hangUp(): void { this.conn?.destroy(); this.conn = null; }
  private async pause(ms: number): Promise<void> { await Promise.race([sleep(ms), new Promise<void>((r) => { this.nudge = r; })]); }

  /** The office where it last was, or wherever on this network it answers. All
   *  at once, since an address it left answers nothing; the first wins. */
  private reach(me: Identity, o: StaffOffice): Promise<{ conn: Conn; at: string | null } | null> {
    return new Promise((done) => {
      let got = false;
      const took = (conn: Conn | null, at: string | null): void => { if (conn && got) conn.destroy(); else if (conn) { got = true; done({ conn, at }); } };
      const go = async (at: string): Promise<void> => took(await reachOffice(me, o.office, at, CONNECT_MS), at);
      const far = async (): Promise<void> => {
        const relay = this.deps.relay;
        if (!relay || !o.room) return;
        await sleep(this.deps.waits ? 50 : RELAY_AFTER_MS);
        if (got) return;
        const line = await callOffice(relay, o.room, RELAY_MS);
        if (line && got) line.destroy(); else if (line) took(await reachOffice(me, o.office, line, RELAY_MS), null);
      };
      void Promise.all([...o.addrs.map(go), far(), findOffice(o.office).then((found) => Promise.all(got ? [] : found.filter((a) => !o.addrs.includes(a)).map(go)))]).then(() => done(null));
    });
  }

  private async watch(conn: Conn, o: StaffOffice, keep: (p: Partial<StaffOffice>) => void, live: () => boolean): Promise<'ended' | 'version' | null> {
    const st = openStream(conn);
    await writeHead(st, { v: DOOR_VERSION, do: 'watch', can: APP_CAN });
    st.end();
    while (live()) {
      const m = await within(readHead(st, TELL_MAX), QUIET_MS);
      if (typeof m.room === 'string' && /^[0-9a-f]{32}$/.test(m.room) && m.room !== o.room) { o = { ...o, room: m.room }; keep({ room: m.room }); }
      if (m.ok !== true) return m.why === 'version' ? 'version' : m.why === 'unknown' ? 'ended' : null;
      const parts = readParts(m.parts);
      for (const k of Object.keys(parts) as OfficePart[]) (this.view as Record<string, unknown>)[k] = parts[k];
      if (parts.me && (parts.me.name !== o.person || parts.me.business !== o.business)) keep({ person: parts.me.name, business: parts.me.business });
      if (Object.keys(parts).length) this.deps.parts(parts);
      this.say({ status: 'in', business: this.view.me?.business, person: this.view.me?.name, seen: true });
    }
    return null;
  }

  /** One request. Throws when the office can't be reached. */
  async ask(act: string, args: Record<string, unknown>, bytes?: Buffer): Promise<{ head: Record<string, unknown>; bytes?: Buffer }> {
    const conn = this.conn;
    if (!conn) throw new Error('not connected');
    return within((async () => {
      const st = openStream(conn);
      await writeHead(st, { ...args, v: DOOR_VERSION, do: act });
      // Refused before it has them all: its answer is there to read.
      if (bytes) await writeBytes(st, bytes).catch((e) => { if (st.readableEnded || st.destroyed) throw e; });
      st.end();
      const head = await readHead(st, TELL_MAX);
      return typeof head.size === 'number' ? { head, bytes: await readBytes(st, head.size) } : { head };
    })(), bytes || act === 'download' || act === 'attachment' ? 10 * 60_000 : ASK_MS);
  }
}

/** Asks this network where the office is now. Only that office can answer. */
export function findOffice(office: string, ms = 1500): Promise<string[]> {
  return new Promise((done) => {
    const nonce = randomBytes(16).toString('hex');
    const want = `DBM! ${findHash(office, nonce, 'here')} `;
    const out = new Set<string>();
    const s = createSocket('udp4');
    const end = (): void => { try { s.close(); } catch { /* closed */ } done([...out]); };
    const t = setTimeout(end, ms);
    s.on('error', () => { clearTimeout(t); end(); });
    s.on('message', (raw, from) => { const m = raw.toString('latin1'); const port = Number(m.slice(want.length)); if (m.startsWith(want) && port > 0 && port < 65536 && isLocal(from.address)) out.add(`${from.address}:${port}`); });
    s.bind(0, () => {
      s.setBroadcast(true);
      for (const to of new Set([...localNets().map((n) => n.broadcast), '127.0.0.1'])) s.send(`DBM? ${nonce} ${findHash(office, nonce, 'ask')}`, FIND_PORT, to, () => undefined);
    });
  });
}
