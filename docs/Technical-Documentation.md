# Technical Documentation

Engineering notes for maintaining ParityPower. This document describes which files own each result, how to read the data and numbers, and what to check after changing either. Start with the [README](../README.md) if you only want to run the site.

---

## 1. What the system is, and the constraint that shaped it

ParityPower separates exchange-rate conversion, cross-country buying power and same-country inflation. The salary and basket tools use purchasing power parity (PPP); inflation uses a ratio of consumer price indexes (CPI). These measures are not interchangeable.

**The runtime is a folder of static files.** A browser loads HTML, styles, fonts, JavaScript modules and JSON. There is no application server, database, login, server-side rendering or API key to configure. A static file server is sufficient; fetching JSON and loading ES modules are the reasons to serve over HTTP instead of opening the files from disk. The scripts in `scripts/` prepare data and country pages separately. They are not required for visitors or for local use of the bundled release.

The calculator can refresh public exchange rates. Most tools use bundled data. Selecting a PPP observation year does not fetch a historical exchange rate.

---

## 2. Architecture

### 2.1 Pages and ownership

| Entry point | Controller | Inputs and responsibility |
| --- | --- | --- |
| `index.html` | `assets/js/app.js` | Bundled PPP, `fx.js` rates, calculator, currency converter, short exchange-rate chart, price extremes, shareable URL state |
| `map.html` | `assets/js/map.js` | Bundled PPP, rates and Natural Earth shapes; country picker, SVG shading, readout and annual two-rate chart |
| `compare.html` | `assets/js/compare.js` | Bundled PPP, FX, capitals and basket prices; three separate tools, comparison rulers, local PNG export for salary and offers |
| `reverse.html` | `assets/js/reverse.js` | Bundled PPP and FX; one salary projected into all suitable destination currencies |
| `inflation.html` | `assets/js/inflation.js` | Bundled CPI and economy metadata; year controls, same-country CPI ratio, provenance and log-scale chart |
| `country/index.html`, `country/<iso2>.html` | `scripts/build-countries.mjs` generates HTML; `assets/js/country.js` handles the switcher | Bundled PPP, FX and capital data at generation time; `countries.json` supplies the browser switcher |
| `tools.html` | No calculation controller | Links to the calculator and reference tools |
| `learn/*.html` | `learn.js`, `learn-lab.js`, `quiz.js`, depending on the page | Guided interactions, examples using bundled data, answer checks and a local quiz |

`assets/js/calc.js` contains the shared calculation and format helpers. It does not know about the DOM, URL, storage or network, so the same file can be imported in a browser and by Node's test runner. `assets/js/fx.js` owns the live rate network path and rate cache. It should not contain PPP decisions. Most pages have their own controller because their input and output shapes differ; neither the map nor the basket has to load the calculator just to get its state.

### 2.2 Data flow

```text
World Bank WDI + country metadata + public FX feeds
    build-data.mjs -> ppp.json and fx.json
Natural Earth geography
    build-world.py -> world.json
ppp.json + fx.json + world.json
    build-countries.mjs -> country/*.html and countries.json
World Bank ICP 2021 category CSV + ppp.json
    build-basket.mjs -> basket.json
long-run CPI source records + ppp.json economy names
    build-inflation.mjs -> inflation.json

static server -> HTML + CSS + JS modules + bundled JSON -> calculation -> DOM/SVG
public FX feeds -> fx.js rate table and localStorage -> calculator/converter
comparison state -> browser canvas -> PNG Blob -> local download and preview attempt
```

Refreshing `ppp.json` or `fx.json` does not update existing country HTML. Run the country generator after refreshing its inputs.

### 2.3 Shared identifiers and display

PPP records carry an ISO-3 `code` for joining to source exports and calculator URL state. The map, city lookup, country URLs and reference switcher use ISO-2. The currency is a separate field: economy identity is not a currency code and several economies share a currency. Keep those identifiers apart when adding a new data source or selector.

Money is kept as a number until display. `formatMoney()` selects `en-IN` grouping for INR, NPR, PKR, BDT, LKR and MMK and uses `en-US` for the other codes in this release. Currency display precision is reduced for large values; unit tests use the raw numbers or explicit tolerances. Do not compare values by parsing the formatted result. The map's `21 / 100` and the calculator's `468%` for the opposite comparison are differently oriented ratios, not conflicting data.

### 2.4 Screens captured from the checked build

