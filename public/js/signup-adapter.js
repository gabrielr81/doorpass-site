// DoorPass sign-up: the ONE place the /start flow talks to the backend.
// Wired (real, existing n8n webhooks, see doorpass-ticketing deploy/n8n/README.md):
//   submitSignup  -> POST /webhook/doorpass-basic-signup (workflow "DoorPass basic: sign-up", yprvCNE0drMqRv7n, section 6).
//                    Form-encoded fields: name, venue, email, phone, venue_type, tz, agree, website (honeypot), code.
//                    Answers {ok, error} as JSON when we send Accept: application/json.
//                    A well-formed trial code (DP-XXXXXXXX) makes "confirm and set up" start a one-event trial.
// Not wired yet (no backend): every function below marked GAP answers {ok: false, unsupported: true}
// and the UI explains the next step instead. Each GAP is listed in the PR body for doorpass-ticketing / n8n.
const SIGNUP_ENDPOINT = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-basic-signup';
const SIGNUP_FIELDS = ['name', 'venue', 'email', 'phone', 'venue_type', 'tz', 'agree', 'website', 'code'];
// Consent (Dec 9, 2026): extra fields. n8n ignores fields it doesn't read; doorpass-ticketing #292 asks the backend to store them.
const CONSENT_FIELDS = ['consent_terms', 'consent_at', 'terms_version'];
const ADAPTER_TERMS_VERSION = '2026-12-09';
const TZS = ['America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York', 'America/Anchorage', 'Pacific/Honolulu'];
const VENUE_TYPES = ['nightclub', 'bar', 'music venue', 'sports', 'school', 'church', 'gym', 'club', 'promoter', 'festival', 'other'];
const SIGNUP_FAIL = 'We could not send that. Your answers are still here. Try again, or email gabriel@getrevenuecopilot.com.';
const UNSUPPORTED = { ok: false, unsupported: true };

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
  const d = Object.assign({ phone: '', venue_type: 'other', agree: 'yes', website: '', code: '' }, data || {});
  if (!TZS.includes(d.tz)) d.tz = 'America/Los_Angeles';
  if (!VENUE_TYPES.includes(d.venue_type)) d.venue_type = 'other';
  for (const f of SIGNUP_FIELDS) body.set(f, String(d[f] == null ? '' : d[f]).trim().slice(0, 200));
  if (!d.terms_version) d.terms_version = ADAPTER_TERMS_VERSION;
  if (d.consent_terms === 'yes') d.consent_terms = 'true';  // flow state uses 'yes'
  for (const f of CONSENT_FIELDS) body.set(f, String(d[f] == null ? '' : d[f]).trim().slice(0, 200));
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

// GAP 1: a 6-digit code in the confirm email, checked here. Today the email has a link only
// (GET /webhook/doorpass-basic-confirm?t=...), which ends on an n8n page, not back in this flow.
async function confirmCode(/* email, code */) { return UNSUPPORTED; }

// GAP 2: resume the setup wizard after the confirm link (for example /start/?setup=<one-time token>).
async function resumeSetup(/* token */) { return UNSUPPORTED; }

// GAP 3: save the wizard answers (venue type, capacity, time zone, first event) into the new venue copy.
async function saveSetup(/* setup */) { return UNSUPPORTED; }

// GAP 4: a link to the new venue's own Get paid page (Stripe Connect onboarding) for this sign-up.
async function payoutsLink() { return UNSUPPORTED; }

// GAP 5: switch a confirmed Basic venue to Hosted ($99/month) with Stripe Checkout at the END of setup
// or after the trial. The existing doorpass-hosted-checkout webhook creates a NEW venue, so it is not used here.
async function hostedUpgrade() { return UNSUPPORTED; }

const adapter = { submitSignup, confirmCode, resumeSetup, saveSetup, payoutsLink, hostedUpgrade };
if (typeof module !== 'undefined') module.exports = { CONSENT_FIELDS, ADAPTER_TERMS_VERSION, adapter, signupBody, detectTz, SIGNUP_ENDPOINT, SIGNUP_FIELDS, SIGNUP_FAIL, TZS, VENUE_TYPES };
if (typeof window !== 'undefined') window.DoorPassSignupAdapter = adapter;
