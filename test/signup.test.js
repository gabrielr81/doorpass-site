const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { readSite, root } = require('./helpers');
const S = require('../public/js/signup.js');
const A = require('../public/js/signup-adapter.js');
const M = require('../public/js/main.js');

// 'parked' → 'preview' (Dec 11, 2026, live $1 test) → 'open' in the PR that opens sign-up (README, "Opening /start").
const GATE = 'open';
const GATE_OPEN = GATE === 'open';

const flow = readSite('start/open.html');
const soon = readSite('start/index.html');
const nginx = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
const fakeStore = (init) => { const m = new Map(init ? [[S.STORE_KEY, JSON.stringify(init)]] : []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), raw: m }; };
const good = { name: 'Ana Ruiz', email: 'ana@club.co', venue: 'Club Uno' };
const consented = { ...good, consent_terms: 'yes', consent_at: '2026-12-10T06:00:00.000Z' };

test('step 1 asks name, email, optional phone and venue plus the Terms/Privacy checkbox, and validates like n8n', () => {
  const step1 = flow.slice(flow.indexOf('data-step="details"'), flow.indexOf('data-step="plan"'));
  assert.deepStrictEqual([...step1.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]), ['name', 'email', 'phone', 'venue', 'consent_terms']);
  assert.match(step1, /id="su-phone"[^>]*type="tel"[^>]*autocomplete="tel"[^>]*maxlength="30"/);
  assert.match(step1, /Mobile phone/);
  assert.doesNotMatch(step1, /id="su-phone"[^>]*required/);
  assert.deepStrictEqual(S.validateDetails(consented), {});
  assert.deepStrictEqual(S.validateDetails({ ...consented, phone: '' }), {}, 'empty phone does not block');
  assert.ok(S.validateDetails(good).consent_terms, 'blocked without consent');
  assert.deepStrictEqual(Object.keys(S.validateDetails({ name: 'A', email: 'nope', venue: '' })), ['name', 'email', 'venue', 'consent_terms']);
  assert.ok(S.validateDetails({ ...good, email: 'a@b' }).email, 'needs a real domain');
});

