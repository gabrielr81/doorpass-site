# DoorPass website

Marketing site for `doorpass.vip`. Static HTML, CSS and a little JavaScript, served by nginx behind Traefik.

- Design and plan: see the DoorPass Project docs `doorpass-saas-launch-design.md` and `doorpass-website-plan.md`.
- Test: `npm test` (brand rules, copy rules, form behavior, nginx config). Tests expand the shared header and footer the same way nginx does, so assertions see the composed page.
- Every pull request runs the tests and a guard (`tools/guard-prices.js`). A change to prices, Terms, Privacy or sign-up fails the guard unless Gabriel approved it and the description has the line `Changes prices, terms or sign-up: yes`.
- Header and footer live in `public/partials/header.html` and `public/partials/footer.html`. Every page pulls them in with nginx SSI (`ssi on;` in `nginx.conf`, `<!--#include virtual="/partials/header.html" -->`). Edit the partials, not the copies that used to sit in each page.
- Local preview: `npm run dev` serves `public/` at <http://127.0.0.1:8080> and expands those includes. Opening an HTML file directly leaves the header and footer blank, because the browser does not run SSI. Docker uses the same nginx config as production.
- Before deploying: replace the placeholder webhook host `n8n-k7si.srv2090917.hstgr.cloud` (in `public/index.html` and `security-headers.conf`), then run `PRE_DEPLOY=1 npm test`.
- Logo files come from the `doorpass-ticketing` repo (`public/logo.svg`, `logo-dark.svg`, `icon.svg`). Do not edit them here.
- Look: same as the ticketing app (`docs/BRAND.md` there). White pages, navy text, orange only as the main button fill, 8px and 16px corners, no line under the top bar, Libre Franklin. `test/brand.test.js` enforces it. Photos must be CC0 and listed in `public/assets/photos/README.md`.
- The logo QR opens `doorpass.vip/go`; nginx redirects `/go` (any letter case, including `/GO`) to the home page.
- Prices on the page are the v1 two-tier prices: Free Upfront ($0/month, 3.5% + $1 per paid ticket), Monthly Subscription ($249/month, or $2,388 a year = $199/month, no DoorPass fee on tickets), Trial (one event, no DoorPass fee, only by a code our team sends; no public code on the site). The $5k–$10k big-event package is deferred. "No per-ticket fees" is only ever said about Monthly.

## Opening /start (self-serve sign-up)

`/start/` is a "sign-up opens soon" page by default. The new multi-step sign-up lives in `public/start/open.html` (+ `public/js/signup.js`, backend calls only in `public/js/signup-adapter.js`) and is parked behind the **SIGN-UP GATE** in `nginx.conf`.

To open it, once the end-to-end test passes, the n8n sign-up workflows are on, and Gabriel says yes: in `nginx.conf`, comment out `location = /start/open.html { return 302 /start/; }` and uncomment the `location = /start/ { ... try_files /start/open.html =404; }` line under it. Flip `GATE_OPEN` to `true` in `test/signup.test.js` in the same PR. IT runs `nginx -t` and restarts the site.

**Preview (Dec 11, 2026, per Gabriel):** the redirect line is commented out, so the unlinked `/start/open.html` works end to end (the confirm email returns there) while `/start/` still shows "opens soon". This is for the live $1 test. `GATE` in `test/signup.test.js` is `'preview'`.

Local preview of the flow: `npm run dev`, then open <http://127.0.0.1:8080/start/open.html> (the dev server has no gate).
