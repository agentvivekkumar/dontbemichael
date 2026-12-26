'use strict';

// The business dictionary's own tab and the words marked on a card, in a real
// Electron window under React StrictMode, with only the main process replaced
// (docs/designs/dictionary-screen.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const esbuild = require('esbuild');

/** Builds the page, walks it in a real window and hands over what each step showed. */
async function walk(mode, check) {
  const root = path.resolve(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dictionary '));
  try {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, 'fixtures', 'dictionary-screen.tsx')], bundle: true, write: false,
      outdir: dir, jsx: 'automatic', format: 'iife', logLevel: 'error',
      alias: { '@': path.join(root, 'src/renderer/src'), '@shared': path.join(root, 'src/shared') },
      loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"development"', __APP_VERSION__: '"0.0.0"' },
      // The brand pictures carry Vite's "?url", which esbuild does not read.
      plugins: [{ name: 'brand', setup(b) { b.onResolve({ filter: /^@brandkit\// }, (a) => ({ path: path.join(root, 'branding', a.path.slice(10).replace(/\?url$/, '')) })); } }]
    });
    const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
    const css = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
    fs.writeFileSync(path.join(dir, 'page.html'), `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`);
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'dictionary-screen-main.cjs'), dir, mode], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (s) => { output += s; });
    child.stderr.on('data', (s) => { output += s; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error(`dictionary fixture timed out:\n${output}`)); }, 105000);
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    assert.equal(code, 0, output);
    check(JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')));
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
  }
}

