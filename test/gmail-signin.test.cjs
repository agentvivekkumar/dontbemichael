'use strict';

/**
 * Gmail through Sign in with Google (docs/designs/gmail-signin.md): the one
 * status rule both Settings rows read, the save order (scope, address, test,
 * then the account, then the mailbox), the switch from an app password, the
 * Gmail flag on the Google account, several Gmail accounts in one business
 * each granted to its own member (GS-R1), the token login and its hourly
 * retire, the stale token retry, and cancel. No real Google is used.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const loadTs = require('./load-ts.cjs');
const { fakeGmail } = require('./fake-gmail.cjs');

const shared = loadTs('src/shared/google.ts');
const boxes = loadTs('src/shared/mailboxes.ts');
const auth = loadTs('src/main/googleAuth.ts');
const google = loadTs('src/main/google.ts');
const mail = loadTs('src/main/mail.ts');

const MAIL_SCOPE = `openid email ${shared.GMAIL_SCOPE}`;
const acct = (id, email, extra = {}) => ({ id, email, services: [], mail: true, keyFingerprint: 'fp', status: 'connected', createdAt: 1, updatedAt: 1, ...extra });
const gmailBox = (id, address, accountId, extra = {}) => ({
  id, address, provider: 'gmail', imap: boxes.PROVIDER_PRESETS.gmail.imap, smtp: boxes.PROVIDER_PRESETS.gmail.smtp,
  auth: 'google', googleAccountId: accountId, status: 'connected', createdAt: 1, updatedAt: 1, ...extra
});

/** A Gmail where any token opens the account named in it ("at:sales@example.com:1"),
 *  and "at-1" opens sales@example.com. `logins` are the tokens that logged in. */
function fakeServers(opts = {}) {
  const gmail = fakeGmail();
  const logins = [];
  const known = new Set();
  gmail.before = (call) => {
    if (!known.has(call.token)) { known.add(call.token); gmail.account(/^at:([^:]+)/.exec(call.token)?.[1] ?? 'sales@example.com', call.token); }
    if (call.path === 'profile') {
      logins.push(call.token);
      return opts.refuse?.(call.token, logins.length) ? gmail.refuse(401, 'authError') : undefined;
    }
    return opts.before?.(call, gmail);
  };
  return { gmail, logins };
}

/** The office config and the stores saveGmailSignIn and saveGoogleSignIn write. */
function office(start = {}) {
  let cfg = { mailboxes: [], google: [], agentCapabilities: {}, ...start };
  const secrets = new Map(Object.entries(start.secrets ?? {}));
  delete cfg.secrets;
  let n = 0;
  const admin = {
    getConfig: () => cfg,
    saveConfig: (p) => { cfg = { ...cfg, ...p }; },
    setSecret: (ref, v) => { secrets.set(ref, v); return { ok: true }; },
    deleteSecret: (ref) => { secrets.delete(ref); return true; }
  };
  const googleDeps = {
    getConfig: () => cfg, saveConfig: (p) => { cfg = { ...cfg, ...p }; },
    setSecret: (ref, v) => { secrets.set(ref, v); return { ok: true }; }, getSecret: (ref) => secrets.get(ref), deleteSecret: (ref) => secrets.delete(ref),
    revoke: async () => true, forgetToken: () => {}, newId: () => `g${++n}`, now: () => 5
  };
  const primed = [];
  const link = {
    saveAccount: (email, rt, scope) => google.saveGoogleSignIn(googleDeps, email, rt, scope, 'fp'),
    prime: (id, token, exp) => primed.push([id, token, exp])
  };
  return { cfg: () => cfg, secrets, admin, googleDeps, link, primed };
}

function service(o, servers, extra = {}) {
  return new mail.MailService({
    getConfig: () => o.cfg(),
    getPassword: (id) => o.secrets.get(`mail:${id}`),
    markStatus: () => {},
    createImap: () => { throw new Error('a signed in mailbox never opens IMAP'); },
    createSmtp: () => { throw new Error('a signed in mailbox never opens SMTP'); },
    gmail: { fetchImpl: servers.gmail.fetch, wait: async () => {} },
    resolveMx: async () => [],
    ...extra
  });
}

