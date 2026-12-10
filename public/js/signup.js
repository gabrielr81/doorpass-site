// DoorPass /start: multi-step sign-up. Logic is pure and exported for tests; the DOM part runs only in a browser.
// Backend calls go through window.DoorPassSignupAdapter (public/js/signup-adapter.js) and nowhere else.
const STEPS = ['details', 'plan', 'email', 'venue', 'event', 'payouts', 'done'];
const STEP_LABELS = { details: 'Details', plan: 'Plan', email: 'Confirm email', venue: 'Venue', event: 'First event', payouts: 'Payouts', done: 'Done' };
const PLANS = ['basic', 'hosted', 'dedicated'];
const CODE = /^DP-[0-9A-F]{8}$/;
const STORE_KEY = 'doorpass-signup-v1';
const DEMO_URL = '/demo/';
// Terms/Privacy consent (Gabriel, Dec 9, 2026): required on step 1, unchecked by default. Bump TERMS_VERSION when the Terms or Privacy Policy change.
const TERMS_VERSION = '2026-12-09';
const CONSENT_ERROR = 'Agree to the Terms of Service and Privacy Policy to continue.';
const KEEP = ['step', 'name', 'email', 'venue', 'plan', 'code', 'consent_terms', 'consent_at', 'venue_type', 'capacity', 'tz', 'event_name', 'event_date', 'submitted'];

function codeFromQuery(search) {
  const c = String(new URLSearchParams(search || '').get('code') || '').trim().toUpperCase();
  return CODE.test(c) ? c : '';
}

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 100);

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
  if (!PLANS.includes(d && d.plan)) errors.plan = 'Choose a plan.';
  return errors;
}

// What choosing a plan does. Dedicated never signs up online: it goes to the demo request.
// Basic and Hosted both create a free Basic venue now (payment is never up front); a trial code rides along.
function routePlan(plan, code) {
  if (plan === 'dedicated') return { redirect: DEMO_URL + '?plan=dedicated' };
  if (plan !== 'basic' && plan !== 'hosted') return { error: 'Choose a plan.' };
  return { submit: true, code: CODE.test(code || '') ? code : '', hostedLater: plan === 'hosted' && !CODE.test(code || '') };
}

// Consent fields sent with every backend call, so n8n can store what was agreed and when.
function consentFields(s, now) {
  const ok = Boolean(s && s.consent_terms === 'yes');
  return { consent_terms: ok ? 'true' : '', consent_at: ok ? (s.consent_at || (now || new Date()).toISOString()) : '', terms_version: TERMS_VERSION };
}

function stepIndex(step) { const i = STEPS.indexOf(step); return i < 0 ? 0 : i; }
// The furthest step the saved answers allow, so a stored step can't skip validation.
function allowedStep(s) {
  if (Object.keys(validateDetails(s)).length) return 'details';
  if (!s.submitted) return 'plan';
  return STEPS.includes(s.step) && stepIndex(s.step) >= stepIndex('email') ? s.step : 'email';
}

function loadState(storage, search) {
  let s = {};
  try { s = JSON.parse((storage && storage.getItem(STORE_KEY)) || '{}') || {}; } catch (e) { s = {}; }
  const out = {};
  for (const k of KEEP) if (s[k] != null) out[k] = typeof s[k] === 'string' ? s[k].slice(0, 200) : s[k];
  const qp = String(new URLSearchParams(search || '').get('plan') || '');
  if (PLANS.includes(qp) && !out.plan) out.plan = qp;
  const q = codeFromQuery(search);
  if (q) out.code = q;
  if (out.code && !CODE.test(out.code)) delete out.code;
  out.step = allowedStep(out);
  return out;
}

function saveState(storage, s) {
  const out = {};
  for (const k of KEEP) if (s[k] != null && s[k] !== '') out[k] = s[k];
  try { storage && storage.setItem(STORE_KEY, JSON.stringify(out)); } catch (e) { /* private mode: keep going */ }
}

if (typeof module !== 'undefined') module.exports = { TERMS_VERSION, CONSENT_ERROR, consentFields, STEPS, STEP_LABELS, PLANS, STORE_KEY, DEMO_URL, codeFromQuery, validateDetails, validatePlan, routePlan, allowedStep, loadState, saveState };