test('the dictionary is found, read and fixed on its tab and beside a word on a card', { timeout: 120000 }, async () => {
  // Value: protects=the owner can find, fix, merge and retire entries in a long dictionary, and read a word where they meet it; fails_when=a mark sits in a choice, a search or filter hides matches, a refused save looks saved, a merge keeps the wrong name, or the tab's name or search is cut in a small window; why_new=new screen (owner 2026-12-23); seam=preload API faked; no_claim=main's writer (ontology.test)
  await walk('all', (s) => {
    const last = (step) => s[step].calls.at(-1);

    // A card: each word once, by any of its names, and never inside a choice.
    assert.deepEqual(s.card.marks, ['customer', 'rush job', 'goodwill credit']);
    assert.equal(s.card.markInChoice, 0, 'a click on a choice picks it');
    assert.deepEqual(s.card.emailMarks, ['Rush job', 'Handover pack'], 'an email lists its words beside it');
    assert.equal(s.card.tab, null, 'no tab until the dictionary is opened');
    assert.equal(s.word.pop.title, 'Goodwill credit');
    assert.match(s.word.pop.text, /Money off the next invoice, given when we got something wrong\./);
    assert.match(s.word.pop.text, /over \$200 needs the owner/, 'with the rules on it');
    assert.equal(s.word.pop.inWindow, true);
    assert.equal(s.escape.pop, null);
    assert.equal(s.escape.focus, 'goodwill credit', 'focus goes back to the word');
    // Fixed in place, then no longer marked, then marked again.
    assert.deepEqual(s.fixed.calls[0].slice(0, 2), ['edit', 'credit']);
    assert.match(s.fixed.pop.text, /Money off the next invoice\.\n/);
    assert.deepEqual(last('unmarked'), ['mark', 'credit', false]);
    assert.deepEqual(s.unmarked.marks, ['customer', 'rush job']);
    assert.equal(s.unmarked.pop, null);
    assert.ok(s.unmarked.status.some((x) => /Goodwill credit.*no longer marked/.test(x)));
    assert.deepEqual(s.undone.marks, ['customer', 'rush job', 'goodwill credit']);
    // Words being typed are never thrown away by a click on another word or entry (ship review 0.7.3).
    assert.equal(s.heldWord.pop.title, 'Goodwill credit');
    assert.ok(s.heldWord.typed.includes('Half typed'));
    assert.match(s.heldWord.pop.text, /Save or cancel your changes first\./);
    assert.equal(s.freeWord.pop.title, 'Customer', 'an untouched form lets go');
    assert.equal(s.heldRow.side.title, 'Goodwill credit');
    assert.ok(s.heldRow.typed.includes('Half typed'));
    assert.match(s.heldRow.alert, /Save or cancel your changes first\./);
    for (const step of ['heldRetire', 'heldMerge']) {
      assert.deepEqual(s[step].calls, s.heldRow.calls, `${step}: the entry being edited is not retired or merged away`);
      assert.ok(s[step].typed.includes('Half typed'), step);
      assert.match(s[step].alert, /Save or cancel your changes first\./);
    }
    assert.equal(s.freeRow.side.title, 'Service 01');
    assert.equal(s.freeRow.alert, null);
    assert.ok(s.heldAdd.typed.includes('Site visit'));
    assert.equal(s.heldAdd.side.title, 'Add an entry');
    assert.equal(s.heldAdd.rows.includes('Service 01'), true, 'the list stays where it was');
    assert.equal(s.freeAdd.side, null);
    assert.equal(s.freeAdd.rows.includes('Service 01'), false);
    // The lookup: the top bar's button, on every view, and no longer over Needs you.
    assert.equal(s.card.lookOnBoard, false);
    assert.equal(s.card.look, null);
    assert.deepEqual(s.newest.look.hits, ['Launch week', 'Goodwill credit', 'Rush job', 'Handover pack'], 'the newest words first');
    assert.match(s.newest.look.text, /71 entries/);
    assert.equal(s.newest.look.underBar, true, 'the bar drags the window, so nothing to click sits on it');
    assert.equal(s.newest.focus, 'What do we mean by…', 'ready to type');
    assert.equal(s.lookLeft.look, null);
    assert.equal(s.lookLeft.focus, 'Look up a word');
    assert.deepEqual(s.lookup.look.hits, ['Rush job', 'A rush job is paid before it starts.']);
    assert.match(s.lookDown.focus, /^Rush job/);
    assert.equal(s.looked.pop.title, 'Rush job', 'Enter opens the first');
    assert.equal(s.looked.look, null, 'the meaning takes its place');
    assert.equal(s.lookedLeft.pop, null);
    assert.equal(s.lookedLeft.focus, 'Look up a word');
    assert.equal(s.lookAway.look, null);
    assert.equal(s.lookAway.view, 'tasks', 'looking a word up leaves the view alone');
    assert.match(s.lookNothing.look.text, /Nothing matches\./);
    assert.equal(s.lookEdit.look, null, 'words being typed are not covered or lost');
    assert.ok(s.lookEdit.pop);
    assert.equal(s.lookTab.view, 'dictionary');
    assert.equal(s.lookTab.look, null);
    assert.equal(s.opened.view, 'dictionary');
    assert.equal(s.opened.pop, null);
    assert.equal(s.opened.side.title, 'Rush job');
    assert.equal(s.opened.tab.on, 'true');

    // The list: one kind at a time, A to Z; a search looks at every kind.
    assert.equal(s.list.side, null);
    assert.equal(s.list.rows.length, 65);
    assert.deepEqual(s.list.rows.slice(0, 5), ['Customer', 'Goodwill credit', 'Handover pack', 'Launch week', 'Rush job']);
    assert.ok(['Terms65', 'Rules5', 'Relationships1', 'New this month3', 'In no rule61', 'You4', 'Kelly, Support4', 'Ryan, Marketing63'].every((f) => s.list.filters.includes(f)), s.list.filters.join(', '));
    assert.deepEqual(s.list.saidBy.slice(0, 3), ['You', 'Kelly, Support', 'Ryan, Marketing'], 'a name says its department');
    assert.match(s.waitList.side.text, /Kelly, Support, /);
    assert.deepEqual(s.people.who.map((c) => c.slice(0, 2)), [
      ['calendar', 'Ryan wants to invite guests, Marketing'], ['q-research', 'PPete, Research'], ['q-god'], ['odd'], ['t1', 'KKelly, Support']
    ], 'every card says who is asking: a member in no department by job title, the manager by name alone');
    assert.equal(s.search.rows[0], 'Goodwill credit', 'the term itself first');
    assert.equal(s.search.rows.length, 3, 'with the rules that name it');
    assert.equal(s.unused.rows.includes('Launch week'), true);
    assert.equal(s.unused.rows.includes('Rush job'), false);
    // An entry: its meaning, its other words and everything tied to it.
    assert.equal(s.customer.side.title, 'Customer');
    for (const words of [/Also called client/, /hears from us the same day/, /Offer a client a goodwill credit/, /Customer receives Handover pack|Customer receives/]) assert.match(s.customer.side.text, words);
    assert.equal(s.arrow.side.title, 'Goodwill credit', 'arrow keys move down the list');
    assert.equal(s.rule.side.title, 'A goodwill credit over $200 needs the owner.');
    assert.equal(s.rule.rows.length, 5, 'the list follows to Rules');
    assert.match(s.rule.side.text, /Words in it/);
    // A refused save says so and keeps the words; then it saves and shows.
    assert.match(s.refused.alert, /Not saved/);
    assert.equal(s.refused.side.title, 'Add an entry');
    assert.equal(s.added.side.title, 'Known contact');
    assert.equal(s.added.rows.includes('Known contact'), true);
    // Two picked terms merge under the name the owner keeps; several retire at once.
    assert.ok(s.picked.status.includes('2 picked'));
    assert.deepEqual(last('merged'), ['merge', 'launch', 'handover']);
    assert.equal(s.merged.side.title, 'Handover pack');
    assert.match(s.merged.side.text, /Also called Launch week/);
    assert.deepEqual(s.retired.calls.slice(-2), [['retire', 'customer'], ['retire', 'rush']]);
    assert.equal(s.retired.alert, null);
    assert.equal(s.retired.rows.includes('Customer'), false);
    assert.equal(s.kept.rows.length, s.retired.rows.length, 'a look at another tab keeps the screen');
    // Waiting: every draft at once, decided with its card's own buttons (owner 2026-12-25).
    assert.ok(!s.backToTerms.filters.some((f) => /^To approve/.test(f)), 'no To approve while nothing needs it');
    assert.ok(s.waitPill.filters.includes('To approve4'));
    assert.deepEqual(s.waitPill.cards.includes('batch'), true, 'its card still comes to Needs you');
    assert.deepEqual(s.waitList.pressed, ['To approve4']);
    assert.deepEqual(s.waitList.rows, [], 'one at a time, not a list');
    assert.equal(s.waitList.side.title, 'Site survey');
    for (const words of [/1 of 4 to approve/, /A first look at the place before we quote\./, /Needed for: Quoting a new job/, /Kelly, /, /as the client put it/, /Approve\s+Edit\s+Merge into\s+Reject/, /Next: Warm lead\s+Skip for now/]) assert.match(s.waitList.side.text, words);
    assert.match(s.waitList.side.text, /How it will show under Work[^]*A visit before we quote[^]*Visit first/, 'with the few words the Dictionary will use');
    assert.doesNotMatch(s.waitList.focus, /^Approve/, 'no answer is focused for the owner');
    assert.equal(s.waitHeld.side.title, 'Site survey');
    assert.ok(s.waitHeld.typed.includes('Half typed'), 'words being typed stay');
    assert.match(s.waitHeld.alert, /Save or cancel your changes first\./);
    assert.deepEqual(s.waitHeld.pressed, ['To approve4']);
    assert.match(s.waitRefused.alert, /Not saved/);
    assert.equal(s.waitRefused.side.title, 'Site survey', 'a refused one stays');
    assert.deepEqual(last('waitNod'), ['decide', 'd-visit', 'approve', null, null]);
    assert.equal(s.waitNod.side.title, 'Site survey', 'the one decided stays a moment');
    assert.match(s.waitNod.side.text, /1 of 4 to approve[^]*Approved/, 'and says so where the buttons were');
    assert.doesNotMatch(s.waitNod.side.text, /Approve\s|Edit|Reject/, 'so a second click decides nothing');
    assert.deepEqual(last('waitNext'), last('waitNod'));
    assert.deepEqual([s.waitNod.cardTop, s.waitNext.cardTop], [s.waitList.cardTop, s.waitList.cardTop], 'the card never jumps');
    assert.match(s.waitNext.side.text, /Approved: Site survey/, 'what was done stays over the next one');
    assert.equal(s.waitNext.side.title, 'Warm lead', 'the next one comes');
    assert.match(s.waitNext.side.text, /2 of 4 to approve/);
    assert.ok(s.waitNext.filters.includes('Terms64') && s.waitNext.filters.includes('To approve3'));
    assert.deepEqual(s.waitNext.answers, [], 'a card with one left to decide stays');
    assert.ok(s.waitNext.cards.includes('batch'));
    assert.equal(s.waitSkip.side.title, 'Travel costs are left out of a quote.', 'terms, then rules');
    assert.equal(s.waitSkip.focus, 'Travel costs are left out of a quote.', 'and the keyboard goes on from it');
    assert.match(s.waitSkip.side.text, /3 of 4 to approve[^]*Next: Travel costs are never part of a quote\./, 'near twins follow each other');
    assert.deepEqual(last('waitReject'), ['decide', 'd-rule1', 'reject', { why: 'Says the same as the other' }, null]);
    assert.equal(s.waitReject.side.title, 'Travel costs are left out of a quote.');
    assert.match(s.waitReject.side.text, /Rejected/);
    assert.equal(s.waitRejected.side.title, 'Travel costs are never part of a quote.');
    assert.match(s.waitRejected.side.text, /4 of 4 to approve[^]*Next: Warm lead/, 'the skipped one comes round again');
    assert.deepEqual(s.waitReject.answers, [['batch', 'Approved: Site survey\nRejected: Travel costs are left out of a quote.']], 'its card closes by itself and says what was chosen');
    assert.equal(s.waitReject.cards.includes('batch'), false);
    assert.equal(s.waitArrive.side.title, 'Travel costs are never part of a quote.', 'a new one never takes the place of the one being read');
    assert.match(s.waitArrive.side.text, /4 of 5 to approve[^]*Next: After hours/);
    assert.deepEqual(s.waitLeave.pressed, ['Terms64']);
    assert.match(s.waitAsked.side.text, /1 of 3 to approve/);
    assert.deepEqual([s.waitAsked, s.waitOne, s.waitTwo].map((x) => x.side.title), ['After hours', 'Warm lead', 'Travel costs are never part of a quote.']);
    assert.doesNotMatch(s.waitTwo.side.text, /Skip for now/, 'the last one has nothing to skip to');
    assert.equal(s.waitDone.nothing, 'Nothing to approve.');
    assert.equal(s.waitDone.last, 'Approved: Travel costs are never part of a quote.');
    assert.equal(s.waitDone.side, null);
    assert.deepEqual(s.waitLate.answers.at(-1), ['late', 'Approved: Warm lead\nApproved: Travel costs are never part of a quote.'], 'a card raised after the last decision closes too');
    assert.equal(s.waitLate.filters.some((f) => /^To approve/.test(f)), false);
    assert.equal(s.waitUnknown.answers.length, 2, 'a card about nothing the app knows is never answered for the owner');
    assert.ok(s.waitUnknown.cards.includes('odd'));
    // The smallest window: the tab's name and the search keep their room.
    assert.equal(s.small.tab.whole, true, 'the tab name is not cut');
    assert.ok(s.small.side && s.small.searchWidth >= 220, `search is ${s.small.searchWidth} px wide beside an open entry`);
    assert.equal(s.smallLook.tab.inBar, true, 'the tab still shows beside open files');
    assert.equal(s.smallLook.look.inWindow, true);
    assert.equal(s.closed.tab, null);
    assert.equal(s.closed.view, 'office');
    for (const [name, step] of Object.entries(s)) assert.equal(step.scrolled, 0, `${name}: the window itself never scrolls`);
  });
});

