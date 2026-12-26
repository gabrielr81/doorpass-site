const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');
// Must match terms_version sent by the consent forms (doorpass-site #49). Keep the two in step.
const TERMS_VERSION = '2026-12-26';

test('legal pages: visible Last updated date with the terms_version the forms send, DRAFT only in a comment', () => {
  for (const f of ['terms.html', 'privacy.html']) {
    const s = readSite(f);
    assert.ok(s.includes(`Version ${TERMS_VERSION}`), `${f}: version matches terms_version ${TERMS_VERSION}`);
    assert.match(s, /<p class="updated"><strong>Last updated:<\/strong> December 26, 2026/);
    assert.match(s, /<!-- DRAFT pending legal review -->/);
    assert.doesNotMatch(s.replace(/<!--[\s\S]*?-->/g, ''), /DRAFT/i, `${f}: draft note not visible`);
  }
});

test('privacy covers the required topics', () => {
  const p = readSite('privacy.html');
  for (const t of ['Umami', 'does not use cookies', 'does not track you across other websites', 'does not store IP addresses', 'Stripe', 'Resend', 'Hostinger', 'n8n', 'CRM', 'We do not sell or share personal information', 'DoorPass never sees or stores card numbers', 'NRS 603A.340', 'under 13', 'not offered through an app store', 'support@doorpass.vip', 'deletion', 'Global Privacy Control', 'authorized agent', 'Appeal', 'never shared with third parties or affiliates for their marketing', 'never used for face recognition']) assert.ok(p.includes(t), t);
});

test('terms match pricing and cover Stripe Connect, auto-renewal and Arizona law', () => {
  const t = readSite('terms.html');
  for (const s of ['3.5% + $1', 'guest pays this fee', '$249 per month', 'Stripe fees are separate', 'Stripe Connect', 'State of <strong>Arizona</strong>', 'renews automatically every month', 'cancel online at any time', 'Acceptable use', 'Limitation of liability', 'does not check a guest\'s age or identity', 'you are the business (or controller) and we are your service provider', 'one-time $1,500 setup fee', 'we keep our fee', 'Cancellation, pausing and deletion']) assert.ok(t.includes(s), s);
});

// Per Gabriel, Dec 16, 2026: nobody is named except Revenue Copilot LLC, and no personal email address.
test('no page, script or llms.txt names a person or a personal email', () => {
  const fs = require('fs');
  const path = require('path');
  const pub = path.join(__dirname, '..', 'public');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const hits = walk(pub).filter((f) => /\.(html|js|txt|xml|json)$/.test(f))
    .filter((f) => /Gabriel|Moses|Rodriguez|gabriel@/.test(fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')));
  assert.deepStrictEqual(hits.map((f) => path.relative(pub, f)), []);
  for (const f of ['terms.html', 'privacy.html']) assert.match(readSite(f), /Revenue Copilot LLC/);
});
