const test = require('node:test');
const assert = require('node:assert');
const { read } = require('./helpers');

test('security headers file has the required headers', () => {
  const h = read('security-headers.conf');
  for (const name of ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy']) assert.ok(h.includes(name), name);
  assert.match(h, /form-action 'self' https:\/\/n8n[.-]/);
});

test('every nginx location that sets headers also includes the security headers', () => {
  const conf = read('nginx.conf');
  for (const [, body] of conf.matchAll(/location[^{]*\{([^}]*)\}/g)) {
    if (/add_header/.test(body)) assert.match(body, /include \/etc\/nginx\/security-headers(-signup)?\.conf/);
  }
});

test('/go in any letter case redirects to the home page (the logo QR opens /GO)', () => {
  const m = read('nginx.conf').match(/location (~\*) \^\/go\/\?\$ \{ return 302 \/; \}/);
  assert.ok(m, 'expected a case-insensitive /go location');
  const re = /^\/go\/?$/i;
  for (const path of ['/go', '/GO', '/Go', '/go/']) assert.ok(re.test(path), path);
});

test('compose serves the apex domain and redirects www', () => {
  const c = read('docker-compose.yml');
  assert.match(c, /Host\(`doorpass\.vip`\)/); assert.match(c, /www\.doorpass\.vip/);
});

// Run before deploying: node --test --test-name-pattern "ready to deploy" test/
test('ready to deploy: no placeholder webhook host left', { skip: process.env.PRE_DEPLOY ? false : 'set PRE_DEPLOY=1 before deploying' }, () => {
  for (const f of ['public/index.html', 'security-headers.conf']) assert.ok(!/REPLACE-ME/.test(read(f)), `${f} still has the placeholder webhook host`);
});

test('shared chrome uses SSI and the billing redirect is unchanged', () => {
  const conf = read('nginx.conf');
  assert.match(conf, /ssi on;/);
  assert.match(conf, /location \/partials\/ \{ internal; include \/etc\/nginx\/security-headers\.conf; \}/);
  assert.match(conf, /location ~\* \^\/billing\/\?\$ \{ return 302 https:\/\/billing\.stripe\.com\/p\/login\/7sY3cv6SM413emH53caMU00; \}/);
});

test('VPS compose routes demo.doorpass.vip (the home page button points there)', () => {
  const c = read('docker-compose.vps.yml');
  assert.match(c, /Host\(`demo\.doorpass\.vip`\)/);
  assert.match(c, /redirectregex\.permanent=false/);
});

// Stripe's CSP directives for Checkout + Stripe.js (https://docs.stripe.com/security/guide#content-security-policy).
const directive = (csp, name) => { const m = csp.match(new RegExp('(?:^|; )' + name + ' ([^;]*)')); return m ? m[1].split(/\s+/) : null; };
const cspOf = (file) => { const m = read(file).match(/Content-Security-Policy "([^"]*)"/); assert.ok(m, file + ' has a CSP'); return m[1]; };

test('js.stripe.com appears only in security-headers-signup.conf', () => {
  assert.ok(!/stripe/i.test(read('security-headers.conf')), 'the site-wide CSP does not mention Stripe');
  const s = cspOf('security-headers-signup.conf');
  assert.ok(directive(s, 'script-src').includes('https://js.stripe.com'));
  assert.ok(directive(s, 'script-src').includes('https://*.js.stripe.com'));
  for (const f of ['nginx.conf', 'docker-compose.yml', 'docker-compose.vps.yml']) assert.ok(!read(f).includes('js.stripe.com'), f);
});

test('the signup CSP is the site CSP plus exactly Stripe\'s documented sources', () => {
  const base = cspOf('security-headers.conf'); const s = cspOf('security-headers-signup.conf');
  assert.deepStrictEqual(directive(s, 'script-src'), ["'self'", 'https://js.stripe.com', 'https://*.js.stripe.com', 'https://checkout.stripe.com']);
  assert.deepStrictEqual(directive(s, 'frame-src'), ['https://js.stripe.com', 'https://*.js.stripe.com', 'https://hooks.stripe.com', 'https://checkout.stripe.com']);
  assert.deepStrictEqual(directive(s, 'connect-src'), [...directive(base, 'connect-src'), 'https://api.stripe.com', 'https://checkout.stripe.com']);
  assert.deepStrictEqual(directive(s, 'img-src'), [...directive(base, 'img-src'), 'https://*.stripe.com']);
  assert.deepStrictEqual(directive(s, 'style-src'), ["'self'"], "Stripe's docs do not require 'unsafe-inline' styles for Checkout");
  assert.ok(!/unsafe-inline|unsafe-eval|\*(?!\.)/.test(s.replace(/https:\/\/\*\.(js\.)?stripe\.com/g, '')), 'no unsafe or bare wildcard sources');
  for (const d of ['default-src', 'font-src', 'form-action', 'frame-ancestors', 'base-uri', 'object-src']) assert.deepStrictEqual(directive(s, d), directive(base, d), d);
  assert.deepStrictEqual(directive(s, 'frame-ancestors'), ["'none'"]);
  // The other headers match the site-wide file line for line.
  const rest = (f) => read(f).split('\n').filter((l) => l && !l.includes('Content-Security-Policy'));
  assert.deepStrictEqual(rest('security-headers-signup.conf'), rest('security-headers.conf'));
});

test('nginx includes the signup headers only for the home page; every other location keeps the site-wide file', () => {
  const conf = read('nginx.conf');
  const locs = [...conf.matchAll(/\blocation\s+([^{;]*?)\s*\{([^}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
  const signup = locs.filter((l) => /security-headers-signup\.conf/.test(l.body)).map((l) => l.sel).sort();
  assert.deepStrictEqual(signup, ['= /', '= /index.html']);
  for (const l of locs.filter((x) => !signup.includes(x.sel) && /add_header|include/.test(x.body))) {
    if (/add_header/.test(l.body)) assert.match(l.body, /include \/etc\/nginx\/security-headers\.conf/, l.sel);
    assert.doesNotMatch(l.body, /signup/, l.sel);
  }
  for (const sel of ['/partials/', '/assets/', '/']) assert.match(locs.find((l) => l.sel === sel).body, /include \/etc\/nginx\/security-headers\.conf/, sel);
  // Server-level include stays the site-wide file; the exact-match blocks still send the other headers and no-cache.
  assert.match(conf.replace(/location[^{]*\{[^}]*\}/g, ''), /include \/etc\/nginx\/security-headers\.conf/);
  for (const sel of ['= /', '= /index.html']) assert.match(locs.find((l) => l.sel === sel).body, /Cache-Control "no-cache"/);
  assert.ok(!/include \/etc\/nginx\/security-headers\.conf/.test(locs.find((l) => l.sel === '= /').body), 'no double CSP on the home page');
});

test('the Dockerfile ships the signup headers file', () => {
  assert.match(read('Dockerfile'), /COPY security-headers-signup\.conf \/etc\/nginx\/security-headers-signup\.conf/);
});

test('no page except index.html references js.stripe.com; index.html loads the embed script with no inline script or style', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const pub = path.join(__dirname, '..', 'public');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(pub).filter((x) => /\.(html|js)$/.test(x))) {
    const rel = path.relative(pub, f);
    if (rel === 'index.html' || rel === path.join('js', 'embed-checkout.js')) continue;
    assert.ok(!fs.readFileSync(f, 'utf8').includes('js.stripe.com'), rel);
  }
  const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  assert.ok(!html.includes('js.stripe.com'), 'Stripe.js is injected by embed-checkout.js, not a tag');
  assert.match(html, /<script src="\/js\/embed-checkout\.js" defer><\/script>\s*<script src="\/js\/main\.js" defer>/);
  assert.match(html, /<div id="checkout-embed" hidden><\/div>/);
  assert.doesNotMatch(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''), /<script(?![^>]*\ssrc=)|\sstyle=|\son[a-z]+=/i);
});

test('the VPS compose deploy copies and requires the signup headers file (nginx fails to start without it)', () => {
  const c = read('docker-compose.vps.yml');
  assert.match(c, /\[ -f \/tmp\/new\/security-headers-signup\.conf \]/);
  assert.match(c, /cp \/tmp\/new\/security-headers-signup\.conf \/site\/security-headers-signup\.conf/);
  assert.match(c, /cp \/site\/security-headers-signup\.conf \/etc\/nginx\/security-headers-signup\.conf/);
});