const got = (email, scope = MAIL_SCOPE) => ({ email, refreshToken: 'rt', accessToken: 'at-1', expiresIn: 3600, scope });

test('one status rule: a signed in mailbox follows its Google account first', () => {
  // Value: protects=the mailbox row and the Google row never disagree (D-DR3); fails_when=a row reads only its own status
  const box = gmailBox('sales', 'sales@example.com', 'g1');
  const ok = boxes.mailboxNeedsAttention({ google: [acct('g1', 'sales@example.com')] }, box);
  assert.deepEqual(ok, { needs: false });
  assert.deepEqual(boxes.mailboxNeedsAttention({ google: [] }, box), { needs: true, reason: boxes.GOOGLE_ACCOUNT_GONE });
  const refused = boxes.mailboxNeedsAttention({ google: [acct('g1', 'sales@example.com', { status: 'needs-attention', statusReason: 'Google no longer accepts this sign in. Sign in again.' })] }, box);
  assert.equal(refused.needs, true);
  assert.match(refused.reason, /no longer accepts/);
  assert.deepEqual(boxes.mailboxNeedsAttention({ google: [acct('g1', 'sales@example.com', { mail: undefined })] }, box), { needs: true, reason: boxes.GMAIL_ACCESS_OFF });
  // Its own failure still counts once the account is fine.
  assert.deepEqual(boxes.mailboxNeedsAttention({ google: [acct('g1', 'sales@example.com')] }, { ...box, status: 'needs-attention', statusReason: 'IMAP is off.' }), { needs: true, reason: 'IMAP is off.' });
  // An app password mailbox never looks at Google.
  assert.deepEqual(boxes.mailboxNeedsAttention({ google: [] }, { ...box, auth: undefined, googleAccountId: undefined }), { needs: false });
  // A grant on it pauses with the account.
  const cfg = { mailboxes: [box], google: [], agentCapabilities: { ana: { email: { enabled: true, mailboxes: ['sales'], send: true } } } };
  assert.equal(boxes.grantPaused(cfg, 'sales', () => true), true);
});

test('the Gmail scope is its own flag, never a member service', () => {
  assert.equal(shared.hasMailScope(MAIL_SCOPE), true);
  assert.equal(shared.hasMailScope(`openid email ${shared.GOOGLE_SCOPES.calendar}`), false);
  assert.equal(shared.hasMailScope(undefined), false);
  assert.deepEqual(shared.gmailScopes(), ['openid', 'email', shared.GMAIL_SCOPE]);
  assert.equal(shared.servicesFromScopes(MAIL_SCOPE).length, 0, 'Gmail is not a Calendar or Drive service');
  const o = office();
  const first = google.saveGoogleSignIn(o.googleDeps, 'sales@example.com', 'rt', `${MAIL_SCOPE} ${shared.GOOGLE_SCOPES.calendar}`, 'fp');
  assert.equal(first.account.mail, true);
  assert.deepEqual(first.account.services, ['calendar']);
  // A later sign in that comes back without Gmail (unticked) drops the flag.
  const later = google.saveGoogleSignIn(o.googleDeps, 'sales@example.com', 'rt2', `openid email ${shared.GOOGLE_SCOPES.calendar}`, 'fp');
  assert.equal(later.account.id, first.account.id);
  assert.equal('mail' in later.account, false);
});

