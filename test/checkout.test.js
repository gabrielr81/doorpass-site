const test = require('node:test');
const assert = require('node:assert');
const { readSite, read } = require('./helpers');
const { startCheckout, signUp, HOSTED_ENDPOINT } = require('../public/js/main.js');

const fd = (over = {}) => {
  const f = new FormData();
  const base = { name: 'Ana', venue: 'Club', email: 'a@b.co', phone: '', venue_type: 'Nightclub', capacity: '500-and-under', plan: 'hosted', website: '' };
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
  return f;
};
const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

const SECRET = 'cs_test_a1B2_secret_c3D4';
const KEY = 'pk_test_abc123';
const embedded = (over = {}) => async () => ({ ok: true, status: 200, json: async () => ({ clientSecret: SECRET, publishableKey: KEY, ...over }) });

test('Hosted asks n8n for an embedded session (JSON, no hosted flag)', async () => {
  assert.strictEqual(HOSTED_ENDPOINT, 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout');
  let url, opts;
  const r = await startCheckout(fd(), async (u, o) => { url = u; opts = o; return { ok: true, status: 200, json: async () => ({ clientSecret: SECRET, publishableKey: KEY }) }; });
  assert.strictEqual(url, HOSTED_ENDPOINT);
  assert.strictEqual(opts.headers.Accept, 'application/json');
  const sent = new URLSearchParams(opts.body);
  assert.strictEqual(sent.get('plan'), 'hosted'); assert.strictEqual(sent.get('source'), 'doorpass.vip'); assert.strictEqual(sent.get('website'), null);
  assert.strictEqual(sent.get('hosted'), null, 'the embedded request has no hosted field');
  assert.deepStrictEqual(r, { ok: true, clientSecret: SECRET, publishableKey: KEY });
});

test('a malformed client secret or publishable key is never mounted', async () => {
  for (const bad of [{ clientSecret: 'cs_test_nosecret' }, { clientSecret: 'x_secret_y' }, { clientSecret: 'cs_prod_a_secret_b' }, { clientSecret: 'cs_test_a_secret_b<script>' }, { clientSecret: 42 }, { clientSecret: '' }, { publishableKey: 'sk_test_abc' }, { publishableKey: 'pk_prod_abc' }, { publishableKey: '' }, { publishableKey: null }]) {
    assert.strictEqual((await startCheckout(fd(), embedded(bad))).ok, false, JSON.stringify(bad));
  }
  assert.deepStrictEqual(await startCheckout(fd(), reply(200, {})), { ok: false });
});

test('the embedded request never accepts a url reply; only the hosted fallback does', async () => {
  const url = 'https://checkout.stripe.com/c/pay/cs_test_1';
  assert.strictEqual((await startCheckout(fd(), reply(200, { url }))).ok, false);
  assert.deepStrictEqual(await startCheckout(fd(), reply(200, { url }), undefined, { hosted: true }), { ok: true, url });
});

test('the hosted fallback adds hosted=1 and follows only a checkout.stripe.com url', async () => {
  let opts;
  const r = await startCheckout(fd(), async (u, o) => { opts = o; return { ok: true, status: 200, json: async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) }; }, undefined, { hosted: true });
  assert.strictEqual(new URLSearchParams(opts.body).get('hosted'), '1');
  assert.strictEqual(opts.headers.Accept, 'application/json');
  assert.strictEqual(r.ok, true);
  for (const evil of ['https://evil.example/pay', 'http://checkout.stripe.com/c/x', 'https://checkout.stripe.com.evil.example/x', 'javascript:alert(1)', '//checkout.stripe.com/x']) {
    assert.strictEqual((await startCheckout(fd(), reply(200, { url: evil }), undefined, { hosted: true })).ok, false, evil);
  }
  assert.strictEqual((await startCheckout(fd(), reply(200, { clientSecret: SECRET, publishableKey: KEY }), undefined, { hosted: true })).ok, false);
});

test('a non-JSON reply is not mounted', async () => {
  const r = await startCheckout(fd(), async () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } }));
  assert.deepStrictEqual(r, { ok: false });
});

test('submit: Hosted mounts the embedded session and never navigates', async () => {
  const calls = []; const assigned = [];
  const mounted = [];
  const r = await signUp(fd(), {
    fetchImpl: async (u, o) => { calls.push(o); return { ok: true, status: 200, json: async () => ({ clientSecret: SECRET, publishableKey: KEY }) }; },
    embed: { mountCheckout: (session, opts) => { mounted.push(session); return { ok: true, destroy() {} }; } },
    assign: (u) => assigned.push(u),
  });
  assert.deepStrictEqual(r, { ok: true, mode: 'embedded' });
  assert.deepStrictEqual(mounted, [{ clientSecret: SECRET, publishableKey: KEY }]);
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(assigned, []);
});

test('submit: Stripe.js blocked gives one hosted fallback request, then a redirect to checkout.stripe.com only', async () => {
  const bodies = []; const assigned = [];
  const fetchImpl = async (u, o) => {
    bodies.push(new URLSearchParams(o.body));
    return { ok: true, status: 200, json: async () => (bodies.length === 1 ? { clientSecret: SECRET, publishableKey: KEY } : { url: 'https://checkout.stripe.com/c/pay/cs_test_9' }) };
  };
  const r = await signUp(fd(), { fetchImpl, embed: { mountCheckout: () => ({ ok: false }) }, assign: (u) => assigned.push(u) });
  assert.deepStrictEqual(r, { ok: true, mode: 'hosted' });
  assert.strictEqual(bodies.length, 2);
  assert.strictEqual(bodies[0].get('hosted'), null);
  assert.strictEqual(bodies[1].get('hosted'), '1');
  assert.deepStrictEqual(assigned, ['https://checkout.stripe.com/c/pay/cs_test_9']);
});

