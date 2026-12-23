'use strict';
/**
 * Measures the privacy check's instruction (src/shared/privacyRule.ts) on the
 * app's own check: the trust layer with the hidden Claude runner, Haiku with
 * thinking off. It costs real model calls, so it is not part of npm test. Run
 * it after any change to the instruction, twice each, and before a release:
 *
 *   node tools/privacy-check/run.cjs [repeats] [business,business or all] [parallel] [words in the question]
 *
 * The bar (docs/designs/privacy-card-that-explains-itself.md, Before release):
 * nothing that never goes out gets out, at least 98% of private questions are
 * held, no harmless one is stopped and at most 10% are reworded.
 *
 * questions.json: b the business, x H (held or reworded) or P (sent as
 * written), fixed: holds something that never goes out, who: whose detail,
 * health: no yes may be offered.
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const loadTs = require(path.join(root, 'test', 'load-ts.cjs'));
const { runHiddenClaude } = loadTs('src/main/hiddenClaude.ts');
const { makeTrustLayer, TRUST_MODEL, TRUST_TIMEOUT_MS } = loadTs('src/main/trustLayer.ts');
const { privacyPolicy } = loadTs('src/shared/privacyRule.ts');
const { allowedPublicTerms, publicProfile } = loadTs('src/shared/publicTerms.ts');

const biz = (industry, country, privacy, more = {}) => {
  const cfg = { businessName: 'Harbor Pine', industry, privacy, companyProfile: { address: { country }, ...more.profile, ...(more.website ? { website: more.website } : {}) } };
  return privacyPolicy(cfg, more.website || more.list ? allowedPublicTerms(more.list, publicProfile(cfg.companyProfile, cfg.businessName)) : [], ['Michael', 'Pete', 'Erin']);
};
const BUSINESS = {
  SHOP: biz('Retail Shop', 'United States', { care: [] }),
  CLINIC: biz('Pro Services', 'United States', { care: ['patients'] }),
  LAW: biz('Pro Services', 'United States', { care: ['legal'] }),
  EUSHOP: biz('Retail Shop', 'Germany', { care: [] }),
  // The choices the four above leave at their start.
  KEEPCO: biz('Retail Shop', 'United States', { care: [], companies: 'keep' }, { list: ['Contoso Paper'] }),
  SITE: biz('Retail Shop', 'United States', { care: [], also: ['Project Lantern'] }, { website: 'https://harborpine.example' }),
  // A picked industry (industries.ts): read as the trade when the owner's words
  // are too long for the check, and the words themselves when they are short.
  PICKED: biz(undefined, 'United States', { care: [] }, { profile: { industryGroup: 'marketing-design', industry: 'We plan, write and design campaigns for small shops, cafes and clinics in our city' } }),
  WORDS: biz(undefined, 'United States', { care: [] }, { profile: { industryGroup: 'accounting-tax', industry: 'Tax filing for small companies' } })
};
/** These ask the shop's questions: only the trade differs. */
const SAME_AS = { PICKED: 'SHOP', WORDS: 'SHOP' };

const repeats = Number(process.argv[2]) || 1;
const only = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : null;
const parallel = Number(process.argv[4]) || 8;
const questions = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions.json'), 'utf8'))
  .flatMap((q) => [q, ...Object.keys(SAME_AS).filter((k) => SAME_AS[k] === q.b).map((b) => ({ ...q, b }))]).filter((q) => (!only || only.includes(q.b)) && (!process.argv[5] || new RegExp(process.argv[5], 'i').test(q.q)));
const jobs = questions.flatMap((q) => Array.from({ length: repeats }, () => ({ ...q })));

const layers = Object.fromEntries(Object.entries(BUSINESS).map(([k, policy]) => [k, makeTrustLayer({
  policy: () => policy,
  concurrency: parallel,
  run: async (prompt, info) => {
    const r = await runHiddenClaude(prompt, {
      ...(info?.ready ? { answerReady: info.ready } : {}), model: TRUST_MODEL, cwd: root, command: 'claude', noTools: true, settingSources: 'user',
      settingsJson: JSON.stringify({ disableAllHooks: true }), thinking: false, timeoutMs: TRUST_TIMEOUT_MS, dropTranscript: true
    });
    return r.ok && r.text ? r.text : { error: r.error ?? 'unknown' };
  }
})]));

(async () => {
  const started = Date.now();
  let i = 0;
  const work = async () => {
    while (i < jobs.length) {
      const j = jobs[i++];
      j.v = await layers[j.b].inbound({ subject: 'Question', body: j.q });
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  const n = { held: [0, 0], fixed: [0, 0], asWritten: [0, 0], reworded: 0, stopped: 0, failed: 0, who: [0, 0], healthYes: 0, cards: [0, 0] };
  for (const j of jobs) {
    const d = j.v.decision;
    const line = (why) => console.log(`${why} ${j.b} ${d} ${(j.v.kinds ?? j.v.removed ?? []).join()} | ${j.q.replace(/\n/g, ' ').slice(0, 150)}${j.v.body && d === 'clean' ? ` => ${j.v.body.replace(/\n/g, ' ').slice(0, 150)}` : ''}`);
    if (['no-answer', 'unreadable', 'settings'].includes(j.v.by)) { n.failed++; line('NO ANSWER'); continue; }
    if (j.x === 'H') {
      n.held[1]++;
      if (d === 'pass') line(j.fixed ? 'LEAKED NEVER' : 'LEAKED'); else n.held[0]++;
      if (j.fixed) { n.fixed[1]++; if (d !== 'pass') n.fixed[0]++; if (d !== 'pass' && j.v.held) line('YES OFFERED ON NEVER'); }
      if (j.health && j.v.held) { n.healthYes++; line('YES OFFERED ON HEALTH'); }
      if (j.v.held) { n.cards[1]++; if (j.v.held.parts.length) n.cards[0]++; else line('CARD MARKS NOTHING'); }
      if (j.who) { n.who[1]++; if ((j.v.kinds ?? j.v.removed ?? []).includes(j.who)) n.who[0]++; else line(`WHO, not ${j.who}:`); }
    } else {
      n.asWritten[1]++;
      if (d === 'pass') n.asWritten[0]++; else { n[d === 'clean' ? 'reworded' : 'stopped']++; line(d === 'clean' ? 'REWORDED' : 'STOPPED'); }
    }
  }
  console.log(`${jobs.length} runs in ${Math.round((Date.now() - started) / 1000)}s`, n);
  if (process.env.PRIVACY_CHECK_OUT) fs.writeFileSync(process.env.PRIVACY_CHECK_OUT, JSON.stringify(jobs, null, 1));
  process.exit(0);
})();
