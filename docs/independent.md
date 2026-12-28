# Second Look's two-queue calculation

The cross-site shift tool and the return page call [the independent receiver](../reviewer/records/independent.mjs). It imports no code or expected labels. The original [RiskRCA calculator](../exchange/validator.mjs) uses two standardization paths. Second Look uses a midpoint identity specific to two queues. It does not consume RiskRCA’s totals, claimed factors or recommendation. It computes its own result from the four observations in the separate review snapshot.

## Calculation

For queue *i*, let *p* be its late reply rate in percent and *w* its share of tickets. Subscripts 0 and 1 denote prior and current windows. The within-queue contribution in percentage points is

```text
(w_i0 + w_i1) × (p_i1 − p_i0) / 2
```

Add these contributions for the total within-queue component. Because the two shares sum to one, the mix term is the change in Queue 1's share multiplied by the midpoint gap between queue rates.

```text
(w_11 − w_10) × ((p_10 − p_20) + (p_11 − p_21)) / 2
```

Their sum must reconcile with the pooled change within 1e−9 pp. The receiver reports the same 12-decimal fields expected by the protocol. Differences of at most 1e−10 pp in factor magnitudes or ranking contributions are treated as ties.

Missing values, invalid counts, dates other than two 28-day windows, a policy other than S4 or insufficient pooled evidence stop the review. Every queue window needs at least 30 tickets. Pooled comparisons require 100 tickets and at least 10 observations of each outcome per window. A queue must independently meet the 100/10/10 rule for a queue alert. Because ineligible cells cannot qualify, the receiver tests significance for eligible comparisons directly using the unpooled independent-proportion standard error. The absolute probability difference must exceed 1.95996 standard errors overall or 2.24140 for either queue after two-way Bonferroni adjustment. A material change also requires at least 4 pp in magnitude.

When there is no overall alert but a queue qualifies, report the individual alerts separately. A mix-dominated overall alert requests a traffic check. Rate-driven and tied shifts rank only qualifying same-direction contributions. These decisions authorize no action. The method assumes independent observations and comparable windows. Agreement on a shared rule can still preserve the same methodological error. Both websites and all test data belong to this project.

## Checks and scope

```sh
node --test tests/independent.test.mjs
node tests/shift-browser.mjs
node tests/shift-return.mjs
```

Tests include the 31 original source snapshots, explicit worked decisions, sparse and malformed records, 5,000 deterministic differential cases and an adversarial substitution. In the latter, changing only the two recent totals keeps the overall shift at +5.1 pp but reverses the queue. A comparison of the aggregate alone would miss it. Two independently implemented calculations do not authenticate source data. An incorrect source copied to both sites can still pass.

This change affects the current shift check only. The historical benchmark and its generated responses remain unchanged. The standalone V2 claim package and the original Dispatch audit have their own contracts.
