'use strict';
// The add on's Python copy of the fixed patterns must read every shared example
// exactly as the app's own dataClasses.ts does. Run from the app's project root:
//   node --test tools/drawerrr-guard/tests/parity.test.cjs
// Needs python3 on the PATH. The examples: every string in the app's own
// test/data-classes.test.cjs, plus tools/drawerrr-guard/tests/parity_examples.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ts = require(require.resolve('typescript', { paths: [process.cwd()] }));

const ROOT = process.cwd();
const HERE = __dirname;
const loadTs = require(path.join(ROOT, 'test/load-ts.cjs'));
const D = loadTs('src/shared/dataClasses.ts');

function stringsIn(file) {
  const src = fs.readFileSync(file, 'utf8');
  const sc = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, src);
  const out = [];
  for (let k = sc.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = sc.scan()) {
    if (k === ts.SyntaxKind.StringLiteral || k === ts.SyntaxKind.NoSubstitutionTemplateLiteral) out.push(sc.getTokenValue());
  }
  return out;
}

test('the Python copy blanks and flags every example exactly as the app does', () => {
  const own = JSON.parse(fs.readFileSync(path.join(HERE, 'parity_examples.json'), 'utf8'));
  const texts = [...new Set([...stringsIn(path.join(ROOT, 'test/data-classes.test.cjs')), ...own].filter((s) => s.length >= 3))];
  const r = spawnSync('python3', ['-I', '-B', path.join(HERE, 'parity_run.py')], { input: JSON.stringify(texts), encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, r.stderr);
  const py = JSON.parse(r.stdout);
  const diffs = [];
  texts.forEach((t, i) => {
    const js = { blank: D.blankFixed(t), hit: D.fixedHit(t) };
    if (js.blank !== py[i].blank || js.hit !== py[i].hit) diffs.push({ text: t, js, py: py[i] });
  });
  assert.ok(texts.length > 100, `only ${texts.length} examples`);
  assert.deepEqual(diffs.slice(0, 10), [], `${diffs.length} of ${texts.length} differ`);
});