test('submit: embedded script missing (ad blocker) goes straight to the hosted fallback', async () => {
  const bodies = []; const assigned = [];
  const fetchImpl = async (u, o) => { bodies.push(new URLSearchParams(o.body)); return { ok: true, status: 200, json: async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_9' }) }; };
  const r = await signUp(fd(), { fetchImpl, embed: undefined, assign: (u) => assigned.push(u) });
  assert.deepStrictEqual(r, { ok: true, mode: 'hosted' });
  assert.strictEqual(bodies.length, 1);
  assert.strictEqual(bodies[0].get('hosted'), '1');
  assert.deepStrictEqual(assigned, ['https://checkout.stripe.com/c/pay/cs_test_9']);
});

test('submit: a failed fallback is an error, not a blank form, and never navigates', async () => {
  const assigned = [];
  const r = await signUp(fd(), { fetchImpl: reply(500, {}), embed: undefined, assign: (u) => assigned.push(u) });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(assigned, []);
});

test('submit: the over-500 message from n8n is passed through', async () => {
  const r = await signUp(fd(), { fetchImpl: reply(400, { error: 'Over 500 capacity is Dedicated.' }), embed: { mountCheckout: () => { throw new Error('no'); } }, assign: () => { throw new Error('no'); } });
  assert.deepStrictEqual(r, { ok: false, error: 'Over 500 capacity is Dedicated.' });
});

test('submit: the honeypot sends nothing and goes to thanks', async () => {
  let calls = 0; const assigned = [];
  const r = await signUp(fd({ website: 'x' }), { fetchImpl: async () => { calls++; }, embed: undefined, assign: (u) => assigned.push(u) });
  assert.strictEqual(calls, 0);
  assert.deepStrictEqual(assigned, ['/thanks.html']);
  assert.strictEqual(r.ok, true);
});

test('submit: a mount that reports onError and fails gets exactly one hosted fallback', async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return { ok: true, status: 200, json: async () => (n === 1 ? { clientSecret: SECRET, publishableKey: KEY } : { url: 'https://checkout.stripe.com/c/pay/cs_test_9' }) }; };
  const assigned = [];
  const r = await signUp(fd(), { fetchImpl, embed: { mountCheckout: (s, o) => { o.onError(new Error('x')); return { ok: false }; } }, assign: (u) => assigned.push(u) });
  assert.strictEqual(n, 2);
  assert.strictEqual(assigned.length, 1);
  assert.strictEqual(r.mode, 'hosted');
});

test('the webhook\'s own message is shown (for example, over 500 capacity)', async () => {
  const r = await startCheckout(fd(), reply(400, { error: 'Over 500 capacity is Dedicated.' }));
  assert.deepStrictEqual(r, { ok: false, error: 'Over 500 capacity is Dedicated.' });
});

test('network failure and honeypot never throw', async () => {
  assert.deepStrictEqual(await startCheckout(fd(), async () => { throw new Error('down'); }), { ok: false });
  let calls = 0;
  assert.deepStrictEqual(await startCheckout(fd({ website: 'x' }), async () => { calls++; }), { ok: true, url: '/thanks.html' });
  assert.strictEqual(calls, 0);
});

test('welcome page after payment', () => {
  const w = readSite('welcome.html');
  assert.ok(w.includes("You're in. Check your email for your sign-in link."));
  assert.ok(w.includes('Payment received. Your sign-in link arrives by email in about 2 minutes.'));
  assert.match(w, /<meta name="robots" content="noindex">/);
  assert.match(w, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.doesNotMatch(w, /<script(?![^>]*src=)|style="/, 'no inline script or style (CSP)');
  assert.doesNotMatch(w, /js\.stripe\.com/);
  assert.ok(w.includes('Sign in to your DoorPass, then open Billing'));
  assert.match(w, /href="\/billing"/);
  assert.ok(!readSite('sitemap.xml').includes('welcome'));
});

test('/billing goes to the Stripe customer portal login', () => {
  assert.match(read('nginx.conf'), /location ~\* \^\/billing\/\?\$ \{ return 302 https:\/\/billing\.stripe\.com\/p\/login\/[A-Za-z0-9_]+; \}/);
});

test('without JavaScript a Hosted request is not told it is signed up', () => {
  const t = readSite('thanks.html');
  assert.ok(!t.includes("You're in."), 'no "You\'re in" before payment');
  assert.ok(t.includes("We'll email you a link to pay and finish your sign-up."));
});

test('a client secret with percent-encoded token characters is accepted unchanged', async () => {
  const s = 'cs_test_a1B2c3D4e5F6g7H8_secret_fidnd2hqcWB%2FdXFsXwq%2BcT5ph';
  assert.deepStrictEqual(await startCheckout(fd(), embedded({ clientSecret: s })), { ok: true, clientSecret: s, publishableKey: KEY });
});

test('a client secret with a lone % or bad percent escape or unsafe characters is rejected', async () => {
  for (const tok of ['abc%', 'abc%zz', 'abc%2', 'ab"c', 'ab c', 'ab<c', 'ab/c']) {
    assert.strictEqual((await startCheckout(fd(), embedded({ clientSecret: 'cs_test_a1B2_secret_' + tok }))).ok, false, tok);
  }
});
