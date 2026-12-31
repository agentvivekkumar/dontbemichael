/**
 * The short list of real losses (docs/designs/plain-member-asks.md, owner
 * 2026-12-22): which shell commands would lose work for good, so the owner is
 * asked about those and nothing else. Pure, so it tests as a table.
 *
 * It reads shell text as a courtesy over the walls (the sandbox and the folder
 * rules), not as a wall: code that deletes files, a script run by name and a
 * shell alias are not seen.
 */

/** The worst first: a card with two kinds takes the first one's title. */
export const LOSS_KINDS = ['data', 'history', 'folder', 'many', 'unsaved', 'aside'] as const;
export type LossKind = (typeof LOSS_KINDS)[number];

export interface Loss {
  kind: LossKind;
  /** The folder it happens in or removes, when the command says. */
  where?: string;
}

export interface LossReading {
  losses: Loss[];
  /** Some of it could not be read, so no loss here is not proof. */
  unread: boolean;
}

/** Shell tools, by the name each engine's hook gives them. */
export const SHELL_TOOLS: ReadonlySet<string> = new Set(['Bash', 'PowerShell', 'run_shell_command']);

/** The path functions the checks need (node's path, or path.win32 in tests). */
export interface PathLike {
  isAbsolute(p: string): boolean;
  resolve(...p: string[]): string;
  normalize(p: string): string;
  dirname(p: string): string;
  basename(p: string): string;
  sep: string;
}

export interface LossPlaces {
  /** Folders whose contents are the member's own: its hive folder, its scratch folder, the temp folders. */
  own: readonly string[];
  /** The temp folder $TMPDIR and mktemp mean. */
  temp: string;
  home: string;
  path: PathLike;
  /** Where one path leads, following a link; the path itself when nothing is there. */
  real?: (p: string) => string;
}

// ─── Paths ───

function nativePath(raw: string, home: string, path: PathLike): string {
  let p = raw.trim();
  if (p === '~') p = home;
  else if (p.startsWith('~/') || p.startsWith('~\\')) p = home + path.sep + p.slice(2);
  if (path.sep === '\\') {
    // Git Bash on Windows writes /c/Users/...; that reads as C:\Users\...
    const m = /^\/([A-Za-z])(\/.*)?$/.exec(p);
    if (m) p = `${m[1].toUpperCase()}:${(m[2] ?? '/').replace(/\//g, '\\')}`;
  }
  return p;
}

/** A path as the member's shell or tool wrote it, made absolute. */
export function resolvePath(raw: string, base: string, home: string, path: PathLike): string {
  const p = nativePath(raw, home, path);
  return path.isAbsolute(p) ? path.resolve(p) : path.resolve(base, p);
}

/** Where a path really leads: each step follows a link before the next one is
 *  taken, as the system does, so `link/..` is the folder above its target. */
function realPath(raw: string, base: string, f: LossPlaces): string {
  const real = f.real ?? ((p: string) => p);
  const p = nativePath(raw, f.home, f.path);
  const full = f.path.isAbsolute(p) ? p : base + f.path.sep + p;
  const steps = full.split(f.path.sep === '\\' ? /[\\/]+/ : /\/+/);
  let at = steps[0] + f.path.sep;
  for (const s of steps.slice(1)) {
    if (!s || s === '.') continue;
    at = s === '..' ? f.path.resolve(at, '..') : real(f.path.resolve(at, s));
  }
  return at;
}

/** Whether `target` is `dir` or inside it. */
export function inside(target: string, dir: string, path: PathLike): boolean {
  const fold = (p: string): string => (path.sep === '\\' ? p.toLowerCase() : p).replace(/[\\/]+$/, '');
  const t = fold(path.normalize(target));
  const d = fold(path.normalize(dir));
  return t === d || t.startsWith(d + path.sep);
}

// ─── Reading a command ───

/** Text the shell fills in while it runs, so nobody can read it here. */
const UNKNOWN = '\u0000';
/** A dollar sign the shell leaves alone (single quotes, a backslash). */
const PLAIN_DOLLAR = '\u0001';

