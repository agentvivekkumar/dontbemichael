'use strict';
// Places the app is not offered in (src/shared/servedPlaces.ts, owner,
// 2026-12-30): the verdict on typed addresses, the held area question, the
// region for Ukraine, and the gates in setup, the window and main.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { placeVerdict, asksHeldArea, NOT_SERVED } = loadTs('src/shared/servedPlaces.ts');
const { cleanCompanyProfile, missingProfileFields, officeMayOpen } = loadTs('src/shared/companyProfile.ts');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const v = (country, region, city, held) => placeVerdict({ country, region, city }, held);

test('the three countries are not served, by name, own language and code', () => {
  for (const c of ['Cuba', 'CU', 'República de Cuba', 'Iran', 'IR', 'Islamic Republic of Iran', 'ایران',
    'North Korea', 'KP', 'DPRK', "Democratic People's Republic of Korea", "Korea, Democratic People's Republic of", '조선민주주의인민공화국', '  the north   korea. ']) {
    assert.equal(v(c, '', 'Anywhere'), 'not-served', c);
  }
});

test('a city or region name alone never refuses: Havana, Illinois is served', () => {
  assert.equal(v('United States', 'Illinois', 'Havana'), 'served');
  assert.equal(v('USA', 'Virginia', 'Syria'), 'served');
  assert.equal(v('United States', 'Ohio', 'Cuba'), 'served');
  assert.equal(v('United States', 'Pennsylvania', 'Donetsk'), 'served', 'a city read only in Ukraine or Russia');
  assert.equal(v('Canada', 'Crimea', 'Sevastopol'), 'served', 'a region read only in Ukraine or Russia');
  assert.equal(v('United States', 'Delaware', 'Wilmington, DE'), 'served');
  assert.equal(v('Germany', 'Bavaria', 'Munich'), 'served');
  assert.equal(v('South Korea', '', 'Seoul'), 'served');
  assert.equal(v('Korea, Republic of', '', 'Busan'), 'served');
  assert.equal(v(undefined, undefined, 'Havana'), 'served', 'no country: cannot be told apart');
});

test('Crimea is not served, in English, Ukrainian and Russian, as region, city or country', () => {
  for (const r of ['Crimea', 'Autonomous Republic of Crimea', 'Republic of Crimea', 'Krym', 'Автономна Республіка Крим', 'Крим', 'Республика Крым', 'Крым']) {
    assert.equal(v('Ukraine', r, 'X'), 'not-served', r);
    assert.equal(v('Russia', r, 'X'), 'not-served', r);
  }
  for (const c of ['Sevastopol', 'Севастополь', 'Simferopol', 'Сімферополь', 'Симферополь', 'Yalta', 'Ялта', 'Kerch', 'Керчь']) {
    assert.equal(v('Україна', '', c), 'not-served', c);
  }
  assert.equal(v('Crimea', '', 'Simferopol'), 'not-served');
  assert.equal(v('Ukraine / Україна', 'Crimea', ''), 'not-served');
});

test("the so-called People's Republics named as such are not served, with no question", () => {
  for (const r of ["Donetsk People's Republic", 'Donetsk People’s Republic', 'DNR', 'LNR', "Luhansk People's Republic", 'ДНР', 'ЛНР',
    'Донецкая Народная Республика', 'Луганська Народна Республіка']) {
    assert.equal(v('Ukraine', r, 'Donetsk'), 'not-served', r);
    assert.equal(v('Russia', r, 'Donetsk'), 'not-served', r);
  }
  assert.equal(v('DNR', '', 'Donetsk'), 'not-served', 'typed as the country');
});

test('Donetsk and Luhansk regions ask the held area question, in English, Ukrainian and Russian', () => {
  const regions = ['Donetsk', 'Donetsk Oblast', 'Donetska oblast', 'Donetsk region', 'Донецька область', 'Донецька обл.', 'Донецкая область', 'Donbas',
    'Luhansk', 'Lugansk', 'Luhanska oblast', 'Луганська область', 'Луганская область'];
  for (const r of regions) {
    assert.equal(v('Ukraine', r, 'Kramatorsk'), 'ask-held-area', r);
    assert.equal(v('Ukraine', r, 'Kramatorsk', 'yes'), 'not-served', r);
    assert.equal(v('Ukraine', r, 'Kramatorsk', 'no'), 'served', r);
  }
  assert.equal(v('Russia', 'Donetsk', 'Donetsk'), 'ask-held-area');
  assert.equal(v('Ukraine', 'Kyiv', 'Донецьк'), 'ask-held-area', 'the city counts too');
  assert.equal(asksHeldArea({ country: 'Ukraine', region: 'Donetsk Oblast' }), true);
  assert.equal(asksHeldArea({ country: 'Ukraine', region: 'Kyiv' }), false);
});

