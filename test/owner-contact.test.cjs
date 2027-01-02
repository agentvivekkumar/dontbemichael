'use strict';
// The owner's name and public email in the weekly count (owner, 2026-12-23,
// docs/designs/which-businesses-run-the-office.md): sent only once they were
// told, and an office set up earlier is asked first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const loadTs = require('./load-ts.cjs');

const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === '@/store/store' ? 'stub:store' : req === '@/hooks/useResolvedGodName' ? 'stub:name' : req.startsWith('@/') ? 'stub:scene' : resolve.call(this, req, ...rest); };
const stub = (id, exports) => { require.cache[id] = { id, filename: id, loaded: true, exports }; };
stub('stub:scene', new Proxy({}, { get: () => () => null }));
stub('stub:store', { useStore: (f) => f({ agents: [], restorableAgents: [] }) });
stub('stub:name', { useResolvedGodName: () => 'Michael' });
loadTs('src/renderer/src/i18n/index.ts');

const cp = loadTs('src/shared/companyProfile.ts');
const S = loadTs('src/shared/shareInfo.ts');
const { countRecord, countEvent, countFingerprint } = loadTs('src/shared/officeCount.ts');
const { ContactCard, answerContact } = loadTs('src/renderer/src/components/ContactCard.tsx');
const { CompanyProfileFields } = loadTs('src/renderer/src/components/CompanyProfileFields.tsx');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const html = (el) => renderToStaticMarkup(el).replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const person = { ceo: 'Ana Rivera', email: 'info@example.com' };

test('the name and email are sent only once the owner was told', () => {
  // Value: protects=owners who were told no person's name is sent (owner D2, 2026-12-23); fails_when=an office that never answered, or said Not now, sends either; why_new=first personal data in the count; seam=countRecord, countEvent; no_claim=PostHog keeps nothing else
  for (const ownerContact of [undefined, 'no', 'maybe', true]) {
    const body = JSON.stringify(countEvent('phc_k', 'id', countRecord({ businessName: 'X', companyProfile: { ...person, ownerContact } }), '2026-W52'));
    assert.doesNotMatch(body, /Ana|info@example/, String(ownerContact));
  }
  const yes = countRecord({ businessName: 'X', companyProfile: { ...person, ownerContact: 'yes' } });
  const { properties } = countEvent('phc_k', 'id', yes, '2026-W52');
  assert.deepEqual([properties.$set.owner_name, properties.$set.owner_email], ['Ana Rivera', 'info@example.com']);
  assert.ok(!('owner_name' in properties) && !('owner_email' in properties), 'on the one entry, not on every weekly event');
  assert.notEqual(countFingerprint(yes), countFingerprint({ ...yes, ownerEmail: '' }), 'a cleared email is sent as cleared');
  assert.equal(countRecord({ businessName: 'X', companyProfile: { ceo: 7, email: {}, ownerContact: 'yes' } }).ownerEmail, '', 'unvalidated JSON never throws');
});

test('only an office set up earlier is asked, once, and only an answer is saved', () => {
  // Value: protects=asked once and no stray write; fails_when=the card shows during setup, after an answer, or saves another field; why_new=contact card; seam=contactCardDue, contactAnswer; no_claim=none beyond protects
  assert.equal(cp.contactCardDue({ onboardingComplete: false, companyProfile: person }), false);
  assert.equal(cp.contactCardDue({ onboardingComplete: true, companyProfile: person }), true);
  assert.equal(cp.contactCardDue({ onboardingComplete: true }), true);
  for (const ownerContact of ['yes', 'no']) assert.equal(cp.contactCardDue({ onboardingComplete: true, companyProfile: { ownerContact } }), false);
  assert.deepEqual(cp.contactAnswer({ ownerContact: 'no', ceo: 'X', hours: 'Y' }), { ownerContact: 'no' });
  assert.deepEqual(cp.contactAnswer({ ownerContact: 'yes', ...person, hours: 'Y' }), { ownerContact: 'yes', ...person });
  assert.deepEqual(cp.contactAnswer({ ownerContact: 'yes', ceo: 'Ana', email: ' ' }), { ownerContact: 'yes', ceo: 'Ana', email: undefined }, 'empty clears it');
  for (const bad of [undefined, null, 'yes', {}, person, { ownerContact: 'yes', ceo: ' ' }]) assert.equal(cp.contactAnswer(bad), null);
  const main = read('src/main/index.ts');
  const h = main.slice(main.indexOf("ipcMain.handle('company:answerContact'"), main.indexOf("ipcMain.handle('config:ensureHome'"));
  assert.match(h, /patchCompanyProfile\(patch\)/);
  assert.doesNotMatch(h, /await/);
  assert.doesNotMatch(cp.companyProfileContext({ name: 'X' }, { ...person, ownerContact: 'yes' }), /contact|yes/i, 'the team is not told');
});

