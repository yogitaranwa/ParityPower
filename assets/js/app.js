import {
  analyse,
  resolveFactor,
  formatMoney,
  formatMultiple,
  formatPercent,
  formatNumber,
  formatRate,
  inCountry,
} from './calc.js';
import { loadRates, ensureCurrencies, loadSeries } from './fx.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  amount: 100000,
  amountCurrency: 'INR',
  fromCode: 'IND',
  toCode: 'USA',
  year: 2025,
  fx: { amount: 100, from: 'USD', to: 'INR' },
};

let dataset = null;
let byCode = new Map();
let rates = null;
let sparkToken = 0;

/* ---------- helpers ---------- */

const debounce = (fn, ms = 120) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

function parseAmount(value) {
  const n = Number(String(value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function convert(amount, from, to) {
  if (from === to) return amount;
  const rate = rates?.cross(from, to);
  return rate ? amount * rate : null;
}

function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Whether a country's PPP factor can be compared with today's market rate at all.
 *
 *  Two things go wrong in the published data. A country can redenominate, or run
 *  a parallel market, so the factor and today's rate sit on different scales; and
 *  a handful of dollarised economies report the factor in dollars rather than in
 *  their own currency. Both produce answers that are wrong by orders of magnitude,
 *  so they are caught here rather than shown. */
function sanity(country, factor) {
  const perUsd = rates?.perUsd[country.currency];
  if (!perUsd) return { ok: false, reason: 'no-rate' };

  const level = factor.value / perUsd; // cost of living against the US dollar
  if (!(level > 0.05 && level < 5)) return { ok: false, reason: 'level', level };

  const years = Object.keys(country.official ?? {}).map(Number).sort((a, b) => a - b);
  const atOrBefore = years.filter((y) => y <= factor.year);
  const officialYear = atOrBefore.length ? atOrBefore.at(-1) : years[0];
  const official = officialYear ? country.official[String(officialYear)] : null;
  if (official) {
    const scale = perUsd / official;
    if (scale > 2.5 || scale < 0.4) return { ok: false, reason: 'scale', scale, officialYear };
  }
  return { ok: true, level };
}

function priceLevelSentence(fromName, toName, level) {
  if (!Number.isFinite(level) || level <= 0) return '';
  const a = inCountry(fromName);
  const b = inCountry(toName);
  if (level < 0.995) return `Prices in ${a} are about ${formatPercent(level * 100, { max: 0 })} of those in ${b}.`;
  if (level > 1.005) return `Prices in ${a} are about ${formatMultiple(level)} those in ${b}.`;
  return `Prices in ${a} are level with those in ${b}.`;
}

/* ---------- searchable country picker ---------- */

function createPicker(root, { items, value, label, meta, onSelect }) {
  const toggle = $('.picker-toggle', root);
  const valueEl = $('.picker-value', root);
  const metaEl = $('.picker-meta', root);
  const panel = $('.picker-panel', root);
  const search = $('.picker-search', root);
  const list = $('.picker-list', root);
  const empty = $('.picker-empty', root);
  let current = value;
  let filtered = items;
  let active = 0;

  const id = `picker-${Math.random().toString(36).slice(2, 8)}`;
  list.id = id;
  toggle.setAttribute('aria-controls', id);

  function paintButton() {
    valueEl.textContent = current ? label(current) : 'Select';
    metaEl.textContent = current && meta ? meta(current) : '';
  }

  function paintList() {
    const query = search.value.trim().toLowerCase();
    filtered = !query
      ? items
      : items.filter((item) => `${label(item)} ${meta ? meta(item) : ''}`.toLowerCase().includes(query));
    if (active >= filtered.length) active = Math.max(0, filtered.length - 1);
    list.innerHTML = filtered
      .slice(0, 80)
      .map(
        (item, i) =>
          `<li role="option" class="picker-option${item === current ? ' is-selected' : ''}${
            i === active ? ' is-active' : ''
          }" data-index="${i}" id="${id}-${i}" aria-selected="${item === current}">
            <span>${label(item)}</span><span class="picker-option-meta">${meta ? meta(item) : ''}</span>
          </li>`,
      )
      .join('');
    empty.hidden = filtered.length > 0;
    const activeEl = list.querySelector('.is-active');
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    if (filtered[active]) toggle.setAttribute('aria-activedescendant', `${id}-${active}`);
  }

  function open() {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    root.classList.add('is-open');
    search.value = '';
    active = Math.max(0, items.indexOf(current));
    paintList();
    search.focus({ preventScroll: true });
  }

  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    root.classList.remove('is-open');
  }

  function choose(item) {
    if (!item) return;
    current = item;
    paintButton();
    close();
    toggle.focus({ preventScroll: true });
    onSelect(item);
  }

  toggle.addEventListener('click', () => (panel.hidden ? open() : close()));
  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
  search.addEventListener('input', () => {
    active = 0;
    paintList();
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      active = Math.min(filtered.length - 1, active + 1);
      paintList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = Math.max(0, active - 1);
      paintList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(filtered[active]);
    } else if (e.key === 'Escape') {
      close();
      toggle.focus();
    }
  });
  list.addEventListener('click', (e) => {
    const option = e.target.closest('.picker-option');
    if (option) choose(filtered[Number(option.dataset.index)]);
  });
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target)) close();
  });

  paintButton();
  return {
    set(item) {
      current = item;
      paintButton();
    },
  };
}

