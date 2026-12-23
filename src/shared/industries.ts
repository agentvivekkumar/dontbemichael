/**
 * Standard industry names (docs/designs/standard-industry-names.md, owner
 * 2026-12-23), so the weekly count can group offices and the team reads one
 * plain name. The owner picks one; their own words stay beside it.
 *
 * `officeIndustry` is the one answer to "what is this office's industry". The
 * count, the team's profile, Michael, the privacy check and the case study all
 * read it, so what Other or a tile means is decided here only:
 *
 *   plain tile (3)            id of the tile   the tile's name        picked
 *   asked tile, a named pick  the pick         the picked name        picked
 *   asked tile, Other         other            the tile's name, if any  picked
 *   nothing picked, or a      none             the words, else the    not picked
 *   tile the app doesn't know                  tile's name
 */
import type { CompanyProfile } from './companyProfile';

export interface Industry {
  /** Stored and counted: never changed and never used again for another trade. */
  id: string;
  /** Agent text is English (DESIGN.md 7.11); the screens use en.json, and a
   *  test keeps the two the same. Names may be reworded. */
  name: string;
  /** US census sectors (NAICS), to compare counts with public figures. */
  naics: string;
  /** The Office Pack made for this trade. */
  team?: string;
}

export const OTHER_INDUSTRY = 'other';

export const INDUSTRIES = [
  { id: 'accounting-tax', name: 'Accounting and tax', naics: '54', team: 'pro-services' },
  { id: 'real-estate', name: 'Real estate', naics: '53', team: 'pro-services' },
  { id: 'insurance', name: 'Insurance', naics: '52', team: 'pro-services' },
  { id: 'software-it', name: 'Software and IT', naics: '51, 54', team: 'saas-consulting' },
  { id: 'marketing-design', name: 'Marketing and design', naics: '54', team: 'saas-consulting' },
  { id: 'business-consulting', name: 'Business consulting', naics: '54', team: 'saas-consulting' },
  { id: 'food', name: 'Restaurant and food', naics: '72', team: 'restaurant-food' },
  { id: 'retail', name: 'Retail and online store', naics: '44, 45', team: 'retail-shop' },
  { id: 'home-services', name: 'Home repair and cleaning', naics: '23, 56', team: 'home-services' },
  { id: 'legal', name: 'Legal', naics: '54' },
  { id: 'finance', name: 'Banking and finance', naics: '52' },
  { id: 'staffing-hr', name: 'Staffing and HR', naics: '56' },
  { id: 'health', name: 'Health and medical', naics: '62' },
  { id: 'beauty-fitness', name: 'Beauty and fitness', naics: '71, 81' },
  { id: 'education', name: 'Education and training', naics: '61' },
  { id: 'nonprofit', name: 'Nonprofit and community', naics: '81' },
  { id: 'media-publishing', name: 'Media, music and publishing', naics: '51, 71' },
  { id: 'travel-events', name: 'Travel, hotels and events', naics: '56, 72' },
  { id: 'construction', name: 'Construction and engineering', naics: '23, 54' },
  { id: 'manufacturing', name: 'Manufacturing and industrial', naics: '31 to 33' },
  { id: 'wholesale-trade', name: 'Wholesale, import and export', naics: '42' },
  { id: 'transport', name: 'Transport and delivery', naics: '48, 49' },
  { id: 'telecom-utilities', name: 'Telecom, energy and utilities', naics: '22, 51' },
  { id: 'agriculture', name: 'Farming and agriculture', naics: '11' },
  { id: 'automotive', name: 'Vehicle sales and repair', naics: '44, 81' },
  { id: 'research-data', name: 'Research and data', naics: '54' },
  { id: OTHER_INDUSTRY, name: 'Other', naics: '' }
] as const satisfies readonly Industry[];

export type IndustryId = typeof INDUSTRIES[number]['id'];

const LIST: readonly Industry[] = INDUSTRIES;

/** A stored id, or nothing when it isn't on the list (the config is unvalidated JSON). */
export function industryId(v: unknown): IndustryId | undefined {
  return LIST.find((i) => i.id === v)?.id as IndustryId | undefined;
}

/** Tiles that already say the trade, so the owner isn't asked. */
const PLAIN_TILES: Record<string, IndustryId> = {
  'restaurant-food': 'food', 'retail-shop': 'retail', 'home-services': 'home-services'
};

/** Tiles that cover several trades. */
const BROAD_TILES = ['saas-consulting', 'pro-services'];

/** "Something else" stores no type; the core pack is the same choice. */
const somethingElse = (businessType: string | undefined): boolean => !businessType || businessType === 'core';

/** What setup and Settings ask for: the pick and the owner's words, the pick
 *  only, or nothing. A tile the app doesn't know (a community pack) isn't asked. */
export type IndustryAsk = 'pick and words' | 'pick' | 'nothing';

export function asksIndustry(businessType: string | undefined): IndustryAsk {
  if (somethingElse(businessType)) return 'pick and words';
  return BROAD_TILES.includes(businessType!) ? 'pick' : 'nothing';
}

/** The list as one tile shows it: the trades its team is made for come first. */
export function industriesFor(businessType: string | undefined): readonly Industry[] {
  if (asksIndustry(businessType) !== 'pick') return LIST;
  return [...LIST.filter((i) => i.team === businessType), ...LIST.filter((i) => i.team !== businessType)];
}

/** The business type whose team fits this trade, to offer under "Something else". */
export function teamFor(id: string | undefined): string | undefined {
  return LIST.find((i) => i.id === id)?.team;
}

export interface OfficeIndustry {
  /** What the count sends; absent when nobody picked. */
  id?: IndustryId;
  /** What to call the trade; absent when nothing fits to say. */
  label?: string;
  /** The owner's own words. */
  words?: string;
  /** A trade is known: the words are then a description, never the trade. */
  picked: boolean;
}

export function officeIndustry(businessType: string | undefined, tileName: string | undefined, profile: CompanyProfile): OfficeIndustry {
  const words = profile.industry;
  const tile = businessType === 'core' ? undefined : tileName;
  const plain = businessType ? PLAIN_TILES[businessType] : undefined;
  if (plain) return { id: plain, label: tile, words, picked: true };
  const id = asksIndustry(businessType) === 'nothing' ? undefined : industryId(profile.industryGroup);
  if (id) return { id, label: id === OTHER_INDUSTRY ? tile : LIST.find((i) => i.id === id)!.name, words, picked: true };
  return { label: words ?? tile, words, picked: false };
}

/** Whether Needs you asks an office that was set up before the list existed.
 *  Once: a pick or Not now ends it. */
export function industryCardDue(cfg: { onboardingComplete?: boolean; businessType?: string; companyProfile?: CompanyProfile }): boolean {
  const p = cfg.companyProfile;
  return !!cfg.onboardingComplete && asksIndustry(cfg.businessType) !== 'nothing' && !industryId(p?.industryGroup) && !p?.industryAsked;
}
