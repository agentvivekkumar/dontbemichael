'use strict';

/**
 * The card for a member's ask (docs/designs/plain-member-asks.md, 3): the title
 * says what would be lost, and shell text stays under See details.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const loadTs = require('./load-ts.cjs');

// The card reads only the member's name from the store; the portrait is not under test.
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === '@/store/store' ? 'stub:store' : req.startsWith('@/') ? 'stub:scene' : resolve.call(this, req, ...rest); };
require.cache['stub:scene'] = { id: 'stub:scene', filename: 'stub:scene', loaded: true, exports: new Proxy({}, { get: () => () => null }) };
require.cache['stub:store'] = { id: 'stub:store', filename: 'stub:store', loaded: true, exports: { useStore: (f) => f({ agents: [], restorableAgents: [] }) } };

loadTs('src/renderer/src/i18n/index.ts');
const { MemberAskCards, folderText } = loadTs('src/renderer/src/components/MemberAskCards.tsx');
const { LOSS_KINDS } = loadTs('src/shared/lossList.ts');

const base = { id: 'a', agentId: 'Nick', tool: 'Bash', key: 'k', cwd: '/w', command: 'git -C /o/website reset --hard', says: 'Use Bash', outside: false, state: 'waiting', created: 1 };
const text = (a) => renderToStaticMarkup(createElement(MemberAskCards, { asks: [{ ...base, ...a }], refresh() {} }))
  .replace(/<[^>]+>/g, '|').replace(/&#x27;/g, "'").replace(/\|+/g, '|');

test('a loss reads in plain words before any check answers, with two buttons', () => {
  // Value: protects=an owner who never reads commands can decide; fails_when=shell text, Use Bash or an Always button is on the card, or a kind has no words; why_new=owner 2026-12-22; seam=server render, details closed; no_claim=layout
  for (const kind of LOSS_KINDS) {
    for (const where of [undefined, '/o/website']) {
      const t = text({ losses: [{ kind, where }] });
      assert.match(t, /\|Nick wants to [a-z ]+\|/, kind);
      assert.match(t, /You'd lose: [a-z][^|]+\. This can't be undone\./, kind);
      assert.doesNotMatch(t, /memberAsk\.|Use Bash|git |Always|[\u2013\u2014]| - /, kind);
      assert.match(t, /Don't allow\|Allow\|/);
    }
  }
  assert.match(text({ losses: [{ kind: 'unsaved', where: '/o/website' }] }), /any changes in the website folder that were not saved yet/);
  assert.match(text({ losses: [{ kind: 'folder', where: '/o/a' }, { kind: 'folder', where: 'C:\\o\\b' }] }), /everything in the a and b folders/);
  assert.match(text({ losses: [{ kind: 'data' }, { kind: 'history', where: '/o/website' }] }), /You'd lose: the records it removes and earlier versions in the website folder\. This can't/);
  assert.match(text({ losses: [{ kind: 'unsaved', where: '/o/website' }], plain: 'Puts the files back.' }), /Puts the files back\./);
});

test('a connector and a command outside the limits keep their own card', () => {
  // Value: protects=asks that are not losses still read plainly; fails_when=they claim a loss or lose their title; why_new=card rewrite; seam=server render; no_claim=none beyond protects
  assert.match(text({ tool: 'mcp__claude_ai_Drive__create_file', says: 'Use create file (Drive)' }), /Nick wants to use create file \(Drive\)/);
  const out = text({ outside: true, says: 'List the folder' });
  assert.match(out, /Runs outside Nick's usual limits\./);
  assert.match(out, /List the folder/);
  assert.doesNotMatch(out, /You'd lose/);
});

test('See details names every folder in full, and says so when it can not be known', () => {
  // Value: protects=issue 895, the owner is never shown the member's own folder as the one that would go; fails_when=a second folder is left out, or an unknown one shows the member's folder alone; why_new=owner 2026-12-30; seam=the line's text; no_claim=layout
  const { t } = require('i18next').default ?? require('i18next');
  const line = (losses) => folderText({ ...base, losses }, 'Nick', t);
  assert.equal(line([{ kind: 'folder', where: '/o/a' }, { kind: 'folder', where: '/o/b' }, { kind: 'many', where: '/o/a' }]), '/o/a\n/o/b');
  assert.equal(line([{ kind: 'folder' }]), "Can't be known before it runs. Nick is in /w");
  assert.equal(line([{ kind: 'folder', where: '/o/a' }, { kind: 'many' }]), "/o/a\nAnother one can't be known before it runs. Nick is in /w");
  // A database has no folder, and an ask that loses nothing shows where it runs.
  assert.equal(line([{ kind: 'data' }]), '/w');
  assert.equal(line(undefined), '/w');
});
