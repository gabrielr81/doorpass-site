// DoorPass site: request form (now on /demo/, data-mode="demo": always a plain request). Hosted (JavaScript on): n8n creates a Stripe Checkout and the browser goes there,
// then to /welcome.html. Dedicated, or JavaScript off: plain POST to n8n, then /thanks.html?plan=.
const FIELDS = ['name', 'venue', 'email', 'phone', 'venue_type', 'capacity', 'plan'];
// Terms/Privacy consent (Gabriel, Dec 9, 2026). Bump TERMS_VERSION when the Terms or Privacy Policy change.
const CONSENT_FIELDS = ['consent_terms', 'consent_at', 'terms_version'];
const TERMS_VERSION = '2026-12-09';
const CONSENT_ERROR = 'Agree to the Terms of Service and Privacy Policy to continue.';
const MAX = 200;
// Where a request came from (#292): /demo/ sends source "demo", "demo-dedicated" (?plan=dedicated) or "demo-<from>"
// (?from=start when /start's Dedicated choice sent them), plus the page and any utm_* tags of the visit.
const UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign'];
const tag = (v) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function sourceFor(base, search) {
  const q = new URLSearchParams(search || '');
  const b = tag(base) || 'doorpass.vip';
  if (b !== 'demo') return b;
  const from = tag(q.get('from'));
  return from ? `demo-${from}` : q.get('plan') === 'dedicated' ? 'demo-dedicated' : 'demo';
}
const HOSTED_ENDPOINT = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout';
const GOING = 'Taking you to secure payment...';
const COPY = {
  hosted: { button: 'Get your account', done: "You're in. Check your email for your sign-in link." },
  dedicated: { button: 'Request Dedicated', done: "Thanks. We'll call you within the next business day." },
};
const DEMO_DONE = "Thanks. We'll call you within the next business day to set up your demo.";
const FAIL = 'We could not send that. Your answers are still here. Email gabriel@getrevenuecopilot.com or call 775-313-0714 and we will set you up.';

function clean(value) {
  return String(value == null ? '' : value).trim().slice(0, MAX);
}

function planFor(capacity) {
  return capacity === 'over-500' ? 'dedicated' : 'hosted';
}

// Sets the hidden plan, the button text and whether phone is required.
function applyPlan(form, plan) {
  const p = COPY[plan] ? plan : 'hosted';
  const button = form.querySelector('button[type="submit"]');
  const phone = form.querySelector('[name="phone"]');
  const hidden = form.querySelector('[name="plan"]');
  if (hidden) hidden.value = p;
  if (button) button.textContent = COPY[p].button;
  if (phone) phone.required = p === 'dedicated';
  form.dataset.plan = p;
}

// Builds the body n8n expects, or null for the honeypot. data: a FormData or a form element.
// where: { search, page } of the visit (defaults to this page's address).
function buildBody(data, where) {
  const w = where || (typeof location !== 'undefined' ? { search: location.search, page: location.pathname } : { search: '', page: '' });
  const fd = typeof FormData !== 'undefined' && data instanceof FormData ? data : new FormData(data);
  if (clean(fd.get('website')) !== '') return null; // honeypot: pretend success, send nothing
  const body = new URLSearchParams();
  for (const f of FIELDS) body.set(f, clean(fd.get(f)));
  if (!COPY[body.get('plan')]) body.set('plan', planFor(body.get('capacity')));
  body.set('source', sourceFor(fd.get('source'), w.search));
  body.set('page', clean(w.page).slice(0, 100));
  const q = new URLSearchParams(w.search || '');
  // Tags in this page's address win; otherwise the ad tags of the page this visitor landed on (analytics.js).
  const saved = (typeof window !== 'undefined' && window.DoorPassAnalytics && window.DoorPassAnalytics.utm()) || (where && where.utm) || {};
  for (const f of UTM_FIELDS) body.set(f, clean(q.get(f) || saved[f]).slice(0, 100));
  for (const f of CONSENT_FIELDS) body.set(f, f === 'terms_version' ? TERMS_VERSION : clean(fd.get(f)));
  return body;
}

// After a demo request on a phone: swap the form for a clear "done" card (Dec 10, 2026, ads), so nobody
// sends it twice or thinks a blank form means it failed. sent: { name, email } typed before the reset.
function demoDoneText(sent) {
  const first = clean(sent && sent.name).split(/\s+/)[0];
  const email = clean(sent && sent.email);
  return { title: first ? `Thanks, ${first}. You're on the list.` : "Thanks. You're on the list.", email: email ? ` at ${email}` : '' };
}
function showDemoDone(form, sent) {
  const done = document.getElementById('demo-done');
  if (!done) return;
  const t = demoDoneText(sent);
  const title = done.querySelector('[data-done-title]');
  const email = done.querySelector('[data-done-email]');
  if (title) title.textContent = t.title;
  if (email) email.textContent = t.email;
  form.hidden = true;
  done.hidden = false;
  done.scrollIntoView({ block: 'start' });
  done.focus({ preventScroll: true });
}

// Dedicated (and the no-JavaScript fallback). Returns {ok: boolean}. Never throws.
async function submitRequest(data, fetchImpl, endpoint) {
  try {
    const body = buildBody(data);
    if (!body) return { ok: true };
    const res = await (fetchImpl || fetch)(endpoint || data.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: body.toString(),
    });
    return { ok: Boolean(res && res.ok) };
  } catch (e) {
    return { ok: false };
  }
}

