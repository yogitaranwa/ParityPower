import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, resolveFactor, formatMultiple, formatMoney, describePriceLevel } from '../assets/js/calc.js';

const IND = { code: 'IND', currency: 'INR', factor: { 2024: 19.896915, 2025: 19.838916 }, basis: { 2024: 'pc', 2025: 'pc' } };
const USA = { code: 'USA', currency: 'USD', factor: { 2024: 1, 2025: 1 }, basis: { 2024: 'pc', 2025: 'pc' } };
const NPL = { code: 'NPL', currency: 'NPR', factor: { 2021: 33.9, 2022: 34.2, 2025: 33.8982 }, basis: { 2021: 'pc', 2022: 'pc', 2025: 'gdp' } };

const USD_PER_INR = 1 / 92.89;
const INR_PER_USD = 92.89;

test('India to US: market value and PPP value at 2025 factors', () => {
  const r = analyse({ amountInFrom: 100000, fromFactor: 19.838916, toFactor: 1, rateToPerFrom: USD_PER_INR });
  assert.equal(Math.round(r.marketValue), 1077);
  assert.equal(Math.round(r.pppValue), 5041);
  assert.ok(Math.abs(r.ratio - 4.6826) < 0.001, `ratio ${r.ratio}`);
  assert.ok(Math.abs(r.priceLevelFrom - 0.21357) < 0.0001, `level ${r.priceLevelFrom}`);
});

test('US to India is the mirror image', () => {
  const r = analyse({ amountInFrom: 1000, fromFactor: 1, toFactor: 19.838916, rateToPerFrom: INR_PER_USD });
  assert.equal(Math.round(r.marketValue), 92890);
  assert.equal(Math.round(r.pppValue), 19839);
  assert.ok(Math.abs(r.ratio - 0.21357) < 0.0001, `ratio ${r.ratio}`);
  assert.ok(Math.abs(r.priceLevelFrom - 4.6826) < 0.001, `level ${r.priceLevelFrom}`);
});

test('same country, same currency, is a no-op', () => {
  const r = analyse({ amountInFrom: 5000, fromFactor: 1, toFactor: 1, rateToPerFrom: 1 });
  assert.equal(r.ratio, 1);
  assert.equal(r.marketValue, 5000);
  assert.equal(r.pppValue, 5000);
});

test('rejects missing or nonsensical inputs instead of returning NaN', () => {
  assert.equal(analyse({ amountInFrom: 0, fromFactor: 1, toFactor: 1, rateToPerFrom: 1 }), null);
  assert.equal(analyse({ amountInFrom: 100, fromFactor: 0, toFactor: 1, rateToPerFrom: 1 }), null);
  assert.equal(analyse({ amountInFrom: 100, fromFactor: 1, toFactor: 1, rateToPerFrom: 0 }), null);
  assert.equal(analyse({ amountInFrom: NaN, fromFactor: 1, toFactor: 1, rateToPerFrom: 1 }), null);
});

test('resolveFactor prefers the requested year, then earlier private-consumption years', () => {
  assert.deepEqual(resolveFactor(IND, 2025), { value: 19.838916, year: 2025, basis: 'pc' });
  assert.deepEqual(resolveFactor(IND, 2026), { value: 19.838916, year: 2025, basis: 'pc' });
  assert.deepEqual(resolveFactor(IND, 2024), { value: 19.896915, year: 2024, basis: 'pc' });
  // 2025 exists for Nepal on the GDP basis, which beats a private-consumption
  // factor from three years earlier.
  assert.deepEqual(resolveFactor(NPL, 2025), { value: 33.8982, year: 2025, basis: 'gdp' });
  // 2023 has nothing at all for Nepal, so 2022 is the closest earlier year.
  assert.deepEqual(resolveFactor(NPL, 2023), { value: 34.2, year: 2022, basis: 'pc' });
  // Earlier than any data: fall back to the earliest year rather than fail.
  assert.deepEqual(resolveFactor(IND, 2010), { value: 19.896915, year: 2024, basis: 'pc' });
  assert.equal(resolveFactor({ factor: {} }, 2025), null);
});

test('formatters stay readable', () => {
  assert.equal(formatMultiple(4.6826), '4.7×');
  assert.equal(formatMultiple(12.4), '12×');
  assert.match(formatMoney(100000, 'INR'), /1,00,000/);
  assert.match(formatMoney(1076.54, 'USD'), /\$1,077/);
  assert.equal(describePriceLevel(0.21357), '21% of');
  assert.equal(describePriceLevel(1), 'level with');
  assert.equal(describePriceLevel(4.68), '4.7× higher than');
});