test('the easy screens: by what happens, as house rules and as a handbook', { timeout: 120000 }, async () => {
  // Value: protects=an owner with little time can take the dictionary in, in an office of any age, and nothing shows before they check it (owner 2026-12-25); fails_when=an older office opens on an empty screen, unchecked lines show, a rule is left out of House rules or the Handbook, or a tab scrolls sideways; why_new=new screens; seam=none; no_claim=the colors
  await walk('ways', (s) => {
    const way = (step) => s[step].way;
    const last = (step) => s[step].calls.at(-1);
    // Before any short lines: the list opens, and every tab still says something true.
    assert.deepEqual(way('old').on, ['All 71 entries']);
    assert.deepEqual(way('old').ways, ['What happens when', 'House rules', 'Handbook', 'All 71 entries']);
    assert.deepEqual(way('oldWhen').sits, []);
    assert.ok(s.oldWhen.status.some((x) => /no short lines/.test(x)));
    assert.equal(way('oldRules').full.length, 5, 'rules read in full');
    assert.equal(way('oldRules').chips, 65);
    assert.equal(way('oldBook').entries.length, 71);
    assert.deepEqual(way('oldBook').chapters, ['Everything else 71']);
    // One pass: nothing shows before it, and a line that can't be saved holds the button.
    assert.match(way('ready').ready, /Short lines for 7 entries are ready/);
    assert.deepEqual(way('ready').sits, []);
    assert.equal(way('check').checks, 7);
    assert.match(s.checkBad.alert, /Fill in the first line/);
    assert.equal(way('checkHeld').checks, 7, 'words being typed are never lost to another tab');
    assert.deepEqual(last('checkFixed'), undefined, 'nothing is saved until Approve all');
    const rows = last('when')[1];
    assert.equal(last('when')[0], 'plain');
    assert.equal(rows.length, 7);
    assert.ok(rows.some((r) => r.plain.short === 'Anyone who has paid us'), 'with what the owner fixed');
    assert.match(way('when').ready, /Approved\. 7 entries show/);
    // By what happens.
    assert.equal(way('when').sits.length, 5);
    assert.ok(way('when').sits.includes('A credit would be over $200 | Ask you first'), way('when').sits.join('\n'));
    assert.match(way('when').rest, /66 more are under All entries/);
    assert.equal(way('whenFind').sits.length, 2);
    assert.ok(s.whenNothing.status.some((x) => /Nothing on that yet\. Ask Morgan/.test(x)));
    assert.equal(way('whenTopic').sits.length, 3);
    assert.equal(s.whenEntry.side.title, 'Start a rush job before it is paid');
    assert.match(s.whenEntry.side.text, /A rush job is not paid yet[^]*What your team follows[^]*A rush job is paid before it starts\./, 'the approved words are one click away');
    assert.equal(way('entryLink').page, 'when', 'a word in it opens beside the same screen');
    assert.equal(s.entryLink.side.title, 'Rush job');
    // House rules: each under what the team does.
    assert.deepEqual(way('rules').cols, { ask: ['Give a credit over $200'], never: ['Start a rush job before it is paid'], always: ['Tell a customer the same day a job runs late'] });
    assert.equal(way('rules').full.length, 2, 'the ones without short lines are not left out');
    assert.equal(s.rulesEntry.side.title, 'Give a credit over $200');
    // The handbook: every entry in a chapter, and the same in the file.
    assert.equal(way('book').title, 'The Harbor Studio handbook');
    assert.deepEqual(way('book').chapters, ['Money 3', 'Customers 3', 'Work 2', 'Everything else 63']);
    assert.equal(way('bookMoney').entries.length, 3);
    assert.equal(s.bookEntry.side.title, 'Goodwill credit');
    const doc = last('bookSaved')[1];
    assert.equal(doc.chapters.flatMap((c) => c.entries).length, 71);
    assert.ok(s.bookSaved.status.includes('Saved'));
    assert.ok(!s.bookFailed.status.includes('Saved') && !s.bookClosed.status.includes('Saved'), 'a failed or closed save never says Saved');
    assert.deepEqual(way('all').on, ['All 71 entries']);
    for (const [name, step] of Object.entries(s)) {
      assert.equal(step.scrolled, 0, `${name}: the window itself never scrolls`);
      assert.deepEqual(step.way.wide, [], `${name}: nothing scrolls sideways`);
    }
  });
});

