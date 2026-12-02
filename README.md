# DoorPass website

Marketing site for `doorpass.vip`. Static HTML, CSS and a little JavaScript, served by nginx behind Traefik.

- Design and plan: see the DoorPass Project docs `doorpass-saas-launch-design.md` and `doorpass-website-plan.md`.
- Test: `npm test` (brand rules, copy rules, form behavior, nginx config). Tests expand the shared header and footer the same way nginx does, so assertions see the composed page.
- Header and footer live in `public/partials/header.html` and `public/partials/footer.html`. Every page pulls them in with nginx SSI (`ssi on;` in `nginx.conf`, `<!--#include virtual="/partials/header.html" -->`). Edit the partials, not the copies that used to sit in each page.
- Local preview: `npm run dev` serves `public/` at <http://127.0.0.1:8080> and expands those includes. Opening an HTML file directly leaves the header and footer blank, because the browser does not run SSI. Docker uses the same nginx config as production.
- Before deploying: replace the placeholder webhook host `n8n-k7si.srv2090917.hstgr.cloud` (in `public/index.html` and `security-headers.conf`), then run `PRE_DEPLOY=1 npm test`.
- Logo files come from the `doorpass-ticketing` repo (`public/logo.svg`, `logo-dark.svg`, `icon.svg`). Do not edit them here.
- The logo QR opens `doorpass.vip/go`; nginx redirects `/go` (any letter case, including `/GO`) to the home page.
- Prices on the page are mock launch prices (see the `MOCK PRICES` comment in `public/index.html`).

## Embedded sign-up (Hosted plan) and the CSP

- The Hosted form on the home page asks the n8n checkout webhook for an embedded Stripe Checkout session and mounts Stripe's own card form on the page (`public/js/embed-checkout.js`, wired in `public/js/main.js` `signUp`). Card data goes straight to Stripe's iframe; this site never sees it. After payment Stripe returns to `/welcome.html`.
- The default request has no `hosted` field and gets `{ clientSecret, publishableKey }` (format-checked before use). If Stripe.js is blocked or the mount fails, the page makes one fallback request with `hosted=1` and goes to the `https://checkout.stripe.com/` address it returns. Without JavaScript the form still posts to n8n and gets the 303 to the hosted page.
- Stripe is allowed only on the home page: `security-headers-signup.conf` (site CSP plus the Checkout and Stripe.js sources from Stripe's CSP guide) is included only in `location = /` and `location = /index.html` in `nginx.conf`. Every other location, including `/partials/` and `/assets/`, keeps `security-headers.conf`, which names no Stripe host. `style-src` stays `'self'`; there is no inline script or style on any page.
- Deploy: both header files must ship. The `Dockerfile` copies both, and the VPS compose update script requires and copies `security-headers-signup.conf` (nginx will not start if the include is missing). `test/deploy.test.js` checks all of this.

## Testing embedded checkout locally

Dev only. `tools/dev-server.js` serves `/js/main.js` with `HOSTED_ENDPOINT` swapped for a test webhook; nginx and the Docker image never use this. The dev server sets no CSP header, so nothing else changes. The n8n test copy allows the origin `http://localhost:8080` only, so keep the port at 8080.

1. `DOORPASS_TEST_ENDPOINT=https://n8n-k7si.srv2090917.hstgr.cloud/webhook/doorpass-hosted-checkout-test npm run dev`
2. Open <http://localhost:8080> (the startup log prints a `TEST ENDPOINT` line).
3. Pay with a Stripe test card, any future expiry, any CVC, any ZIP:
   - success: `4242 4242 4242 4242`
   - 3-D Secure: `4000 0027 6000 3184`
   - declined: `4000 0000 0000 9995`
