// DoorPass /start: multi-step sign-up. Logic is pure and exported for tests; the DOM part runs only in a browser.
// Backend calls go through window.DoorPassSignupAdapter (public/js/signup-adapter.js) and nowhere else.
const STEPS = ['details', 'plan', 'email', 'venue', 'event', 'payouts', 'done'];
const STEP_LABELS = { details: 'Details', plan: 'Plan', email: 'Confirm email', venue: 'Venue', event: 'First event', payouts: 'Payouts', done: 'Done' };
const PLANS = ['free_upfront', 'monthly'];
const PLAN_ALIAS = { basic: 'free_upfront', hosted: 'monthly', free_upfront: 'free_upfront', monthly: 'monthly' };
function normalizePlan(plan) {
  return PLAN_ALIAS[String(plan == null ? '' : plan)] || '';
}
const CODE = /^DP-[0-9A-F]{8}$/;
// Named campaign codes (doorpass-ticketing#392): VIP, SPRING-26, etc. Format only; the backend checks existence, status and cap.
const CAMPAIGN = /^[A-Z0-9][A-Z0-9_-]{1,31}$/;
const STORE_KEY = 'doorpass-signup-v1';
const DEMO_URL = '/demo/';
const UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign'];
// Terms/Privacy consent (Gabriel, Dec 9, 2026): required on step 1, unchecked by default. Bump TERMS_VERSION when the Terms or Privacy Policy change.
const TERMS_VERSION = '2026-12-26';
const CONSENT_ERROR = 'Agree to the Terms of Service and Privacy Policy to continue.';
const KEEP = ['step', 'name', 'email', 'phone', 'venue', 'plan', 'billing', 'code', 'utm_source', 'utm_medium', 'utm_campaign', 'consent_terms', 'consent_at', 'venue_type', 'capacity', 'tz', 'event_name', 'event_date', 'submitted', 'setup', 'upgraded', 'ended'];
// The one-time setup token from confirming the email (link or 6-digit code). It proves the email, so it lets a visitor
// who opened the link on another phone or laptop go straight to the venue step. Kept only in this tab (sessionStorage).
const SETUP_TOKEN = /^[0-9a-f]{64}$/;
// What the confirm link says when it cannot set a venue up (n8n redirects to /start/open.html?confirm=<reason>).
const CONFIRM_MESSAGES = {
  done: 'This email is already confirmed. Your sign-in link is in your inbox.',
  has_venue: 'This email already has a free DoorPass venue. Sign in to it from the email we sent you.',
  expired: 'That confirm link has expired. Sign up again to get a new one.',
  invalid: 'That confirm link did not work. Check you opened the whole link, or sign up again.',
};

// Trim + uppercase, then keep a DP-XXXXXXXX code or a campaign name. Anything else is dropped.
function normalizeCode(raw) {
  const c = String(raw == null ? '' : raw).trim().toUpperCase();
  return CODE.test(c) || CAMPAIGN.test(c) ? c : '';
}

function codeFromQuery(search) {
  return normalizeCode(new URLSearchParams(search || '').get('code'));
}

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 100);

function utmFromSearch(search) {
  const q = new URLSearchParams(search || '');
  const out = {};
  for (const f of UTM_FIELDS) {
    const v = clean(q.get(f), 100);
    if (v) out[f] = v;
  }
  return out;
}

// Same rules as n8n basic-signup.js, so the visitor sees the error before sending.
function validateDetails(d) {
  const errors = {};
  if (clean(d && d.name).length < 2) errors.name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(clean(d && d.email, 200))) errors.email = 'Enter a valid email address.';
  if (clean(d && d.venue).length < 2) errors.venue = 'Enter your venue or organization name.';
  if (!(d && d.consent_terms === 'yes')) errors.consent_terms = CONSENT_ERROR;
  return errors;
}

function validatePlan(d) {
  const errors = {};
  if (!PLANS.includes(normalizePlan(d && d.plan))) errors.plan = 'Choose a plan.';
  return errors;
}