test('save order: Gmail not ticked, wrong account, failed test each save nothing', async () => {
  // Value: protects=nothing is kept for a sign in that cannot read mail (eng A2); fails_when=the account or token is stored before the test
  const o = office();
  const servers = fakeServers();
  const svc = service(o, servers);
  const presets = boxes.PROVIDER_PRESETS;
  const input = { provider: 'gmail', address: 'sales@example.com' };

  const noMail = await mail.saveGmailSignIn(svc, o.admin, o.link, presets, input, got('sales@example.com', 'openid email'));
  assert.deepEqual(noMail, { ok: false, kind: 'auth', reason: mail.GMAIL_NOT_GIVEN });

  const wrong = await mail.saveGmailSignIn(svc, o.admin, o.link, presets, input, got('owner@example.com'));
  assert.equal(wrong.ok, false);
  assert.match(wrong.reason, /You signed in as owner@example\.com\. Sign in with sales@example\.com/);
  assert.equal(servers.logins.length, 0, 'no login is tried for the wrong account');

  const refused = fakeServers({ refuse: () => true });
  const res = await mail.saveGmailSignIn(service(o, refused), o.admin, o.link, presets, input, got('Sales@Example.com'));
  assert.equal(res.ok, false);
  assert.equal(res.reason, mail.GOOGLE_MAIL_REFUSED, 'a signed in mailbox is never told about app passwords');
  assert.deepEqual(o.cfg().google, [], 'no Google account saved');
  assert.deepEqual(o.cfg().mailboxes, [], 'no mailbox saved');
  assert.equal(o.secrets.size, 0);
  svc.closeAll();
});

test('a sign in that works: tested with the token, then the account, then the linked mailbox', async () => {
  const o = office();
  const servers = fakeServers();
  const svc = service(o, servers);
  const res = await mail.saveGmailSignIn(svc, o.admin, o.link, boxes.PROVIDER_PRESETS, { provider: 'gmail', address: ' sales@example.com ' }, got('sales@example.com'));
  assert.equal(res.ok, true);
  assert.deepEqual(servers.logins, ['at-1']);
  const [a] = o.cfg().google;
  assert.equal(a.email, 'sales@example.com');
  assert.equal(a.mail, true);
  assert.equal(o.secrets.get(`google:${a.id}`), 'rt', 'the refresh token sits with the account, once');
  const [m] = o.cfg().mailboxes;
  assert.equal(m.auth, 'google');
  assert.equal(m.googleAccountId, a.id);
  assert.equal(m.address, 'sales@example.com');
  assert.equal(o.secrets.has(`mail:${m.id}`), false, 'no password is stored for it');
  assert.deepEqual(o.primed, [[a.id, 'at-1', 3600]]);
  // The same address again is refused, not a second record.
  const again = await mail.saveGmailSignIn(svc, o.admin, o.link, boxes.PROVIDER_PRESETS, { provider: 'gmail', address: 'sales@example.com' }, got('sales@example.com'));
  assert.equal(again.ok, false);
  assert.match(again.reason, /already connected/);
  svc.closeAll();
});

test('switch from an app password keeps the id and grants, and deletes the password only after it works', async () => {
  // Value: protects=D-DR4 switch inside Edit and Fix; fails_when=the password goes before the test or the grants are lost
  const pw = { ...gmailBox('sales', 'sales@example.com'), auth: undefined, googleAccountId: undefined, keepInInbox: true };
  const caps = { ana: { email: { enabled: true, mailboxes: ['sales'], send: true } } };
  const o = office({ mailboxes: [pw], agentCapabilities: caps, secrets: { 'mail:sales': 'app-pass' } });
  const failing = fakeServers({ refuse: () => true });
  const bad = await mail.saveGmailSignIn(service(o, failing), o.admin, o.link, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: 'sales@example.com' }, got('sales@example.com'));
  assert.equal(bad.ok, false);
  assert.equal(o.secrets.get('mail:sales'), 'app-pass', 'a failed switch keeps the working password');
  assert.equal(o.cfg().mailboxes[0].auth, undefined);

  const servers = fakeServers();
  const svc = service(o, servers);
  const res = await mail.saveGmailSignIn(svc, o.admin, o.link, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: 'sales@example.com' }, got('sales@example.com'));
  assert.equal(res.ok, true);
  assert.equal(res.record.id, 'sales');
  assert.equal(res.record.keepInInbox, true);
  assert.equal(o.secrets.has('mail:sales'), false);
  assert.deepEqual(o.cfg().agentCapabilities, caps, 'grants are untouched');
  // A fix must be for the same address.
  const other = await mail.saveGmailSignIn(svc, o.admin, o.link, boxes.PROVIDER_PRESETS, { id: 'sales', provider: 'gmail', address: 'owner@example.com' }, got('owner@example.com'));
  assert.equal(other.ok, false);
  assert.match(other.reason, /This mailbox is sales@example\.com/);
  svc.closeAll();
});

