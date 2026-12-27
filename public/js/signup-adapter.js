// DoorPass sign-up: the ONE place the /start flow talks to the backend.
// Every call goes straight to the DoorPass app on console.doorpass.vip (moved from n8n, Gabriel Dec 15-17, 2026);
// the routes keep the n8n webhooks' requests and answers (doorpass-ticketing console/app.js):
//   submitSignup  -> POST /webhook/doorpass-basic-signup (form-encoded: name, venue, email, phone, venue_type, tz, agree,
//                    website (honeypot), code, plan + consent). Answers {ok, error} as JSON (Accept: application/json).
//                    A well-formed trial code (DP-XXXXXXXX or a campaign name) starts a one-event trial;
//                    plan=monthly without a code is remembered so the last step can offer Monthly billing.
//                    v1 tiers (doorpass-site#71 / doorpass-ticketing#400): plan is "free_upfront" or "monthly".
//                    Optional phone and utm_* tags ride along for campaign-code checks and attribution.
//   confirmCode   -> POST /webhook/doorpass-basic-confirm-code {email, code} -> {ok, setup} (the 6-digit code in the email).
//                    The email's link does the same and comes back here as /start/open.html?setup=<token>.
//   resumeSetup, saveSetup, payoutsLink, hostedUpgrade -> POST /webhook/doorpass-basic-setup {op, setup, ...}.
//                    setup is the one-time token from confirming (64 hex characters, 24 hours). While the new venue is
//                    still being set up (about 3 minutes) the webhook answers {pending: true}; these calls wait and retry.
const SIGNUP_ENDPOINT = 'https://console.doorpass.vip/basic/signup';
const CONFIRM_ENDPOINT = 'https://console.doorpass.vip/basic/confirm-code';
const SETUP_ENDPOINT = 'https://console.doorpass.vip/basic/setup';
const SIGNUP_FIELDS = ['name', 'venue', 'email', 'phone', 'venue_type', 'tz', 'agree', 'website', 'code', 'plan'];
// Consent (Dec 9, 2026): extra fields. n8n ignores fields it doesn't read; doorpass-ticketing #292 asks the backend to store them.
const CONSENT_FIELDS = ['consent_terms', 'consent_at', 'terms_version'];
// Attribution (doorpass-site#69): cleaned, max 100 chars. Harmless if an older backend ignores them.
const SIGNUP_UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign'];
const cleanField = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const ADAPTER_TERMS_VERSION = '2026-12-26';
const TZS = ['America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York', 'America/Anchorage', 'Pacific/Honolulu'];
const VENUE_TYPES = ['nightclub', 'bar', 'music venue', 'sports', 'school', 'church', 'gym', 'club', 'promoter', 'festival', 'other'];
const SIGNUP_FAIL = 'We could not send that. Your answers are still here. Try again, or email support@doorpass.vip.';
// v1 two-tier contract for the backend signup POST. Companion: doorpass-ticketing#400.
const SIGNUP_PLANS = ['free_upfront', 'monthly'];
function normalizeSignupPlan(plan) {
  if (plan === 'monthly' || plan === 'hosted') return 'monthly';
  return 'free_upfront';
}

// The browser's time zone when n8n accepts it, else Pacific (n8n's own default).
function detectTz(intl) {
  try {
    const tz = (intl || Intl).DateTimeFormat().resolvedOptions().timeZone;
    return TZS.includes(tz) ? tz : 'America/Los_Angeles';
  } catch (e) { return 'America/Los_Angeles'; }
}

// Builds the exact body basic-signup.js reads. data: plain object from the flow state.
function signupBody(data) {
  const body = new URLSearchParams();
  const d = Object.assign({ phone: '', venue_type: 'other', agree: 'yes', website: '', code: '', plan: 'free_upfront' }, data || {});
  d.plan = normalizeSignupPlan(d.plan);
  if (!TZS.includes(d.tz)) d.tz = 'America/Los_Angeles';
  if (!VENUE_TYPES.includes(d.venue_type)) d.venue_type = 'other';
  for (const f of SIGNUP_FIELDS) body.set(f, String(d[f] == null ? '' : d[f]).trim().slice(0, f === 'phone' ? 30 : 200));
  if (!d.terms_version) d.terms_version = ADAPTER_TERMS_VERSION;
  if (d.consent_terms === 'yes') d.consent_terms = 'true';  // flow state uses 'yes'
  for (const f of CONSENT_FIELDS) body.set(f, String(d[f] == null ? '' : d[f]).trim().slice(0, 200));
  for (const f of SIGNUP_UTM_FIELDS) body.set(f, cleanField(d[f], 100));
  return body;
}

// Returns {ok: true} or {ok: false, error}. Never throws.
async function submitSignup(data, fetchImpl) {
  try {
    const res = await (fetchImpl || fetch)(SIGNUP_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
      body: signupBody(data).toString(),
    });
    let json = {};
    try { json = (await res.json()) || {}; } catch (e) { json = {}; }
    if (res && res.ok && json.ok === true) return { ok: true };
    return { ok: false, error: typeof json.error === 'string' && json.error ? json.error.slice(0, 200) : SIGNUP_FAIL };
  } catch (e) {
    return { ok: false, error: SIGNUP_FAIL };
  }
}