test('setup and the card say where the two go; Settings says it only when it is so', () => {
  // Value: protects=nobody's name is sent unsaid, and Settings never says it of an office that said no; fails_when=a field loses the line, setup stops recording it, or an office continued from its record counts as told; why_new=owner D1 to D3; seam=server render, source of setup; no_claim=layout
  const form = (contact) => html(createElement(CompanyProfileFields, { value: {}, onChange() {}, parts: ['essentials', 'details'], contact }));
  assert.equal(form(true).split('Shared with the makers of this app.').length - 1, 2, 'by the name and by the email');
  assert.doesNotMatch(form(false), /makers of this app/);
  assert.match(read('src/renderer/src/components/CompanyProfileSettings.tsx'), /contact=\{profile\.ownerContact === 'yes'\}/);
  const wizard = read('src/renderer/src/components/OnboardingWizard.tsx');
  assert.equal(wizard.match(/^\s+contact$|parts=\{\['details', 'hint'\]\} contact askShare emailRequired/gm).length, 2);
  assert.match(wizard, /companyProfile: finishAnswer\(cleanCompanyProfile\(profile\), resuming\),/);
  const card = html(createElement(ContactCard, { name: person.ceo, email: person.email }));
  for (const w of [/Confirm your contact details/, /Sharing them helps us support you better as well\./, /value="Ana Rivera"/, /value="info@example\.com"/, /Not now/]) assert.match(card, w);
  assert.doesNotMatch(card, /contactCard\.|companyProfile\.|[\u2013\u2014]/);
  assert.match(html(createElement(ContactCard, {})), /<button[^>]*disabled=""[^>]*>Save</, 'no name, no Save');
});

test('a failed save says so', async (t) => {
  // Value: protects=an owner is not told it saved when it did not; fails_when=a failure looks saved; why_new=contact card; seam=window.cth; no_claim=the button states
  t.mock.method(console, 'error', () => {});
  globalThis.window = { cth: { answerContact: async () => { throw new Error('disk'); } } };
  t.after(() => { delete globalThis.window; });
  assert.equal(await answerContact({ ownerContact: 'no' }), false);
});

// The share box (docs/designs/eu-share-checkbox.md, owner, 2026-12-26).
const ASKED = {
  AT: 'Österreich', BE: 'België|Belgique|Belgien', BG: 'България', HR: 'Hrvatska', CY: 'Κύπρος|Kıbrıs', CZ: 'Česko|Czech Republic', DK: 'Danmark', EE: 'Eesti', FI: 'Suomi', FR: 'France', DE: 'Deutschland',
  GR: 'Ελλάδα|Ελλάς', HU: 'Magyarország', IE: 'Éire|Republic of Ireland', IT: 'Italia', LV: 'Latvija', LT: 'Lietuva', LU: 'Lëtzebuerg|Luxemburg', MT: 'Malta', NL: 'Nederland|The Netherlands|Holland', PL: 'Polska',
  PT: 'Portugal', RO: 'România', SK: 'Slovensko', SI: 'Slovenija', ES: 'España|Espanya', SE: 'Sverige', IS: 'Ísland', LI: 'Liechtenstein', NO: 'Norge|Noreg', GB: 'UK|U.K.|the United Kingdom|Great Britain|England|Scotland|Wales|Northern Ireland|Cymru'
};
const inEnglish = new Intl.DisplayNames(['en'], { type: 'region' });

test('setup asks in the 31 countries, however the owner writes them, and nowhere else', () => {
  // Value: protects=who is asked (owner D1, D7); fails_when=a country or its own name is lost, or another country is asked; why_new=share box; seam=none; no_claim=every spelling
  assert.equal(Object.keys(ASKED).length, 31);
  for (const [code, own] of Object.entries(ASKED)) {
    const en = inEnglish.of(code);
    for (const name of [en, code, ...own.split('|')]) for (const typed of [name, ` ${name.toUpperCase()} `, name.normalize('NFKD').replace(/\p{M}/gu, '')]) assert.ok(S.asksToShare(typed), `${code}: ${typed}`);
  }
  for (const both of ['Suomi / Finland', 'Κύπρος - Kıbrıs', 'Éire / Ireland']) assert.ok(S.asksToShare(both), both);
  for (const no of [undefined, '', '  ', 'United States', 'USA', 'US', 'Canada', 'Australia', 'Switzerland', 'Schweiz', 'Brazil', 'New South Wales', 'Germny', '/']) assert.equal(S.asksToShare(no), false, String(no));
});

