/**
 * Which businesses run the office (docs/designs/which-businesses-run-the-office.md).
 *
 * Once a week while the app runs, each office tells the developer's PostHog
 * project its business name, website, city, state, country, kind of business,
 * industry (one of the standard names, owner 2026-12-23) and what it does in the
 * owner's words when no kind fitted (owner, 2026-12-21), and the owner's name and
 * public email once they were told so (owner, 2026-12-23). Every office is
 * counted (D1, D2), with one choice: where setup shows the share box
 * (shareInfo.ts, owner, 2026-12-26), an office whose owner did not tick it sends
 * no record, only that one more office in Europe runs. This module holds the
 * rules only: what one office's record is, its id, the week, and whether a send
 * is due. The sender (src/main/officeCount.ts) does the reading, the timing and
 * the request.
 *
 *   config ─▶ said no? ─ yes ─▶ anonymousEvent(key, a new id, week, since) ─▶ POST
 *                │ no
 *             countRecord (name required) ─▶ fingerprint ─▶ isDue(state, fp, week)
 *                                                              │ yes
 *                                    countEvent(key, id, record, week) ─▶ POST
 */
import { createHash } from 'node:crypto';
import { CONTACT_EMAIL } from './appName';
import { cleanCompanyProfile } from './companyProfile';
import { officeIndustry, type IndustryId } from './industries';
import { saidNo } from './shareInfo';

/** PostHog US cloud. A constant, never a build value, so no build can send
 *  these records anywhere else (outside voice 12). */
export const COUNT_HOST = 'https://us.i.posthog.com';
export const COUNT_URL = `${COUNT_HOST}/i/v0/e/`;
/** Where an owner writes to have their business removed (D8). */
export const COUNT_REMOVAL_EMAIL = CONTACT_EMAIL;
export const COUNT_EVENT = 'office_running';
/** An office that said no to the share box: a name of its own, so nothing that
 *  watches for a business (the new customer email) ever sees one. */
export const ANONYMOUS_EVENT = 'office_running_anonymous';

/** A PostHog project key: public by design and able only to add events. A
 *  personal key (phx_) could read the whole list, so the build refuses
 *  anything else (spec review round 2). */
/** A PostHog project key: phc_ and at least 16 more characters, so a cut or
 *  half pasted key fails the build instead of every send. */
export const COUNT_KEY_PATTERN = /^phc_[A-Za-z0-9._-]{16,}$/;

const NAME_MAX = 120;
const PLACE_MAX = 80;
const INDUSTRY_MAX = 80;
const WEBSITE_MAX = 200;
const EMAIL_MAX = 200;

/** The kinds setup offers, as the packs store them (resources/packs/*.json). */
export const KINDS = ['restaurant-food', 'retail-shop', 'pro-services', 'home-services', 'saas-consulting'] as const;
export type CountKind = (typeof KINDS)[number] | 'other' | 'unknown';

export interface CountRecord {
  name: string;
  city: string;
  region: string;
  country: string;
  kind: CountKind;
  /** The standard industry (industries.ts): the owner's pick, or the one a
   *  plain tile says; '' when nobody picked. */
  industryGroup: IndustryId | '';
  /** What the business does in the owner's words (company profile), '' when
   *  none: setup asks for it when no kind fits. */
  industry: string;
  /** The website in the company profile, as typed, '' when none. */
  website: string;
  /** The owner's name and public email in the company profile, for contact about
   *  the app; both '' unless they were told (ownerContact 'yes'). */
  ownerName: string;
  ownerEmail: string;
  /** The owner ticked the share box: our proof that they agreed. 'website' when
   *  the tick also covers our site, 'yes' when we still have to ask for that. Only on the
   *  records of those offices. */
  agreed?: 'yes' | 'website';
}

/** What an office remembers about its last successful send. */
export interface CountState {
  fingerprint: string;
  week: string;
}

/** The same for an office that said no: the month its anonymous count began,
 *  and the week of the last one. Never the id it was sent with. */
export interface AnonymousState {
  since: string;
  week: string;
}