interface Part {
  words: string[];
  /** A here document or here string given to it. */
  doc: string;
  /** Commands inside $(...) and backticks. */
  subs: string[];
  /** Its output goes to the next part. */
  piped: boolean;
  /** Parentheses opened before it, and closed after it. */
  open: number;
  close: number;
}

const MKTEMP = /^\s*mktemp\b[^;|&]*$/;

/** The end of a $(...) whose "(" is at `at`, quotes respected. */
function closing(c: string, at: number): number {
  let depth = 0;
  let quote = '';
  for (let k = at; k < c.length; k++) {
    const ch = c[k];
    if (ch === '\\' && quote !== "'") k++;
    else if (quote) { if (ch === quote) quote = ''; }
    else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return k;
  }
  return -1;
}

/** Splits shell text into its commands, as a shell would. */
class Reader {
  readonly parts: Part[] = [];
  unread = false;
  /** Something other than && stands between two commands, so one can run after another failed. */
  loose = false;
  private i = 0;
  private word: string | null = null;
  private part = Reader.blank();
  private skipNext = '';
  private docs: { tag: string; live: boolean; to: Part }[] = [];

  constructor(private readonly c: string, private readonly ps: boolean) {}

  static blank(): Part { return { words: [], doc: '', subs: [], piped: false, open: 0, close: 0 }; }

  read(): this {
    while (this.i < this.c.length) this.step();
    this.endPart(false);
    return this;
  }

  private add(s: string): void { this.word = (this.word ?? '') + s; }

  /** Quoted text. A ~ in it is a folder of that name, not the home folder (PowerShell's still is). */
  private addQuoted(s: string): void {
    this.add(!this.ps && s.startsWith('~') && /(^|[=:])$/.test(this.word ?? '') ? `./${s}` : s);
  }

  private endWord(): void {
    if (this.word === null) return;
    if (!this.skipNext) this.part.words.push(this.word);
    else if (this.skipNext === '<<<') this.part.doc += this.word;
    this.skipNext = '';
    this.word = null;
  }

  private endPart(piped: boolean): void {
    this.endWord();
    this.skipNext = '';
    this.part.piped = piped;
    this.parts.push(this.part);
    this.part = Reader.blank();
  }

  private step(): void {
    const ch = this.c[this.i];
    if (ch === (this.ps ? '`' : '\\')) return this.escape();
    if (ch === "'") return this.single();
    if (ch === '"') return this.double();
    if (this.substitution()) return;
    if (ch === '#' && this.word === null) return this.comment();
    if (ch === '\n') return this.newline();
    if (ch === '<' || ch === '>') return this.redirect();
    if (this.separator(ch)) return;
    if (/\s/.test(ch)) this.endWord();
    else this.add(ch);
    this.i++;
  }

  private escape(): void {
    const next = this.c[this.i + 1];
    if (next !== undefined && next !== '\n' && next !== '\r') this.addQuoted(next === '$' ? PLAIN_DOLLAR : next);
    this.i += next === '\r' ? 3 : 2;
  }

  private single(): void {
    let end = this.c.indexOf("'", this.i + 1);
    if (end < 0) { this.unread = true; end = this.c.length; }
    this.addQuoted(this.c.slice(this.i + 1, end).replace(/\$/g, PLAIN_DOLLAR));
    this.i = end + 1;
  }

  private double(): void {
    this.add('');
    this.i++;
    while (this.i < this.c.length && this.c[this.i] !== '"') {
      const ch = this.c[this.i];
      const next = this.c[this.i + 1];
      if (this.ps ? ch === '`' : ch === '\\' && next !== undefined && '$`"\\\n'.includes(next)) this.escape();
      else if (!this.substitution()) { this.addQuoted(ch); this.i++; }
    }
    if (this.i >= this.c.length) this.unread = true;
    this.i++;
  }

