// Parity — builds data/inflation.json for the inflation page.
//
// Source: the long-run price dataset assembled for this site (CPI index,
// 2010 = 100, one record per country-year, with a source and an estimate flag on
// every record). Only the CPI records are shipped; the PPP and GDP series in the
// source file are not used here.
//
// Run: node scripts/build-inflation.mjs [path-to-longrun-prices.json]
//
// One switch, deliberately: INCLUDE_JST. The Jorda-Schularick-Taylor records are
// CC BY-NC-SA 4.0, so they are only allowed while this site stays personal. Flip
// it to false for a commercial build; the CPI series stays continuous either way,
// but early coverage shrinks to the seven countries the BIS series reaches before
// 1913.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INCLUDE_JST = true;

const ROOT = process.cwd();
const SOURCE = process.argv[2] || join(ROOT, 'longrun-prices.json');

const raw = JSON.parse(readFileSync(SOURCE, 'utf8'));
const ppp = JSON.parse(readFileSync(join(ROOT, 'data/ppp.json'), 'utf8'));

// iso3 -> iso2 and the site's spelling of the country name, so a country here
// and the same country on the map are the same country.
const byIso3 = new Map(ppp.countries.map((c) => [c.code, c]));

const extraNames = {
  PSE: ['PS', 'Palestine'],
  VEN: ['VE', 'Venezuela'],
  XKX: ['XK', 'Kosovo'],
  YEM: ['YE', 'Yemen'],
};

const sources = [];
const estimates = [];
const index = (list, value) => {
  const at = list.indexOf(value);
  if (at !== -1) return at;
  list.push(value);
  return list.length - 1;
};

const grouped = new Map();
let dropped = 0;
for (const record of raw.records) {
  if (record.indicator !== 'cpi_index') continue;
  if (!INCLUDE_JST && record.source === 'JST') { dropped += 1; continue; }
  if (typeof record.value !== 'number' || !(record.value > 0)) continue;
  if (!grouped.has(record.iso3)) grouped.set(record.iso3, []);
  grouped.get(record.iso3).push(record);
}

const countries = [];
for (const [iso3, records] of grouped) {
  const known = byIso3.get(iso3);
  const extra = extraNames[iso3];
  const iso = known ? known.iso2 : extra ? extra[0] : null;
  const name = known ? known.name : extra ? extra[1] : null;
  if (!iso || !name) continue;

  records.sort((a, b) => a.year - b.year);
  // Gaps stay gaps: every year between the first and the last is written out,
  // and a year with no record is a null, never a value carried across.
  const first = records[0].year;
  const last = records[records.length - 1].year;
  const byYear = new Map(records.map((r) => [r.year, r]));
  const pts = [];
  for (let year = first; year <= last; year += 1) {
    const record = byYear.get(year);
    if (!record) continue;
    pts.push([year, Math.round(record.value * 10000) / 10000, index(sources, record.source), index(estimates, record.estimate)]);
  }
  countries.push({ iso, name, from: first, to: last, pts });
}

countries.sort((a, b) => a.name.localeCompare(b.name, 'en'));

const output = {
  meta: {
    built: new Date().toISOString().slice(0, 10),
    indicator: 'Consumer price index, annual average, 2010 = 100. A ratio between two years is a price deflator.',
    jstIncluded: INCLUDE_JST,
    sources,
    estimates,
    licence: INCLUDE_JST
      ? 'Derived data file: CC BY-NC-SA 4.0, because it carries Jorda-Schularick-Taylor records. Underlying series: BIS long series on consumer prices (cite BIS), World Bank WDI (CC BY 4.0), Jorda-Schularick-Taylor Macrohistory Database (CC BY-NC-SA 4.0).'
      : 'Derived data file: BIS long series on consumer prices (cite BIS) and World Bank WDI (CC BY 4.0).',
    sourceNames: {
      BIS: 'BIS long series on consumer prices',
      WB: 'World Bank World Development Indicators',
      JST: 'Jorda-Schularick-Taylor Macrohistory Database',
    },
  },
  countries,
};

writeFileSync(join(ROOT, 'data', 'inflation.json'), `${JSON.stringify(output)}\n`);
const total = countries.reduce((sum, c) => sum + c.pts.length, 0);
console.log(`wrote data/inflation.json: ${countries.length} countries, ${total} year records, JST ${INCLUDE_JST ? 'included' : `excluded (${dropped} records dropped)`}`);
