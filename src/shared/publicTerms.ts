/**
 * Always share (owner, 2026-11-20; renamed from Always allowed 2026-12-22):
 * names and addresses the owner lets the team use in a question to Research
 * whatever the choices say: the business's own public side, and companies they
 * said Always share to on a card. Only the name goes for good: a private fact
 * about one is still held back, and nothing here lets out what never goes out
 * or the names of a group the business looks after.
 *
 * Only the owner adds to it, in Settings, Research & privacy, or on a card: no
 * agent writes settings. Company profile's public details count too (owner,
 * 2026-11-26): the business and legal names, the owner, the website, the public
 * email and the social links. Agents fill only opening hours and the fiscal
 * year there (main/foundations.ts PROFILE_LINKS), never these. Pure, so it
 * tests as a module.
 */

import { MAX_SOCIAL, cleanCompanyProfile } from './companyProfile';

export const MAX_PUBLIC_TERMS = 30;
export const PUBLIC_TERM_MAX = 120;
/** Everything the check may read: the owner's full list and every public
 *  Company profile detail (five fields and the social links). */
export const MAX_ALLOWED_TERMS = MAX_PUBLIC_TERMS + 5 + MAX_SOCIAL;

/** One entry as kept: one line, at most PUBLIC_TERM_MAX characters, or null. */
export function cleanPublicTerm(v: unknown): string | null {
  if (typeof v !== 'string' || /[\r\n\t\v\f\u2028\u2029\u0000-\u001f\u007f]/.test(v)) return null;
  const t = v.normalize('NFKC').replace(/ +/g, ' ').trim();
  return t && t.length <= PUBLIC_TERM_MAX ? t : null;
}

/** The saved list: entries kept, repeats (any case) dropped, at most `max`
 *  (the list's cap; the check reads the list and Company profile together). */
export function cleanPublicTerms(value: unknown, max = MAX_PUBLIC_TERMS): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    const t = cleanPublicTerm(v);
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export type PublicProfile = { businessName?: string; legalName?: string; ceo?: string; website?: string; email?: string; social?: string[] };

/**
 * Whether an entry still counts: a web or email address, or a name. An older
 * card could save a whole sentence as allowed for good ("I need this by 10 am
 * on Wednesday"); such a line lets nothing through any more, and Settings says
 * so beside it (owner, 2026-12-22).
 */
export function countsAsShared(term: string): boolean {
  const t = term.trim();
  if (!/\s/.test(t)) return t.length > 0;
  return t.length <= 60 && t.split(/\s+/).length <= 6 && !/[!?]$/.test(t);
}

/** What Company profile already says in public: the business and legal names,
 *  the owner, the website, the public email and the social links. Those
 *  already on the list are left out. */
