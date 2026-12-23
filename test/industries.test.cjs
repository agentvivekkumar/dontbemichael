'use strict';

/**
 * Standard industry names (src/shared/industries.ts,
 * docs/designs/standard-industry-names.md, owner 2026-12-23): the list, what an
 * office's industry is for every reader, and the one time card on Needs you.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const loadTs = require('./load-ts.cjs');

// The card and the form are under test, not the portraits or the address lookup.
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === '@/store/store' ? 'stub:store' : req === '@/hooks/useResolvedGodName' ? 'stub:name' : req.startsWith('@/') ? 'stub:scene' : resolve.call(this, req, ...rest); };
const stub = (id, exports) => { require.cache[id] = { id, filename: id, loaded: true, exports }; };
stub('stub:scene', new Proxy({}, { get: () => () => null }));
stub('stub:store', { useStore: (f) => f({ agents: [], restorableAgents: [] }) });
stub('stub:name', { useResolvedGodName: () => 'Michael' });

loadTs('src/renderer/src/i18n/index.ts');
const ind = loadTs('src/shared/industries.ts');
const cp = loadTs('src/shared/companyProfile.ts');
const { KINDS } = loadTs('src/shared/officeCount.ts');
const { IndustryCard, answerIndustry } = loadTs('src/renderer/src/components/IndustryCard.tsx');
const { CompanyProfileFields } = loadTs('src/renderer/src/components/CompanyProfileFields.tsx');

const root = path.join(__dirname, '..');
const en = JSON.parse(fs.readFileSync(path.join(root, 'src/renderer/src/i18n/locales/en.json'), 'utf8'));
const ASKED = [undefined, 'core', 'saas-consulting', 'pro-services'];

test('the list is whole: ids once each, the names the screens show, and only teams we ship', () => {
  // Value: protects=counts stay comparable and an offered team exists; fails_when=an id repeats, a screen and an agent read different names, or a team or tile has no pack; why_new=new list; seam=none; no_claim=that the names suit every trade
  const ids = ind.INDUSTRIES.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(en.companyProfile.industryName, Object.fromEntries(ind.INDUSTRIES.map((i) => [i.id, i.name])));
  const packs = fs.readdirSync(path.join(root, 'resources/packs')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(root, 'resources/packs', f), 'utf8')).businessType);
  for (const i of ind.INDUSTRIES) if (i.team) assert.ok(packs.includes(i.team), i.id);
  // Every tile either says its trade or asks for it, and says the same id as the matching pick.
  for (const kind of KINDS) {
    const own = ind.officeIndustry(kind, 'Tile', {});
    assert.equal(own.picked, ind.asksIndustry(kind) === 'nothing', kind);
    if (own.id) assert.equal(ind.teamFor(own.id), kind);
  }
  // Counted ids never change: an old one here means past counts no longer match.
  assert.equal(ids.join(' '), 'accounting-tax real-estate insurance software-it marketing-design business-consulting food retail home-services legal finance staffing-hr health beauty-fitness education nonprofit media-publishing travel-events construction manufacturing wholesale-trade transport telecom-utilities agriculture automotive research-data other');
});

test('an office\'s industry: the pick on tiles that ask, the tile itself on the others, and as before until picked', () => {
  // Value: protects=every reader says the same trade; fails_when=Other shows as a trade, a pick left from another tile is used, or an office that picked nothing reads differently than before; why_new=new rule; seam=none; no_claim=none beyond protects
  const of = (type, tile, p) => { const o = ind.officeIndustry(type, tile, cp.cleanCompanyProfile(p)); return [o.id, o.label, o.picked]; };
  for (const type of ASKED) assert.deepEqual(of(type, 'Tile', { industryGroup: 'legal', industry: 'Wills' }), ['legal', 'Legal', true], String(type));
  assert.deepEqual(of('saas-consulting', 'SaaS/Consulting', { industryGroup: 'other' }), ['other', 'SaaS/Consulting', true]);
  assert.deepEqual(of(undefined, undefined, { industryGroup: 'other', industry: 'Kites' }), ['other', undefined, true]);
  assert.deepEqual(of('core', 'Core', { industryGroup: 'other' }), ['other', undefined, true], 'the core pack is no trade');
  assert.deepEqual(of('retail-shop', 'Retail Shop', { industryGroup: 'legal', industry: 'Wills' }), ['retail', 'Retail Shop', true]);
  assert.deepEqual(of(undefined, undefined, { industry: 'Kites' }), [undefined, 'Kites', false]);
  assert.deepEqual(of('saas-consulting', 'SaaS/Consulting', {}), [undefined, 'SaaS/Consulting', false]);
  assert.deepEqual(of('community', 'Community', { industryGroup: 'legal' }), [undefined, 'Community', false]);
});

test('the team reads the industry on one line and the owner\'s words on another', () => {
  // Value: protects=members get both facts; fails_when=the words are lost once picked, or an unpicked office gains a line; why_new=industry pick; seam=none; no_claim=what a member does with it
  const lines = (type, tile, p) => (cp.companyProfileContext({ name: 'Sunrise', type, industry: tile }, cp.cleanCompanyProfile(p)) ?? '').split('\n').filter((l) => /Industry|What it does/.test(l)).map((l) => l.replace(/^\W+/, ''));
  assert.deepEqual(lines(undefined, undefined, { industryGroup: 'accounting-tax', industry: 'Tax filing' }), ['Industry: Accounting and tax', 'What it does: Tax filing']);
  assert.deepEqual(lines(undefined, undefined, { industryGroup: 'other', industry: 'Kites' }), ['What it does: Kites']);
  assert.deepEqual(lines(undefined, undefined, { industry: 'Kites' }), ['Industry: Kites']);
  assert.deepEqual(lines('retail-shop', 'Retail Shop', {}), ['Industry: Retail Shop']);
});

test('the card is due once: set up, asked tile, nothing picked, never put off', () => {
  // Value: protects=an owner is asked once; fails_when=it comes back after Not now or a pick, or shows in setup or where the tile says the trade; why_new=owner D5; seam=none; no_claim=none beyond protects
  const due = (businessType, companyProfile, onboardingComplete = true) => ind.industryCardDue({ onboardingComplete, businessType, companyProfile });
  for (const type of ASKED) assert.equal(due(type, { industry: 'Kites' }), true, String(type));
  assert.equal(due(undefined, undefined), true);
  assert.equal(due(undefined, { industryGroup: 'gone' }), true, 'an id off the list is no pick');
  assert.equal(due(undefined, undefined, false), false);
  assert.equal(due(undefined, { industryGroup: 'legal' }), false);
  assert.equal(due(undefined, { industryAsked: true }), false);
  for (const type of ['retail-shop', 'restaurant-food', 'home-services', 'community']) assert.equal(due(type, {}), false, type);
});

test('the card hands over only the answer, and a failed save says so', async (t) => {
  // Value: protects=a fact recorded while the card saves is never undone; fails_when=the card writes the whole profile back, or a failure looks saved; why_new=code review 2026-12-23; seam=window.cth; no_claim=the button states on screen
  t.mock.method(console, 'error', () => {});
  const sent = [];
  globalThis.window = { cth: { answerIndustry: async (a) => { sent.push(a); } } };
  t.after(() => { delete globalThis.window; });
  assert.equal(await answerIndustry({ industryGroup: 'other' }), true);
  assert.equal(await answerIndustry({ industryAsked: true }), true);
  assert.deepEqual(sent, [{ industryGroup: 'other' }, { industryAsked: true }]);
  globalThis.window.cth.answerIndustry = async () => { throw new Error('disk'); };
  assert.equal(await answerIndustry({ industryAsked: true }), false);
});

test('the main process takes only an answer from the card, and merges it in one step', () => {
  // Value: protects=the saved profile from a stray field or a write in between; fails_when=another field passes, an id off the list is saved, or the handler waits between reading and writing; why_new=code review 2026-12-23; seam=source of the handler; no_claim=none beyond protects
  assert.deepEqual(cp.industryAnswer({ industryGroup: 'legal', ceo: 'X' }), { industryGroup: 'legal' });
  assert.deepEqual(cp.industryAnswer({ industryAsked: true, hours: 'X' }), { industryAsked: true });
  for (const bad of [undefined, null, 'legal', {}, { industryGroup: 'gone' }, { industryAsked: 'yes' }]) assert.equal(cp.industryAnswer(bad), null);
  const main = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');
  const h = main.slice(main.indexOf("ipcMain.handle('company:answerIndustry'"), main.indexOf("ipcMain.handle('config:ensureHome'"));
  assert.match(h, /patchCompanyProfile\(/);
  assert.doesNotMatch(h, /await/);
});

const html = (el) => renderToStaticMarkup(el).replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

test('the card shows the whole list with Save off until a pick, likely names first for a broad tile', () => {
  // Value: protects=the owner can answer in one pick; fails_when=a name is missing, Save is on with nothing picked, or a key shows; why_new=new card; seam=server render; no_claim=layout, focus
  const out = html(createElement(IndustryCard, { businessType: 'saas-consulting' }));
  const names = [...out.matchAll(/<option[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(names.slice(0, 5), ['Pick one', 'Software and IT', 'Marketing and design', 'Business consulting', 'Accounting and tax']);
  assert.equal(names.length, ind.INDUSTRIES.length + 1);
  assert.match(out, /Which industry are you in\?/);
  assert.match(out, /<button[^>]*disabled=""[^>]*>Save</);
  assert.doesNotMatch(out, /industryCard\.|companyProfile\.|[\u2013\u2014]/);
});

test('the form asks what each tile needs, keeps typed words in view, and offers the team', () => {
  // Value: protects=no hidden words are saved and no owner is asked twice; fails_when=a plain tile asks, words vanish under another tile, or the offer is missing; why_new=industry pick; seam=server render; no_claim=typing and clicks
  const form = (props, value = {}) => html(createElement(CompanyProfileFields, { value, onChange() {}, parts: ['essentials'], ...props }));
  const has = (out) => [/>Industry/.test(out), /What you do/.test(out)];
  assert.deepEqual(has(form({ asks: 'pick and words' })), [true, true]);
  assert.deepEqual(has(form({ asks: 'pick', businessType: 'pro-services' })), [true, false]);
  assert.deepEqual(has(form({ asks: 'nothing' })), [false, false]);
  assert.deepEqual(has(form({ asks: 'pick' }, { industry: 'Kites' })), [true, true]);
  assert.doesNotMatch(form({ asks: 'pick' }, { industryGroup: 'legal' }), /Pick one/, 'a pick changes, never empties');
  assert.match(form({ asks: 'pick and words', teamOffer: { name: 'Pro Services', onUse() {} } }, { industryGroup: 'insurance' }), /Pro Services has a team for this\..*Use Pro Services</);
});
