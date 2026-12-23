'use strict';
/**
 * Asks a real Gmail account the questions Google's pages leave open
 * (docs/designs/gmail-api.md, step 0), before the Gmail API client is built.
 * Developers only: not part of npm test, and not in the app.
 *
 *   node tools/gmail-probe/run.cjs <test account> [second test account]
 *
 * Use an account with no real mail. It opens Google's sign in page in the
 * browser, once per account, and asks for gmail.modify. It only sends to the
 * accounts named above, only touches messages it made, and moves those to the
 * trash at the end. Tokens stay in memory. The second account, when given, is
 * where the Message-ID is read as a customer would get it.
 *
 * The Google key comes from GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or from
 * the .env file of this checkout or the main one.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { simpleParser } = require('mailparser');
const MailComposer = require('nodemailer/lib/mail-composer');

const root = path.join(__dirname, '..', '..');
const API = 'https://gmail.googleapis.com';
const MODIFY = 'https://www.googleapis.com/auth/gmail.modify';
const FULL = 'https://mail.google.com/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);

/** A short reason from a Google error: its status and reason words only. */
async function problem(res) {
  let body = {};
  try { body = await res.json(); } catch { /* not JSON */ }
  const e = body.error ?? {};
  const reasons = [...(e.errors ?? []).map((x) => x.reason), ...(e.details ?? []).map((x) => x.reason)].filter(Boolean);
  return Object.assign(new Error(`Google answered ${res.status}${reasons.length ? ` (${[...new Set(reasons)].join(', ')})` : ''}: ${String(e.message ?? '').slice(0, 200)}`), { status: res.status, reasons });
}