test('GS-R1: several Gmail accounts in one business, each mailbox its own account and member', async () => {
  // Value: protects=owner requirement GS-R1 (several Gmail per business, each assigned to a different member); fails_when=a second sign in replaces the first or a mailbox reads another's token
  const o = office();
  const servers = fakeServers();
  const svc = service(o, servers);
  for (const who of ['sales', 'support', 'billing']) {
    const res = await mail.saveGmailSignIn(svc, o.admin, o.link, boxes.PROVIDER_PRESETS, { provider: 'gmail', address: `${who}@example.com` }, { ...got(`${who}@example.com`), refreshToken: `rt-${who}`, accessToken: `at:${who}@example.com` });
    assert.equal(res.ok, true, who);
  }
  const cfg = o.cfg();
  assert.equal(cfg.google.length, 3);
  assert.equal(cfg.mailboxes.length, 3);
  const accountOf = Object.fromEntries(cfg.mailboxes.map((m) => [m.address, cfg.google.find((a) => a.id === m.googleAccountId).email]));
  assert.deepEqual(accountOf, { 'sales@example.com': 'sales@example.com', 'support@example.com': 'support@example.com', 'billing@example.com': 'billing@example.com' });
  for (const a of cfg.google) assert.equal(o.secrets.get(`google:${a.id}`), `rt-${a.email.split('@')[0]}`);

  // Each member gets a different mailbox, and each mailbox logs in with its own token.
  const caps = {};
  ['ana', 'ben', 'cy'].forEach((agent, i) => { caps[agent] = { email: { enabled: true, mailboxes: [cfg.mailboxes[i].id], send: true } }; });
  o.admin.saveConfig({ agentCapabilities: caps });
  const tokenOf = (mailboxId) => `at:${o.cfg().google.find((a) => a.id === o.cfg().mailboxes.find((m) => m.id === mailboxId).googleAccountId).email}:live`;
  const reading = fakeServers();
  const live = service(o, reading, { getAccessToken: async (id) => ({ token: tokenOf(id), expiresAt: Date.now() + 3600_000 }) });
  for (const m of o.cfg().mailboxes) await live.search(m.id, {});
  assert.deepEqual(reading.logins, o.cfg().mailboxes.map((m) => `at:${m.address}:live`));
  // Each member reads only the mailbox granted to it.
  const ids = o.cfg().mailboxes.map((m) => m.id);
  ['ana', 'ben', 'cy'].forEach((agent, i) => {
    for (const [j, id] of ids.entries()) assert.equal(boxes.mailAccess(o.cfg(), agent, id, 'read').ok, i === j, `${agent} on ${id}`);
  });
  live.closeAll();
  svc.closeAll();
});

