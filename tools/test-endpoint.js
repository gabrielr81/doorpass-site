// Dev-only: lets tools/dev-server.js point the sign-up form at a test copy of the n8n checkout.
// Never used by nginx or the Docker image (test/test-endpoint.test.js guards that).
const DECLARATION = /const HOSTED_ENDPOINT = '[^']*';/g;

// Returns null when unset, { url, origin } when valid, throws a clear error otherwise.
function parseTestEndpoint(value) {
  if (value === undefined || value === '') return null;
  const fail = (why) => { throw new Error(`DOORPASS_TEST_ENDPOINT ${why}: ${JSON.stringify(value)}`); };
  let u;
  try { u = new URL(value); } catch { return fail('is not a valid URL'); }
  if (u.protocol !== 'https:') fail('must be an https URL');
  if (u.username || u.password) fail('must not contain credentials');
  if (!u.hostname.includes('.') || u.hostname === 'localhost') fail('must use a real host name');
  if (/['"\\\s<>`]/.test(value)) fail('contains characters that are not allowed');
  return { url: u.href === value || u.href === value + '/' ? value : u.href, origin: u.origin };
}

function applyTestEndpoint(source, endpoint) {
  const parsed = parseTestEndpoint(endpoint);
  if (!parsed) throw new Error('applyTestEndpoint needs an https endpoint');
  const found = source.match(DECLARATION) || [];
  if (found.length !== 1) throw new Error(`expected exactly one HOSTED_ENDPOINT declaration, found ${found.length}`);
  const out = source.replace(DECLARATION, () => `const HOSTED_ENDPOINT = '${parsed.url}';`);
  if (!out.includes(`const HOSTED_ENDPOINT = '${parsed.url}';`)) throw new Error('HOSTED_ENDPOINT replacement did not happen');
  return out;
}

module.exports = { applyTestEndpoint, parseTestEndpoint };