if (typeof document !== 'undefined' && document.getElementById('signup-flow')) {
  const root = document.getElementById('signup-flow');
  const api = window.DoorPassSignupAdapter;
  const store = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
  let state = loadState(store, location.search);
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
    for (const el of $$('[data-email]')) el.textContent = state.email || '';
    const later = $('#hosted-later'); if (later) later.hidden = state.plan !== 'hosted' || Boolean(state.code);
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
    state.step = step;
    saveState(store, state);
    for (const s of $$('[data-step]')) s.hidden = s.dataset.step !== step;
    const i = stepIndex(step), total = STEPS.length - 1;
    const bar = document.getElementById('signup-progress');
    if (bar) { bar.value = Math.min(i + 1, total); bar.max = total; }
    const label = document.getElementById('signup-progress-label');
    if (label) label.textContent = step === 'done' ? 'All set' : `Step ${i + 1} of ${total}: ${STEP_LABELS[step]}`;
    fill();
    if (focus !== false) { const h = $(`[data-step="${step}"] h2`); if (h) h.focus(); }
  }

  function read(section) {
    for (const input of $$('[data-field]', section)) {
      if (input.type === 'radio') { if (input.checked) state[input.dataset.field] = input.value; }
      else if (input.type === 'checkbox') state[input.dataset.field] = input.checked ? 'yes' : '';
      else state[input.dataset.field] = clean(input.value, 200);
    }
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
    if (route.redirect) { if (window.DoorPassAnalytics) window.DoorPassAnalytics.track('signup-step-2', 'dedicated'); saveState(store, state); location.assign(route.redirect); return; }
    const button = $('button[type="submit"]', section);
    button.disabled = true;
    status(section, 'Creating your venue...');
    const hp = $('[name="website"]', section);
    const res = await api.submitSignup({
      name: state.name, venue: state.venue, email: state.email, agree: 'yes', code: route.code, ...consentFields(state),
      tz: state.tz || (window.Intl ? Intl.DateTimeFormat().resolvedOptions().timeZone : ''), website: hp ? hp.value : '',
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
    const res = await api.confirmCode(state.email, code);
    if (res.ok) { show('venue'); return; }
    status(section, res.unsupported ? 'Use the button in the email for now. It finishes your setup.' : (res.error || 'That code did not work.'), true);
  });

  $('[data-resend]').addEventListener('click', async () => {
    const section = $('[data-step="email"]');
    status(section, 'Sending a new email...');
    const res = await api.submitSignup({ name: state.name, venue: state.venue, email: state.email, agree: 'yes', code: state.code || '', tz: state.tz || '', ...consentFields(state) });
    status(section, res.ok ? 'Sent. Check your inbox and spam folder.' : res.error, !res.ok);
  });

  $('[data-step="venue"] form').addEventListener('submit', (e) => { e.preventDefault(); read($('[data-step="venue"]')); show('event'); });
  $('[data-step="event"] form').addEventListener('submit', (e) => { e.preventDefault(); read($('[data-step="event"]')); show('payouts'); });

  $('[data-payouts]').addEventListener('click', async () => {
    const section = $('[data-step="payouts"]');
    const res = await api.payoutsLink();
    if (res.ok && res.url) { location.assign(res.url); return; }
    status(section, 'Your sign-in email has a Get paid link. Payouts are set up in your own venue, with Stripe.');
  });

  $('[data-step="payouts"] form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const section = $('[data-step="payouts"]');
    await api.saveSetup({ venue_type: state.venue_type, capacity: state.capacity, tz: state.tz, event_name: state.event_name, event_date: state.event_date });
    if (state.plan === 'hosted' && !state.code) {
      const up = await api.hostedUpgrade();
      if (up.ok && up.url) { location.assign(up.url); return; }
    }
    status(section, '');
    show('done');
  });

  const setup = new URLSearchParams(location.search).get('setup');
  if (setup) api.resumeSetup(setup).then((r) => { if (r.ok) { state.submitted = true; show('venue'); } });
  show(state.step, false);
}