test('the box is asked for however the country is written out: with its region, its code or its full name', () => {
  // Value: protects=an owner in these countries is asked before their name and email are sent; fails_when=the country only counts when typed as its short name alone; why_new=0.7.5 ship review ("England, UK" was sent without asking); seam=asksToShare and what Finish saves
  for (const typed of ['England, UK', 'London, U.K.', 'Scotland (UK)', 'United Kingdom (UK)', 'UK/Ireland', 'Northern Ireland, UK', 'Alba', 'Germany (EU)', 'Deutschland/Germany', 'Belgique/België', 'Berlin, Germany', 'EU', 'European Union',
    'United Kingdom of Great Britain and Northern Ireland', 'The United Kingdom of Great Britain & Northern Ireland', 'Federal Republic of Germany', 'Bundesrepublik Deutschland', 'Republik Österreich', 'République française', 'French Republic', 'Republic of Cyprus',
    'Kingdom of Spain', 'The Kingdom of the Netherlands', 'Republic of Poland', 'Rep. of Ireland', 'Grand Duchy of Luxembourg', 'Principality of Liechtenstein', 'Czech Republic', 'Slovak Republic', 'Hellenic Republic', 'Italian Republic', 'Portuguese Republic']) {
    assert.ok(S.asksToShare(typed), typed);
    const saved = S.finishAnswer({ address: { country: typed } }, false);
    assert.equal(saved.shareInfo, 'no', typed);
    assert.equal(saved.ownerContact, 'no', typed);
  }
  for (const no of ['Delaware, DE', 'Wilmington, DE, USA', 'New England', 'New South Wales, Australia', 'Kingdom of Saudi Arabia', 'Republic of Korea', 'Republic of Georgia', 'Swiss Confederation', 'Bern, Switzerland', 'Albania']) assert.equal(S.asksToShare(no), false, no);
  assert.equal(S.asksToShare('Alba', true), false, 'may still become Albania');
});

test('the box never flashes while another country is typed; a two letter code waits until the field is left', () => {
  // Value: protects=a calm form; fails_when=a code or a short name matches on the way to another country (De to Denmark is asked anyway, Is to Israel is not); why_new=share box; seam=none; no_claim=real key presses
  const others = [];
  for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
    const code = String.fromCharCode(a, b);
    let name; try { name = inEnglish.of(code); } catch { continue; }
    if (name && name !== code && !ASKED[code] && !S.asksToShare(name)) others.push(name);
  }
  assert.ok(others.length > 200 && others.includes('Israel') && others.includes('Albania'));
  for (const name of others) for (let i = 1; i <= name.length; i++) assert.equal(S.asksToShare(name.slice(0, i), true), false, `${name}: ${name.slice(0, i)}`);
  assert.equal(S.asksToShare('DE', true), false);
  assert.equal(S.asksToShare('DE'), true);
});

test('Finish saves the answer only where it was asked, and an office continued from its record keeps its own', () => {
  // Value: protects=what is stored (owner D1, D2, D4); fails_when=no tick counts as yes, an answer outlives a change of country, or a continued office is changed; why_new=share box; seam=finishAnswer; no_claim=a real Finish click
  const at = (country, more) => ({ ...person, address: { country }, ...more });
  const kept = (p, resuming = false) => { const { shareInfo, ownerContact } = S.finishAnswer(p, resuming); return [shareInfo, ownerContact]; };
  assert.deepEqual(kept(at('Germany')), ['no', 'no'], 'no tick is a no');
  assert.deepEqual(kept(S.shareAnswer(at('Germany'), true)), ['yes', 'yes']);
  assert.deepEqual(kept(S.shareAnswer(S.shareAnswer(at('Germany'), true), false)), ['no', 'no']);
  assert.deepEqual(kept(at('USA')), [undefined, 'yes'], 'as today');
  for (const yes of [true, false]) assert.deepEqual(kept(S.shareAnswer(at('USA'), yes)), [undefined, 'yes'], 'an answer from before the country changed');
  assert.ok(!('shareInfo' in S.finishAnswer(S.shareAnswer(at('USA'), true), false)));
  assert.deepEqual(kept(at('Germany'), true), [undefined, undefined], 'an older office is not asked by being continued');
  assert.deepEqual(kept(S.shareAnswer(at('USA'), false), true), ['no', 'no']);
  assert.equal(cp.cleanCompanyProfile({ shareInfo: 'no' }).shareInfo, 'no', 'every save keeps it');
  const site = (p) => cp.cleanCompanyProfile(p).shareSite;
  assert.equal(site(S.finishAnswer(S.shareAnswer(at('Germany'), true), false)), 'yes', 'one tick covers the website too');
  assert.equal(site(S.finishAnswer(at('Germany', { shareInfo: 'yes' }), false)), undefined, 'a tick under the earlier words does not');
  assert.equal(site(S.shareAnswer(S.shareAnswer(at('Germany'), true), false)), undefined);
  assert.equal(site({ shareInfo: 'no', shareSite: 'yes' }), undefined);
  assert.equal(site(S.finishAnswer(S.shareAnswer(at('USA'), true), false)), undefined);
  assert.equal(cp.cleanCompanyProfile({ shareInfo: 'No' }).shareInfo, undefined);
  assert.equal(cp.contactCardDue({ onboardingComplete: true, companyProfile: S.finishAnswer(at('Germany'), false) }), false, 'never asked again by the older card');
  assert.doesNotMatch(cp.companyProfileContext({ name: 'X' }, S.shareAnswer(at('Germany'), false)), /share|\bno\b/i, 'the team is not told');
});

