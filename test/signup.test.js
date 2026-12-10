const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { readSite, root } = require('./helpers');
const S = require('../public/js/signup.js');
const A = require('../public/js/signup-adapter.js');

// Flip to true in the PR that opens sign-up (README, "Opening /start").
const GATE_OPEN = false;

const flow = readSite('start/open.html');
const soon = readSite('start/index.html');
const nginx = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
const fakeStore = (init) => { const m = new Map(init ? [[S.STORE_KEY, JSON.stringify(init)]] : []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), raw: m }; };
const good = { name: 'Ana Ruiz', email: 'ana@club.co', venue: 'Club Uno' };
const consented = { ...good, consent_terms: 'yes', consent_at: '2026-12-10T06:00:00.000Z' };

test('step 1 asks name, email and venue plus the Terms/Privacy checkbox, and validates like n8n', () => {
  const step1 = flow.slice(flow.indexOf('data-step="details"'), flow.indexOf('data-step="plan"'));
  assert.deepStrictEqual([...step1.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]), ['name', 'email', 'venue', 'consent_terms']);
  assert.deepStrictEqual(S.validateDetails(consented), {});
  assert.ok(S.validateDetails(good).consent_terms, 'blocked without consent');
  assert.deepStrictEqual(Object.keys(S.validateDetails({ name: 'A', email: 'nope', venue: '' })), ['name', 'email', 'venue', 'consent_terms']);
  assert.ok(S.validateDetails({ ...good, email: 'a@b' }).email, 'needs a real domain');
});

