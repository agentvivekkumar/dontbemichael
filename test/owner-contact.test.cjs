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
  assert.equal(wizard.match(/^\s+contact$|parts=\{\['details', 'hint'\]\} contact \/>/gm).length, 2);
  assert.match(wizard, /\.\.\.\(resuming \? \{\} : \{ ownerContact: 'yes' as const \}\)/);
  const card = html(createElement(ContactCard, { name: person.ceo, email: person.email }));
  for (const w of [/Can we contact you about the app\?/, /If you save, your name and public email go to the makers of this app/, /never sell them or show them on our site/, /value="Ana Rivera"/, /value="info@example\.com"/, /Not now/]) assert.match(card, w);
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
