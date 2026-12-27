// Parity — the compare page.
//
// Two tools on one dataset. Everything is computed from the bundled files:
// data/ppp.json (World Bank PPP factors, per year) and data/fx.json (the rate
// snapshot the calculator also uses). No network beyond those two files.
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
  const [dataset, snapshot, world, basket] = await Promise.all([
    getJson('data/ppp.json'),
    getJson('data/fx.json'),
    getJson('data/world.json'),
    getJson('data/basket.json').catch(() => null),
  ]);
  const year = Number(dataset.defaultYear) || YEAR_FALLBACK;
  const rates = rateTable(snapshot);

  // One record per country, with the factor for the chosen year and a rate.
  const countries = new Map();
  for (const country of dataset.countries) {
    const factor = resolveFactor(country, year);
    if (!factor) continue;
    const rate = rates[country.currency] || (country.official && country.official[String(factor.year)]);
    if (!(rate > 0)) continue;
    countries.set(country.iso2, {
      iso: country.iso2,
      name: country.name,
      currency: country.currency,
      factor: factor.value,
      factorYear: factor.year,
      rate,
    });
  }

  const options = [...countries.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));

  // One city per country: the capital, from the same Natural Earth file the map
  // marks. Prices are national, so the city is a way in, not a second dataset.
  const cleanCity = (name) => String(name || '').replace(/\s+/g, ' ').replace(/\.$/, '').trim();
  const cityByIso = new Map((world.capitals || []).map((c) => [c.iso, cleanCity(c.city)]));

  function fillCities(select, preferred) {
    if (!select) return;
    const rows = [...countries.values()]
      .filter((country) => cityByIso.has(country.iso))
      .sort((a, b) => cityByIso.get(a.iso).localeCompare(cityByIso.get(b.iso), 'en'));
    for (const country of rows) {
      const option = document.createElement('option');
      option.value = country.iso;
      option.textContent = `${cityByIso.get(country.iso)} - ${country.name}`;
      select.append(option);
    }
    select.value = countries.has(preferred) && cityByIso.has(preferred) ? preferred : rows[0].iso;
  }

  function fill(select, preferred) {
    if (!select) return;
    for (const country of options) {
      const option = document.createElement('option');
      option.value = country.iso;
      option.textContent = `${country.name} (${country.currency})`;
      select.append(option);
    }
    select.value = countries.has(preferred) ? preferred : options[0].iso;
  }

  // ---------- tool 1: what do I need there
  const salary = document.querySelector('[data-salary]');
  if (salary) {
    const amountEl = salary.querySelector('[data-salary-amount]');
    const fromEl = salary.querySelector('[data-salary-from]');
    const toEl = salary.querySelector('[data-salary-to]');
    const answerEl = salary.querySelector('[data-salary-answer]');
    fill(fromEl, 'IN');
    fill(toEl, 'DE');

    let last = null;

    function run() {
      const from = countries.get(fromEl.value);
      const to = countries.get(toEl.value);
      const amount = Number(amountEl.value);
      if (!from || !to || !(amount > 0)) {
        answerEl.innerHTML = '<p class="answer-line">Put in a salary above zero and pick two countries.</p>';
        return;
      }
      // Same buying power: the amount expressed in international dollars and
      // re-priced in the destination country.
      const needed = (amount / from.factor) * to.factor;
      const atMarket = amount * (to.rate / from.rate);
      const gap = needed / atMarket;
      last = { kind: 'salary', from, to, amount, needed, atMarket, gap };

      const gapText = gap >= 1
        ? `${gapPhrase(gap)} what the market rate would give you`
        : `${formatPercent(gap * 100, { max: 0 })} of what the market rate would give you`;

      answerEl.innerHTML = `
        <span class="answer-label">To buy the same basket in ${to.name}</span>
        <p class="answer-figure"></p>
        <p class="answer-gap"></p>
        <p class="answer-line"></p>
        <div class="answer-ruler" data-ruler></div>`;
      answerEl.querySelector('.answer-figure').textContent =
        formatMoney(needed, to.currency);
      answerEl.querySelector('.answer-gap').textContent = `${formatMoney(amount, from.currency)} now = ${formatMoney(atMarket, to.currency)} at the market rate`;
      answerEl.querySelector('.answer-line').innerHTML =
        `Prices say <b>${formatMoney(needed, to.currency)}</b> buys in ${inCountry(to.name)} what ${formatMoney(amount, from.currency)} buys in ${inCountry(from.name)}: ${gapText}. ` +
        'What an employer there actually pays is set by the local labour market, not by this number.';
      answerEl.querySelector('[data-ruler]').innerHTML = rulerBars({
        caption: `Two amounts in ${to.currency}: the same salary at the market rate, and what the prices say it has to be.`,
        rows: [
          { label: 'At the market rate', value: atMarket, text: formatMoney(atMarket, to.currency) },
          { label: 'What prices say', value: needed, text: formatMoney(needed, to.currency), highlight: true },
        ],
      });
    }

    amountEl.addEventListener('input', run);
    fromEl.addEventListener('change', run);
    toEl.addEventListener('change', run);
    run();

    const button = salary.querySelector('[data-card-salary]');
    if (button) {
      button.addEventListener('click', () => {
        if (!last) return;
        drawCard({
          kicker: 'SALARY IN TWO CITIES',
          figure: formatMoney(last.needed, last.to.currency),
          lines: [
            `${formatMoney(last.amount, last.from.currency)} in ${last.from.name}`,
            `buys the same basket as ${formatMoney(last.needed, last.to.currency)} in ${last.to.name}`,
          ],
          note: `At the market rate that salary is ${formatMoney(last.atMarket, last.to.currency)}. Prices say ${formatMultiple(last.gap)}.`,
          file: 'parity-salary.png',
          root: salary,
        });
      });
    }
  }

  // ---------- tool 2: two offers, one verdict
  const offer = document.querySelector('[data-offer]');
  if (offer) {
    const aAmount = offer.querySelector('[data-offer-a-amount]');
    const aCityEl = offer.querySelector('[data-offer-a-city]');
    const bAmount = offer.querySelector('[data-offer-b-amount]');
    const bCityEl = offer.querySelector('[data-offer-b-city]');
    const answerEl = offer.querySelector('[data-offer-answer]');
    fillCities(aCityEl, 'IN');
    fillCities(bCityEl, 'US');

    let last = null;

    function run() {
      const a = countries.get(aCityEl.value);
      const b = countries.get(bCityEl.value);
      const cityA = cityByIso.get(a && a.iso) || (a && a.name);
      const cityB = cityByIso.get(b && b.iso) || (b && b.name);
      const amountA = Number(aAmount.value);
      const amountB = Number(bAmount.value);
      if (!a || !b || !(amountA > 0) || !(amountB > 0)) {
        answerEl.innerHTML = '<p class="answer-line">Put in both offers above zero and pick two countries.</p>';
        return;
      }
      // Both offers expressed in the same unit: international dollars of
      // buying power.
      const buyingA = amountA / a.factor;
      const buyingB = amountB / b.factor;
      const winner = buyingB >= buyingA ? b : a;
      const loser = winner === b ? a : b;
      const winnerBuying = Math.max(buyingA, buyingB);
      const loserBuying = Math.min(buyingA, buyingB);
      const margin = winnerBuying / loserBuying;

      // The number that flips it: what the winner would have to fall to, or
      // what the loser would have to reach.
      const breakeven = winner === b ? (amountA / a.factor) * b.factor : (amountB / b.factor) * a.factor;
      const loserAmount = winner === b ? amountA : amountB;
      last = { kind: 'offer', a, b, cityA, cityB, amountA, amountB, winner, loser, margin, breakeven, loserAmount };

      answerEl.innerHTML = `
        <span class="answer-label">The verdict</span>
        <p class="answer-figure"></p>
        <p class="answer-gap"></p>
        <div class="answer-ruler" data-ruler></div>
        <p class="answer-line"></p>
        <p class="answer-flip"></p>`;
      answerEl.querySelector('.answer-figure').textContent =
        `${winner === a ? 'Offer A' : 'Offer B'} buys more`;
      answerEl.querySelector('.answer-gap').textContent =
        `${gapPhrase(margin)} the buying power of ${winner === a ? 'offer B' : 'offer A'}`;
      // Both offers drawn on one scale, in offer A's currency, so the bars are
      // the comparison rather than a picture of it.
      answerEl.querySelector('[data-ruler]').innerHTML = rulerBars({
        caption: `Both offers in ${a.currency}: what each one buys once prices are counted.`,
        rows: [
          { label: 'Offer A', value: amountA, text: formatMoney(amountA, a.currency), highlight: winner === a },
          { label: 'Offer B', value: buyingB * a.factor, text: formatMoney(buyingB * a.factor, a.currency), highlight: winner === b },
        ],
      });
      answerEl.querySelector('.answer-line').innerHTML =
        `${formatMoney(amountA, a.currency)} in ${cityA} buys what <b>${formatMoney(buyingA * b.factor, b.currency)}</b> buys in ${cityB}. ` +
        `${formatMoney(amountB, b.currency)} there buys what <b>${formatMoney(buyingB * a.factor, a.currency)}</b> buys in ${cityA}. ` +
        'Tax, rent inside the country, and what the job is worth on a CV are not in this.';
      answerEl.querySelector('.answer-flip').innerHTML =
        `One number would change the answer: if ${winner === b ? 'offer B' : 'offer A'} were below <b>${formatMoney(breakeven, winner.currency)}</b>, ` +
        `the other one would win.`;
    }

    for (const el of [aAmount, bAmount]) el.addEventListener('input', run);
    for (const el of [aCityEl, bCityEl]) el.addEventListener('change', run);
    run();

    const button = offer.querySelector('[data-card-offer]');
    if (button) {
      button.addEventListener('click', () => {
        if (!last) return;
        drawCard({
          kicker: 'TWO OFFERS, ONE VERDICT',
          figure: `${last.winner === last.a ? 'Offer A' : 'Offer B'} buys more`,
          lines: [
            `${formatMoney(last.amountA, last.a.currency)} in ${last.cityA}`,
            `${formatMoney(last.amountB, last.b.currency)} in ${last.cityB}`,
          ],
          note: `${formatMultiple(last.margin)} the buying power. It flips below ${formatMoney(last.breakeven, last.winner.currency)}.`,
          file: 'parity-offers.png',
          root: offer,
        });
      });
    }
  }

  // ---------- tool 3: your own basket
  // The national factor is one basket for one average household. The ICP round
  // prices the headings separately, so weighting them by what you actually spend
  // gives a factor that is yours. Nothing here is interpolated: a country either
  // has a heading's price for the benchmark year or that heading is left out.
  const basketRoot = document.querySelector('[data-basket]');
  if (basketRoot && basket && basket.countries && basket.countries.length) {
    const countryEl = basketRoot.querySelector('[data-basket-country]');
    const weightsEl = basketRoot.querySelector('[data-basket-weights]');
    const answerEl = basketRoot.querySelector('[data-basket-answer]');

    const defaults = {
      housing: 25, food: 20, transport: 10, eating: 10, clothing: 6,
      health: 6, recreation: 6, education: 5, communication: 4, misc: 8,
    };

    const byIso = new Map(basket.countries.map((c) => [c.iso, c]));
    for (const country of basket.countries) {
      const option = document.createElement('option');
      option.value = country.iso;
      option.textContent = `${country.name} (${country.currency})`;
      countryEl.append(option);
    }
    countryEl.value = byIso.has('IN') ? 'IN' : basket.countries[0].iso;

    const inputs = new Map();
    weightsEl.innerHTML = basket.categories
      .map((category) => {
        const value = defaults[category.key] || 0;
        return `<label class="basket-row">
          <span class="basket-label">${category.label}</span>
          <input type="range" min="0" max="50" step="1" value="${value}" data-basket-weight="${category.key}" aria-label="${category.label}, share of spending" />
          <span class="basket-value" data-basket-value="${category.key}">${value}%</span>
        </label>`;
      })
      .join('');

    for (const input of weightsEl.querySelectorAll('[data-basket-weight]')) {
      inputs.set(input.getAttribute('data-basket-weight'), input);
    }

    function run() {
      const country = byIso.get(countryEl.value) || basket.countries[0];
      let total = 0;
      let weighted = 0;
      let used = 0;
      let missing = 0;
      for (const category of basket.categories) {
        const input = inputs.get(category.key);
        const weight = Number(input ? input.value : 0);
        const price = country.ppp[category.key];
        const label = weightsEl.querySelector(`[data-basket-value="${category.key}"]`);
        if (label) label.textContent = `${weight}%`;
        if (!(price > 0)) {
          if (input) input.disabled = true;
          missing += 1;
          continue;
        }
        total += weight;
        weighted += weight * price;
        if (weight > 0) used += 1;
      }

      const personal = total > 0 ? weighted / total : country.national;
      const personalLevel = (personal / country.rate) * 100;
      const nationalLevel = (country.national / country.rate) * 100;
      const ratio = personal / country.national;

      const verdict = Math.abs(ratio - 1) < 0.005
        ? 'almost exactly the average household basket'
        : ratio > 1
          ? `${formatPercent((ratio - 1) * 100, { max: 0 })} dearer than the average household basket`
          : `${formatPercent((1 - ratio) * 100, { max: 0 })} cheaper than the average household basket`;

      answerEl.innerHTML = `
        <span class="answer-label">Your basket in ${country.name}, ${basket.meta.year} prices</span>
        <p class="answer-figure"></p>
        <p class="answer-gap"></p>
        <div class="answer-ruler" data-basket-ruler></div>
        <p class="answer-line"></p>`;
      answerEl.querySelector('.answer-figure').textContent = `${formatNumber(personalLevel, { max: 0 })} of 100`;
      answerEl.querySelector('.answer-gap').textContent =
        `The average household here is ${formatNumber(nationalLevel, { max: 0 })} of 100`;
      answerEl.querySelector('.answer-line').innerHTML =
        `On your weights, ${country.name} is <b>${verdict}</b>. Your basket converts at ${formatNumber(personal, { max: 2 })} ${country.currency} per international dollar; the average household basket converts at ${formatNumber(country.national, { max: 2 })}. ` +
        (missing > 0
          ? `${used} of ${basket.categories.length} headings carry weight; ${missing} ${missing === 1 ? 'has' : 'have'} no price for ${country.name} and ${missing === 1 ? 'is' : 'are'} left out rather than guessed.`
          : used === basket.categories.length
            ? 'Every heading carries weight.'
            : `${used} of ${basket.categories.length} headings carry weight; the rest are set to zero.`);
      answerEl.querySelector('[data-basket-ruler]').innerHTML = rulerBars({
        caption: `Price level against the United States at 100: your basket and the average household basket in ${country.name}.`,
        rows: [
          { label: 'Your basket', value: personalLevel, text: formatNumber(personalLevel, { max: 0 }), highlight: ratio >= 1 },
          { label: 'Average household', value: nationalLevel, text: formatNumber(nationalLevel, { max: 0 }), highlight: ratio < 1 },
        ],
      });
    }

    weightsEl.addEventListener('input', run);
    countryEl.addEventListener('change', run);
    run();
  }
}