  /** $(...), backticks and <(...): run by the shell, wherever they stand. */
  private substitution(): boolean {
    const c = this.c;
    if (c[this.i] === '`' && !this.ps) {
      const end = c.indexOf('`', this.i + 1);
      this.fill(c.slice(this.i + 1, end < 0 ? c.length : end), end);
      return true;
    }
    if (!/^[$<>]\(/.test(c.slice(this.i, this.i + 2))) return false;
    const end = closing(c, this.i + 1);
    this.fill(c.slice(this.i + 2, end < 0 ? c.length : end), end);
    return true;
  }

  private fill(inner: string, end: number): void {
    if (end < 0) this.unread = true;
    this.part.subs.push(inner);
    // mktemp names a new, empty folder: nothing in it to lose.
    this.add(MKTEMP.test(inner) ? '$TMPDIR/new' : UNKNOWN);
    this.i = end < 0 ? this.c.length : end + 1;
  }

  private comment(): void {
    const end = this.c.indexOf('\n', this.i);
    this.i = end < 0 ? this.c.length : end;
  }

  private newline(): void {
    this.loose = true;
    this.endPart(false);
    this.i++;
    for (const d of this.docs) this.hereDoc(d);
    this.docs = [];
  }

  private hereDoc(d: { tag: string; live: boolean; to: Part }): void {
    const rest = this.c.slice(this.i);
    const end = new RegExp(`^\\t*${d.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*\\r?$`, 'm').exec(rest);
    const body = end ? rest.slice(0, end.index) : rest;
    d.to.doc += body;
    if (d.live) d.to.subs.push(...liveIn(body));
    this.i += end ? end.index + end[0].length : rest.length;
  }

  private redirect(): void {
    const rest = this.c.slice(this.i);
    const doc = /^<<-?[ \t]*(\\|['"]?)([\w.-]+)['"]?/.exec(rest);
    if (doc && !this.ps) {
      this.endWord();
      this.docs.push({ tag: doc[2], live: !doc[1], to: this.part });
      this.i += doc[0].length;
      return;
    }
    // A file number before it (2>) is no word of the command.
    if (this.word !== null && /^\d+$/.test(this.word)) this.word = null;
    this.endWord();
    const op = /^(<<<|<>|[<>]+[&|]?)/.exec(rest)![0];
    this.skipNext = op;
    this.i += op.length;
  }

  private separator(ch: string): boolean {
    const next = this.c[this.i + 1] ?? ' ';
    if (ch === '&' && next === '>') { this.i++; return true; }
    const brace = (ch === '{' || ch === '}') && (this.ps || (this.word === null && /[\s;)]/.test(next)));
    if (!brace && !';|&()'.includes(ch)) return false;
    const two = ch + next;
    if (two !== '&&' && !'(){}'.includes(ch)) this.loose = true;
    this.endPart(ch === '|' && two !== '||');
    if (ch === '(') this.part.open++;
    if (ch === ')') this.parts[this.parts.length - 1].close++;
    this.i += ['&&', '||', '|&', ';;'].includes(two) ? 2 : 1;
    return true;
  }
}

/** The $(...) and backticks in the body of an unquoted here document. */
function liveIn(body: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\') { i++; continue; }
    const tick = body[i] === '`';
    if (!tick && !body.startsWith('$(', i)) continue;
    const end = tick ? body.indexOf('`', i + 1) : closing(body, i + 1);
    out.push(body.slice(i + (tick ? 1 : 2), end < 0 ? body.length : end));
    if (end < 0) break;
    i = end;
  }
  return out;
}

// ─── Words that only start another command ───

const KEYWORDS: ReadonlySet<string> = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', '{', 'time']);
/** Each one's options that take a value, and how many words it takes itself. */
const STARTERS: Readonly<Record<string, { value: readonly string[]; own?: number }>> = {
  sudo: { value: ['-u', '-g', '-h', '-p', '-C', '-T', '-r', '-t'] }, doas: { value: ['-u', '-C'] },
  env: { value: ['-u', '-C', '-S'] }, command: { value: [] }, builtin: { value: [] }, exec: { value: ['-a'] },
  nohup: { value: [] }, setsid: { value: [] }, stdbuf: { value: ['-i', '-o', '-e'] }, caffeinate: { value: ['-t', '-w'] },
  timeout: { value: ['-s', '-k', '--signal', '--kill-after'], own: 1 }, gtimeout: { value: ['-s', '-k'], own: 1 },
  nice: { value: ['-n', '--adjustment'] }, ionice: { value: ['-c', '-n', '-p'] },
  xargs: { value: ['-I', '-n', '-P', '-L', '-d', '-E', '-s', '-a', '-J', '-R'] }
};
const ASSIGN = /^([A-Za-z_]\w*)=([^]*)$/;

const program = (w: string): string => w.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase();

/** The command's own words after sudo, env, timeout and the like. */
function unwrap(words: string[]): { words: string[]; fed: boolean } {
  let w = words;
  let fed = false;
  while (w.length) {
    if (KEYWORDS.has(w[0]) || ASSIGN.test(w[0])) { w = w.slice(1); continue; }
    const name = program(w[0]);
    const s = Object.prototype.hasOwnProperty.call(STARTERS, name) ? STARTERS[name] : null;
    if (!s) break;
    // `command -v rm` only asks where rm is.
    if (name === 'command' && /^-[vV]$/.test(w[1] ?? '')) return { words: [], fed };
    fed ||= name === 'xargs';
    let i = 1;
    while (i < w.length && w[i].startsWith('-')) i += s.value.includes(w[i]) ? 2 : 1;
    w = w.slice(i + (s.own ?? 0));
  }
  return { words: w, fed };
}

// ─── What each program would lose ───

/** One command, ready to judge. */
interface Call {
  name: string;
  args: string[];
  /** Words that are not options; everything after `--` counts. */
  targets: string[];
  /** xargs or a pipe picks its files. */
  fed: boolean;
  /** Text given to it: a here document, or what is piped in. */
  text: string;
  at: Run;
}

/** Folders a tool makes again on demand. */
const REBUILT: ReadonlySet<string> = new Set(['node_modules', '__pycache__', '.venv', 'dist', 'build', '.next', '.cache', 'coverage']);
const WILD = /[*?[]/;

function targetsOf(args: readonly string[]): string[] {
  const end = args.indexOf('--');
  return end < 0 ? args.filter((a) => !a.startsWith('-')) : [...args.slice(0, end).filter((a) => !a.startsWith('-')), ...args.slice(end + 1)];
}

/** A short option on its own or joined to others: -f, -rf. */
const short = (args: readonly string[], letters: string): boolean => args.some((a) => new RegExp(`^-[A-Za-z0-9]*[${letters}]`).test(a));
/** A long option, spelled in full or cut short as git and rm allow. */
const long = (args: readonly string[], name: string): boolean => args.some((a) => a.length > 4 && a.startsWith('--') && name.startsWith(a.split('=')[0]));

function removal(c: Call, whole: boolean): Loss[] {
  if (c.fed && !c.targets.some((t) => !/^[{}%]*$/.test(t))) return [{ kind: whole ? 'folder' : 'many' }];
  const lost = c.targets.filter((t) => (whole || c.fed || WILD.test(t) || t.includes('$_')) && !c.at.owns(t));
  return lost.map((t) => {
    const wild = WILD.test(t);
    return { kind: whole && !wild ? 'folder' : 'many', where: c.at.folder(wild ? t.replace(/[^\\/]*[*?[][^]*$/, '') || '.' : t) };
  });
}

function find(c: Call): Loss[] {
  const a = c.args.filter((x, i) => i > 2 || !/^-[LHP]$/.test(x));
  const runsRm = a.some((x, i) => /^-(exec|execdir|ok|okdir)$/.test(x) && ['rm', 'rmdir'].includes(program(unwrap(a.slice(i + 1)).words[0] ?? '')));
  if (!a.includes('-delete') && !runsRm) return [];
  const first = a.findIndex((x) => /^[-(!]/.test(x));
  const roots = a.slice(0, Math.max(first, 0));
  const named = a[a.indexOf('-name') + 1] ?? '';
  if (a.includes('-name') && REBUILT.has(named) && !a.some((x) => ['-o', '-or', '!', '-not'].includes(x))) return [];
  return (roots.length ? roots : ['.']).filter((r) => !c.at.owns(r)).map((r) => ({ kind: 'many', where: c.at.folder(r) }));
}

const SQL_LOSS = /\bdrop\s+(table|database|schema)\b|\btruncate\s+(table\s+)?["'`\w[]|\bdelete\s+from\b(?![^;]*\bwhere\b)/i;
const MONGO_LOSS = /\.drop(Database)?\(\s*\)|\.deleteMany\(\s*(\{\s*\})?\s*\)/;

function database(c: Call, loss: RegExp): Loss[] {
  if (!loss.test(`${c.args.join(' ')}\n${c.text}`)) return [];
  const file = c.name === 'sqlite3' ? c.targets[0] : undefined;
  if (file && (file === ':memory:' || c.at.owns(file))) return [];
  return [{ kind: 'data' }];
}

/** Each git step's test, on the words after it. */
const GIT: Readonly<Record<string, (r: string[]) => LossKind | null>> = {
  reset: (r) => (long(r, '--hard') ? 'unsaved' : null),
  checkout: (r) => (!r.includes('--ours') && !r.includes('--theirs') && (short(r, 'f') || long(r, '--force') || r.includes('--') || r.includes('.')) ? 'unsaved' : null),
  switch: (r) => (short(r, 'f') || long(r, '--force') || long(r, '--discard-changes') ? 'unsaved' : null),
  restore: (r) => ((r.includes('--staged') || short(r, 'S')) && !r.includes('--worktree') && !short(r, 'W') ? null : 'unsaved'),
  clean: (r) => ((short(r, 'f') || long(r, '--force')) && !short(r, 'n') && !long(r, '--dry-run') ? 'unsaved' : null),
  stash: (r) => (r[0] === 'drop' || r[0] === 'clear' ? 'aside' : null),
  worktree: (r) => (r[0] === 'remove' && (short(r, 'f') || long(r, '--force')) ? 'unsaved' : null),
  push: (r) => (!short(r, 'n') && !long(r, '--dry-run') && (short(r, 'fd') || r.some((x) => /^(--force|--mirror|--delete|--prune|\+|:.)/.test(x))) ? 'history' : null),
  branch: (r) => (short(r, 'D') || ((short(r, 'd') || long(r, '--delete')) && (short(r, 'f') || long(r, '--force'))) ? 'history' : null),
  'filter-branch': () => 'history',
  'filter-repo': () => 'history',
  reflog: (r) => (r[0] === 'expire' ? 'history' : null)
};

function git(c: Call): Loss[] {
  let i = 0;
  let where: string | null = c.at.base;
  while (i < c.args.length && c.args[i].startsWith('-')) {
    if (c.args[i] === '-C') where = c.at.resolve(c.args[i + 1] ?? '');
    i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(c.args[i]) ? 2 : 1;
  }
  const step = c.args[i] ?? '';
  const kind = Object.prototype.hasOwnProperty.call(GIT, step) ? GIT[step](c.args.slice(i + 1)) : null;
  if (!kind) return [];
  // A push changes what others see, wherever this copy lives.
  if (step !== 'push' && where && c.at.ownsRepo(where)) return [];
  return [{ kind, ...(where ? { where } : {}) }];
}

const sql = (c: Call): Loss[] => database(c, SQL_LOSS);
const mongo = (c: Call): Loss[] => database(c, MONGO_LOSS);

const PROGRAMS: Readonly<Record<string, (c: Call) => Loss[]>> = {
  rm: (c) => removal(c, short(c.args, 'rR') || long(c.args, '--recursive')),
  find, git,
  sqlite3: sql, psql: sql, mysql: sql, mariadb: sql, mongosh: mongo, mongo,
  dropdb: () => [{ kind: 'data' }]
};

/** PowerShell's and cmd's own words for deleting. */
const winRemoval = (c: Call): Loss[] => {
  const flags = c.args.filter((a) => /^\/[a-z]$/i.test(a));
  const whole = flags.some((a) => /^\/s$/i.test(a)) || c.args.some((a) => /^-r(e(c(u(r(se?)?)?)?)?)?$/i.test(a) || /^-rf$|^-fr$/i.test(a));
  const targets = c.targets.filter((t) => !flags.includes(t)).flatMap((t) => t.split(',')).filter(Boolean);
  return removal({ ...c, targets, fed: c.fed || (c.text === UNKNOWN && !targets.length) }, whole);
};
const WIN_REMOVE: ReadonlySet<string> = new Set(['remove-item', 'rm', 'ri', 'rd', 'rmdir', 'del', 'erase']);

const SHELLS: ReadonlySet<string> = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
const WIN_SHELLS: ReadonlySet<string> = new Set(['powershell', 'pwsh', 'cmd']);
const MAX_DEPTH = 5;

/** A value the shell fills in as it runs; ~+ is the folder it is in. */
const FILLED_IN = new RegExp(`[${UNKNOWN}$]|(^|[=:])~[^\\\\/]`);

/** Whether a losing command's own words say all it touches, with nothing taken from the folder it runs in. */
function namesItAll(c: Call, ps: boolean): boolean {
  if (c.fed) return false;
  if (c.name === 'git') {
    let i = 0;
    while (c.args[i] === '-C') i += 2;
    return !(c.args[i] ?? '').startsWith('-');
  }
  if (c.name === 'find') {
    const at = c.args.findIndex((a) => /^-(exec|execdir|ok|okdir)$/.test(a));
    return at < 0 || /^\S+( -\w+)* \{\} [;+]$/.test(c.args.slice(at + 1).join(' '));
  }
  return c.targets.flatMap((t) => (ps ? t.split(',') : [t])).every((t) => !t || c.at.resolve(t) !== null);
}

/** A pattern that can leave the folder it starts in: .., braces, or .* which also reads as .. */
const reachesOut = (t: string): boolean => /[{}]/.test(t) || t.split(/[\\/]/).some((s) => s === '..' || (s.startsWith('.') && WILD.test(s)));

/** One pass over one piece of shell text. */
class Run {
  private readonly names = new Map<string, string>();
  private readonly bases: (string | null)[] = [];
  readonly losses: Loss[] = [];
  unread = false;
  /** Nothing seen so far could make a loss differ by folder. */
  fixed = true;
  /** Every loss so far stays inside the folder it names. */
  held = true;
  /** A cd that may have failed: a relative name may mean another folder. */
  private strayed = false;
  private loose = false;

  constructor(public base: string | null, private readonly f: LossPlaces, private readonly ps: boolean, private readonly depth: number) {
    this.names.set('TMPDIR', f.temp);
    this.names.set('HOME', f.home);
  }

  run(command: string): this {
    if (this.depth > MAX_DEPTH) { this.unread = true; return this; }
    const r = new Reader(command, this.ps).read();
    this.unread ||= r.unread;
    this.loose = r.loose;
    let piped = '';
    for (const p of r.parts) {
      for (let n = 0; n < p.open; n++) this.bases.push(this.base);
      const words = p.words.map((w) => this.expand(w));
      if (words.some((w) => FILLED_IN.test(w))) this.fixed = false;
      const given = p.doc || piped;
      for (const s of p.subs) this.nested(s, this.ps, true);
      this.assign(words);
      this.judge(words, given);
      piped = p.piped ? printed(words, p.doc) : '';
      for (let n = 0; n < p.close && this.bases.length; n++) this.base = this.bases.pop()!;
    }
    return this;
  }

  /** Names set in this same command, filled in. */
  private expand(w: string): string {
    const env = this.ps ? w.replace(/\$env:(temp|tmp)\b/gi, () => this.f.temp).replace(/\$env:userprofile\b/gi, () => this.f.home) : w;
    return env.replace(/\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})/g, (all, a: string | undefined, b: string | undefined) => {
      const name = (a ?? b)!;
      if (name === 'PWD') return this.base ?? UNKNOWN;
      if (name === '_') return all;
      return this.names.get(name) ?? UNKNOWN;
    });
  }

  private set(name: string, value: string): void {
    const had = this.names.get(name);
    // Set twice, or by a loop: which one is live can't be told from here.
    this.names.set(name, (had !== undefined && had !== value) || value.includes('$') ? UNKNOWN : value);
  }

  private assign(words: readonly string[]): void {
    let w = words.filter((x) => !KEYWORDS.has(x));
    if (this.ps && w[1] === '=' && /[\0$]/.test(w[0] ?? '')) return;
    if (w[0] === 'for' || w[0] === 'read' || w[0] === 'select') { for (const x of w[0] === 'read' ? w.slice(1) : w.slice(1, 2)) this.names.set(x, UNKNOWN); return; }
    if (['export', 'local', 'declare', 'readonly', 'typeset'].includes(w[0])) w = w.slice(1).filter((x) => !x.startsWith('-'));
    for (const x of w) {
      const m = ASSIGN.exec(x);
      if (!m) return;
      this.set(m[1], m[2]);
    }
  }

  private judge(all: string[], text: string): void {
    const { words, fed } = unwrap(all);
    if (!words.length) return;
    const name = program(words[0]);
    const args = words.slice(1);
    if (this.moves(name, args)) return;
    if (this.runsText(name, args, text)) return;
    const test = this.ps && WIN_REMOVE.has(name) ? winRemoval : Object.prototype.hasOwnProperty.call(PROGRAMS, name) ? PROGRAMS[name] : null;
    if (!test) return;
    const call: Call = { name, args, targets: targetsOf(args), fed, text, at: this };
    const found = test(call);
    if (found.length && !namesItAll(call, this.ps)) this.fixed = this.held = false;
    if (found.length && call.targets.some((t) => reachesOut(t) || (this.strayed && !this.f.path.isAbsolute(nativePath(t, this.f.home, this.f.path))))) this.held = false;
    this.keep(found);
  }

  private keep(found: Loss[]): void {
    for (const l of found) {
      if (!this.losses.some((x) => x.kind === l.kind && x.where === l.where)) this.losses.push(l.where ? l : { kind: l.kind });
    }
  }

  /** cd and its kind: where the next commands work. */
  private moves(name: string, args: readonly string[]): boolean {
    if (name === 'popd') { this.base = null; return true; }
    if (!['cd', 'pushd', 'chdir', 'set-location', 'sl'].includes(name)) return false;
    // A cd that fails leaves what comes after a ; in the folder it was in.
    if (this.loose) { this.fixed = false; this.strayed = true; }
    const to = args.find((a) => a !== '--' && !/^-[A-Za-z]/.test(a) && !/^\/d$/i.test(a));
    this.base = to === undefined ? this.f.home : to === '-' ? null : this.resolve(to);
    return true;
  }

  /** A shell given its commands as text. */
  private runsText(name: string, args: string[], text: string): boolean {
    if (name === 'eval' || name === 'iex' || name === 'invoke-expression') { this.nested(args.join(' '), this.ps, true); return true; }
    if (WIN_SHELLS.has(name)) {
      const at = args.findIndex((a) => /^(-c(ommand)?|\/{1,2}[ck])$/i.test(a));
      if (at >= 0) this.nested(args.slice(at + 1).join(' '), true, false);
      return true;
    }
    if (!SHELLS.has(name)) return false;
    const at = args.findIndex((a) => /^-[A-Za-z]*c$/.test(a));
    if (at >= 0) this.nested(args[at + 1] ?? '', false, false);
    else if (text && text !== UNKNOWN && !targetsOf(args).length) this.nested(text, false, false);
    return true;
  }

  private nested(command: string, ps: boolean, same: boolean): void {
    const inner = new Run(this.base, this.f, ps, this.depth + 1);
    inner.strayed = this.strayed;
    if (same) for (const [k, v] of this.names) inner.names.set(k, v);
    // The inner shell reads its own dollars; what this one could not fill in stays unknown.
    inner.run(command.replace(new RegExp(PLAIN_DOLLAR, 'g'), '$'));
    this.unread ||= inner.unread;
    this.fixed &&= inner.fixed;
    this.held &&= inner.held;
    this.keep(inner.losses);
  }

  /** A path made absolute, or null when it can't be known. */
  resolve(raw: string): string | null {
    // ~name is another person's home.
    if (!raw || new RegExp(`[${UNKNOWN}${PLAIN_DOLLAR}$]`).test(raw) || /^~[^\\/]/.test(raw)) return null;
    if (this.base === null && !this.f.path.isAbsolute(nativePath(raw, this.f.home, this.f.path))) return null;
    return resolvePath(raw, this.base ?? '', this.f.home, this.f.path);
  }

  folder(raw: string): string | undefined { return this.resolve(raw) ?? undefined; }

  /** A folder the member keeps for itself, or one that is made again on demand. */
  owns(raw: string): boolean {
    const p = this.resolve(raw);
    if (!p) return false;
    const steps = raw.split(/[\\/]/);
    // The shell reads .? as .. too, and {a,/b} as two paths.
    if (/\{/.test(raw) || steps.some((s) => s.startsWith('.') && WILD.test(s))) return false;
    if (REBUILT.has(this.f.path.basename(p))) return true;
    return this.isOwn(realPath(raw, this.base ?? '', this.f), false);
  }

  ownsRepo(dir: string): boolean { return this.isOwn(realPath(dir, '', this.f), true); }

  private isOwn(real: string, itself: boolean): boolean {
    return this.f.own.some((o) => {
      if (!o) return false;
      const d = realPath(o, '', this.f);
      return inside(real, d, this.f.path) && (itself || !inside(d, real, this.f.path));
    });
  }
}

/** What a part prints for the next one to read, when it is plain text. */
function printed(words: readonly string[], doc: string): string {
  const w = unwrap([...words]).words;
  if (/^(echo|printf|write-output)$/.test(program(w[0] ?? ''))) return w.slice(1).join(' ');
  return program(w[0] ?? '') === 'cat' && doc ? doc : UNKNOWN;
}

/**
 * Whether a command names everything it would lose in full, so it loses the
 * same from any folder (issue 895). Read as if the folder were unknown: a loss
 * that depends on it then has no place. Anything the shell fills in, xargs, a
 * git option that points elsewhere or a relative name beside the full ones
 * keeps the yes in its folder.
 */
export function losesTheSameAnywhere(command: string, places: LossPlaces, tool = 'Bash'): boolean {
  const r = new Run(null, places, tool === 'PowerShell', 0).run(command);
  return !r.unread && r.fixed && r.losses.length > 0 && r.losses.every((l) => !!l.where);
}

/**
 * The folders a command would delete several files in, when that is all it
 * loses and nothing in it can reach outside them; null when any of it can't be
 * told. For files the member just made (main/madeFiles.ts).
 */
export function deletesOnlyIn(command: string, cwd: string, places: LossPlaces): string[] | null {
  const r = new Run(cwd || null, places, false, 0).run(command);
  if (r.unread || !r.held || !r.losses.length || !r.losses.every((l) => l.kind === 'many' && !!l.where)) return null;
  return r.losses.map((l) => l.where!);
}

/** What a shell command would lose for good, worst first; empty when nothing on the short list. */
export function lossOf(command: string, cwd: string, places: LossPlaces, tool = 'Bash'): LossReading {
  const r = new Run(cwd || null, places, tool === 'PowerShell', 0).run(command);
  return { losses: [...r.losses].sort((a, b) => LOSS_KINDS.indexOf(a.kind) - LOSS_KINDS.indexOf(b.kind)), unread: r.unread };
}