const TOKEN = /^[0-9a-f]{64}$/;
const TRY_AGAIN = 'We could not reach DoorPass just now. Check your connection and try again.';
const WAIT_MS = 6000;
const WAIT_TRIES = 40;   // about 4 minutes: a new venue takes about 3
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// POSTs JSON and returns the parsed answer, or {ok: false, error} when the network or the answer is bad. Never throws.
async function postJson(url, payload, fetchImpl) {
  try {
    const res = await (fetchImpl || fetch)(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
    let json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    if (!json || typeof json !== 'object') return { ok: false, error: TRY_AGAIN };
    if (typeof json.error === 'string') json.error = json.error.slice(0, 300);
    return json;
  } catch (e) {
    return { ok: false, error: TRY_AGAIN };
  }
}

// The 6-digit code from the confirm email. Returns {ok: true, setup} or {ok: false, error}.
async function confirmCode(email, code, fetchImpl) {
  const c = String(code == null ? '' : code).replace(/\s+/g, '');
  if (!/^[0-9]{6}$/.test(c)) return { ok: false, error: 'Enter the 6-digit code from the email.' };
  const r = await postJson(CONFIRM_ENDPOINT, { email: String(email || '').trim().slice(0, 200), code: c }, fetchImpl);
  if (r.ok === true && TOKEN.test(String(r.setup || ''))) return { ok: true, setup: r.setup };
  return { ok: false, error: r.error || 'That code did not work. Tap the button in the email instead.' };
}

// One setup call. While the venue is still being set up, waits and asks again (opts.onWait is told each time).
async function setupCall(op, token, extra, fetchImpl, opts) {
  if (!TOKEN.test(String(token || ''))) return { ok: false, expired: true, error: 'This setup link has expired. If you already finished signing up, use the sign-in link we emailed you.' };
  const o = Object.assign({ tries: WAIT_TRIES, delay: WAIT_MS, sleep, onWait: null }, opts || {});
  for (let i = 0; ; i += 1) {
    const r = await postJson(SETUP_ENDPOINT, Object.assign({}, extra || {}, { op, setup: token }), fetchImpl);
    if (!r.pending || i + 1 >= o.tries) return r.pending ? { ok: false, error: 'Your venue is taking longer than usual. Your sign-in link will arrive by email; you can finish setup there.' } : r;
    if (o.onWait) o.onWait(i + 1);
    await o.sleep(o.delay);
  }
}

// After confirming: who signed up and whether their venue is ready. {ok, state: 'setting_up'|'ready'|'failed', venue, email, plan, plan_wanted}
async function resumeSetup(token, fetchImpl) {
  const r = await setupCall('status', token, {}, fetchImpl, { tries: 1 });
  if (r.ok !== true) return { ok: false, expired: Boolean(r.expired), error: r.error || TRY_AGAIN };
  const s = (v) => String(v == null ? '' : v).slice(0, 200);
  return { ok: true, state: ['setting_up', 'ready', 'failed'].includes(r.state) ? r.state : 'setting_up', venue: s(r.venue), email: s(r.email), plan: s(r.plan), plan_wanted: (r.plan_wanted === 'monthly' || r.plan_wanted === 'hosted') ? 'monthly' : 'free_upfront' };
}

// Saves the wizard answers into the new venue: {venue_type, capacity, tz, event_name, event_date}. Waits for the venue.
async function saveSetup(token, setup, fetchImpl, opts) {
  const d = setup || {};
  const body = {};
  for (const k of ['venue_type', 'capacity', 'tz', 'event_name', 'event_date']) body[k] = String(d[k] == null ? '' : d[k]).trim().slice(0, 100);
  if (!TZS.includes(body.tz)) body.tz = '';
  if (body.venue_type && !VENUE_TYPES.includes(body.venue_type)) body.venue_type = 'other';
  const r = await setupCall('save', token, body, fetchImpl, opts);
  return r.ok === true ? { ok: true, restarting: r.restarting === true } : { ok: false, failed: Boolean(r.failed), expired: Boolean(r.expired), error: r.error || TRY_AGAIN };
}

// A one-time link into the venue's own Get paid page (Stripe Connect onboarding), after they choose their sign-in.
// Only an https address on a doorpass.vip venue is followed.
async function payoutsLink(token, fetchImpl, opts) {
  const r = await setupCall('payouts', token, {}, fetchImpl, opts);
  let url = '';
  try { const u = new URL(String(r.url || '')); if (u.protocol === 'https:' && /^[a-z0-9-]+\.doorpass\.vip$/.test(u.hostname)) url = u.href; } catch (e) { url = ''; }
  return r.ok === true && url ? { ok: true, url } : { ok: false, error: r.error || TRY_AGAIN };
}

// Monthly at the end of setup: Stripe Checkout for $249 a month, or $2,388 a year when billing is
// 'yearly', on the SAME venue (no second venue). Only a
// https://checkout.stripe.com/ address is followed. The existing upgrade op is reused until doorpass-ticketing#400 lands.
async function hostedUpgrade(token, billing, fetchImpl, opts) {
  const r = await setupCall('upgrade', token, { billing: billing === 'yearly' ? 'yearly' : 'monthly' }, fetchImpl, opts);
  const url = typeof r.url === 'string' ? r.url : '';
  return r.ok === true && url.startsWith('https://checkout.stripe.com/') ? { ok: true, url } : { ok: false, error: r.error || TRY_AGAIN };
}

const adapter = { submitSignup, confirmCode, resumeSetup, saveSetup, payoutsLink, hostedUpgrade };
if (typeof module !== 'undefined') module.exports = { CONSENT_FIELDS, SIGNUP_UTM_FIELDS, ADAPTER_TERMS_VERSION, SIGNUP_PLANS, normalizeSignupPlan, adapter, signupBody, detectTz, postJson, SIGNUP_ENDPOINT, CONFIRM_ENDPOINT, SETUP_ENDPOINT, SIGNUP_FIELDS, SIGNUP_FAIL, TZS, VENUE_TYPES, TRY_AGAIN };
if (typeof window !== 'undefined') window.DoorPassSignupAdapter = adapter;