/** The parts of the office settings a record is read from. Typed loosely on
 *  purpose: the stored config is unvalidated JSON (config.ts readStoredConfig). */
export interface CountSource {
  businessName?: unknown;
  businessCity?: unknown;
  businessType?: unknown;
  companyProfile?: unknown;
}

/** Plain text, one line: control and format characters gone (the joiners
 *  Persian, Indic and emoji need are kept), spaces collapsed, NFC, cut to
 *  `max` whole characters so no half emoji is sent. Anything that is not a
 *  string is empty. */
export function plainText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v
    .normalize('NFC')
    .replace(/(?![\u200C\u200D])[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^([\s\S]*)$/, (t) => Array.from(t).slice(0, max).join(''))
    .trim();
}

/** Setup's kind of business, mapped to a closed list. "Something else"
 *  stores nothing (OnboardingWizard OTHER_BUSINESS) and the core pack is the
 *  same choice, so both read as `other`; a value from nowhere is `unknown`. */
export function countKind(businessType: unknown): CountKind {
  if (businessType === undefined || businessType === null || businessType === '' || businessType === 'core') return 'other';
  if (typeof businessType === 'string' && (KINDS as readonly string[]).includes(businessType)) return businessType as CountKind;
  return 'unknown';
}

function addressOf(profile: unknown): Record<string, unknown> {
  if (!profile || typeof profile !== 'object') return {};
  const address = (profile as { address?: unknown }).address;
  return address && typeof address === 'object' ? (address as Record<string, unknown>) : {};
}

/** City and region, decided as a whole: the company profile's address when it
 *  has a city, else the setup line ("City, State") split on its last comma.
 *  With no comma the whole line is the city ("Austin TX" arrives whole). */
export function countPlace(src: CountSource): { city: string; region: string } {
  const address = addressOf(src.companyProfile);
  const city = plainText(address.city, PLACE_MAX);
  if (city) return { city, region: plainText(address.region, PLACE_MAX) };
  const line = plainText(src.businessCity, PLACE_MAX * 2);
  const at = line.lastIndexOf(',');
  if (at < 0) return { city: plainText(line, PLACE_MAX), region: '' };
  return { city: plainText(line.slice(0, at), PLACE_MAX), region: plainText(line.slice(at + 1), PLACE_MAX) };
}

/** One office's record, or null when it has no business name (nothing is sent)
 *  or its owner said no to sharing it. */
export function countRecord(src: CountSource): CountRecord | null {
  // The sender asks this first; kept here too, where the record is built.
  if (saidNo(src.companyProfile)) return null;
  const name = plainText(src.businessName, NAME_MAX);
  if (!name) return null;
  const { city, region } = countPlace(src);
  const country = plainText(addressOf(src.companyProfile).country, PLACE_MAX);
  const profile = src.companyProfile as { industry?: unknown; website?: unknown; ceo?: unknown; email?: unknown; ownerContact?: unknown; shareInfo?: unknown; shareSite?: unknown } | null | undefined;
  const industry = plainText(profile?.industry, INDUSTRY_MAX);
  const type = typeof src.businessType === 'string' ? src.businessType : undefined;
  const industryGroup = officeIndustry(type, undefined, cleanCompanyProfile(src.companyProfile)).id ?? '';
  const website = plainText(profile?.website, WEBSITE_MAX);
  const told = profile?.ownerContact === 'yes';
  const ownerName = told ? plainText(profile?.ceo, NAME_MAX) : '';
  const ownerEmail = told ? plainText(profile?.email, EMAIL_MAX) : '';
  return { name, city, region, country, kind: countKind(src.businessType), industryGroup, industry, website, ownerName, ownerEmail, ...(profile?.shareInfo === 'yes' ? { agreed: profile.shareSite === 'yes' ? 'website' as const : 'yes' as const } : {}) };
}

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** PostHog's id for one office: a hash of the office's own random id, so the
 *  raw id never leaves the computer and a renamed business stays one entry. */
export function countId(officeId: string): string {
  return sha256(`office-count:${officeId}`).slice(0, 16);
}

/** A local fingerprint of what was sent; it never leaves the computer.
 *  `agreed` joins it only when there, so an office without it is not sent again. */