// A small difference stated as "1x" reads as no difference at all, so anything
// under half again is given as a percentage instead.
function gapPhrase(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) return '';
  if (ratio < 1.5) return `${formatPercent((ratio - 1) * 100, { max: 0 })} more than`;
  return formatMultiple(ratio);
}

// ---------- the ruler under each answer
// Both tools answer the same shape of question: two amounts that are meant to be
// put side by side, where the distance between them is the whole point. Each
// answer carries a hand-drawn ruler that draws that distance, so the verdict is
// seen before it is read. The bars are geometry set as attributes, and all the
// motion lives in compare.css, because the policy allows no style attributes.
function rulerBars({ caption, rows }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  const label = rows.map((row) => `${row.label}: ${row.text}`).join('. ');

  // Narrow screens get a compact drawing of their own rather than a wide one
  // shrunk until the numbers cannot be read.
  if (window.innerWidth < 620) {
    const bars = rows.map((row, i) => {
      const y = i * 38;
      const width = Math.max(3, (row.value / max) * 360);
      const barClass = row.highlight ? 'bar bar-b bar-win' : 'bar bar-a';
      const valueClass = row.highlight ? 'bar-value bar-value-b' : 'bar-value';
      return `<text class="bar-label" x="0" y="${y + 9}">${row.label}</text>` +
        `<text class="${valueClass}" x="360" y="${y + 9}" text-anchor="end">${row.text}</text>` +
        `<rect class="${barClass}" x="0" y="${y + 15}" width="${width.toFixed(1)}" height="12" fill="${row.highlight ? '#b4651a' : 'rgba(14, 17, 9, 0.2)'}" />`;
    }).join('');
    return `<svg class="answer-ruler is-compact" viewBox="0 0 360 74" role="img" aria-label="${caption} ${label}.">${bars}</svg>`;
  }

  const left = 190;
  const track = 646;
  const bars = rows.map((row, i) => {
    const y = 6 + i * 34;
    const width = Math.max(3, (row.value / max) * track);
    const barClass = row.highlight ? 'bar bar-b bar-win' : 'bar bar-a';
    const valueClass = row.highlight ? 'bar-value bar-value-b' : 'bar-value';
    return `<text class="bar-label" x="0" y="${y + 11}">${row.label}</text>` +
      `<rect class="${barClass}" x="${left}" y="${y}" width="${width.toFixed(1)}" height="14" fill="${row.highlight ? '#b4651a' : 'rgba(14, 17, 9, 0.2)'}" />` +
      `<text class="${valueClass}" x="956" y="${y + 11}" text-anchor="end">${row.text}</text>`;
  }).join('');
  return `<svg class="answer-ruler" viewBox="0 0 960 72" role="img" aria-label="${caption} ${label}.">${bars}</svg>`;
}

