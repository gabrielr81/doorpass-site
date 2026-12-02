const test = require('node:test');
const assert = require('node:assert');
const { mountCheckout, createLoader, STRIPE_SRC, SCRIPT_ID } = require('../public/js/embed-checkout.js');

const SECRET = 'cs_test_a1B2c3_secret_x9Y8z7';
const KEY = 'pk_test_51AbCdEf';
const creds = (over = {}) => ({ clientSecret: SECRET, publishableKey: KEY, ...over });
const box = () => ({ hidden: false, textContent: 'old' });

// Fake Stripe.js. `method` is the embedded-checkout entry point name.
function fakeStripe({ method = 'createEmbeddedCheckoutPage', failInit = false, failMount = false } = {}) {
  const log = { keys: [], inits: [], mounted: [], destroyed: 0, secrets: [] };
  const factory = (key) => {
    log.keys.push(key);
    return {
      [method]: async (opts) => {
        if (failInit) throw new Error('init failed');
        log.inits.push(opts);
        log.secrets.push(await opts.fetchClientSecret());
        const inst = { mount(c) { if (failMount) throw new Error('mount failed'); log.mounted.push(c); }, destroy() { log.destroyed++; } };
        log.last = inst;
        return inst;
      },
    };
  };
  return { factory, log };
}

test('mounts embedded checkout with the given client secret and shows the container', async () => {
  const { factory, log } = fakeStripe();
  const container = box();
  const r = await mountCheckout(creds(), { container, loadStripe: async () => factory, onError() { throw new Error('unexpected'); } });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(typeof r.destroy, 'function');
  assert.deepStrictEqual(log.keys, [KEY]);
  assert.deepStrictEqual(log.secrets, [SECRET]);
  assert.deepStrictEqual(log.mounted, [container]);
  assert.strictEqual(container.hidden, false);
});

test('prefers createEmbeddedCheckoutPage when both entry points exist', async () => {
  const calls = [];
  const inst = { mount() {}, destroy() {} };
  const factory = () => ({
    createEmbeddedCheckoutPage: async () => { calls.push('new'); return inst; },
    initEmbeddedCheckout: async () => { calls.push('old'); return inst; },
  });
  const r = await mountCheckout(creds(), { container: box(), loadStripe: async () => factory, onError() {} });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(calls, ['new']);
});

test('falls back to initEmbeddedCheckout only when the new name is absent', async () => {
  const { factory, log } = fakeStripe({ method: 'initEmbeddedCheckout' });
  const r = await mountCheckout(creds(), { container: box(), loadStripe: async () => factory, onError() {} });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(log.secrets, [SECRET]);
});

test('second mount destroys the first', async () => {
  const { factory, log } = fakeStripe();
  const load = async () => factory;
  const c = box();
  await mountCheckout(creds(), { container: c, loadStripe: load, onError() {} });
  const first = log.last;
  assert.strictEqual(log.destroyed, 0);
  await mountCheckout(creds(), { container: c, loadStripe: load, onError() {} });
  assert.strictEqual(log.destroyed, 1);
  assert.notStrictEqual(log.last, first);
  assert.strictEqual(log.mounted.length, 2);
});

test('a stale destroy() from an earlier mount does not kill the newer instance', async () => {
  const { factory, log } = fakeStripe();
  const load = async () => factory;
  const c = box();
  const a = await mountCheckout(creds(), { container: c, loadStripe: load, onError() {} });
  await mountCheckout(creds(), { container: c, loadStripe: load, onError() {} });
  const before = log.destroyed;
  a.destroy();
  assert.strictEqual(log.destroyed, before);
  assert.strictEqual(c.hidden, false);
});

test('returns {ok:false} and calls onError when Stripe.js fails to load (ad blocker)', async () => {
  const errs = [];
  const c = box();
  const r = await mountCheckout(creds(), { container: c, loadStripe: async () => { throw new Error('blocked'); }, onError: (e) => errs.push(e) });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(errs.length, 1);
  assert.strictEqual(c.hidden, true);
  assert.doesNotThrow(() => r.destroy());
});

