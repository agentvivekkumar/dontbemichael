/**
 * A team member's question the privacy check held, waiting on the owner's yes
 * (docs/designs/privacy-card-that-explains-itself.md, owner 2026-12-22). A card
 * comes only when the owner's answer changes something: the question was not
 * sent, or it went reworded and the member said the answer falls short. It
 * shows the exact words that would go; the app keeps them in its private
 * folder and sends those, so nothing an agent writes later can ride on a yes.
 */
import { countsAsShared, publicKey } from './publicTerms';
import type { HeldWho, PrivacyRules } from './privacyRule';

export interface ResearchKept {
  /** The question's message id. */
  id: string;
  at: number;
  /** Who asked: a team member's id, or Michael's. */
  from: string;
  fromName: string | null;
  /** The exact words that would go. */
  subject: string;
  body: string;
  /** The words in it that make it private, marked on the card. */
  parts: string[];
  /** Whose detail it is. */
  who: HeldWho;
  /** What a stranger would learn, in one plain sentence. */
  shows: string | null;
  /** The member's own line on why the reworded question was not enough; null
   *  when the question was not sent at all. */
  why: string | null;
  /** The company's name or address that Always share would add to the owner's
   *  list; absent when a lasting yes is not offered. */
  always?: string;
  /** The name alone is what the owner keeps in; otherwise the question says
   *  something private about someone. */
  nameKept?: boolean;
  /** The one who asked is no longer on the team: nothing can be sent. */
  gone?: boolean;
}

/** The most questions waiting on Needs you at once; older ones drop. */
export const MAX_KEPT_OPEN = 20;
/** A member's line on why a reworded question was not enough. */
export const FALLS_SHORT_MAX = 200;

export type KeptAction = 'share' | 'always' | 'keep';
/** Why a yes sent nothing: the settings changed since, Research is off, or the
 *  delivery failed (the card stays). */
export type KeptResult = { ok: true } | { ok: false; why: 'missing' | 'gone' | 'locked' | 'off' | 'failed' | 'full' };

/** Whether the name alone is what the owner keeps in. */
export function nameIsKept(who: HeldWho, rules: PrivacyRules): boolean {
  if (who === 'also') return true;
  if (who === 'customer' || who === 'person') return rules.customers === 'keep';
  return who === 'staff' ? rules.staff === 'keep' : who === 'company' && rules.companies === 'keep';
}

/** What Always share would add: a company's name or web address, and only when
 *  the name alone is what the owner keeps in. Where company names already may
 *  go, the question was held for a private fact, and no lasting yes covers it. */
export function alwaysTerm(k: Pick<ResearchKept, 'who' | 'parts'>, rules: PrivacyRules): string | null {
  if (k.who !== 'company' || rules.companies !== 'keep') return null;
  const name = k.parts.find((p) => /\p{L}{2}/u.test(p) && !/^[\s$€£¥\d]/.test(p) && countsAsShared(p));
  return name ? publicKey(name) : null;
}
