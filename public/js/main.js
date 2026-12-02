// DoorPass site: sign-up form. Hosted (JavaScript on): n8n creates an embedded Stripe Checkout session and the card form
// is mounted on this page (labelled fallback: the hosted checkout.stripe.com page), then Stripe returns to /welcome.html. Dedicated, or JavaScript off: plain POST to n8n, then /thanks.html?plan=.
const FIELDS = ['name', 'venue', 'email', 'phone', 'venue_type', 'capacity', 'plan'];
const MAX = 200;
const HOSTED_ENDPOINT = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout';
const GOING = 'Taking you to secure payment...';
const COPY = {
  hosted: { button: 'Get your account', done: "You're in. Check your email for your sign-in link." },
  dedicated: { button: 'Request Dedicated', done: "Thanks. We'll call you within the next business day." },
};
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
function buildBody(data) {
  const fd = typeof FormData !== 'undefined' && data instanceof FormData ? data : new FormData(data);
  if (clean(fd.get('website')) !== '') return null; // honeypot: pretend success, send nothing
  const body = new URLSearchParams();
  for (const f of FIELDS) body.set(f, clean(fd.get(f)));
  if (!COPY[body.get('plan')]) body.set('plan', planFor(body.get('capacity')));
  body.set('source', 'doorpass.vip');
  return body;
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

const SECRET_RE = /^cs_(test|live)_[A-Za-z0-9_]+_secret_(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2})+$/;
const KEY_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;
const HOSTED_URL = 'https://checkout.stripe.com/';

// Hosted: asks n8n for a Stripe Checkout. Never throws. Returns
//   { ok: true, clientSecret, publishableKey }  the default (embedded) request; both values are format-checked
//   { ok: true, url }                           only for { hosted: true } (the labelled fallback) and only a https://checkout.stripe.com/ address
//   { ok: false, error? }                       anything else
// A url reply to the embedded request is refused: the page mounts a card form or goes to the labelled fallback, nothing else.
async function startCheckout(data, fetchImpl, endpoint, options) {
  try {
    const hosted = Boolean(options && options.hosted);
    const body = buildBody(data);
    if (!body) return { ok: true, url: '/thanks.html' };
    if (hosted) body.set('hosted', '1');
    const res = await (fetchImpl || fetch)(endpoint || HOSTED_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
      body: body.toString(),
    });
    let json = {};
    try { json = (await res.json()) || {}; } catch (e) { json = {}; }
    if (res && res.ok) {
      if (hosted) {
        const url = typeof json.url === 'string' ? json.url : '';
        if (url.startsWith(HOSTED_URL) && url.length > HOSTED_URL.length) return { ok: true, url };
      } else {
        const { clientSecret, publishableKey } = json;
        const s = typeof clientSecret === 'string' ? SECRET_RE.exec(clientSecret) : null;
        const k = typeof publishableKey === 'string' ? KEY_RE.exec(publishableKey) : null;
        if (s && k && s[1] === k[1]) return { ok: true, clientSecret, publishableKey };
      }
    }
    return typeof json.error === 'string' && json.error ? { ok: false, error: clean(json.error) } : { ok: false };
  } catch (e) {
    return { ok: false };
  }
}