/** One account's calls. A read is retried when Google says wait; a send never is. */
function client(token, fetchImpl = fetch, wait = sleep) {
  const call = async (method, url, { json, mime } = {}) => {
    for (let tries = 0; ; tries++) {
      const res = await fetchImpl(`${API}${url}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(json ? { 'content-type': 'application/json' } : {}), ...(mime ? { 'content-type': 'message/rfc822' } : {}) },
        ...(json ? { body: JSON.stringify(json) } : mime ? { body: mime } : {}),
        signal: AbortSignal.timeout(120_000)
      });
      if (res.ok) return res.status === 204 ? {} : res.json();
      const e = await problem(res);
      const passing = res.status === 429 || res.status >= 500 || e.reasons.some((r) => /rateLimit/i.test(r));
      if (method !== 'GET' || !passing || tries >= 4) throw e;
      await wait(1000 * 2 ** tries);
    }
  };
  const me = '/gmail/v1/users/me';
  const q = (o) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, String(v)]]))).toString();
  return {
    get: (p, o = {}) => call('GET', `${me}/${p}?${q(o)}`),
    post: (p, json) => call('POST', `${me}/${p}`, { json: json ?? {} }),
    upload: (p, mime) => call('POST', `/upload${me}/${p}?uploadType=media`, { mime }),
    del: (p) => call('DELETE', `${me}/${p}`)
  };
}

const build = (msg) => new Promise((resolve, reject) => new MailComposer(msg).compile().build((e, out) => (e ? reject(e) : resolve(out))));
/** The app's own Message-ID shape (MailService.newMessageId). */
const newMessageId = (address) => `<${randomBytes(12).toString('hex')}@${address.split('@')[1]}>`;
const header = (m, name) => (m.payload?.headers ?? []).find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
const headersOf = (c, id) => c.get(`messages/${id}`, { format: 'metadata' });
const down = (xs) => xs.every((x, i) => i === 0 || xs[i - 1] >= x);

/** Runs every question. `second` is optional. Returns the answers. */
async function probe({ address, c, second, wait = sleep, log = () => {} }) {
  const tag = `dbm-probe-${randomBytes(4).toString('hex')}`;
  const mine = new Set();
  const theirs = new Set();
  const drafts = new Set();
  const answers = {};
  let labelId = null;
  const ask = async (name, fn) => {
    try { answers[name] = await fn(); } catch (e) { answers[name] = { failed: e.message }; }
    log(name, answers[name]);
  };
  const find = async (who, query, tries = 12) => {
    const from = Date.now();
    for (let i = 0; i < tries; i++) {
      const hit = (await who.get('messages', { q: query, maxResults: 5, includeSpamTrash: true })).messages ?? [];
      if (hit.length) return { ids: hit.map((m) => m.id), ms: Date.now() - from };
      await wait(2500);
    }
    return { ids: [], ms: Date.now() - from };
  };
  const to = second?.address ?? address;
  const base = (subject, more = {}) => ({ from: address, to, subject: `${tag} ${subject}`, text: `Probe ${subject}`, messageId: newMessageId(address), ...more });

  /** What became of the Message-ID of one sent message, here and at the recipient. */
  const kept = async (sentId, wanted, subject) => {
    const m = await headersOf(c, sentId);
    const got = header(m, 'Message-ID');
    const out = { kept: got === wanted, originalHeader: header(m, 'X-Google-Original-Message-ID') === wanted, sentLabel: (m.labelIds ?? []).includes('SENT') };
    const byId = await find(c, `rfc822msgid:${wanted.replace(/[<>]/g, '')}`);
    out.foundByOurId = byId.ids.includes(sentId);
    out.foundAfterMs = out.foundByOurId ? byId.ms : null;
    if (second) {
      const there = await find(second.c, `subject:"${tag} ${subject}"`, 24);
      there.ids.forEach((i) => theirs.add(i));
      out.recipient = there.ids.length ? { copies: there.ids.length, kept: header(await headersOf(second.c, there.ids[0]), 'Message-ID') === wanted } : 'not arrived';
    }
    return out;
  };

  try {
    await ask('account', async () => {
      const p = await c.get('profile');
      if (p.emailAddress.toLowerCase() !== address.toLowerCase()) throw new Error('signed in as another account');
      return { messages: p.messagesTotal };
    });
    if (answers.account.failed) return answers;

    let parent = null;
    await ask('messageId: messages.send, JSON', async () => {
      const msg = base('json');
      const sent = await c.post('messages/send', { raw: (await build(msg)).toString('base64url') });
      mine.add(sent.id);
      parent = { ...msg, id: sent.id, threadId: sent.threadId };
      return kept(sent.id, msg.messageId, 'json');
    });
    await ask('messageId: messages.send, upload', async () => {
      const msg = base('upload');
      const sent = await c.upload('messages/send', await build(msg));
      mine.add(sent.id);
      return kept(sent.id, msg.messageId, 'upload');
    });
    await ask('messageId: draft, then drafts.send', async () => {
      const msg = base('draft');
      const d = await c.post('drafts', { message: { raw: (await build(msg)).toString('base64url') } });
      drafts.add(d.id);
      const inDraft = header(await headersOf(c, d.message.id), 'Message-ID') === msg.messageId;
      const sent = await c.post('drafts/send', { id: d.id });
      mine.add(sent.id);
      let gone = false;
      try { await c.get(`drafts/${d.id}`); } catch (e) { gone = e.status === 404; }
      if (gone) drafts.delete(d.id);
      return { keptInDraft: inDraft, draftGoneAfterSend: gone, newId: sent.id !== d.message.id, ...(await kept(sent.id, msg.messageId, 'draft')) };
    });

    await ask('threads', async () => {
      if (!parent) throw new Error('no first message to answer');
      const real = header(await headersOf(c, parent.id), 'Message-ID');
      const reply = async (extra) => {
        const raw = await build({ ...base('json', { inReplyTo: real, references: [real] }), subject: `Re: ${parent.subject}` });
        const sent = await c.post('messages/send', { raw: raw.toString('base64url'), ...extra });
        mine.add(sent.id);
        return sent.threadId === parent.threadId;
      };
      return { joinsWithThreadId: await reply({ threadId: parent.threadId }), joinsByHeadersAlone: await reply({}) };
    });

    await ask('attachments', async () => {
      const bytes = randomBytes(300_000);
      const raw = await build(base('attachment', { attachments: [{ filename: 'probe.bin', content: bytes }] }));
      const out = {};
      const check = async (id) => {
        const stored = Buffer.from((await c.get(`messages/${id}`, { format: 'raw' })).raw, 'base64url');
        const parsed = await simpleParser(stored);
        const full = await c.get(`messages/${id}`, { format: 'full' });
        const part = (full.payload.parts ?? []).find((p) => p.filename === 'probe.bin');
        const one = part?.body?.attachmentId ? Buffer.from((await c.get(`messages/${id}/attachments/${part.body.attachmentId}`)).data, 'base64url') : Buffer.alloc(0);
        const text = (b) => b.toString('latin1').split('\r\n\r\n').slice(1).join('\r\n\r\n');
        return { rawFormat: sha(parsed.attachments[0]?.content ?? '') === sha(bytes), attachmentsGet: sha(one) === sha(bytes), sizeStated: part?.body?.size === bytes.length, bodyUntouched: text(stored) === text(raw) };
      };
      const d = await c.upload('drafts', raw);
      drafts.add(d.id);
      out.draft = await check(d.message.id);
      const sent = await c.post('drafts/send', { id: d.id });
      drafts.delete(d.id);
      mine.add(sent.id);
      out.sent = await check(sent.id);
      return out;
    });

    // The rest puts messages straight into the mailbox: nothing is sent.
    await ask('label', async () => { labelId = (await c.post('labels', { name: tag })).id; return { made: true }; });
    if (!labelId) return answers;
    const insert = async (raw, more = [], source = 'dateHeader') => {
      const m = await c.post(`messages?internalDateSource=${source}`, { raw: raw.toString('base64url'), labelIds: [labelId, ...more] });
      mine.add(m.id);
      return m.id;
    };

    await ask('order', async () => {
      // Dates out of step with arrival, so the two orders can be told apart.
      const days = [5, 1, 9, 3, 11, 7, 2, 10, 4, 8, 6, 12];
      const arrived = [];
      for (const d of days) arrived.push(await insert(await build({ ...base(`order ${d}`), date: new Date(Date.UTC(2026, 0, d, 12)) })));
      await wait(3000);
      const listed = [];
      let pageToken;
      let pages = 0;
      do {
        const r = await c.get('messages', { labelIds: [labelId], maxResults: 5, ...(pageToken ? { pageToken } : {}) });
        listed.push(...(r.messages ?? []).map((m) => m.id));
        pageToken = r.nextPageToken;
        pages++;
      } while (pageToken && pages < 10);
      const dates = [];
      for (const id of listed) dates.push(Number((await c.get(`messages/${id}`, { format: 'minimal' })).internalDate));
      return { listed: listed.length, of: arrived.length, pages, newestDateFirst: down(dates), lastArrivedFirst: listed.join() === [...arrived].reverse().join(), dayOrder: dates.map((t) => new Date(t).getUTCDate()).join(' ') };
    });

    await ask('text encoding', async () => {
      const one = async (charset, encoding, body, expected) => {
        const text = encoding === 'base64' ? body.toString('base64') : [...body].map((b) => (b > 126 ? `=${b.toString(16).toUpperCase().padStart(2, '0')}` : String.fromCharCode(b))).join('');
        const id = await insert(Buffer.from([`From: ${address}`, `To: ${address}`, `Subject: ${tag} ${charset}`, `Message-ID: ${newMessageId(address)}`, 'Date: Thu, 15 Jan 2026 12:00:00 +0000', 'MIME-Version: 1.0', `Content-Type: text/plain; charset=${charset}`, `Content-Transfer-Encoding: ${encoding}`, '', text, ''].join('\r\n'), 'latin1'));
        const p = (await c.get(`messages/${id}`, { format: 'full' })).payload;
        const got = Buffer.from(p.body.data ?? '', 'base64url');
        const is = got.toString('utf8').trim() === expected ? 'turned into UTF-8' : got.subarray(0, body.length).equals(body) ? 'original bytes' : 'something else';
        return { data: is, headerSays: header({ payload: p }, 'Content-Type') };
      };
      return {
        windows1252: await one('windows-1252', 'quoted-printable', Buffer.from('Caf\xe9 \x80 20', 'latin1'), 'Caf\u00e9 \u20ac 20'),
        shiftJis: await one('Shift_JIS', 'base64', Buffer.from([0x93, 0xfa, 0x96, 0x7b]), '\u65e5\u672c')
      };
    });

    await ask('search', async () => {
      const a = await insert(await build({ ...base('findme'), text: 'the words in:spam are here' }));
      const other = await insert(await build({ ...base('findme two'), text: 'nothing to see' }));
      const count = async (o) => ((await c.get('messages', { maxResults: 50, ...o })).messages ?? []).map((m) => m.id);
      await find(c, `subject:"${tag} findme two"`);
      const both = await count({ labelIds: [labelId], q: `subject:"${tag} findme"` });
      const words = await count({ labelIds: [labelId], q: '"in:spam"' });
      const elsewhere = await count({ labelIds: ['SENT'], q: `subject:"${tag} findme"` });
      return { labelAndQueryTogether: both.includes(a) && both.includes(other) && !elsewhere.includes(a), quotedOperatorIsWords: words.includes(a) && !words.includes(other) };
    });

    await ask('filing', async () => {
      const id = await insert(await build(base('filing')), ['INBOX', 'UNREAD'], 'receivedTime');
      const labels = async () => (await c.get(`messages/${id}`, { format: 'minimal' })).labelIds ?? [];
      const start = await labels();
      await c.post(`messages/${id}/modify`, { removeLabelIds: ['UNREAD'] });
      await c.post(`messages/${id}/modify`, { removeLabelIds: ['INBOX'] });
      const archived = await labels();
      await c.post(`messages/${id}/modify`, { addLabelIds: ['SPAM'] });
      const junk = await labels();
      return { startedInInbox: start.includes('INBOX') && start.includes('UNREAD'), archivedSameId: !archived.includes('INBOX') && !archived.includes('UNREAD') && archived.includes(labelId), junk: junk.includes('SPAM') };
    });
    return answers;
  } finally {
    let left = 0;
    const tidy = async (fn) => { try { await fn(); } catch { left++; } };
    for (const id of drafts) await tidy(() => c.del(`drafts/${id}`));
    for (const id of mine) await tidy(() => c.post(`messages/${id}/trash`));
    // Everything that reached the second account carries this run's tag.
    if (second) await tidy(async () => { for (const m of (await second.c.get('messages', { q: `subject:"${tag}"`, maxResults: 50 })).messages ?? []) theirs.add(m.id); });
    if (second) for (const id of theirs) await tidy(() => second.c.post(`messages/${id}/trash`));
    if (labelId) await tidy(() => c.del(`labels/${labelId}`));
    answers.tidied = { trashed: mine.size + theirs.size, left };
    log('tidied', answers.tidied);
  }
}

/** The project's Google key, from the environment or a checkout's .env. */
function googleKey() {
  const env = { ...process.env };
  const common = path.resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim());
  for (const dir of [root, path.dirname(common)]) {
    let text = '';
    try { text = fs.readFileSync(path.join(dir, '.env'), 'utf8'); } catch { continue; }
    for (const m of text.matchAll(/^\s*(GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET)\s*=\s*["']?([^"'\r\n]+?)["']?\s*$/gm)) env[m[1]] ??= m[2];
  }
  return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : null;
}

async function signedIn(key, address) {
  const loadTs = require(path.join(root, 'test', 'load-ts.cjs'));
  const { signIn } = loadTs('src/main/googleAuth.ts');
  console.log(`Sign in as ${address} in the browser window that opens.`);
  const res = await signIn({
    client: key,
    scopes: ['openid', 'email', MODIFY],
    loginHint: address,
    // Only gmail.modify: an earlier wider grant would hide what it can't do.
    openExternal: (url) => new Promise((resolve, reject) => {
      const u = new URL(url);
      u.searchParams.delete('include_granted_scopes');
      const [cmd, args] = process.platform === 'darwin' ? ['open', [u.toString()]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', u.toString()]] : ['xdg-open', [u.toString()]];
      execFile(cmd, args, (e) => (e ? reject(e) : resolve()));
    })
  });
  if (!res.ok) throw new Error(res.reason);
  if (res.email.toLowerCase() !== address.toLowerCase()) throw new Error(`That was another account. Sign in as ${address}.`);
  const scopes = (res.tokens.scope ?? '').split(' ');
  if (!scopes.includes(MODIFY)) throw new Error('The Gmail box was not ticked on Google\'s page.');
  if (scopes.includes(FULL)) throw new Error('This account still has the old full mail access. Remove Don\'t Be Michael at myaccount.google.com/connections, then run this again.');
  return { address, c: client(res.tokens.access_token) };
}

async function main() {
  const [address, other] = process.argv.slice(2);
  if (![address, ...(other ? [other] : [])].every((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a ?? ''))) {
    console.error('Usage: node tools/gmail-probe/run.cjs <test account> [second test account]');
    process.exit(2);
  }
  const key = googleKey();
  if (!key) throw new Error('No Google key: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or put them in .env.');
  const first = await signedIn(key, address);
  const second = other ? await signedIn(key, other) : undefined;
  const answers = await probe({ ...first, second, log: (name, a) => console.log(`\n${name}\n  ${JSON.stringify(a)}`) });
  if (Object.values(answers).some((a) => a.failed)) process.exitCode = 1;
}

module.exports = { probe, client };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