test('step 2 plan cards: Free Upfront and Monthly; consent is asked on step 1, not here', () => {
  const plans = [...flow.matchAll(/name="plan" value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(plans, ['free_upfront', 'monthly']);
  assert.match(flow, /pick-pop[\s\S]{0,240}Monthly Subscription[\s\S]{0,120}Keep the fee/);
  assert.ok(S.validatePlan({}).plan);
  assert.deepStrictEqual(S.validatePlan({ plan: 'free_upfront' }), {});
  assert.deepStrictEqual(S.validatePlan({ plan: 'monthly' }), {});
  assert.deepStrictEqual(S.validatePlan({ plan: 'basic' }), {}, 'old basic maps to Free Upfront');
  assert.deepStrictEqual(S.validatePlan({ plan: 'hosted' }), {}, 'old hosted maps to Monthly');
  assert.ok(S.validatePlan({ plan: 'dedicated' }).plan);
});

test('plan routing: Free Upfront and Monthly both sign up now; Monthly billing waits until the last step', () => {
  assert.deepStrictEqual(S.routePlan('free_upfront', ''), { submit: true, code: '', hostedLater: false, plan: 'free_upfront' });
  assert.deepStrictEqual(S.routePlan('monthly', ''), { submit: true, code: '', hostedLater: true, plan: 'monthly' });
  assert.deepStrictEqual(S.routePlan('basic', ''), { submit: true, code: '', hostedLater: false, plan: 'free_upfront' });
  assert.deepStrictEqual(S.routePlan('hosted', ''), { submit: true, code: '', hostedLater: true, plan: 'monthly' });
  assert.ok(S.routePlan('dedicated').error);
  assert.ok(S.routePlan('gold').error);
});

test('trial code: ?code= only when well formed, shown as a note, sent to n8n', () => {
  assert.strictEqual(S.codeFromQuery('?code=dp-0a1b2c3d'), 'DP-0A1B2C3D');
  assert.strictEqual(S.codeFromQuery('?code=DP-<script>'), '');
  assert.deepStrictEqual(S.routePlan('monthly', 'DP-0A1B2C3D'), { submit: true, code: 'DP-0A1B2C3D', hostedLater: false, plan: 'monthly' });
  assert.strictEqual(S.loadState(fakeStore(), '?code=dp-0a1b2c3d').code, 'DP-0A1B2C3D');
  assert.strictEqual(S.loadState(fakeStore({ code: '<script>' }), '').code, undefined);
  assert.match(flow, /id="code-note"[^>]*hidden/);
  assert.match(flow, /Trial code <strong id="code-value"><\/strong> applied/);
  assert.ok(A.SIGNUP_FIELDS.includes('code'));
  assert.match(A.signupBody({ ...good, code: 'DP-0A1B2C3D' }).toString(), /code=DP-0A1B2C3D/);
});

test('campaign codes: VIP and names with -/_ are kept; junk is dropped', () => {
  assert.strictEqual(S.codeFromQuery('?code=VIP'), 'VIP');
  assert.strictEqual(S.codeFromQuery('?code=vip'), 'VIP');
  assert.strictEqual(S.codeFromQuery('?code=%20Vip%20'), 'VIP');
  assert.strictEqual(S.codeFromQuery('?code=spring-26'), 'SPRING-26');
  assert.strictEqual(S.codeFromQuery('?code=ig_vip'), 'IG_VIP');
  assert.strictEqual(S.codeFromQuery('?code=<script>'), '');
  assert.strictEqual(S.codeFromQuery('?code=' + 'A'.repeat(40)), '');
  assert.strictEqual(S.codeFromQuery('?code=A'), '', 'campaign names need 2-32 characters');
  assert.deepStrictEqual(S.routePlan('monthly', 'vip'), { submit: true, code: 'VIP', hostedLater: false, plan: 'monthly' });
  assert.deepStrictEqual(S.routePlan('free_upfront', 'SPRING-26'), { submit: true, code: 'SPRING-26', hostedLater: false, plan: 'free_upfront' });
  assert.deepStrictEqual(S.routePlan('monthly', '<script>'), { submit: true, code: '', hostedLater: true, plan: 'monthly' });
  assert.strictEqual(S.loadState(fakeStore(), '?code=vip').code, 'VIP');
  assert.strictEqual(S.loadState(fakeStore({ code: 'vip' }), '').code, 'VIP');
  assert.strictEqual(S.loadState(fakeStore({ code: 'A'.repeat(40) }), '').code, undefined);
  assert.match(A.signupBody({ ...good, code: 'VIP' }).toString(), /(?:^|&)code=VIP(?:&|$)/);
});

test('phone and UTM tags are kept in state and sent with the sign-up POST', () => {
  const landed = S.loadState(fakeStore(), '?code=vip&utm_source=ig&utm_medium=social&utm_campaign=reno-vip');
  assert.deepStrictEqual([landed.code, landed.utm_source, landed.utm_medium, landed.utm_campaign], ['VIP', 'ig', 'social', 'reno-vip']);
  const stored = fakeStore();
  S.saveState(stored, { ...consented, phone: '775-555-0100', utm_source: 'flyer', utm_campaign: 'dec' });
  const again = S.loadState(stored, '');
  assert.deepStrictEqual([again.phone, again.utm_source, again.utm_campaign], ['775-555-0100', 'flyer', 'dec']);
  const long = 'x'.repeat(140);
  const cleaned = S.loadState(fakeStore(), `?utm_source=${long}&utm_medium=<script>ads&utm_campaign=ok`);
  assert.strictEqual(cleaned.utm_source.length, 100);
  assert.strictEqual(cleaned.utm_medium, 'script ads');
  assert.strictEqual(cleaned.utm_campaign, 'ok');
  const body = A.signupBody({ ...good, phone: '775-555-0100', utm_source: 'ig', utm_medium: 'social', utm_campaign: 'reno-vip' });
  assert.strictEqual(body.get('phone'), '775-555-0100');
  assert.deepStrictEqual([body.get('utm_source'), body.get('utm_medium'), body.get('utm_campaign')], ['ig', 'social', 'reno-vip']);
  const empty = A.signupBody({ ...good, phone: '', utm_source: long, utm_medium: '<b>x</b>' });
  assert.strictEqual(empty.get('phone'), '');
  assert.strictEqual(empty.get('utm_source').length, 100);
  assert.strictEqual(empty.get('utm_medium'), 'b x /b');
  assert.ok(A.SIGNUP_FIELDS.includes('phone'));
  assert.deepStrictEqual(A.SIGNUP_UTM_FIELDS, ['utm_source', 'utm_medium', 'utm_campaign']);
});

test('state lives in sessionStorage and a saved step cannot skip ahead', () => {
  const st = fakeStore();
  S.saveState(st, { ...consented, plan: 'monthly', step: 'event', submitted: true, password: 'x' });
  assert.ok(!st.raw.get(S.STORE_KEY).includes('password'), 'only known keys are kept');
  assert.strictEqual(S.loadState(st, '').step, 'event');
  assert.strictEqual(S.loadState(fakeStore({ ...consented, step: 'payouts' }), '').step, 'plan', 'not submitted yet');
  assert.strictEqual(S.loadState(fakeStore({ step: 'payouts', submitted: true }), '').step, 'details');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=monthly').plan, 'monthly');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=free_upfront').plan, 'free_upfront');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=hosted').plan, 'monthly');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=basic').plan, 'free_upfront');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=dedicated').plan, undefined);
  const broken = { getItem: () => '{oops', setItem: () => { throw new Error('private'); } };
  assert.strictEqual(S.loadState(broken, '').step, 'details');
  S.saveState(broken, good);
});

