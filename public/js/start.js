// DoorPass site: free Basic sign-up (/start). With JavaScript: posts to n8n asking for JSON and shows its message inline.
// Without JavaScript: a plain POST; n8n redirects to /start/check-email.html, or back here with ?error=.
const START_ENDPOINT = 'https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-basic-signup';
const START_FIELDS = ['name', 'venue', 'email', 'phone', 'venue_type', 'tz', 'agree', 'website', 'code'];
// A one-event trial code from DoorPass (#285): doorpass.vip/start/?code=DP-XXXXXXXX fills the code field.
const START_CODE = /^DP-[0-9A-F]{8}$/;
function codeFromQuery(search) {
  const c = String(new URLSearchParams(search || '').get('code') || '').trim().toUpperCase();
  return START_CODE.test(c) ? c : '';
}
const START_FAIL = 'We could not send that. Your answers are still here. Try again, or email gabriel@getrevenuecopilot.com.';

// Returns {ok: true} or {ok: false, error}. Never throws. A filled honeypot is sent too: n8n answers it like a real sign-up.
async function startBasic(data, fetchImpl, endpoint) {
  try {
    const fd = typeof FormData !== 'undefined' && data instanceof FormData ? data : new FormData(data);
    const body = new URLSearchParams();
    for (const f of START_FIELDS) body.set(f, String(fd.get(f) == null ? '' : fd.get(f)).trim().slice(0, 200));
    const res = await (fetchImpl || fetch)(endpoint || START_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
      body: body.toString(),
    });
    let json = {};
    try { json = (await res.json()) || {}; } catch (e) { json = {}; }
    if (res && res.ok && json.ok === true) return { ok: true };
    return { ok: false, error: typeof json.error === 'string' && json.error ? json.error.slice(0, 200) : START_FAIL };
  } catch (e) {
    return { ok: false, error: START_FAIL };
  }
}

if (typeof module !== 'undefined') module.exports = { codeFromQuery, startBasic, START_ENDPOINT, START_FIELDS, START_FAIL };

if (typeof document !== 'undefined') {
  const form = document.getElementById('start-form');
  const status = document.getElementById('start-status');
  const banner = document.getElementById('start-error');
  const back = new URLSearchParams(location.search).get('error');
  if (banner && back) { banner.textContent = back.slice(0, 200); banner.hidden = false; }
  const codeField = document.getElementById('s-code');
  const code = codeFromQuery(location.search);
  if (codeField && code) codeField.value = code;
  if (form && status) {
    form.addEventListener('submit', async (event) => {
      if (!form.checkValidity()) return; // the browser shows its own messages
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      status.removeAttribute('data-state');
      status.textContent = 'Sending...';
      const r = await startBasic(new FormData(form));
      if (r.ok) { window.location.assign('/start/check-email.html'); return; }
      status.dataset.state = 'error';
      status.textContent = r.error;
      button.disabled = false;
    });
  }
}
