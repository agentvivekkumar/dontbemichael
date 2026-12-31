/**
 * The plain words on a member's "may I run this?" card (docs/designs/
 * member-asks-to-run.md, D1): a quick model with no tools says what the
 * command does, for an owner who never uses a terminal. The card is filed at
 * once with the app's own words for what would be lost; this line joins them
 * when it comes. Same runner, model and limits as the other
 * background checks (fileFitCheck.ts). A check that fails leaves the app's words.
 */
import { randomBytes } from 'node:crypto';
import { runHiddenModel, type HiddenModelEngine } from './hiddenModel';
import { parsePlainWords, plainWordsPrompt } from '../shared/memberAsks';
import { hiddenFailLog, hiddenFailReason, SERVICE_ERROR, SERVICE_PASSES, textSizeBucket } from '../shared/failureReport';

const MODEL = 'claude-haiku-4-5';
/** A minute, as the other quick checks: the card is on screen meanwhile, and
 *  a busy computer needs about half of it to start Claude. */
const TIMEOUT_MS = 60_000;
const CACHE_MAX = 200;

/** The line, null when there is none, or `later` when only the service was in
 *  the way (busy, a limit, no network), which is not one of the card's tries. */
export type PlainWordsCheck = (ask: { key: string; tool: string; command: string; says: string; name: string }) => Promise<string | null | { later: true }>;

export function plainWordsCheck(deps: { cwd: () => string; command: () => string; modelEngine?: () => HiddenModelEngine; env?: () => Record<string, string> | undefined; log?: (e: Record<string, unknown>) => void }): PlainWordsCheck {
  // One check per distinct ask: the same command asked again reads the same.
  const cache = new Map<string, string>();
  return async (ask) => {
    const hit = cache.get(ask.key);
    if (hit) return hit;
    try {
      const result = await runHiddenModel(plainWordsPrompt(ask, randomBytes(6).toString('hex')), {
        ...deps.modelEngine?.(),
        model: MODEL,
        cwd: deps.cwd(),
        command: deps.command(),
        noTools: true,
        settingSources: 'user',
        settingsJson: JSON.stringify({ disableAllHooks: true }),
        thinking: false,
        env: deps.env?.(),
        timeoutMs: TIMEOUT_MS,
        answerReady: (text) => parsePlainWords(text) !== null,
        // A command can name private files or carry a token.
        dropTranscript: true,
        isolateConfig: true
      });
      const words = result.ok && result.text ? parsePlainWords(result.text) : null;
      if (!words) {
        const context = { ...hiddenFailLog(result).context, ask: ask.command.trim() ? textSizeBucket(ask.command.length) : 'empty' };
        deps.log?.({ kind: 'member-ask-words-unread', reason: result.ok ? 'unreadable' : hiddenFailReason(result), context });
        return result.error === SERVICE_ERROR && SERVICE_PASSES.includes(result.exitCause ?? '') ? { later: true } : null;
      }
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(ask.key, words);
      return words;
    } catch (e) {
      deps.log?.({ kind: 'member-ask-words-unread', reason: String(e).slice(0, 200) });
      return null;
    }
  };
}
