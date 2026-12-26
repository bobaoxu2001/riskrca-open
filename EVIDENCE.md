# What changed in the rejection share?

RiskRCA compares two windows of classified ads. Its metric is the percentage of ads in that sample with an observed rejection outcome. A rejection does not by itself establish misconduct, and the absence of a rejection does not establish compliance. All recommendations are for a human reviewer. The engine has no enforcement operation.

## Three reproducible examples

Counts are **observed rejections / classified ads**. All changes are in percentage points (pp).

| Case | Baseline | Current | Change | Mix | Within | 95% interval for change |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Traffic mix, synthetic | 900 / 10,000 | 1,600 / 10,000 | +7.00 | +8.00 | −1.00 | +6.09 to +7.91 |
| Rate drift, synthetic | 900 / 10,000 | 1,300 / 10,000 | +4.00 | 0.00 | +4.00 | +3.13 to +4.87 |
| France, public sample | 304 / 634 | 93 / 197 | −0.74 | unavailable | unavailable | −8.72 to +7.24 |

**Traffic mix.** Established advertisers went from 400/8,000 to 160/4,000. New advertisers went from 500/2,000 to 1,440/6,000. The rate fell by one point in both segments. The higher-rate segment grew from 20% to 60% of traffic. That shift lifted the aggregate from 9% to 16%. Holding the original weights fixed would give 8% in the second window.

**Rate drift.** Using the same baseline and unchanged weights, the second window has 640/8,000 and 660/2,000. The larger segment contributes 2.4 points, the smaller 1.6. A reviewer prioritizing aggregate impact starts with the larger segment, even though the smaller segment had the steeper rate increase.

**France sample.** The source is RiskRCA's frozen aggregate of the TikTok Commercial Content API under the matched Monday sampling plan `matched-monday-fr.v1`. The two windows are July 27 and August 3, 2026. The denominator excludes 8 of 642 and 3 of 200 selected ads whose classification was unknown. The numerator counts classified ads with a nonempty applicable rejection reason. The collection quota interrupted pagination. Even a low alert threshold cannot justify a market-wide estimate or a segment breakdown here.

The release artifact is `frontend/data/public-rca-copilot.json` at RiskRCA revision `acada3d9ce882f7d7f1e9c2837c56cfb810218d0`. The provenance test compares dates, counts, exclusions, coverage and limits with the original `evidence_registry` fields `metric.baseline`, `metric.current`, `metric.change` and `data_health.gate`. Only aggregate counts and dates are embedded in the browser engine. The engine performs no network requests.

## How the breakdown works

Let each segment's share of traffic be w and its rejection rate be r, both as fractions. Subscripts 0 and 1 identify the two windows. For each segment, the two contributions in pp are

```text
mix    = 100 × (w₁ − w₀) × (r₀ + r₁) / 2
within = 100 × (r₁ − r₀) × (w₀ + w₁) / 2
```

Their sum is exactly 100 × (w₁r₁ − w₀r₀). Summing over segments therefore recovers the observed overall change. This symmetric decomposition shares the interaction equally. Swapping windows reverses each contribution. The engine checks the identity to 1e−10 pp before displaying rounded values. It describes how the numbers add up. Explaining *why* the traffic or rates changed requires additional evidence.

## What the sliders mean

**Traffic mix.** The What if control interpolates each segment's weight between windows at the current segment rates. At zero, the estimated share is 80% × 4% + 20% × 24% = 8%. Halfway it is 12%, and the actual mix gives 16%. This is one path through the data. If the weights are unchanged, the control varies the segment rates at the common weights. The tab leaves all observed counts and the reported symmetric contributions intact. The [second site](https://riskrca-review.vercel.app/) calculates both paths independently.

**Unknown outcomes.** In France, keeping just the selected sample, the smallest possible change is 100 × (93/200 − 312/642) = −2.10 pp. The largest is 100 × (96/200 − 304/642) = +0.65 pp. Every one of the 9 × 4 possible count assignments lies in that range. It describes sensitivity to unclassified outcomes. The interval in the checks describes sampling variation among known outcomes. Neither analysis recovers the uncollected pages.

## When a reviewer gets an alert

1. Both windows need complete coverage for a segment breakdown. An unavailable contribution stays null.
2. The demo requires at least 100 classified ads per window, at least 10 rejected and 10 other outcomes per window, and at least 30 observations in each supplied segment in both windows. These are review heuristics.
3. A descriptive 95% interval for the aggregate difference must exclude zero. For ordinary totals the engine reproduces the archived independent-binomial Wald calculation with z = 1.959963984540054. If a window has fewer than 10 observations of either outcome it uses a Newcombe interval from Wilson limits and blocks alerts. These intervals assume independent observations. They cannot correct selection bias, incomplete pagination, repeated observations or clustering. They do not quantify uncertainty in the individual contributions.
4. The absolute change must reach the chosen threshold. The sandbox starts at 2 pp and accepts 0–10 pp. The earlier RiskRCA release used a fixed 5 pp threshold. Changing the sandbox setting leaves the archived result untouched.
5. The contributions must reconcile. The larger absolute contribution determines the primary factor. Equal contributions produce a joint finding. Incomplete or sparse evidence returns `INSUFFICIENT`. An imprecise or below-threshold shift with sufficient data returns `MONITOR`.

Custom scenarios assume mutually exclusive, fully classified segments covering the same categories in both windows. The engine can validate counts and labels, but cannot establish those assumptions from aggregate counts alone. The caller supplies 2–8 distinct names, each with a whole number of ads from 1 through 1,000,000,000 and rejections from 0 through that count. Do not enter sensitive identifiers.

## Reproduce the checks

From the directory containing `evidence.mjs`, run `node --test tests/evidence.test.mjs`. The tests exercise the three examples, input validation, sparse data, threshold changes, tied and opposing contributions, and 350 seeded scenarios. The additional archive comparison runs when the full RiskRCA repository is present.

```js
import { investigate } from './evidence.mjs'

const example = investigate('drift', { threshold: 5 })
// example.verdict is MONITOR, while example.delta remains +4 pp.

const scenario = investigate('custom', {
  threshold: 2,
  rows: [
    { name: 'A', baseline: { n: 8000, rejected: 400 }, current: { n: 4000, rejected: 160 } },
    { name: 'B', baseline: { n: 2000, rejected: 500 }, current: { n: 6000, rejected: 1440 } }
  ]
})
// scenario.mix is +8, scenario.within is −1 and scenario.delta is +7.
```
