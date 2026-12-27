// Parity — builds data/basket.json: the PPP for each household heading, by
// country, from the ICP 2021 round.
//
// Source: the World Bank ICP 2021 export (Purchasing power parity, US$ = 1),
// one row per country per heading, national currency per international dollar.
// The CSV is not shipped in the repo; this script reads it from a path given on
// the command line, keeps the 2021 column, and pairs it with the country's own
// 2021 private-consumption factor and official exchange rate from data/ppp.json,
// so the personal basket and the national average are compared on one vintage.
//
// Run: node scripts/build-basket.mjs path/to/icp-ppp-categories-2021.csv

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const SOURCE = process.argv[2];
if (!SOURCE) {
  console.error('usage: node scripts/build-basket.mjs path/to/icp-ppp-categories-2021.csv');
  process.exit(1);
}

const YEAR = 2021;

// The headings a household basket is made of, in the order they appear on the
// page. Codes are the ICP expenditure headings.
const CATEGORIES = [
  { key: 'housing', code: '9060000', label: 'Rent, water, electricity, gas' },
  { key: 'food', code: '1101000', label: 'Groceries' },
  { key: 'transport', code: '1107000', label: 'Transport' },
  { key: 'eating', code: '1111000', label: 'Eating out and hotels' },
  { key: 'clothing', code: '1103000', label: 'Clothing and footwear' },
  { key: 'health', code: '9080000', label: 'Health' },
  { key: 'recreation', code: '9110000', label: 'Recreation and culture' },
  { key: 'education', code: '9120000', label: 'Education' },
  { key: 'communication', code: '1108000', label: 'Communication' },
  { key: 'misc', code: '9140000', label: 'Everything else' },
];

// A small CSV reader: the export quotes fields and the values carry no commas.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const ppp = JSON.parse(readFileSync(join(ROOT, 'data/ppp.json'), 'utf8'));
const byIso3 = new Map(ppp.countries.map((c) => [c.code, c]));

function valueForYear(country, series, year) {
  if (!country || !country[series]) return null;
  const raw = country[series][String(year)];
  return typeof raw === 'number' && raw > 0 ? raw : null;
}

const rows = parseCsv(readFileSync(SOURCE, 'utf8'));
const header = rows[0];
const yearIndex = header.findIndex((h) => h.trim().startsWith(String(YEAR)));
if (yearIndex === -1) {
  console.error(`no column for ${YEAR} in the source file`);
  process.exit(1);
}
const codeIndex = header.findIndex((h) => /Series Code/i.test(h));
const isoIndex = header.findIndex((h) => /Country Code/i.test(h));

const byCode = new Map(CATEGORIES.map((c) => [c.code, c.key]));
const countries = {};

for (const row of rows.slice(1)) {
  const code = (row[codeIndex] || '').trim();
  const iso3 = (row[isoIndex] || '').trim();
  const key = byCode.get(code);
  if (!key || !iso3 || iso3.length !== 3) continue;
  const raw = (row[yearIndex] || '').trim();
  const value = Number(raw);
  if (!raw || raw === '..' || !Number.isFinite(value) || value <= 0) continue;

  const known = byIso3.get(iso3);
  if (!known) continue;
  const entry = countries[known.iso2] || (countries[known.iso2] = { iso: known.iso2, name: known.name, currency: known.currency, ppp: {} });
  entry.ppp[key] = Math.round(value * 10000) / 10000;
}

// The national average for the same year, and the rate to turn both into a price
// level. Where the country has no 2021 private-consumption factor, fall back to
// the most recent earlier year and record which one it was.
for (const entry of Object.values(countries)) {
  const known = [...byIso3.values()].find((c) => c.iso2 === entry.iso);
  if (!known) continue;
  const years = Object.keys(known.factor || {}).map(Number).sort((a, b) => a - b);
  const atOrBefore = years.filter((y) => y <= YEAR);
  const pick = atOrBefore.length ? atOrBefore[atOrBefore.length - 1] : years[0];
  entry.national = pick ? valueForYear(known, 'factor', pick) : null;
  entry.nationalYear = pick || null;
  entry.rate = valueForYear(known, 'official', YEAR) || valueForYear(known, 'official', pick);
  entry.categories = Object.keys(entry.ppp).length;
}

// A country is usable when it has the national factor, a rate, and at least four
// headings, so a basket built on it is not one number dressed up as eight.
const usable = Object.values(countries).filter((c) => c.national && c.rate && c.categories >= 4);
usable.sort((a, b) => a.name.localeCompare(b.name, 'en'));

const output = {
  meta: {
    built: new Date().toISOString().slice(0, 10),
    year: YEAR,
    measure: 'PPP conversion factors by household heading, national currency per international dollar, from the ICP 2021 round. National average is the private-consumption factor for the same year.',
    source: 'World Bank, International Comparison Program 2021, PPP (US$ = 1) by expenditure heading. CC BY 4.0.',
    note: 'Category factors are the 2021 benchmark. The site\'s headline numbers use the latest year it has, so a category-based price level and a national one can sit on different vintages by design.',
  },
  categories: CATEGORIES,
  countries: usable,
};

writeFileSync(join(ROOT, 'data', 'basket.json'), `${JSON.stringify(output)}\n`);
const counts = usable.map((c) => c.categories);
console.log(`wrote data/basket.json: ${usable.length} countries, ${Math.min(...counts)}-${Math.max(...counts)} headings each, ${YEAR} benchmark`);
