const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');

const css = readSite('css/styles.css');
// Navy, orange, white, the link accent and the tints listed at the top of styles.css, plus the door scanner's own result colors
const ALLOWED = ['#F2553F', '#C5371F', '#0A1128', '#FFFFFF', '#F7F8FB', '#DDE1EC', '#8790A8', '#5B6682', '#B9C0D8', '#16A34A', '#FBBF24', '#DC2626'];

test('site uses only brand colors and declared tints', () => {
  const found = [...new Set((css.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map((c) => c.toUpperCase()))];
  const bad = found.filter((c) => !ALLOWED.includes(c));
  assert.deepStrictEqual(bad, [], `colors outside the brand: ${bad}`);
});

const rules = () => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
const root = css.match(/:root\s*\{([^}]*)\}/)[1];

test('corners are soft and come from two tokens: 8px on small parts, 16px on photos, screens and panels (Gabriel asked for rounded corners, Dec 27, 2026)', () => {
  assert.match(root, /--r:\s*8px;/); assert.match(root, /--r-lg:\s*16px;/);
  for (const [selector, body] of rules()) {
    for (const m of body.matchAll(/border-radius\s*:\s*([^;]+)/g)) assert.ok(['0', 'inherit', 'var(--r)', 'var(--r-lg)'].includes(m[1].trim()), `"${m[1]}" on ${selector}`);
  }
});

test('pages are white with navy text, and lines instead of shadows and gradients', () => {
  assert.match(root, /--bg:\s*var\(--white\);/);
  assert.match(root, /--text:\s*var\(--navy\);/);
  const body = css.match(/(?:^|\n)body\s*\{([^}]*)\}/)[1];
  assert.match(body, /color:\s*var\(--text\);\s*background:\s*var\(--bg\)/);
  assert.doesNotMatch(css, /gradient\(|text-shadow|backdrop-filter|mix-blend-mode/);
  for (const [selector, b] of rules()) for (const m of b.matchAll(/box-shadow:\s*([^;]+)/g)) assert.match(m[1], /^0 0 0 1px /, `soft shadow on ${selector}`);
});

test('orange is a fill, never text: it is only 3.4:1 on white', () => {
  for (const [selector, body] of rules()) assert.doesNotMatch(body, /(^|[;\s])color\s*:\s*var\(--orange\)/, `orange text on ${selector}`);
  assert.match(css, /\.btn-primary \{ background: var\(--orange\); color: var\(--navy\)/);
});

test('white text only sits on navy, a scanner color or the dark side of the cover photo', () => {
  const ok = ['.cover', '.section-door', '.section-close .btn-primary', '.btn-primary:hover', '.btn-ghost:hover', '.result b', '.plan-badge', '.pick-badge', '.site-footer', '.compare:not(.compare-all) thead'];
  for (const [selector, body] of rules()) {
    if (/(^|[;\s])color\s*:\s*var\(--white\)/.test(body)) assert.ok(ok.some((o) => selector.includes(o)), `white text on ${selector}`);
  }
});

test('logo files are the real DoorPass brand files', () => {
  for (const f of ['assets/logo.svg', 'assets/logo-dark.svg', 'assets/icon.svg']) {
    const svg = readSite(f);
    assert.match(svg, /f2553f/i, `${f} has the brand orange`);
  }
});