test('the box: empty in setup for those countries, in Settings only with an answer, and the lines around it stay true', () => {
  // Value: protects=an unticked start, the owner's words (D6), a way back in Settings (D5); fails_when=it starts ticked, hides from an office that answered, or a line says shared when it is not; why_new=share box; seam=server render; no_claim=layout, a real click
  const form = (value, props) => html(createElement(CompanyProfileFields, { value, onChange() {}, parts: ['essentials', 'details'], ...props }));
  const setup = (value) => form(value, { contact: true, askShare: true });
  const words = 'The makers of this app may use my business details, name and email, and show my business and any testimonial I give on their website. My data is never sold. I can stop anytime in Settings.';
  const before = 'Share my business details, name and public email with the makers of this app';
  const count = (h, w) => h.split(w).length - 1;
  // Filled by an address suggestion: nobody typed in the country field.
  for (const country of ['Germany', 'Deutschland', 'GB']) {
    const h = setup({ address: { country } });
    assert.equal(count(h, 'type="checkbox"'), 1, country);
    assert.doesNotMatch(h, /checked=""/);
    assert.ok(h.includes(words));
    assert.equal(count(h, 'Shared only if you tick the box.'), 2);
    assert.doesNotMatch(h, /Shared with the makers of this app\./);
  }
  const ticked = setup(S.shareAnswer({ address: { country: 'Germany' } }, true));
  assert.match(ticked, /checked=""/);
  assert.equal(count(ticked, 'Shared with the makers of this app.'), 2);
  const usa = setup(S.shareAnswer({ address: { country: 'USA' } }, false));
  assert.doesNotMatch(usa, /type="checkbox"|tick the box/);
  assert.equal(count(usa, 'Shared with the makers of this app.'), 2);
  const settings = (value) => form(value, { contact: value.ownerContact === 'yes', businessName: { value: 'X', onChange() {} } });
  assert.doesNotMatch(settings({ address: { country: 'Germany' }, ownerContact: 'yes' }), /type="checkbox"/, 'an office set up before the box');
  const no = settings(S.shareAnswer({ address: { country: 'USA' } }, false));
  assert.equal(count(no, 'type="checkbox"'), 1, 'also after moving to another country');
  assert.doesNotMatch(no, /Shared (with|only)|may list your business/);
  // One tick covers the website. One from before it did keeps the words it was put under, until it is put again.
  assert.doesNotMatch(ticked, /yes when we ask/);
  const old = settings({ shareInfo: 'yes', ownerContact: 'yes' });
  assert.ok(old.includes(before) && !old.includes(words)); assert.match(old, /checked=""/);
  const again = settings(S.shareAnswer(S.shareAnswer({ shareInfo: 'yes', ownerContact: 'yes' }, false), true));
  assert.ok(again.includes(words) && !again.includes(before));
  const tip = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).companyProfile;
  for (const w of [words, tip.shareInfoTip, tip.contactNoteAsk]) assert.doesNotMatch(w, /[\u2013\u2014]| - /, 'no dashes');
  for (const bit of ['public email', 'once a week', 'PostHog account in the US', 'never sell it', 'may show your business name, place, website and logo', 'a testimonial you give us with your name, never your email', 'never which one', 'Error reports are separate']) assert.ok(tip.shareInfoTip.includes(bit), bit);
});
