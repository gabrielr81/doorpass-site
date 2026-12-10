// DoorPass: cookieless Umami events (self-hosted at analytics.doorpass.vip).
// Only fixed event names and a plan name (basic, hosted, dedicated) are ever sent. Never names, emails or other personal info.
(function (root) {
  const PLANS = ['basic', 'hosted', 'dedicated'];
  function track(name, plan) {
    try {
      const u = root.umami;
      if (!u || typeof u.track !== 'function' || !/^[a-z0-9-]{1,50}$/.test(name)) return false;
      if (PLANS.includes(plan)) u.track(name, { plan: plan }); else u.track(name);
      return true;
    } catch (e) { return false; } // analytics must never break the page
  }
  const api = { track: track, PLANS: PLANS };
  if (typeof module !== 'undefined') module.exports = api;
  root.DoorPassAnalytics = api;
})(typeof window !== 'undefined' ? window : globalThis);