// Hosted: asks n8n for a Stripe Checkout address. Returns {ok, url} or {ok: false, error?}. Never throws.
// Only a https://checkout.stripe.com/ address is followed.
async function startCheckout(data, fetchImpl, endpoint) {
  try {
    const body = buildBody(data);
    if (!body) return { ok: true, url: '/thanks.html' };
    const res = await (fetchImpl || fetch)(endpoint || HOSTED_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
      body: body.toString(),
    });
    let json = {};
    try { json = (await res.json()) || {}; } catch (e) { json = {}; }
    const url = typeof json.url === 'string' ? json.url : '';
    if (res && res.ok && url.startsWith('https://checkout.stripe.com/')) return { ok: true, url };
    return typeof json.error === 'string' && json.error ? { ok: false, error: clean(json.error) } : { ok: false };
  } catch (e) {
    return { ok: false };
  }
}

if (typeof module !== 'undefined') module.exports = { demoDoneText, sourceFor, UTM_FIELDS, CONSENT_FIELDS, TERMS_VERSION, CONSENT_ERROR, submitRequest, startCheckout, buildBody, HOSTED_ENDPOINT, clean, planFor, applyPlan, FIELDS, MAX, COPY };

if (typeof document !== 'undefined') {
  const form = document.getElementById('request-form');
  const status = document.getElementById('form-status');
  if (form && status) {
    const capacity = form.querySelector('[name="capacity"]');
    // /demo/ (Book a demo): always a request to n8n, never a checkout. ?plan=dedicated preselects over 500.
    const demo = form.dataset.mode === 'demo';
    if (demo && capacity && new URLSearchParams(location.search).get('plan') === 'dedicated') capacity.value = 'over-500';
    // Pricing and hero buttons pick the plan before scrolling to the form.
    document.querySelectorAll('[data-plan]').forEach((a) => a.addEventListener('click', () => {
      const plan = a.dataset.plan;
      applyPlan(form, plan);
      if (capacity) capacity.value = plan === 'dedicated' ? 'over-500' : capacity.value === 'over-500' ? '' : capacity.value;
    }));
    if (capacity && !demo) capacity.addEventListener('change', () => applyPlan(form, planFor(capacity.value)));
    // Consent checkbox: inline error instead of the browser bubble, and the time of consent for the payload.
    const consent = form.querySelector('[name="consent_terms"]');
    const consentErr = form.querySelector('[data-error="consent_terms"]');
    const consentAt = form.querySelector('[name="consent_at"]');
    function showConsent(ok) {
      if (consentErr) { consentErr.textContent = ok ? '' : CONSENT_ERROR; consentErr.hidden = ok; }
      if (consent) { if (ok) consent.removeAttribute('aria-invalid'); else consent.setAttribute('aria-invalid', 'true'); }
    }
    // The browser blocks submit before our handler when a required box is unchecked: catch its invalid event.
    if (consent) consent.addEventListener('invalid', (event) => { event.preventDefault(); showConsent(false); });
    if (consent) consent.addEventListener('change', () => {
      if (consent.checked) { if (consentAt && !consentAt.value) consentAt.value = new Date().toISOString(); showConsent(true); }
      else if (consentAt) consentAt.value = '';
    });
    form.addEventListener('submit', async (event) => {
      if (consent && !consent.checked) {
        event.preventDefault();
        const othersMissing = [...form.elements].some((el) => el !== consent && el.willValidate && !el.checkValidity());
        if (othersMissing) form.reportValidity(); // the browser shows its own messages for the other fields
        showConsent(false);
        if (!othersMissing) consent.focus();
        return;
      }
      if (!form.checkValidity()) return; // the browser shows its own messages
      if (consentAt && !consentAt.value) consentAt.value = new Date().toISOString();
      event.preventDefault();
      const plan = demo ? planFor(capacity ? capacity.value : '') : (form.dataset.plan || 'hosted');
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      status.removeAttribute('data-state');
      status.textContent = 'Sending...';
      if (plan === 'hosted' && !demo) {
        const go = await startCheckout(new FormData(form));
        if (go.ok) {
          status.textContent = GOING;
          window.location.assign(go.url);
          return; // the button stays disabled while the browser leaves
        }
        status.dataset.state = 'error';
        status.textContent = go.error ? go.error + ' ' + FAIL.replace('We could not send that. ', '') : FAIL;
        button.disabled = false;
        return;
      }
      const sent = { name: clean(form.elements.name && form.elements.name.value), email: clean(form.elements.email && form.elements.email.value) };
      const result = await submitRequest(new FormData(form), undefined, form.action);
      if (result.ok) {
        form.reset();
        if (!demo) applyPlan(form, 'hosted');
        if (demo && window.DoorPassAnalytics) window.DoorPassAnalytics.track('demo-submitted', plan);
        status.textContent = demo ? DEMO_DONE : COPY[plan].done;
        if (demo) showDemoDone(form, sent);
      } else {
        status.dataset.state = 'error';
        status.textContent = FAIL;
      }
      button.disabled = false;
    });
  }
}
