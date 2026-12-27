// Parity — the price map.
// Shading is price level: the PPP conversion factor divided by the market
// exchange rate, with the United States at 100. Same data and same functions as
// the calculator, so a number here and a number there never disagree.
import {
  resolveFactor,
  formatMoney,
  formatMultiple,
  formatPercent,
  formatNumber,
  inCountry,
} from './calc.js';

const YEAR_FALLBACK = 2025;
const SVG_NS = 'http://www.w3.org/2000/svg';

// level -> colour. Below 100 is cheaper than the United States, above is dearer.
const RAMP = [
  [20, [20, 72, 59]],
  [55, [47, 122, 99]],
  [80, [127, 227, 198]],
  [100, [246, 239, 224]],
  [125, [232, 192, 122]],
  [160, [201, 112, 26]],
];

function rampColour(level) {
  const v = Math.max(RAMP[0][0], Math.min(RAMP[RAMP.length - 1][0], level));
  for (let i = 0; i < RAMP.length - 1; i += 1) {
    const [lo, a] = RAMP[i];
    const [hi, b] = RAMP[i + 1];
    if (v <= hi) {
      const t = (v - lo) / (hi - lo);
      const c = a.map((channel, k) => Math.round(channel + (b[k] - channel) * t));
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }
  }
  return 'rgb(201, 112, 26)';
}

