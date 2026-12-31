/**
 * Places the app is not offered in: those under full US sanctions (owner,
 * 2026-12-30). The one list to change is NOT_SERVED below; every check in the
 * app reads it through placeVerdict.
 *
 * Only the address the owner types is read: no internet address, nothing sent
 * anywhere (owner, 2026-12-30, option A).
 *
 *   country is one of the places ─────────────────────────────▶ not-served
 *   country is Ukraine or Russia?
 *     region or city names Crimea, or the so-called DNR or LNR ▶ not-served
 *     region or city names Donetsk or Luhansk:
 *       held area: yes ▶ not-served   no ▶ served   unanswered ▶ ask-held-area
 *     Ukraine with no region ─────────────────────────────────▶ ask-region
 *   anything else ────────────────────────────────────────────▶ served
 *
 * The city is read only when the country is Ukraine or Russia, so "Havana,
 * Illinois, United States" is served. An office with no country is served: it
 * can't be told apart.
 */

export type PlaceVerdict = 'served' | 'not-served' | 'ask-held-area' | 'ask-region';

export interface PlaceAddress { city?: string; region?: string; country?: string }

/** The places, as owners write them: English, the place's own languages and
 *  codes. Two letter codes count only as the whole country field. Change this
 *  list, and only this list, when the places change. */
export const NOT_SERVED = {
  /** Countries under full sanctions, as a whole. */
  countries: [
    // Cuba
    'cuba', 'cu', 'republic of cuba', 'república de cuba',
    // Iran
    'iran', 'ir', 'islamic republic of iran', 'iran (islamic republic of)', 'iran, islamic republic of', 'persia', 'ایران', 'جمهوری اسلامی ایران',
    // North Korea
    'north korea', 'kp', 'dprk', 'd.p.r.k.', "democratic people's republic of korea", "korea, democratic people's republic of",
    "korea (democratic people's republic of)", 'korea, north', '조선', '조선민주주의인민공화국', '북한', '북조선'
  ],
  /** Crimea, as a region, a city or a country typed in its own right. */
  crimea: [
    'crimea', 'krym', 'krim', 'qirim', 'qırım', 'republic of crimea', 'autonomous republic of crimea', 'crimean peninsula',
    'крим', 'крым', 'автономна республіка крим', 'автономная республика крым', 'республика крым', 'республіка крим', 'кримський півострів', 'крымский полуостров',
    'sevastopol', 'sebastopol', 'севастополь', 'simferopol', 'сімферополь', 'симферополь', 'kerch', 'керч', 'керчь',
    'yalta', 'ялта', 'yevpatoria', 'evpatoria', 'yevpatoriya', 'євпаторія', 'евпатория', 'feodosia', 'feodosiya', 'феодосія', 'феодосия'
  ],
  /** The so-called Donetsk and Luhansk People's Republics, named as such. */
  heldAreas: [
    'dnr', 'lnr', 'dpr', 'lpr', "donetsk people's republic", "luhansk people's republic", "lugansk people's republic",
    'днр', 'лнр', 'донецкая народная республика', 'луганская народная республика', 'донецька народна республіка', 'луганська народна республіка'
  ],
  /** The Donetsk and Luhansk provinces and their main cities. Only part of each
   *  is under sanctions, so these ask the held area question. */
  provinces: [
    'donetsk', 'donetska', 'donetskaya', 'donbas', 'donbass', 'донецьк', 'донецька', 'донецк', 'донецкая', 'донбас', 'донбасс',
    'luhansk', 'luhanska', 'lugansk', 'luganskaya', 'луганськ', 'луганська', 'луганск', 'луганская'
  ]
} as const;

/** Countries whose regions are read. */
const HOSTS = {
  ukraine: ['ukraine', 'ua', 'україна', 'украина', 'ukraina', 'ukrayina'],
  russia: ['russia', 'ru', 'russian federation', 'россия', 'российская федерация', 'росія', 'російська федерація']
};

/** Words around a region's name that don't change which region it is. */
const REGION_WORDS = new Set(['oblast', "oblast'", 'region', 'province', 'area', 'county', 'область', 'обл', 'обл.', 'регион', 'регіон', 'край']);

/** As typed, but for case, accents, curly quotes, dots at the end, extra
 *  spaces and a leading "the". Cyrillic keeps its letters (й stays й). */
export function plainPlace(v: string): string {
  return v.normalize('NFC').toLowerCase()
    .replace(/[\u2018\u2019\u02bc`´]/g, "'")
    .replace(/\s+/g, ' ').trim()
    .replace(/^the /, '').replace(/\.$/, '')
    .normalize('NFD').replace(/(?<=[a-z])[\u0300-\u036f]/g, '').normalize('NFC');
}

const set = (names: readonly string[]) => new Set(names.map(plainPlace));
const COUNTRIES = set(NOT_SERVED.countries);
const CRIMEA = set(NOT_SERVED.crimea);
const HELD = set(NOT_SERVED.heldAreas);
const PROVINCES = set(NOT_SERVED.provinces);
const UKRAINE = set(HOSTS.ukraine);
const RUSSIA = set(HOSTS.russia);

/** A field's names: the whole of it, each part split on / , ; ( ) and " - ",
 *  and each part without words like "oblast". Two letter parts only as the
 *  whole field, so "Wilmington, DE" never reads as a code. */
function names(field: string | undefined): string[] {
  const whole = plainPlace(field ?? '');
  if (!whole) return [];
  const parts = whole.split(/\s*[\/,;()]\s*|\s+-\s+/).map((p) => p.trim()).filter((p) => p.length > 2);
  const bare = parts.map((p) => p.split(' ').filter((w) => !REGION_WORDS.has(w)).join(' ')).filter(Boolean);
  return [...new Set([whole, ...parts, ...bare])];
}

const any = (field: string | undefined, list: Set<string>): boolean => names(field).some((n) => list.has(n));

/** Whether this address may use the app. `heldArea` is the owner's answer to
 *  "Is the business in the part run by the so-called People's Republic?". */
export function placeVerdict(address: PlaceAddress | undefined, heldArea?: 'yes' | 'no'): PlaceVerdict {
  const a = address ?? {};
  if (any(a.country, COUNTRIES) || any(a.country, CRIMEA) || any(a.country, HELD)) return 'not-served';
  const ukraine = any(a.country, UKRAINE);
  if (!ukraine && !any(a.country, RUSSIA)) return 'served';
  for (const f of [a.region, a.city]) if (any(f, CRIMEA) || any(f, HELD)) return 'not-served';
  if (any(a.region, PROVINCES) || any(a.city, PROVINCES)) {
    return heldArea === 'yes' ? 'not-served' : heldArea === 'no' ? 'served' : 'ask-held-area';
  }
  if (ukraine && !plainPlace(a.region ?? '')) return 'ask-region';
  return 'served';
}

/** The same while the country is still being typed: two letters are no code yet,
 *  so the note never flashes on the way from "Ir" to "Ireland". */
export function typedVerdict(address: PlaceAddress | undefined, heldArea: 'yes' | 'no' | undefined, typing: boolean): PlaceVerdict {
  return typing && (address?.country ?? '').trim().length <= 2 ? 'served' : placeVerdict(address, heldArea);
}

/** Whether the held area question applies to this address at all: an answer
 *  is kept only while it does. */
export function asksHeldArea(address: PlaceAddress | undefined): boolean {
  return placeVerdict(address) === 'ask-held-area';
}
