const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { readSite, root } = require('./helpers');
const S = require('../public/js/signup.js');
const A = require('../public/js/signup-adapter.js');
const M = require('../public/js/main.js');

const pub = path.join(root, 'public');
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.html')) pages.push(p); } })(pub);
const LABEL = /I agree to the <a href="\/terms\.html" target="_blank" rel="noopener">Terms of Service<\/a> and <a href="\/privacy\.html" target="_blank" rel="noopener">Privacy Policy<\/a>\./;

test('every form on the site that collects personal info has the required, unchecked Terms/Privacy checkbox', () => {
  const withForms = pages.filter((p) => /<form\b/.test(fs.readFileSync(p, 'utf8'))).map((p) => path.relative(pub, p));
  assert.deepStrictEqual(withForms.sort(), ['demo/index.html', 'start/open.html'], 'known forms; add consent if a new form appears');
  for (const f of withForms) {
    const s = fs.readFileSync(path.join(pub, f), 'utf8');
    const box = s.match(/<input id="[^"]+"[^>]*name="consent_terms"[^>]*>/);
    assert.ok(box, `${f}: consent checkbox`);
    assert.match(box[0], /type="checkbox"/);
    assert.match(box[0], /\brequired\b/, `${f}: required`);
    assert.doesNotMatch(box[0], /\bchecked\b/, `${f}: unchecked by default`);
    assert.match(s, LABEL, `${f}: label with both links opening in a new tab`);
    assert.match(s, /data-error="consent_terms"[^>]*hidden/, `${f}: inline error slot`);
  }
  const flow = readSite('start/open.html');
  const step1 = flow.slice(flow.indexOf('data-step="details"'), flow.indexOf('data-step="plan"'));
  assert.match(step1, /name="consent_terms"/, 'the checkbox is on /start step 1');
});

test('/start: submit is blocked on step 1 until the box is checked, and the payload carries consent', () => {
  const d = { name: 'Ana Ruiz', email: 'ana@club.co', venue: 'Club Uno' };
  assert.strictEqual(S.validateDetails(d).consent_terms, S.CONSENT_ERROR);
  assert.deepStrictEqual(S.validateDetails({ ...d, consent_terms: 'yes' }), {});
  assert.strictEqual(S.allowedStep({ ...d, step: 'plan', submitted: false }), 'details', 'a saved step cannot skip consent');
  const c = S.consentFields({ ...d, consent_terms: 'yes', consent_at: '2026-12-10T06:00:00.000Z' });
  assert.deepStrictEqual(c, { consent_terms: 'true', consent_at: '2026-12-10T06:00:00.000Z', terms_version: '2026-12-09' });
  assert.match(S.consentFields({ consent_terms: 'yes' }).consent_at, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
  const body = A.signupBody({ ...d, ...c });
  assert.strictEqual(body.get('consent_terms'), 'true');
  assert.strictEqual(body.get('consent_at'), '2026-12-10T06:00:00.000Z');
  assert.strictEqual(body.get('terms_version'), '2026-12-09');
  assert.strictEqual(body.get('agree'), 'yes', 'the existing n8n agree field is still sent');
});

test('/demo: the request payload carries consent, and the no-JS form has the hidden fields', () => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ana', venue: 'Club', email: 'a@b.co', consent_terms: 'true', consent_at: '2026-12-10T06:00:00.000Z' })) fd.set(k, v);
  const body = M.buildBody(fd);
  assert.strictEqual(body.get('consent_terms'), 'true');
  assert.strictEqual(body.get('consent_at'), '2026-12-10T06:00:00.000Z');
  assert.strictEqual(body.get('terms_version'), '2026-12-09');
  const demo = readSite('demo/index.html');
  assert.match(demo, /<input type="hidden" name="consent_at" value="">/);
  assert.match(demo, /<input type="hidden" name="terms_version" value="2026-12-09">/);
  assert.match(demo, /\/js\/main\.js/, 'JS fills consent_at and shows the inline error');
});

test('plan and payouts steps say "By continuing you agree to our Terms and Privacy Policy."', () => {
  const flow = readSite('start/open.html');
  for (const step of ['plan', 'payouts']) {
    const i = flow.indexOf(`data-step="${step}"`);
    const seg = flow.slice(i, flow.indexOf('</section>', i));
    assert.match(seg, /By continuing you agree to our <a href="\/terms\.html" target="_blank" rel="noopener">Terms<\/a> and <a href="\/privacy\.html" target="_blank" rel="noopener">Privacy Policy<\/a>\./, step);
  }
});

test('consent checkbox is a 44px mobile tap target', () => {
  const css = readSite('css/styles.css');
  assert.match(css, /\.field\.check\.consent label \{[^}]*min-height: 44px/);
});

test('/pricing and /pricing/ redirect (301) to /#pricing', () => {
  const nginx = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
  assert.match(nginx, /^\s*location ~\* \^\/pricing\/\?\$ \{ return 301 \/#pricing; \}/m);
});

test('scripts loaded together on /start share one global scope: no duplicate top-level names', () => {
  const names = (f) => [...readSite(f).matchAll(/^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const a = new Set(names('js/signup-adapter.js'));
  const dup = names('js/signup.js').filter((n) => a.has(n));
  assert.deepStrictEqual(dup, []);
});
