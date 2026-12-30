'use strict';

/**
 * Which steps setup has (docs/designs/add-business-app-wide-steps.md).
 * Manager and Reliability set things for the whole app, so they are asked only
 * while no business is set up yet.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { firstScreen, setupSteps, stepAfter, stepBefore, draftStep } = loadTs('src/shared/setupSteps.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const wizard = read('src/renderer/src/components/OnboardingWizard.tsx');

test('the first business walks every step; another one is asked only about itself', () => {
  // Value: protects=owner 2026-12-23 (no app wide steps when adding a business) and a way to finish on every engine; fails_when=Manager or Reliability shows once the app is set up, the first setup loses one, or a flow has no last step; why_new=setup had one list for both; seam=setupSteps; no_claim=the drawn screens
  assert.deepEqual(setupSteps(false, true), ['business', 'details', 'team', 'orchestrator', 'permissions', 'ready']);
  assert.deepEqual(setupSteps(false, false), ['business', 'details', 'team', 'orchestrator', 'permissions']);
  for (const claude of [true, false]) assert.deepEqual(setupSteps(true, claude), ['business', 'details', 'team', 'ready']);
});

test('Next and Back walk the same list both ways, and the folder step belongs to the team', () => {
  // Value: protects=no dead or skipped step; fails_when=Next and Back disagree, or the folder step leads elsewhere; why_new=the order was written three times; seam=stepAfter, stepBefore; no_claim=none beyond protects
  for (const steps of [setupSteps(false, true), setupSteps(false, false), setupSteps(true, true)]) {
    steps.forEach((s, i) => {
      if (i + 1 < steps.length) assert.equal(stepAfter(steps, s), steps[i + 1]);
      if (i > 0) assert.equal(stepBefore(steps, s), steps[i - 1]);
    });
    assert.equal(stepAfter(steps, 'home'), stepAfter(steps, 'team'));
    assert.equal(stepBefore(steps, 'home'), 'team');
    assert.equal(stepAfter(steps, steps.at(-1)), steps.at(-1), 'the last step stays');
    assert.equal(stepBefore(steps, 'business'), 'business');
  }
});

test('a business left before the end goes on where its team can be seen', () => {
  // Value: protects=an unfinished setup can be finished, with the team the owner picks; fails_when=one reopens past Team (its picks and folders are not kept, so it bounced back or took the suggested team), on a step that is gone, or starts over; why_new=found clicking through at build, 2026-12-23; seam=draftStep; no_claim=none beyond protects
  for (const s of ['team', 'home', 'orchestrator', 'permissions', 'ready']) assert.equal(draftStep(s, true), 'team');
  for (const s of ['details', 'team', 'home', 'ready']) assert.equal(draftStep(s, false), 'details', 'left before Details asked for the public email');
  assert.equal(draftStep('details', true), 'details');
  for (const s of ['business', 'resume', '', undefined]) for (const d of [true, false]) assert.equal(draftStep(s, d), 'business');
});

test('once the app is set up, setup shows and saves no app wide setting', () => {
  // Value: protects=the engine, models and switches the owner already chose; fails_when=setup saves them for another business, or shows starting values as if they were the owner's; why_new=clicking Next moved every business to Opus (2026-12-23); seam=source of the wizard; no_claim=the drawn screens (clicked through at build)
  assert.match(wizard, /const \[appSetUp, setAppSetUp\] = useState\(!!add\);/);
  assert.match(wizard, /setStep\(stepAfter\(steps, step\)\);/, 'Next walks that list');
  assert.match(wizard, /'resume' : stepBefore\(steps, step\)\)/, 'and so does Back');
  assert.match(wizard, /businesses\.some\(\(b\) => b\.state === 'closed' \|\| b\.state === 'missing'\)/, 'a reset beside another business counts; the open row is the one being set up');
  assert.match(wizard, /\.\.\.\(appSetUp \? \{\} : \{ godProvider, godModel, \.\.\.teamDefaultsFromMichael\(config, godProvider, godModel\) \}\)/);
  assert.doesNotMatch(wizard, /install: patch/);
  assert.match(wizard, /setNotifications\(c\.notifications !== false\);/);
  assert.match(wizard, /setStrongKeepalive\(c\.strongKeepalive === true\);/);
  assert.match(wizard, /setOpenAtLogin\(login\);/);
});

test('Ready opens the office on another engine, with nothing about Claude to wait for', () => {
  // Value: protects=an owner whose Michael runs on another engine can finish; fails_when=Open the office waits for a Claude check that never runs; why_new=outside review 2026-12-23; seam=source of the wizard; no_claim=the drawn screen
  assert.match(wizard, /const waitsForClaude = onClaude && !\(add && claudeLogin === 'own'\);/);
  assert.match(wizard, /onClick=\{finish\} disabled=\{busy \|\| \(waitsForClaude && !engineReady\)\}/);
  assert.match(wizard, /\{step === 'ready' && !onClaude && \(/);
  assert.match(wizard, /if \(others \|\| onboardingEngineChoices\(\)/, 'an engine kept from an older version (Codex, Gemini) counts beside other businesses too');
  assert.match(wizard, /setGodModel\(c\.godModel \?\? providerPreset\(engine\)\.recommendedOrchestratorModel\)/, 'no saved model shows the one Michael runs on');
  // Not installed: Ready has no "check again", so Open the office looks again itself.
  assert.match(wizard, /if \(blocked && appSetUp\) blocked = engineBlocksOnboarding\(classifyEngineAvailability\(await probeEngines\(\), godProvider\)\);/);
  assert.match(wizard, /appSetUp \? 'onboarding\.errEngineNotInstalledReady' : 'onboarding\.errEngineNotInstalled'/);
  const en = JSON.parse(read('src/renderer/src/i18n/locales/en.json')).onboarding;
  assert.equal(en.readyOtherEngine, '{{godName}} runs on {{engine}}, as in your other businesses.');
});

test('someone who works in an office on another computer is asked nothing about a business', () => {
  // Value: protects=owner 2026-12-29: an employee gets everything from the office they join; fails_when=a new computer opens on the business questions while people can join, or Join an office sits among them again; why_new=joining was a small button on the first setup step; seam=firstScreen and source pins; no_claim=the drawn screen
  assert.equal(firstScreen({ adding: false, people: true }), 'start');
  assert.equal(firstScreen({ adding: true, people: true }), 'business', 'adding a business is always the owner');
  assert.equal(firstScreen({ adding: false, people: false }), 'business', 'nobody can join yet, so there is nothing to choose');
  const start = wizard.slice(wizard.indexOf("{step === 'start' && ("), wizard.indexOf('{!add && !preview && step === first'));
  assert.match(start, /window\.cth\.joinAnOffice\(\)/);
  assert.equal(wizard.split('joinAnOffice').length, 2, 'the only way to join is the first screen');
  assert.match(wizard, /step === 'business' \|\| step === 'resume' \? 'start' :/, 'Back leads to the choice');
});
