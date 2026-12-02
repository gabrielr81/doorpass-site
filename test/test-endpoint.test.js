const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { applyTestEndpoint, parseTestEndpoint } = require('../tools/test-endpoint');
const { read } = require('./helpers');

const LIVE = "const HOSTED_ENDPOINT = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout';";
const URL_OK = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout-test';

test('applyTestEndpoint replaces exactly the HOSTED_ENDPOINT declaration', () => {
  const out = applyTestEndpoint(`// head\n${LIVE}\nconst X = 1;\n`, URL_OK);
  assert.ok(out.includes(`const HOSTED_ENDPOINT = '${URL_OK}';`));
  assert.ok(!out.includes("doorpass-hosted-checkout';"));
  assert.ok(out.includes('// head') && out.includes('const X = 1;'));
});

test('applyTestEndpoint fails loudly when the declaration is missing or duplicated', () => {
  assert.throws(() => applyTestEndpoint('const Y = 1;', URL_OK), /HOSTED_ENDPOINT/);
  assert.throws(() => applyTestEndpoint(`${LIVE}\n${LIVE}`, URL_OK), /HOSTED_ENDPOINT/);
});

test('applyTestEndpoint rejects an invalid endpoint', () => {
  assert.throws(() => applyTestEndpoint(LIVE, "http://example.com/x"), /https/);
  assert.throws(() => applyTestEndpoint(LIVE, "https://a.com/x';alert(1);//"), /endpoint/i);
});

test('the real public/js/main.js has exactly one replaceable declaration', () => {
  const out = applyTestEndpoint(read('public/js/main.js'), URL_OK);
  assert.ok(out.includes(URL_OK));
});

test('parseTestEndpoint: unset is null, https with a valid host passes, others throw', () => {
  assert.strictEqual(parseTestEndpoint(undefined), null);
  assert.strictEqual(parseTestEndpoint(''), null);
  assert.deepStrictEqual(parseTestEndpoint(URL_OK), { url: URL_OK, origin: 'https://n8n-k7si.srv2090917.hstgr.cloud' });
  for (const bad of ['http://x.example/a', 'not a url', 'https://localhost/a', 'https://nodot/a', 'ftp://x.example/a', 'https://u:p@x.example/a', "https://x.example/a'b"]) {
    assert.throws(() => parseTestEndpoint(bad), /DOORPASS_TEST_ENDPOINT/, bad);
  }
});

test('the test endpoint override never reaches nginx or the Docker image', () => {
  for (const f of ['Dockerfile', 'nginx.conf', 'docker-compose.vps.yml', 'docker-compose.yml']) {
    const text = read(f);
    assert.ok(!/DOORPASS_TEST_ENDPOINT/.test(text), `${f} mentions DOORPASS_TEST_ENDPOINT`);
    assert.ok(!/dev-server|test-endpoint/.test(text), `${f} mentions the dev server`);
  }
});
