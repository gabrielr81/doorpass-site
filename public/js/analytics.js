// DoorPass: cookieless Umami events (self-hosted at analytics.doorpass.vip).
// Only fixed event names and a plan name (free_upfront, monthly; demo still uses dedicated) are ever sent. Never names, emails or other personal info.
(function (root) {
  const PLANS = ['free_upfront', 'monthly', 'basic', 'hosted', 'dedicated'];
  function track(name, plan) {
    try {
      const u = root.umami;
      if (!u || typeof u.track !== 'function' || !/^[a-z0-9-]{1,50}$/.test(name)) return false;
      if (PLANS.includes(plan)) u.track(name, { plan: plan }); else u.track(name);
      return true;
    } catch (e) { return false; } // analytics must never break the page
  }
  // Ad tags (utm_source, utm_medium, utm_campaign) of the page a visitor landed on, kept in this tab only
  // (sessionStorage, no cookie), so a request sent from another page still says which ad brought them.
  const UTM = ['utm_source', 'utm_medium', 'utm_campaign'];
  const KEY = 'dp_utm';
  function store() { try { return root.sessionStorage || null; } catch (e) { return null; } }
  function remember(search, s) {
    s = s || store();
    if (!s) return null;
    try {
      const q = new URLSearchParams(search || '');
      const tags = {};
      for (const f of UTM) { const v = String(q.get(f) || '').trim().slice(0, 100); if (v) tags[f] = v; }
      if (Object.keys(tags).length && !s.getItem(KEY)) s.setItem(KEY, JSON.stringify(tags)); // first ad wins
      return utm(s);
    } catch (e) { return null; }
  }
  function utm(s) {
    s = s || store();
    try { const v = s && JSON.parse(s.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  if (root.location) remember(root.location.search);
  const api = { track: track, PLANS: PLANS, remember: remember, utm: utm, UTM: UTM };
  if (typeof module !== 'undefined') module.exports = api;
  root.DoorPassAnalytics = api;
})(typeof window !== 'undefined' ? window : globalThis);