async function getJson(path) {
  const response = await fetch(path, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

async function main() {
  const svg = document.querySelector('[data-world]');
  const select = document.querySelector('[data-country-select]');
  const readout = document.querySelector('[data-readout]');
  const countEl = document.querySelector('[data-count]');
  if (!svg || !select || !readout) return;

  let world;
  let dataset;
  let snapshot;
  try {
    [world, dataset, snapshot] = await Promise.all([
      getJson('data/world.json'),
      getJson('data/ppp.json'),
      getJson('data/fx.json'),
    ]);
  } catch (error) {
    readout.innerHTML = '<p class="readout-hint">The map data did not load. Serve the folder over HTTP rather than opening the file directly.</p>';
    return;
  }

  const year = Number(dataset.defaultYear) || YEAR_FALLBACK;
  const rates = (snapshot && snapshot.ecb && snapshot.ecb.rates) || {};
  const capitalByIso = new Map(world.capitals.map((c) => [c.iso, c.city]));

  // The World Bank's own official rate for the same year is the like-for-like
  // denominator: both series come from the same place, so the level is not
  // measuring a rate that moved after the factor was published. The ECB rate,
  // bundled with the page, is the fallback when a country has no official rate.
  function officialRate(country, target) {
    const years = Object.keys(country.official || {}).map(Number).sort((a, b) => a - b);
    if (!years.length) return null;
    const atOrBefore = years.filter((y) => y <= target);
    const pick = atOrBefore.length ? atOrBefore.at(-1) : years[0];
    const value = country.official[String(pick)];
    return typeof value === 'number' && value > 0 ? { value, year: pick } : null;
  }

  const countries = new Map();
  for (const country of dataset.countries) {
    const factor = resolveFactor(country, year);
    const official = factor ? officialRate(country, factor.year) : null;
    const ecb = rates[country.currency];
    // The calculator's rate first, so a country you check here and in the
    // calculator agree. The World Bank's official rate for the same year fills
    // in the currencies the bundled rate table does not carry.
    let rate = null;
    let rateSource = '';
    if (ecb > 0) {
      rate = ecb;
      rateSource = `ECB, ${(snapshot.ecb && snapshot.ecb.date) || 'latest'}`;
    } else if (official) {
      rate = official.value;
      rateSource = `World Bank official, ${official.year}`;
    }
    // A few countries publish an official rate that is nowhere near the rate
    // people actually get (multiple exchange rates), which would paint them as
    // the cheapest or dearest place on earth. Outside a wide sane band they are
    // left off the map rather than shaded with a number nobody should read.
    let level = null;
    let note = '';
    if (!factor) {
      note = 'No PPP factor for this country in the current data.';
    } else if (!(rate > 0)) {
      note = 'No market rate for this currency in the bundled rate table.';
    } else {
      const candidate = (factor.value / rate) * 100;
      if (candidate >= 10 && candidate <= 200) level = candidate;
      else note = `The exchange rate on record for ${country.name} is not a usable market rate, so it is left off the map rather than shaded with a figure that would mislead.`;
    }
    countries.set(country.iso2, {
      raw: country,
      iso: country.iso2,
      name: country.name,
      currency: country.currency,
      factor: factor ? factor.value : null,
      factorYear: factor ? factor.year : null,
      rate,
      rateSource,
      level,
      note,
    });
  }

  const shaded = [...countries.values()].filter((c) => c.level);
  if (countEl) countEl.textContent = String(dataset.countries.length);

  // --- shapes
  const shapes = new Map();
  const shadedPaths = [];
  for (const shape of world.countries) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shape.d);
    path.setAttribute('data-iso', shape.iso);
    const record = countries.get(shape.iso);
    if (record && record.level) {
      path.setAttribute('fill', rampColour(record.level));
      const label = `${record.name}: price level ${formatNumber(record.level, { max: 0 })} of 100`;
      path.setAttribute('aria-label', label);
      shadedPaths.push(path);
    } else {
      path.setAttribute('fill', 'rgba(246, 239, 224, 0.07)');
    }
    shapes.set(shape.iso, path);
    svg.append(path);
  }

  // The map shades itself in from west to east once the data is in: a country
  // takes its colour a moment after the one to its left, so the reading walks
  // across the world instead of appearing all at once. The twelve steps live in
  // map.css as classes, because the policy allows no style attributes.
  const BANDS = 12;
  const bandOf = (x) => Math.min(BANDS - 1, Math.max(0, Math.floor((x / 1000) * BANDS)));
  for (const [iso, path] of shapes) {
    const box = path.getBBox();
    path.classList.add('mp', `mp${bandOf(box.x + box.width / 2)}`);
  }

  // --- capitals
  const marks = new Map();
  for (const capital of world.capitals) {
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', String(capital.x));
    dot.setAttribute('cy', String(capital.y));
    dot.setAttribute('r', '1.5');
    dot.setAttribute('data-iso', capital.iso);
    dot.classList.add('cap', `cap${bandOf(capital.x)}`);
    marks.set(capital.iso, dot);
    svg.append(dot);
  }

  // --- the list
  const options = dataset.countries
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .map((country) => {
      const option = document.createElement('option');
      option.value = country.iso2;
      const record = countries.get(country.iso2);
      option.textContent = record && record.level
        ? `${country.name} - ${formatNumber(record.level, { max: 0 })}`
        : country.name;
      return option;
    });
  select.append(...options);

  let pinned = null;

  function render(record) {
    if (!record) return;
    const capital = capitalByIso.get(record.iso);
    const cells = [];
    if (record.level) {
      cells.push(['Price level', `${formatNumber(record.level, { max: 0 })} <em>/ 100</em>`]);
    }
    if (record.factor) {
      cells.push(['PPP factor', `${formatNumber(record.factor)} <em>${record.currency} per $</em>`]);
    }
    if (record.rate && record.currency !== 'USD') {
      cells.push(['Market rate', `${formatNumber(record.rate)} <em>${record.currency} per $, ${record.rateSource}</em>`]);
    }
    if (record.level && record.rate && record.factor) {
      const gap = record.rate / record.factor;
      cells.push(['The gap', `${formatMultiple(gap)} <em>the market rate</em>`]);
    }

    let line = '';
    if (record.level) {
      const pct = record.level;
      const where = inCountry(record.name);
      const feels = formatMoney(Math.round(100000 / record.level), 'USD');
      if (record.iso === 'US') {
        line = 'The United States is the reference point: every other country on this map is measured against its prices, which are set at 100.';
      } else if (pct < 99.5) {
        line = `Prices in ${where} run at about <b>${formatPercent(pct, { max: 0 })}</b> of American prices, so $1,000 spent there buys what <b>${feels}</b> buys in the United States.`;
      } else if (pct > 100.5) {
        line = `Prices in ${where} run about <b>${formatMultiple(record.level / 100)}</b> American prices, so $1,000 spent there buys what <b>${feels}</b> buys in the United States.`;
      } else {
        line = `Prices in ${where} are roughly <b>level with</b> American prices.`;
      }
    } else {
      line = record.note || 'No price level for this country in the current data.';
    }

    readout.innerHTML = `
      <div class="readout-head">
        <h2 class="readout-name"></h2>
        ${capital ? '<span class="readout-capital">Capital city marked</span>' : ''}
      </div>
      <dl class="readout-grid">
        ${cells.map(([term, value]) => `<div class="readout-cell"><dt>${term}</dt><dd>${value}</dd></div>`).join('')}
      </dl>
      <p class="readout-line">${line}</p>`;
    readout.querySelector('.readout-name').textContent = record.name;
    if (capital) {
      readout.querySelector('.readout-capital').textContent = capital;
    }
  }

  // ---------- the two rates over time, for whichever country is showing
  function renderChart(record) {
    const host = document.querySelector('[data-gap-chart]');
    if (!host) return;
    const raw = record.raw;
    const years = Object.keys(raw.factor || {}).map(Number).sort((a, b) => a - b);
    const rows = years.map((y) => ({
      year: y,
      prices: raw.factor[String(y)] || null,
      bank: (raw.official || {})[String(y)] || null,
    }));
    const values = rows.flatMap((r) => [r.prices, r.bank]).filter((v) => typeof v === 'number' && v > 0);
    if (rows.length < 2 || values.length < 4) {
      host.innerHTML = '<p class="chart-note">The bundled data does not carry enough years for this country to draw the two lines.</p>';
      return;
    }

    const W = 1000;
    const H = 260;
    const pad = { l: 16, r: 132, t: 18, b: 30 };
    // The two series sit an order of magnitude apart in most countries, so the
    // axis is logarithmic: equal distance for equal ratio, and both lines keep
    // their shape instead of one lying flat on the floor.
    const top = Math.max(...values) * 1.1;
    const bottom = Math.min(...values) * 0.9;
    const logTop = Math.log(top);
    const logBottom = Math.log(bottom);
    const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / (rows.length - 1);
    const y = (v) => pad.t + (1 - (Math.log(v) - logBottom) / (logTop - logBottom)) * (H - pad.t - pad.b);

    function line(key) {
      const points = [];
      rows.forEach((row, i) => {
        const value = row[key];
        if (typeof value === 'number' && value > 0) points.push(`${x(i).toFixed(1)} ${y(value).toFixed(1)}`);
      });
      return points.length > 1 ? `M${points.join(' L')}` : '';
    }

    const lastPrices = [...rows].reverse().find((r) => r.prices);
    const lastBank = [...rows].reverse().find((r) => r.bank);
    const first = rows[0].year;
    const last = rows[rows.length - 1].year;

    host.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The PPP rate and the bank rate for ${record.name}, ${first} to ${last}. The gap between the two lines is the price difference the map is measuring.">
        <line x1="${pad.l}" y1="${H - pad.b}" x2="${W - pad.r}" y2="${H - pad.b}" stroke="rgba(246,239,224,0.18)" stroke-width="1" />
        <path d="${line('bank')}" fill="none" stroke="#f3a93a" stroke-width="2" />
        <path d="${line('prices')}" fill="none" stroke="#7fe3c6" stroke-width="2" />
        ${lastBank ? `<text x="${W - pad.r + 12}" y="${(y(lastBank.bank) + 5).toFixed(1)}" fill="#f3a93a" font-size="13" font-family="'IBM Plex Mono', monospace">bank rate</text>` : ''}
        ${lastPrices ? `<text x="${W - pad.r + 12}" y="${(y(lastPrices.prices) + 5).toFixed(1)}" fill="#7fe3c6" font-size="13" font-family="'IBM Plex Mono', monospace">prices</text>` : ''}
        <text x="${pad.l}" y="${H - 8}" fill="#a79d87" font-size="12" font-family="'IBM Plex Mono', monospace">${first}</text>
        <text x="${W - pad.r}" y="${H - 8}" fill="#a79d87" font-size="12" text-anchor="end" font-family="'IBM Plex Mono', monospace">${last}</text>
        <text x="${pad.l}" y="${pad.t - 4}" fill="#a79d87" font-size="12" font-family="'IBM Plex Mono', monospace">${record.currency} per US dollar, log scale, ${formatNumber(bottom, { max: 1 })} to ${formatNumber(top, { max: 0 })}</text>
      </svg>
      <p class="chart-note">Two ways to price the same currency. The bank rate is what money costs; the lower line is what goods cost. Where the two separate, converting at the bank rate stops telling you what a salary buys.</p>`;
  }

  function highlight(iso) {
    for (const [key, path] of shapes) path.classList.toggle('is-on', key === iso);
    for (const [key, dot] of marks) dot.classList.toggle('is-on', key === iso);
  }

  function pick(iso, { pin = false } = {}) {
    const record = countries.get(iso);
    if (!record) return;
    highlight(iso);
    render(record);
    renderChart(record);
    if (pin) {
      pinned = iso;
      select.value = iso;
    }
  }

  svg.addEventListener('pointerover', (event) => {
    const target = event.target.closest('path[data-iso]');
    if (!target) return;
    pick(target.getAttribute('data-iso'));
  });

  svg.addEventListener('pointerleave', () => {
    if (pinned) pick(pinned);
  });

  svg.addEventListener('click', (event) => {
    const target = event.target.closest('path[data-iso]');
    if (target) pick(target.getAttribute('data-iso'), { pin: true });
  });

  select.addEventListener('change', () => pick(select.value, { pin: true }));

  // Start on India: the country the calculator's own examples use.
  if (countries.has('IN')) {
    pick('IN', { pin: true });
  } else if (shaded.length) {
    pick(shaded[0].iso, { pin: true });
  }
}

main();
