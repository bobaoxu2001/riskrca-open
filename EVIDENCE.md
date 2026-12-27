# What changed in the rate?

RiskRCA compares an observed event share across two windows. For ad integrity, an event is an observed rejection outcome among classified ads. A rejection does not establish misconduct. The NYC 311 example uses a different event and population. Each comparison is self-contained. Recommendations are for a human reviewer. The engine has no enforcement operation.

## Five reproducible examples

Counts are **events / classified observations**. Changes, contributions and interval endpoints are in percentage points (pp).

| Case | Baseline | Current | Change | Mix | Within | 95% interval for change |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Traffic mix, synthetic | 900 / 10,000 | 1,600 / 10,000 | +7.00 | +8.00 | −1.00 | +6.09 to +7.91 |
| Rate drift, synthetic | 900 / 10,000 | 1,300 / 10,000 | +4.00 | 0.00 | +4.00 | +3.13 to +4.87 |
| France, public sample | 304 / 634 | 93 / 197 | −0.74 | unavailable | unavailable | −8.72 to +7.24 |
| Offsetting shifts, synthetic | 300 / 2,000 | 300 / 2,000 | 0.00 | 0.00 | 0.00 | −2.21 to +2.21 |
| NYC 311, public counts | 6,548 / 7,604 | 11,862 / 13,235 | +3.51 | +0.14 | +3.38 | +2.58 to +4.45 |

**Traffic mix.** Established advertisers went from 400/8,000 to 160/4,000. New advertisers went from 500/2,000 to 1,440/6,000. The observed rate fell one point in both segments. The higher-rate segment grew from 20% to 60% of traffic. That shift lifted the aggregate from 9% to 16%. At the original weights the current rate would be 8%. The adjusted interval for new advertisers includes zero. A one-point decline in that sample alone cannot establish an underlying improvement.

**Rate drift.** Using the same baseline and unchanged weights, the second window has 640/8,000 and 660/2,000. The larger segment contributes 2.4 points, the smaller 1.6. At the default 2 pp threshold both groups pass their screens, so the reviewer starts with Established. At 4 pp, the aggregate still meets the threshold, but Established changed by only 3 pp. New changed by 8 pp and becomes the first group to review. At 5 pp the aggregate returns `MONITOR` and New still warrants a separate review.

**France sample.** The source is RiskRCA's frozen aggregate of the TikTok Commercial Content API under the matched Monday sampling plan `matched-monday-fr.v1`. The two windows are July 27 and August 3, 2026. The denominator excludes 8 of 642 and 3 of 200 selected ads with unknown classification. The numerator counts classified ads with a nonempty applicable rejection reason. A quota interrupted pagination. The sample cannot support a market-wide estimate or a segment breakdown.

The archive is `frontend/data/public-rca-copilot.json` at RiskRCA revision `acada3d9ce882f7d7f1e9c2837c56cfb810218d0`. The provenance test compares dates, counts, exclusions, coverage and limits with `metric.baseline`, `metric.current`, `metric.change` and `data_health.gate` in the original evidence registry. The browser uses aggregate facts only.

