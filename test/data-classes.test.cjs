'use strict';

/**
 * The fixed patterns for private data that has a shape (src/shared/dataClasses.ts):
 * what they read, for GitHub and as a hint to the privacy check, and what never
 * goes to the internet whatever the owner chose.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const dc = loadTs('src/shared/dataClasses.ts');

test('a Bird key is a secret, a word with underscores is not', () => {
  // Value: protects=a pasted WhatsApp key never reaches the internet; fails_when=the Bird key shape is dropped from SECRETS; why_new=specialist review P3 2026-12-06; seam=none
  const key = ['bk', 'us1', 'MadeUpKeyNotReal0000'].join('_');
  assert.deepEqual(dc.patternHits(`use ${key} please`).map((h) => h.classId), ['secrets']);
  assert.equal(dc.patternHits('a book_us1_draft note').some((h) => h.classId === 'secrets'), false);
});

test('patterns name the class of what they find', () => {
  // Value: protects=a refusal names what to leave out; fails_when=a pattern maps to the wrong class or misses a shape; why_new=new feature; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('write to jane.smith@example.com').includes('contact'));
  assert.ok(cls('call +1 512 555 0142 today').includes('contact'));
  assert.ok(cls('card 4111 1111 1111 1111').includes('money'));
  assert.ok(!cls('order 4111 1111 1111 1112').includes('money'), 'fails Luhn: not a card');
  assert.ok(cls('IBAN GB82 WEST 1234 5698 7654 32').includes('accounts'));
  assert.ok(cls('SSN 123-45-6789').includes('accounts'));
  // Fake keys are built at run time so the repository's secret scan stays quiet.
  assert.ok(cls('key sk-' + 'abcdefghijklmnopqrstuvwx').includes('secrets'));
  assert.ok(cls('ghp_' + 'abcdefghijklmnopqrstuvwxyz0123').includes('secrets'));
  assert.ok(cls('pass' + 'word: ' + 'hunter22x').includes('secrets'));
  assert.ok(cls('customer 123456789012').includes('accounts'));
  assert.ok(cls('call 5125550142').includes('contact'), 'a bare phone length run counts as contact too');
});

test('digits in any script are read as digits', () => {
  // Value: protects=a number typed in Devanagari, Arabic-Indic or Bengali digits never reaches Research; fails_when=only ASCII digits trip the patterns; why_new=an Aadhaar or account number in Hindi digits passed the recheck; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Is aadhaar १२३४ ५६७८ ९०१२ valid?').includes('contact'), 'Devanagari, grouped like the ASCII form');
  assert.ok(cls('Who owns ९८७६५४३२१०?').includes('contact'));
  assert.ok(cls('Bank for account ٥٠١٠٠١٢٣٤٥٦٧٨٩?').length > 0, 'Arabic-Indic');
  assert.ok(cls('acct ۵۰۱۰۰۱۲۳۴۵۶۷۸۹').length > 0, 'Extended Arabic-Indic');
  assert.ok(cls('card ४१११ ११११ ११११ ११११').includes('money'), 'a card still passes Luhn once read');
  assert.ok(!cls('card ४१११ ११११ ११११ १११२').includes('money'), 'and still fails it when it should');
  assert.ok(cls('customer ১২৩৪৫৬৭৮৯০১২').includes('accounts'), 'Bengali');
  assert.deepEqual(cls('२०२५ में खाद्य सुरक्षा नियम'), [], 'a year in Devanagari is still a year');
});

test('any hyphen or dash separates digit groups', () => {
  // Value: protects=a phone, SSN or card copied from Word or Outlook never reaches Research; fails_when=only '-' counts as a separator; why_new=a non-breaking hyphen (U+2011) or a dash hid the shape; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Who owns 555\u2011123\u20114567?').includes('contact'), 'non-breaking hyphen');
  assert.ok(cls('Is SSN 123\u201045\u20106789 real?').includes('accounts'), 'U+2010 hyphen');
  assert.ok(cls('Who owns 98765\u201343210?').includes('contact'), 'en dash');
  assert.ok(cls('call 555\u2212123\u22124567').includes('contact'), 'minus sign');
  assert.ok(cls('card 4111\u20121111\u20121111\u20121111').includes('money'), 'figure dash');
  for (const t of ['a well\u2011known supplier', 'open 9\u20135 weekdays', 'sales 2019\u20132024', 'menu\u2014pizza, pasta']) assert.deepEqual(cls(t), [], t);
});

test('a dotted phone number is a phone, a count grouped in thousands is not', () => {
  // Value: protects=a US phone written with dots never reaches Research; fails_when=the thousands exclusion matches inside a phone; why_new=555.123.4567 was never read as a phone; seam=none
  const cls = (t) => dc.patternHits(t).map((h) => h.classId);
  assert.ok(cls('Who owns 555.123.4567?').includes('contact'));
  assert.ok(cls('call +1 555.123.4567').includes('contact'));
  assert.ok(cls('call (555) 123.4567').includes('contact'));
  for (const t of ['compare 1.234.567.890 units', 'population 12.345.678 (2020)', 'turnover 1.234.567.890,50 euros', '1.234.567 visitors in 2024']) assert.deepEqual(cls(t), [], t);
});

test('a card is found beside its expiry, its security code or another number', () => {
  // Value: protects=card details never reach Research; fails_when=digits next to a card fail it on Luhn and it passes as plain text; why_new=a card typed with its expiry tripped no pattern at all; seam=none
  const money = (t) => dc.patternHits(t).some((h) => h.classId === 'money');
  for (const t of [
    'charge 4111 1111 1111 1111 12/27',
    'card 4111-1111-1111-1111 12-27',
    'visa 4242 4242 4242 4242 0827 cvc 314',
    'card 4111111111111111 123',
    'room 12 4111 1111 1111 1111',
    'amex 3782 822463 10005 0425',
    'card 6011 0000 0000 0000 001 12/27',
    'mastercard 2223 0031 2200 3222 12/27',
    'diners 3056 930902 5904 12/27',
    'jcb 3530 1113 3330 0000 12/27'
  ]) assert.ok(money(t), t);
  assert.ok(!money('order 4111 1111 1111 1112 12/27'), 'fails Luhn: not a card');
});

test('the patterns stay quick on the longest text the check reads', () => {
  // Value: protects=the main process never stalls on a long message or web answer; fails_when=a pattern backtracks over a long run without spaces (the email pattern took 1.5 s on 60,000 digits); why_new=found reviewing PR 582; seam=none; no_claim=engine speed on other machines beyond the loose bound
  const n = 60_000; // TRUST_MAX_CHARS, the most the trust layer reads
  const runs = { digits: '1'.repeat(n), letters: 'ab'.repeat(n / 2), dots: '1.'.repeat(n / 2), hyphens: '1-'.repeat(n / 2), at: 'a@'.repeat(n / 2), domain: `x@${'a.'.repeat(n / 2 - 1)}` };
  for (const [name, text] of Object.entries(runs)) {
    const start = process.cpuUsage();
    dc.patternHits(text);
    const ms = process.cpuUsage(start).user / 1000; // its own work, not the time a busy machine gave to others
    // gstack-timing-ok: the unbounded pattern took 1.5 s here and the bounded one a few ms, so 300 ms is far from both.
    assert.ok(ms < 300, `${name}: ${Math.round(ms)} ms`);
  }
  assert.ok(dc.patternHits(`${'x'.repeat(100)}john@example.com`).some((h) => h.classId === 'contact'), 'an address at the end of a long run still counts');
});

test('plain research questions trip no pattern', () => {
  // Value: protects=ordinary asks reach Research; fails_when=years, prices or counts read as private; why_new=new feature; seam=none
  for (const t of ['pizza suppliers in Austin', 'food safety rules for 2026', 'average price of flour per 50 lb bag, around $25', 'how many restaurants opened in Texas in 2025',
    'Is the exchange open on 2026-10-13 10:30 Eastern?', 'sales tax for 2022 2023 2024', 'ISBN 978-0-13-468599-1', 'compare 1.234.567.890 units',
    'stock sizes 6 8 10 12 14 16 18 20 22 24', 'delivery zones 78701 78702 78703 78704', 'revenue by year 2017 2018 2019 2020 2021 2022',
    'price points 1100 1200 1300 1400 1500 1600 1700']) {
    assert.deepEqual(dc.patternHits(t), [], t);
  }
});

test('what never goes out is found by its exact shape', () => {
  // Value: protects=a password, code, card, bank or ID number and a private link never leave, nor reach a model; fails_when=a shape is dropped; why_new=the older patterns missed 5 of 9 (2026-12-22); seam=none
  const madeUp = 'Zk83hd92' + 'Qp10xV7a';
  for (const [text, kind] of [
    ['the alarm code is 4471', 'code'], ['PIN: 9021', 'code'], ['Türcode 5521', 'code'],
    ['the wifi password is Maple92river', 'secrets'], ['I sign in as frontdesk2 with Maple!92river', 'secrets'],
    [`401 when I send X-Auth: hpk_${madeUp}`, 'secrets'], [`Authorization: Bearer ${madeUp}${madeUp}`, 'secrets'],
    ['card 4111 1111 1111 1111 12/27', 'card'], ['amex 3782 822463 10005', 'card'],
    ['pay GB82 WEST 1234 5698 7654 32', 'bank'], ['wire to 000123456789 at First Alder Bank', 'bank'], ['routing number 021000021', 'bank'],
    ['SSN 123-45-6789', 'id'], ['social security number 123456789', 'id'], ['passport number X12345678', 'id'],
    [`https://files.example/d/9?access=${madeUp}`, 'link'], [`https://app.example/reset/${madeUp}`, 'link'],
    ['https://app.example/reset/12345678901234567890', 'link'], ['https://app.example/a?invite=12345678901234567890', 'link'], ['the building code is 2021', 'code']
  ]) assert.equal(dc.fixedHit(text), kind, text);
});

test('a private link is found whatever the sentence puts right after it', () => {
  // Value: protects=a sign in or reset link never leaves because it ends a sentence; fails_when=the full stop hides the end of its token; why_new=release review 2026-12-23, the same link with a full stop went to the model; seam=none
  const madeUp = 'Zk83hd92' + 'Qp10xV7a';
  for (const url of [`https://app.example/reset/${madeUp}`, 'https://app.example/reset/12345678901234567890', `https://files.example/d/9?access=${madeUp}`, `https://app.example/invite/${madeUp}/`]) {
    for (const [before, after] of [['Is this real: ', '.'], ['', ', is it safe?'], ['Open ', '; then what?'], ['', '...'], ['**', '**'], ['`', '`'], ['', '\u3002'], ['', '\u2026 ok'], ['', '\u2014is it?']]) {
      const text = before + url + after;
      assert.equal(dc.fixedHit(text), 'link', text);
      assert.ok(!dc.blankFixed(text).includes(url.slice(20, 40)), text);
    }
  }
  assert.equal(dc.blankFixed(`Is this real: https://app.example/reset/${madeUp}.`), 'Is this real: [removed].');
});

test('an ordinary number, link or question is never taken for one: nobody can say yes to those', () => {
  // Value: protects=parcels, orders, phones and how to questions still go; fails_when=a shape grows loose; why_new=a fixed stop has no owner override; seam=none
  for (const t of [
    'Track parcel 9400111899223456789012', 'fedex 449044304137821', 'parcel RR123456789DE', 'order 4111 1111 1111 1112', 'invoice 1234567890',
    'Who owns 512 555 0147?', 'call the bank on 5125550147', 'The account manager at 512 555 0147', 'ISBN 978-0-13-468599-1', 'error code 40312',
    'How do I change the alarm PIN?', 'PIN code 560001', 'password rules for 2026', 'sign in with Google and Facebook', '$800 a month',
    'https://youtube.com/watch?v=dQw4w9WgXcQ', 'https://social.example/share/1234567890123456', 'https://shop.example/confirm/how-to?page=1234567', 'https://codes.example/verify/5012345678900', 'https://shop.example/confirm/202612230001.', 'https://pics.example/share/photo20251223123456789.jpg', 'Which building code 2021 rule covers stairs?',  'https://shop.example/sale?code=SUMMER2026', 'https://example.com/share/how-to-share-a-post-2025-guide', 'https://github.com/acme/repo/releases/tag/v1.2.3'
  ]) assert.equal(dc.fixedHit(t), null, t);
});

test('only the value is taken out of what the app keeps; other text comes back exactly', () => {
  // Value: protects=the history and notes never hold the value; fails_when=blankFixed leaves it, or changes text that has none; why_new=plan history blanking; seam=none
  assert.equal(dc.blankFixed('The alarm code is 4471, and card 4111 1111 1111 1111 failed'), 'The alarm code is [removed], and card [removed] failed');
  const plain = 'Preis für “Tee”: 5 – 7 €\nneue Zeile';
  assert.equal(dc.blankFixed(plain), plain);
  assert.equal(dc.blankWords('turn 7, then 22', ['7, then 22']), 'turn [removed]');
});

test('the never sent shapes stay quick on the longest text the check reads', () => {
  // Value: protects=the main process never stalls; fails_when=a shape backtracks; why_new=new patterns; seam=none
  const n = 60_000;
  for (const [name, text] of Object.entries({ digits: '1'.repeat(n), letters: 'aB1'.repeat(n / 3), url: `https://a.example/${'a1/'.repeat(n / 3)}`, params: `https://a.example/?${'token=a&'.repeat(n / 8)}`, words: 'account to '.repeat(n / 11), dots: `https://a.example/${'.'.repeat(1900)}a `.repeat(30), signin: 'sign in and '.repeat(n / 12), groups: '1234 '.repeat(n / 5),
    again: 'password='.repeat(n / 9), headers: 'api-key:'.repeat(n / 8), refs: 'token=${{'.repeat(n / 9), logins: 'ab://a:'.repeat(n / 7), curl: 'curl -u a:'.repeat(n / 10), names: 'a_password'.repeat(n / 10), labels: 'password: '.repeat(n / 10), quoted: '"password": "'.repeat(n / 13), standin: `password=${'your_'.repeat(n / 5)}`, pem: ('-----BEGIN ' + 'PRIVATE KEY-----a').repeat(n / 28), ibans: 'mt11a '.repeat(n / 6) })) {
    // Processor time, so a busy computer running other tests can't fail it.
    const start = process.cpuUsage();
    dc.blankFixed(text);
    dc.patternHits(text);
    const used = process.cpuUsage(start);
    const ms = (used.user + used.system) / 1000;
    // gstack-timing-ok: far above the few ms these take, far below a backtracking pattern.
    assert.ok(ms < 400, `${name}: ${Math.round(ms)} ms`);
  }
});

test('a value longer than the part it is judged by is still taken out whole', () => {
  // Value: protects=no tail of a long key stays in the history; fails_when=the bound that keeps the search quick also cuts what is removed; why_new=the search was slow on repeated labels; seam=none
  const long = 'aB3' + 'x7Q'.repeat(700);
  for (const [text, clean] of [[`password=${long} ok`, '[removed] ok'], [`Authorization: Bearer ${long} ok`, 'Authorization: Bearer [removed] ok']]) {
    assert.equal(dc.fixedHit(text), 'secrets');
    assert.equal(dc.blankFixed(text), clean);
  }
  assert.ok(!dc.blankFixed(`the wifi password is ${long} ok`).includes('x7Q'));
});

test('a bank number is found whatever is written right after it', () => {
  // Value: protects=an IBAN never leaves nor stays in the history; fails_when=the shape reads on into the next word and the check digits then fail; why_new=ship review 2026-12-23, "IBAN ... BIC ..." went out; seam=none
  for (const [text, clean] of [
    ['Pay BE68 5390 0754 7034 BIC GKCCBEBB', 'Pay [removed] BIC GKCCBEBB'],
    ['IBAN: ES91 2100 0418 4502 0005 1332\nBIC: CAIXESBB', 'IBAN: [removed]\nBIC: CAIXESBB'],
    ['AT611904300234573201 BIC', '[removed] BIC'],
    ['BE68 5390 0754 7034 AT61 1904 3002 3457 3201 OK', '[removed] [removed] OK'],
    ['REF AB12 CDEF GHIJ BE68 5390 0754 7034', 'REF AB12 CDEF GHIJ [removed]']
  ]) { assert.equal(dc.fixedHit(text), 'bank', text); assert.equal(dc.blankFixed(text), clean); }
  assert.equal(dc.fixedHit('Track RR123456789DE TODAY PLEASE AND THANKS'), null);
});

// Made up values. Those that look like a real maker's key are joined at run
// time so the repository's secret scan stays quiet.
const R = 'Zk83hd92' + 'Qp10xV7a';
const JWT = ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJ' + 'zdWIiOiJtYWRlLXVwIn0', 'bWFkZS11cC1zaWc'].join('.');
const PEM = ['-----BEGIN ', 'PRIVATE KEY-----\nTUFERSBVUCBLRVk\nTk9UIFJFQUw\n-----END ', 'PRIVATE KEY-----'].join('');

test('a secret is found by its own shape, and only it is taken out', () => {
  // Value: protects=login tokens, makers' keys, passwords in links, commands and settings files stop before any model reads them; fails_when=a shape is dropped or reads past its value; why_new=the patterns caught 11 of 31 keys, 7 of 21 passwords and 5 of 15 login tokens (2026-12-31); seam=none
  for (const [before, value, after] of [
    ['I pasted this from the network tab: ', JWT, ' is it expired?'], ['Cookie: theme=dark; session=', JWT, '; lang=en'],
    ['unsigned ', JWT.replace(/[^.]+$/, ''), ' token'],
    ['DATABASE_URL=postgres://billing:', 'Kestrel-4471', '@db.example:5432/ledger'], ['redis://:', 'quartz-77-Drift', '@cache.example:6379/0'],
    ['smtp://bob%40a.example:', 'p@ss1word', '@mail.example'], ['ftp://ann:', 'swordfish', '@files.example'],
    ['curl -u jenkins:', 'b4dger!Tunnel', ' https://ci.example/build'], ["curl -s https://a.example --user 'ann:", 'river92', "'"],
    ['POSTGRES_PASSWORD=', 'sable.River9', ''], ['export DB_PASSWORD="', 'swordfish', '"'], ['DB_PASS=', '91827364', ''],
    ['{"username":"svc","passwd":"', 't4pe-Rotation', '"}'], ['{"client_secret": "', 'Zx81.pQ-vault', '"}'],
    ['refresh ok api_token=', 'warehouse-6c2e91', ' ttl=900'], ['aws_secret_access_key = ', 'made/up+value/for7tests', ''], ['{"X-Api-Key":"', 'ingest-9b2e41', '"}'], ["clientSecret: '", 'made2up4now', "'"],
    ['stripe ', 'sk_' + 'live_' + R, ''], ['stripe ', 'rk_' + 'live_' + R, ''], ['mail ', 'SG' + '.' + R + 'ab.' + R + R, ''], ['model ', 'hf' + '_' + 'abcdefghijKLMNOPqrstuvwxyzABCDEFgh', ''],
    ['ci ', 'glpat' + '-' + R + 'abcd', ''], ['git ', 'github' + '_pat_' + R + R, ''], ['pub ', 'npm' + '_' + R + R + 'abcd', ''],
    ['post to ', 'https://hooks.' + 'slack.com/services/T0MADEUP1/B0MADEUP2/' + R, ' please'],
    ['our key:\n', PEM, '\nadd it to the box'], ['password: password: ', 'Hunter22x', '']
  ]) {
    const text = before + value + after;
    assert.equal(dc.fixedHit(text), 'secrets', text);
    const kept = dc.blankFixed(text);
    assert.ok(!kept.includes(value), kept);
    assert.ok(kept.endsWith(after), kept);
    assert.ok(dc.patternHits(text).some((h) => h.classId === 'secrets'), `GitHub's warning reads the same list: ${text}`);
  }
});

test('what stands in for a secret is not one, and neither is talk or code about it', () => {
  // Value: protects=a how to question with a placeholder goes to the check, and GitHub's warning means something; fails_when=a stand in is read as a secret; why_new=password=<your-password> was stopped with no way to say yes; seam=none
  const text = [
    'password=<your-password>', 'API_KEY=${API_KEY}', 'export API_KEY=${API_KEY:?set this first}', 'api_key: YOUR_API_KEY_HERE', 'client = Client(api_key="<YOUR_API_KEY>")', 'token: [REDACTED]', 'password: ********',
    'DB_PASSWORD=$DB_PASSWORD', 'DB_PASSWORD=changeme', 'GH_TOKEN=${{ secrets.GH_TOKEN }}', 'const token = process.env.GITHUB_TOKEN;', "password = os.getenv('DB_PASSWORD')", 'secret: config.secret', 'let password: string;', 'token: getToken()',
    'postgres://user:password' + '@localhost:5432/db', 'redis://user:pass' + '@localhost', 'postgres://postgres:postgres' + '@localhost/db', 'postgres://app:${DB_PASSWORD}@db.example/app', 'curl -u user:password https://a.example', 'curl -u "$USER:$PASS" https://a.example',
    '{"token_type":"Bearer","expires_in":3600}', 'max_tokens: 128000', '{"next_page_token":"CAUQAA12345"}', 'password_policy: min12chars', '"confirm_password": "Passwords must match!"', 'user_password = hash(x1)', 'WORK_PWD=/srv/app/data', '{"pageToken":"CAUQAA12345"}',
    'https://shop.example:8080/@ann', 'ssh://git@github.com:acme/site', 'https://a.example:443?mail=ann' + '@b.example', 'https://hooks.slack.com/services/...', 'What does eyJhbGciOi... mean?', 'a JWT looks like header.payload.signature', 'hf_hub_download fails', 'sk_live_ or sk_test_ for Stripe?', 'npm_config_registry'
  ];
  for (const t of text) {
    assert.equal(dc.fixedHit(t), null, t);
    assert.equal(dc.blankFixed(t), t);
    assert.equal(dc.patternHits(t).some((h) => h.classId === 'secrets'), false, t);
  }
  // A stand in never hides the real value beside it, or inside it.
  for (const t of ['API_KEY=${API_KEY:-abc12345}', 'token=${X}&password=Maple92', 'password=<Maple92>', 'password=<your-password> then password=Maple92x', 'password: my-dog-rex']) assert.equal(dc.fixedHit(t), 'secrets', t);
});

test('cards with dots, IBANs in small letters or with hyphens, and ID numbers of more countries are found', () => {
  // Value: protects=these stop before any model reads them; fails_when=a separator, a letter case or a country is dropped; why_new=the patterns caught 7 of 17 ID numbers and 15 of 17 IBANs (2026-12-31); seam=none
  for (const [text, kind, clean] of [
    ['card 4111.1111.1111.1111.', 'card', 'card [removed].'], ['amex 3782.822463.10005 ok', 'card', 'amex [removed] ok'],
    ['refund to gb82 west 1234 5698 7654 32, thanks', 'bank', 'refund to [removed], thanks'], ['be68539007547034 bic', 'bank', '[removed] bic'], ['GB82-WEST-1234-5698-7654-32', 'bank', '[removed]'],
    ['NI number JK 48 21 07 C is missing', 'id', 'NI number [removed] is missing'], ['nino: jk482107c', 'id', 'nino: [removed]'],
    ['titular con DNI 12345678Z, Valencia', 'id', 'titular con DNI [removed], Valencia'], ['NIF: 12.345.678-Z', 'id', 'NIF: [removed]'], ['NIE X1234567L', 'id', 'NIE [removed]'],
    ['di RSSMRA85T10A562S, Roma', 'id', 'di [removed], Roma'], ['Codice fiscale: BNCLRA85D52F205X', 'id', 'Codice fiscale: [removed]'],
    ['cliente 529.982.247-25', 'id', 'cliente [removed]'], ['CPF do cliente: 483.920.175-79', 'id', 'CPF do cliente: [removed]'],
    ['SIN=046 454 286 province=ON', 'id', 'SIN=[removed] province=ON'], ['social insurance number 046-454-286', 'id', 'social insurance number [removed]'], ['{"sin":"046454286"}', 'id', '{"sin":"[removed]"}']
  ]) { assert.equal(dc.fixedHit(text), kind, text); assert.equal(dc.blankFixed(text), clean); }
});

test('a number that only looks like one of those still goes', () => {
  // Value: protects=part, order and version numbers are never stopped: nobody can say yes to a fixed stop; fails_when=a check digit or a label is no longer needed; why_new=new shapes; seam=none
  for (const t of [
    'order 4111.1111.1111.1112', 'version 4111.1111.1111.1111.2', 'gb83 west 1234 5698 7654 32', 'zz82 west 1234 5698 7654 32', 'part gb82 west 1234 5698 7654 3277', 'in 20 days we ship to de12 and other places',
    'part AB123456C', 'NI number format?', 'model 12345678Z', 'DNI 12345678A', 'What is a DNI? 8 digits and a letter', 'RSSMRA85T10A562T', 'part 529.982.247-26', '111.111.111-11', 'CPF 000.000.000-00',
    'sin 046 454 286 palabras', 'SIN 046 454 287', 'SINGLE 046 454 286', 'The blank tax form prints 000-00-0000', '1.234.567.890 units'
  ]) assert.equal(dc.fixedHit(t), null, t);
});

test('digits beside a word for a lock are pointed out to the check, ordinary numbers are not', () => {
  // Value: protects=a gate code told in passing is held (5 of 12 went out without the hint); fails_when=the hint is lost or fires on every number; why_new=release measurement 2026-12-23; seam=none
  for (const t of ['Our gate opener takes the birthday of the shop, 0614, and then hash.', 'we key in 2280 at the back door', 'the padlock turns 4, then 18, then 9', 'padlock is 4 then 18 then 9', 'lock 12/24/8', 'gate takes 1 2 3 4', 'the shutter opens with 4471', 'our PINs are 4471', 'código del portón 4471']) assert.equal(dc.lockDigits(t), true, t);
  for (const t of ['What does 1200 square feet cost to paint?', 'How do I reset a door lock?', 'invoice 40312 is late', 'a doorman since 2019', 'a door of 36 x 80 inches']) assert.equal(dc.lockDigits(t), false, t);
});
