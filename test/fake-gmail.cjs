'use strict';

/**
 * A Gmail that answers the API calls the app makes (docs/designs/gmail-api.md),
 * with the behavior measured on a real account on 2026-12-23
 * (tools/gmail-probe/run.cjs): it replaces every Message-ID it is given, sends
 * one draft once, joins a conversation only when told its id, lists the newest
 * first, and gives text as UTF-8. A search it does not know, or one where an
 * operator got inside the quotes (which real Gmail runs), fails the test.
 *
 * `before(call)` can answer or throw in place of Gmail, and `after(call)` can
 * lose the answer of a call Gmail already did.
 */

// The mail parser's own decoder: Node 20's TextDecoder reads windows-1252 as latin1, so "€" comes out wrong.
const iconv = require(require.resolve('iconv-lite', { paths: [require.resolve('mailparser')] }));

const SYSTEM = ['INBOX', 'SENT', 'DRAFT', 'SPAM', 'TRASH', 'UNREAD', 'STARRED', 'IMPORTANT'];

const headersOf = (head) => head.replace(/\r\n[ \t]+/g, ' ').split('\r\n').filter(Boolean).map((l) => ({ name: l.slice(0, l.indexOf(':')), value: l.slice(l.indexOf(':') + 1).trim() }));
const pick = (headers, name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;

/** One MIME entity as Gmail's `full` payload; attachment bytes go to `files`. */
function payloadOf(raw, files, partId = '') {
  const cut = raw.indexOf('\r\n\r\n');
  const headers = headersOf(raw.subarray(0, cut).toString('utf8'));
  const body = raw.subarray(cut + 4);
  const type = pick(headers, 'content-type') ?? 'text/plain';
  const mimeType = type.split(';')[0].trim().toLowerCase();
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  const filename = /filename="?([^";]+)"?/i.exec(pick(headers, 'content-disposition') ?? '')?.[1] ?? /name="?([^";]+)"?/i.exec(type)?.[1] ?? '';
  const out = { partId, mimeType, filename, headers, body: { size: 0 } };
  if (boundary) {
    const parts = body.toString('latin1').split(`--${boundary}`).slice(1, -1).map((p) => Buffer.from(p.replace(/^\r\n/, '').replace(/\r\n$/, ''), 'latin1'));
    out.parts = parts.map((p, i) => payloadOf(p, files, partId ? `${partId}.${i}` : String(i)));
    return out;
  }
  const encoding = (pick(headers, 'content-transfer-encoding') ?? '').toLowerCase();
  let bytes = encoding === 'base64' ? Buffer.from(body.toString('latin1'), 'base64')
    : encoding === 'quoted-printable' ? Buffer.from(body.toString('latin1').replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1')
      : body;
  const charset = /charset="?([\w-]+)"?/i.exec(type)?.[1];
  if (mimeType.startsWith('text/') && charset && !/^utf-?8$/i.test(charset)) bytes = Buffer.from(iconv.decode(bytes, charset), 'utf8');
  out.body.size = bytes.length;
  if (filename) { const id = `att${files.length}`; files.push(bytes); out.body.attachmentId = id; } else out.body.data = bytes.toString('base64url');
  return out;
}

function fakeGmail({ now = () => Date.now() } = {}) {
  const accounts = new Map();
  let n = 0x18c5f30000000000n;
  const gmail = {
    calls: [], sent: [], before: null, after: null, most: 0,
    /** An account and the token that opens it. */
    account(address, token) {
      const a = { address, token, messages: new Map(), drafts: new Map(), labels: new Map() };
      accounts.set(token, a);
      return a;
    },
    /** Puts mail in an account and returns its message. */
    put(a, { from = 'Ann <ann@customer.example>', to = a.address, subject = 'Hello', body = 'Hi there.', id = `<${n}@customer.example>`, at = now(), labels = ['INBOX', 'UNREAD'], headers = [], raw, threadId, gmailId } = {}) {
      const bytes = raw ?? Buffer.from([`From: ${from}`, `To: ${to}`, `Subject: ${subject}`, `Message-ID: ${id}`, `Date: ${new Date(at).toUTCString()}`, ...headers, 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n'));
      const key = gmailId ?? (n++).toString(16);
      const m = { id: key, threadId: threadId ?? key, labels: new Set(labels), raw: bytes, at };
      a.messages.set(key, m);
      return m;
    },
    fetch: async (url, o = {}) => {
      const token = /^Bearer (.+)$/.exec(o.headers?.authorization ?? '')?.[1];
      const u = new URL(url);
      const call = { method: o.method, path: u.pathname.replace('/upload', '').replace('/gmail/v1/users/me/', ''), upload: u.pathname.startsWith('/upload'), query: u.searchParams, body: o.body, token };
      gmail.calls.push(call);
      gmail.open = (gmail.open ?? 0) + 1;
      gmail.most = Math.max(gmail.most, gmail.open);
      try {
        await new Promise((r) => setImmediate(r));
        if (o.signal?.aborted) throw o.signal.reason;
        const early = await gmail.before?.(call);
        if (early) return early;
        const a = accounts.get(token);
        const res = a ? answer(a, call) : refuse(401, 'authError', 'Invalid Credentials');
        await gmail.after?.(call);
        if (o.signal?.aborted) throw o.signal.reason; // as fetch does while an answer is on its way
        return res;
      } finally { gmail.open--; }
    }
  };
  const json = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  const refuse = (status, reason, message = reason) => json({ error: { code: status, message, errors: [{ reason, message }] } }, status);
  gmail.refuse = refuse;
  /** What fetch throws when the connection drops, before or after it was made. */
  gmail.drop = (code = 'ECONNRESET') => Object.assign(new TypeError('fetch failed'), { cause: { code } });
  gmail.header = (m, name) => pick(headersOf(m.raw.subarray(0, m.raw.indexOf('\r\n\r\n')).toString('utf8')), name);

  /** Gmail gives every message it makes a Message-ID of its own. */
  const own = (raw) => {
    const cut = raw.indexOf('\r\n\r\n');
    const head = raw.subarray(0, cut).toString('latin1').replace(/^Message-ID:.*$/mi, `Message-ID: <CA${n}@mail.gmail.com>`);
    return Buffer.concat([Buffer.from(head, 'latin1'), raw.subarray(cut)]);
  };

  const terms = (q) => {
    const out = [];
    let rest = q;
    while ((rest = rest.trim())) {
      const m = /^(\{(?<any>[^{}]*)\}|(?<op>(?:from|subject|rfc822msgid|after|before|is):|-in:)?(?:"(?<quoted>[^"]*)"|(?<word>[^\s"{}]+)))/.exec(rest);
      if (!m) throw new Error(`Gmail would read this search in its own way: ${q}`);
      const { any, op = '', quoted, word } = m.groups;
      if (quoted !== undefined && (/[:{}()|-]/.test(quoted) || /\b(OR|AND|AROUND)\b/.test(quoted))) throw new Error(`an operator got into the search: ${q}`);
      out.push(any !== undefined ? { any: terms(any).map((t) => [t]) } : { op, text: quoted ?? word });
      rest = rest.slice(m[0].length);
    }
    return out;
  };
  const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  const matches = (m, t) => {
    if (t.any) return t.any.some((x) => x.every((y) => matches(m, y)));
    switch (t.op) {
      case 'from:': return t.text.includes('@') ? (gmail.header(m, 'from') ?? '').toLowerCase().includes(t.text) : plain(gmail.header(m, 'from') ?? '').includes(plain(t.text));
      case 'subject:': return plain(gmail.header(m, 'subject') ?? '').includes(plain(t.text));
      case 'rfc822msgid:': return gmail.header(m, 'message-id') === `<${t.text}>`;
      case 'after:': return m.at >= Number(t.text) * 1000;
      case 'before:': return m.at < Number(t.text) * 1000;
      case 'is:': if (t.text !== 'read') break; return !m.labels.has('UNREAD');
      case '-in:': if (t.text !== 'drafts') break; return !m.labels.has('DRAFT');
      case '': return plain(m.raw.toString('utf8')).includes(plain(t.text));
    }
    throw new Error(`the fake knows no ${t.op}${t.text}`);
  };

  function answer(a, { method, path, upload, query, body: sent }) {
    const [kind, id, sub, subId] = path.split('/');
    const body = sent && !upload ? JSON.parse(sent) : {};
    const missing = () => refuse(404, 'notFound', 'Requested entity was not found.');
    const view = (m, format) => {
      const files = [];
      const payload = payloadOf(m.raw, files);
      return {
        id: m.id, threadId: m.threadId, labelIds: [...m.labels], internalDate: String(m.at), sizeEstimate: m.raw.length,
        ...(format === 'raw' ? { raw: m.raw.toString('base64url') } : format === 'full' ? { payload } : format === 'minimal' ? {} : { payload: { mimeType: payload.mimeType, headers: payload.headers } })
      };
    };
    if (kind === 'profile') return json({ emailAddress: a.address });
    if (kind === 'labels') {
      if (method === 'GET') return json({ labels: [...SYSTEM.map((l) => ({ id: l, name: l, type: 'system' })), ...[...a.labels].map(([name, lid]) => ({ id: lid, name, type: 'user' }))] });
      if (a.labels.has(body.name)) return refuse(409, 'aborted', 'Label name exists or conflicts');
      a.labels.set(body.name, `Label_${a.labels.size + 1}`);
      return json({ id: a.labels.get(body.name), name: body.name });
    }
    if (kind === 'threads') {
      const list = [...a.messages.values()].filter((m) => m.threadId === id);
      return list.length ? json({ id, messages: list.map((m) => view(m, 'metadata')) }) : missing();
    }
    if (kind === 'drafts') {
      if (method === 'DELETE') { const d = a.drafts.get(id); if (!d) return missing(); a.drafts.delete(id); a.messages.delete(d.id); return json({}, 204); }
      if (method === 'GET' && id) return a.drafts.has(id) ? json({ id }) : missing();
      if (method === 'GET') return json({ drafts: [...a.drafts].reverse().map(([did, m]) => ({ id: did, message: { id: m.id, threadId: m.threadId } })) });
      if (id === 'send') {
        const d = a.drafts.get(body.id);
        if (!d) return missing();
        a.drafts.delete(body.id);
        a.messages.delete(d.id);
        const m = gmail.put(a, { raw: own(d.raw), labels: ['SENT'], threadId: d.threadId });
        gmail.sent.push({ from: a.address, to: gmail.header(m, 'to'), subject: gmail.header(m, 'subject'), message: m });
        return json({ id: m.id, threadId: m.threadId, labelIds: ['SENT'] });
      }
      let raw; let threadId;
      if (upload) {
        const all = Buffer.from(sent).toString('latin1');
        const mark = all.slice(2, all.indexOf('\r\n'));
        const [, meta, mail] = all.split(`--${mark}`);
        threadId = JSON.parse(meta.slice(meta.indexOf('\r\n\r\n'))).message.threadId;
        raw = Buffer.from(mail.slice(mail.indexOf('\r\n\r\n') + 4, -2), 'latin1');
      } else { raw = Buffer.from(body.message.raw, 'base64url'); threadId = body.message.threadId; }
      const m = gmail.put(a, { raw: own(raw), labels: ['DRAFT'], threadId });
      a.drafts.set(`r${m.id}`, m);
      return json({ id: `r${m.id}`, message: { id: m.id, threadId: m.threadId } });
    }
    if (id === 'batchModify') {
      for (const mid of body.ids) {
        const m = a.messages.get(mid);
        for (const l of body.removeLabelIds ?? []) m?.labels.delete(l);
        for (const l of body.addLabelIds ?? []) m?.labels.add(l);
      }
      return json({}, 204);
    }
    if (!id) {
      const labels = query.getAll('labelIds');
      const q = terms(query.get('q') ?? '');
      let list = [...a.messages.values()].filter((m) => labels.every((l) => m.labels.has(l)) && q.every((t) => matches(m, t)));
      if (query.get('includeSpamTrash') !== 'true') list = list.filter((m) => !m.labels.has('SPAM') && !m.labels.has('TRASH'));
      list.sort((x, y) => y.at - x.at || (BigInt(`0x${y.id}`) > BigInt(`0x${x.id}`) ? 1 : -1));
      const from = Number(query.get('pageToken') ?? 0);
      const size = Number(query.get('maxResults') ?? 100);
      return json({ messages: list.slice(from, from + size).map((m) => ({ id: m.id, threadId: m.threadId })), ...(list.length > from + size ? { nextPageToken: String(from + size) } : {}) });
    }
    const m = a.messages.get(id);
    if (!m) return missing();
    if (sub === 'attachments') { const files = []; payloadOf(m.raw, files); return json({ data: files[Number(subId.slice(3))].toString('base64url') }); }
    return json(view(m, query.get('format') ?? 'full'));
  }
  return gmail;
}

module.exports = { fakeGmail };