export function publicSuggestions(
  p: PublicProfile,
  have: readonly string[]
): string[] {
  const out: string[] = [];
  for (const v of [p.businessName, p.legalName, p.ceo, p.website, p.email, ...(p.social ?? [])]) {
    const t = cleanPublicTerm(v);
    if (t && ![...have, ...out].some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out;
}

/** Company profile as the check reads it: cleaned (each field tidied, at most
 *  MAX_SOCIAL links), with the business name. The app, the card and Settings
 *  all read it through this, so they agree on what is allowed. */
export function publicProfile(companyProfile: unknown, businessName: string | undefined): PublicProfile {
  return { ...cleanCompanyProfile(companyProfile), businessName };
}

/** Everything the check lets through: the owner's list, then what Company
 *  profile says in public (not counted against the list's cap). */
export function allowedPublicTerms(list: unknown, profile: PublicProfile | undefined): string[] {
  const own = cleanPublicTerms(list);
  return [...own, ...publicSuggestions(profile ?? {}, own)];
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A bare domain: dotted labels, no scheme, path, port or address. */
const isDomain = (t: string): boolean => /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}$/u.test(t);

/**
 * What an entry stands for (owner, 2026-11-26: "a domain can be entirely
 * whitelisted or not"): a site's own address with no page (https://acme.com,
 * www.acme.com) is the domain acme.com. A page on someone else's site
 * (https://github.com/acme) stays as written: it never becomes github.com.
 */
export function publicKey(term: string): string {
  const t = term.trim();
  const site = /^https?:\/\/([^/\s?#@:]+)\/?$/i.exec(t);
  const host = (site ? site[1] : t).replace(/\.$/, '');
  return isDomain(host) ? host.replace(/^www\./i, '') : t;
}

/**
 * The business's own sites on the list: entries that stand for a whole domain
 * (its website, or a domain the owner allowed). A page on someone else's site
 * (https://linkedin.com/company/acme) is not one: the own site rule in the
 * privacy check covers only these (owner, 2026-12-20).
 */
export function ownSites(terms: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of terms) {
    const k = publicKey(t).toLowerCase();
    if (isDomain(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

/**
 * Whether the text gives a page address on one of the business's own sites:
 * a web address with https:// or a path (acme.com/case-study), on the site
 * or a subdomain. A bare mention ("goes up on acme.com next week") is not a
 * page the researcher can read. The own site rule in the privacy check is
 * only shown when this holds (owner, 2026-12-20).
 */
export function namesOwnPage(text: string, sites: readonly string[]): boolean {
  // Only a link that starts a word (not one inside another site's address, a
  // query or a fragment), whose real host is the site: nothing such as
  // user@ or :port@ after it, which would send the link to another host.
  const start = `(?<=^|[\\s(\\[<"'\u201c\u2018])`;
  return sites.some((site) => {
    const host = `(?:[\\p{L}\\p{N}-]+\\.)*${escape(site)}`;
    return new RegExp(`${start}(?:https?:\\/\\/${host}(?::\\d{1,5})?(?![\\p{L}\\p{N}@:_-]|\\.[\\p{L}\\p{N}])|${host}(?::\\d{1,5})?\\/)`, 'iu').test(text);
  });
}

/**
 * The pattern for one entry. A domain covers every page, subdomain (D1) and
 * email address (D2) under it: acme.com covers https://acme.com/blog,
 * blog.acme.com and jane@acme.com, never acme.com.evil.io, notacme.com or
 * acme-com.io. Anything else counts only where it stands whole, so an allowed
 * address never hides a longer one.
 */
function publicPattern(term: string): RegExp {
  const k = publicKey(term);
  if (isDomain(k)) {
    return new RegExp(`(?<![\\p{L}\\p{N}._%+@-])(?:[\\p{L}\\p{N}._%+-]+@)?(?:[\\p{L}\\p{N}-]+\\.)*${escape(k)}(?![\\p{L}\\p{N}@_-]|\\.[\\p{L}\\p{N}])`, 'giu');
  }
  return new RegExp(`(?<![\\p{L}\\p{N}@._%+-])${escape(k)}(?![\\p{L}\\p{N}@_-]|\\.[\\p{L}\\p{N}])`, 'giu');
}

/**
 * The owner's entries a rewrite left out: for each entry the original has and
 * the rewrite does not, its words as written in the original (to name on the
 * card). A rewrite that still has the entry in another form (the bare domain
 * for a page on it) keeps it.
 */
export function droppedPublic(terms: readonly string[], original: string, rewrite: string): string[] {
  const out: string[] = [];
  for (const t of terms) {
    // Anywhere in the rewrite: it is a whole message, not one piece.
    if (!t.trim() || publicPattern(t).test(rewrite)) continue;
    for (const m of original.match(publicPattern(t)) ?? []) {
      const w = m.trim();
      if (w && !out.some((o) => o.toLowerCase() === w.toLowerCase())) out.push(w);
    }
  }
  return out;
}

/** The text with every always allowed entry taken out (any case), for the
 *  shape checks: the business's own public email is not a contact detail. An
 *  allowed domain takes out its pages, subdomains and addresses with it
 *  (owner, 2026-11-26, D1 and D2); anything else only where it stands whole,
 *  so an allowed address never hides a longer one (acme.com.evil). */
export function withoutPublicTerms(text: string, terms: readonly string[]): string {
  let out = text;
  for (const t of [...terms].sort((a, b) => publicKey(b).length - publicKey(a).length)) {
    if (t.trim()) out = out.replace(publicPattern(t), ' ');
  }
  return out;
}
