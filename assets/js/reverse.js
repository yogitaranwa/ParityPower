// Parity — the reverse lookup.
//
// One salary, every country: what it is worth where you are going, and what you
// would have to earn there to keep the same life. Everything comes from the two
// bundled files the calculator uses, so a number here and a number there agree.
import {
  resolveFactor,
  formatMoney,
  formatNumber,
  formatMultiple,
  formatPercent,
  inCountry,
} from './calc.js';

const YEAR_FALLBACK = 2025;

async function getJson(path) {
  const response = await fetch(path, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

function rateTable(snapshot) {
  const wide = (snapshot.wide && snapshot.wide.rates) || {};
  const ecb = (snapshot.ecb && snapshot.ecb.rates) || {};
  return { ...wide, ...ecb };
}

async function main() {
  const root = document.querySelector('[data-reverse]');
  if (!root) return;

  const [dataset, snapshot] = await Promise.all([getJson('data/ppp.json'), getJson('data/fx.json')]);
  const year = Number(dataset.defaultYear) || YEAR_FALLBACK;
  const rates = rateTable(snapshot);

  const amountEl = root.querySelector('[data-reverse-amount]');
  const fromEl = root.querySelector('[data-reverse-from]');
  const filterEl = root.querySelector('[data-reverse-filter]');
  const sortEl = root.querySelector('[data-reverse-sort]');
  const answerEl = root.querySelector('[data-reverse-answer]');
  const rowsEl = document.querySelector('[data-reverse-rows]');
  const countEl = document.querySelector('[data-country-count]');

  // One record per country, with the factor for the year and a market rate.
  const countries = new Map();
  for (const country of dataset.countries) {
    const factor = resolveFactor(country, year);
    if (!factor) continue;
    const rate = rates[country.currency] || (country.official && country.official[String(factor.year)]);
    if (!(rate > 0)) continue;
    // Price level against the United States at 100, the same definition the map
    // shades with, so the two pages never disagree about how dear a country is.
    const level = (factor.value / rate) * 100;
    if (!(level >= 10 && level <= 200)) continue;
    countries.set(country.iso2, {
      iso: country.iso2,
      name: country.name,
      currency: country.currency,
      factor: factor.value,
      factorYear: factor.year,
      rate,
      level,
    });
  }

  const list = [...countries.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const country of list) {
    const option = document.createElement('option');
    option.value = country.iso;
    option.textContent = `${country.name} (${country.currency})`;
    fromEl.append(option);
  }
  fromEl.value = countries.has('IN') ? 'IN' : list[0].iso;
  if (countEl) countEl.textContent = String(list.length);

  let rows = [];

  function compute() {
    const home = countries.get(fromEl.value) || list[0];
    const amount = Number(amountEl.value);
    if (!(amount > 0)) {
      answerEl.innerHTML = '<p class="answer-line">Put in a salary above zero.</p>';
      rowsEl.innerHTML = '';
      return;
    }
    // Same buying power in every currency: the amount divided by the home
    // country's factor is the salary in international dollars, and multiplying
    // by another country's factor prices that same basket there.
    const international = amount / home.factor;
    const atMarketUsd = amount / home.rate;

    rows = list.map((country) => {
      const needed = international * country.factor;
      const atMarket = amount * (country.rate / home.rate);
      return {
        iso: country.iso,
        name: country.name,
        currency: country.currency,
        level: country.level,
        needed,
        // How far the same salary goes there: the market conversion divided by
        // the salary that would buy the same basket. Above 1 means further.
        multiple: atMarket / needed,
      };
    });

    const cheapest = rows.reduce((a, b) => (b.level < a.level ? b : a));
    const dearest = rows.reduce((a, b) => (b.level > a.level ? b : a));

    answerEl.innerHTML = `
      <span class="answer-label">${formatMoney(amount, home.currency)} in ${inCountry(home.name)}</span>
      <p class="answer-figure"></p>
      <p class="answer-gap"></p>
      <p class="answer-line"></p>`;
    answerEl.querySelector('.answer-figure').textContent =
      `${formatMoney(international, 'USD')} of buying power`;
    answerEl.querySelector('.answer-gap').textContent =
      `${formatMoney(atMarketUsd, 'USD')} at the market rate`;
    answerEl.querySelector('.answer-line').innerHTML =
      `Your salary goes furthest in <b>${cheapest.name}</b>, where it buys ${formatMultiple(cheapest.multiple)} what it buys at home, ` +
      `and least far in <b>${dearest.name}</b> at ${formatPercent(dearest.multiple * 100, { max: 0 })}. ` +
      'Every row below is a price comparison, not a job offer.';

    render();
  }

  function render() {
    const query = (filterEl.value || '').trim().toLowerCase();
    const order = sortEl.value;
    let view = rows.filter((row) => !query || row.name.toLowerCase().includes(query));
    if (order === 'cheap') view = view.slice().sort((a, b) => a.level - b.level);
    else if (order === 'dear') view = view.slice().sort((a, b) => b.level - a.level);
    else view = view.slice().sort((a, b) => a.name.localeCompare(b.name, 'en'));

    rowsEl.innerHTML = view
      .map((row, index) => {
        const buys = row.multiple >= 1.05
          ? `${formatMultiple(row.multiple)} as far`
          : row.multiple > 0.95
            ? 'about the same'
            : `${formatPercent(row.multiple * 100, { max: 0 })} as far`;
        const cls = row.multiple >= 1.05 ? 'rev-buys is-up' : row.multiple > 0.95 ? 'rev-buys' : 'rev-buys is-down';
        const delay = index < 14 ? ` rev-in-${index}` : '';
        return `<tr class="rev-row${delay}">` +
          `<th scope="row">${row.name}</th>` +
          `<td>${formatNumber(row.level, { max: 0 })}</td>` +
          `<td>${formatMoney(row.needed, row.currency)}</td>` +
          `<td class="${cls}">${buys}</td>` +
          '</tr>';
      })
      .join('');
  }

  amountEl.addEventListener('input', compute);
  fromEl.addEventListener('change', compute);
  filterEl.addEventListener('input', render);
  sortEl.addEventListener('change', render);

  compute();
}

main();