test('sign-up posts the exact fields to the existing Basic webhook and reads JSON', async () => {
  assert.strictEqual(A.SIGNUP_ENDPOINT, 'https://console.doorpass.vip/basic/signup');
  const body = A.signupBody({ ...good, tz: 'Europe/Paris', venue_type: 'disco' });
  assert.deepStrictEqual([...body.keys()], [...A.SIGNUP_FIELDS, ...A.CONSENT_FIELDS, ...A.SIGNUP_UTM_FIELDS]);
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

const H = 'a'.repeat(64);
// A fake n8n: answers each call from the list in order and records what was sent.
function fakeN8n(...answers) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body), opts }); const a = answers.shift(); if (a instanceof Error) throw a; return { ok: true, json: async () => a }; };
  f.calls = calls;
  return f;
}
const quick = { sleep: async () => {}, delay: 0 };

test('every backend call goes to the app on console.doorpass.vip (no stubs left), and the flow only talks to the adapter', () => {
  const src = readSite('js/signup-adapter.js').replace(/^\s*\/\/.*$/gm, '');  // code only, not comments
  assert.deepStrictEqual([...new Set(src.match(/https:\/\/console\.doorpass\.vip\/[a-z/-]+/g))].sort(), ['https://console.doorpass.vip/basic/confirm-code', 'https://console.doorpass.vip/basic/setup', 'https://console.doorpass.vip/basic/signup']);
  assert.doesNotMatch(src, /n8n/, 'no call goes through n8n any more');
  assert.doesNotMatch(src, /unsupported/);
  assert.doesNotMatch(readSite('js/signup.js'), /fetch\(|webhook/, 'the flow only talks to the adapter');
  assert.strictEqual(A.signupBody({ ...good, plan: 'monthly' }).get('plan'), 'monthly');
  assert.strictEqual(A.signupBody({ ...good, plan: 'free_upfront' }).get('plan'), 'free_upfront');
  assert.strictEqual(A.signupBody({ ...good, plan: 'hosted' }).get('plan'), 'monthly');
  assert.strictEqual(A.signupBody({ ...good, plan: 'dedicated' }).get('plan'), 'free_upfront');
  assert.deepStrictEqual(A.SIGNUP_PLANS, ['free_upfront', 'monthly']);
});

test('confirm code: 6 digits only; a good answer must carry a 64-hex setup token', async () => {
  let f = fakeN8n({ ok: true, setup: H });
  assert.deepStrictEqual(await A.adapter.confirmCode(' ana@example.com ', '12 34 56', f), { ok: true, setup: H });
  assert.deepStrictEqual([f.calls[0].url, f.calls[0].body], [A.CONFIRM_ENDPOINT, { email: 'ana@example.com', code: '123456' }]);
  assert.strictEqual((await A.adapter.confirmCode('a@b.co', '12345', fakeN8n())).ok, false, 'no call for a bad code');
  assert.deepStrictEqual(await A.adapter.confirmCode('a@b.co', '123456', fakeN8n({ ok: false, error: 'That code is not right. 4 tries left.' })), { ok: false, error: 'That code is not right. 4 tries left.' });
  assert.strictEqual((await A.adapter.confirmCode('a@b.co', '123456', fakeN8n({ ok: true, setup: 'short' }))).ok, false);
  assert.deepStrictEqual(await A.adapter.confirmCode('a@b.co', '123456', fakeN8n(new Error('offline'))), { ok: false, error: A.TRY_AGAIN });
});

test('setup calls: status, save (waits while the venue is set up), payouts and Hosted links are checked before use', async () => {
  let f = fakeN8n({ ok: true, state: 'ready', venue: 'The Velvet Room', email: 'ana@example.com', plan: 'free_upfront', plan_wanted: 'monthly', base_url: 'https://velvet.doorpass.vip' });
  const st = await A.adapter.resumeSetup(H, f);
  assert.deepStrictEqual([st.ok, st.state, st.email, st.plan_wanted], [true, 'ready', 'ana@example.com', 'monthly']);
  assert.deepStrictEqual(f.calls[0].body, { op: 'status', setup: H });
  assert.strictEqual(f.calls[0].url, A.SETUP_ENDPOINT);
  assert.strictEqual((await A.adapter.resumeSetup('nope', fakeN8n())).expired, true, 'a bad token never leaves the page');
  assert.strictEqual((await A.adapter.resumeSetup(H, fakeN8n({ ok: false, expired: true, error: 'gone' }))).expired, true);

  let waits = 0;
  f = fakeN8n({ ok: false, pending: true }, { ok: false, pending: true }, { ok: true, restarting: true });
  const saved = await A.adapter.saveSetup(H, { venue_type: 'disco', capacity: '500-and-under', tz: 'Europe/Paris', event_name: 'Opening Night', event_date: '2027-01-15' }, f, { ...quick, onWait: () => { waits += 1; } });
  assert.deepStrictEqual(saved, { ok: true, restarting: true });
  assert.strictEqual(waits, 2);
  assert.deepStrictEqual(f.calls[2].body, { op: 'save', setup: H, venue_type: 'other', capacity: '500-and-under', tz: '', event_name: 'Opening Night', event_date: '2027-01-15' });
  const slow = await A.adapter.saveSetup(H, {}, fakeN8n(...Array(5).fill({ ok: false, pending: true })), { ...quick, tries: 3 });
  assert.match(slow.error, /longer than usual/);
  assert.strictEqual((await A.adapter.saveSetup(H, {}, fakeN8n({ ok: false, failed: true, error: 'by hand' }))).failed, true);

  assert.deepStrictEqual(await A.adapter.payoutsLink(H, fakeN8n({ ok: true, url: 'https://velvet.doorpass.vip/join/abc?next=%2Fadmin%2Fpayouts' })), { ok: true, url: 'https://velvet.doorpass.vip/join/abc?next=%2Fadmin%2Fpayouts' });
  for (const url of ['https://evil.example/', 'http://velvet.doorpass.vip/x', 'https://doorpass.vip.evil.example/', 'javascript:alert(1)']) {
    assert.strictEqual((await A.adapter.payoutsLink(H, fakeN8n({ ok: true, url }))).ok, false, url);
  }
  assert.deepStrictEqual(await A.adapter.hostedUpgrade(H, 'monthly', fakeN8n({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_1' })), { ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  assert.strictEqual((await A.adapter.hostedUpgrade(H, 'monthly', fakeN8n({ ok: true, url: 'https://evil.example/' }))).ok, false);
  assert.match((await A.adapter.hostedUpgrade(H, 'monthly', fakeN8n({ ok: false, error: 'This venue is already on Hosted.' }))).error, /already on Hosted/);
});

test('arriving from the email: ?setup= goes to the venue step even on another device; other markers are understood', () => {
  const land = S.landing(`?setup=${H}&confirm=nope`);
  assert.deepStrictEqual(land, { setup: H, confirm: '', upgraded: false, upgradeCancelled: false });
  assert.strictEqual(S.landing('?setup=xyz').setup, '');
  assert.strictEqual(S.landing('?confirm=expired').confirm, 'expired');
  assert.strictEqual(S.landing('?upgraded=1').upgraded, true);
  assert.strictEqual(S.landing('?upgrade=cancelled').upgradeCancelled, true);
  const fresh = S.loadState(fakeStore(), `?setup=${H}`);
  assert.deepStrictEqual([fresh.step, fresh.setup, fresh.submitted], ['venue', H, true]);
  assert.strictEqual(S.loadState(fakeStore({ setup: H, step: 'payouts' }), '').step, 'payouts');
  assert.strictEqual(S.loadState(fakeStore({ setup: 'bad', step: 'payouts' }), '').step, 'details');
  assert.deepStrictEqual(S.validateEvent({}), {});
  assert.deepStrictEqual(S.validateEvent({ event_name: 'Opening', event_date: '2027-01-15' }), {});
  assert.ok(S.validateEvent({ event_name: 'Opening' }).event_date);
  assert.ok(S.validateEvent({ event_date: '2027-01-15' }).event_name);
});

test('/demo requests carry their source, page and UTM tags', () => {
  assert.strictEqual(M.sourceFor('demo', ''), 'demo');
  assert.strictEqual(M.sourceFor('demo', '?plan=dedicated'), 'demo-dedicated');
  assert.strictEqual(M.sourceFor('demo', '?plan=dedicated&from=start'), 'demo-start');
  assert.strictEqual(M.sourceFor('demo', '?from=<script>'), 'demo-script');
  assert.strictEqual(M.sourceFor('', ''), 'doorpass.vip');
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ana', venue: 'Club', email: 'a@b.co', source: 'demo', consent_terms: 'true' })) fd.set(k, v);
  const body = M.buildBody(fd, { search: '?plan=dedicated&from=start&utm_source=flyer&utm_campaign=reno-dec', page: '/demo/' });
  assert.deepStrictEqual([body.get('source'), body.get('page'), body.get('utm_source'), body.get('utm_medium'), body.get('utm_campaign')], ['demo-start', '/demo/', 'flyer', '', 'reno-dec']);
  assert.match(readSite('demo/index.html'), /<input type="hidden" name="source" value="demo">/, 'the no-JavaScript form says where it came from too');
});

test('flow page: progress, back buttons, accessible errors, mobile inputs, no inline script', () => {
  assert.match(flow, /id="signup-progress"/);
  assert.match(flow, /aria-live="polite"/);
  for (const step of S.STEPS) assert.match(flow, new RegExp(`data-step="${step}"`), step);
  assert.ok((flow.match(/data-back/g) || []).length >= 4);
  assert.match(flow, /aria-describedby="err-name"/);
  assert.match(flow, /name="website"[^>]*tabindex="-1"/, 'honeypot');
  assert.match(flow, /3\.5% \+ \$1/, 'the fee is stated before sign-up');
  assert.match(flow, /\$249 a month/, 'Monthly is stated before sign-up');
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
      const want = m[2] === 'Get started' ? /^\/start\/(\?plan=(free_upfront|monthly))?$/ : /^\/demo\/(\?(plan=dedicated|from=start-gate))?$/;
      assert.match(m[1], want, `${path.relative(pub, p)}: ${m[0]}`);
    }
  }
  const home = readSite('index.html');
  assert.match(home, /href="\/demo\/"[^>]*>Book a demo/);
  assert.match(home, /href="\/start\/\?plan=free_upfront"/);
  assert.match(home, /href="\/start\/\?plan=monthly"/);
  const demo = readSite('demo/index.html');
  assert.match(demo, /<form id="request-form"[^>]*data-mode="demo"/);
  assert.match(demo, /action="https:\/\/n8n-k7si\.srv2090917\.hstgr\.cloud\/webhook\/doorpass-request"/);
});

test(`gate ${GATE}: /start/ ${GATE_OPEN ? 'serves the flow' : 'is coming-soon'}${GATE === 'parked' ? ' and the flow file is redirected' : ''}`, () => {
  const parked = /^\s*location = \/start\/open\.html \{ return 302 \/start\/; \}/m;
  const parkedCommented = /^\s*# location = \/start\/open\.html \{ return 302 \/start\/; \}/m;
  const open = /^\s*location = \/start\/ \{ include \/etc\/nginx\/security-headers\.conf; add_header Cache-Control "no-cache"; try_files \/start\/open\.html =404; \}/m;
  const openCommented = /^\s*# location = \/start\/ \{[^\n]*try_files \/start\/open\.html =404; \}/m;
  if (GATE_OPEN) {
    assert.match(nginx, open); assert.doesNotMatch(nginx, parked);
  } else {
    if (GATE === 'parked') assert.match(nginx, parked);
    else { assert.doesNotMatch(nginx, parked); assert.match(nginx, parkedCommented); }   // preview: flow file served, unlinked
    assert.match(nginx, openCommented); assert.doesNotMatch(nginx, open);
    assert.match(soon, /<h1>Online sign-up opens soon<\/h1>/);
    assert.doesNotMatch(soon, /<form|<input|signup\.js|webhook/);
    assert.match(soon, /href="\/demo\/(\?from=start-gate)?"/);
  }
  assert.match(flow, /noindex/, 'kept out of search either way');
  assert.ok(!readSite('sitemap.xml').includes('/start'));
});

test('check-email page exists and is not indexed', () => {
  const page = readSite('start/check-email.html');
  assert.match(page, /<h1>Check your email<\/h1>/);
  assert.match(page, /noindex/);
});

test('ad tags survive a click from the gated /start page (or any page) to /demo', () => {
  const A = require('../public/js/analytics.js');
  const mem = new Map();
  const s = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  assert.deepStrictEqual(A.remember('?utm_source=ig&utm_campaign=promo-dec&x=1', s), { utm_source: 'ig', utm_campaign: 'promo-dec' });
  A.remember('?utm_source=later', s);
  assert.deepStrictEqual(A.utm(s), { utm_source: 'ig', utm_campaign: 'promo-dec' }, 'the first ad wins');
  assert.deepStrictEqual(A.remember('', null), null, 'no storage: nothing breaks');
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ana', venue: 'Club', email: 'a@b.co', source: 'demo', consent_terms: 'true' })) fd.set(k, v);
  const body = M.buildBody(fd, { search: '?from=start-gate', page: '/demo/', utm: A.utm(s) });
  assert.deepStrictEqual([body.get('source'), body.get('utm_source'), body.get('utm_campaign')], ['demo-start-gate', 'ig', 'promo-dec']);
  const own = M.buildBody(fd, { search: '?utm_source=flyer', page: '/demo/', utm: A.utm(s) });
  assert.strictEqual(own.get('utm_source'), 'flyer', "this page's own tags win");
  assert.match(readSite('start/index.html'), /href="\/demo\/\?from=start-gate"/, 'the gate page says where the visitor came from');
});

// Launch week #14 item 2 (Gabriel approved Dec 13, 2026): an expired setup link must not say "You're all set".
test('done screen: an expired or hand-finished setup never says "You\'re all set"', () => {
  assert.strictEqual(S.doneView({}).heading, "You're all set");
  assert.strictEqual(S.doneView({}).email, true);
  const exp = S.doneView({ ended: 'expired' });
  assert.strictEqual(exp.heading, 'This setup link has expired');
  assert.strictEqual(exp.email, false, 'no "sign-in link is on its way to your email" line');
  assert.match(exp.lead, /sign-in link we emailed you/);
  assert.doesNotMatch(exp.heading + exp.label, /all set/i);
  assert.doesNotMatch(S.doneView({ ended: 'manual' }).heading, /all set/i);
  const done = flow.slice(flow.indexOf('data-step="done"'));
  assert.match(done, /data-done-sent/);
  assert.match(done, /data-done-lead hidden/);
});

// Site #55: a dead or made-up ?setup= link goes back to the first step, for new and returning visitors, never "done".
test('a dead setup link starts again and never claims a venue is ready', () => {
  assert.match(S.LINK_EXPIRED, /Sign up again/);
  assert.match(S.LINK_EXPIRED, /sign-in link we emailed you if you already finished/);
  const src = readSite('js/signup.js');
  const resume = src.slice(src.indexOf('api.resumeSetup(state.setup)'));
  assert.match(resume.slice(0, 300), /r\.expired\) \{ startAgain\(\); return; \}/);
  const again = src.slice(src.indexOf('function startAgain'), src.indexOf('function startAgain') + 260);
  assert.match(again, /delete state\.setup/);
  assert.match(again, /show\(STEPS\[0\]/);
  assert.doesNotMatch(again, /setupEnded|show\('done'\)/);
  assert.doesNotMatch(src + readSite('js/signup-adapter.js'), /Your venue is ready/);
});

test('done screen: the ended flag is kept only with a known value and cleared by a fresh setup link', () => {
  assert.strictEqual(S.loadState(fakeStore({ ...consented, submitted: true, step: 'done', ended: 'expired' }), '').ended, 'expired');
  assert.strictEqual(S.loadState(fakeStore({ ...consented, ended: '<b>x</b>' }), '').ended, undefined);
  const token = 'a'.repeat(64);
  assert.strictEqual(S.loadState(fakeStore({ ...consented, ended: 'expired' }), `?setup=${token}`).ended, undefined);
});

// Gabriel, Dec 17, 2026: after the last form, a phone showed the form with "keep this page open" while the venue was
// built. Now a "Check your email" screen replaces the form while the save waits, and show() hides it again.
test('after the last form, a waiting venue shows a "Check your email" screen, not the form', () => {
  const wait = flow.slice(flow.indexOf('data-wait'), flow.indexOf('data-step="payouts"'));
  assert.match(wait, /hidden>/, 'hidden until needed');
  assert.match(wait, /Check your email in a few minutes/);
  assert.match(wait, /data-email/);
  assert.match(wait, /data-venue-name/);
  assert.match(wait, /You can close this page/);
  const js = fs.readFileSync(path.join(root, 'public/js/signup.js'), 'utf8');
  const eventStep = js.slice(js.indexOf('[data-step="event"] form'), js.indexOf('[data-payouts]'));
  assert.match(eventStep, /onWait: waitScreen\(section\)/);
  assert.match(eventStep, /unwait\(section\);\s*status\(section, res\.error, true\)/);
  const showFn = js.slice(js.indexOf('function show('), js.indexOf('function read('));
  assert.match(showFn, /\[data-wait\]/, 'moving to any step hides the wait screen');
});

test('yearly billing: kept from the link, monthly unless yearly is chosen, and sent with the upgrade', async () => {
  assert.strictEqual(S.loadState(fakeStore(), '?plan=monthly&billing=yearly').billing, 'yearly');
  assert.strictEqual(S.loadState(fakeStore(), '?plan=monthly').billing, 'monthly');
  assert.strictEqual(S.loadState(fakeStore({ billing: 'weekly' }), '').billing, 'monthly');
  assert.strictEqual(S.loadState(fakeStore({ billing: 'yearly' }), '').billing, 'yearly');
  for (const [pick, sent] of [['yearly', 'yearly'], ['monthly', 'monthly'], [undefined, 'monthly']]) {
    let body = null;
    const f = async (url, o) => { body = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_1' }) }; };
    await A.adapter.hostedUpgrade('a'.repeat(64), pick, f);
    assert.strictEqual(body.billing, sent);
    assert.strictEqual(body.op, 'upgrade');
  }
});
