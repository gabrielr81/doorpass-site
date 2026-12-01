// DoorPass site: mounts Stripe's embedded Checkout inside the page. The card form is Stripe's own iframe;
// this file only passes it a client secret and never sees, reads or stores card data.
// mountCheckout never throws: on any failure it returns { ok: false } and calls onError.
const STRIPE_SRC = 'https://js.stripe.com/v3/';
const LOAD_TIMEOUT_MS = 8000;
const SECRET_RE = /^cs_(test|live)_[A-Za-z0-9_]+_secret_[A-Za-z0-9_]+$/;
const KEY_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;

let stripePromise = null;
let current = null; // the one live instance on this page: { instance, container, done }

// Injects Stripe.js once and resolves to the global Stripe factory. Later calls reuse the same promise
// (a failed load is forgotten so a retry can try again).
function loadStripe() {
  if (stripePromise) return stripePromise;
  stripePromise = new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && typeof window.Stripe === 'function') return resolve(window.Stripe);
    let settled = false;
    const finish = (fn, value) => { if (!settled) { settled = true; clearTimeout(timer); fn(value); } };
    const timer = setTimeout(() => finish(reject, new Error('Stripe.js timed out')), LOAD_TIMEOUT_MS);
    try {
      const s = document.createElement('script');
      s.src = STRIPE_SRC;
      s.async = true;
      s.onload = () => (typeof window.Stripe === 'function' ? finish(resolve, window.Stripe) : finish(reject, new Error('Stripe.js missing')));
      s.onerror = () => finish(reject, new Error('Stripe.js failed to load'));
      document.head.appendChild(s);
    } catch (e) { finish(reject, e); }
  });
  stripePromise.catch(() => { stripePromise = null; });
  return stripePromise;
}

function validCredentials(c) {
  if (!c || typeof c.clientSecret !== 'string' || typeof c.publishableKey !== 'string') return false;
  const s = SECRET_RE.exec(c.clientSecret);
  const k = KEY_RE.exec(c.publishableKey);
  return !!(s && k && s[1] === k[1]);
}

function teardown(entry) {
  if (!entry || entry.done) return;
  entry.done = true;
  if (current === entry) current = null;
  try { entry.instance && entry.instance.destroy(); } catch (e) { /* already gone */ }
  try {
    if (entry.container) { entry.container.textContent = ''; entry.container.hidden = true; }
  } catch (e) { /* container gone */ }
}

async function mountCheckout(creds, options) {
  const opts = options || {};
  const container = opts.container;
  const load = typeof opts.loadStripe === 'function' ? opts.loadStripe : loadStripe;
  const fail = (err) => {
    try { if (typeof opts.onError === 'function') opts.onError(err); } catch (e) { /* never throw */ }
    return { ok: false, destroy() {} };
  };
  const entry = { instance: null, container, done: false };
  try {
    if (!validCredentials(creds)) return fail(new Error('Invalid checkout credentials'));
    if (!container) return fail(new Error('No checkout container'));
    teardown(current); // one live instance per page: a double submit replaces the first
    current = entry;
    const Stripe = await load();
    if (entry.done) return { ok: false, destroy() {} }; // superseded while Stripe.js was loading
    const stripe = Stripe(creds.publishableKey);
    // Stripe renamed initEmbeddedCheckout to createEmbeddedCheckoutPage on newer API versions; accept either.
    const init = typeof stripe.initEmbeddedCheckout === 'function' ? 'initEmbeddedCheckout' : 'createEmbeddedCheckoutPage';
    const clientSecret = creds.clientSecret;
    const instance = await stripe[init]({ fetchClientSecret: async () => clientSecret });
    if (entry.done) { try { instance.destroy(); } catch (e) { /* ignore */ } return { ok: false, destroy() {} }; }
    entry.instance = instance;
    instance.mount(container);
    container.hidden = false;
    return { ok: true, destroy() { teardown(entry); } };
  } catch (err) {
    teardown(entry);
    return fail(err);
  }
}

if (typeof module !== 'undefined') module.exports = { mountCheckout, loadStripe };
if (typeof window !== 'undefined') window.DoorPassEmbed = { mountCheckout };
