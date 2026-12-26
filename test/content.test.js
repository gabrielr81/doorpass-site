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
  for (const card of ['<h3>Free Upfront</h3>', '<h3>Monthly Subscription</h3>', '3.5% + $1', '$249', '$0', 'no DoorPass fee', 'Standard Stripe card processing', 'id="savings-calc"']) assert.ok(pricing.includes(card), card);
  const ded = pricing.slice(pricing.indexOf('<h3>Dedicated</h3>'), pricing.indexOf('</article>', pricing.indexOf('<h3>Dedicated</h3>')));
  assert.match(ded, /\$499/);
  assert.match(ded, /one-time \$1,500 setup fee/);
  assert.match(ded, /href="\/demo\/\?plan=dedicated"[^>]*>Book a demo/);
  assert.doesNotMatch(ded, /\/start\//, 'Dedicated is booked by demo or sales only (Gabriel, Dec 26, 2026)');
  assert.match(pricing, /Extras like parking or merch: 1%/);
  assert.ok(!pricing.includes('$5,000') && !pricing.includes('$10,000'), 'big-event package stays off the v1 pricing page');
  const body = html.slice(html.indexOf('<body'));
  assert.strictEqual((body.match(/flat \$249 a month/gi) || []).length, 1, 'the flat $249 line stays in the hero only');
  for (const old of ['features', 'offers', 'data', 'product', 'request']) assert.ok(!html.includes(`id="${old}"`), `old #${old} removed`);
  assert.strictEqual((html.match(/id="request-form"/g) || []).length, 0, 'the home page links to /start/ and /demo/ instead of a form');
  const cta = html.slice(html.indexOf('id="signup"'));
  assert.match(cta, /href="\/start\/"[^>]*>Get started/); assert.match(cta, /href="\/demo\/"[^>]*>Book a demo/);
  assert.strictEqual((readSite('demo/index.html').match(/id="request-form"/g) || []).length, 1);
});

test('contact details present', () => {
  assert.ok(html.includes('support@doorpass.vip'));
  assert.ok(html.includes('775-313-0714'));
});

test('never claims DoorPass processes payments or takes a cut', () => {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  assert.ok(!/we (process|handle|hold) (your )?(payments|money)/i.test(text));
  for (const m of text.matchAll(/per[- ]ticket fees?/gi)) assert.match(text.slice(Math.max(0, m.index - 40), m.index), /\bno\s*$/i, 'per-ticket fee only ever appears as "No per-ticket fees"');
  assert.ok(text.includes('Connect your own Stripe'));
  assert.ok(text.includes('No per-ticket fees'));
  // "No per-ticket fees" belongs to Monthly only, never Free Upfront or Trial.
  const plans = text.slice(text.indexOf('class="plans"'), text.indexOf('id="faq"'));
  const card = (name) => plans.slice(plans.indexOf(`<h3>${name}</h3>`), plans.indexOf('</article>', plans.indexOf(`<h3>${name}</h3>`)));
  for (const n of ['Free Upfront']) assert.doesNotMatch(card(n), /per-ticket fee/i, n);
  for (const n of ['Monthly Subscription']) assert.match(card(n), /No per-ticket fees/, n);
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
  for (const p of ['$0', '3.5% + $1', '$249']) assert.ok(html.includes(p), p);
  assert.ok(!html.includes('$99'), 'the old Hosted price is gone from the home page');
});

test('pricing calculator defaults and copy are on the page', () => {
  const pricing = html.slice(html.indexOf('id="pricing"'), html.indexOf('id="faq"'));
  assert.match(pricing, /id="calc-price"[^>]*value="80"/);
  assert.match(pricing, /id="calc-count"[^>]*value="200"/);
  assert.ok(pricing.includes('$760'));
  assert.ok(pricing.includes('$511'));
  assert.ok(pricing.includes('66'));
  assert.match(html, /<script src="\/js\/pricing-calc\.js" defer><\/script>/);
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
    assert.match(page, /Last updated:<\/strong> December 26, 2026 &middot; Version 2026-12-26/);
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

test('no public trial code: codes come from our team (Gabriel, Dec 26, 2026)', () => {
  assert.doesNotMatch(html, /code=VIP|Start with a code/);
  assert.match(html, /Billed \$2,388 once a year\. You save \$600\./);
});
