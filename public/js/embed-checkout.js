// DoorPass site: mounts Stripe's embedded Checkout inside the page. The card form is Stripe's own iframe;
// this file only passes it a client secret and never sees, reads or stores card data.
// mountCheckout never throws: on any failure it returns { ok: false } and calls onError.
// A call replaced by a newer one returns { ok: false, superseded: true } and does NOT call onError.
(function () {
  'use strict';
  const STRIPE_SRC = 'https://js.stripe.com/endive/stripe.js';
  const SCRIPT_ID = 'doorpass-stripe-js';
  const TIMEOUT_MS = 8000;
  const SECRET_RE = /^cs_(test|live)_[A-Za-z0-9_]+_secret_(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2})+$/;
  const KEY_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;

  // Builds a Stripe.js loader. Injects the script once and reuses the promise; on timeout or error the failed
  // script tag is removed and the cache reset so a retry injects exactly one fresh tag.
  function createLoader(env) {
    const e = env || {};
    let cached = null;
    return function load() {
      if (cached) return cached;
      const win = e.window || (typeof window !== 'undefined' ? window : undefined);
      const doc = e.document || (typeof document !== 'undefined' ? document : undefined);
      const setT = e.setTimeout || setTimeout;
      const clearT = e.clearTimeout || clearTimeout;
      const p = new Promise((resolve, reject) => {
        if (win && typeof win.Stripe === 'function') return resolve(win.Stripe);
        let script = null;
        let settled = false;
        let timer = null;
        const finish = (ok, value) => {
          if (settled) return;
          settled = true;
          clearT(timer);
          if (ok) return resolve(value);
          try { if (script && typeof script.remove === 'function') script.remove(); } catch (x) { /* ignore */ }
          reject(value);
        };
        timer = setT(() => finish(false, new Error('Stripe.js timed out')), TIMEOUT_MS);
        try {
          script = doc.createElement('script');
          script.id = SCRIPT_ID;
          script.src = STRIPE_SRC;
          script.async = true;
          script.onload = () => (win && typeof win.Stripe === 'function' ? finish(true, win.Stripe) : finish(false, new Error('Stripe.js missing')));
          script.onerror = () => finish(false, new Error('Stripe.js failed to load'));
          doc.head.appendChild(script);
        } catch (x) { finish(false, x); }
      });
      cached = p;
      p.catch(() => { if (cached === p) cached = null; });
      return p;
    };
  }

  const defaultLoad = createLoader();
  let current = null; // the one live instance on this page: { instance, container, done, superseded }

  function validCredentials(c) {
    if (!c || typeof c.clientSecret !== 'string' || typeof c.publishableKey !== 'string') return false;
    const s = SECRET_RE.exec(c.clientSecret);
    const k = KEY_RE.exec(c.publishableKey);
    return !!(s && k && s[1] === k[1]);
  }

  function teardown(entry, superseded) {
    if (!entry || entry.done) return;
    entry.done = true;
    if (superseded) entry.superseded = true;
    if (current === entry) current = null;
    try { entry.instance && entry.instance.destroy(); } catch (x) { /* already gone */ }
    try {
      if (entry.container) { entry.container.textContent = ''; entry.container.hidden = true; }
    } catch (x) { /* container gone */ }
  }

  function withTimeout(promise, ms, msg) {
    let timer;
    const t = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(msg)), ms); });
    return Promise.race([promise, t]).finally(() => clearTimeout(timer));
  }

  async function run(creds, options, load, timeoutMs) {
    const opts = options || {};
    const container = opts.container;
    const gone = { ok: false, superseded: true, destroy() {} };
    const fail = (err) => {
      try { if (typeof opts.onError === 'function') opts.onError(err); } catch (x) { /* never throw */ }
      return { ok: false, destroy() {} };
    };
    const entry = { instance: null, container, done: false, superseded: false };
    try {
      if (!validCredentials(creds)) return fail(new Error('Invalid checkout credentials'));
      if (!container) return fail(new Error('No checkout container'));
      teardown(current, true); // one live instance per page: a double submit replaces the first
      current = entry;
      const Stripe = await load();
      if (entry.done) return gone;
      const stripe = Stripe(creds.publishableKey);
      // Stripe renamed initEmbeddedCheckout to createEmbeddedCheckoutPage; prefer the new name.
      const init = typeof stripe.createEmbeddedCheckoutPage === 'function' ? 'createEmbeddedCheckoutPage' : 'initEmbeddedCheckout';
      const clientSecret = creds.clientSecret;
      const pending = Promise.resolve(stripe[init]({ fetchClientSecret: async () => clientSecret }));
      // If init times out and resolves later, destroy the late instance instead of leaking it.
      pending.then((late) => { if (entry.done && late && late !== entry.instance) { try { late.destroy(); } catch (x) { /* ignore */ } } }, () => {});
      const instance = await withTimeout(pending, timeoutMs, 'Checkout timed out');
      if (entry.done) { try { instance.destroy(); } catch (x) { /* ignore */ } return gone; }
      entry.instance = instance;
      instance.mount(container);
      container.hidden = false;
      return { ok: true, destroy() { teardown(entry, false); } };
    } catch (err) {
      const wasSuperseded = entry.superseded;
      teardown(entry, false);
      return wasSuperseded ? gone : fail(err);
    }
  }

  // Production entry point: the Stripe loader and timeout cannot be substituted by the caller.
  function mountCheckout(creds, options) {
    const o = options || {};
    return run(creds, { container: o.container, onError: o.onError }, defaultLoad, TIMEOUT_MS);
  }

  // Test hook, reachable only through module.exports (never on window).
  function mountCheckoutForTest(creds, options) {
    const o = options || {};
    const load = typeof o.loadStripe === 'function' ? o.loadStripe : defaultLoad;
    return run(creds, o, load, typeof o.timeoutMs === 'number' ? o.timeoutMs : TIMEOUT_MS);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { mountCheckout: mountCheckoutForTest, createLoader, STRIPE_SRC, SCRIPT_ID, TIMEOUT_MS };
  }
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'DoorPassEmbed', { value: Object.freeze({ mountCheckout }), writable: false, configurable: false });
  }
})();