// What choosing a plan does. Both v1 tiers create the venue now (Monthly billing is the last setup step).
// A trial or campaign code rides along. Old ?plan=basic / ?plan=hosted links map onto the v1 names.
function routePlan(plan, code) {
  const p = normalizePlan(plan);
  if (!PLANS.includes(p)) return { error: 'Choose a plan.' };
  const c = normalizeCode(code);
  return { submit: true, code: c, hostedLater: p === 'monthly' && !c, plan: p };
}

// Consent fields sent with every backend call, so n8n can store what was agreed and when.
function consentFields(s, now) {
  const ok = Boolean(s && s.consent_terms === 'yes');
  return { consent_terms: ok ? 'true' : '', consent_at: ok ? (s.consent_at || (now || new Date()).toISOString()) : '', terms_version: TERMS_VERSION };
}

// The last screen. Normally "You're all set". When the setup link has expired or the venue is being finished by
// hand, the page must not say "all set" (Launch week #14 item 2: an expired link opened on a phone showed "You're
// all set" with no email, and the real message sat off screen at the top). Our own words, never the server's.
const LINK_EXPIRED = 'That setup link has expired. Sign up again, or use the sign-in link we emailed you if you already finished.';
const ENDED = {
  expired: { heading: 'This setup link has expired', lead: 'If you already confirmed your email, open the sign-in link we emailed you and finish setup from there.', label: 'Link expired' },
  manual: { heading: "We're finishing your setup", lead: 'We will email your sign-in link within 2 days. Nothing else to do here.', label: 'Almost there' },
};
function doneView(s) {
  const e = ENDED[s && s.ended];
  if (e) return { heading: e.heading, lead: e.lead, label: e.label, email: false };
  return { heading: "You're all set", lead: '', label: 'All set', email: true };
}

function stepIndex(step) { const i = STEPS.indexOf(step); return i < 0 ? 0 : i; }
// The furthest step the saved answers allow, so a stored step can't skip validation.
function allowedStep(s) {
  if (SETUP_TOKEN.test(String(s.setup || ''))) return STEPS.includes(s.step) && stepIndex(s.step) >= stepIndex('venue') ? s.step : 'venue';
  if (Object.keys(validateDetails(s)).length) return 'details';
  if (!s.submitted) return 'plan';
  return STEPS.includes(s.step) && stepIndex(s.step) >= stepIndex('email') ? s.step : 'email';
}

// What the address says on arrival: ?setup=<token> (confirmed by link), ?confirm=<reason> (link did not set up),
// ?upgraded=1 / ?upgrade=cancelled (back from Hosted checkout).
function landing(search) {
  const q = new URLSearchParams(search || '');
  const setup = String(q.get('setup') || '');
  const confirm = String(q.get('confirm') || '');
  return {
    setup: SETUP_TOKEN.test(setup) ? setup : '',
    confirm: CONFIRM_MESSAGES[confirm] ? confirm : '',
    upgraded: q.get('upgraded') === '1',
    upgradeCancelled: q.get('upgrade') === 'cancelled',
  };
}