// The Hosted sign-up flow. Returns { ok: true, mode: 'embedded' | 'hosted' }, { ok: true } (honeypot, after going to /thanks.html),
// { ok: false, error? } or { ok: false, superseded: true }. Never throws.
//   1. ask n8n for an embedded session and mount Stripe's card form on the page;
//   2. if that fails (or embed-checkout.js never loaded, e.g. an ad blocker), make ONE hosted request and go to the
//      checkout.stripe.com address it returns. The form is never left blank.
// deps: { fetchImpl, endpoint, embed (window.DoorPassEmbed), container, assign (location.assign), onError }
async function signUp(data, deps) {
  const d = deps || {};
  const assign = d.assign || ((u) => window.location.assign(u));
  try {
    const canMount = Boolean(d.embed && typeof d.embed.mountCheckout === 'function');
    // No embed script (blocked or failed to load): nothing can show a card form, so go straight to the hosted request.
    const first = canMount ? await startCheckout(data, d.fetchImpl, d.endpoint) : await startCheckout(data, d.fetchImpl, d.endpoint, { hosted: true });
    if (!canMount) {
      if (first.ok) { assign(first.url); return first.url === '/thanks.html' ? { ok: true } : { ok: true, mode: 'hosted' }; }
      return first;
    }
    if (first.ok && !first.clientSecret) { assign(first.url); return { ok: true }; } // honeypot only
    if (first.ok) {
      let mounted;
      try {
        mounted = await d.embed.mountCheckout({ clientSecret: first.clientSecret, publishableKey: first.publishableKey }, { container: d.container, onError: d.onError });
      } catch (e) { mounted = { ok: false }; }
      if (mounted && mounted.ok) return { ok: true, mode: 'embedded' };
      if (mounted && mounted.superseded) return { ok: false, superseded: true };
    } else if (!first.ok && first.error) {
      return first; // n8n's own message (for example, over 500 capacity)
    }
    // otherwise the embedded request failed, or there is no mount function: one hosted request below
    const fallback = await startCheckout(data, d.fetchImpl, d.endpoint, { hosted: true });
    if (fallback.ok) { assign(fallback.url); return { ok: true, mode: 'hosted' }; }
    return fallback;
  } catch (e) {
    return { ok: false };
  }
}

if (typeof module !== 'undefined') module.exports = { submitRequest, startCheckout, signUp, buildBody, HOSTED_ENDPOINT, clean, planFor, applyPlan, FIELDS, MAX, COPY };

if (typeof document !== 'undefined') {
  const form = document.getElementById('request-form');
  const status = document.getElementById('form-status');
  if (form && status) {
    const capacity = form.querySelector('[name="capacity"]');
    // Pricing and hero buttons pick the plan before scrolling to the form.
    document.querySelectorAll('[data-plan]').forEach((a) => a.addEventListener('click', () => {
      const plan = a.dataset.plan;
      applyPlan(form, plan);
      if (capacity) capacity.value = plan === 'dedicated' ? 'over-500' : capacity.value === 'over-500' ? '' : capacity.value;
    }));
    if (capacity) capacity.addEventListener('change', () => applyPlan(form, planFor(capacity.value)));
    form.addEventListener('submit', async (event) => {
      if (!form.checkValidity()) return; // the browser shows its own messages
      event.preventDefault();
      const plan = form.dataset.plan || 'hosted';
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      status.removeAttribute('data-state');
      status.textContent = 'Sending...';
      if (plan === 'hosted') {
        const embedBox = document.getElementById('checkout-embed');
        const go = await signUp(new FormData(form), {
          embed: window.DoorPassEmbed,
          container: embedBox,
          onError: () => { status.textContent = 'Opening secure payment...'; },
        });
        if (go.ok && go.mode === 'embedded') {
          status.textContent = 'Enter your card below to finish. Your sign-in link is emailed right after payment.';
          form.hidden = true; // one live checkout; Stripe's own form takes over
          if (embedBox && embedBox.scrollIntoView) embedBox.scrollIntoView({ block: 'center' });
          return;
        }
        if (go.ok) {
          status.textContent = GOING;
          return; // the browser is leaving; the button stays disabled
        }
        if (go.superseded) return;
        status.dataset.state = 'error';
        status.textContent = go.error ? go.error + ' ' + FAIL.replace('We could not send that. ', '') : FAIL;
        button.disabled = false;
        return;
      }
      const result = await submitRequest(new FormData(form), undefined, form.action);
      if (result.ok) {
        form.reset();
        applyPlan(form, 'hosted');
        status.textContent = COPY[plan].done;
      } else {
        status.dataset.state = 'error';
        status.textContent = FAIL;
      }
      button.disabled = false;
    });
  }
}
