const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { findings, declared } = require('../tools/guard-prices.js');
const f = (filename, patch, more = {}) => ({ filename, status: 'modified', changes: 2, patch, ...more });

test('guard flags prices, legal pages, sign-up and removed tests', () => {
  assert.strictEqual(findings([f('public/index.html', '@@ -1 +1 @@\n-<span>$249</span>\n+<span>$99</span>')]).length, 1);
  assert.strictEqual(findings([f('public/index.html', '-3.5% + $1')]).length, 1);
  for (const n of ['public/terms.html', 'public/privacy.html', 'public/start/open.html', 'public/js/signup.js', 'public/js/pricing-calc.js']) assert.strictEqual(findings([f(n, '+x')]).length, 1, n);
  assert.strictEqual(findings([f('public/old.html', '', { previous_filename: 'public/terms.html', status: 'renamed' })]).length, 1);
  assert.strictEqual(findings([f('test/content.test.js', '-x', { status: 'removed' })]).length, 1);
  assert.strictEqual(findings([f('.github/workflows/guard.yml', '-x', { status: 'removed' })]).length, 1);
  assert.strictEqual(findings([f('public/index.html', undefined)]).length, 1, 'a file too large to read is flagged');
});
test('guard stays quiet for ordinary changes', () => {
  assert.deepStrictEqual(findings([f('public/index.html', '@@ -1,2 +1,2 @@\n <b>$249</b>\n-<h2>Old</h2>\n+<h2>New</h2>'), f('public/css/styles.css', '+a { width: 50% }'), f('README.md', '+$249')]), []);
});
test('only a clear yes in the description lets a price change through', () => {
  assert.ok(declared('Text\nChanges prices, terms or sign-up: yes\n'));
  assert.ok(declared('- **Changes prices, terms or sign-up:** Yes, approved'));
  assert.ok(!declared('Changes prices, terms or sign-up: no'));
  assert.ok(!declared('') && !declared(null));
});
test('the guard runs main’s copy and never the pull request’s code', () => {
  const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/guard.yml'), 'utf8');
  assert.match(yml, /^  pull_request:$/m); // pull_request_target never started here
  assert.match(yml, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.doesNotMatch(yml, /pull_request\.head|write/);
});
