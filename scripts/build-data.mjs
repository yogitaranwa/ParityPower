#!/usr/bin/env node
// Rebuilds data/ppp.json and data/fx.json from free, keyless sources.
//   PPP factors : World Bank Open Data (CC BY 4.0)
//   FX rates    : Frankfurter / ECB reference rates (ECB, attribution)
//                 + open.er-api.com for currencies the ECB does not publish
//   Country meta: world-countries (ODbL)
//
// Usage: node scripts/build-data.mjs [--years 2015:2025]

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

const WB = 'https://api.worldbank.org/v2/country/all/indicator';
const PRIMARY = 'PA.NUS.PRVT.PP'; // PPP conversion factor, private consumption
const FALLBACK = 'PA.NUS.PPP'; // PPP conversion factor, GDP
const OFFICIAL = 'PA.NUS.FCRF'; // official exchange rate, LCU per USD, same currency as the factors
const FRANKFURTER = 'https://api.frankfurter.dev/v1';
const WIDE_FX = 'https://open.er-api.com/v6/latest/USD';
const COUNTRIES = 'https://cdn.jsdelivr.net/npm/world-countries@5.0.0/countries.json';

const args = process.argv.slice(2);
const yearsArg = args.includes('--years') ? args[args.indexOf('--years') + 1] : '2015:2025';
const [y0, y1] = yearsArg.split(':').map(Number);

