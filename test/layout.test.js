const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { readSite, root } = require('./helpers');

test('viewport meta present on every page', () => {
  for (const f of ['index.html', 'terms.html', 'privacy.html', 'thanks.html']) assert.match(readSite(f), /<meta name="viewport" content="width=device-width, initial-scale=1">/, f);
});

test('fonts are self-hosted and no third-party scripts or styles load', () => {
  const all = ['index.html', 'terms.html', 'privacy.html', 'thanks.html', 'css/styles.css'].map(readSite).join('\n');
  assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.|unpkg|jsdelivr/i.test(all));
  for (const f of ['libre-franklin.woff2', 'LICENSE-libre-franklin.txt']) assert.ok(fs.existsSync(path.join(root, 'public/assets/fonts', f)));
});

test('no fixed pixel widths above 1200 outside media queries', () => {
  const css = readSite('css/styles.css');
  for (const m of css.matchAll(/(?<![-\w])(?:width|min-width)\s*:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 1200, m[0]);
});

test('reduced motion is respected', () => assert.match(readSite('css/styles.css'), /prefers-reduced-motion: reduce/));

test('every in-page link has a target', () => {
  const html = readSite('index.html');
  for (const m of html.matchAll(/href="#([a-z-]+)"/g)) assert.ok(html.includes(`id="${m[1]}"`), `#${m[1]}`);
});

test('every local asset referenced by index.html exists', () => {
  const html = readSite('index.html');
  for (const m of html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)) {
    if (m[1] === '/') continue;
    assert.ok(fs.existsSync(path.join(root, 'public', m[1])), m[1]);
  }
});

