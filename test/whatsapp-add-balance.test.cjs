'use strict';

/**
 * A Send refused for balance keeps its kind on the card, which then offers Add
 * balance in Bird as its lead button until the next Send or Copy
 * (docs/designs/whatsapp-setup-review.md, E3, DR-9).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { MailApprovals } = loadTs('src/main/mailApprovals.ts');
const { showsAddBalance } = loadTs('src/shared/mailProposals.ts');
const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

function store(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-wa-bal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new MailApprovals({
    path: path.join(dir, 'p.json'), send: () => true, remember: () => {}, toast: () => {}, agentName: (id) => id,
    godId: () => 'god', changed: () => {}, onDecision: () => {}, now: () => 1000
  });
}
const suggest = (s) => s.fileWhatsApp({ agentId: 'ana', contact: '+15551112222', name: 'Dana', text: 'See you at 3', why: 'time', lastInboundAt: 900 });

test('the kind is kept, replaced by a later failure, left unset without one, and cleared by Send or Copy', (t) => {
  // Value: protects=no stale Add funds button; fails_when=the kind is not stored, replaced or cleared; why_new=new field; seam=none; no_claim=Bird's 402 shape (classify tests)
  const s = store(t);
  const p = suggest(s);
  s.takeWhatsApp(p.id, 'send');
  s.whatsappSendFailed(p.id, 'Add funds in Bird to send from the office.', 'wallet');
  assert.equal(s.get(p.id).sendErrorKind, 'wallet');
  assert.equal(showsAddBalance(s.get(p.id)), true);
  s.takeWhatsApp(p.id, 'send');
  assert.equal(s.get(p.id).sendErrorKind, undefined, 'a new Send clears it');
  s.whatsappSendFailed(p.id, 'Bird could not be reached.', 'network');
  assert.equal(s.get(p.id).sendErrorKind, 'network', 'a later failure replaces it');
  assert.equal(showsAddBalance(s.get(p.id)), false);
  s.takeWhatsApp(p.id, 'send');
  s.whatsappSendFailed(p.id, 'WhatsApp is not connected right now.');
  assert.equal(s.get(p.id).sendErrorKind, undefined, 'no kind, no field');
  s.takeWhatsApp(p.id, 'send');
  s.whatsappSendFailed(p.id, 'Add funds in Bird.', 'wallet');
  const copied = s.takeWhatsApp(p.id, 'copy');
  assert.equal(copied.proposal.sendErrorKind, undefined, 'Copy clears it');
  assert.equal(showsAddBalance({ channel: 'email', sendErrorKind: 'wallet' }), false, 'never on an email card');
});

test('the Bird kind reaches the card, which leads with Add funds and shows the address if it will not open', () => {
  // Value: protects=the owner sees Add funds after a balance refusal; fails_when=index.ts drops the kind or the card is not wired; why_new=OVE-3; seam=none; no_claim=the rendered card
  assert.match(read('src/main/index.ts'), /mailApprovals\.whatsappSendFailed\(id, words, kind\);/);
  const card = read('src/renderer/src/components/WhatsAppSuggestionCard.tsx');
  assert.match(card, /const addBalance = !EMPLOYEE && showsAddBalance\(p\);/);
  assert.match(card, /\{addBalance && <PixelButton variant="primary" size="sm" onClick=\{openBilling\}>\{t\('askMe\.waAddBalance'\)\}<\/PixelButton>\}/);
  assert.match(card, /window\.cth\.openExternal\(BIRD_BILLING_URL\)/);
  assert.match(card, /\{addBalance && openFailed && <OpenFailed url=\{BIRD_BILLING_URL\} \/>\}/);
  assert.match(card, /<PixelButton variant=\{addBalance \? 'secondary' : 'primary'\} size="sm" disabled=\{busy \|\| !text\.trim\(\)\} onClick=\{\(\) => void decide\('send'\)\}>/);
  assert.equal(JSON.parse(read('src/renderer/src/i18n/locales/en.json')).askMe.waAddBalance, 'Add funds in Bird');
});
