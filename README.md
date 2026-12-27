# ParityPower

## Overview

ParityPower shows two answers for the same amount of money. The first is what an exchange rate converts it into. The second is what you would need to buy an equivalent basket in the other country. Both are in the destination currency, so you can see the gap without comparing unlike numbers.

**Start with an amount.** Pick where it was earned or spent and where you want to compare it. The calculator shows the market conversion, the purchasing-power equivalent, the underlying rates and the year behind each price factor.

**Start with a decision.** Compare two job offers, find the salary that would preserve your buying power after a move, rank countries against your current salary, or see how the answer changes when you give groceries or housing more weight.

**Start with a question.** Explore the map, look up a country, carry an amount from one year to another, or work through an example in the Learn section.

The app is plain HTML, CSS and JavaScript. There is no build step to run it, no application backend and no account. It ships with its own data; the calculator can also refresh public exchange rates in the browser.

---

## Problem

A currency converter answers a useful question: how much local currency do I get for this amount? It cannot answer what that money buys. A salary converted at the bank rate may look small next to another offer even when the two salaries pay for roughly the same living standard.

One country-wide price figure has limits of its own. A household that spends more on rent and another that spends more on groceries may find the same place differently priced. Comparing prices between countries is also a different exercise from comparing the same country's prices across years. Using one number for all of these questions hides the assumptions that change the answer.

---

## Solution

**Put the two answers side by side.** The calculator uses an exchange rate for the conversion and World Bank purchasing-power factors for the equivalent basket. The result shows both, with the data basis and the year where you can see them.

**Compare like with like.** The offer tool converts both salaries to the same buying-power basis, then shows what pay would put them level. The map uses the United States as 100. The personal basket uses prices by household spending category and compares the result with the national household figure from the same benchmark.

**Use a different measure for time.** The inflation tool compares annual consumer price indexes within one country. Missing years are not estimated by the app. The chart distinguishes reconstructed history from measured observations.

---

## Screenshots

These are captures from the running repository build, using its bundled exchange-rate snapshot. Numbers can differ when the calculator refreshes its rates.

### Converting and exploring

<p align="center">
  <img src="docs/screenshots/calculator.png" alt="ParityPower calculator converting 1,000 US dollars to 92,890 rupees at the market rate and 19,839 rupees at purchasing power" width="820">
  <br>
  <sub>The calculator gives two rupee figures for the same $1,000. One is the market conversion, the other buys the equivalent basket in India.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/map.png" alt="World price map with India selected and its price level, factor and market rate visible" width="820">
  <br>
  <sub>The price map sets the United States at 100. Selecting India shows 21 out of 100 alongside the data used for the comparison.</sub>
</p>

### Comparing salaries and spending

<p align="center">
  <img src="docs/screenshots/offers.png" alt="Offer comparison for New Delhi and Washington, D.C., showing the buying-power winner and a salary threshold" width="820">
  <br>
  <sub>The offer decoder shows which offer buys more, puts both on one ruler and gives the salary that would make them equal. The city selects the country; the prices are national.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/basket.png" alt="Ten spending sliders with India's default personal basket at 30 out of 100 compared with 26 for the national household basket" width="820">
  <br>
  <sub>The personal basket lets you change ten household spending weights. Both bars use 2021 benchmark data, so a change in weights is not a change of year.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/reverse.png" alt="Reverse salary lookup showing comparable salaries and buying-power multiples in a country table" width="820">
  <br>
  <sub>Reverse lookup takes one salary and ranks destinations. Each row separates the salary you would need there from how far your present salary would go at the market rate.</sub>
</p>

### Comparing years and learning the idea

<p align="center">
  <img src="docs/screenshots/inflation.png" alt="India inflation comparison from 1953 to 2025 with a dashed historical line and a solid measured line" width="820">
  <br>
  <sub>The inflation tool carries ₹1,000 in India from 1953 to its 2025 equivalent. The dashed line marks reconstructed observations; the solid line marks measured ones.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/learn.png" alt="Interactive beginner lesson pricing the same basket in rupees and US dollars" width="820">
  <br>
  <sub>The first lesson lets you price the same basket twice before it explains why the implied rate differs from the exchange rate.</sub>
</p>

---

## Features

