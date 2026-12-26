const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./helpers');
const { track } = require('../public/js/analytics.js');

const pub = path.join(root, 'public');
const TAG = '<script defer src="https://analytics.doorpass.vip/script.js" data-website-id="9be09368-e5d9-4dc4-8389-a2bc45fc400b" data-do-not-track="true"></script>';
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.html') && !p.includes('/assets/') && !p.includes('/partials/')) pages.push(p); } })(pub);

test('every public page loads the Umami tag exactly once in <head>, plus analytics.js', () => {
  assert.ok(pages.length >= 46);
  for (const p of pages) {
    const s = fs.readFileSync(p, 'utf8');
    const rel = path.relative(pub, p);
    assert.strictEqual(s.split(TAG).length - 1, 1, `${rel}: tag once`);
    assert.ok(s.indexOf(TAG) < s.indexOf('</head>'), `${rel}: in head`);
    assert.strictEqual(s.split('src="/js/analytics.js"').length - 1, 1, `${rel}: analytics.js once`);
  }
});

test('CSP allows the Umami host for scripts and connections', () => {
  const csp = fs.readFileSync(path.join(root, 'security-headers.conf'), 'utf8').match(/Content-Security-Policy "([^"]+)"/)[1];
  assert.match(csp.match(/script-src [^;]+/)[0], /https:\/\/analytics\.doorpass\.vip/);
  assert.match(csp.match(/connect-src [^;]+/)[0], /https:\/\/analytics\.doorpass\.vip/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test('Get started and Book a demo links carry Umami events, with plan where known', () => {
  let gs = 0, bd = 0;
  for (const p of pages) {
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/<a [^>]*href="(\/(?:start|demo)\/[^"]*)"[^>]*>(Get started|Book a demo)<\/a>/g)) {
      const [tag, href, text] = m;
      if (text === 'Get started') { gs++; assert.match(tag, /data-umami-event="get-started"/, `${p}: ${tag}`); }
      else { bd++; assert.match(tag, /data-umami-event="book-demo"/, `${p}: ${tag}`); }
      const plan = (href.match(/plan=(free_upfront|monthly|basic|hosted|dedicated)/) || [])[1];
      if (plan) assert.ok(tag.includes(`data-umami-event-plan="${plan}"`), tag);
    }
  }
  assert.ok(gs > 40 && bd >= 4, `${gs} get-started, ${bd} book-demo`);
});

test('track() sends only the event name and a known plan, and never throws', () => {
  const calls = [];
  globalThis.umami = { track: (...a) => calls.push(a) };
  assert.strictEqual(track('signup-step-2', 'monthly'), true);
  track('demo-submitted', 'ana@clubuno.com');
  track('signup-complete');
  track('bad name <script>');
  assert.deepStrictEqual(calls, [['signup-step-2', { plan: 'monthly' }], ['demo-submitted'], ['signup-complete']]);
  globalThis.umami = { track: () => { throw new Error('blocked'); } };
  assert.strictEqual(track('get-started'), false);
  delete globalThis.umami;
  assert.strictEqual(track('get-started'), false);
});

test('/start and /demo scripts fire the step, complete and demo events', () => {
  const s = fs.readFileSync(path.join(pub, 'js/signup.js'), 'utf8');
  assert.match(s, /signup-complete/); assert.match(s, /signup-step-\$\{i \+ 1\}/);
  assert.match(fs.readFileSync(path.join(pub, 'js/main.js'), 'utf8'), /track\('demo-submitted', plan\)/);
});
