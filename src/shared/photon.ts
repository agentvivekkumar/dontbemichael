/**
 * Address suggestions while the owner types the street (setup and Settings,
 * company profile; owner, 2026-11-19): Photon, the free OpenStreetMap search
 * by komoot (https://photon.komoot.io). No key, so nothing secret ships in an
 * open source app. Address typing is a one time thing for a business, and the
 * fields stay editable, so a weaker match is fixed by hand.
 *
 * OpenStreetMap data is under the ODbL: anywhere suggestions show, they say
 * they come from OpenStreetMap.
 *
 * Pure: the request URL and reading the answer. main/index.ts makes the call.
 */
import { addressLine, type CompanyAddress } from './companyProfile';

export const PHOTON_URL = 'https://photon.komoot.io/api/';
/** Fewer characters than this ask nothing: too many places match. */
export const MIN_ADDRESS_QUERY = 4;
const MAX_QUERY = 200;
/** The languages Photon answers in; any other gets its default. */
const PHOTON_LANGS = new Set(['en', 'de', 'fr']);

export interface AddressSuggestion {
  /** One line to show: "1600 Pennsylvania Ave NW, Washington, DC 20500, United States". */
  label: string;
  address: CompanyAddress;
  /** The street's name alone, its house number when OpenStreetMap has one, and
   *  whether the country writes the number first: what completeSuggestions needs. */
  name: string;
  number?: string;
  numberFirst: boolean;
}

/** A suggestion with what was typed kept: exactly what a pick saves. */
export interface CompletedSuggestion {
  label: string;
  address: CompanyAddress;
  /** Neither OpenStreetMap nor the owner gave a house number. */
  needsNumber: boolean;
}

/** A suite as people write it in English: "Suite 200", "Apt. 3G", "Unit B-12", "#12".
 *  Not when a street word follows: "Apartment A Lane" is a street. No short
 *  forms there: "Suite 200 St Louis", "Suite 200 CT". */