test('returns {ok:false} and calls onError when initEmbeddedCheckout throws', async () => {
  const { factory } = fakeStripe({ failInit: true });
  const errs = [];
  const r = await mountCheckout(creds(), { container: box(), loadStripe: async () => factory, onError: (e) => errs.push(e) });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(errs.length, 1);
});

test('mount failure destroys the half-built instance, hides the container and reports', async () => {
  const { factory, log } = fakeStripe({ failMount: true });
  const errs = [];
  const c = box();
  const r = await mountCheckout(creds(), { container: c, loadStripe: async () => factory, onError: (e) => errs.push(e) });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(log.destroyed, 1);
  assert.strictEqual(c.hidden, true);
  assert.strictEqual(errs.length, 1);
});

test('invalid credentials are rejected without loading Stripe', async () => {
  const bad = [
    creds({ clientSecret: 'nope' }),
    creds({ clientSecret: 'cs_test_abc_secret_' }),
    creds({ publishableKey: 'sk_test_abc' }),
    creds({ publishableKey: 'pk_test_' }),
    creds({ clientSecret: 'cs_live_abc_secret_xyz' }), // mode mismatch with pk_test
    creds({ publishableKey: 'pk_live_abc' }),          // mode mismatch with cs_test
    creds({ clientSecret: 'cs_test_abc_secret_x"><script>' }),
    {}, null, undefined, { clientSecret: 5, publishableKey: {} },
  ];
  for (const c of bad) {
    let loads = 0, errs = 0;
    const r = await mountCheckout(c, { container: box(), loadStripe: async () => { loads++; }, onError: () => errs++ });
    assert.strictEqual(r.ok, false, JSON.stringify(c));
    assert.strictEqual(loads, 0);
    assert.strictEqual(errs, 1);
  }
});

test('live keys of matching mode are accepted', async () => {
  const { factory } = fakeStripe();
  const r = await mountCheckout({ clientSecret: 'cs_live_a1_secret_b2', publishableKey: 'pk_live_abc123' }, { container: box(), loadStripe: async () => factory, onError() {} });
  assert.strictEqual(r.ok, true);
});

test('never throws, even with no options or a throwing onError', async () => {
  await assert.doesNotReject(() => mountCheckout(creds(), undefined));
  await assert.doesNotReject(() => mountCheckout(creds(), { container: null, loadStripe: async () => { throw new Error('x'); }, onError() { throw new Error('boom'); } }));
  const r = await mountCheckout(creds(), { loadStripe: async () => fakeStripe().factory });
  assert.strictEqual(r.ok, false);
});

test('destroy empties and hides the container', async () => {
  const { factory, log } = fakeStripe();
  const c = box();
  const r = await mountCheckout(creds(), { container: c, loadStripe: async () => factory, onError() {} });
  r.destroy();
  assert.strictEqual(log.destroyed, 1);
  assert.strictEqual(c.hidden, true);
  assert.strictEqual(c.textContent, '');
  assert.doesNotThrow(() => r.destroy());
  assert.strictEqual(log.destroyed, 1);
});

// ---- superseded-during-load race ----
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test('race: a second mount while the first is still loading wins; the first mounts nothing', async () => {
  const { factory, log } = fakeStripe();
  const d = deferred();
  const errs = [];
  const cA = box(), cB = box();
  const pA = mountCheckout(creds(), { container: cA, loadStripe: () => d.promise, onError: (e) => errs.push(e) });
  const pB = mountCheckout(creds(), { container: cB, loadStripe: async () => factory, onError: (e) => errs.push(e) });
  const rB = await pB;
  d.resolve(factory); // A's load finishes late
  const rA = await pA;
  assert.strictEqual(rB.ok, true);
  assert.strictEqual(rA.ok, false);
  assert.strictEqual(rA.superseded, true);
  assert.deepStrictEqual(log.mounted, [cB]);
  assert.strictEqual(log.inits.length, 1);
  assert.strictEqual(cB.hidden, false);
  assert.deepStrictEqual(errs, []);
});

