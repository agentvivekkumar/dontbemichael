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
import { hiddenFailLog, hiddenFailReason } from '../shared/failureReport';

const MODEL = 'claude-haiku-4-5';
const TIMEOUT_MS = 20_000;
const CACHE_MAX = 200;

export type PlainWordsCheck = (ask: { key: string; tool: string; command: string; says: string; name: string }) => Promise<string | null>;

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
        deps.log?.({ kind: 'member-ask-words-unread', reason: result.ok ? 'unreadable' : hiddenFailReason(result), ...hiddenFailLog(result) });
        return null;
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
