const test = require('node:test');
const assert = require('node:assert');
const { readSite } = require('./helpers');
const C = require('../public/js/pricing-calc.js');

test('default example: 200 tickets at $80 is $760 on Free Upfront vs $249 on Monthly', () => {
  const r = C.compare(80, 200);
  assert.strictEqual(r.feeCents, 380);
  assert.strictEqual(r.freeCents, 76000);
  assert.strictEqual(r.monthlyCents, 24900);
  assert.strictEqual(r.savingsCents, 51100);
  assert.strictEqual(C.formatUsd(r.freeCents), '$760');
  assert.strictEqual(C.formatUsd(r.monthlyCents), '$249');
  assert.strictEqual(C.formatUsd(r.savingsCents), '$511');
});

test('breakeven at $80 is 66 tickets', () => {
  assert.strictEqual(C.breakevenTickets(80), 66);
  assert.ok(C.freeUpfrontCents(80, 65) < C.MONTHLY_CENTS);
  assert.ok(C.freeUpfrontCents(80, 66) >= C.MONTHLY_CENTS);
});

test('fee is 3.5% of price plus $1, rounded to the cent', () => {
  assert.strictEqual(C.feePerTicketCents(0), 100);
  assert.strictEqual(C.feePerTicketCents(25), 188); // 0.875 -> 88 cents + $1
  assert.strictEqual(C.feePerTicketCents(80), 380);
  assert.strictEqual(C.freeUpfrontCents(25, 200), 37600);
});

test('bad or empty inputs clamp instead of throwing', () => {
  assert.strictEqual(C.compare('', '').count, 0);
  assert.strictEqual(C.compare(-5, -2).freeCents, 0);
  assert.strictEqual(C.compare('80', '200').savingsCents, 51100);
  assert.strictEqual(C.clampPrice(1e9), C.clampPrice(10000));
  assert.strictEqual(C.breakevenTickets(0), 249);
});

test('pricing page calculator markup has labelled inputs and live results', () => {
  const html = readSite('index.html');
  const calc = html.slice(html.indexOf('id="savings-calc"'), html.indexOf('id="faq"'));
  assert.match(calc, /<label for="calc-price">/);
  assert.match(calc, /<label for="calc-count">/);
  assert.match(calc, /data-calc-free/);
  assert.match(calc, /data-calc-save/);
  assert.match(calc, /data-calc-break/);
  assert.doesNotMatch(html, /<script>/);
});

test('paid yearly: $199 a month is reached sooner', () => {
  assert.strictEqual(C.YEARLY_PER_MONTH_CENTS * 12, 238800);
  assert.strictEqual(C.compare(80, 200).breakevenYearly, 53);
  assert.strictEqual(C.compare(25, 200).breakevenYearly, 106);
});