/* ---------- purchasing power ---------- */

const RESULT_FIELDS = [
  '#ppp-value',
  '#ppp-value-label',
  '#market-value',
  '#rate-market',
  '#rate-ppp',
  '#rate-level',
  '#level-sentence',
  '#ppp-note',
];

function renderPPP() {
  const from = byCode.get(state.fromCode);
  const to = byCode.get(state.toCode);
  const panel = $('#ppp-result');
  const errorBox = $('#ppp-error');

  const clear = () => {
    for (const sel of RESULT_FIELDS) {
      const el = $(sel);
      if (el) el.textContent = '';
    }
    $('#gap').textContent = '';
    $('#gap').className = 'gap is-even';
    $('#statement').textContent = '';
    $('#bar-market').style.setProperty('--w', '0%');
    $('#bar-ppp').style.setProperty('--w', '0%');
    $('#conversion-note').hidden = true;
  };

  const showError = (message) => {
    clear();
    errorBox.textContent = message;
    errorBox.hidden = false;
    panel.classList.add('is-error');
  };

  errorBox.hidden = true;
  panel.classList.remove('is-error');

  if (!from || !to) return showError('Pick two countries to compare.');
  if (from.code === to.code) return showError('Pick two different countries.');

  const fA = resolveFactor(from, state.year);
  const fB = resolveFactor(to, state.year);
  if (!fA) return showError(`No World Bank PPP data for ${from.name}.`);
  if (!fB) return showError(`No World Bank PPP data for ${to.name}.`);

  if (!(state.amount > 0)) return showError('Enter an amount above zero.');

  const curA = from.currency;
  const curB = to.currency;
  const amountInFrom = convert(state.amount, state.amountCurrency, curA);
  const rateToPerFrom = rates?.cross(curA, curB);
  if (!amountInFrom || !rateToPerFrom) {
    return showError(`No exchange rate for ${curA} to ${curB} right now. PPP data exists, the market rate does not.`);
  }

  // A currency that moved scale, or a factor published in another unit, makes
  // both numbers wrong, so say so instead of printing them.
  for (const [country, factor] of [
    [from, fA],
    [to, fB],
  ]) {
    const check = sanity(country, factor);
    if (check.ok) continue;
    if (check.reason === 'no-rate') {
      return showError(`No market rate for ${country.currency} right now, so there is nothing to compare against.`);
    }
    const detail =
      check.reason === 'level'
        ? `its prices work out at ${formatPercent(check.level * 100, { max: 1 })} of US prices`
        : `today's rate is ${formatMultiple(check.scale > 1 ? check.scale : 1 / check.scale)} the World Bank's official rate for ${check.officialYear}`;
    return showError(
      `The World Bank's PPP factor for ${inCountry(country.name)} does not line up with its currency: ${detail}. ` +
        `That points to a currency change or a parallel market, and a comparison would mislead. Try another year or country.`,
    );
  }

  const result = analyse({ amountInFrom, fromFactor: fA.value, toFactor: fB.value, rateToPerFrom });
  if (!result) return showError('Enter an amount above zero.');

  $('#ppp-value').textContent = formatMoney(result.pppValue, curB);
  $('#ppp-value-label').textContent = `in ${inCountry(to.name)}`;
  $('#market-value').textContent = formatMoney(result.marketValue, curB);

  $('#statement').textContent =
    `${formatMoney(state.amount, state.amountCurrency)} in ${inCountry(from.name)} buys what ` +
    `${formatMoney(result.pppValue, curB)} buys in ${inCountry(to.name)}.`;

  const { ratio } = result;
  const gap = $('#gap');
  if (ratio > 1.005) {
    gap.textContent = `${formatMultiple(ratio)} the market rate`;
    gap.className = 'gap is-more';
  } else if (ratio < 0.995) {
    gap.textContent = `${formatPercent(ratio * 100, { max: 0 })} of the market rate`;
    gap.className = 'gap is-less';
  } else {
    gap.textContent = 'same as the market rate';
    gap.className = 'gap is-even';
  }

  const max = Math.max(result.marketValue, result.pppValue);
  $('#bar-market').style.setProperty('--w', `${Math.max(4, (result.marketValue / max) * 100)}%`);
  $('#bar-ppp').style.setProperty('--w', `${Math.max(4, (result.pppValue / max) * 100)}%`);

  $('#rate-market').textContent = formatRate(result.marketRateFromPerTo, curB, curA);
  $('#rate-ppp').textContent = formatRate(result.pppRateFromPerTo, curB, curA);
  $('#rate-level').textContent = formatPercent(result.priceLevelFrom * 100, { max: 0 });
  $('#level-sentence').textContent = priceLevelSentence(from.name, to.name, result.priceLevelFrom);

  const yearNote = fA.year === fB.year ? `Both ${fA.year}` : `${from.name} ${fA.year}, ${to.name} ${fB.year}`;
  const basisNote = [fA, fB].some((f) => f.basis === 'gdp') ? 'GDP basis for at least one country' : 'Private consumption basis';
  $('#ppp-note').textContent = `${yearNote} · ${basisNote} · World Bank`;
  $('#ppp-year-note').hidden = fA.year === state.year && fB.year === state.year;

  const conversionNote = $('#conversion-note');
  if (state.amountCurrency !== curA) {
    conversionNote.textContent = `Amount entered in ${state.amountCurrency}, converted to ${curA} at the market rate first.`;
    conversionNote.hidden = false;
  } else {
    conversionNote.hidden = true;
  }

  $('#rates-date').textContent = rates?.date ? `Market rates: ${shortDate(rates.date)}` : '';
}

