// Pure calculation core. No DOM, no network: imported by the page and by the tests.

/**
 * PPP conversion factors are national currency units per international dollar.
 * Comparing two countries is therefore:
 *   same basket, country A: amount / factorA  -> international dollars
 *   same basket, country B: that * factorB    -> B's currency
 */

export function factorYears(country) {
  return Object.keys(country?.factor ?? {}).map(Number).sort((a, b) => a - b);
}

/**
 * The factor a country actually has for a requested year.
 * Same year first (private consumption, then GDP), then the most recent earlier
 * year. A current-year GDP factor beats a private-consumption factor from years
 * ago, which would carry an old currency scale for countries that redenominated.
 */
export function resolveFactor(country, year) {
  const years = factorYears(country);
  if (!years.length) return null;
  const atOrBefore = years.filter((y) => y <= year);
  const pick = (list, basis) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const y = list[i];
      if (!basis || country.basis[y] === basis) {
        const value = country.factor[y];
        if (typeof value === 'number' && value > 0) return { value, year: y, basis: country.basis[y] || 'pc' };
      }
    }
    return null;
  };
  const sameYear = years.filter((y) => y === year);
  const candidates = atOrBefore.length ? atOrBefore : [years[0]];
  return pick(sameYear, 'pc') || pick(sameYear) || pick(candidates, 'pc') || pick(candidates) || pick(years);
}

/**
 * @param {number} amountInFrom  amount already expressed in the origin country's currency
 * @param {number} fromFactor    PPP factor, origin country
 * @param {number} toFactor      PPP factor, destination country
 * @param {number} rateToPerFrom market rate: units of destination currency per 1 unit of origin currency
 */
export function analyse({ amountInFrom, fromFactor, toFactor, rateToPerFrom }) {
  const amount = Number(amountInFrom);
  const fA = Number(fromFactor);
  const fB = Number(toFactor);
  const rate = Number(rateToPerFrom);
  if (!(amount > 0) || !(fA > 0) || !(fB > 0) || !(rate > 0)) return null;

  const marketValue = amount * rate;
  const pppValue = (amount / fA) * fB;
  const ratio = pppValue / marketValue;
  // Cost of living in the origin country relative to the destination (1 = level).
  const priceLevelFrom = (fA / fB) * rate;
  return {
    marketValue,
    pppValue,
    ratio,
    priceLevelFrom,
    priceLevelTo: 1 / priceLevelFrom,
    differencePct: (ratio - 1) * 100,
    // The rate a currency "should" trade at if prices alone set it.
    pppRateFromPerTo: fA / fB,
    marketRateFromPerTo: 1 / rate,
  };
}

const LAKH_LOCALES = new Set(['INR', 'NPR', 'PKR', 'BDT', 'LKR', 'MMK']);

export function moneyLocale(currency) {
  return LAKH_LOCALES.has(currency) ? 'en-IN' : 'en-US';
}

export function formatMoney(value, currency, { compact = false } = {}) {
  const abs = Math.abs(value);
  const max = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  try {
    return new Intl.NumberFormat(moneyLocale(currency), {
      style: 'currency',
      currency,
      notation: compact && abs >= 1_000_000 ? 'compact' : 'standard',
      maximumFractionDigits: max,
      minimumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${new Intl.NumberFormat('en-US', { maximumFractionDigits: max }).format(value)}`;
  }
}

export function formatNumber(value, { max = 2 } = {}) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: max }).format(value);
}

export function formatMultiple(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) return '';
  const rounded = ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10;
  return `${formatNumber(rounded, { max: ratio >= 10 ? 0 : 1 })}×`;
}

export function formatPercent(value, { max = 1 } = {}) {
  return `${formatNumber(value, { max })}%`;
}

/** "21% of US prices", "4.7× US prices" — readable price-level wording. */
export function describePriceLevel(level) {
  if (!Number.isFinite(level) || level <= 0) return '';
  if (level < 0.995) {
    const pct = level * 100;
    return pct < 10 ? `${formatPercent(pct)} of` : `${formatPercent(pct, { max: 0 })} of`;
  }
  if (level <= 1.005) return 'level with';
  return `${formatMultiple(level)} higher than`;
}

const WITH_ARTICLE = new Set([
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Netherlands',
  'Philippines',
  'Bahamas',
  'Gambia',
  'Cayman Islands',
  'British Virgin Islands',
  'Virgin Islands (U.S.)',
  'Central African Republic',
  'Dominican Republic',
  'Democratic Republic of the Congo',
  'DR Congo',
  'Congo',
  'Czech Republic',
  'Maldives',
  'Seychelles',
  'Solomon Islands',
  'Turks and Caicos Islands',
  'Faroe Islands',
  'Isle of Man',
]);

/** "in the United States", "in India": country names people read aloud. */
export function inCountry(name) {
  return WITH_ARTICLE.has(name) ? `the ${name}` : name;
}

/** Rate quoted the way people read it: 1 USD = 92.89 INR. */
export function formatRate(rate, base, quote) {
  const dp = rate >= 1000 ? 2 : rate >= 1 ? 4 : 6;
  return `1 ${base} = ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: dp,
  }).format(rate)} ${quote}`;
}