test('step 2 plan cards: Basic, Hosted (most popular), Dedicated; consent is asked on step 1, not here', () => {
  const plans = [...flow.matchAll(/name="plan" value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(plans, ['basic', 'hosted', 'dedicated']);
  assert.match(flow, /pick-pop[\s\S]{0,200}Hosted[\s\S]{0,120}Most popular/);
  assert.ok(S.validatePlan({}).plan);
  assert.deepStrictEqual(S.validatePlan({ plan: 'basic' }), {});
  assert.deepStrictEqual(S.validatePlan({ plan: 'hosted' }), {});
  assert.deepStrictEqual(S.validatePlan({ plan: 'dedicated' }), {});
});

test('plan routing: Dedicated goes to the demo, Basic and Hosted sign up free first', () => {
  assert.deepStrictEqual(S.routePlan('dedicated', ''), { redirect: '/demo/?plan=dedicated' });
  assert.deepStrictEqual(S.routePlan('basic', ''), { submit: true, code: '', hostedLater: false });
  assert.deepStrictEqual(S.routePlan('hosted', ''), { submit: true, code: '', hostedLater: true });
  assert.ok(S.routePlan('gold').error);
});

test('trial code: ?code= only when well formed, shown as a note, sent to n8n', () => {
  assert.strictEqual(S.codeFromQuery('?code=dp-0a1b2c3d'), 'DP-0A1B2C3D');
  assert.strictEqual(S.codeFromQuery('?code=DP-<script>'), '');
  assert.deepStrictEqual(S.routePlan('hosted', 'DP-0A1B2C3D'), { submit: true, code: 'DP-0A1B2C3D', hostedLater: false });
  assert.strictEqual(S.loadState(fakeStore(), '?code=dp-0a1b2c3d').code, 'DP-0A1B2C3D');
  assert.strictEqual(S.loadState(fakeStore({ code: 'bad' }), '').code, undefined);
  assert.match(flow, /id="code-note"[^>]*hidden/);
  assert.ok(A.SIGNUP_FIELDS.includes('code'));
  assert.match(A.signupBody({ ...good, code: 'DP-0A1B2C3D' }).toString(), /code=DP-0A1B2C3D/);
});

test('state lives in sessionStorage and a saved step cannot skip ahead', () => {
  const st = fakeStore();
  S.saveState(st, { ...consented, plan: 'hosted', step: 'event', submitted: true, password: 'x' });
  assert.ok(!st.raw.get(S.STORE_KEY).includes('password'), 'only known keys are kept');
  assert.strictEqual(S.loadState(st, '').step, 'event');
  assert.strictEqual(S.loadState(fakeStore({ ...consented, step: 'payouts' }), '').step, 'plan', 'not submitted yet');
  assert.strictEqual(S.loadState(fakeStore({ step: 'payouts', submitted: true }), '').step, 'details');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=dedicated').plan, 'dedicated');
  const broken = { getItem: () => '{oops', setItem: () => { throw new Error('private'); } };
  assert.strictEqual(S.loadState(broken, '').step, 'details');
  S.saveState(broken, good);
});

test('sign-up posts the exact fields to the existing Basic webhook and reads JSON', async () => {
  assert.strictEqual(A.SIGNUP_ENDPOINT, 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-basic-signup');
  const body = A.signupBody({ ...good, tz: 'Europe/Paris', venue_type: 'disco' });
  assert.deepStrictEqual([...body.keys()], [...A.SIGNUP_FIELDS, ...A.CONSENT_FIELDS]);
  assert.strictEqual(body.get('tz'), 'America/Los_Angeles');
  assert.strictEqual(body.get('venue_type'), 'other');
  assert.strictEqual(body.get('agree'), 'yes');
  let call;
  const ok = await A.adapter.submitSignup(good, async (url, opts) => { call = { url, opts }; return { ok: true, json: async () => ({ ok: true }) }; });
  assert.deepStrictEqual(ok, { ok: true });
  assert.strictEqual(call.url, A.SIGNUP_ENDPOINT);
  assert.strictEqual(call.opts.method, 'POST');
  assert.strictEqual(call.opts.headers.Accept, 'application/json');
  assert.deepStrictEqual(await A.adapter.submitSignup(good, async () => ({ ok: true, json: async () => ({ ok: false, error: 'Too many sign-ups.' }) })), { ok: false, error: 'Too many sign-ups.' });
  assert.deepStrictEqual(await A.adapter.submitSignup(good, async () => { throw new Error('offline'); }), { ok: false, error: A.SIGNUP_FAIL });
});

test('backend gaps answer unsupported instead of calling invented endpoints', async () => {
  for (const fn of ['confirmCode', 'resumeSetup', 'saveSetup', 'payoutsLink', 'hostedUpgrade']) {
    assert.deepStrictEqual(await A.adapter[fn](), { ok: false, unsupported: true }, fn);
  }
  const src = readSite('js/signup-adapter.js').replace(/^\s*\/\/.*$/gm, '');  // code only, not comments
  assert.deepStrictEqual([...new Set(src.match(/\/webhook\/[a-z-]+/g))], ['/webhook/doorpass-basic-signup']);
  assert.doesNotMatch(readSite('js/signup.js'), /fetch\(|webhook/, 'the flow only talks to the adapter');
});

test('flow page: progress, back buttons, accessible errors, mobile inputs, no inline script', () => {
  assert.match(flow, /id="signup-progress"/);
  assert.match(flow, /aria-live="polite"/);
  for (const step of S.STEPS) assert.match(flow, new RegExp(`data-step="${step}"`), step);
  assert.ok((flow.match(/data-back/g) || []).length >= 4);
  assert.match(flow, /aria-describedby="err-name"/);
  assert.match(flow, /name="website"[^>]*tabindex="-1"/, 'honeypot');
  assert.match(flow, /3% \+ \$0\.99/, 'the fee is stated before sign-up');
  assert.match(flow, /<script src="\/js\/signup-adapter\.js" defer><\/script>\s*<script src="\/js\/signup\.js" defer><\/script>/);
  assert.doesNotMatch(flow, /<script>|style="/);
  const css = readSite('css/styles.css');
  assert.match(css, /\.signup-page \.sticky-cta, \.demo-page \.sticky-cta \{ display: none; \}/, 'no floating button on sign-up');
  assert.match(css, /\.signup-card input, \.signup-card select \{ font-size: 1rem; min-height: 48px; \}/);
});

test('CTAs: Get started goes to /start/, Book a demo and Dedicated go to /demo/', () => {
  const pub = path.join(root, 'public');
  const pages = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.html')) pages.push(p); } };
  walk(pub);
  for (const p of pages) {
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(Get started|Book a demo)<\/a>/g)) {
      const want = m[2] === 'Get started' ? /^\/start\/(\?plan=(basic|hosted))?$/ : /^\/demo\/(\?plan=dedicated)?$/;
      assert.match(m[1], want, `${path.relative(pub, p)}: ${m[0]}`);
    }
  }
  const home = readSite('index.html');
  assert.match(home, /href="\/demo\/\?plan=dedicated"[^>]*>Book a demo/);
  const demo = readSite('demo/index.html');
  assert.match(demo, /<form id="request-form"[^>]*data-mode="demo"/);
  assert.match(demo, /action="https:\/\/n8n-k7si\.srv2090917\.hstgr\.cloud\/webhook\/doorpass-request"/);
});

test(`gate ${GATE_OPEN ? 'ON (open)' : 'OFF (parked)'}: /start/ ${GATE_OPEN ? 'serves the flow' : 'is coming-soon and the flow file is redirected'}`, () => {
  const parked = /^\s*location = \/start\/open\.html \{ return 302 \/start\/; \}/m;
  const open = /^\s*location = \/start\/ \{ include \/etc\/nginx\/security-headers\.conf; add_header Cache-Control "no-cache"; try_files \/start\/open\.html =404; \}/m;
  const openCommented = /^\s*# location = \/start\/ \{[^\n]*try_files \/start\/open\.html =404; \}/m;
  if (GATE_OPEN) {
    assert.match(nginx, open); assert.doesNotMatch(nginx, parked);
  } else {
    assert.match(nginx, parked); assert.match(nginx, openCommented); assert.doesNotMatch(nginx, open);
    assert.match(soon, /<h1>Online sign-up opens soon<\/h1>/);
    assert.doesNotMatch(soon, /<form|<input|signup\.js|webhook/);
    assert.match(soon, /href="\/demo\/"/);
  }
  assert.match(flow, /noindex/, 'kept out of search either way');
  assert.ok(!readSite('sitemap.xml').includes('/start'));
});

test('check-email page exists and is not indexed', () => {
  const page = readSite('start/check-email.html');
  assert.match(page, /<h1>Check your email<\/h1>/);
  assert.match(page, /noindex/);
});
