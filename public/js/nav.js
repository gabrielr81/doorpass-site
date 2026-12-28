(() => {
  const button = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');
  if (!button || !nav) return;
  const mq = window.matchMedia('(max-width: 52rem)');

  function setOpen(open) {
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    nav.classList.toggle('is-open', open);
  }
  function close(focusButton) {
    setOpen(false);
    if (focusButton) button.focus();
  }

  button.addEventListener('click', () => {
    setOpen(button.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || button.getAttribute('aria-expanded') !== 'true') return;
    e.preventDefault();
    close(true);
  });
  document.addEventListener('click', (e) => {
    if (button.getAttribute('aria-expanded') !== 'true') return;
    if (button.contains(e.target) || nav.contains(e.target)) return;
    close(false);
  });
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) close(false);
  });
  mq.addEventListener('change', () => { if (!mq.matches) close(false); });
})();

// Floating "Get started" button on phones and tablets: hidden at the top of the page, shown after the hero
// (or after scrolling down a little on pages without a hero), hidden again while a section with its own button (pricing, sign-up) is on screen.
(() => {
  const cta = document.querySelector('.sticky-cta');
  if (!cta || !('IntersectionObserver' in window)) { if (cta) cta.classList.add('is-shown'); return; }
  const start = document.getElementById('hero') || document.querySelector('.page-hero') || document.querySelector('main h1') || document.querySelector('h1');
  const href = cta.getAttribute('href') || '';
  const target = href.includes('#') ? document.getElementById(href.split('#')[1]) : null;
  let pastTop = false, targetVisible = false;
  const update = () => cta.classList.toggle('is-shown', pastTop && !targetVisible);
  // Sentinel: a 1px marker right after the hero (or at the top of the page content on guide pages).
  const sentinel = document.createElement('div');
  sentinel.setAttribute('aria-hidden', 'true');
  sentinel.className = 'cta-sentinel';
  if (start) start.insertAdjacentElement('afterend', sentinel);
  else document.body.insertAdjacentElement('afterbegin', sentinel);
  new IntersectionObserver((entries) => {
    pastTop = !entries[entries.length - 1].isIntersecting;
    update();
  }, { rootMargin: '0px 0px 100000px 0px' }).observe(sentinel); // everything below the top edge counts as "not past", so a fast jump back up is never missed
  // Also hide it while a section that has its own call-to-action button is on screen (pricing, sign-up).
  const own = [...new Set([target, document.getElementById('pricing'), document.getElementById('signup')].filter(Boolean))];
  const visible = new Set();
  if (own.length) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target); }
      targetVisible = visible.size > 0;
      update();
    });
    own.forEach((el) => io.observe(el));
  }
})();