test('race: a late init result of a superseded call is destroyed and never mounted', async () => {
  const d = deferred();
  const destroyed = [], mounted = [];
  const lateInst = { mount(c) { mounted.push(c); }, destroy() { destroyed.push('late'); } };
  const slow = () => ({ createEmbeddedCheckoutPage: () => d.promise });
  const { factory, log } = fakeStripe();
  const pA = mountCheckout(creds(), { container: box(), loadStripe: async () => slow, onError() {} });
  await new Promise((r) => setImmediate(r)); // let A reach init
  const rB = await mountCheckout(creds(), { container: box(), loadStripe: async () => factory, onError() {} });
  d.resolve(lateInst);
  const rA = await pA;
  assert.strictEqual(rB.ok, true);
  assert.strictEqual(rA.ok, false);
  assert.deepStrictEqual(mounted, []);
  assert.ok(destroyed.includes('late'));
  assert.strictEqual(log.mounted.length, 1);
});

test('a superseded call that later fails does not call onError over the live checkout', async () => {
  const d = deferred();
  const errs = [];
  const { factory } = fakeStripe();
  const pA = mountCheckout(creds(), { container: box(), loadStripe: () => d.promise, onError: (e) => errs.push(e) });
  await mountCheckout(creds(), { container: box(), loadStripe: async () => factory, onError() {} });
  d.reject(new Error('late failure'));
  const rA = await pA;
  assert.strictEqual(rA.ok, false);
  assert.deepStrictEqual(errs, []);
});

