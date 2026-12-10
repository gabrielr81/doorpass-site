const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');
// Must match terms_version sent by the consent forms (doorpass-site #49). Keep the two in step.
const TERMS_VERSION = '2026-12-09';

test('legal pages: visible Last updated date with the terms_version the forms send, DRAFT only in a comment', () => {
  for (const f of ['terms.html', 'privacy.html']) {
    const s = readSite(f);
    assert.ok(s.includes(`Version ${TERMS_VERSION}`), `${f}: version matches terms_version ${TERMS_VERSION}`);
    assert.match(s, /<p class="updated"><strong>Last updated:<\/strong> December 9, 2026/);
    assert.match(s, /<!-- DRAFT pending legal review -->/);
    assert.doesNotMatch(s.replace(/<!--[\s\S]*?-->/g, ''), /DRAFT/i, `${f}: draft note not visible`);
  }
});

test('privacy covers the required topics', () => {
  const p = readSite('privacy.html');
  for (const t of ['Umami', 'does not use cookies', 'does not track you across other websites', 'does not store IP addresses', 'Stripe', 'Resend', 'Hostinger', 'n8n', 'CRM', 'We do not sell or share personal information', 'DoorPass never sees or stores card numbers', 'NRS 603A.340', 'under 13', 'gabriel@getrevenuecopilot.com', 'deletion']) assert.ok(p.includes(t), t);
});

test('terms match pricing and cover Stripe Connect and Nevada law', () => {
  const t = readSite('terms.html');
  for (const s of ['3% + $0.99', 'guest pays this fee', '$99 per month', '$499 per month plus a one-time $1,500 setup fee', 'Stripe fees are separate', 'Stripe Connect', 'State of <strong>Nevada</strong>', 'Acceptable use', 'Limitation of liability', 'Cancellation, pausing and deletion']) assert.ok(t.includes(s), s);
});