These captures use the running site with external rates blocked and reduced motion selected, so the numbers come from the bundled snapshot.

| Capture | Reproduce it |
| --- | --- |
| [Calculator](screenshots/calculator.png) | Open `index.html?a=1000&from=USA&to=IND` and let the calculator load. The release snapshot gives ₹92,890 at market and ₹19,839 at PPP. |
| [Map](screenshots/map.png) | Open `map.html`, select India, and scroll to the map and readout. The snapshot shows India at 21 out of 100 and names the rate source. |
| [Offer comparison](screenshots/offers.png) | Open the second block on `compare.html`. New Delhi at ₹18,00,000 vs Washington, D.C. at $95,000 gives offer B as the winner and about $90,731 as break-even. |
| [Personal basket](screenshots/basket.png) | Open the third block on `compare.html` with India selected and the sliders at their defaults. The ruler shows 30 versus 26 on the US = 100 scale. |
| [Reverse lookup](screenshots/reverse.png) | Open `reverse.html`, leave the salary at ₹12,00,000 and the sort at cheapest first. The result and the first rows appear together. |
| [Inflation](screenshots/inflation.png) | Open `inflation.html`, select India, enter 1,000 and choose 1953 and 2025. The result is about ₹81,189 and the chart labels reconstructed and measured runs. |
| [Learning lab](screenshots/learn.png) | Open `learn/what-is-ppp.html`; the initial ₹2,400 and $42 inputs imply ₹57.14 per US dollar for that illustrative basket. |

<p align="center">
  <img src="screenshots/calculator.png" alt="Calculator with a dollar amount compared in rupees at market and purchasing power" width="820">
  <br>
  <sub>The calculator's two amount outputs share a currency, not a conversion rule.</sub>
</p>

---

## 3. The calculations

### 3.1 The calculator and the units

Use `A` for the origin, `B` for the destination and `f` for a PPP factor. `fA` has units of A-currency per international dollar; `fB` has units of B-currency per international dollar. `r` has units of B-currency per A-currency. `x` must already be in A-currency when it reaches `analyse()`.

```text
international dollars = x / fA
PPP equivalent in B   = (x / fA) * fB
market value in B     = x * r
PPP-to-market ratio   = PPP equivalent / market value
price level of A      = (fA / fB) * r       # relative to B, with B = 1
price level of B      = 1 / price level of A
PPP gap, %            = (PPP-to-market ratio - 1) * 100
```

The PPP-to-market ratio is the reciprocal of the **origin** price level, not the price level itself. The calculator prints the per-unit rates in the opposite direction from the multiplier passed to `analyse()`: it displays A-currency units per one B-currency unit (`fA / fB` and `1 / r`). Keep that orientation explicit when changing the fields or chart labels. If the user enters a different currency for the original amount, `app.js` first converts it into the selected origin's currency using the market-rate table and notes the conversion.

For the screenshot, `x = 1000 USD`, `fA = 1`, `fB = 19.838916 INR/Int$`, and `r = 92.89 INR/USD`. Market gives ₹92,890. The equivalent basket costs ₹19,838.916 before display rounding, and the PPP result is about 21.36% of market. Reverse the country order and the price relationship inverts. Neither number measures a particular store price.

### 3.2 Selecting a factor and refusing incomparable units

`build-data.mjs` selects the private-consumption observation if both indicators are present for the same country and year, or the GDP observation otherwise, and records `pc` or `gdp`. `resolveFactor()` makes a second decision when a page wants a year: requested year's positive observation first (private consumption preferred), then the latest eligible private-consumption observation at or before it, then another positive candidate in that period. If the request predates the record, the earliest year is used as the initial fallback. The method returns the actual year and basis along with the number. Do not assume a fallback is nearest by year regardless of basis.

`app.js` has a separate currency sanity check. It first requires a market rate. Dividing the selected factor by currency units per USD must give a level **above 0.05 and below 5**. When a suitable official rate is available, it also requires the current rate divided by that official rate to be between 0.4 and 2.5, inclusive. The lookup prefers the latest official observation at or before the factor year and can use the earliest available one if necessary. These are heuristics designed to catch mismatched or redenominated units and exchange-rate regimes that distort the display. They are not tests of a country's economic conditions. A refusal is an intentional result; changing the cutoffs merely to make a row appear can make the displayed amount worse than no number.

### 3.3 Three comparison tools, three questions

