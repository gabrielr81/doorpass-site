const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');
const { startBasic, START_ENDPOINT, START_FAIL } = require('../public/js/start.js');

const html = readSite('start/open.html');
const fd = (over = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ana', venue: 'Club', email: 'a@b.co', venue_type: 'nightclub', tz: 'America/Chicago', agree: 'yes', website: '', ...over })) f.set(k, v);
  return f;
};

test('free sign-up posts to the Basic webhook without JavaScript, with the fields n8n checks', () => {
  assert.match(html.match(/<form id="start-form"[^>]*>/)[0], /method="post" action="https:\/\/n8n-k7si\.srv2090917\.hstgr\.cloud\/webhook\/doorpass-basic-signup"/);
  for (const n of ['name', 'venue', 'email', 'venue_type', 'tz', 'agree']) assert.match(html, new RegExp(`name="${n}"[^>]*required`), n);
  assert.match(html, /name="website"[^>]*tabindex="-1"/, 'honeypot');
  assert.match(html, /3% \+ \$0\.99/, 'the fee is stated before sign-up');
  assert.match(html, /noindex/, 'kept out of search until the launch (step 7)');
  assert.ok(!readSite('sitemap.xml').includes('/start'));
});

test('nothing is pre-selected: the venue picks type and time zone', () => {
  for (const n of ['venue_type', 'tz']) assert.match(html.match(new RegExp(`<select[^>]*name="${n}"[\\s\\S]*?</select>`))[0], /<option value="" disabled selected>/);
});

test('venue types and time zones are values n8n accepts', () => {
  const TYPES = ['nightclub', 'bar', 'music venue', 'sports', 'school', 'church', 'gym', 'club', 'promoter', 'festival', 'other'];
  const TZS = ['America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York', 'America/Anchorage', 'Pacific/Honolulu'];
  const vals = (n) => [...html.match(new RegExp(`<select[^>]*name="${n}"[\\s\\S]*?</select>`))[0].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  for (const v of vals('venue_type')) assert.ok(TYPES.includes(v), v);
  for (const v of vals('tz')) assert.ok(TZS.includes(v), v);
});

test('asks n8n for JSON and follows its answer', async () => {
  let call;
  const ok = await startBasic(fd(), async (url, opts) => { call = { url, opts }; return { ok: true, json: async () => ({ ok: true }) }; });
  assert.deepStrictEqual(ok, { ok: true });
  assert.strictEqual(call.url, START_ENDPOINT);
  assert.strictEqual(call.opts.headers.Accept, 'application/json');
  assert.match(call.opts.body, /venue_type=nightclub/);
  const no = await startBasic(fd(), async () => ({ ok: true, json: async () => ({ ok: false, error: 'Too many sign-ups.' }) }));
  assert.deepStrictEqual(no, { ok: false, error: 'Too many sign-ups.' });
  assert.deepStrictEqual(await startBasic(fd(), async () => { throw new Error('offline'); }), { ok: false, error: START_FAIL });
});

test('check-email page exists and is not indexed', () => {
  const page = readSite('start/check-email.html');
  assert.match(page, /<h1>Check your email<\/h1>/);
  assert.match(page, /noindex/);
});

test('trial code (#285): optional field, filled from ?code= only when well formed, and sent to n8n', async () => {
  const { codeFromQuery, START_FIELDS } = require('../public/js/start.js');
  const field = html.match(/<input id="s-code"[^>]*>/)[0];
  assert.match(field, /name="code"/);
  assert.doesNotMatch(field, /required/, 'a code is optional');
  assert.ok(START_FIELDS.includes('code'));
  assert.strictEqual(codeFromQuery('?code=dp-0a1b2c3d'), 'DP-0A1B2C3D');
  assert.strictEqual(codeFromQuery('?code=DP-<script>'), '');
  assert.strictEqual(codeFromQuery(''), '');
  let body = '';
  await startBasic(fd({ code: 'DP-0A1B2C3D' }), async (url, opts) => { body = opts.body; return { ok: true, json: async () => ({ ok: true }) }; });
  assert.match(body, /code=DP-0A1B2C3D/);
});

test('/start/ is a coming-soon page with a demo CTA and no form while sign-up is parked', () => {
  const soon = readSite('start/index.html');
  assert.match(soon, /<h1>Online sign-up opens soon<\/h1>/);
  assert.match(soon, /noindex/);
  assert.doesNotMatch(soon, /<form|<input|start\.js|webhook/);
  assert.match(soon, /href="\/#signup"/);
  assert.match(soon, /mailto:gabriel@getrevenuecopilot\.com/);
  const nginx = require('node:fs').readFileSync(require('node:path').join(require('./helpers').root, 'nginx.conf'), 'utf8');
  assert.match(nginx, /location = \/start\/open\.html \{ return 302 \/start\/; \}/);
});
