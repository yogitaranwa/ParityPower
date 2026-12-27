// Parity — builds one static page per country from the bundled data.
//
// No network, no dependencies: read data/ppp.json, data/fx.json and
// data/world.json, write country/<iso2>.html for every country that has a
// usable price level, plus country/index.html as the switcher.
//
// Run: node scripts/build-countries.mjs

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
// The page formatter is the one the site itself uses, so a number here and a
// number on the calculator are grouped and rounded the same way.
import { resolveFactor, formatMoney, formatNumber, formatPercent, formatMultiple } from '../assets/js/calc.js';

const ROOT = process.cwd();
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

const ppp = read('data/ppp.json');
const fx = read('data/fx.json');
const world = read('data/world.json');

const YEAR = Number(ppp.defaultYear) || 2025;
const rates = { ...(fx.wide && fx.wide.rates), ...(fx.ecb && fx.ecb.rates) };
const capitals = new Map(world.capitals.map((c) => [c.iso, c.city]));

function officialRate(country, target) {
  const years = Object.keys(country.official || {}).map(Number).sort((a, b) => a - b);
  if (!years.length) return null;
  const atOrBefore = years.filter((y) => y <= target);
  const pick = atOrBefore.length ? atOrBefore.at(-1) : years[0];
  const value = country.official[String(pick)];
  return typeof value === 'number' && value > 0 ? { value, year: pick } : null;
}

const money = (value, currency) => formatMoney(value, currency);
const number = (value, max = 0) => formatNumber(value, { max });
const percent = (value) => formatPercent(value, { max: 0 });

const countries = [];
for (const country of ppp.countries) {
  const factor = resolveFactor(country, YEAR);
  if (!factor) continue;
  const rate = rates[country.currency] || officialRate(country, factor.year)?.value;
  if (!(rate > 0)) continue;
  const level = (factor.value / rate) * 100;
  if (!(level >= 10 && level <= 200)) continue;
  countries.push({
    iso: country.iso2,
    name: country.name,
    currency: country.currency,
    factor: factor.value,
    factorYear: factor.year,
    rate,
    level,
    capital: capitals.get(country.iso2) || '',
  });
}

countries.sort((a, b) => a.level - b.level);
const rankOf = new Map(countries.map((c, i) => [c.iso, i + 1]));
const total = countries.length;

const slug = (iso) => `${iso.toLowerCase()}.html`;

const NAV = (current) => `  <nav class="learn-links" aria-label="Site">
    <a href="../">Calculator</a>
    <a href="../map.html">Map</a>
    <a href="../compare.html">Compare</a>
    <a href="../tools.html">Tools</a>
    <a href="../learn/">Learn</a>
    <a href="../learn/quiz.html">Quiz</a>
  </nav>`;

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://api.frankfurter.dev https://open.er-api.com; base-uri 'none'; form-action 'none'; object-src 'none'";

const FOOT = `  <footer class="wrap learn-foot">
    <span>Parity. No account, no tracking, works offline once loaded, all data bundled.</span>
    <span>All rights reserved PurchasePowerParity 2027</span>
    <a href="../">Back to the calculator</a>
  </footer>`;

function switcher(selected) {
  const here = countries.find((c) => c.iso === selected);
  return `    <label class="country-switch">
      <span>Another country</span>
      <select data-country-switch data-current="${here ? here.name : ''}">
        <option value="">Pick a country</option>
      </select>
    </label>`;
}

function neighbours(country) {
  const index = rankOf.get(country.iso) - 1;
  const cheaper = countries.slice(Math.max(0, index - 5), index).reverse();
  const dearer = countries.slice(index + 1, index + 6);
  const row = (c) => `        <tr><th scope="row"><a href="${slug(c.iso)}">${c.name}</a></th><td>${number(c.level)}</td><td>${percent((c.level / country.level - 1) * 100)}</td></tr>`;
  const table = (rows, caption) => rows.length
    ? `      <table class="country-table">
        <caption>${caption}</caption>
        <thead><tr><th scope="col">Country</th><th scope="col">Price level</th><th scope="col">Against ${country.name}</th></tr></thead>
        <tbody>
${rows.map(row).join('\n')}
        </tbody>
      </table>`
    : '';
  return [table(cheaper, 'Cheaper, nearest first'), table(dearer, 'Dearer, nearest first')].filter(Boolean).join('\n');
}