**Salary equivalent.** `compare.js` computes `salary_A / fA * fB` for the pay needed in the destination to preserve the original basket. The market baseline is `salary_A * rate_B / rate_A`, where both reference rates are currency units per USD. The ruler puts the two results in B-currency on one scale. The destination salary is not a prediction of what an employer will pay.

**Two offers.** The offered amounts use their respective country currencies. Compute `offerA / fA` and `offerB / fB`, then compare the two results. The ruler expresses both in offer A's currency. If B wins, A's buying power times `fB` is the B-currency amount where the offers break even. If A wins, B's buying power times `fA` is A's threshold. The city menu is populated with Natural Earth capitals matched to economies that can be compared. Changing city changes the national dataset selection; there is no city-level factor to blend in. The implementation uses `>=` for B when the buying powers are exactly equal, so the current verdict can name B with a zero margin on a tie.

**Personal basket.** Each slider supplies a relative weight between 0 and 50 for one of ten expenditure headings. They need not total 100. For positive category factors `p_i`, compute `sum(w_i * p_i) / sum(w_i)` over the available headings. Disabled, missing-price headings do not contribute to either sum. Zero-weight headings contribute nothing. If no positive weight is left, the implementation falls back to the bundled national factor; it does not estimate prices for missing headings. The personal price level is `100 * personal_factor / rate_2021`; the national level is `100 * national_factor / rate_2021`. The verdict uses the ratio of the two unrounded factors, not the rounded ruler labels.

The basket is a weighted view of published categories, not an official PPP index. India defaults: about 21.92 INR per international dollar versus 19.47 nationally. The 13% verdict compares these factors; the rounded bars, 30 and 26, use the US = 100 scale.

<p align="center">
  <img src="screenshots/basket.png" alt="Personal basket sliders and the two same-year price level bars" width="820">
  <br>
  <sub>The two price levels share one exchange-rate denominator. The percentage statement compares the unrounded factors.</sub>
</p>

### 3.4 Reverse lookup, map and generated country pages

Reverse lookup computes `salary / home_factor` once. For each eligible destination it multiplies by the destination factor to get “you would need”. It also converts at the cross rate and divides by that destination amount to get the buying-power multiple. A multiple of 1.5 means the converted amount buys 1.5 times as much as at home under these assumptions. Search filters the built rows by name, and the sort offers cheapest, dearest or alphabetical. “Cheapest” sorts national price levels, not job availability or likely pay.

The map and country reference use `100 * PPP factor / currency_units_per_USD` for national level. The map colors SVG country outlines along this scale, marks capital points and gives an accessible country selector. Missing or out-of-range levels remain unshaded. Country records and cartographic shapes are separate lists; some selectable economies lack a Natural Earth shape at this resolution. Country detail pages list adjacent entries in the price ranking, not geographically neighboring countries. The page generator embeds results in HTML and writes a compact `[ISO2, name, roundedLevel]` list for the switcher.

The map compares annual PPP factors with World Bank official rates in its chart. The current readout can instead show a bundled ECB rate. Neither line is the converter's daily history.

### 3.5 Inflation over time

For one country, `CPI(t)` is a positive annual-average index on the 2010 = 100 base. The conversion is `old_amount * CPI(end) / CPI(start)`. Cumulative percentage change is `100 * (ratio - 1)` and the average compounded annual change is `100 * (ratio ** (1 / years) - 1)` for a positive span. It is a compounded summary of the endpoints, not an average of each year's reported inflation. The same year returns the same amount. Reversed endpoints and nonpositive amounts are rejected.

`inflation.js` only puts observed years in the selectors. The graph uses calendar years on the x-axis and `log10(index)` on the y-axis, with line runs split when a calendar year is absent or the estimate flag changes. Reconstructed runs are dashed, measured runs solid, and the source line lists consecutive spans for both source and estimate status. A one-point run has no line segment. Do not fill gaps or use the spacing between points as a measure of certainty. An early observation can be useful without being comparable to a monthly modern survey.

<p align="center">
  <img src="screenshots/inflation.png" alt="Inflation chart separating reconstructed and measured India observations" width="820">
  <br>
  <sub>The conversion uses CPI at the two endpoints. The log-scale chart adds context without changing the arithmetic.</sub>
</p>

---

## 4. Data files and source boundaries

### 4.1 Bundled schemas and release coverage