test('token login: a connection retires before its token ends, and a refused token gets one fresh try', async () => {
  // Value: protects=eng A1 (Gmail ends a token session at expiry) and the stale token retry; fails_when=a box is reused past its token or a cached bad token marks the mailbox
  let now = 1_000_000;
  const realNow = Date.now;
  Date.now = () => now;
  try {
    const o = office({ mailboxes: [gmailBox('sales', 'sales@example.com', 'g1')], google: [acct('g1', 'sales@example.com')] });
    const marks = [];
    let issued = 0;
    const forgot = [];
    const servers = fakeServers();
    const svc = service(o, servers, {
      markStatus: (id, s, r) => marks.push([id, s, r]),
      getAccessToken: async (_id, minValid) => { issued++; assert.ok(minValid >= 10 * 60_000); return { token: `at${issued}`, expiresAt: now + 3600_000 }; },
      forgetAccessToken: (id) => forgot.push(id)
    });
    await svc.search('sales', {});
    await svc.search('sales', {});
    assert.equal(servers.logins.length, 1, 'the open connection is reused inside its hour');
    now += 3600_000 - 60_000; // past the retire point (two minutes early)
    await svc.search('sales', {});
    assert.equal(servers.logins.length, 2, 'a new login before the token ends');
    assert.equal(servers.logins[1], 'at2');
    svc.closeAll();

    // A refused token: forgotten, one new token, and the mailbox is not marked.
    const flaky = fakeServers({ refuse: (_token, nth) => nth === 1 });
    const svc2 = service(o, flaky, {
      markStatus: (id, s, r) => marks.push([id, s, r]),
      getAccessToken: async () => { issued++; return { token: `at${issued}`, expiresAt: now + 3600_000 }; },
      forgetAccessToken: (id) => forgot.push(id)
    });
    await svc2.search('sales', {});
    assert.deepEqual(forgot, ['sales']);
    assert.equal(flaky.logins.length, 2);
    assert.equal(marks.filter((m) => m[1] === 'needs-attention').length, 0);
    svc2.closeAll();
  } finally { Date.now = realNow; }
});

test('a refused Google account is the account\'s problem: the mailbox is not marked twice', async () => {
  const o = office({ mailboxes: [gmailBox('sales', 'sales@example.com', 'g1')], google: [acct('g1', 'sales@example.com')] });
  const marks = [];
  const svc = service(o, fakeServers(), {
    markStatus: (id, s) => marks.push([id, s]),
    getAccessToken: async () => { throw new mail.GoogleAccountMailError('auth', mail.GOOGLE_MAIL_REFUSED); }
  });
  await assert.rejects(svc.search('sales', {}), (e) => e.kind === 'auth' && e.message === mail.GOOGLE_MAIL_REFUSED);
  assert.deepEqual(marks, [], 'no second Needs you card for one problem');
  svc.closeAll();
});

test('an older build meets a signed in mailbox: plain words, no crash (GS-7)', async () => {
  const o = office({ mailboxes: [gmailBox('sales', 'sales@example.com', 'g1')], google: [acct('g1', 'sales@example.com')] });
  const svc = service(o, fakeServers()); // no getAccessToken
  await assert.rejects(svc.search('sales', {}), (e) => e.kind === 'auth' && /cannot use a mailbox signed in with Google/.test(e.message));
  const senders = svc.ownerSenders();
  assert.equal(senders[0].canSend, false);
  svc.closeAll();
});

test('mail errors: IMAP off is said to an app password mailbox, and Gmail\'s own words to a signed in one', () => {
  const off = mail.classifyMailError(new Error('[ALERT] Your account is not enabled for IMAP use.'));
  assert.equal(off.kind, 'provider-blocked');
  assert.equal(off.message, mail.IMAP_OFF_REASON);
  assert.equal(mail.classifyMailError(new Error('Session expired, please login again.')).kind, 'network', 'passing: the next call opens a new session');
  const pw = mail.classifyMailError(Object.assign(new Error('Invalid credentials'), { authenticationFailed: true }));
  assert.notEqual(pw.message, mail.GOOGLE_MAIL_REFUSED, 'an app password mailbox keeps its own words');
  assert.equal(shared.GMAIL_SCOPE, 'https://www.googleapis.com/auth/gmail.modify', 'never the scope that can delete mail for good');
});