**Offsetting shifts.** Groups A and B have 1,000 observations each in each window. A moves from 5% to 25%. B moves from 25% to 5%. The weighted changes of +10 and −10 pp cancel. The aggregate decision remains `MONITOR`. Separate group checks flag both shifts. See [the CSV](inputs-offset.csv) and [the screening rule](#review-individual-groups).

**NYC 311.** The event means no closure recorded on the local filing date for an HPD heat or hot water request. The denominator includes Bronx and Brooklyn requests in January 13–19 and January 20–26, 2025. The count field named `rejected` carries the event count for compatibility. One later-window request has no closure timestamp and therefore no recorded same-day closure. The event concerns what was recorded. It cannot establish repair times or service quality. See the [aggregate queries and cross-checks](sources/nyc-311.json). The mix and within contributions sum to 3.5134 pp at full precision. Rounding them separately adds about 0.01 pp to the displayed sum.

## How the breakdown works

Let each segment's share of observations be w and its event rate be r, both as fractions. Subscripts 0 and 1 identify the two windows. For each segment the two contributions in pp are

```text
mix    = 100 × (w₁ − w₀) × (r₀ + r₁) / 2
within = 100 × (r₁ − r₀) × (w₀ + w₁) / 2
```

Their sum is exactly 100 × (w₁r₁ − w₀r₀). Summing over segments recovers the overall change. The symmetric calculation shares the interaction equally. Swapping windows reverses each contribution. The engine checks the identity to 1e−10 pp before display rounding. This explains how the numbers add up. Causal explanations require other evidence.

## What the sliders mean

**Traffic mix.** The What if control interpolates each segment's weight between windows at current rates. At zero, the simulated share is 80% × 4% + 20% × 24% = 8%. Halfway it is 12%, and the actual mix gives 16%. This is one path through the data. If weights are unchanged, the control varies the rates at the common weights. The tab leaves observed counts and reported symmetric contributions intact. The [second site](https://riskrca-review.vercel.app/) calculates both paths independently.

**Unknown outcomes.** In France the smallest possible selected-sample change is 100 × (93/200 − 312/642) = −2.10 pp. The largest is 100 × (96/200 − 304/642) = +0.65 pp. All 9 × 4 assignments fall in that range. The same bounds apply to imported data with quantified unknowns. For k events, n classified observations and u additional unknown outcomes, each window ranges from k/(n+u) to (k+u)/(n+u). Subtract the highest baseline from the lowest current rate for the minimum change. Reverse the extremes for the maximum. These limits address missing labels in the selected sample. They do not account for uncollected records or sampling variation.

## Review the aggregate

1. Both windows require complete coverage to trigger an alert. A supplied segment table can still support a **classified-only descriptive breakdown** under incomplete or unverified coverage. Without a table both contributions remain null.
2. Each window needs 100 classified observations, at least 10 events and 10 other outcomes, and at least 30 observations per supplied segment. These are review heuristics.
3. A descriptive 95% interval for the aggregate difference must exclude zero. For ordinary totals the engine reproduces the archived independent-binomial Wald calculation using z = 1.959963984540054. If a window has fewer than 10 observations of either outcome it uses a Newcombe interval from Wilson limits and blocks aggregate alerts.
4. The absolute point estimate must reach the chosen threshold, initially 2 pp and adjustable from 0 to 10. Crossing it does not show that the entire interval exceeds that threshold. The earlier release used a fixed 5 pp threshold. The archive remains unchanged.
5. The contributions must reconcile. The larger absolute contribution determines the primary factor. Equal magnitudes on a material change yield a joint finding. Incomplete, unverified or sparse evidence returns `INSUFFICIENT`. An imprecise or below-threshold change with sufficient data returns `MONITOR`.

Checks use the calculated values before display rounding. Rate changes are normalized to 12 decimal places for comparisons. Check details usually show two decimals and retain extra digits if rounding would hide a nonzero interval endpoint or change how a value compares with the threshold. For example, a 1.999 pp change falls below a 2 pp threshold.

## Review individual groups

Inspect `segmentReview` even when the net change is zero. The screen tests changes **in group rates**. A small segment can have a large rate change and a small weighted contribution to the total.

- The family includes all k supplied groups, including groups later held for sample size. The Bonferroni adjustment allocates a nominal two-sided error rate of 0.05/k to each comparison. The normal quantile is Φ⁻¹(1 − 0.05/(2k)). With two groups, each adjusted interval has 97.5% nominal coverage and z ≈ 2.2414.
- The comparison needs complete coverage and adequate aggregate sample size. A group needs 100 observations per window and at least 10 of each outcome per window. The same interval formulas apply with the adjusted quantile. The adjusted interval must exclude zero and the absolute observed group change must reach the chosen threshold. The screen does not require an aggregate alert.
- In the offset case, group A changes by +20 pp with an adjusted interval of [+16.56, +23.44]. B changes by −20 pp with [−23.44, −16.56]. Both pass the default 2 pp screen.
- `REVIEW` means at least one eligible group triggered. Review each flagged group separately. If none triggered, `HELD` indicates incomplete coverage, missing groups or inadequate counts, and `CLEAR` indicates all groups were screened with no trigger. `masked` means a group triggered while the aggregate alert did not. A trigger never authorizes enforcement.

For a rate-driven or joint finding, the first group to review must pass its own screen and move in the direction of the overall change. Among those groups, the largest absolute weighted rate contribution gets priority. Contributions tied within 1e−10 pp keep input order so removing private group labels cannot change the priority. If no group qualifies, investigate the aggregate and collect more evidence before naming a priority. Joint findings also call for a traffic allocation check. Opposing flags remain visible for separate review.

The [V2 file](reviewer/CLAIMS.md) records one decision per group and a review order using row numbers starting at 1. The reference is local to this export. Check the row mapping before acting. A file cannot authenticate labels, source counts, coverage or threshold choice.

For NYC 311, compare closure timestamps and request volumes in the boroughs that passed the screen. At 3 pp the aggregate triggers and only Brooklyn passes the borough screen. At 4 pp the aggregate stays below threshold and Brooklyn still warrants a check. Neither result establishes a change in repair time.

These are approximate descriptive intervals under independent-binomial assumptions. The adjustment covers the prespecified group family for one comparison. It does not correct for repeated explorations, clustering by advertiser or address, correlated windows, missing pages or selection bias. It does not quantify uncertainty in the mix or within contributions. For complete administrative extracts, the observed shares describe the extract exactly. Intervals are a model-based sensitivity check only.

## Reproduce the checks

Run `node --test tests/evidence.test.mjs tests/coverage-v3.test.mjs`. The tests cover the five examples, uncertainty, thresholds, sparse groups, cancellation, coverage, unknown-outcome bounds and 350 seeded decomposition comparisons. A further 700 generated scenarios compare 3,500 group screens against the independent verifier. These are software agreement tests. They do not establish real-world model accuracy. The historical archive comparison runs when the full RiskRCA repository is present.

```js
import { investigate } from './evidence.mjs'

const example = investigate('offset')
// example.verdict is MONITOR. example.segmentReview.masked is true.

const scenario = investigate('custom', {
  threshold: 2,
  coverage: 'complete',
  rows: [
    { name: 'A', baseline: { n: 8000, rejected: 400 }, current: { n: 4000, rejected: 160 } },
    { name: 'B', baseline: { n: 2000, rejected: 500 }, current: { n: 6000, rejected: 1440 } }
  ]
})
// scenario.mix is +8, scenario.within is −1 and scenario.delta is +7.
```

Omitting the coverage declaration defaults to `unverified`. Only declare complete coverage after checking collection, classification and non-overlap in both windows. [The CSV and CLI guide](IMPORT.md) covers the input format, examples and output fields.