async function getJSON(url, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'ParityPower build script' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (err) {
      if (i === tries) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

// World Bank returns [meta, rows]
async function worldBank(indicator, range) {
  const url = `${WB}/${indicator}?format=json&date=${range}&per_page=20000`;
  const data = await getJSON(url);
  if (!Array.isArray(data) || !Array.isArray(data[1])) throw new Error(`World Bank ${indicator}: unexpected payload`);
  const byCountry = new Map();
  for (const row of data[1]) {
    if (row.value == null) continue;
    const code = row.countryiso3code;
    if (!code) continue;
    if (!byCountry.has(code)) byCountry.set(code, { name: row.country.value, values: {} });
    byCountry.get(code).values[row.date] = Number(row.value.toFixed(6));
  }
  return { url, meta: data[0], byCountry };
}

const round = (n, dp = 6) => Number(n.toFixed(dp));

async function main() {
  console.log(`World Bank ${PRIMARY} ${yearsArg} ...`);
  const primary = await worldBank(PRIMARY, yearsArg);
  console.log(`  ${primary.byCountry.size} economies`);
  console.log(`World Bank ${FALLBACK} ${yearsArg} ...`);
  const fallback = await worldBank(FALLBACK, yearsArg);
  console.log(`  ${fallback.byCountry.size} economies`);

  console.log(`World Bank ${OFFICIAL} ${yearsArg} ...`);
  const official = await worldBank(OFFICIAL, yearsArg);
  console.log(`  ${official.byCountry.size} economies`);

  console.log('world-countries metadata ...');
  const meta = await getJSON(COUNTRIES);
  const metaByIso3 = new Map(meta.map((c) => [c.cca3, c]));

  const NAME_OVERRIDES = {
    USA: 'United States',
    GBR: 'United Kingdom',
    KOR: 'South Korea',
    PRK: 'North Korea',
    RUS: 'Russia',
    VNM: 'Vietnam',
    IRN: 'Iran',
    SYR: 'Syria',
    VEN: 'Venezuela',
    BOL: 'Bolivia',
    TZA: 'Tanzania',
    LAO: 'Laos',
    MDA: 'Moldova',
    EGY: 'Egypt',
    YEM: 'Yemen',
    GMB: 'Gambia',
    BHS: 'Bahamas',
    CZE: 'Czechia',
    TUR: 'Turkey',
    CIV: "Cote d'Ivoire",
    COD: 'DR Congo',
    COG: 'Congo',
    STP: 'Sao Tome and Principe',
    SWZ: 'Eswatini',
    CPV: 'Cabo Verde',
    MKD: 'North Macedonia',
    BRN: 'Brunei',
    FSM: 'Micronesia',
    KNA: 'St Kitts and Nevis',
    LCA: 'St Lucia',
    VCT: 'St Vincent and the Grenadines',
    TTO: 'Trinidad and Tobago',
    ARE: 'United Arab Emirates',
    SAU: 'Saudi Arabia',
    NZL: 'New Zealand',
    ZAF: 'South Africa',
    HKG: 'Hong Kong',
    MAC: 'Macao',
    PSE: 'Palestine',
    XKX: 'Kosovo',
  };

  // A handful of economies the World Bank reports whose currency world-countries
  // leaves ambiguous or lists second.
  const CURRENCY_OVERRIDES = {
    SLE: 'SLE', // world-countries still lists the pre-2022 leone (SLL)
    ZWE: 'ZWG', // world-countries lists nine currencies for Zimbabwe, oldest first
    PSE: 'ILS', // West Bank prices, which is what the World Bank factor tracks
    PAN: 'USD', // PAB is at par with USD
    SLV: 'USD',
    ECU: 'USD',
    TLS: 'USD',
    PRI: 'USD',
    GUM: 'USD',
    VIR: 'USD',
    ASM: 'USD',
    MNP: 'USD',
    FSM: 'USD',
    MHL: 'USD',
    PLW: 'USD',
    KIR: 'AUD',
    TUV: 'AUD',
    NRU: 'AUD',
    LIE: 'CHF',
    AND: 'EUR',
    MCO: 'EUR',
    SMR: 'EUR',
    VAT: 'EUR',
    XKX: 'EUR',
    GRL: 'DKK',
    FRO: 'DKK',
    GIB: 'GIP',
    IMN: 'GBP',
    JEY: 'GBP',
    GGY: 'GBP',
    SSD: 'SSP',
    ERI: 'ERN',
    LSO: 'LSL',
    SWZ: 'SZL',
    NAM: 'NAD',
    BWA: 'BWP',
  };

  // The World Bank publishes no official exchange rate for these, so the
  // currency its PPP factor is expressed in cannot be established. A wrong
  // currency would be wrong by a factor of several, so they are left out.
  const EXCLUDED = new Set(['PSE']);

  const countries = [];
  for (const [code, entry] of primary.byCountry) {
    const m = metaByIso3.get(code);
    if (!m) continue; // drops World Bank aggregates (regions, income groups)
    if (EXCLUDED.has(code)) continue;
    const currencies = Object.keys(m.currencies || {});
    const currency = CURRENCY_OVERRIDES[code] || currencies[0] || null;
    const factor = {};
    const basis = {};
    for (const [year, value] of Object.entries(entry.values)) {
      factor[year] = value;
      basis[year] = 'pc';
    }
    const fb = fallback.byCountry.get(code);
    if (fb) {
      for (const [year, value] of Object.entries(fb.values)) {
        if (factor[year] == null) {
          factor[year] = value;
          basis[year] = 'gdp';
        }
      }
    }
    if (!Object.keys(factor).length) continue;
    const off = official.byCountry.get(code);
    const officialRates = off
      ? Object.fromEntries(Object.entries(off.values).map(([year, value]) => [year, value]))
      : {};
    countries.push({
      code,
      iso2: m.cca2 || null,
      name: NAME_OVERRIDES[code] || m.name?.common || entry.name,
      wbName: entry.name,
      currency,
      factor,
      basis,
      official: officialRates,
    });
  }
  countries.sort((a, b) => a.name.localeCompare(b.name));

  const years = [...new Set(countries.flatMap((c) => Object.keys(c.factor)))].sort();
  const coverage = years.map((y) => ({ year: y, countries: countries.filter((c) => c.factor[y] != null).length }));
  // Newest year that still covers nearly every country, so the default is fresh
  // without dropping economies that lag a year behind.
  const best = Math.max(...coverage.map((c) => c.countries));
  const defaultYear = Number(coverage.filter((c) => c.countries >= best * 0.93).at(-1).year);

  const ppp = {
    generatedAt: new Date().toISOString(),
    source: {
      name: 'World Bank Open Data',
      lastUpdated: primary.meta?.lastupdated || null,
      licence: 'CC BY 4.0',
      primary: {
        code: PRIMARY,
        label: 'PPP conversion factor, private consumption (LCU per international $)',
        url: primary.url,
      },
      fallback: {
        code: FALLBACK,
        label: 'PPP conversion factor, GDP (LCU per international $)',
        url: fallback.url,
      },
      officialRate: {
        code: OFFICIAL,
        label: 'Official exchange rate (LCU per US$, period average), used to spot a changed currency scale',
        url: official.url,
      },
    },
    years,
    coverage,
    defaultYear,
    countries,
  };

  console.log('FX: Frankfurter (ECB) ...');
  const ecbLatest = await getJSON(`${FRANKFURTER}/latest?base=USD`);
  console.log(`  ${ecbLatest.date}, ${Object.keys(ecbLatest.rates).length} currencies`);

  console.log('FX: open.er-api.com (wide coverage) ...');
  const wide = await getJSON(WIDE_FX);
  if (wide.result !== 'success') throw new Error('open.er-api.com: unsuccessful payload');

  const fx = {
    generatedAt: new Date().toISOString(),
    ecb: {
      base: 'USD',
      date: ecbLatest.date,
      rates: { USD: 1, ...ecbLatest.rates },
      source: 'Frankfurter, derived from ECB reference rates',
      url: `${FRANKFURTER}/latest?base=USD`,
      licence: 'ECB reference rates, free to use with attribution',
    },
    wide: {
      base: 'USD',
      date: wide.time_last_update_utc,
      rates: wide.rates,
      source: 'open.er-api.com (exchangerate-api.com free tier)',
      url: WIDE_FX,
      licence: 'exchangerate-api.com free tier, attribution required',
    },
  };

  await mkdir(resolve(ROOT, 'data'), { recursive: true });
  await writeFile(resolve(ROOT, 'data/ppp.json'), JSON.stringify(ppp));
  await writeFile(resolve(ROOT, 'data/fx.json'), JSON.stringify(fx));

  console.log(`\nWrote data/ppp.json: ${countries.length} countries, years ${years[0]}-${years.at(-1)}, default ${defaultYear}`);
  console.log('Coverage:', coverage.map((c) => `${c.year}:${c.countries}`).join(' '));
  console.log(`Wrote data/fx.json: ECB ${fx.ecb.date}, wide ${fx.wide.date}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