// ---------- the shareable card: drawn here, in the browser, never uploaded
async function drawCard({ kicker, figure, lines, note, file, root }) {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch (error) { /* fall back to system faces */ }
  }

  ctx.fillStyle = '#0e1109';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(246,239,224,0.12)';
  ctx.lineWidth = 1;
  for (let y = 40; y < height; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  }

  ctx.fillStyle = '#f6efe0';
  ctx.font = '600 34px Fraunces, Georgia, serif';
  ctx.fillText('Parity', 72, 96);

  ctx.fillStyle = '#a79d87';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillText(kicker, 72, 140);

  ctx.fillStyle = '#f3a93a';
  ctx.font = '600 74px Fraunces, Georgia, serif';
  const figureLines = wrap(ctx, figure, 1060);
  let y = 240;
  for (const line of figureLines) {
    ctx.fillText(line, 72, y);
    y += 82;
  }

  ctx.fillStyle = '#7fe3c6';
  ctx.fillRect(72, y - 34, 96, 3);
  y += 12;

  ctx.fillStyle = '#f6efe0';
  ctx.font = '400 26px "Instrument Sans", system-ui, sans-serif';
  for (const line of lines) {
    ctx.fillText(line, 72, y);
    y += 38;
  }

  ctx.fillStyle = '#ded4c0';
  ctx.font = '400 22px "Instrument Sans", system-ui, sans-serif';
  for (const line of wrap(ctx, note, 1040)) {
    ctx.fillText(line, 72, y + 18);
    y += 32;
  }

  ctx.fillStyle = '#a79d87';
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillText('World Bank PPP factors. Rates bundled with the page.', 72, height - 46);
  ctx.textAlign = 'right';
  ctx.fillText('All rights reserved PurchasePowerParity 2027', width - 72, height - 46);
  ctx.textAlign = 'left';

  canvas.toBlob((blob) => {
    if (!blob) return;
    showPreview(blob, root);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'image/png');
}

// Show the card that was just saved, so nobody has to open their downloads to
// find out what they got.
function showPreview(blob, root) {
  const host = (root || document).querySelector('[data-card-preview]');
  if (!host) return;
  const previous = host.querySelector('img');
  if (previous) URL.revokeObjectURL(previous.src);
  const url = URL.createObjectURL(blob);
  host.innerHTML = '';
  const img = document.createElement('img');
  img.src = url;
  img.alt = 'The card that was just saved to your downloads';
  const caption = document.createElement('p');
  caption.textContent = 'Saved to your downloads. The card carries the numbers and the source line, nothing else.';
  host.append(img, caption);
  host.hidden = false;
}

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

main();
