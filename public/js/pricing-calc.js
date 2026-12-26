// DoorPass v1 savings calculator: Free Upfront (3.5% + $1 per ticket) vs Monthly ($249 flat, or $199 a month billed yearly).
// Pure math is exported for tests; the DOM part runs only on the pricing page.
const FREE_RATE = 0.035;
const FREE_FLAT_CENTS = 100;
const MONTHLY_CENTS = 24900;
const YEARLY_PER_MONTH_CENTS = 19900; // $2,388 once a year
const DEFAULT_PRICE = 80;
const DEFAULT_COUNT = 200;
const MAX_PRICE = 10000;
const MAX_COUNT = 1000000;

function toNumber(v) {
  const n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function clampPrice(v) {
  const n = toNumber(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_PRICE, Math.round(n * 100) / 100);
}

function clampCount(v) {
  const n = toNumber(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_COUNT, Math.floor(n));
}

// 3.5% of the ticket price, rounded to the nearest cent, plus $1.
function feePerTicketCents(price) {
  const priceCents = Math.round(clampPrice(price) * 100);
  return Math.round(priceCents * FREE_RATE) + FREE_FLAT_CENTS;
}

function freeUpfrontCents(price, count) {
  return clampCount(count) * feePerTicketCents(price);
}

function monthlyCents() {
  return MONTHLY_CENTS;
}

// Positive = Monthly costs less. Negative = Free Upfront costs less.
function savingsCents(price, count) {
  return freeUpfrontCents(price, count) - MONTHLY_CENTS;
}

// Smallest whole ticket count at this price where Free Upfront fees reach the Monthly price ($249, or $199 paid yearly).
function breakevenTickets(price, planCents) {
  const fee = feePerTicketCents(price);
  if (fee <= 0) return null;
  return Math.ceil((planCents || MONTHLY_CENTS) / fee);
}

function formatUsd(cents) {
  const n = Math.round(Number(cents) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return rest ? `${sign}$${grouped}.${String(rest).padStart(2, '0')}` : `${sign}$${grouped}`;
}

function compare(price, count) {
  const p = clampPrice(price);
  const n = clampCount(count);
  const fee = feePerTicketCents(p);
  const free = n * fee;
  const monthly = MONTHLY_CENTS;
  return {
    price: p,
    count: n,
    feeCents: fee,
    freeCents: free,
    monthlyCents: monthly,
    savingsCents: free - monthly,
    breakeven: breakevenTickets(p),
    breakevenYearly: breakevenTickets(p, YEARLY_PER_MONTH_CENTS),
  };
}

function render(root, result) {
  const set = (sel, text) => { const el = root.querySelector(sel); if (el) el.textContent = text; };
  set('[data-calc-free]', formatUsd(result.freeCents));
  set('[data-calc-monthly]', formatUsd(result.monthlyCents));
  set('[data-calc-break]', result.breakeven == null ? '—' : String(result.breakeven));
  set('[data-calc-break-year]', result.breakevenYearly == null ? '—' : String(result.breakevenYearly));
  const saveEl = root.querySelector('[data-calc-save]');
  const line = root.querySelector('[data-calc-line]');
  if (result.savingsCents > 0) {
    if (saveEl) saveEl.textContent = formatUsd(result.savingsCents);
    if (line) line.textContent = `Monthly keeps ${formatUsd(result.savingsCents)} more than Free Upfront at this volume.`;
  } else if (result.savingsCents < 0) {
    if (saveEl) saveEl.textContent = formatUsd(-result.savingsCents);
    if (line) line.textContent = `Free Upfront costs ${formatUsd(-result.savingsCents)} less than Monthly at this volume.`;
  } else {
    if (saveEl) saveEl.textContent = formatUsd(0);
    if (line) line.textContent = 'Free Upfront and Monthly cost the same at this volume.';
  }
}

if (typeof module !== 'undefined') {
  module.exports = {
    FREE_RATE, FREE_FLAT_CENTS, MONTHLY_CENTS, YEARLY_PER_MONTH_CENTS, DEFAULT_PRICE, DEFAULT_COUNT,
    clampPrice, clampCount, feePerTicketCents, freeUpfrontCents, monthlyCents,
    savingsCents, breakevenTickets, formatUsd, compare,
  };
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('savings-calc');
  if (root) {
    const priceEl = root.querySelector('#calc-price');
    const countEl = root.querySelector('#calc-count');
    const update = () => render(root, compare(priceEl && priceEl.value, countEl && countEl.value));
    if (priceEl) priceEl.addEventListener('input', update);
    if (countEl) countEl.addEventListener('input', update);
    update();
  }
}
