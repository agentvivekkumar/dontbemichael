'use strict';

/**
 * Onboarding step titles must count the steps the owner actually walks.
 *
 * The numbers ("STEP 2 OF 6") are typed by hand into translated strings, while
 * the real order lives in the step list (setupSteps.ts). The two drifted
 * once already: a step was added in front and "Meet your office" was never
 * numbered, so every later title showed the wrong step, out of the wrong total.
 * This reads the order from the list and checks every locale against it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ORDER = require('./load-ts.cjs')('src/shared/setupSteps.ts').setupSteps(false, true);

const STEP_RE = {
  en: /^Step (\d+) of (\d+) · /
};

// The step indicator shows "Step N of M" (onboarding.stepOf) beside a title
// per step (onboarding.stepTitle); the old "Step N of M · Title" strings are gone.
for (const locale of Object.keys(STEP_RE)) {
  test(`${locale}: every step has a title, and the counter takes its position and the total`, () => {
    const file = path.join(root, 'src/renderer/src/i18n/locales', `${locale}.json`);
    const onboarding = JSON.parse(fs.readFileSync(file, 'utf8')).onboarding;
    for (const step of ORDER) assert.equal(typeof onboarding.stepTitle[step], 'string', `${locale}: no title for step "${step}"`);
    assert.match(onboarding.stepOf, /\{\{n\}\}/, `${locale}: stepOf has its position`);
    assert.match(onboarding.stepOf, /\{\{total\}\}/, `${locale}: stepOf has the total`);
  });
}
