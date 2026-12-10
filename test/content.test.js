const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');

const html = readSite('index.html');

test('has all v2 sections', () => {
  for (const id of ['hero', 'proof', 'control', 'built-for', 'how', 'pricing', 'faq', 'signup']) {
    assert.strictEqual((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, `#${id}`);
  }
  assert.ok(!html.includes('id="cost"'), 'pricing copy lives in #pricing, not a second section');
  const pricing = html.slice(html.indexOf('id="pricing"'), html.indexOf('id="faq"'));
  assert.ok(pricing.includes('Pricing that stays out of your way'));
  for (const card of ['<h3>Basic</h3>', '<h3>Hosted</h3>', '<h3>Dedicated</h3>', 'Most popular', '3% + $0.99', 'no DoorPass fee', 'Standard Stripe card processing']) assert.ok(pricing.includes(card), card);
  const body = html.slice(html.indexOf('<body'));
  assert.strictEqual((body.match(/flat \$99 a month/gi) || []).length, 1, 'the flat $99 line stays in the hero only');
  for (const old of ['features', 'offers', 'data', 'product', 'request']) assert.ok(!html.includes(`id="${old}"`), `old #${old} removed`);
  assert.strictEqual((html.match(/id="request-form"/g) || []).length, 0, 'the home page links to /start/ and /demo/ instead of a form');
  const cta = html.slice(html.indexOf('id="signup"'));
  assert.match(cta, /href="\/start\/"[^>]*>Get started/); assert.match(cta, /href="\/demo\/"[^>]*>Book a demo/);
  assert.strictEqual((readSite('demo/index.html').match(/id="request-form"/g) || []).length, 1);
});

test('contact details present', () => {
  assert.ok(html.includes('gabriel@getrevenuecopilot.com'));
  assert.ok(html.includes('775-313-0714'));
});

test('never claims DoorPass processes payments or takes a cut', () => {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  assert.ok(!/we (process|handle|hold) (your )?(payments|money)/i.test(text));
  for (const m of text.matchAll(/per[- ]ticket fees?/gi)) assert.match(text.slice(Math.max(0, m.index - 40), m.index), /\bno\s*$/i, 'per-ticket fee only ever appears as "No per-ticket fees"');
  assert.ok(text.includes('Connect your own Stripe'));
  assert.ok(text.includes('No per-ticket fees'));
  // "No per-ticket fees" belongs to Hosted and Dedicated only, never Basic or Trial.
  const plans = text.slice(text.indexOf('class="plans"'), text.indexOf('id="faq"'));
  const card = (name) => plans.slice(plans.indexOf(`<h3>${name}</h3>`), plans.indexOf('</article>', plans.indexOf(`<h3>${name}</h3>`)));
  for (const n of ['Basic']) assert.doesNotMatch(card(n), /per-ticket fee/i, n);
  for (const n of ['Hosted', 'Dedicated']) assert.match(card(n), /No per-ticket fees/, n);
});

test('data wording is exact and never says "never hold"', () => {
  assert.match(html, /<h3>Your data stays yours<\/h3>\s*<p>Your own isolated copy, we don't sell or share it, you can export or send it to your CRM any time, and we delete it when you leave\.<\/p>/);
  assert.ok(!/never hold/i.test(html));
  assert.match(html, /Payments by Stripe/);
  assert.match(html, /Works offline at the door/);
  assert.match(html, /<!-- Placeholder for a future approved venue quote/);
  assert.doesNotMatch(html, /<blockquote/);
});

test('real prices, no mock marker', () => {
  assert.ok(!html.includes('MOCK PRICES'));
  assert.ok(!html.includes('$29'));
  for (const p of ['$99', '$499', '$1,500', '$199']) assert.ok(html.includes(p), p);
});

test('plan limits are stated in pricing', () => {
  const pricing = html.slice(html.indexOf('id="pricing"'), html.indexOf('id="faq"'));
  assert.ok(pricing.includes('500'), '500 capacity');
  assert.ok(/10 events/.test(pricing), '10 events a month');
  assert.ok(/next business day/.test(pricing), 'Dedicated call promise');
});

test('built for small sports, schools and fundraisers', () => {
  const s = html.slice(html.indexOf('id="built-for"'), html.indexOf('id="how"'));
  for (const w of ['school', 'league', 'fundraiser']) assert.ok(new RegExp(w, 'i').test(s), w);
});

test('demo link', () => assert.ok(html.includes('href="https://demo.doorpass.vip"')));

test('one h1 and every image has alt text', () => {
  assert.strictEqual((html.match(/<h1[\s>]/g) || []).length, 1);
  for (const m of html.matchAll(/<img\b[^>]*>/g)) assert.match(m[0], /alt="[^"]+"/);
});

test('terms and privacy exist, name the provider and an effective date; privacy has the data sentence', () => {
  const terms = readSite('terms.html'); const privacy = readSite('privacy.html');
  for (const page of [terms, privacy]) {
    assert.match(page, /Revenue Copilot/);
    assert.match(page, /Last updated:<\/strong> December 9, 2026 &middot; Version 2026-12-09/);
    assert.doesNotMatch(page, /Draft, pending attorney review|\[Company legal name\]|\[State\]/);
  }
  assert.match(terms, /<h1>DoorPass Terms of Service<\/h1>/);
  assert.match(terms, /Cancellation, pausing and deletion/);
  assert.match(privacy, /<h1>DoorPass Privacy Policy<\/h1>/);
  assert.match(privacy, /service provider \(data processor\)/);
  assert.ok(privacy.includes('Your data stays yours: your own isolated copy'));
  assert.ok(html.includes('href="/terms.html"') && html.includes('href="/privacy.html"'));
});

test('hero sound is opt-in: a toggle that starts off, no autoplaying media', () => {
  assert.match(html, /<button class="sound-toggle" id="hero-sound" type="button" aria-pressed="false">/);
  assert.ok(!/<(audio|video)\b[^>]*autoplay/i.test(html));
  assert.ok(html.includes('<script src="/js/hero-sound.js" defer></script>'));
});

test('six venues, including a school or league game', () => {
  const { readSite } = require('./helpers');
  const page = readSite('index.html');
  assert.match(readSite('js/hero-venues.js'), /venues-v3\.html/);
  assert.match(readSite('js/hero-venues.js'), /venues-v3\.css/);
  assert.match(page, /<span class="vs" data-venue="gameday">GAME DAY<\/span>/);
  assert.match(page, /alt="[^"]*(school|league) game[^"]*"/);
  const bundle = readSite('assets/hero/venues-v3.html');
  for (const v of ['live', 'lounge', 'comedy', 'festival', 'gameday']) assert.match(bundle, new RegExp(`data-venue="${v}"`), v);
});

test('crowd rigs are jointed and varied', () => {
  const { readSite } = require('./helpers');
  const css = readSite('css/styles.css'), vcss = readSite('assets/hero/venues-v3.css');
  const html = readSite('assets/hero/venues-v3.html'), page = readSite('index.html');
  assert.match(readSite('js/hero-venues.js'), /venues-v3\.html/);
  // joints: hip, thighs and shins in every venue's crowd, including the inline club
  for (const src of [html, page]) for (const j of ['hip', 'thigh-l', 'shin-l', 'thigh-r', 'shin-r', 'torso', 'head', 'upper-arm-r', 'fore-arm-r']) assert.match(src, new RegExp(`class="${j}[ "]`), j);
  // shared body parts defined once in the page, reused by every venue
  assert.match(page, /<symbol id="r-thigh"/); assert.doesNotMatch(html, /id="r-thigh"/);
  // variation classes set delay and amplitude through custom properties, no inline styles
  const vars = new Set([...css.matchAll(/\.venue \.p(\d)\s*\{\s*--d:/g)].map((m) => m[1]));
  assert.ok(vars.size >= 6, `variation classes: ${vars.size}`);
  assert.doesNotMatch(html + page, /style="/);
  // eased, never linear, in the figure keyframes
  const keys = (src) => [...src.matchAll(/@keyframes (bob|jump|lean|knee-[a-z]+|shin-[a-z]+|nod|arm-[a-z]+|wave)\b[^{]*\{([\s\S]*?\})\s*\}/g)];
  const fk = [...keys(css), ...keys(vcss)];
  assert.ok(fk.length >= 5, `figure keyframes: ${fk.length}`);
  assert.match(fk.map((m) => m[0]).join(''), /cubic-bezier\(/);
  assert.doesNotMatch(fk.map((m) => m[0]).join(''), /\blinear\b/);
  // overlapping action: head and forearms lag the torso by 60-120 ms
  assert.match(css, /\.venue \.head \{[^}]*calc\(var\(--d\) \+ \.(0[6-9]|1[0-2]?)s\)/);
  assert.match(css, /\.venue \.fore-arm-[lr][^{]*\{[^}]*calc\(var\(--d\) \+ \.(0[6-9]|1[0-2]?)s\)/);
  // size budget: at most 1.5x the v1 pair (113383 + 8001 bytes)
  assert.ok(Buffer.byteLength(html) + Buffer.byteLength(vcss) <= 182076, 'bundle too big');
});