| Artifact | Shape | What this release carries |
| --- | --- | --- |
| `ppp.json` | `generatedAt`, `source`, `years`, `coverage`, `defaultYear`, `countries`. Each economy holds `code`, `iso2`, `name`, `currency`, plus `factor`, `basis` and `official` maps keyed by year. | 2015–2025, 205 economy records across those years, 193 factors for the default year 2025. |
| `fx.json` | `generatedAt`, `ecb`, `wide`; each feed has `base`, `date`, rate table and source fields. Rates are units per USD. | ECB fixing 24 December 2026, 30 rate entries; wide snapshot has 166 entries. Counts overlap, so do not add them. |
| `world.json` | `source`, `projection`, `countries[{iso,name,d}]`, `capitals[{iso,city,x,y}]`. `d` is simplified SVG path data. | 174 shapes, 195 capital points. Those counts are not the number of shaded shapes or selectable economies. |
| `countries.json` | Array of `[ISO2, name, roundedLevel]`, ordered by level in the generator. | 199 entries, matching individual country pages, plus a separate HTML index. |
| `basket.json` | `meta`, `categories[{key,code,label}]`, `countries[{iso,name,currency,ppp,national,nationalYear,rate,categories}]`. | 2021 benchmark; 166 economy records. Each has 10 positive heading values and a `nationalYear` of 2021 in this release. |
| `inflation.json` | `meta.sources`, `meta.estimates`, licence and source labels; `countries[{iso,name,from,to,pts}]`. Each point is `[year,index,sourceIndex,estimateIndex]`. | 193 economies, 11,560 annual observations. Earliest recorded year is 1661, in the UK series; the latest year present is 2025. Coverage varies by economy. |

Keep `factor` and `basis` keyed identically. `factor` is local currency per international dollar; `official` is local currency per US dollar. Preserve the CPI legend indexes when repacking that dataset.

### 4.2 Exchange-rate source and guard by surface

| Surface | Rate priority | Eligibility guard |
| --- | --- | --- |
| Calculator and its price extremes | `fx.js`: unexpired browser cache or refreshed ECB table; use the wide feed to fill missing codes as needed. If the primary request fails, load bundled ECB and wide tables. | Calculator checks factors, supported currency conversions, the 5% to 500% implied-level bounds and the official-rate scale check in §3.2. The price-extremes list uses the same country sanity check. |
| Market-only converter | Current `fx.js` table, with source labels, and Frankfurter history when the pair is supported. | No PPP filter. An absent cross rate leaves no result. A short history with fewer than two points leaves no chart. |
| Map | Bundled ECB rate for the currency, then an official World Bank rate looked up against the factor year. | Valid level is 10–200 inclusive. Unusable or missing records are kept for selection where possible, without a colored level. |
| Compare and reverse lookup | Bundled wide and ECB tables merged, ECB wins on overlap; otherwise the official observation for the factor year if it exists. | Compare requires positive factor and rate; reverse also requires 10–200 inclusive. |
| Generated country pages | Bundled wide and ECB merged with ECB winning; otherwise use the official lookup at or before the factor year, with an earliest-observation fallback. | Valid level is 10–200 inclusive. Filtering happens at generation time. |
| Personal basket | The exchange-rate denominator stored for the benchmark in `basket.json`. | Generator needs a positive national factor and rate, and at least four usable headings. |

Different vintages and fallback rules can yield different levels for one country. If standardizing them, choose a common policy and change the source labels as well as the arithmetic.

### 4.3 Rate refresh, cache and browser URL

`fx.js` normalizes tables to currency units per USD. A rate from base to quote is `perUsd[quote] / perUsd[base]`; division order matters even when both codes are backed by the same provider. `loadRates()` tries a fresh-enough cache first. Without that cache it tries the primary feed. On failure it reads the local snapshot; `ensureCurrencies()` may still try to supplement missing codes. A wide-feed response fills gaps and does not overwrite an admitted ECB value. The code uses an 8-second fetch timeout for these JSON requests. Short daily history is requested separately with a 7-second timeout, scoped to the currency pair and date window; the chart disappears when no suitable series is returned.

The `parity.fx.v2` local storage entry has a 12-hour TTL. It holds rate payloads and a timestamp, not salary amounts. A storage exception is nonfatal: use the data in the current page and try again on a later visit. Do not promise that a cached value is live to the second; the primary tables are reference fixings, and the source/date label is part of interpreting a result. At the shared rate-table level the main displayed date is the primary fixing date; an individual wide-feed rate need not share that date.

