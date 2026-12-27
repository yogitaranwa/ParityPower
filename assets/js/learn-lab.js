// Parity — Learn pages: the hands-on labs.
//
// Each chapter opens with a question the reader can answer on the page. The lab
// is the thing that answers it: two numbers in, one result out, using the same
// World Bank factors and ECB rates the calculator on the front page uses.
//
// No network beyond this site's own two JSON files, no key, no service.

import { resolveFactor } from './calc.js';

const data = { byCode: new Map(), list: [], rates: null, year: 2025 };

const fmtMoney = (value, currency = 'USD') => {
  const digits = Math.abs(value) >= 100 ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: digits }).format(value);
  } catch {
    return `${value.toFixed(0)} ${currency}`;
  }
};

const fmtNum = (value, digits = 0) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);

const fmtRate = (value) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: value < 10 ? 2 : 2 }).format(value);

function parseAmount(value) {
  const n = Number(String(value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** A country is usable when it has a factor, a currency rate, and a price level
 *  that survives the same sanity guard the calculator applies. */
function decorate(country) {
  const factor = resolveFactor(country, data.year);
  const rate = data.rates?.[country.currency];
  if (!factor || !(rate > 0)) return null;
  const level = factor.value / rate;
  if (!(level > 0.05 && level < 5)) return null;
  return { code: country.code, name: country.name, currency: country.currency, factor: factor.value, rate, level };
}

async function load() {
  const [ppp, fx] = await Promise.all([
    fetch('../data/ppp.json').then((r) => r.json()),
    fetch('../data/fx.json').then((r) => r.json()),
  ]);
  data.year = ppp.defaultYear || 2025;
  data.rates = { ...(fx.wide?.rates || {}), ...(fx.ecb?.rates || {}) };
  for (const country of ppp.countries) {
    const row = decorate(country);
    if (!row) continue;
    data.byCode.set(row.code, row);
    data.list.push(row);
  }
  data.list.sort((a, b) => a.name.localeCompare(b.name));
}

/** units of `to` per 1 unit of `from`, through the dollar */
function cross(from, to) {
  if (!from || !to) return null;
  if (from.code === to.code) return 1;
  return to.rate / from.rate;
}

function fillSelect(select, selected) {
  if (!select || select.dataset.filled === '1') {
    if (select) select.value = selected;
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const country of data.list) {
    const option = document.createElement('option');
    option.value = country.code;
    option.textContent = `${country.name} (${country.currency})`;
    fragment.appendChild(option);
  }
  select.appendChild(fragment);
  select.dataset.filled = '1';
  select.value = selected;
}

/* ---------- 1. the guess, on the hub ---------- */

function guessLab(root) {
  const slider = root.querySelector('[data-guess-slider]');
  const readout = root.querySelector('[data-guess-value]');
  const reveal = root.querySelector('[data-guess-reveal]');
  const answer = root.querySelector('[data-guess-answer]');
  const truth = 5041;

  const show = () => {
    readout.textContent = fmtMoney(Number(slider.value), 'USD');
  };
  slider.addEventListener('input', show);
  show();

  reveal.addEventListener('click', () => {
    answer.hidden = false;
    const guess = Number(slider.value);
    const diff = guess === 0 ? 0 : Math.abs(guess - truth) / truth;
    const verdict =
      diff < 0.15
        ? 'Almost exactly. You already had the intuition this whole site is built on.'
        : guess < truth
        ? 'Low. The gap is bigger than most people guess: prices in India are about a fifth of American ones.'
        : 'High. The bank rate oversells the dollar here; at Indian prices it buys about a fifth of what it looks like.';
    answer.querySelector('[data-guess-verdict]').textContent = verdict;
    reveal.disabled = true;
  });
}

/* ---------- 2. price the basket ---------- */

function basketLab(root) {
  const local = root.querySelector('[data-basket-local]');
  const us = root.querySelector('[data-basket-us]');
  const rateOut = root.querySelector('[data-basket-rate]');
  const marketOut = root.querySelector('[data-basket-market]');
  const note = root.querySelector('[data-basket-note]');
  const india = data.byCode.get('IND');
  const usa = data.byCode.get('USA');
  if (!india || !usa) return;
  const market = cross(usa, india); // rupees per dollar

  const run = () => {
    const a = parseAmount(local.value);
    const b = parseAmount(us.value);
    if (!(a > 0) || !(b > 0)) {
      rateOut.textContent = '—';
      note.textContent = 'Put a price in both boxes.';
      return;
    }
    const implied = a / b;
    rateOut.textContent = `${fmtRate(implied)} rupees per dollar`;
    marketOut.textContent = `${fmtRate(market)} rupees per dollar`;
    const ratio = market / implied;
    note.textContent =
      ratio > 1.05
        ? `Your basket says a dollar should buy ${fmtRate(implied)} rupees. The bank gives ${fmtRate(market)}, so money goes about ${fmtNum(ratio, 1)}× further in India than the bank rate admits.`
        : ratio < 0.95
        ? `Your basket implies ${fmtRate(implied)} rupees to the dollar, more than the bank's ${fmtRate(market)}. On these prices India is not cheap: check you priced the same things.`
        : `Your basket lands within a few percent of the bank rate of ${fmtRate(market)}. On this basket the two countries are close to level.`;
  };

  [local, us].forEach((input) => input.addEventListener('input', run));
  run();
}

/* ---------- 3. send it, or spend it there ---------- */

function gapLab(root) {
  const amount = root.querySelector('[data-gap-amount]');
  const fromSel = root.querySelector('[data-gap-from]');
  const toSel = root.querySelector('[data-gap-to]');
  const bankOut = root.querySelector('[data-gap-bank]');
  const buyOut = root.querySelector('[data-gap-buy]');
  const pill = root.querySelector('[data-gap-pill]');
  const note = root.querySelector('[data-gap-note]');

  fillSelect(fromSel, 'IND');
  fillSelect(toSel, 'USA');

  const run = () => {
    const from = data.byCode.get(fromSel.value);
    const to = data.byCode.get(toSel.value);
    if (!from || !to) return;
    const value = parseAmount(amount.value);

    if (from.code === to.code) {
      bankOut.textContent = '—';
      buyOut.textContent = '—';
      pill.textContent = 'same country';
      pill.className = 'gap is-even';
      note.textContent = 'Pick two different countries to see the gap.';
      return;
    }

    const rate = cross(from, to);
    const bank = value * rate;
    const buys = (value / from.factor) * to.factor;
    bankOut.textContent = fmtMoney(bank, to.currency);
    buyOut.textContent = fmtMoney(buys, to.currency);

    const ratio = buys / bank;
    pill.textContent = `${fmtNum(ratio, 1)}× the market rate`;
    pill.className = `gap ${ratio > 1.02 ? 'is-more' : ratio < 0.98 ? 'is-less' : 'is-even'}`;

    note.textContent =
      ratio > 1.02
        ? `Moved at the bank, ${fmtMoney(value, from.currency)} becomes ${fmtMoney(bank, to.currency)}. Spent in ${to.name}, it buys what ${fmtMoney(buys, to.currency)} buys there. The difference is not a fee, it is prices.`
        : ratio < 0.98
        ? `${to.name} is the expensive side here: ${fmtMoney(value, from.currency)} buys ${fmtMoney(buys, to.currency)} of local goods, less than the bank hands you.`
        : `Prices in ${from.name} and ${to.name} are close enough that both rates agree.`;
  };

  [amount, fromSel, toSel].forEach((el) => {
    el.addEventListener('input', run);
    el.addEventListener('change', run);
  });
  run();
}

/* ---------- 4. how cheap is a country ---------- */

function levelLab(root) {
  const sel = root.querySelector('[data-level-country]');
  const amount = root.querySelector('[data-level-amount]');
  const levelOut = root.querySelector('[data-level-value]');
  const bar = root.querySelector('[data-level-bar]');
  const feelsOut = root.querySelector('[data-level-feels]');
  const note = root.querySelector('[data-level-note]');

  fillSelect(sel, 'IND');

  const run = () => {
    const country = data.byCode.get(sel.value);
    if (!country) return;
    const value = parseAmount(amount.value);
    const pct = country.level * 100;
    levelOut.value = `${fmtNum(pct, 0)} / 100`;
    bar.style.width = `${Math.min(100, (pct / 160) * 100)}%`;
    bar.style.background = pct < 100 ? 'var(--mint)' : 'var(--amber)';
    feelsOut.textContent = fmtMoney(value / country.level, 'USD');
    note.textContent =
      pct < 95
        ? `Prices in ${country.name} run at about ${fmtNum(pct, 0)}% of American prices. ${fmtMoney(value)} there feels like ${fmtMoney(value / country.level)} of American buying power.`
        : pct > 105
        ? `${country.name} is dearer than the United States: ${fmtMoney(value)} there feels like ${fmtMoney(value / country.level)}, less than it looks.`
        : `${country.name} is roughly level with the United States on prices.`;
  };

  [sel, amount].forEach((el) => {
    el.addEventListener('input', run);
    el.addEventListener('change', run);
  });
  run();
}

/* ---------- 5. which offer is better ---------- */

function offerLab(root) {
  const aAmount = root.querySelector('[data-offer-a-amount]');
  const aSel = root.querySelector('[data-offer-a-country]');
  const bAmount = root.querySelector('[data-offer-b-amount]');
  const bSel = root.querySelector('[data-offer-b-country]');
  const aBank = root.querySelector('[data-offer-a-bank]');
  const aBuy = root.querySelector('[data-offer-a-buy]');
  const bBank = root.querySelector('[data-offer-b-bank]');
  const bBuy = root.querySelector('[data-offer-b-buy]');
  const verdict = root.querySelector('[data-offer-verdict]');
  const unitA = root.querySelector('[data-offer-a-unit]');
  const unitB = root.querySelector('[data-offer-b-unit]');

  fillSelect(aSel, 'IND');
  fillSelect(bSel, 'USA');

  const run = () => {
    const a = data.byCode.get(aSel.value);
    const b = data.byCode.get(bSel.value);
    if (!a || !b) return;
    unitA.textContent = a.currency;
    unitB.textContent = b.currency;

    const payA = parseAmount(aAmount.value);
    const payB = parseAmount(bAmount.value);
    const usd = data.byCode.get('USA');

    // what each salary is worth in US buying power, and at the bank
    const aPpp = (payA / a.factor) * usd.factor;
    const bPpp = (payB / b.factor) * usd.factor;
    const aMkt = payA * cross(a, usd);
    const bMkt = payB * cross(b, usd);

    aBank.textContent = fmtMoney(aMkt, 'USD');
    aBuy.textContent = fmtMoney(aPpp, 'USD');
    bBank.textContent = fmtMoney(bMkt, 'USD');
    bBuy.textContent = fmtMoney(bPpp, 'USD');

    if (!(aPpp > 0) || !(bPpp > 0)) {
      verdict.textContent = 'Put a salary in both offers.';
      return;
    }
    const ratio = aPpp / bPpp;
    const pct = Math.abs(ratio - 1) * 100;
    const better = ratio > 1 ? a.name : b.name;
    verdict.textContent =
      pct < 3
        ? `On prices alone the two offers are within ${fmtNum(pct, 0)}% of each other. At the bank rate they look ${fmtNum(Math.abs(aMkt / bMkt - 1) * 100 + 100, 0)}% apart, which is the trap.`
        : `On prices alone, ${better} is ahead by about ${fmtNum(pct, 0)}%. Tax, rent and what the job is still decide it.`;
  };

  [aAmount, bAmount, aSel, bSel].forEach((el) => {
    el.addEventListener('input', run);
    el.addEventListener('change', run);
  });
  run();
}

/* ---------- boot ---------- */

const WIDGETS = {
  guess: guessLab,
  basket: basketLab,
  gap: gapLab,
  level: levelLab,
  offer: offerLab,
};

async function start() {
  const roots = [...document.querySelectorAll('[data-lab]')];
  if (!roots.length) return;

  const needsData = roots.some((root) => root.dataset.lab !== 'guess');
  if (needsData) {
    try {
      await load();
    } catch (error) {
      roots.forEach((root) => {
        const note = root.querySelector('.lab-note');
        if (note) note.textContent = 'The data files did not load, so this exercise is not available right now.';
      });
      return;
    }
  }

  roots.forEach((root) => {
    const widget = WIDGETS[root.dataset.lab];
    if (!widget) return;
    root.dataset.ready = '1';
    try {
      widget(root);
    } catch (error) {
      console.error(error);
    }
  });
}

start();
