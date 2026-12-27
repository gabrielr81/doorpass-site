const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { root } = require('./helpers');

const walk = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
const read = (file) => fs.readFileSync(file, 'utf8');

test('every class in styles.css is used in HTML or site JavaScript', () => {
  const css = read(path.join(root, 'public/css/styles.css')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\([^)]*\)/g, '').replace(/format\([^)]*\)/g, '');
  const classes = [...new Set([...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]))];
  const used = new Set();
  for (const file of walk(path.join(root, 'public')).filter((f) => f.endsWith('.html'))) {
    for (const m of read(file).matchAll(/class="([^"]+)"/g)) m[1].split(/\s+/).forEach((c) => c && used.add(c));
  }
  for (const file of walk(path.join(root, 'public/js'))) {
    const js = read(file);
    for (const m of js.matchAll(/classList\.(?:add|remove|toggle|contains)\(\s*['"]([^'"]+)['"]/g)) used.add(m[1]);
    for (const m of js.matchAll(/className\s*=\s*['"]([^'"]+)['"]/g)) m[1].split(/\s+/).forEach((c) => c && used.add(c));
  }
  const unused = classes.filter((c) => !used.has(c));
  assert.deepStrictEqual(unused, [], `unused CSS classes: ${unused.join(', ')}`);
});

test('every file under public/assets is referenced', () => {
  const texts = [
    ...walk(path.join(root, 'public')).filter((f) => /\.(html|css|js|xml|txt|md|svg)$/.test(f)),
    ...walk(path.join(root, 'test')),
    path.join(root, 'README.md'),
  ].map(read).join('\n');
  const unused = walk(path.join(root, 'public/assets'))
    .map((f) => path.relative(path.join(root, 'public'), f).replaceAll('\\', '/'))
    .filter((rel) => path.basename(rel) !== 'README.md' && !texts.includes(rel) && !texts.includes(path.basename(rel)));
  assert.deepStrictEqual(unused, [], `unreferenced assets: ${unused.join(', ')}`);
});

test('every local file a page asks for exists', () => {
  const pub = path.join(root, 'public');
  for (const file of walk(pub).filter((f) => f.endsWith('.html'))) {
    const html = read(file);
    for (const m of html.matchAll(/(?:src|href|srcset)="([^"]+)"/g)) {
      for (const part of m[1].split(',')) {
        const url = part.trim().split(/\s+/)[0];
        if (!url.startsWith('/') || url.startsWith('//')) continue;
        const clean = url.split(/[?#]/)[0];
        if (!/\.(css|js|svg|webp|jpg|jpeg|png|woff2|txt|xml|ico)$/.test(clean)) continue;
        assert.ok(fs.existsSync(path.join(pub, clean)), `${path.relative(pub, file)} -> ${clean}`);
      }
    }
  }
});
