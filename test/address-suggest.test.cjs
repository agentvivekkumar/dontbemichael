'use strict';

/**
 * Address suggestions in the company profile (src/shared/photon.ts,
 * src/renderer/src/components/StreetField.tsx; owner, 2026-11-19: Photon,
 * the free OpenStreetMap search, since it needs no key in an open source app).
 *
 * Protects: a pick fills street, city, region, postal code and country the way
 * people write them; places with no street are left out; nothing is asked
 * until enough is typed; the request names only the app; a failure is plain
 * typing; OpenStreetMap is credited wherever suggestions show; a line under the
 * field says looking up, no match or not available
 * (docs/designs/address-lookup-feedback.md, owner 2026-12-18).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const photon = loadTs('src/shared/photon.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

const feature = (properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties });

test('nothing is asked until enough is typed; the request carries only the text and a language Photon knows', () => {
  assert.equal(photon.photonQueryUrl('12 '), null);
  assert.equal(photon.photonQueryUrl('x'.repeat(201)), null);
  const u = new URL(photon.photonQueryUrl('  1600   Pennsylvania  ', 'en-US'));
  assert.equal(u.origin + u.pathname, 'https://photon.komoot.io/api/');
  assert.equal(u.searchParams.get('q'), '1600 Pennsylvania');
  assert.equal(u.searchParams.get('lang'), 'en');
  assert.equal(u.searchParams.get('limit'), '6');
  assert.equal(new URL(photon.photonQueryUrl('Hauptstrasse 5', 'ja')).searchParams.get('lang'), null, 'a language it does not know: its default');
});

test('a pick fills the whole address, house number where the country writes it', () => {
  const s = photon.readPhoton({ features: [
    feature({ osm_key: 'building', housenumber: '1600', street: 'Pennsylvania Avenue Northwest', city: 'Washington', state: 'District of Columbia', postcode: '20500', country: 'United States', countrycode: 'US' }),
    feature({ osm_key: 'place', housenumber: '5', street: 'Hauptstraße', city: 'Berlin', state: 'Berlin', postcode: '10115', country: 'Deutschland', countrycode: 'DE' })
  ] });
  assert.deepEqual(s[0].address, { street: '1600 Pennsylvania Avenue Northwest', city: 'Washington', region: 'District of Columbia', postalCode: '20500', country: 'United States' });
  assert.equal(s[0].label, '1600 Pennsylvania Avenue Northwest, Washington, District of Columbia 20500, United States');
  assert.equal(s[1].address.street, 'Hauptstraße 5', 'the street first in Germany');
});

test('a street with no number, a town for a city, and no gaps for what is not known', () => {
  const s = photon.readPhoton({ features: [
    feature({ osm_key: 'highway', name: 'High Street', town: 'Bath', country: 'United Kingdom', countrycode: 'GB' })
  ] });
  assert.deepEqual(s[0].address, { street: 'High Street', city: 'Bath', country: 'United Kingdom' });
  assert.equal(s[0].label, 'High Street, Bath, United Kingdom');
});

test('an address outside city limits leaves the city empty, never the county or a district', () => {
  const s = photon.readPhoton({ features: [
    feature({ housenumber: '12', street: 'Ranch Road', district: 'Steiner Ranch', county: 'Travis County', state: 'Texas', postcode: '78732', country: 'United States', countrycode: 'US' }),
    feature({ housenumber: '3', street: 'Mill Lane', hamlet: 'Little Snoring', county: 'Norfolk', country: 'United Kingdom', countrycode: 'GB' })
  ] });
  assert.deepEqual(s[0].address, { street: '12 Ranch Road', region: 'Texas', postalCode: '78732', country: 'United States' }, 'the owner types the city the mail uses');
  assert.equal(s[0].label, '12 Ranch Road, Texas 78732, United States');
  assert.equal(s[1].address.city, 'Little Snoring', 'a hamlet is a place name');
});

test('places with no street are left out, repeats once, five at most, and a strange answer is no suggestions', () => {
  const city = feature({ osm_key: 'place', name: 'Austin', state: 'Texas', countrycode: 'US' });
  const same = feature({ housenumber: '1', street: 'Main Street', city: 'Austin', countrycode: 'US' });
  const many = Array.from({ length: 8 }, (_, i) => feature({ housenumber: String(i + 1), street: 'Main Street', city: 'Austin', countrycode: 'US' }));
  const s = photon.readPhoton({ features: [city, same, same, ...many] });
  assert.equal(s.length, 5);
  assert.equal(s.filter((x) => x.label.startsWith('1 Main Street')).length, 1);
  assert.ok(!s.some((x) => x.label === 'Texas'));
  for (const bad of [null, {}, { features: 'x' }, { features: [null, 5, 'x'] }]) assert.deepEqual(photon.readPhoton(bad), []);
});

test('main asks with a short wait, at most every 300 ms (too soon is busy), names only the app, and a failure is plain typing', () => {
  const main = read('src/main/index.ts');
  const h = main.slice(main.indexOf("ipcMain.handle('address:suggest'"), main.indexOf("/** The business menu and Settings' Your businesses"));
  assert.match(h, /if \(now - addressLastAt < 300\) return \{ ok: false, busy: true \};/, 'too soon is busy, not a failure (M5)');
  assert.match(h, /signal: AbortSignal\.timeout\(4000\)/);
  assert.match(h, /'User-Agent': `DontBeMichael\/\$\{app\.getVersion\(\)\} \(open source desktop app\)`/, 'the app, never the owner');
  assert.match(h, /\} catch \{\n\s*return \{ ok: false \};/);
});

test('the street field: a combobox in setup and Settings that credits OpenStreetMap', () => {
  const field = read('src/renderer/src/components/StreetField.tsx');
  assert.match(field, /role="combobox"/);
  assert.match(field, /<div style=\{\{ position: 'relative', display: 'flex', flexDirection: 'column' \}\}>/, 'the field fills the width, as the plain input did');
  assert.match(field, /aria-autocomplete="list"/);
  assert.match(field, /role="listbox"/);
  assert.match(field, /role="option"\n\s*aria-selected=\{i === active\}/);
  assert.match(field, /\{t\('companyProfile\.fromOsm'\)\}/, 'the ODbL credit under the list');
  assert.match(field, /const current = \(\): boolean => !done && latest\.current\.trim\(\) === q && focused\.current;/, 'an answer for older text is dropped');
  assert.match(field, /if \(!current\(\)\) return;\n\s*const step = lookupStep\(res, retried\);/);
  assert.match(read('src/renderer/src/components/CompanyProfileFields.tsx'), /<StreetField value=\{text\(value\.address\?\.street\)\}/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).companyProfile;
  assert.equal(en.fromOsm, 'Suggestions from OpenStreetMap');
  for (const k of ['suggestions', 'fromOsm']) assert.doesNotMatch(en[k], /[–—]| - /, k);
});

test('what the line says for each answer: looking up while busy, then no match, not available, or the list', () => {
  // Value: protects=the owner can tell waiting, no match and a failure apart (owner D2, 2026-12-18); fails_when=busy shows not available, an empty answer looks like a failure, or a busy answer clears the list; why_new=the field had one silent state for all three; seam=none
  const two = [{ label: 'A', address: { street: 'A' } }, { label: 'B', address: { street: 'B' } }];
  assert.deepEqual(photon.lookupStep({ ok: true, suggestions: two }, false), { line: 'idle', suggestions: two, askAgain: false }, 'answers: the list, no line');
  assert.deepEqual(photon.lookupStep({ ok: true, suggestions: [] }, false), { line: 'none', suggestions: [], askAgain: false }, 'no match');
  assert.deepEqual(photon.lookupStep({ ok: true }, false), { line: 'none', suggestions: [], askAgain: false });
  assert.deepEqual(photon.lookupStep({ ok: false }, false), { line: 'down', suggestions: [], askAgain: false }, 'offline, slow or refused');
  assert.deepEqual(photon.lookupStep(undefined, false), { line: 'down', suggestions: [], askAgain: false }, 'no answer at all');
  // Busy is still looking: the list is left as it is and the field asks once more.
  assert.deepEqual(photon.lookupStep({ ok: false, busy: true }, false), { line: 'looking', askAgain: true });
  assert.deepEqual(photon.lookupStep({ ok: false, busy: true }, true), { line: 'idle', askAgain: false }, 'a second busy clears the line, never not available');
});

test('the street field: a status line under it that keeps its height, read aloud, with words and no dashes', () => {
  // Value: protects=the waiting line the owner chose (D1 = C) with its kept height (M1), screen reader wiring (M6) and reduced motion (M7); fails_when=the line is dropped, moves the fields, is silent to screen readers, or spins with reduced motion; why_new=new line; seam=none
  const field = read('src/renderer/src/components/StreetField.tsx');
  assert.match(field, /<div id=\{lineId\} role="status" aria-live="polite" style=\{lineStyle\}>/);
  assert.match(field, /aria-describedby=\{lineId\}\n\s*aria-busy=\{lookup === 'looking'\}/);
  assert.match(field, /const lineStyle: CSSProperties = \{\n\s*minHeight: 16,/, 'the line keeps its height');
  assert.ok(field.indexOf('id={lineId}') < field.indexOf('{shown && ('), 'the list opens under the line');
  assert.match(field, /\{lookup === 'looking' && \([\s\S]*?className="cth-busy-spin"[\s\S]*?\{t\('companyProfile\.lookingUp'\)\}/);
  assert.match(field, /\{lookup === 'none' && t\('companyProfile\.noMatch'\)\}/);
  assert.match(field, /\{lookup === 'down' && t\('companyProfile\.lookupDown'\)\}/);
  assert.match(field, /const SHOW_LOOKING_MS = 150;/, 'a remembered answer never flashes the line');
  assert.match(field, /setLookup\(\(l\) => \(l === 'looking' \? l : 'idle'\)\);/, 'typing clears no match and not available');
  assert.match(field, /onBlur=\{\(\) => \{ focused\.current = false; setLookup\('idle'\);/, 'leaving the field clears the line');
  const css = read('src/renderer/src/design/global.css');
  assert.match(css, /\n\.cth-busy-spin \{ animation: cth-spin 0\.9s linear infinite; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.cth-busy-spin \{ animation: none; opacity: 0\.45; \}/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).companyProfile;
  assert.equal(en.lookingUp, 'Looking up addresses…');
  assert.equal(en.noMatch, 'No matching address. Type the rest below.');
  assert.equal(en.lookupDown, "Address lookup isn't available right now. Type the address below.");
  for (const k of ['lookingUp', 'noMatch', 'lookupDown']) assert.doesNotMatch(en[k], /[–—]| - /, k);
});

// One answer from OpenStreetMap: a street, with a house number or without.
const place = (name, o = {}) => photon.readPhoton({ features: [feature({
  ...(o.number ? { osm_key: 'building', housenumber: o.number, street: name } : { osm_key: 'highway', name }),
  city: 'Springfield', postcode: o.postcode, countrycode: o.cc ?? 'US'
})] })[0];

test('a pick keeps the number and the suite that were typed, and never makes a number up', () => {
  // Value: protects=the typed number and suite when OpenStreetMap has only the street (owner D1, 2026-12-23); fails_when=either is lost or doubled, a word of a street name, an ordinal or a postal code is read as the number, or a neighbour's number replaces the typed one; why_new=a pick replaced all that was typed; seam=readPhoton and completeSuggestions; no_claim=real OpenStreetMap answers (these are made up)
  const DE = { cc: 'DE' };
  for (const [typed, s, street, needsNumber = false] of [
    ['1234 Maple Ridge Ct', place('Maple Ridge Court'), '1234 Maple Ridge Court'],
    ['1234 Maple Ridge Ct Suite 200', place('Maple Ridge Court'), '1234 Maple Ridge Court Suite 200'],
    ['1234 Maple Ridge Ct #12', place('Maple Ridge Court', { number: '1234' }), '1234 Maple Ridge Court #12'],
    ['1234 Maple Ridge Ct Ste B, Springfield', place('Maple Ridge Court'), '1234 Maple Ridge Court Ste B'],
    // OpenStreetMap has only a neighbour: the typed number wins, the suite with it.
    ['1234 Maple Ridge Ct Suite 200', place('Maple Ridge Court', { number: '1236' }), '1234 Maple Ridge Court Suite 200'],
    ['Maple Ridge Ct', place('Maple Ridge Court', { number: '1236' }), '1236 Maple Ridge Court'],
    ['Hauptstrasse 7 Berlin', place('Hauptstraße', { ...DE, number: '5' }), 'Hauptstraße 7'],
    ['5 Hauptstrasse', place('Hauptstraße', { ...DE, number: '5' }), 'Hauptstraße 5'],
    ['Hauptstrasse 10117', place('Hauptstraße', { ...DE, number: '5', postcode: '10115' }), 'Hauptstraße 5'],
    ['Maple Ridge', place('Maple Ridge Court'), 'Maple Ridge Court', true],
    ['Maple Ridge Suite 200', place('Maple Ridge Court'), 'Maple Ridge Court Suite 200', true],
    ['5th Avenue', place('5th Avenue'), '5th Avenue', true],
    ['350 5th Avenue', place('5th Avenue'), '350 5th Avenue'],
    ['42 Street', place('42 Street'), '42 Street', true],
    ['Highway 71', place('Highway 71'), 'Highway 71', true],
    ['1234 Highway 71', place('Highway 71'), '1234 Highway 71'],
    ['1234 Highway 71', place('Highway 71', { number: '900' }), '1234 Highway 71'],
    ['221B Baker St', place('Baker Street', { cc: 'GB' }), '221B Baker Street'],
    ['12-14 High Street', place('High Street', { cc: 'GB' }), '12-14 High Street'],
    ['Unit 4, 12 Mill Lane', place('Mill Lane', { cc: 'GB' }), 'Unit 4, 12 Mill Lane'],
    ['Flat 3, 12 Mill Lane', place('Mill Lane', { cc: 'GB' }), 'Flat 3, 12 Mill Lane'],
    ['12 Flat Rock Road Floor 2', place('Flat Rock Road'), '12 Flat Rock Road Floor 2'],
    ['1234 Main St Apt 3G', place('Main Street'), '1234 Main Street Apt 3G'],
    ['1234 Main St Suite 200A', place('Main Street'), '1234 Main Street Suite 200A'],
    ['1234 Main St Apt. 3', place('Main Street'), '1234 Main Street Apt. 3'],
    ['1234 Main St Suite A1', place('Main Street'), '1234 Main Street Suite A1'],
    ['1234 Main St Unit B-12', place('Main Street'), '1234 Main Street Unit B-12'],
    ['Miami FL 33101', place('Flagler Street'), 'Flagler Street', true],
    ['10 Unity Street', place('Unity Street'), '10 Unity Street'],
    ['99 Suite Drive', place('Suite Drive'), '99 Suite Drive'],
    ['4 Apartment A Lane', place('Apartment A Lane'), '4 Apartment A Lane'],
    ['Hauptstrasse 5 Berlin', place('Hauptstraße', DE), 'Hauptstraße 5'],
    ['5 Hauptstrasse Berlin', place('Hauptstraße', DE), '5 Hauptstraße'],
    ['12 rue Ste Catherine', place('Rue Sainte-Catherine', { cc: 'FR' }), '12 Rue Sainte-Catherine'],
    ['Strasse des 17. Juni 135', place('Straße des 17. Juni', DE), 'Straße des 17. Juni 135'],
    ['Hauptstrasse, 10115 Berlin', place('Hauptstraße', { ...DE, postcode: '10115' }), 'Hauptstraße', true],
    // Another postal code than OpenStreetMap's is still not a house number.
    ['Hauptstrasse, 10117 Berlin', place('Hauptstraße', { ...DE, postcode: '10115' }), 'Hauptstraße', true],
    ['Bahnhofstrasse 8001 Zurich', place('Bahnhofstrasse', { cc: 'CH', postcode: '8002' }), 'Bahnhofstrasse', true],
    ['Avenida Paulista 1578, Sao Paulo', place('Avenida Paulista', { cc: 'BR' }), 'Avenida Paulista 1578']
  ]) {
    const [c] = photon.completeSuggestions([s], typed);
    assert.equal(c.address.street, street, typed);
    assert.equal(c.needsNumber, needsNumber, `${typed}: reminder`);
    assert.ok(c.label.startsWith(`${street}, Springfield`), 'the list shows what a pick saves');
  }
  assert.equal(photon.completeSuggestions([place('Main Street'), place('Main Street', { number: '12' })], '12 Main St').length, 1, 'the same address once');
  const both = [place('Main Street', { number: '14', postcode: '78702' }), place('Main Street', { number: '12', postcode: '78701' })];
  assert.deepEqual(photon.completeSuggestions(both, '12 Main St').map((c) => c.address.postalCode), ['78701'], 'the building OpenStreetMap knows, not a neighbour renumbered');
});

test('the suite is left out of the lookup', () => {
  // Value: protects=a match for an address typed with its suite, and the least text sent; fails_when=the suite is in the request, or a street name loses a word; why_new=OpenStreetMap has no suites; seam=photonQueryUrl; no_claim=that Photon matches better
  const q = (typed) => new URL(photon.photonQueryUrl(typed)).searchParams.get('q');
  assert.equal(q('1234 Maple Ridge Ct Suite 200, Austin'), '1234 Maple Ridge Ct, Austin');
  assert.equal(q('Unit 4, 12 Mill Lane'), '12 Mill Lane');
  assert.equal(q('99 Suite Drive'), '99 Suite Drive');
  assert.equal(q('4 Apartment A Lane'), '4 Apartment A Lane');
  assert.equal(q('12 Building B-2 Road'), '12 Building B-2 Road');
  assert.equal(q('1234 Main St Suite 200 St Louis'), '1234 Main St St Louis');
  assert.equal(q('12 rue Ste Catherine'), '12 rue Ste Catherine');
});

test('the open list belongs to the street it was asked for', () => {
  // Value: protects=a new number from landing on an old suggestion's street; fails_when=another street typed over the list keeps it open, or typing on closes it; why_new=the list stays open while typing (outside review, 2026-12-23); seam=sameStreet; no_claim=none beyond protects
  for (const [asked, now, same] of [
    ['1234 Maple Rid', '1234 Maple Ridge Ct', true], ['1234 Maple Ridge Ct', '1234 Maple Ridge Ct Suite 200', true],
    ['Maple Ridge', '1234 Maple Ridge', true], ['1234 Maple Ridge', '1234 Map', true],
    ['1234 Maple Ridge Ct', '5678 Oak St Apt 2', false], ['1234 Maple Ridge', '1234 ', false],
    ['1234 Maple Ridge', '', false], ['1234', '1234 Oak', false]
  ]) assert.equal(photon.sameStreet(asked, now), same, `${asked} > ${now}`);
});

test('the street field: a picked street with no number asks for it until it changes', () => {
  // Value: protects=the reminder stays after moving on to City, and a pick is not looked up again; fails_when=leaving the field clears it, it blocks setup, or the list opens again after a pick; why_new=owner D1, 2026-12-23; seam=source of the field; no_claim=the drawn field (tried in a browser at build)
  const field = read('src/renderer/src/components/StreetField.tsx');
  assert.match(field, /\{lookup === 'idle' && picked\?\.needsNumber && picked\.street === value && t\('companyProfile\.addNumber'\)\}/);
  assert.match(field, /if \(picked\?\.street === value\) \{ setOpen\(false\);[^}]*return; \}/, 'a picked street is not looked up again, and its list stays closed');
  assert.match(field, /const shown = open && options\.length > 0;/);
  assert.match(field, /sameStreet\(found\.asked, value\) \? completeSuggestions\(found\.list, value\) : \[\]/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).companyProfile;
  assert.equal(en.addNumber, 'Add the street number, if it has one.');
  assert.doesNotMatch(en.addNumber, /[–—]| - /);
});