| Area                                             | What it does                                                                                                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[PPP calculator](index.html)**                 | Compares two countries using a selected PPP year, shows both values in the destination currency and labels any factor-year or basis fallback. Inputs can be shared as a URL. |
| **[Currency converter](index.html#converter)**   | Converts at exchange rates without a PPP adjustment. Shows a short daily history when available for the selected pair.                                                       |
| **[Price map](map.html)**                        | Shades country outlines on a US = 100 scale, marks capitals and shows the selected country's factor, rate, source and historical rate comparison.                            |
| **[Country pages](country/index.html)**          | A generated reference index of 199 economies, each with a price level and nearby entries in the price ranking.                                                               |
| **[Salary equivalent and offers](compare.html)** | Finds the salary that would preserve buying power, or compares two offers and shows their break-even salary. Either comparison can be saved as a local PNG.                  |
| **[Personal basket](compare.html)**              | Reweights ten household categories from the World Bank ICP 2021 benchmark, covering 166 economies in this release.                                                           |
| **[Reverse lookup](reverse.html)**               | Sorts or filters destinations by price level and shows the salary required in the destination currency.                                                                      |
| **[Inflation calculator](inflation.html)**       | Uses annual consumer prices to carry an amount between available years in one country, with named sources and differentiated historical estimates.                           |
| **[Learn](learn/index.html)**                    | Interactive lessons, a ten-question quiz with explanations and a glossary.                                                                                                   |

---

## How it works

### Comparing the same basket in two countries

A PPP factor is measured in local currency units per international dollar. Divide the original amount, in the origin country's currency, by its factor. Then multiply by the destination factor. A market conversion instead multiplies the amount by the exchange rate, expressed as destination currency per unit of origin currency.

```text
same basket in destination currency = amount ÷ origin PPP factor × destination PPP factor
market conversion                   = amount × destination currency per origin currency
origin price level (destination=1)  = origin PPP factor ÷ destination PPP factor × market rate
```

The first two results are amounts. The third is a price ratio. A price level of 0.21 is about 21% of the reference country's price level; it is not a 21% discount on each item. The map fixes its reference at the United States. The calculator's comparison follows the countries selected.

### Comparing pay or changing the basket

The salary tool prices the same buying power at the destination's prices. The offer tool divides each salary by its own country's factor so both amounts can be compared in international dollars. It prices the other offer's buying power in the winning offer's currency to calculate the break-even threshold.

For the personal basket, the sliders determine the relative weight of category-specific factors. A zero-weight category contributes nothing. A category with no price is left out rather than estimated. The result is compared with the published household factor, using one 2021 exchange-rate denominator for both.

### Comparing years instead of countries

The inflation tool multiplies the amount by the end-year CPI divided by the start-year CPI. A 2010 base of 100 is a scale for the index, not a currency. The ratio works without converting either year to a foreign currency. A price index describes a basket, not the past or future value of an individual product.

---

## Run it

### 1. Get the folder

Unzip the release and open a terminal in the folder containing `index.html` and `data/`. If you already have the repository checked out at the revision containing these files, use that checkout instead.

### 2. Serve it on localhost

```bash
python3 -m http.server 8080
```

Open [http://localhost:8080/](http://localhost:8080/) in a current browser. Start the server in the project root. Do not double-click `index.html`: the app imports JavaScript modules and fetches JSON, which may fail on a `file://` origin. No package install or API key is needed to open the bundled site. Python is only used here as a static file server.

### 3. Run the calculation tests

With Node.js 22 (the version used to check this release):

```bash
npm test
```

This runs the built-in Node test runner on `tests/calc.test.mjs`, without downloading a test library. The tests cover the calculation core. The browser workflows and data checks are listed in the technical documentation.

---

## Structure

```text
index.html                         calculator, converter and rankings
map.html                           world price map
compare.html                       salary, offers and personal basket
reverse.html                       salary ranked against destinations
inflation.html                     annual CPI conversion and chart
tools.html                         entry point for the reference tools
country/                           generated economy pages and index
learn/                             lessons, glossary and quiz
assets/css/                        page styles, layout and local font definitions
assets/fonts/ and assets/img/      local typefaces and images
assets/js/calc.js                  shared calculation and number formatting
assets/js/fx.js                    exchange rates, cache and daily history
assets/js/                         page controllers and teaching widgets
data/                              bundled PPP, FX, CPI, map and basket data
scripts/                           data and country-page generators
tests/                             calculation tests
```

---

## Privacy

The calculations, inputs and image export stay in the browser. No sign-in or analytics code is required for these workflows. The calculator requests public rates and currency-pair history from rate providers; it does not send salary or spending amounts with those requests. Amounts on the main calculator are written to its URL, so check the link before sharing it. The browser stores rate data locally to reduce repeat requests and keeps the quiz's best score on the device.

---

## Limits

- **National prices are not a household budget.** No tool here computes taxes, take-home pay, a city-specific rent, visa costs, employer benefits or bank fees. The personal basket gives a different weighting of the prices the dataset contains; it does not add local prices.
- **The tools use different time bases on purpose.** The bundled PPP factors cover 2015 to 2025, the bundled ECB fixing is from 2026 and the basket uses the ICP 2021 benchmark. The main calculator can refresh exchange rates; the map and generated country pages use their bundled sources. Small differences between surfaces are possible.
- **Not every economy has a usable figure.** Coverage depends on the tool, the year and whether the currency units are comparable. An unshaded country or a missing result should not be read as zero.
- **Historical indexes are uneven.** The start and end years depend on the country. An estimated or reconstructed observation is not the same as a measured one. The app does not fill missing years.
- **Dates and rates are data, not guarantees.** The market figure is a reference conversion, not a quote from a bank. A bundled rate can be older when the network is unavailable.