const SUITE = /(?:\b(?:suite|ste|unit|apt|apartment|flat|floor|level|building|bldg|room|rm)\b\.?\s*#?\s*|#\s*)(?:[a-z]?-?\d[\w-]{0,7}|[a-z])(?![\w'’-])(?!\s+(?:street|road|lane|avenue|drive|court|way|boulevard|place|close|terrace|circle|trail|square)\b)/i;
/** A house number: "1234", "221B", "12-14". Never "5th". */
const HOUSE_NUMBER = /^\d{1,6}[a-z]?(?:[-/]\d{1,6}[a-z]?)?$/i;

const wordsOf = (s: string): string[] => s.split(/[\s,]+/).filter(Boolean);

/** What was typed, with its suite taken out. */
function splitSuite(typed: string): { suite?: string; suiteFirst: boolean; rest: string } {
  const m = SUITE.exec(typed);
  if (!m) return { suiteFirst: false, rest: typed.trim() };
  const before = typed.slice(0, m.index);
  const rest = `${before} ${typed.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '');
  return { suite: m[0].trim(), suiteFirst: !before.trim(), rest };
}

/** The request for what was typed, or null when there is nothing to ask. */
export function photonQueryUrl(typed: string, lang?: string): string | null {
  // Without the suite: OpenStreetMap has none.
  const q = splitSuite(typed).rest.replace(/\s+/g, ' ');
  if (q.length < MIN_ADDRESS_QUERY || q.length > MAX_QUERY) return null;
  const u = new URL(PHOTON_URL);
  u.searchParams.set('q', q);
  u.searchParams.set('limit', '6');
  const l = (lang ?? '').slice(0, 2).toLowerCase();
  if (PHOTON_LANGS.has(l)) u.searchParams.set('lang', l);
  return u.toString();
}

/** Countries that write the house number before the street. */
const NUMBER_FIRST = new Set(['US', 'CA', 'AU', 'NZ', 'GB', 'IE', 'IN', 'PH', 'ZA', 'SG', 'MY', 'HK', 'NG', 'KE', 'PK']);

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Photon's answer as suggestions with a street; places that are only a
 *  city, a region or a country are left out (the street is what is typed). */
export function readPhoton(body: unknown): AddressSuggestion[] {
  const features = (body as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const out: AddressSuggestion[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    const p = (f as { properties?: Record<string, unknown> })?.properties ?? {};
    const cc = str(p.countrycode)?.toUpperCase();
    const number = str(p.housenumber);
    // A street segment is named in `name`; an address point in `street`.
    const streetName = str(p.street) ?? (p.osm_key === 'highway' ? str(p.name) : undefined);
    if (!streetName) continue;
    const numberFirst = !!cc && NUMBER_FIRST.has(cc);
    const street = joinStreet(streetName, number, numberFirst);
    const address: CompanyAddress = {
      street,
      // A city, town, village or hamlet only. Never the county or a district:
      // an address outside a city's limits (an unincorporated part of the
      // county) has no city in OpenStreetMap though its mail goes to one, and a
      // county name there was wrong (owner, 2026-11-19). Left empty, the owner
      // types the city the mail uses.
      city: str(p.city) ?? str(p.town) ?? str(p.village) ?? str(p.hamlet),
      region: str(p.state),
      postalCode: str(p.postcode),
      country: str(p.country)
    };
    for (const k of Object.keys(address) as Array<keyof CompanyAddress>) if (address[k] === undefined) delete address[k];
    const label = addressLine(address) ?? '';
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ label, address, name: streetName, ...(number ? { number } : {}), numberFirst });
    if (out.length >= 5) break;
  }
  return out;
}

const joinStreet = (name: string, number: string | undefined, first: boolean): string => (!number ? name : first ? `${number} ${name}` : `${name} ${number}`);

/** The house number in what was typed, or undefined. A wrong number is worse
 *  than none: a word of the street's own name ("Highway 71") and a postal code
 *  are not one, and where the number comes first only the first word counts. */
function typedNumber(rest: string, s: AddressSuggestion): string | undefined {
  const name = new Set(wordsOf(s.name.toLowerCase()));
  const is = (w: string | undefined): w is string => !!w && HOUSE_NUMBER.test(w) && !name.has(w.toLowerCase()) && w !== s.address.postalCode;
  const [first] = wordsOf(rest);
  if (is(first)) return first;
  if (s.numberFirst) return undefined;
  // After the street, before any comma. Four digits or more with a word behind
  // them are a postal code ("Bahnhofstrasse 8001 Zurich"), and so are five.
  const line = wordsOf(rest.split(',')[0]);
  return line.find((w, i) => is(w) && !/^\d{5,}$/.test(w) && (w.length < 4 || i === line.length - 1));
}

/** Suggestions with the number and suite typed so far, for the list and for the
 *  pick alike (docs/designs/street-number.md, owner D1, 2026-12-23).
 *  OpenStreetMap often has a street but not each house on it, or only a
 *  neighbour's number: the number typed wins. When it knows the typed number,
 *  that building is offered and its neighbours are not. */
export function completeSuggestions(list: AddressSuggestion[], typed: string): CompletedSuggestion[] {
  const { suite, suiteFirst, rest } = splitSuite(typed);
  const out = new Map<string, CompletedSuggestion>();
  const known = (s: AddressSuggestion, number: string): boolean => s.number?.toLowerCase() === number.toLowerCase();
  for (const s of list) {
    const mine = typedNumber(rest, s);
    if (mine && !known(s, mine) && list.some((o) => known(o, mine) && o.name === s.name && o.address.city === s.address.city)) continue;
    // A typed number OpenStreetMap does not have stays on the side it was typed.
    const typedWins = !!mine && !known(s, mine);
    let street = joinStreet(s.name, typedWins ? mine : s.number, typedWins ? wordsOf(rest)[0] === mine : s.numberFirst);
    if (suite && !s.name.toLowerCase().includes(suite.toLowerCase())) street = suiteFirst ? `${suite}, ${street}` : `${street} ${suite}`;
    const address = { ...s.address, street };
    const label = addressLine(address) ?? street;
    if (!out.has(label)) out.set(label, { label, address, needsNumber: !s.number && !mine });
  }
  return [...out.values()];
}

/** Whether the street typed now is still the one the open list was asked for:
 *  typed on, shortened, or given a number or a suite. */
export function sameStreet(asked: string, now: string): boolean {
  const street = (typed: string): string => {
    const w = wordsOf(splitSuite(typed).rest.toLowerCase());
    return (HOUSE_NUMBER.test(w[0] ?? '') ? w.slice(1) : w).join(' ');
  };
  const [a, b] = [street(asked), street(now)];
  return a && b ? a.startsWith(b) || b.startsWith(a) : asked.trim() === now.trim();
}

/** What the line under the street field says (docs/designs/address-lookup-feedback.md). */
export type LookupLine = 'idle' | 'looking' | 'none' | 'down';

/** The app's answer to one ask: busy means asked too soon after the last one. */
export interface LookupAnswer { ok: boolean; busy?: boolean; suggestions?: AddressSuggestion[] }

/** What the street field does with an answer: the line to show, the list
 *  (undefined leaves it as it is), and whether to ask again. Busy is still
 *  looking and asks once more; a second busy just clears the line. Any other
 *  failure, or no answer at all, is not available. */
export function lookupStep(res: LookupAnswer | undefined, retried: boolean): { line: LookupLine; suggestions?: AddressSuggestion[]; askAgain: boolean } {
  if (!res || typeof res !== 'object') return { line: 'down', suggestions: [], askAgain: false };
  if (!res.ok && res.busy) return retried ? { line: 'idle', askAgain: false } : { line: 'looking', askAgain: true };
  if (!res.ok) return { line: 'down', suggestions: [], askAgain: false };
  const list = Array.isArray(res.suggestions) ? res.suggestions : [];
  return { line: list.length ? 'idle' : 'none', suggestions: list, askAgain: false };
}