test('Ukraine with no region asks for it; other regions of Ukraine and Russia are served', () => {
  assert.equal(v('Ukraine', '', 'Kyiv'), 'ask-region');
  assert.equal(v('UA', '  ', 'Lviv'), 'ask-region');
  assert.equal(v('Україна', undefined, 'Одеса'), 'ask-region');
  assert.equal(v('Ukraine', 'Kyiv', 'Kyiv'), 'served');
  assert.equal(v('Ukraine', 'Zaporizhzhia Oblast', 'Zaporizhzhia'), 'served', 'not on the list today');
  assert.equal(v('Russia', '', 'Moscow'), 'served', 'Russia is not under full sanctions; no region needed');
  assert.equal(v('Russian Federation', 'Moscow', 'Moscow'), 'served');
});

test('the profile keeps the held area answer only while the address asks it, and setup lists what is missing', () => {
  const donetsk = { address: { street: '1 Main St', city: 'Kramatorsk', region: 'Donetsk Oblast', country: 'Ukraine' } };
  assert.equal(cleanCompanyProfile({ ...donetsk, heldArea: 'no' }).heldArea, 'no');
  assert.equal(cleanCompanyProfile({ ...donetsk, heldArea: 'maybe' }).heldArea, undefined);
  assert.equal(cleanCompanyProfile({ address: { ...donetsk.address, region: 'Kyiv' }, heldArea: 'yes' }).heldArea, undefined, 'a moved business is asked again');
  const base = { ceo: 'A', email: 'a@b.co' };
  assert.ok(missingProfileFields(cleanCompanyProfile({ ...base, ...donetsk }), 'nothing').includes('heldArea'));
  assert.ok(!missingProfileFields(cleanCompanyProfile({ ...base, ...donetsk, heldArea: 'no' }), 'nothing').includes('heldArea'));
  assert.ok(missingProfileFields(cleanCompanyProfile({ ...base, address: { street: '1', city: 'Kyiv', country: 'Ukraine' } }), 'nothing').includes('region'));
  assert.deepEqual(missingProfileFields(cleanCompanyProfile({ ...base, address: { street: '1', city: 'Havana', region: 'Illinois', country: 'United States' } }), 'nothing'), []);
});

test('an office set up opens only when served; setup itself is never stopped by the start check', () => {
  const office = (address, heldArea) => ({ onboardingComplete: true, companyProfile: { address, heldArea } });
  assert.equal(officeMayOpen(office({ city: 'Austin', region: 'TX', country: 'United States' })), true);
  assert.equal(officeMayOpen(office({ city: 'Havana', country: 'Cuba' })), false);
  assert.equal(officeMayOpen(office({ city: 'Kyiv', country: 'Ukraine' })), false, 'waits for its region');
  assert.equal(officeMayOpen(office({ city: 'Kramatorsk', region: 'Donetsk Oblast', country: 'Ukraine' })), false, 'waits for the answer');
  assert.equal(officeMayOpen(office({ city: 'Kramatorsk', region: 'Donetsk Oblast', country: 'Ukraine' }, 'no')), true);
  assert.equal(officeMayOpen(office(undefined)), true, 'an office with no address opens as before');
  assert.equal(officeMayOpen({ onboardingComplete: false, companyProfile: { address: { country: 'Iran' } } }), true);
});

test('the list lives in one place and every gate reads it', () => {
  assert.ok(Array.isArray(NOT_SERVED.countries) && NOT_SERVED.countries.length > 0);
  const { homeReadyAtLaunch } = loadTs('src/main/homeFolder.ts');
  assert.equal(homeReadyAtLaunch({ onboardingComplete: true, harnessHome: '/nowhere', companyProfile: { address: { country: 'Cuba' } } }, true), false, 'main starts no office');
  assert.match(read('src/main/index.ts'), /const homeReady = homeReadyAtLaunch\(readConfig\(\), firstOpen\);/, 'main reads it at start');
  assert.match(read('src/renderer/src/App.tsx'), /if \(homeState === 'held' \|\| !officeMayOpen\(config\)\) \{\s*return <NotServedScreen/, 'the window shows the note');
  const wizard = read('src/renderer/src/components/OnboardingWizard.tsx');
  assert.match(wizard, /if \(step === 'business' && notServed\) \{[^}]*\}[^}]*return; \}/, 'setup stops on the Business step');
  assert.match(wizard, /<NotServedNote setup \/>/);
  for (const f of ['src/renderer/src/components/OnboardingWizard.tsx', 'src/renderer/src/components/NotServed.tsx', 'src/renderer/src/components/CompanyProfileFields.tsx', 'src/shared/companyProfile.ts']) {
    assert.doesNotMatch(read(f), /'cuba'|'iran'|'crimea'/i, `${f} keeps no list of its own`);
  }
});

test('the note says where, why and what to do, in plain words', () => {
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json'));
  const n = en.notServed;
  for (const place of ['Cuba', 'Iran', 'North Korea', 'Crimea', 'Donetsk', 'Luhansk']) assert.ok(n.body.includes(place), place);
  assert.match(n.body, /US sanctions/);
  assert.match(n.wrong, /correct it/);
  assert.match(n.questions, /\{\{email\}\}/);
  assert.ok(en.companyProfile.heldArea.endsWith('?'));
  assert.doesNotMatch(JSON.stringify(n) + en.companyProfile.heldArea, /—|–/, 'no dashes');
});