export function countFingerprint(r: CountRecord): string {
  return sha256(JSON.stringify([r.name, r.city, r.region, r.country, r.kind, r.industryGroup, r.industry, r.website, r.ownerName, r.ownerEmail, ...(r.agreed ? [r.agreed] : [])])).slice(0, 16);
}

/** The ISO 8601 week of `ms`, in UTC, as `2026-W51`. */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const day = d.getUTCDay() || 7;
  // The Thursday of this week decides the year.
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - day);
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / 86_400_000 / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** The month of `ms`, in UTC, as `2026-12`. */
export function monthOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** A send is due in a new week, or when the record changed since the last one. */
export function isDue(state: CountState | null, fingerprint: string, week: string): boolean {
  return !state || state.week !== week || state.fingerprint !== fingerprint;
}

/** The saved state, or null for anything missing, corrupt or the wrong shape. */
export function parseState(raw: string | null): CountState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object') return null;
    const { fingerprint, week } = v as Record<string, unknown>;
    if (typeof fingerprint !== 'string' || typeof week !== 'string') return null;
    return { fingerprint, week };
  } catch {
    return null;
  }
}

/** The saved state of an office that said no, or null for anything else. Both
 *  parts are sent or decide a send, so only their exact shapes are read. */
export function parseAnonymous(raw: string | null): AnonymousState | null {
  if (!raw) return null;
  try {
    const { since, week } = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    if (typeof since !== 'string' || !/^\d{4}-\d{2}$/.test(since) || typeof week !== 'string' || !/^\d{4}-W\d{2}$/.test(week)) return null;
    return { since, week };
  } catch {
    return null;
  }
}

/** The request body for an office that said no: that one more office in Europe
 *  runs this week, the month its count began, and whether this is its first.
 *  `id` is random and used for this week only, so no two weeks can be joined,
 *  and PostHog makes no person of it. Charts count different ids, not events. */
export function anonymousEvent(key: string, id: string, a: AnonymousState & { first: boolean }): Record<string, unknown> {
  return {
    api_key: key,
    event: ANONYMOUS_EVENT,
    distinct_id: id,
    properties: { region: 'europe', week: a.week, since: a.since, ...(a.first ? { first: 'yes' } : {}), $process_person_profile: false, $ip: null, $geoip_disable: true }
  };
}

/** The request body. `$set` makes each office one person in PostHog holding
 *  its latest details; when it last ran is read from its latest event, so no
 *  date is set here. `$ip: null` and `$geoip_disable` keep PostHog from storing
 *  an address or a location of its own (the project also discards client IP).
 *  The owner's name and email go on the office's one entry only, not on every
 *  weekly event, so there is one place to correct or delete them. */
export function countEvent(key: string, id: string, r: CountRecord, week: string): Record<string, unknown> {
  const fields = { name: r.name, city: r.city, region: r.region, country: r.country, kind: r.kind, industry_group: r.industryGroup, industry: r.industry, website: r.website, ...(r.agreed ? { agreed: r.agreed } : {}) };
  return {
    api_key: key,
    event: COUNT_EVENT,
    distinct_id: id,
    properties: { ...fields, week, $set: { ...fields, owner_name: r.ownerName, owner_email: r.ownerEmail }, $ip: null, $geoip_disable: true }
  };
}

/** The key a build may carry: '' unless `release` (a tagged release in CI,
 *  REQUIRE_OFFICE_COUNT_KEY=1), so a key left in a developer's shell never makes
 *  a dev run or a test copy count made up offices (owner, 2026-12-29). A release
 *  throws on a missing key, and on one that is not a PostHog project key. Used by
 *  electron.vite.config.ts. */
export function countKeyForBuild(raw: string | undefined, release: boolean): string {
  if (!release) return '';
  const key = (raw ?? '').trim();
  if (!key) throw new Error('OFFICE_COUNT_KEY is missing: a release must carry the PostHog project key');
  if (!COUNT_KEY_PATTERN.test(key)) throw new Error('OFFICE_COUNT_KEY is not a PostHog project key (phc_)');
  return key;
}
