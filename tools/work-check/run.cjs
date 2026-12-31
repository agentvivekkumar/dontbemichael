'use strict';
/**
 * Measures how well the quick check names all the work a member handles
 * (src/shared/memberWork.ts), on the app's own runner: every job in the team
 * packs, and jobs that mix several. Real model calls, so not part of npm test:
 *
 *   node tools/work-check/run.cjs [repeats] [mixed|packs|all] [parallel]
 *
 * Packs: the member's usual job must be in the answer; anything more is printed.
 * Mixed: the answer must be exactly the kinds expected.
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const loadTs = require(path.join(root, 'test', 'load-ts.cjs'));
const { runHiddenClaude } = loadTs('src/main/hiddenClaude.ts');
const { quickCheckOptions } = loadTs('src/main/standingCheck.ts');
const { jobText, readWork, workPrompt } = loadTs('src/shared/memberWork.ts');
const { teamMemberGoal, teamMemberRole } = loadTs('src/shared/teamPlan.ts');
const { departmentOf } = loadTs('src/shared/officeRoles.ts');

const MIXED = [
  [['sales', 'marketing'], 'Sales and Marketing Manager', 'Find new customers and send them quotes. Follow up on every quote after three days. Write two posts a week and plan the monthly offer.'],
  [['support', 'sales'], 'Customer Care', 'Answer customer questions and complaints. Also send quotes to new customers who ask for a price and follow them up until they buy or say no.'],
  [['finance', 'people'], 'Books and staff', 'Send invoices, chase late payments and pay the bills. Keep the shift plan and time off, and set up new staff.'],
  [['support'], 'Client Happiness', 'Call customers who went quiet, sort out their problems and make sure they renew.'],
  [['finance'], 'Money person', 'Keep the books. When sales asks what a customer owes, answer them. Never contact customers yourself: hand that to Sales.'],
  [['operations'], 'Kitchen runner', 'Order ingredients, count stock every Monday and check fridge temperatures.'],
  [['sales'], 'Customer Support', 'Your job changed: you now only do sales. Send quotes, follow up and close deals. Problems with an order go to Dana.'],
  [[], 'Poet', 'Write a short poem about the weather each morning for the owner to enjoy.']
];
const repeats = Number(process.argv[2]) || 1;
const which = process.argv[3] || 'all';
const parallel = Number(process.argv[4]) || 6;
const jobs = [];
if (which !== 'packs') for (const [want, description, goal] of MIXED) jobs.push({ name: description, text: jobText({ id: 'x', description, goal }), want, exact: true });
if (which !== 'mixed') {
  for (const f of fs.readdirSync(path.join(root, 'resources/packs')).filter((x) => x.endsWith('.json'))) {
    for (const a of JSON.parse(fs.readFileSync(path.join(root, 'resources/packs', f), 'utf8')).agents) {
      if (a.id === 'research') continue;
      const m = { id: a.id, description: teamMemberRole(a), goal: teamMemberGoal(a, { name: 'Harbor Pine', city: 'Austin' }) };
      jobs.push({ name: `${f.replace('.json', '')}/${a.id} ${a.role}`, text: jobText(m), want: [departmentOf(m)], exact: false });
    }
  }
}
const all = jobs.flatMap((j) => Array.from({ length: repeats }, () => j));
(async () => {
  let i = 0, right = 0, extra = 0, unread = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (i < all.length) {
      const j = all[i++];
      const r = await runHiddenClaude(workPrompt(j.text, Math.random().toString(16).slice(2)), {
        ...quickCheckOptions({ cwd: () => root, command: () => 'claude' }), settingsJson: JSON.stringify({ disableAllHooks: true }), answerReady: (a) => readWork(a) !== null, dropTranscript: true
      });
      const got = r.ok ? readWork(r.text) : null;
      if (!got) { unread++; console.log(`UNREAD ${j.name}: ${r.error ?? r.text}`); continue; }
      const ok = j.exact ? [...got].sort().join() === [...j.want].sort().join() : j.want.every((w) => got.includes(w));
      if (ok) right++;
      const more = got.filter((g) => !j.want.includes(g));
      if (more.length) extra++;
      if (!ok || more.length) console.log(`${ok ? 'MORE ' : 'WRONG'} ${j.name}: ${got.join(', ') || 'none'} (expected ${j.want.join(', ') || 'none'})`);
    }
  }));
  console.log(`${right} of ${all.length} right, ${extra} with more than expected, ${unread} unread`);
  process.exit(0);
})();