function page(country) {
  const rank = rankOf.get(country.iso);
  const usHere = 1000 * (100 / country.level);
  const gap = country.rate / country.factor;
  const where = country.capital ? `${country.name} · ${country.capital}` : country.name;
  const cheaperCount = countries.filter((c) => c.level < country.level).length;
  const position = cheaperCount === 0
    ? 'the cheapest country on this site'
    : cheaperCount === total - 1
      ? 'the dearest country on this site'
      : `dearer than ${number(cheaperCount)} of the ${number(total)} countries here`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${CSP}" />
<title>${country.name}: what money buys there | Parity</title>
<meta name="description" content="Prices in ${country.name} run at ${number(country.level)} against the United States at 100. The PPP factor, the market rate, the gap between them, and the salary that buys the same life elsewhere." />
<meta name="theme-color" content="#0e1109" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%230e1109'/%3E%3Cpath d='M12.5 3 6 13.2h4.4L9.6 21 17 10.4h-4.6L12.5 3z' fill='%23f3a93a'/%3E%3C/svg%3E" />
<link rel="stylesheet" href="../assets/css/style.css" />
<link rel="stylesheet" href="../assets/css/learn.css" />
<link rel="stylesheet" href="../assets/css/country.css" />
<link rel="stylesheet" href="../assets/css/fonts-learn.css" />
<link rel="stylesheet" href="../assets/css/learn-skin.css" />
</head>
<body class="learn-body">

<header class="wrap learn-nav">
  <a class="brand" href="../">
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.5 1 4 13.4h5.6L8 23l8.5-12.4H11L12.5 1z"/></svg>
    Parity
  </a>
${NAV(country.iso)}
</header>

<main class="wrap">
  <section class="learn-hero">
    <span class="chapter-tag">${where} &middot; ${country.currency}</span>
    <h1>${country.name}, <em>in prices.</em></h1>
    <p class="lede">Prices here run at <b>${number(country.level)}</b> against the United States at 100, which puts ${country.name} ${position}. One thousand dollars spent here buys what ${money(usHere, 'USD')} buys in the United States.</p>
  </section>

  <section class="country-figures">
    <div class="country-cell">
      <dt>Price level</dt>
      <dd>${number(country.level)}<em> / 100</em></dd>
    </div>
    <div class="country-cell">
      <dt>PPP factor</dt>
      <dd>${number(country.factor, 2)}<em> ${country.currency} per $</em></dd>
    </div>
    <div class="country-cell">
      <dt>Market rate</dt>
      <dd>${number(country.rate, 2)}<em> ${country.currency} per $</em></dd>
    </div>
    <div class="country-cell">
      <dt>The gap</dt>
      <dd>${number(gap, 1)}&times;<em> the market rate</em></dd>
    </div>
  </section>

  <section class="country-switcher">
${switcher(country.iso)}
  </section>

  <section class="country-body">
    <h2>What the numbers say</h2>
    <p>The price level is the PPP conversion factor divided by the market exchange rate. A level of ${number(country.level)} means the same list of household purchases costs ${percent(country.level)} of what it costs in the United States. The factor itself, ${number(country.factor, 2)} ${country.currency} per dollar, is what the World Bank says one dollar of spending buys here; the market rate, ${number(country.rate, 2)}, is what one dollar actually trades for.</p>
    <p>The gap between the two is ${formatMultiple(gap)}. That gap is why a converter on its own misleads: it converts money, and prices do not move with it. A salary of ${money(100000, country.currency)} here buys what ${money((100000 / country.rate) * (100 / country.level), 'USD')} buys in the United States, and that is the number to carry into any comparison.</p>
    <p>Everything on this page comes from the same two files the calculator uses, so the numbers agree to the last digit shown. Prices are national: a capital and a village share the factor.</p>
  </section>

  <section class="country-neighbours">
${neighbours(country)}
  </section>

  <nav class="pager" aria-label="Next">
    <a class="next" href="../reverse.html">Rank every country against your salary <span aria-hidden="true">&rarr;</span></a>
  </nav>
</main>

${FOOT}

<script type="module" src="../assets/js/country.js"></script>
</body>
</html>
`;
}

// One small file for the switcher, so 187 pages do not each carry 187 options.
writeFileSync(join(ROOT, 'data', 'countries.json'), JSON.stringify(
  countries.slice().sort((a, b) => a.name.localeCompare(b.name, 'en')).map((c) => [c.iso, c.name, Math.round(c.level)]),
) + '\n');

mkdirSync(join(ROOT, 'country'), { recursive: true });
for (const country of countries) {
  writeFileSync(join(ROOT, 'country', slug(country.iso)), page(country));
}

// The index: every country, cheapest first, with the same switcher.
const rows = countries.map((c) => `      <tr><th scope="row"><a href="${slug(c.iso)}">${c.name}</a></th><td>${c.currency}</td><td>${number(c.level)}</td></tr>`).join('\n');
writeFileSync(join(ROOT, 'country', 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${CSP}" />
<title>Every country, ranked by what money buys | Parity</title>
<meta name="description" content="All ${number(total)} countries on Parity, ranked by price level against the United States at 100, each with its own page." />
<meta name="theme-color" content="#0e1109" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%230e1109'/%3E%3Cpath d='M12.5 3 6 13.2h4.4L9.6 21 17 10.4h-4.6L12.5 3z' fill='%23f3a93a'/%3E%3C/svg%3E" />
<link rel="stylesheet" href="../assets/css/style.css" />
<link rel="stylesheet" href="../assets/css/learn.css" />
<link rel="stylesheet" href="../assets/css/country.css" />
<link rel="stylesheet" href="../assets/css/fonts-learn.css" />
<link rel="stylesheet" href="../assets/css/learn-skin.css" />
</head>
<body class="learn-body">

<header class="wrap learn-nav">
  <a class="brand" href="../">
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.5 1 4 13.4h5.6L8 23l8.5-12.4H11L12.5 1z"/></svg>
    Parity
  </a>
${NAV('index')}
</header>

<main class="wrap">
  <section class="learn-hero">
    <span class="chapter-tag">Every country &middot; ${number(total)} pages</span>
    <h1>All of them, <em>cheapest first.</em></h1>
    <p class="lede">Every country with a usable price level in the bundled data, ranked against the United States at 100. Each one has its own page with the factor, the market rate and the gap between them.</p>
  </section>

  <section class="country-list">
    <table class="country-table">
      <thead><tr><th scope="col">Country</th><th scope="col">Currency</th><th scope="col">Price level</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </section>
</main>

${FOOT}
</body>
</html>
`);

console.log(`wrote ${countries.length} country pages and the index (${total} countries, year ${YEAR})`);