/* ---------- converter ---------- */

function renderConverter() {
  const { amount, from, to } = state.fx;
  const rate = rates?.cross(from, to);
  const out = $('#fx-result');
  if (!rate) {
    out.textContent = '—';
    $('#fx-rate').textContent = `No rate available for ${from}/${to}.`;
    $('#fx-source').textContent = '';
    $('#fx-spark-wrap').hidden = true;
    return;
  }
  out.textContent = formatMoney(amount * rate, to);
  $('#fx-rate').textContent = formatRate(rate, from, to);
  const source =
    rates.sourceFor(to) === rates.sourceFor(from)
      ? rates.sourceFor(to)
      : `${rates.sourceFor(from)} / ${rates.sourceFor(to)}`;
  const date = rates.live ? shortDate(rates.date) : `snapshot ${shortDate(rates.date)}`;
  $('#fx-source').textContent = `${source} · ${date}`;
  renderSpark(from, to);
}

async function renderSpark(from, to) {
  const token = ++sparkToken;
  const wrap = $('#fx-spark-wrap');
  const series = await loadSeries(from, to, 30);
  if (token !== sparkToken) return;
  if (series.length < 2) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const values = series.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || max * 0.01 || 1;
  const w = 260;
  const h = 54;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 6) - 3;
    return [x, y];
  });
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `0,${h} ${line} ${w},${h}`;
  const first = values[0];
  const last = values.at(-1);
  const change = ((last - first) / first) * 100;
  const up = change >= 0;
  $('#fx-spark').innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <polygon points="${area}" class="spark-area"></polygon>
      <polyline points="${line}" class="spark-line"></polyline>
      <circle cx="${points.at(-1)[0].toFixed(1)}" cy="${points.at(-1)[1].toFixed(1)}" r="2.6" class="spark-dot"></circle>
    </svg>`;
  $('#fx-change').innerHTML = `<span class="${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${formatNumber(
    Math.abs(change),
    { max: 2 },
  )}%</span> over 30 days`;
}

/* ---------- where money goes furthest ---------- */

function renderRanking() {
  const rows = [];
  for (const country of dataset.countries) {
    if (country.code === 'USA' || !country.currency) continue;
    const f = resolveFactor(country, state.year);
    if (!f) continue;
    const check = sanity(country, f);
    if (!check.ok) continue;
    rows.push({ country, level: check.level });
  }
  rows.sort((a, b) => a.level - b.level);
  const paint = (el, list) => {
    el.innerHTML = list
      .map(
        ({ country, level }) => `
        <li>
          <button type="button" class="rank-row" data-country="${country.code}">
            <span class="rank-name">${country.name}</span>
            <span class="rank-level">${formatPercent(level * 100, { max: level < 0.1 ? 1 : 0 })}</span>
          </button>
        </li>`,
      )
      .join('');
  };
  paint($('#rank-cheap'), rows.slice(0, 6));
  paint($('#rank-pricey'), rows.slice(-6).reverse());
}

/** The three explanatory cards quote the India to US pair, from the same live
 *  data, so they cannot drift away from what the calculator just said. */
function renderSteps() {
  const from = byCode.get('IND');
  const to = byCode.get('USA');
  if (!from || !to) return;
  const fA = resolveFactor(from, state.year);
  const fB = resolveFactor(to, state.year);
  const rate = rates?.cross(from.currency, to.currency);
  if (!fA || !fB || !rate) return;
  const result = analyse({ amountInFrom: 100000, fromFactor: fA.value, toFactor: fB.value, rateToPerFrom: rate });
  if (!result) return;
  $('#step-market').textContent = formatRate(result.marketRateFromPerTo, to.currency, from.currency);
  $('#step-ppp').textContent = `1 ${to.currency} = ${formatNumber(result.pppRateFromPerTo, { max: 2 })} ${from.currency}`;
  $('#step-gap').textContent = `${formatMultiple(result.ratio)} buying power`;
}

function renderAll() {
  renderPPP();
  renderConverter();
  renderRanking();
  syncUrl();
}

/* ---------- URL state ---------- */

const params = new URLSearchParams(location.search);

function readUrl() {
  const num = (key, fallback) => {
    const v = Number(params.get(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const code = (key) => {
    const v = params.get(key);
    return v && byCode.has(v.toUpperCase()) ? v.toUpperCase() : null;
  };
  state.amount = num('a', state.amount);
  state.year = num('y', dataset.defaultYear);
  state.fromCode = code('from') || state.fromCode;
  state.toCode = code('to') || state.toCode;
  state.amountCurrency = params.get('cur')?.toUpperCase() || byCode.get(state.fromCode).currency;
  state.fx.amount = num('fa', state.fx.amount);
  state.fx.from = params.get('ff')?.toUpperCase() || state.fx.from;
  state.fx.to = params.get('ft')?.toUpperCase() || state.fx.to;
}

function syncUrl() {
  const p = new URLSearchParams();
  p.set('a', String(state.amount));
  p.set('from', state.fromCode);
  p.set('to', state.toCode);
  if (state.amountCurrency !== byCode.get(state.fromCode)?.currency) p.set('cur', state.amountCurrency);
  if (String(state.year) !== String(dataset.defaultYear)) p.set('y', String(state.year));
  p.set('fa', String(state.fx.amount));
  p.set('ff', state.fx.from);
  p.set('ft', state.fx.to);
  history.replaceState(null, '', `${location.pathname}?${p.toString()}`);
}

/* ---------- wiring ---------- */

async function boot() {
  dataset = await (await fetch('data/ppp.json')).json();
  byCode = new Map(dataset.countries.map((c) => [c.code, c]));
  rates = await loadRates();
  readUrl();

  const yearSelect = $('#ppp-year');
  yearSelect.innerHTML = [...dataset.years]
    .reverse()
    .map((y) => `<option value="${y}">${y}</option>`)
    .join('');
  yearSelect.value = String(state.year);

  const pickers = {
    from: createPicker($('#picker-from'), {
      items: dataset.countries,
      value: byCode.get(state.fromCode),
      label: (c) => c.name,
      meta: (c) => c.currency,
      onSelect: (c) => {
        state.fromCode = c.code;
        state.amountCurrency = c.currency;
        paintCurrencySelect();
        update();
      },
    }),
    to: createPicker($('#picker-to'), {
      items: dataset.countries,
      value: byCode.get(state.toCode),
      label: (c) => c.name,
      meta: (c) => c.currency,
      onSelect: (c) => {
        state.toCode = c.code;
        update();
      },
    }),
  };

  const amountInput = $('#ppp-amount');
  const plain = (n) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
  const paintAmount = () => {
    amountInput.value = plain(state.amount);
  };
  paintAmount();
  amountInput.addEventListener('focus', () => {
    amountInput.value = String(state.amount);
  });
  amountInput.addEventListener('blur', paintAmount);
  amountInput.addEventListener(
    'input',
    debounce(() => {
      state.amount = parseAmount(amountInput.value);
      update();
    }),
  );

  const currencySelect = $('#ppp-currency');
  function paintCurrencySelect() {
    currencySelect.innerHTML = rates
      .codes()
      .map((c) => `<option value="${c}">${c}</option>`)
      .join('');
    currencySelect.value = state.amountCurrency;
  }
  paintCurrencySelect();
  currencySelect.addEventListener('change', () => {
    state.amountCurrency = currencySelect.value;
    update();
  });

  yearSelect.addEventListener('change', () => {
    state.year = Number(yearSelect.value);
    update();
  });

  $('#swap-countries').addEventListener('click', () => {
    [state.fromCode, state.toCode] = [state.toCode, state.fromCode];
    state.amountCurrency = byCode.get(state.fromCode).currency;
    pickers.from.set(byCode.get(state.fromCode));
    pickers.to.set(byCode.get(state.toCode));
    paintCurrencySelect();
    update();
  });

  $$('.preset').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.amount = Number(btn.dataset.amount);
      state.fromCode = btn.dataset.from;
      state.toCode = btn.dataset.to;
      state.amountCurrency = byCode.get(state.fromCode).currency;
      paintAmount();
      pickers.from.set(byCode.get(state.fromCode));
      pickers.to.set(byCode.get(state.toCode));
      paintCurrencySelect();
      update();
      document.getElementById('calculator').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );

  const fxAmount = $('#fx-amount');
  fxAmount.value = String(state.fx.amount);
  fxAmount.addEventListener(
    'input',
    debounce(() => {
      state.fx.amount = parseAmount(fxAmount.value);
      renderConverter();
      syncUrl();
    }),
  );

  const fxFrom = $('#fx-from');
  const fxTo = $('#fx-to');
  const paintFxSelects = () => {
    const options = rates.codes().map((c) => `<option value="${c}">${c}</option>`).join('');
    fxFrom.innerHTML = options;
    fxTo.innerHTML = options;
    fxFrom.value = state.fx.from;
    fxTo.value = state.fx.to;
  };
  paintFxSelects();
  fxFrom.addEventListener('change', () => {
    state.fx.from = fxFrom.value;
    renderConverter();
    syncUrl();
  });
  fxTo.addEventListener('change', () => {
    state.fx.to = fxTo.value;
    renderConverter();
    syncUrl();
  });
  $('#fx-swap').addEventListener('click', () => {
    [state.fx.from, state.fx.to] = [state.fx.to, state.fx.from];
    paintFxSelects();
    renderConverter();
    syncUrl();
  });

  const setDestination = (code) => {
    if (!byCode.has(code)) return;
    state.toCode = code;
    pickers.to.set(byCode.get(code));
    update();
    document.getElementById('calculator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  $$('.place').forEach((card) => card.addEventListener('click', () => setDestination(card.dataset.country)));
  document.addEventListener('click', (e) => {
    const row = e.target.closest('.rank-row');
    if (row) setDestination(row.dataset.country);
  });

  function update() {
    renderPPP();
    renderRanking();
    renderSteps();
    syncUrl();
  }

  // One wide request fills every currency the country data uses, so the
  // converter and the amount picker cover the whole list, not just the ECB 30.
  const allCurrencies = [...new Set(dataset.countries.map((c) => c.currency).filter(Boolean))];
  if (allCurrencies.some((c) => !rates.has(c))) {
    await ensureCurrencies(rates, allCurrencies);
    paintCurrencySelect();
    paintFxSelects();
  }

  renderAll();
  renderSteps();
  document.body.classList.add('is-ready');
  $('#data-stamp').textContent = `World Bank PPP data to ${shortDate(dataset.source.lastUpdated)} · market rates ${shortDate(
    rates.date,
  )}`;
}

boot().catch((err) => {
  console.error(err);
  const box = $('#boot-error');
  if (box) {
    box.hidden = false;
    box.textContent = 'Could not load the data files. Check the connection and reload.';
  }
});