test('an office with nothing approved shows what its team has seen once, and the owner may decide early (owner 2026-12-25)', { timeout: 120000 }, async () => {
  // Value: protects=an owner knowing entries exist before a second piece of work shows them; fails_when=the screen says nothing is there, they look like something the owner must do, or a decision on one is not saved; why_new=owner, 2026-12-25 (three hidden for 18 days); seam=the main process only
  await walk('once', (s) => {
    const last = (step) => s[step].calls.at(-1);
    assert.match(s.young.way.ready, /^3 entries have come up once in your team's work so far\. You can decide on them now\.Read$/);
    assert.match(s.book.way.ready, /3 entries have come up once/, 'on every way to read it');
    assert.ok(!s.young.filters.some((f) => /^To approve/.test(f)), 'nothing asks for the owner');
    assert.deepEqual(s.first.pressed, ['Seen once so far3']);
    assert.equal(s.first.way.ready, null, 'said once, not again over them');
    assert.equal(s.first.side.title, 'Charge back');
    assert.match(s.first.side.text, /1 of 3 seen once so far[^]*Suggested from one source\. Check before approving\.[^]*Approve\s+Edit\s+Reject[^]*Next: Make ready/);
    assert.ok(!s.first.filters.some((f) => /^To approve/.test(f)));
    assert.deepEqual(last('nod'), ['decide', 'o-back', 'approve', null, null]);
    assert.match(s.nod.side.text, /Approved/);
    assert.equal(s.raised.side.title, 'Make ready', 'raised while it is read, it stays');
    assert.ok(s.raised.filters.includes('To approve1') && s.raised.filters.includes('Terms1'));
    assert.deepEqual(last('rejected'), ['decide', 'o-ready', 'reject', { why: 'Everyone says it' }, null]);
    assert.equal(s.last.side.title, 'An account with no activity gets a note, not a statement.');
    assert.equal(s.done.nothing, 'Nothing left here.');
    assert.deepEqual(s.left.filters.filter((f) => /^(Seen once|To approve)/.test(f)), [], 'gone once none are left');
    assert.ok(s.left.filters.includes('Rules1'));
  });
});