// The first event is optional, but a name needs a date and a date needs a name.
function validateEvent(d) {
  const errors = {};
  const name = clean(d && d.event_name, 100);
  const date = clean(d && d.event_date, 10);
  if (name && !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.event_date = 'Pick a date, or clear the name to skip this.';
  if (!name && date) errors.event_name = 'Give the event a name, or clear the date to skip this.';
  if (name && name.length < 2) errors.event_name = 'Give the event a name.';
  return errors;
}

function loadState(storage, search) {
  let s = {};
  try { s = JSON.parse((storage && storage.getItem(STORE_KEY)) || '{}') || {}; } catch (e) { s = {}; }
  const out = {};
  for (const k of KEEP) if (s[k] != null) out[k] = typeof s[k] === 'string' ? s[k].slice(0, 200) : s[k];
  const qp = normalizePlan(new URLSearchParams(search || '').get('plan'));
  if (PLANS.includes(qp) && !out.plan) out.plan = qp;
  if (out.plan) {
    const n = normalizePlan(out.plan);
    if (n) out.plan = n; else delete out.plan;
  }
  // How Monthly is paid (Gabriel, Dec 26, 2026): $249 a month, or $2,388 a year. Monthly unless yearly is chosen.
  const qb = new URLSearchParams(search || '').get('billing');
  if (qb === 'yearly' || qb === 'monthly') out.billing = qb;
  if (out.billing !== 'yearly') out.billing = 'monthly';
  const q = codeFromQuery(search);
  if (q) out.code = q;
  if (out.code) {
    const n = normalizeCode(out.code);
    if (n) out.code = n; else delete out.code;
  }
  if (out.phone) out.phone = clean(out.phone, 30);
  if (!out.phone) delete out.phone;
  const fromUrl = utmFromSearch(search);
  for (const f of UTM_FIELDS) {
    const v = fromUrl[f] || clean(out[f], 100);
    if (v) out[f] = v; else delete out[f];
  }
  if (out.setup && !SETUP_TOKEN.test(out.setup)) delete out.setup;
  if (out.ended && !Object.prototype.hasOwnProperty.call(ENDED, out.ended)) delete out.ended;
  const land = landing(search);
  if (land.setup) { delete out.ended; out.setup = land.setup; out.submitted = true; if (stepIndex(out.step) < stepIndex('venue')) out.step = 'venue'; }
  out.step = allowedStep(out);
  return out;
}

function saveState(storage, s) {
  const out = {};
  for (const k of KEEP) if (s[k] != null && s[k] !== '') out[k] = s[k];
  try { storage && storage.setItem(STORE_KEY, JSON.stringify(out)); } catch (e) { /* private mode: keep going */ }
}

if (typeof module !== 'undefined') module.exports = { ENDED, LINK_EXPIRED, doneView, TERMS_VERSION, CONSENT_ERROR, CONFIRM_MESSAGES, consentFields, STEPS, STEP_LABELS, PLANS, PLAN_ALIAS, normalizePlan, STORE_KEY, DEMO_URL, UTM_FIELDS, normalizeCode, codeFromQuery, utmFromSearch, validateDetails, validatePlan, validateEvent, routePlan, allowedStep, landing, loadState, saveState };

if (typeof document !== 'undefined' && document.getElementById('signup-flow')) {
  const root = document.getElementById('signup-flow');
  const api = window.DoorPassSignupAdapter;
  const store = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
  const land = landing(location.search);
  let state = loadState(store, location.search);
  // The token is in this tab's storage now; take it (and the other one-time markers) out of the address bar and history.
  if (land.setup || land.confirm || land.upgraded || land.upgradeCancelled) {
    const q = new URLSearchParams(location.search);
    for (const k of ['setup', 'confirm', 'upgraded', 'upgrade']) q.delete(k);
    try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '')); } catch (e) { /* old browser: keep going */ }
  }
  const $ = (sel, el) => (el || root).querySelector(sel);
  const $$ = (sel, el) => [...(el || root).querySelectorAll(sel)];
  root.hidden = false;
  const nojs = document.getElementById('signup-nojs');
  if (nojs) nojs.hidden = true;

  function setErrors(section, errors) {
    for (const input of $$('[data-field]', section)) {
      const name = input.dataset.field;
      const msg = $(`[data-error="${name}"]`, section);
      const err = errors[name] || '';
      if (msg) { msg.textContent = err; msg.hidden = !err; }
      if (err) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
    const first = Object.keys(errors)[0];
    if (first) { const el = $(`[data-field="${first}"]`, section); if (el) el.focus(); }
    return !first;
  }

  function fill() {
    for (const input of $$('[data-field]')) {
      const v = state[input.dataset.field];
      if (input.type === 'radio') input.checked = input.value === v;
      else if (input.type === 'checkbox') input.checked = v === 'yes';
      else if (v != null) input.value = v;
    }
    const note = $('#code-note');
    if (note) {
      note.hidden = !state.code;
      const c = $('#code-value'); if (c) c.textContent = state.code || '';
    }
    for (const el of $$('[data-email]')) el.textContent = state.email || 'your email';
    for (const el of $$('[data-venue-name]')) el.textContent = state.venue || 'your venue';
    const view = doneView(state);
    const h = $('#h-done'); if (h) h.textContent = view.heading;
    const sent = $('[data-done-sent]'); if (sent) sent.hidden = !view.email;
    const lead = $('[data-done-lead]'); if (lead) { lead.textContent = view.lead; lead.hidden = !view.lead; }
    const done = $('[data-done-note]');
    if (done) done.textContent = state.upgraded ? `Monthly is on: ${state.billing === 'yearly' ? '$2,388 a year ($199 a month)' : '$249 a month'}, no DoorPass fee on tickets. Your receipt is on its way.` : '';
    const later = $('#hosted-later'); if (later) later.hidden = state.plan !== 'monthly' || Boolean(state.code);
    const pay = $('[data-billing]'); if (pay) pay.hidden = state.plan !== 'monthly' || Boolean(state.code) || Boolean(state.upgraded);
  }

  // Umami: signup-step-<n> each time the visitor moves forward to a new step, signup-complete on the last screen.
  let furthest = stepIndex(state.step);
  function trackStep(step) {
    const a = window.DoorPassAnalytics;
    const i = stepIndex(step);
    if (!a || i <= furthest) return;
    furthest = i;
    a.track(step === 'done' ? 'signup-complete' : `signup-step-${i + 1}`, state.plan);
  }

  function show(step, focus) {
    trackStep(step);
    if (step !== 'done') delete state.ended;
    state.step = step;
    saveState(store, state);
    for (const s of $$('[data-step]')) s.hidden = s.dataset.step !== step;
    const wait = $('[data-wait]'); if (wait) wait.hidden = true;
    const i = stepIndex(step), total = STEPS.length - 1;
    const bar = document.getElementById('signup-progress');
    if (bar) { bar.value = Math.min(i + 1, total); bar.max = total; }
    const label = document.getElementById('signup-progress-label');
    if (label) label.textContent = step === 'done' ? doneView(state).label : `Step ${i + 1} of ${total}: ${STEP_LABELS[step]}`;
    fill();
    if (focus !== false) { const h = $(`[data-step="${step}"] h2`); if (h) h.focus(); }
  }

  function read(section) {
    for (const input of $$('[data-field]', section)) {
      if (input.type === 'radio') { if (input.checked) state[input.dataset.field] = input.value; }
      else if (input.type === 'checkbox') state[input.dataset.field] = input.checked ? 'yes' : '';
      else state[input.dataset.field] = clean(input.value, input.dataset.field === 'phone' ? 30 : 200);
    }
  }

  // A message that is not about one step (the confirm link, an expired setup link).
  function notice(text) {
    const el = document.getElementById('signup-notice');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function status(section, text, isError) {
    const el = $('[data-status]', section);
    if (!el) return;
    el.textContent = text || '';
    if (isError) el.dataset.state = 'error'; else el.removeAttribute('data-state');
  }

  root.addEventListener('click', (e) => {
    const back = e.target.closest('[data-back]');
    if (back) { e.preventDefault(); show(back.dataset.back); }
  });

  $('[data-step="details"] form').addEventListener('submit', (e) => {
    e.preventDefault();
    const section = $('[data-step="details"]');
    read(section);
    if (state.consent_terms === 'yes' && !state.consent_at) state.consent_at = new Date().toISOString();
    if (state.consent_terms !== 'yes') delete state.consent_at;
    if (setErrors(section, validateDetails(state))) show('plan');
  });

  $('[data-step="plan"] form').addEventListener('change', () => { read($('[data-step="plan"]')); saveState(store, state); fill(); });

  $('[data-step="plan"] form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const section = $('[data-step="plan"]');
    read(section);
    if (!setErrors(section, validatePlan(state))) return;
    const route = routePlan(state.plan, state.code);
    if (route.error) { setErrors(section, { plan: route.error }); return; }
    state.plan = route.plan;
    const button = $('button[type="submit"]', section);
    button.disabled = true;
    status(section, 'Creating your venue...');
    const hp = $('[name="website"]', section);
    if (!state.tz && window.Intl) state.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await api.submitSignup({
      name: state.name, venue: state.venue, email: state.email, phone: state.phone || '', agree: 'yes', code: route.code, plan: state.plan, ...consentFields(state),
      tz: state.tz || '', website: hp ? hp.value : '',
      utm_source: state.utm_source || '', utm_medium: state.utm_medium || '', utm_campaign: state.utm_campaign || '',
    });
    button.disabled = false;
    if (!res.ok) { status(section, res.error, true); return; }
    status(section, '');
    state.submitted = true;
    show('email');
  });

  $('[data-step="email"] form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const section = $('[data-step="email"]');
    const code = clean($('[data-field="confirm"]', section).value, 6);
    if (!/^[0-9]{6}$/.test(code)) { setErrors(section, { confirm: 'Enter the 6-digit code from the email.' }); return; }
    setErrors(section, {});
    const button = $('button[type="submit"]', section);
    button.disabled = true;
    status(section, 'Checking...');
    const res = await api.confirmCode(state.email, code);
    button.disabled = false;
    if (res.ok) { state.setup = res.setup; status(section, ''); show('venue'); return; }
    status(section, res.error || 'That code did not work.', true);
  });

  $('[data-resend]').addEventListener('click', async () => {
    const section = $('[data-step="email"]');
    status(section, 'Sending a new email...');
    const res = await api.submitSignup({ name: state.name, venue: state.venue, email: state.email, phone: state.phone || '', agree: 'yes', code: state.code || '', plan: state.plan, tz: state.tz || '', utm_source: state.utm_source || '', utm_medium: state.utm_medium || '', utm_campaign: state.utm_campaign || '', ...consentFields(state) });
    status(section, res.ok ? 'Sent. Check your inbox and spam folder.' : res.error, !res.ok);
  });

  $('[data-step="venue"] form').addEventListener('submit', (e) => { e.preventDefault(); read($('[data-step="venue"]')); show('event'); });
  const waiting = (section) => () => status(section, 'Your venue is almost ready. This takes about 3 minutes; keep this page open.');
  // After the last form (Gabriel, Dec 17, 2026: staying on the form while the venue is built was confusing on a phone):
  // while the venue is still being set up, the form is swapped for a "Check your email" screen. The save keeps going
  // in the background; when it ends, show() moves on to payouts (or back to the form with the error).
  function waitScreen(section) {
    return () => {
      const wait = $('[data-wait]');
      if (!wait || !wait.hidden) return;
      fill();
      section.hidden = true;
      wait.hidden = false;
      const h = $('#h-wait'); if (h) h.focus();
    };
  }
  function unwait(section) {
    const wait = $('[data-wait]');
    if (wait) wait.hidden = true;
    section.hidden = false;
  }
  // A setup link that expired or a venue we finish by hand: the visitor's venue still arrives by email.
  // The done screen says so itself (doneView), so the top notice is cleared rather than repeated off screen.
  function setupEnded(res) {
    state.ended = res && res.expired ? 'expired' : 'manual';
    notice('');
    show('done');
  }

  // The link itself is dead (expired, or never one of ours): back to the first step with a way forward for both a new
  // visitor and someone who already finished. Never the done screen, which would tell a stranger they have a venue (#55).
  function startAgain() {
    delete state.setup; delete state.submitted;
    show(STEPS[0], false);
    notice(LINK_EXPIRED);
  }

  // The venue and first-event answers are saved into the new venue here, before payouts, so "Set up payouts" can leave
  // the page without losing them.
  $('[data-step="event"] form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const section = $('[data-step="event"]');
    read(section);
    if (!setErrors(section, validateEvent(state))) return;
    if (!state.setup) { show('payouts'); return; }
    const button = $('button[type="submit"]', section);
    button.disabled = true;
    status(section, 'Saving...');
    const res = await api.saveSetup(state.setup, { venue_type: state.venue_type, capacity: state.capacity, tz: state.tz, event_name: state.event_name, event_date: state.event_date }, undefined, { onWait: waitScreen(section) });
    button.disabled = false;
    if (res.ok) { status(section, ''); show('payouts'); return; }
    if (res.expired || res.failed) { setupEnded(res); return; }
    unwait(section);
    status(section, res.error, true);
  });

  // Opens the venue's own Get paid page in a new tab (the visitor picks their sign-in first), so this page stays open
  // for Finish setup. The tab is opened on the click itself so pop-up blockers allow it.
  $('[data-payouts]').addEventListener('click', async () => {
    const section = $('[data-step="payouts"]');
    if (!state.setup) { status(section, 'Your sign-in email has a Get paid link. Payouts are set up in your own venue, with Stripe.'); return; }
    let tab = null;
    try { tab = window.open('', '_blank'); if (tab) tab.opener = null; } catch (err) { tab = null; }
    status(section, 'Opening your venue...');
    const res = await api.payoutsLink(state.setup, undefined, { onWait: waiting(section) });
    if (res.ok) {
      status(section, 'Choose your sign-in in the new tab, then Stripe asks for your bank details. Come back here to finish.');
      if (tab) tab.location.href = res.url; else location.assign(res.url);
      return;
    }
    if (tab) tab.close();
    if (res.expired || res.failed) { setupEnded(res); return; }
    status(section, res.error, true);
  });

  $('[data-step="payouts"] form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const section = $('[data-step="payouts"]');
    read(section);
    saveState(store, state);
    if (state.plan === 'monthly' && !state.code && state.setup && !state.upgraded) {
      const button = $('button[type="submit"]', section);
      button.disabled = true;
      status(section, 'Taking you to secure payment...');
      const up = await api.hostedUpgrade(state.setup, state.billing, undefined, { onWait: waiting(section) });
      if (up.ok) { location.assign(up.url); return; }
      button.disabled = false;
      if (up.expired || up.failed) { setupEnded(up); return; }
      status(section, up.error, true);
      return;
    }
    status(section, '');
    show('done');
  });

  if (land.confirm) notice(CONFIRM_MESSAGES[land.confirm]);
  if (land.upgraded) { state.upgraded = true; state.step = 'done'; }
  // Cancelled Monthly checkout: carry on as Free Upfront, so Finish does not send them back to checkout.
  if (land.upgradeCancelled && state.plan === 'monthly') state.plan = 'free_upfront';
  show(state.step, false);
  if (land.upgradeCancelled && state.step === 'payouts') status($('[data-step="payouts"]'), 'Monthly billing was not started. You are on Free Upfront; finish now, or switch to Monthly later from your venue.');
  // Back from the email link: fill in who this is (the link may have been opened on another device) and check the link.
  if (land.setup) {
    api.resumeSetup(state.setup).then((r) => {
      if (!r.ok) { delete state.setup; if (r.expired) { startAgain(); return; } saveState(store, state); notice(r.error); return; }
      if (r.email) state.email = r.email;
      if (r.venue) state.venue = r.venue;
      if (!state.plan) state.plan = normalizePlan(r.plan_wanted) || 'free_upfront';
      if (r.state === 'failed') { setupEnded({ failed: true }); return; }
      saveState(store, state);
      fill();
    });
  }
}