`app.js` reads and replaces calculator query parameters using `URLSearchParams` and `history.replaceState()`:

| Key | Meaning |
| --- | --- |
| `a`, `from`, `to` | PPP amount, origin ISO-3, destination ISO-3 |
| `cur` | Optional amount currency, used when it differs from the origin economy currency |
| `y` | Optional PPP year, omitted for the default |
| `fa`, `ff`, `ft` | Converter amount and source and destination currencies |

A shared link preserves inputs, not a frozen result. It exposes the amounts in plain text to its recipient.

---

## 5. Regeneration and attribution

### 5.1 Source inventory

| Data | Source and terms tracked by the project |
| --- | --- |
| Private-consumption PPP, GDP PPP and official rates | World Bank WDI indicators [`PA.NUS.PRVT.PP`](https://data.worldbank.org/indicator/PA.NUS.PRVT.PP), [`PA.NUS.PPP`](https://data.worldbank.org/indicator/PA.NUS.PPP), [`PA.NUS.FCRF`](https://data.worldbank.org/indicator/PA.NUS.FCRF); the bundled data identifies CC BY 4.0. |
| Daily FX | ECB reference-rate reuse via [Frankfurter](https://frankfurter.dev/) plus the free [ExchangeRate-API](https://www.exchangerate-api.com/) coverage. Preserve source/attribution fields from the generated snapshot. |
| Economy names and currencies | [world-countries](https://github.com/mledoze/countries), fetched in the data generator from its pinned jsDelivr package path. Keep its ODbL notice with reused metadata. |
| Country outlines and capitals | [Natural Earth](https://www.naturalearthdata.com/) admin-0 countries and populated places, 1:110m, public domain. No map tiles or runtime map API. |
| Category-specific PPP | World Bank [ICP 2021 DataBank](https://databank.worldbank.org/source/icp-2021/), PPP in local currency per international dollar by expenditure heading; CC BY 4.0 as recorded in `basket.json`. |
| Long-run CPI | [BIS long series on consumer prices](https://www.bis.org/statistics/cp.htm) (cite BIS), World Bank [WDI `FP.CPI.TOTL`](https://data.worldbank.org/indicator/FP.CPI.TOTL) (CC BY 4.0) and the [Jordà-Schularick-Taylor Macrohistory Database](https://www.macrohistory.net/database/) (CC BY-NC-SA 4.0 in this build). |
| Typefaces | Self-hosted Fraunces, Inter, Instrument Sans and IBM Plex Mono. The existing source inventory lists the SIL Open Font License 1.1 for those faces. |

The shipped `inflation.json` metadata labels the derived file **CC BY-NC-SA 4.0**, because it contains JST records, and asks for source attribution. Retain that notice if redistributing the file. The generator's `INCLUDE_JST` switch allows regeneration without that source; switching it off requires re-running the generator with an upstream file, checking the changed coverage and reviewing the terms of the remaining upstream datasets. The published dataset terms do not grant a licence to the site's code, copy or photographs. The project footer states that code/copy rights are reserved; do not infer a general open-source grant from an accessible repository.

### 5.2 Refresh a working copy from the repository root

Use Node.js 22 for the commands below; `build-data.mjs` uses a modern Node `import.meta.dirname` and native `fetch()`. Use Python 3.8 or later for the map script, which uses `math.dist()`. These are maintenance tools, not runtime dependencies. The raw basket CSV and long-run source JSON named below are not shipped in this release.

```bash
node scripts/build-data.mjs --years 2015:2025
python3 scripts/build-world.py
node scripts/build-countries.mjs
node scripts/build-basket.mjs path/to/icp-ppp-categories-2021.csv
node scripts/build-inflation.mjs path/to/longrun-prices.json
npm test
```

`build-data.mjs` refreshes WDI, metadata and both FX snapshots. The default range is 2015–2025 and does not advance itself; pass a new range explicitly. Reruns can differ if providers revise observations. Compare coverage and dates before and after.

`build-world.py` downloads two Natural Earth GeoJSON files. The equirectangular frame is 1000 × 420, spanning longitudes from -180 to 180 and clipping latitude to the range -58 to 84. It simplifies rings after projecting, discards very small or underspecified rings and uses exterior rings. It then keeps one capital per ISO-2 record, preferring a primary over an alternate capital and larger population within that ranking. Regenerate country HTML after geometry/capital data changes if the capital labels should follow it there too.

The country generator writes its accepted set but does not remove stale HTML automatically. If coverage shrinks, compare files with the new index before removing superseded pages. Check links at both ends of the ranking.

### 5.3 Refresh the household basket input

In ICP 2021 DataBank, select the 2021 time slice and the classification **Purchasing power parity (PPP) (US$ = 1)** (`PPPGlob`). Do not use the expenditure classifications: a local spending amount is not a PPP factor. Select the expenditure headings, apply the selections and use the CSV export with code-and-label fields so the generator has `Series Code` and `Country Code`. The release working export included 11 selected series; the parser takes the ten listed below and gets the national comparison from `ppp.json`. Inspect the exported columns and classification before running the script.

| Heading | CSV code | Runtime key |
| --- | --- | --- |
| Rent, water, electricity, gas | `9060000` | `housing` |
| Groceries | `1101000` | `food` |
| Transport | `1107000` | `transport` |
| Eating out and hotels | `1111000` | `eating` |
| Clothing and footwear | `1103000` | `clothing` |
| Health | `9080000` | `health` |
| Recreation and culture | `9110000` | `recreation` |
| Education | `9120000` | `education` |
| Communication | `1108000` | `communication` |
| Everything else | `9140000` | `misc` |

Blank, `..`, invalid and nonpositive values are not category observations. The generator joins the country code to the PPP dataset, rounds accepted category factors to four decimals and collects national and official-rate references. Its fallback can pick an older `nationalYear` if 2021 is absent, or the earliest factor year if no year at or before 2021 exists. It can also pick the official observation for the fallback year if there is none for 2021. The generator reads the consolidated factor rather than checking its basis, so verify both `nationalYear` and `basis` when regenerating if you want to make a same-year private-consumption claim. All shipped national records use 2021; check the current join rather than assuming future exports will behave that way. At runtime there is no visible control to change the benchmark year.

### 5.4 Refresh the inflation input

The input JSON has a `records` array. The script consumes `indicator: "cpi_index"` entries carrying an ISO-3 code, `year`, positive numeric `value`, `source` and `estimate`. It uses the existing PPP metadata for display names and codes, with explicit mappings for a few extra economies. Rows for GDP/PPP and invalid values do not enter the bundled CPI. If two providers cover the same country-year, reconcile source priority in the upstream compilation; the packer, when given duplicates, keeps the last row placed in its per-year map. It does not resolve overlapping series statistically.

Reconstruction flags, missing observations and source boundaries need attention during refresh. The packer sorts observations, omits gaps and stores compact provenance indexes. The drawing path separates gaps and reconstruction changes in the browser. Test a long-run example (UK), a later-starting example (India) and an economy with gaps. Compare the source line with the source record as well as checking the final monetary output. Keep the non-commercial licence indicator aligned with the actual file contents.

---

## 6. Browser behavior, accessibility and privacy

### 6.1 Interaction and visual output

The picker supports keyboard input, and results use text as well as color and bars. The map selector works without pointing at a shape. Compare, inflation, map and reverse results use live regions. Verify that settled displays remain visible with reduced motion selected.

The salary and offer tools generate a 1200 × 630 PNG via Canvas. The routine waits for known fonts when possible, wraps figure text, serializes the canvas with `toBlob()`, downloads from a local object URL and schedules revocation. It also attempts an inline preview from a separate object URL. The current compare page image policy does not allow the `blob:` preview URL, so the inline preview can be blocked even when the PNG download succeeds. The download and the preview are separate. An off-screen canvas is a rendering surface here, not a remote service. No image is uploaded by this workflow.

`learn-lab.js` connects `data-lab` widgets to bundled data; `learn.js` handles inline checks and `quiz.js` runs the quiz and stores its best score in local storage. The first lesson's ₹57.14 comes from the example prices, not official PPP.

### 6.2 Security and storage

The pages declare a content security policy using a meta tag. Runtime scripts, styles and fonts are served locally. The calculator gives its inline JSON-LD block a specific script hash; editing that block and keeping it inline calls for updating the declared hash as part of that change. The permitted cross-origin network destinations are the two rate feeds. The tools read bundled country and world files from the same origin. Build-time downloads, including country metadata and geography, do not become browser requests in the finished release.

There is no user account or server-side store. Rate requests carry currency/date parameters, not salary or spending amounts. Calculator values can still be exposed in URLs or exported images. The app has no service worker: bundled data can be served locally without the FX feeds, but a cold visit to an unreachable site is not supported.

---

## 7. Testing

### 7.1 Automated calculation tests

From the repository root, run `npm test` (equivalent to `node --test tests/*.test.mjs`). The release has six tests, checked with Node 22. They exercise India-to-US math, the reverse direction, same-country arithmetic, unusable inputs, year/basis fallback and formatting, including Indian grouping. They test pure math: the calculator UI separately rejects choosing the same country on both sides, even though the pure routine accepts a 1:1 result.

Test API fallback, UI behavior, download, provenance and layout separately.

### 7.2 Browser and data smoke checks after changes

| Check | Expected result or diagnostic |
| --- | --- |
| Serve locally and open each main page, a country detail, the country index, Learn and the quiz. | No missing local scripts, fonts or JSON. A static hosting path should work as long as the relative links remain intact. |
| Open `index.html?a=1000&from=USA&to=IND` with public FX requests unavailable. | The calculator loads from the local snapshot; ₹92,890 market and ₹19,839 PPP for this release. The live market figure need not match this after a refresh. |
| Switch calculator year and choose a country whose requested year is missing. | Returned factor year and basis are stated, not made to look requested. A missing rate or unusable currency scale leaves a message rather than a number. |
| Open the map and the India country page; compare rate-source labels and levels. | Under the snapshot India is near 21 out of 100. A country outside ECB coverage may show a different rate across pages because their rules differ. |
| Change both offers, then try equal buying power, and save an image. | Numbers and threshold update from the active inputs. Inspect both the downloaded PNG and the optional inline preview. |
| Zero one basket slider, then all; test a deliberately incomplete local record separately and restore the file. | A zeroed heading and a missing price mean different things. No remaining positive weight falls back to the national factor. Re-check controls when switching from an incomplete economy back to a complete one. |
| Filter and sort reverse lookup, then clear the amount. | Search narrows the computed table, sort order changes, and a nonpositive amount clears the result and rows. |
| Compare India 1953 to 2025, then one year to itself, then an earlier end year. | Snapshot gives about ₹81,189 for ₹1,000 over the full span. Same year is unchanged. A backward range is rejected. |
| Repeat major workflows in a narrow viewport and with reduced motion. | Text stays available alongside charts; core page stays within its content width. Check the reverse table's own scroll area separately. |
| Verify data files after a refresh. | Confirm counts, recent dates, schema keys, `country/` links, some complete records and known gaps; confirm the CPI licence notice and estimate flags. |

When replacing screenshots, wait for visible results and check each caption against the screen. The captures in §2.4 use the bundled rates, not a later fetch.

---

## 8. Known limits and failure modes

- **A good comparison can still be a bad decision input.** The salary tools do not estimate city-specific housing, taxes, visa costs, family size, relocation costs, transaction fees or an employer's pay structure. A capital name is a selector for its national data. Use the result as one input to a budget, not as an offer or a moving recommendation.
- **Source dates describe different things.** The 2025 default references World Bank PPP observations, the primary FX date is a reference fixing, and the personal basket is an ICP 2021 benchmark. A headline level from another page is not the right denominator for the personal basket. Reuse the labelled 2021 household baseline if comparing weights.
- **Rate regimes and coverage can defeat a single number.** The calculator guards for large scale clashes, but not every surface uses the same checks. Neither a data absence nor rejection justifies replacing the number with zero. Unshaded map shapes, absent table rows and calculator error messages represent different points in the filtering path.
- **The basket's missing-heading path is real even though this release carries complete records.** The current renderer disables a missing heading and does not explicitly re-enable that input when switching to another economy. If shipping partial rows, test switching back to a complete record and fix that state before promising that the sliders recover. No category data should be guessed to avoid the issue.
- **Outside feeds can fail independently.** The local snapshots keep core results reproducible, but a missing live history series should leave no chart. A cache hit or a bundled date is not a trading quote. Older PPP factors can be paired with a newer market rate, so the result should not be described as a historical exchange-rate calculation.
- **Consumer prices are not investment returns.** The CPI ratio compares annual averages for a broad index. It does not track an individual product, account for monthly timing or promise that a historical currency amount can be transacted today. Reconstructed series have different evidentiary weight, and missing years remain missing.

See the [README](../README.md#run-it) for the minimal local run instructions and [screenshots](../README.md#screenshots) for the user-facing walkthrough.
