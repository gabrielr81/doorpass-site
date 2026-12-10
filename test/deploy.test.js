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
    if (/add_header/.test(body)) assert.match(body, /include \/etc\/nginx\/security-headers\.conf/);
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

test('redirects built by nginx are relative (absolute_redirect off at server level)', () => {
  const conf = read('nginx.conf');
  const server = conf.slice(conf.search(/^\s*server\s*\{/m));
  assert.match(server, /^\s*absolute_redirect off;/m);
  assert.ok(conf.indexOf('absolute_redirect off;') < conf.indexOf('location'), 'set before the location blocks');
});

test('/privacy and /terms (with or without trailing slash) redirect (301) to the .html pages', () => {
  const conf = read('nginx.conf');
  for (const page of ['privacy', 'terms']) {
    const m = conf.match(new RegExp(`^\\s*location (~\\*) \\^\\/${page}\\/\\?\\$ \\{ return 301 \\/${page}\\.html; \\}`, 'm'));
    assert.ok(m, `expected a case-insensitive /${page} redirect`);
    const re = new RegExp(`^\\/${page}\\/?$`, 'i');
    for (const path of [`/${page}`, `/${page}/`]) assert.ok(re.test(path), path);
    assert.ok(!re.test(`/${page}.html`), `/${page}.html must not redirect to itself`);
  }
});
