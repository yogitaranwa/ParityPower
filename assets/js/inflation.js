// Parity — the inflation page.
//
// One series, carried as it is: the consumer price index, annual average,
// 2010 = 100. Nothing is interpolated, gaps break the line, and every year keeps
// the source and the estimate flag it arrived with.
import { formatMoney, formatNumber, formatPercent } from './calc.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CURRENCY = new Map();

async function getJson(path) {
  const response = await fetch(path, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

async function main() {
  const root = document.querySelector('[data-inflation]');
  if (!root) return;

  const [data, ppp] = await Promise.all([getJson('data/inflation.json'), getJson('data/ppp.json')]);
  for (const country of ppp.countries) CURRENCY.set(country.iso2, country.currency);

  const countryEl = root.querySelector('[data-inflation-country]');
  const amountEl = root.querySelector('[data-inflation-amount]');
  const fromEl = root.querySelector('[data-inflation-from]');
  const toEl = root.querySelector('[data-inflation-to]');
  const answerEl = root.querySelector('[data-inflation-answer]');
  const chartEl = root.querySelector('[data-inflation-chart]');
  const sourceEl = root.querySelector('[data-inflation-source]');
  const licenceEl = document.querySelector('[data-inflation-licence]');
  const countEl = document.querySelector('[data-inflation-count]');

  const sources = data.meta.sources;
  const estimates = data.meta.estimates;
  const sourceNames = data.meta.sourceNames || {};
  const byIso = new Map(data.countries.map((c) => [c.iso, c]));

  if (countEl) countEl.textContent = String(data.countries.length);
  if (licenceEl) licenceEl.textContent = data.meta.licence;

  for (const country of data.countries) {
    const option = document.createElement('option');
    option.value = country.iso;
    option.textContent = country.name;
    countryEl.append(option);
  }

  const currencyOf = (iso) => CURRENCY.get(iso) || '';
  const money = (value, iso) => {
    const currency = currencyOf(iso);
    if (currency) return formatMoney(value, currency);
    return formatNumber(value, { max: 0 });
  };

  let series = null;

  function loadCountry(iso) {
    const country = byIso.get(iso) || data.countries[0];
    series = {
      country,
      byYear: new Map(country.pts.map((p) => [p[0], { value: p[1], source: sources[p[2]], estimate: estimates[p[3]] }])),
      years: country.pts.map((p) => p[0]),
    };

    const options = series.years.map((year) => `<option value="${year}">${year}</option>`).join('');
    fromEl.innerHTML = options;
    toEl.innerHTML = options;
    fromEl.value = String(series.years[0]);
    toEl.value = String(series.years[series.years.length - 1]);
    compute();
  }

  function compute() {
    const fromYear = Number(fromEl.value);
    const toYear = Number(toEl.value);
    const a = series.byYear.get(fromYear);
    const b = series.byYear.get(toYear);
    const amount = Number(amountEl.value);
    const iso = series.country.iso;

    if (!a || !b) {
      answerEl.innerHTML = '<p class="answer-line">That year has no index for this country, and a missing year is not filled in.</p>';
      return;
    }
    if (!(amount > 0) || toYear < fromYear) {
      answerEl.innerHTML = '<p class="answer-line">Put in an amount above zero, and a later year than the one you start from.</p>';
      return;
    }

    const ratio = b.value / a.value;
    const value = amount * ratio;
    const years = toYear - fromYear;
    const perYear = years > 0 ? Math.pow(ratio, 1 / years) - 1 : 0;

    answerEl.innerHTML = `
      <span class="answer-label">${money(amount, iso)} in ${fromYear}</span>
      <p class="answer-figure"></p>
      <p class="answer-gap"></p>
      <p class="answer-line"></p>`;
    answerEl.querySelector('.answer-figure').textContent = `${money(value, iso)} in ${toYear}`;
    answerEl.querySelector('.answer-gap').textContent = years > 0
      ? `${formatPercent((ratio - 1) * 100, { max: 1 })} over ${years} ${years === 1 ? 'year' : 'years'} · ${formatPercent(perYear * 100, { max: 2 })} a year on average`
      : 'the same year, so nothing changed';
    answerEl.querySelector('.answer-line').innerHTML =
      `The index runs ${formatNumber(a.value, { max: 2 })} in ${fromYear} and ${formatNumber(b.value, { max: 2 })} in ${toYear}, ` +
      'on the same 2010 = 100 base. Both are annual averages, so a single year&#8217;s jump and the year either side of it sit inside one figure.';

    drawChart(fromYear, toYear);
    describeSources();
  }

  function describeSources() {
    const segments = [];
    for (const point of series.country.pts) {
      const source = sources[point[2]];
      const estimate = estimates[point[3]];
      const last = segments[segments.length - 1];
      if (last && last.source === source && last.estimate === estimate && point[0] === last.to + 1) {
        last.to = point[0];
      } else {
        segments.push({ source, estimate, from: point[0], to: point[0] });
      }
    }
    const parts = segments.map((segment) => {
      const name = sourceNames[segment.source] || segment.source;
      const range = segment.from === segment.to ? `${segment.from}` : `${segment.from}-${segment.to}`;
      const mark = segment.estimate === 'reconstructed' ? ', reconstructed' : '';
      return `${name} (${range}${mark})`;
    });
    sourceEl.textContent = `Source for ${series.country.name}: ${parts.join('; ')}. Missing years are left out, not filled.`;
  }

  function drawChart(fromYear, toYear) {
    const pts = series.country.pts;
    const first = pts[0][0];
    const last = pts[pts.length - 1][0];
    const values = pts.map((p) => p[1]);
    const W = 1000;
    const H = 340;
    const pad = { l: 56, r: 16, t: 18, b: 34 };

    const logMin = Math.log10(Math.min(...values));
    const logMax = Math.log10(Math.max(...values));
    const x = (year) => pad.l + ((year - first) / Math.max(1, last - first)) * (W - pad.l - pad.r);
    const y = (value) => pad.t + (1 - (Math.log10(value) - logMin) / Math.max(0.0001, logMax - logMin)) * (H - pad.t - pad.b);

    // One path per run of years that is actually continuous, split wherever a
    // year is missing or the series changes character.
    const runs = [];
    let run = null;
    let previousYear = null;
    let previousEstimate = null;
    for (const [year, value, , estIndex] of pts) {
      const estimate = estimates[estIndex];
      if (!run || year !== previousYear + 1 || estimate !== previousEstimate) {
        run = { estimate, points: [] };
        runs.push(run);
      }
      run.points.push([x(year), y(value)]);
      previousYear = year;
      previousEstimate = estimate;
    }

    // A measured run draws itself, which needs pathLength so one dash covers the
    // whole line. A reconstructed run is dashed in real units instead, so it must
    // not carry pathLength: the dash pattern would be scaled by it and vanish.
    const paths = runs
      .filter((r) => r.points.length > 1)
      .map((r) => {
        const d = `M${r.points.map((point) => `${point[0].toFixed(1)} ${point[1].toFixed(1)}`).join(' L')}`;
        return r.estimate === 'reconstructed'
          ? `<path class="infl-line is-recon" d="${d}" />`
          : `<path class="infl-line is-measured" pathLength="1" d="${d}" />`;
      })
      .join('');

    // A single point on its own still deserves a mark.
    const dots = runs
      .filter((r) => r.points.length === 1)
      .map((r) => `<circle class="infl-dot" cx="${r.points[0][0].toFixed(1)}" cy="${r.points[0][1].toFixed(1)}" r="2" />`)
      .join('');

    const ticks = [];
    const lowTick = Math.ceil(logMin);
    const highTick = Math.floor(logMax);
    for (let power = lowTick; power <= highTick; power += 1) {
      const value = Math.pow(10, power);
      ticks.push(`<line class="infl-grid" x1="${pad.l}" y1="${y(value).toFixed(1)}" x2="${W - pad.r}" y2="${y(value).toFixed(1)}" />`);
      ticks.push(`<text class="infl-tick" x="${pad.l - 10}" y="${(y(value) + 4).toFixed(1)}" text-anchor="end">${formatNumber(value, { max: 0 })}</text>`);
    }

    const span = last - first;
    const step = span > 200 ? 50 : span > 100 ? 25 : span > 40 ? 10 : span > 12 ? 5 : 1;
    const yearTicks = [];
    for (let year = Math.ceil(first / step) * step; year <= last; year += step) {
      yearTicks.push(`<text class="infl-tick" x="${x(year).toFixed(1)}" y="${H - 12}" text-anchor="middle">${year}</text>`);
    }

    const windowX = Math.min(x(fromYear), x(toYear));
    const windowW = Math.max(1, Math.abs(x(toYear) - x(fromYear)));

    chartEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Consumer price index for ${series.country.name}, ${first} to ${last}, log scale. The shaded band is the span you asked about, ${fromYear} to ${toYear}. Dashed years are a historical reconstruction.">
        ${ticks.join('')}
        <rect class="infl-window" x="${windowX.toFixed(1)}" y="${pad.t}" width="${windowW.toFixed(1)}" height="${H - pad.t - pad.b}" />
        <line class="infl-axis" x1="${pad.l}" y1="${H - pad.b}" x2="${W - pad.r}" y2="${H - pad.b}" />
        ${paths}
        ${dots}
        <line class="infl-rule" x1="${x(fromYear).toFixed(1)}" y1="${pad.t}" x2="${x(fromYear).toFixed(1)}" y2="${H - pad.b}" />
        <line class="infl-rule" x1="${x(toYear).toFixed(1)}" y1="${pad.t}" x2="${x(toYear).toFixed(1)}" y2="${H - pad.b}" />
        ${yearTicks.join('')}
        <text class="infl-note" x="${pad.l}" y="${pad.t - 4}">Consumer price index, annual average, 2010 = 100 · log scale</text>
      </svg>
      <p class="infl-legend"><span class="infl-key is-measured"></span> measured <span class="infl-key is-recon"></span> reconstructed ${series.years.length < series.country.to - series.country.from + 1 ? '· missing years are gaps in the line' : ''}</p>`;
  }

  countryEl.addEventListener('change', () => loadCountry(countryEl.value));
  amountEl.addEventListener('input', compute);
  fromEl.addEventListener('change', compute);
  toEl.addEventListener('change', compute);

  const preferred = byIso.has('IN') ? 'IN' : data.countries[0].iso;
  countryEl.value = preferred;
  loadCountry(preferred);
}

main();
