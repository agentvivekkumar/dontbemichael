'use strict';

/**
 * Always share (Always allowed until 2026-12-22; owner, 2026-11-20: "Pete should evaluate blocked categories
 * and maintain an exception list which only owner can provide"; a question
 * with the owner's public releases page lost the link, because the address
 * holds the owner's name; src/shared/publicTerms.ts, src/main/trustLayer.ts,
 * PublicTermsList).
 *
 * Protects: the owner's entries reach the check as theirs and public, kept as
 * written even inside a link or handle, but never let a password or key through; the list is cleaned and capped; Company profile's public
 * details are allowed too, beside the list and outside its cap (owner,
 * 2026-11-26); it is a business setting only Settings writes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const P = loadTs('src/shared/publicTerms.ts');
const T = loadTs('src/main/trustLayer.ts');
const { policy } = require('./privacy-policy.cjs');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function layer(answer, terms) {
  const prompts = [];
  const l = T.makeTrustLayer({
    run: async (p) => { prompts.push(p); return typeof answer === 'function' ? answer(p) : answer; },
    policy: () => policy(undefined, { shared: terms }),
    retryAfterMs: 1
  });
  return { l, prompts };
}

test('the list: one line each, no repeats, capped', () => {
  assert.deepEqual(P.cleanPublicTerms(['Dana Reyes', ' dana  reyes ', 'https://github.com/danareyes', '', 7, 'a\nb', 'x'.repeat(200)]),
    ['Dana Reyes', 'https://github.com/danareyes']);
  assert.equal(P.cleanPublicTerms(Array.from({ length: 50 }, (_, i) => `term ${i}`)).length, P.MAX_PUBLIC_TERMS);
  assert.deepEqual(P.cleanPublicTerms('Dana'), [], 'only a list');
});

// Value: protects=Company profile's public details reach the check as allowed beside the owner's list, even when the list is full, and nothing else from the profile does; fails_when=allowedPublicTerms or the check's read drops the profile or caps it with the list; why_new=the profile was only a suggestion before (owner, 2026-11-26); seam=none; no_claim=the model's own judgment
test('Company profile\'s public details are allowed beside the list, outside its cap', async () => {
  const profile = { businessName: 'Harbor & Pine', ceo: 'Sam Rivera', website: 'https://www.harborpine.example/', social: ['https://x.com/harborpine'], email: 'hello@harborpine.example', phone: '555 0100', hours: 'Mon to Fri' };
  assert.deepEqual(P.publicSuggestions(profile, ['sam rivera']), ['Harbor & Pine', 'https://www.harborpine.example/', 'hello@harborpine.example', 'https://x.com/harborpine'], 'what is on the list is not repeated; phone and hours are not public details');
  const full = Array.from({ length: P.MAX_PUBLIC_TERMS }, (_, i) => `term ${i}`);
  const all = P.allowedPublicTerms(full, profile);
  assert.equal(all.length, P.MAX_PUBLIC_TERMS + 5, 'the profile is not cut by the list cap');
  const { l, prompts } = layer(JSON.stringify({ decision: 'PASS' }), all);
  const q = 'Is the blog on https://blog.harborpine.example/news live yet?';
  assert.deepEqual(await l.inbound({ subject: 'Blog', body: q }), { decision: 'pass', subject: 'Blog', body: q });
  assert.match(prompts[0], /- "https:\/\/www\.harborpine\.example\/"/, 'the website reaches the check as allowed');
  assert.match(read('src/main/index.ts'), /return allowedPublicTerms\(cfg\.researchPublic, publicProfile\(cfg\.companyProfile, cfg\.businessName\)\);/);
});

// Value: protects=the check, the card and Settings read Company profile the same way, so a detail shown as allowed is one the check gets; fails_when=a screen reads the profile as saved while the check cleans it (a sixth social link); why_new=/ship review 2026-11-26; seam=none
// Value: protects=an allowed entry is taken out of the shape checks only where it stands whole, so an allowed domain never hides another address at it; fails_when=withoutPublicTerms removes the entry as a bare substring; why_new=pre-landing review (targeted gate reader); seam=none; no_claim=the model's own judgment
// Value: protects=an allowed domain covers the whole site (pages, subdomains, addresses) and never a lookalike, and the card groups a site's variants under the domain while a page on someone else's site stays its own row; fails_when=the domain pattern's boundaries move or groupKept keys on the host of a shared site; why_new=only a page under an allowed address was tested; seam=none; no_claim=what the model takes out
// Value: protects=an allowance covers a kept back piece only when it is the whole piece, so the business name never marks "its payroll figures" allowed or locks Keep private, and Keep private on a longer piece never takes the domain off the list; fails_when=coversPart matches the entry anywhere inside the piece; why_new=/ship review 2026-11-26 finding 1 (probed: three of these were true); seam=none
// Value: protects=a rewrite never silently drops what the owner allows: the check is asked again, and a second drop names it on the card; a request to quote a public page is not quoted text; fails_when=inbound returns the first rewrite as is, or the quote rule or keep line leaves the prompt; why_new=the owner's dontbemichael.com/blog became "the blog section" with nothing on the card (2026-11-26); seam=none; no_claim=how often the model drops it (probed live)

test('the check is told what may always go, and that a private fact about it still may not', async () => {
  // Value: protects=an entry is kept as written, and Always share on a company never lets a debt out with its name; fails_when=the list or its limit leaves the prompt; why_new=owner 2026-12-22; seam=fake runner
  const { l, prompts } = layer(JSON.stringify({ decision: 'PASS' }), ['Northwind Traders']);
  await l.inbound({ subject: 'Prices', body: 'Find the price list of Northwind Traders' });
  assert.match(prompts[0], /The owner says these may always go\. Keep them as written, also inside a web address/);
  assert.match(prompts[0], /A private fact about one of them is still a private fact:\n- "Northwind Traders"/);
  const none = layer(JSON.stringify({ decision: 'PASS' }), []);
  await none.l.inbound({ subject: 'Prices', body: 'Find paper prices' });
  assert.doesNotMatch(none.prompts[0], /may always go\. Keep them/, 'no list, no line');
});

test('a sentence saved by an older card lets nothing through any more', async () => {
  // Value: protects=an old Allow that saved a whole sentence stops counting at once; fails_when=countsAsShared is dropped or refuses real names; why_new=owner's card 2026-12-22; seam=fake runner
  for (const t of ['Northwind Traders', 'https://harborpine.example/about', 'hello@harborpine.example', 'St. Mary Bakery & Co.', 'Dana Reyes']) assert.equal(P.countsAsShared(t), true, t);
  for (const t of ['Please send me the answer by noon on Friday if you can.', 'Quote the summary under the post title exactly', 'Is it open?']) assert.equal(P.countsAsShared(t), false, t);
  const { l, prompts } = layer(JSON.stringify({ decision: 'PASS' }), ['Dana Reyes', 'Please send me the answer by noon on Friday if you can.']);
  await l.inbound({ subject: 'x', body: 'Pizza trends' });
  assert.match(prompts[0], /- "Dana Reyes"/);
  assert.doesNotMatch(prompts[0], /noon on Friday/);
});

test('a key on the list still never goes out', async () => {
  // Value: protects=Always share never overrides the never sent list; fails_when=the shapes skip listed text; why_new=plan T1; seam=fake runner
  // A dummy key, joined at run time so the secret scanner never reads it as one.
  const dummy = 'sk-ant-' + 'api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdef';
  const { l, prompts } = layer(JSON.stringify({ decision: 'PASS' }), [dummy]);
  assert.equal((await l.inbound({ subject: 'x', body: `Use ${dummy} to search` })).decision, 'deny');
  assert.equal(prompts.length, 0);
});

test('a rewrite that drops one of the business\'s own sites is asked again, once', async () => {
  // Value: protects=a page check never goes out without its page; fails_when=the first rewrite is used as is; why_new=owner 2026-11-26; seam=fake runner
  const body = 'On harborpine.example/blog, is the quote from Jane Porter, who owes us $80, still up?';
  const dropped = JSON.stringify({ decision: 'CLEAN', subject: 's', body: 'On the blog, is the quote still up?' });
  const kept = JSON.stringify({ decision: 'CLEAN', subject: 's', body: 'On harborpine.example/blog, is the quote still up?' });
  let n = 0;
  const { l, prompts } = layer((p) => (p.includes('A privacy check held it back') ? '{"who":"customer","parts":["Jane Porter"]}' : ++n === 1 ? dropped : kept), ['harborpine.example']);
  const v = await l.inbound({ subject: 's', body });
  assert.equal(v.body, 'On harborpine.example/blog, is the quote still up?');
  assert.equal(prompts.length, 3, 'two tries, then whose detail it was');
});

test('the rule for a page of the business\'s own shows only for a page on one of its own sites', async () => {
  // Value: protects=a customer story on the owner's site can be checked word for word (owner 2026-12-19), and someone else's page never gets that pass; fails_when=ownPage is on for a profile, a lookalike or a bare mention; why_new=owner 2026-12-20; seam=fake runner
  const terms = ['https://www.example.com/', 'https://linkedin.com/company/example', 'Example Bakery'];
  const rule = /gives a page on one of these sites/;
  for (const page of ['Read https://example.com/case-study', 'check blog.example.com/post-1', 'Read example.com/about.', '(see https://example.com:443/page)']) {
    const { l, prompts } = layer('{"decision":"PASS"}', terms);
    await l.inbound({ subject: 'a', body: page });
    assert.match(prompts[0], rule, page);
  }
  for (const other of ['Read https://linkedin.com/company/example/about', 'Our page goes up on example.com next week', 'Read https://notexample.com/x', 'Read https://example.com.evil.io/x', 'Read https://example.com@evil.io/x']) {
    const { l, prompts } = layer('{"decision":"PASS"}', terms);
    await l.inbound({ subject: 'a', body: other });
    assert.doesNotMatch(prompts[0], rule, other);
  }
});

test('a business setting, staged in Research & privacy', () => {
  assert.match(read('src/main/officeKeys.ts'), /'research', 'privacy', 'dataClasses', 'researchPublic',/);
  assert.match(read('src/renderer/src/components/SettingsModal.tsx'), /onPublicTermsChange=\{\(next\) => stage\(\{ researchPublic: next \} as Partial<HarnessConfig>\)\}/);
  assert.match(read('src/renderer/src/components/ResearchPrivacySettings.tsx'), /fromProfile=\{publicSuggestions\(/);
});
