'use strict';

/**
 * The business dictionary's words in text (docs/designs/dictionary-screen.md):
 * which terms a text names, which rules use a term, the search, and the marks
 * a card's text gets.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const W = loadTs('src/shared/ontologyWords.ts');
const { remarkWords } = loadTs('src/renderer/src/markdown/remarkWords.ts');
const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const term = (id, name, aliases, definition = '') => ({ id, kind: 'term', name, definition, ...(aliases ? { aliases } : {}), evidence: [], approvedAt: '2026-12-01T00:00:00.000Z', version: 1 });
const rule = (id, text, appliesTo) => ({ id, kind: 'rule', name: text.slice(0, 20), text, ...(appliesTo ? { appliesTo } : {}), evidence: [], approvedAt: '2026-12-01T00:00:00.000Z', version: 1 });
const terms = [
  term('client', 'Client', ['customer', 'account holder'], 'A business that pays us'),
  term('former', 'Former client', undefined, 'Has not bought for a year'),
  term('delivery', 'Delivery'),
  term('it', 'IT', undefined, 'The computers team'),
  term('owners', "Owner's draw")
];

test('a word is found by its name, its other words, in the plural and in any case, longest name first', () => {
  // Value: protects=a marked word is the term it says; fails_when="former client" marks client, plurals are missed, or "it" is read as the IT team; why_new=new matcher; seam=none
  const m = W.wordMatcher(terms);
  assert.deepEqual(W.termsIn('Two former clients and a Customer asked about deliveries.', m), ['former', 'client', 'delivery']);
  assert.deepEqual(W.termsIn('We sent it to them.', m), [], 'a word in capitals matches only in capitals');
  assert.deepEqual(W.termsIn('Ask IT about it.', m), ['it']);
  assert.deepEqual(W.termsIn('The owner’s draw is monthly.', m), ['owners'], 'either kind of apostrophe');
  assert.deepEqual(W.termsIn('The account\nholder called.', m), ['client'], 'across a line break');
  assert.deepEqual(W.wordParts('Our clients pay.', m), [{ text: 'Our ' }, { text: 'clients', id: 'client' }, { text: ' pay.' }]);
  assert.equal(W.wordMatcher([rule('r', 'x')]), null, 'no terms, no matcher');
  assert.deepEqual(W.wordParts('Any text', null), [{ text: 'Any text' }]);
});

test('part of a longer word, an address, a path and odd names are never matched', () => {
  // Value: protects=links, files and other words stay whole; fails_when=a mark splits "clientele", client@x.example or client.pdf, or a name with symbols breaks every card; why_new=new matcher; seam=none
  const m = W.wordMatcher([...terms, term('odd', 'C++ (legacy)'), term('one', 'A')]);
  for (const text of ['clientele', 'client@x.example', 'me@client.example', '/files/client/a', 'client.pdf', 'sub-client', 'client_id', 'a A']) {
    assert.deepEqual(W.termsIn(text, m), [], text);
  }
  assert.deepEqual(W.termsIn('A client.', m), ['client'], 'a full stop after it is fine');
  assert.deepEqual(W.termsIn('Uses C++ (legacy) still', m), ['odd']);
});

test('a rule belongs to the terms it says it applies to and the ones it names, once', () => {
  // Value: protects=the count and the list of rules on a term; fails_when=a rule linked by id only is lost, or one that also names the term counts twice; why_new=new screen; seam=none
  const items = [...terms, rule('r1', 'Clients pay in 30 days', ['client']), rule('r2', 'No work on Sundays', ['delivery']), rule('r3', 'A former client pays first')];
  const by = W.rulesByTerm(items);
  assert.deepEqual([...by].map(([id, rules]) => [id, rules.map((r) => r.id)]), [['client', ['r1']], ['delivery', ['r2']], ['former', ['r3']]]);
});

test('search needs every word, looks in meanings and other words, and puts a term’s own name first', () => {
  // Value: protects=finding an entry in a long list; fails_when=a match in a meaning hides the term itself, or an other word finds nothing; why_new=new search; seam=none
  const items = [rule('r1', 'Clients pay in 30 days'), ...terms];
  const ids = (q) => W.searchItems(items, q, items).map((i) => i.id);
  assert.deepEqual(ids('client'), ['client', 'former', 'r1']);
  assert.deepEqual(ids('customer'), ['client']);
  assert.deepEqual(ids('pays business'), ['client'], 'words in any order, in the meaning');
  assert.deepEqual(ids('nothing here'), []);
  assert.equal(ids('  ').length, items.length, 'nothing asked shows all');
});

test('a card marks each word once, leaves links and code alone, and an unmarked word stays plain', () => {
  // Value: protects=a readable card and a safe mark (a button never sits in a link); fails_when=every repeat is marked, a link gets a button in it, or muting "Former client" marks its "client"; why_new=new plugin; seam=a hand made tree; no_claim=drawing (dictionary-screen.electron)
  const tree = () => ({ type: 'root', children: [
    { type: 'paragraph', children: [
      { type: 'text', value: 'A client and a former client. ' },
      { type: 'link', children: [{ type: 'text', value: 'the client page' }] },
      { type: 'inlineCode', value: 'client' },
      { type: 'strong', children: [{ type: 'text', value: 'Client again, one delivery' }] }
    ] }
  ] });
  const run = (skip) => { const t = tree(); remarkWords({ words: { matcher: W.wordMatcher(terms), skip: new Set(skip) } })(t); return t.children[0].children; };
  const marked = (nodes) => nodes.flatMap((n) => (n.data?.hName === 'cth-word' ? [[n.value, n.data.hProperties.dataTerm]] : n.children ? marked(n.children) : []));
  const all = run([]);
  assert.deepEqual(marked(all), [['client', 'client'], ['former client', 'former'], ['delivery', 'delivery']]);
  assert.deepEqual(all.find((n) => n.type === 'link').children, [{ type: 'text', value: 'the client page' }]);
  assert.deepEqual(marked(run(['former'])), [['client', 'client'], ['delivery', 'delivery']]);
  const words = (nodes) => nodes.map((n) => n.value ?? words(n.children)).join('');
  assert.equal(words(run(['former', 'client'])), words(tree().children[0].children), 'no letter is lost');
});

test('only text the owner reads is marked: never a suspect card, a choice or a document', () => {
  // Value: protects=a suspect card opens nothing but its sources, and a click on a choice picks it; fails_when=marks reach either; why_new=owner 2026-12-22 (suspect cards); seam=source
  assert.match(read('src/renderer/src/components/FileChip.tsx'), /const suspectCard = useContext\(CardLinks\) !== null;\s*const words = useMarkWords\(marks && !suspectCard\);/);
  assert.match(read('src/renderer/src/components/AskAnswerFields.tsx'), /<FileText source=\{o\.label\} who=\{who\} \/>/);
  assert.doesNotMatch(read('src/renderer/src/components/FileTabView.tsx'), /marks/);
});