test('tokens: getFresh gives one that lasts, sharing the cache with get', async () => {
  let now = 0;
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response(JSON.stringify({ access_token: `at${calls}`, expires_in: 3600 }), { status: 200 }); };
  const client = { clientId: 'c.apps.googleusercontent.com', clientSecret: 's' };
  const tokens = new auth.GoogleTokens({ auth: () => ({ client, fetchImpl }), refreshToken: () => 'rt', refused: () => {}, now: () => now });
  const a = await tokens.getFresh('g1', 10 * 60_000);
  assert.deepEqual(a, { token: 'at1', expiresAt: 3600_000 });
  assert.equal(await tokens.get('g1'), 'at1', 'the same cache');
  now = 3600_000 - 5 * 60_000; // five minutes left: fine for get, too short for a mail login
  assert.equal(await tokens.get('g1'), 'at1');
  const b = await tokens.getFresh('g1', 10 * 60_000);
  assert.equal(b.token, 'at2');
  tokens.prime('g2', 'primed', 3600);
  assert.equal((await tokens.getFresh('g2', 60_000)).token, 'primed');
  assert.equal(calls, 2);
});

test('sign in: Cancel in the app closes the browser wait', async () => {
  const controller = new AbortController();
  let opened = null;
  const pending = auth.signIn({
    client: { clientId: 'c.apps.googleusercontent.com', clientSecret: 's' }, scopes: shared.gmailScopes(), timeoutMs: 5000,
    openExternal: async (url) => { opened = url; }, signal: controller.signal
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(opened, 'the browser was asked to open');
  controller.abort();
  const res = await pending;
  assert.deepEqual(res, { ok: false, reason: 'Sign in was cancelled.', cancelled: true });
  // The listener is closed: its page no longer answers.
  const redirect = new URL(new URL(opened).searchParams.get('redirect_uri'));
  await assert.rejects(new Promise((resolve, reject) => http.get(redirect, resolve).on('error', reject)));
});

test('a send from a signed in mailbox uses a token that outlasts it; a refused one is forgotten and tried once more', async () => {
  // Value: protects=members can send from a Gmail signed in with Google, and a stale token does not fail the send; fails_when=the send asks for a token that may end mid send, keeps a refused token, or marks the mailbox beside its Google account
  const o = office({ mailboxes: [gmailBox('sales', 'sales@example.com', 'g1')], google: [acct('g1', 'sales@example.com')] });
  const asked = [];
  const forgot = [];
  const marks = [];
  const servers = fakeServers();
  const deps = {
    markStatus: (id, s, r) => marks.push([id, s, r]),
    getAccessToken: async (id, minValid) => { asked.push([id, minValid]); return { token: `at-${asked.length}`, expiresAt: Date.now() + 3600_000 }; },
    forgetAccessToken: (id) => forgot.push(id)
  };
  const svc = service(o, servers, deps);
  const out = await svc.send('ana', 'sales', { to: 'client@example.com', subject: 'Hello', body: 'Hi there.' });
  assert.equal(out.sent, true);
  assert.deepEqual(servers.logins, ['at-1']);
  assert.equal(servers.gmail.sent.length, 1);
  assert.equal(asked[0][0], 'sales');
  assert.ok(asked[0][1] > mail.sendTimeoutFor({}), 'the token must outlast the send and its slowest wait');
  assert.deepEqual(forgot, []);

  // One stale token: forgotten, and the send goes through with the next.
  const stale = fakeServers({ refuse: (_t, nth) => nth === 1 });
  const retrying = service(o, stale, deps);
  assert.equal((await retrying.send('ana', 'sales', { to: 'client@example.com', subject: 'Second', body: 'Again.' })).sent, true);
  assert.deepEqual(forgot, ['sales']);

  // Refused twice: Not sent, with Google's words.
  const refused = fakeServers({ refuse: () => true });
  const refusing = service(o, refused, deps);
  await assert.rejects(refusing.send('ana', 'sales', { to: 'client@example.com', subject: 'Third', body: 'Again.' }),
    (e) => e.kind === 'auth' && e.message === `Not sent. ${mail.GOOGLE_MAIL_REFUSED}`);
  assert.equal(refused.gmail.sent.length, 0);

  // The Google account itself is refused before any login: Not sent, and the mailbox is not marked a second time.
  marks.length = 0;
  const gone = service(o, fakeServers(), { ...deps, getAccessToken: async () => { throw new mail.GoogleAccountMailError('auth', mail.GOOGLE_MAIL_REFUSED); } });
  await assert.rejects(gone.send('ana', 'sales', { to: 'client@example.com', subject: 'Fourth', body: 'Once more.' }),
    (e) => e.kind === 'auth' && e.message === `Not sent. ${mail.GOOGLE_MAIL_REFUSED}`);
  assert.deepEqual(marks.filter((m) => m[1] === 'needs-attention'), [], 'the Google row carries it, not a second mailbox card');
  for (const s of [svc, retrying, refusing, gone]) s.closeAll();
});

test('Gmail sign in ships off until Google approves the scope, and main and Settings follow the one flag', () => {
  // Value: protects=GS-6 (a release never offers the Gmail scope before Google verifies it; owner, 2026-12-17); fails_when=release CI turns GMAIL_SIGNIN on, the build reads any value but "on" as on, main offers or runs the Gmail sign in with the flag off, or Settings shows it without asking main; why_new=no test read the flag at all; seam=source pins (build config, CI env and main IPC have no harness); no_claim=Google's verification state
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  assert.match(read('.github/workflows/release.yml'), /\n\s+GMAIL_SIGNIN: 'off'\n/, 'release builds ship it off');
  assert.match(read('electron.vite.config.ts'), /__GMAIL_SIGNIN__: JSON\.stringify\(\(process\.env\.GMAIL_SIGNIN \?\? googleEnv\.GMAIL_SIGNIN \?\? ''\) === 'on'\)/, 'only "on" turns it on');
  const main = read('src/main/index.ts');
  assert.match(main, /const GMAIL_SIGNIN = SHOW_GOOGLE && __GMAIL_SIGNIN__ && !!googleClient;/);
  assert.match(main, /ipcMain\.handle\('mail:googleSignIn', async \(evt, input: unknown\) => \{\n\s+if \(!GMAIL_SIGNIN \|\| !fromAppPage\(evt\) \|\| !googleClient\) return \{ ok: false, kind: 'unsupported'/, 'refused while off, before any browser opens');
  assert.match(main, /return \{ available: SHOW_GOOGLE && !!googleClient, gmail: GMAIL_SIGNIN, accounts:/, 'the window learns the flag from main');
  assert.match(main, /const keepsMail = GMAIL_SIGNIN && !!acct\?\.mail && /, 'a Calendar or Drive sign in asks for Gmail only while on');
  const settings = read('src/renderer/src/components/MailboxesSettings.tsx');
  assert.match(settings, /setGmailSignIn\(r\.gmail === true\)/);
  assert.match(settings, /gmailSignIn=\{gmailSignIn\}/);
  assert.match(read('src/renderer/src/components/AddMailboxDialog.tsx'), /const signInWithGoogle = gmailSignIn && isGoogleProvider\(provider\) && method === 'google';/);
});

test('signing in again for Calendar or Drive keeps a linked mailbox\'s Gmail, and a refused account token is the account\'s problem', () => {
  // Value: protects=a Google account that also reads a mailbox does not lose Gmail when the owner signs in again for another service (saveGoogleSignIn drops mail when the scope is missing), and a refused or unreachable account token never marks the mailbox a second time; fails_when=the sign in asks only for the services, or mailboxAccessToken throws a plain MailError for invalid_grant or a network failure; why_new=both live only in index.ts, which no test ran; seam=source pins (main IPC has no harness); no_claim=Google's consent screen
  const fs = require('node:fs');
  const path = require('node:path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src/main/index.ts'), 'utf8');
  assert.match(main, /const keepsMail = GMAIL_SIGNIN && !!acct\?\.mail && \(cfg\.mailboxes \?\? \[\]\)\.some\(\(m\) => m\.auth === 'google' && m\.googleAccountId === acct\.id\);/);
  assert.match(main, /runBrowserSignIn\(keepsMail \? \[\.\.\.scopes, GMAIL_SCOPE\] : scopes, loginHint\)/);
  // The mirror: signing a mailbox in again asks for the account's Calendar and Drive too.
  assert.match(main, /const held = \(readConfig\(\)\.google \?\? \[\]\)\.find\(\(a\) => a\.email\.toLowerCase\(\) === address\.toLowerCase\(\)\)\?\.services \?\? \[\];/);
  assert.match(main, /runBrowserSignIn\(held\.length \? \[\.\.\.scopesFor\(held\), GMAIL_SCOPE\] : gmailScopes\(\), address\)/);
  // Proved here: without the scope the account loses its Gmail flag, so the mailbox would need attention.
  const o = office({ mailboxes: [gmailBox('sales', 'sales@example.com', 'g1')], google: [acct('g1', 'sales@example.com')] });
  google.saveGoogleSignIn(o.googleDeps, 'sales@example.com', 'rt2', `openid email ${shared.GOOGLE_SCOPES.calendar}`, 'fp');
  assert.equal(boxes.mailboxNeedsAttention(o.cfg(), o.cfg().mailboxes[0]).reason, boxes.GMAIL_ACCESS_OFF);
  const fn = main.slice(main.indexOf('async function mailboxAccessToken('), main.indexOf('function googleSignedInAgain('));
  assert.match(fn, /if \(status\.needs\) throw new GoogleAccountMailError\('auth'/);
  assert.match(fn, /if \(e\.kind === 'invalid_grant' \|\| e\.kind === 'invalid_client'\) throw new GoogleAccountMailError\('auth'/);
  assert.match(fn, /throw new GoogleAccountMailError\('network'/);
  assert.doesNotMatch(fn, /throw new MailError\('(?:auth|network)', (?!GOOGLE_MAIL_REFUSED\);)/, 'only the missing link throws a plain MailError');
  // A new sign in reopens every linked mailbox with the new grant.
  // Only Google's refusal is cleared, and only when the new grant has Gmail (ship review).
  assert.match(main, /function googleSignedInAgain\(accountId: string\): void \{[\s\S]{0,500}mailService\.close\(m\.id\);\s*if \(hasMail && m\.status === 'needs-attention' && m\.statusReason === GOOGLE_MAIL_REFUSED\) markMailboxStatus\(m\.id, 'connected'\);/);
  assert.match(main, /const hasMail = \(cfg\.google \?\? \[\]\)\.some\(\(a\) => a\.id === accountId && a\.mail === true\);/);
  // A signed in mailbox's Ask me card says Sign in again, never an app password.
  assert.match(main, /const next = signedIn \? 'choose Sign in again' : 'choose Fix to enter a new app password';/);
  assert.equal((main.match(/raiseMailboxCard\(id, rec\.address, (?:reason|rec\.statusReason), rec\.auth === 'google'\)/g) ?? []).length, 2, 'both callers say how the mailbox signs in');
  assert.match(main, /reason \?\? \(signedIn \? 'Google refused the sign in' : 'the mail server refused the password'\)/, 'a Google mailbox with no reason given is never said to have a password');
});

test('the floor sign of a mailbox signed in with Google never mentions a password', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const stage = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/StudioStage.tsx'), 'utf8');
  const studio = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/i18n/locales/en.json'), 'utf8')).studio;
  assert.match(stage, /broken: status\.needs, reason: status\.reason, signedIn: m\.auth === 'google'/);
  assert.match(stage, /down\[0\]\?\.signedIn \? t\('studio\.googleMailboxBroken'\) : t\('studio\.mailboxBroken'\)/);
  assert.equal(studio.googleMailboxBroken, 'Google sign in stopped');
  assert.equal(studio.mailboxBroken, 'Password stopped working', 'an app password mailbox keeps its words');
});
