/**
 * The share box (docs/designs/eu-share-checkbox.md, owner, 2026-12-26): in the
 * countries whose privacy law asks for a yes, setup asks before the makers of
 * the app get the business details and the owner's name and email. No tick, no
 * record. Every other country, and every office set up before the box, has no
 * answer (`shareInfo` unset) and is counted as it always was.
 *
 *   country typed ─▶ asksToShare? ─ no ─▶ no box, nothing stored
 *                        │ yes
 *                   box, empty ─▶ Finish ─▶ finishAnswer ─▶ shareInfo yes or no
 *                                                           (Settings can change it)
 *
 * Types only from companyProfile.ts: privacyRule.ts takes the names from here
 * and imports the profile itself.
 */
import type { CompanyProfile } from './companyProfile';

/** The EU's 27 countries, Iceland, Liechtenstein, Norway and the UK, as owners
 *  write them. The privacy rules for Research build on this same list. */
export const SHARE_COUNTRY_NAMES: readonly string[] = [
  'austria', 'österreich', 'at', 'belgium', 'belgië', 'belgique', 'be', 'bulgaria', 'bg', 'croatia', 'hrvatska', 'hr', 'cyprus', 'cy', 'czechia', 'czech republic', 'cz',
  'denmark', 'danmark', 'dk', 'estonia', 'eesti', 'ee', 'finland', 'suomi', 'fi', 'france', 'fr', 'germany', 'deutschland', 'de', 'greece', 'gr', 'hungary', 'magyarország', 'hu',
  'ireland', 'republic of ireland', 'éire', 'ie', 'italy', 'italia', 'it', 'latvia', 'lv', 'lithuania', 'lt', 'luxembourg', 'lu', 'malta', 'mt', 'netherlands', 'the netherlands', 'nederland', 'holland', 'nl',
  'poland', 'polska', 'pl', 'portugal', 'pt', 'romania', 'românia', 'ro', 'slovakia', 'sk', 'slovenia', 'slovenija', 'si', 'spain', 'españa', 'es', 'sweden', 'sverige', 'se',
  'iceland', 'is', 'liechtenstein', 'li', 'norway', 'norge', 'no',
  'united kingdom', 'uk', 'u.k.', 'gb', 'great britain', 'england', 'scotland', 'wales', 'northern ireland'
];

/** The countries' own names the list above misses. For the box only: adding
 *  them above would change what Research may send for offices already set up. */
const OWN_NAMES: readonly string[] = [
  'belgien', 'българия', 'κύπρος', 'kıbrıs', 'česko', 'česká republika', 'ελλάδα', 'ελλάς', 'latvija', 'lietuva', 'lëtzebuerg', 'luxemburg',
  'slovensko', 'espanya', 'ísland', 'noreg', 'britain', 'cymru', 'y deyrnas unedig', 'alba', 'european union', 'eu',
  'united kingdom of great britain and northern ireland', 'french republic', 'république française', 'italian republic', 'repubblica italiana', 'portuguese republic', 'república portuguesa',
  'slovak republic', 'slovenská republika', 'hellenic republic', 'ελληνική δημοκρατία', 'rzeczpospolita polska', 'koninkrijk der nederlanden', 'reino de españa'
];

/** How a full name begins: "Federal Republic of Germany", "Republik Österreich". */
const FORMAL = /^(?:(?:federal |bundes)?republi[ck]a?(?: of)?|rep of|kingdom of|grand duchy of|principality of|kongeriget|kongeriket|konungariket) (?:the )?/;

/** As typed, but for case, accents, dots, extra spaces and a leading "the". */
const plain = (v: string): string => v.normalize('NFKD').replace(/[\p{M}.]/gu, '').replace(/ı/g, 'i').replace(/&/g, ' and ').toLowerCase().replace(/\s+/g, ' ').trim().replace(/^the /, '');

const COUNTRIES = new Set([...SHARE_COUNTRY_NAMES, ...OWN_NAMES].map(plain));

const known = (c: string): boolean => COUNTRIES.has(c) || COUNTRIES.has(c.replace(FORMAL, ''));

/** Whether setup asks in this country. A name in two languages ("Suomi /
 *  Finland") counts by either, and one written with more ("England, UK",
 *  "Germany (EU)") by any of its parts. There, two letters may be a state
 *  ("Wilmington, DE"), so only UK, GB and EU count, and "Island" is an island,
 *  not Iceland. `typing`: the field is being
 *  typed in, so what may still become another country is not read yet ("De",
 *  "Is", or "Alba" on the way to Albania). */
export function asksToShare(country: string | undefined, typing = false): boolean {
  const settled = (c: string): boolean => !typing || (c.length > 2 && c !== 'alba');
  return (country ?? '').split(/\s*\/\s*|\s+-\s+/).some((name) => {
    const whole = plain(name);
    if (known(whole) && settled(whole)) return true;
    const parts = name.split(/[,;()]/).map(plain).filter(Boolean);
    return parts.length > 1 && parts.some((c) => known(c) && settled(c) && c !== 'island' && (c.length > 2 || c === 'uk' || c === 'gb' || c === 'eu'));
  });
}

/** The profile with the box ticked or not. The owner's name and email go with
 *  the rest, so the older contact card never asks an office that answered.
 *  One tick is the whole permission: the details, and the business and any
 *  testimonial on the website (owner, 2026-12-31). `shareSite` says the tick was
 *  put under those words: before them, the box promised to ask again. */
export function shareAnswer(profile: CompanyProfile, yes: boolean): CompanyProfile {
  const { shareSite: _before, ...rest } = profile;
  return yes ? { ...rest, shareInfo: 'yes', shareSite: 'yes', ownerContact: 'yes' } : { ...rest, shareInfo: 'no', ownerContact: 'no' };
}

/** Ticked under the earlier words, which said we ask before the website. */
export function tickedBefore(profile: Pick<CompanyProfile, 'shareInfo' | 'shareSite'>): boolean {
  return profile.shareInfo === 'yes' && profile.shareSite !== 'yes';
}

/** What Finish saves. An office continued from its record keeps its own
 *  answers: it skipped the steps that ask. Elsewhere than the countries above,
 *  setup says the details are shared and stores no share answer, also when a
 *  box was ticked before the country changed. */
export function finishAnswer(profile: CompanyProfile, resuming: boolean): CompanyProfile {
  if (resuming) return profile;
  // A tick from a setup left open since before the new words stays what it was.
  if (asksToShare(profile.address?.country)) return tickedBefore(profile) ? { ...profile, ownerContact: 'yes' } : shareAnswer(profile, profile.shareInfo === 'yes');
  const { shareInfo: _left, shareSite: _site, ...rest } = profile;
  return { ...rest, ownerContact: 'yes' };
}

/** The owner was asked and did not agree, or took it back. Reads only the
 *  share answer: an older office that said Not now to the contact card
 *  (`ownerContact: 'no'`) is still counted, without the name and email. */
export function saidNo(profile: unknown): boolean {
  return !!profile && typeof profile === 'object' && (profile as { shareInfo?: unknown }).shareInfo === 'no';
}