test('photos and screenshots are versioned: /assets is cached for a year, so a changed image needs a new file name', () => {
  const html = readSite('index.html');
  const names = [...html.matchAll(/\/assets\/(?:photos|shots)\/([^"' ]+\.webp)/g)].map((m) => m[1]);
  assert.ok(names.length > 0, 'home page should reference photos or screenshots');
  for (const name of names) assert.match(name, /-v\d+\.webp$/, `${name} should carry a -vN suffix`);
});

test('every page uses the shared header and footer', () => {
  const pub = path.join(root, 'public');
  const pages = fs.readdirSync(pub, { recursive: true }).map(String).filter((f) => f.endsWith('.html') && !f.startsWith('assets/') && !f.startsWith('partials/'));
  assert.strictEqual(pages.length, 48); // 43 + the coming-soon page, the sign-up flow (start/open.html), start/check-email.html, /demo/ and /get-paid/ (Stripe's site link for venue payouts)
  for (const f of pages) {
    const raw = fs.readFileSync(path.join(pub, f), 'utf8');
    assert.match(raw, /<!--#include virtual="\/partials\/header.html" -->/, f);
    assert.match(raw, /<!--#include virtual="\/partials\/footer.html" -->/, f);
    assert.doesNotMatch(raw, /<header class="site-header">/, f);
  }
  const header = fs.readFileSync(path.join(pub, 'partials/header.html'), 'utf8');
  assert.match(header, /href="\/#control">Features<\/a>/);
  assert.match(header, /href="\/#built-for">Who it's for<\/a>/);
  assert.match(header, /href="\/#pricing">Pricing<\/a>/);
  assert.match(header, /href="\/#faq">FAQ<\/a>/);
  assert.match(header, /href="\/start\/"[^>]*>Get started<\/a>/);
  assert.match(header, /<\/header>\s*<a class="btn btn-primary sticky-cta" href="\/start\/"[^>]*>Get started<\/a>/);
  const footer = fs.readFileSync(path.join(pub, 'partials/footer.html'), 'utf8');
  assert.match(footer, /aria-label="Brand and contact"/);
  for (const label of ['Product', "Who it's for", 'Guides', 'Compare']) assert.match(footer, new RegExp(`<h2[^>]*>${label}</h2>`), label);
  assert.strictEqual((footer.match(/<nav\b/g) || []).length, 6);
  assert.match(footer, /© 2026 Revenue Copilot LLC/);
  assert.match(footer, /class="foot-bottom"/);
  const home = readSite('index.html');
  assert.match(home, /href="\/start\/"[^>]*>Get started<\/a>/);
  assert.match(home, /href="\/terms.html"/);
  assert.match(home, /href="\/privacy.html"/);
});

test('chrome links are not underlined and body links keep a faint one', () => {
  const css = readSite('css/styles.css');
  assert.match(css, /(?:^|\n)a \{[^}]*text-decoration:\s*none/);
  assert.match(css, /a:hover,\s*a:focus-visible \{[^}]*color:\s*var\(--accent\)/);
  assert.doesNotMatch(css, /\.nav a:not\(\.btn\):hover\s*\{[^}]*underline/);
  assert.doesNotMatch(css, /\.card h3 a:hover\s*\{[^}]*underline/);
  assert.match(css, /p a:not\(\.btn\), label a, \.doc a:not\(\.btn\) \{ text-decoration: underline/);
  assert.match(css, /text-decoration-color:\s*currentColor/);
  assert.match(css, /\.site-footer a:hover,\s*\.site-footer a:focus-visible \{[^}]*color:\s*var\(--white\)/);
  assert.match(css, /min-height:\s*28px/);
  assert.match(css, /@media \(min-width: 48rem\) \{ \.foot \{ grid-template-columns: repeat\(4, 1fr\); \} \}/);
  assert.match(css, /@media \(min-width: 66rem\) \{ \.foot \{ grid-template-columns: minmax\(14rem, 1\.35fr\) repeat\(4, 1fr\); \}/);
});

test('built pages expand includes and do not link to /partials', () => {
  const pub = path.join(root, 'public');
  const pages = fs.readdirSync(pub, { recursive: true }).map(String).filter((f) => f.endsWith('.html') && !f.startsWith('assets/') && !f.startsWith('partials/'));
  for (const f of pages) {
    const built = readSite(f);
    assert.ok(!built.includes('<!--#'), f);
    assert.ok(!/(?:href|src)="\/partials\//.test(built), f);
  }
  for (const f of ['sitemap.xml', 'robots.txt', 'llms.txt']) assert.ok(!readSite(f).includes('/partials'), f);
});

test('phone menu, pricing fold, and home spacing', () => {
  const header = fs.readFileSync(path.join(root, 'public/partials/header.html'), 'utf8');
  assert.match(header, /class="nav-toggle"[^>]*aria-expanded="false"/);
  assert.match(header, /aria-controls="site-nav"/);
  assert.match(header, /id="site-nav"/);
  assert.match(header, /src="\/js\/nav\.js"/);
  const js = readSite('js/nav.js');
  assert.match(js, /Escape/);
  assert.match(js, /aria-expanded/);
  const css = readSite('css/styles.css');
  assert.match(css, /@media \(max-width: 52rem\) \{[\s\S]*\.nav-toggle \{ display: inline-flex; \}/);
  assert.match(css, /body:has\(\.sticky-cta\) \.site-header \.nav \.btn \{ display: none; \}/);
  assert.match(css, /h2:has\(\+ \.ticks\) \{ margin-bottom: 2\.25rem; \}/);
  assert.match(css, /@media \(min-width: 66rem\) \{[\s\S]*\.section:has\(\.related-guides\) \{ display: none; \}/);
  assert.match(css, /h2 \{[^}]*max-width:\s*40ch/);
  const home = readSite('index.html');
  assert.match(home, /id="faq"[\s\S]{0,80}<div class="wrap">/);
  assert.match(home, /id="signup"[\s\S]*<h2>Put your next event on DoorPass\.<\/h2>/);
});

test('the three steps carry same-height back office, ticket and door screens and guides have a sticky aside', () => {
  const home = readSite('index.html');
  const order = [...home.matchAll(/\/assets\/shots\/(admin|ticket|door)-v\d+\.webp/g)].map((m) => m[1]);
  assert.deepStrictEqual(order, ['admin', 'ticket', 'door']);
  const css = readSite('css/styles.css');
  // Back office 9:8 in a column twice as wide as each 9:16 phone, so all three are the same height and none is cropped.
  assert.match(css, /\.shot img \{[^}]*aspect-ratio:\s*9 \/ 16/);
  assert.match(css, /\.shot-office img \{[^}]*aspect-ratio:\s*9 \/ 8/);
  assert.match(css, /\.flow \{ grid-template-columns: 2fr 1fr 1fr/);
  for (const [, w, h] of home.matchAll(/assets\/shots\/[^"]+" width="(\d+)" height="(\d+)"/g)) {
    assert.ok([9 / 8, 9 / 16].some((r) => Math.abs(w / h - r) < 0.01), `${w}x${h}`);
  }
  assert.match(css, /\.guide-aside \{[^}]*position:\s*sticky/);
  const guides = fs.readdirSync(path.join(root, 'public')).filter((name) => name.startsWith('how-to-'));
  assert.strictEqual(guides.length, 10);
  for (const guide of guides) {
    const page = fs.readFileSync(path.join(root, 'public', guide, 'index.html'), 'utf8');
    assert.match(page, /class="guide-layout wrap"/, guide);
    assert.match(page, /class="guide-aside"/, guide);
    assert.match(page, /class="cards related-guides"/, guide);
    assert.match(page, /<h2>Get started<\/h2>/, guide);
    assert.match(page, /class="wrap cta-band"/, guide);
    assert.doesNotMatch(page, /Run your door on DoorPass/, guide);
    const aside = page.slice(page.indexOf('guide-aside'), page.indexOf('related-guides'));
    const cards = page.slice(page.indexOf('related-guides'), page.indexOf('cta-band'));
    assert.ok(!aside.includes(`href="/${guide}/"`), `${guide} aside`);
    assert.ok(!cards.includes(`href="/${guide}/"`), `${guide} cards`);
  }
});

test('the cover is one real photo with alt text and nothing laid over it (Gabriel, Dec 27, 2026)', () => {
  const hero = readSite('index.html').match(/<section id="hero"[\s\S]*?<\/section>/)[0];
  assert.match(hero, /src="\/assets\/photos\/[^"]+"[^>]*alt="[^"]{10,}"/);
  assert.strictEqual((hero.match(/<img\b/g) || []).length, 1);
  assert.doesNotMatch(hero, /assets\/shots/);
});

test('every photo is listed with its source', () => {
  const dir = path.join(root, 'public/assets/photos'), list = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.webp'))) assert.ok(list.includes(f.replace(/-\d+-v\d+\.webp$/, '-*.webp')), f);
});

test('page content never waits for a script to become visible, and comparisons never scroll sideways on phones', () => {
  const css = readSite('css/styles.css');
  assert.doesNotMatch(css, /\.reveal/);
  assert.match(css, /\.plan \.plan-badge \{[^}]*color: var\(--white\)/); // beats .plan-for style paragraph colors
  assert.doesNotMatch(css, /\.compare \{[^}]*min-width/);
});

test('home page asks for a versioned stylesheet: browsers keep /css for 4 hours, so raise ?v= when the look changes', () => {
  assert.match(readSite('index.html'), /href="\/css\/styles\.css\?v=\d+"/);
});

test('every inner page opens with one real picture, and every picture on it exists and carries a version', () => {
  const pub = path.join(root, 'public');
  let pages = 0;
  for (const d of fs.readdirSync(pub)) {
    const file = path.join(pub, d, 'index.html');
    if (!fs.existsSync(file)) continue;
    const page = fs.readFileSync(file, 'utf8');
    if (!page.includes('page-hero')) continue;
    pages += 1;
    const hero = page.match(/<section class="hero page-hero">[\s\S]*?<\/section>/)[0];
    assert.strictEqual((hero.match(/<img\b/g) || []).length, 1, `${d}: one picture at the top`);
    for (const [tag] of page.matchAll(/<img\b[^>]*>/g)) {
      assert.match(tag, /alt="[^"]{10,}"/, d);
      assert.match(tag, /width="\d+" height="\d+"/, d);
      for (const [src] of tag.matchAll(/\/assets\/[^" ]+/g)) {
        assert.match(src, /-v\d+\.webp$/, `${d}: ${src}`);
        assert.ok(fs.existsSync(path.join(pub, src)), `${d}: ${src}`);
      }
    }
  }
  assert.ok(pages >= 38, `${pages} inner pages`);
});
