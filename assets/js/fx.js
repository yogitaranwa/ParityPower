// Exchange rates: live where possible, cached, and honest about which source answered.
//
// Source order
//   1. Frankfurter, which republishes ECB reference rates (30 currencies, one fix per working day)
//   2. open.er-api.com (exchangerate-api.com free tier) for currencies the ECB does not publish
//   3. data/fx.json, the snapshot committed with the site, if the network is unavailable
//
// Nothing here needs a key or an account. Every response is cached for 12 hours in
// localStorage, so a busy day of page views costs each provider one request.

const CACHE_KEY = 'parity.fx.v2';
const CACHE_TTL = 12 * 60 * 60 * 1000;

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.ts || Date.now() - parsed.ts > CACHE_TTL) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(value) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...value, ts: Date.now() }));
  } catch {
    /* private mode, quota: the page still works, it just refetches */
  }
}

async function getJSON(url, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export class Rates {
  constructor() {
    this.perUsd = {}; // currency -> units per 1 USD
    this.sources = {}; // currency -> source label
    this.date = null; // latest fixing date from the primary source
    this.snapshotDate = null;
    this.live = false;
  }

  /** Units of `quote` per 1 unit of `base`. */
  cross(base, quote) {
    const b = this.perUsd[base];
    const q = this.perUsd[quote];
    if (!b || !q) return null;
    return q / b;
  }

  has(code) {
    return Boolean(this.perUsd[code]);
  }

  /** All currency codes we can price, USD first. */
  codes() {
    const all = Object.keys(this.perUsd).sort();
    return ['USD', ...all.filter((c) => c !== 'USD')];
  }

  sourceFor(code) {
    return this.sources[code] || 'bundled snapshot';
  }
}

export async function loadRates({ snapshotUrl = 'data/fx.json' } = {}) {
  const rates = new Rates();
  const cached = readCache();

  const absorb = (payload, label, isPrimary) => {
    const map = payload.rates || {};
    for (const [code, value] of Object.entries(map)) {
      if (typeof value !== 'number' || !(value > 0)) continue;
      // Primary source wins; the wide feed only fills gaps.
      if (isPrimary || rates.perUsd[code] == null) {
        rates.perUsd[code] = value;
        rates.sources[code] = label;
      }
    }
    const base = payload.base || 'USD';
    rates.perUsd[base] ??= 1;
    rates.sources[base] ??= label;
  };

  if (cached?.ecb) {
    absorb(cached.ecb, 'ECB reference rate', true);
    if (cached.wide) absorb(cached.wide, 'exchangerate-api daily', false);
    rates.date = cached.ecb.date || null;
    rates.live = true;
    rates.snapshotDate = cached.ecb.date || null;
    return rates;
  }

  try {
    const ecb = await getJSON('https://api.frankfurter.dev/v1/latest?base=USD');
    absorb(ecb, 'ECB reference rate', true);
    rates.date = ecb.date || null;
    rates.live = true;
  } catch {
    /* fall through to the bundled snapshot */
  }

  if (!rates.live) {
    const snapshot = await getJSON(snapshotUrl);
    absorb(snapshot.ecb || {}, 'ECB reference rate (bundled)', true);
    absorb(snapshot.wide || {}, 'exchangerate-api (bundled)', false);
    rates.date = snapshot.ecb?.date || null;
    rates.snapshotDate = snapshot.ecb?.date || null;
    return rates;
  }

  writeCache({ ecb: { base: 'USD', date: rates.date, rates: rates.perUsd }, wide: cached?.wide });
  return rates;
}

/** Fills in currencies the ECB does not publish, on demand. */
export async function ensureCurrencies(rates, codes) {
  const missing = codes.filter((code) => !rates.has(code));
  if (!missing.length) return rates;
  try {
    const wide = await getJSON('https://open.er-api.com/v6/latest/USD');
    if (wide.result !== 'success') return rates;
    for (const [code, value] of Object.entries(wide.rates || {})) {
      if (typeof value !== 'number' || !(value > 0)) continue;
      if (rates.perUsd[code] == null) {
        rates.perUsd[code] = value;
        rates.sources[code] = 'exchangerate-api daily';
      }
    }
    rates.wideDate = wide.time_last_update_utc || null;
    const cached = readCache() || {};
    writeCache({ ...cached, wide: { base: 'USD', date: rates.wideDate, rates: wide.rates } });
  } catch {
    /* no wide feed: the currencies it would have covered stay unavailable */
  }
  return rates;
}

const seriesCache = new Map();

/** Daily history for a pair, ECB currencies only. Empty array when unavailable. */
export async function loadSeries(base, quote, days = 30) {
  const key = `${base}:${quote}:${days}`;
  if (seriesCache.has(key)) return seriesCache.get(key);

  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const iso = (d) => d.toISOString().slice(0, 10);
  const url = `https://api.frankfurter.dev/v1/${iso(start)}..${iso(end)}?base=${base}&symbols=${quote}`;

  let points = [];
  try {
    const data = await getJSON(url, 7000);
    points = Object.entries(data.rates || {})
      .map(([date, rates]) => ({ date, value: rates[quote] }))
      .filter((p) => typeof p.value === 'number')
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    points = [];
  }
  seriesCache.set(key, points);
  return points;
}