test('a hung init times out: {ok:false}, onError, container hidden', async () => {
  const errs = [];
  const c = box();
  const hung = () => ({ createEmbeddedCheckoutPage: () => new Promise(() => {}) });
  const r = await mountCheckout(creds(), { container: c, loadStripe: async () => hung, onError: (e) => errs.push(e), timeoutMs: 20 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(errs.length, 1);
  assert.strictEqual(c.hidden, true);
  assert.strictEqual(c.textContent, '');
});

// ---- loadStripe ----
function fakeEnv({ withStripe = false } = {}) {
  const scripts = [];
  const timers = [];
  const win = {};
  const doc = {
    head: { appendChild(s) { scripts.push(s); s.attached = true; } },
    createElement(tag) { return { tag, attached: false, remove() { this.attached = false; } }; },
  };
  if (withStripe) win.Stripe = function Stripe() {};
  const env = {
    window: win, document: doc,
    setTimeout(fn, ms) { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.cleared = true; },
  };
  return { env, scripts, timers, win, attached: () => scripts.filter((s) => s.attached) };
}

test('loadStripe injects exactly the pinned script URL, async, with a stable id', async () => {
  assert.strictEqual(STRIPE_SRC, 'https://js.stripe.com/endive/stripe.js');
  const f = fakeEnv();
  const load = createLoader(f.env);
  const p = load();
  assert.strictEqual(f.scripts.length, 1);
  assert.strictEqual(f.scripts[0].src, 'https://js.stripe.com/endive/stripe.js');
  assert.strictEqual(f.scripts[0].async, true);
  assert.strictEqual(f.scripts[0].id, SCRIPT_ID);
  const StripeFn = function Stripe() {};
  f.win.Stripe = StripeFn;
  f.scripts[0].onload();
  assert.strictEqual(await p, StripeFn);
});

test('loadStripe injects once and reuses the same promise for concurrent and later callers', async () => {
  const f = fakeEnv();
  const load = createLoader(f.env);
  const a = load(), b = load();
  assert.strictEqual(a, b);
  f.win.Stripe = function Stripe() {};
  f.scripts[0].onload();
  await a;
  assert.strictEqual(load(), a);
  assert.strictEqual(f.scripts.length, 1);
});

test('loadStripe uses an already-present window.Stripe without injecting', async () => {
  const f = fakeEnv({ withStripe: true });
  assert.strictEqual(await createLoader(f.env)(), f.win.Stripe);
  assert.strictEqual(f.scripts.length, 0);
});

test('loadStripe rejects after 8 seconds, removes the tag, and a retry injects one fresh tag', async () => {
  const f = fakeEnv();
  const load = createLoader(f.env);
  const p = load();
  assert.strictEqual(f.timers[0].ms, 8000);
  f.timers[0].fn(); // fake clock reaches 8 s
  await assert.rejects(p, /timed out/);
  assert.strictEqual(f.attached().length, 0);
  const p2 = load();
  assert.notStrictEqual(p2, p);
  assert.strictEqual(f.scripts.length, 2);
  assert.strictEqual(f.attached().length, 1);
  f.win.Stripe = function Stripe() {};
  f.scripts[1].onload();
  await p2;
  // a late load event of the first, failed script must not matter
  f.scripts[0].onload();
  assert.strictEqual(f.attached().length, 1);
});

test('loadStripe rejects on script error, removes the tag, and resets for a retry', async () => {
  const f = fakeEnv();
  const load = createLoader(f.env);
  const p = load();
  f.scripts[0].onerror();
  await assert.rejects(p, /failed to load/);
  assert.strictEqual(f.timers[0].cleared, true);
  assert.strictEqual(f.attached().length, 0);
  load();
  assert.strictEqual(f.scripts.length, 2);
  assert.strictEqual(f.attached().length, 1);
});

test('production entry point on window ignores a caller-supplied loadStripe and is frozen', () => {
  const store = {};
  const g = { };
  // evaluate the module as a classic script with a fake window and no module.exports
  const vm = require('node:vm');
  const src = require('node:fs').readFileSync(require.resolve('../public/js/embed-checkout.js'), 'utf8');
  const ctx = { window: g, document: undefined, setTimeout, clearTimeout, console };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  assert.strictEqual(typeof g.DoorPassEmbed.mountCheckout, 'function');
  assert.ok(Object.isFrozen(g.DoorPassEmbed));
  assert.strictEqual(Object.keys(ctx).filter((k) => !['window', 'document', 'setTimeout', 'clearTimeout', 'console'].includes(k)).length, 0);
  assert.throws(() => { 'use strict'; g.DoorPassEmbed = {}; }, TypeError);
  void store;
  let called = false;
  return g.DoorPassEmbed.mountCheckout(creds(), { container: box(), loadStripe: async () => { called = true; throw new Error('x'); }, onError() {} })
    .then((r) => { assert.strictEqual(called, false); assert.strictEqual(r.ok, false); });
});

const REAL = 'cs_test_a1B2c3D4e5F6g7H8_secret_fidnd2hqcWB%2FdXFsXwq%2BcT5ph';

test('a client secret with percent-encoded token characters is mounted unchanged', async () => {
  const { factory, log } = fakeStripe();
  const r = await mountCheckout(creds({ clientSecret: REAL }), { container: box(), loadStripe: async () => factory, onError() {} });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(log.secrets, [REAL]);
});

test('a client secret with a lone % or bad percent escape or unsafe characters is rejected', async () => {
  for (const tok of ['abc%', 'abc%zz', 'abc%2', 'ab"c', 'ab c', 'ab<c', 'ab/c']) {
    let loads = 0;
    const r = await mountCheckout(creds({ clientSecret: 'cs_test_a1B2_secret_' + tok }), { container: box(), loadStripe: async () => { loads++; }, onError() {} });
    assert.strictEqual(r.ok, false, tok);
    assert.strictEqual(loads, 0, tok);
  }
});
