# DoorPass website

Marketing site for `doorpass.vip`. Static HTML, CSS and a little JavaScript, served by nginx behind Traefik.

- Design and plan: see the DoorPass Project docs `doorpass-saas-launch-design.md` and `doorpass-website-plan.md`.
- Test: `npm test` (brand rules, copy rules, form behavior, nginx config). Tests expand the shared header and footer the same way nginx does, so assertions see the composed page.
- Header and footer live in `public/partials/header.html` and `public/partials/footer.html`. Every page pulls them in with nginx SSI (`ssi on;` in `nginx.conf`, `<!--#include virtual="/partials/header.html" -->`). Edit the partials, not the copies that used to sit in each page.
- Local preview: `npm run dev` serves `public/` at <http://127.0.0.1:8080> and expands those includes. Opening an HTML file directly leaves the header and footer blank, because the browser does not run SSI. Docker uses the same nginx config as production.
- Before deploying: replace the placeholder webhook host `n8n-k7si.srv2090917.hstgr.cloud` (in `public/index.html` and `security-headers.conf`), then run `PRE_DEPLOY=1 npm test`.
- Logo files come from the `doorpass-ticketing` repo (`public/logo.svg`, `logo-dark.svg`, `icon.svg`). Do not edit them here.
- The logo QR opens `doorpass.vip/go`; nginx redirects `/go` (any letter case, including `/GO`) to the home page.
- Prices on the page are the real launch prices: Basic 3% + $0.99 per paid ticket, Trial (one event, no DoorPass fee, by code), Hosted $99/month, Dedicated $499/month + $1,500 setup. "No per-ticket fees" is only ever said about Hosted and Dedicated.

## Opening /start (self-serve Basic sign-up)

`/start/` is a "sign-up opens soon" page. The real form is `public/start/open.html`, and nginx redirects it to `/start/` while it is parked. To open sign-up, once the end-to-end test passes and Gabriel says yes:

1. `git mv public/start/index.html public/start/soon.html && git mv public/start/open.html public/start/index.html`
2. Delete the `location = /start/open.html` line in `nginx.conf`.
3. Update `test/start.test.js` (it reads the form from `start/open.html`) and open a PR. Gabriel merges.
