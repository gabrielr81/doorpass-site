const test = require('node:test');
const assert = require('node:assert');
const { mountCheckout } = require('../public/js/embed-checkout.js');

const SECRET = 'cs_test_a1B2c3_secret_x9Y8z7';
const KEY = 'pk_test_51AbCdEf';
const creds = (over = {}) => ({ clientSecret: SECRET, publishableKey: KEY, ...over });
const box = () => ({ hidden: true, textContent: 'old' });

// Fake Stripe.js. `method` is the embedded-checkout entry point name.
function fakeStripe({ method = 'initEmbeddedCheckout', failInit = false, failMount = false } = {}) {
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

test('uses createEmbeddedCheckoutPage when Stripe.js has renamed the entry point', async () => {
  const { factory, log } = fakeStripe({ method: 'createEmbeddedCheckoutPage' });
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
