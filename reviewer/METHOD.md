# How Second Look checks a response

A seven-point increase can support several stories that add up. Second Look asks whether the **segment counts** support a particular story. It runs a separate calculation in the caller's browser. The verifier makes no network requests and imports no publisher code. For your own data, use the [local file verifier](CLAIMS.md) or download [the dependency-free module](claim.mjs). [The caller](https://github.com/bobaoxu2001/riskrca-open/blob/main/reviewer/PROTOCOL.md) obtains the public responses first.

## Try a claim that adds up

In the synthetic traffic example, 900 of 10,000 ads had a rejection outcome at baseline. The current count is 1,600 of 10,000. Someone proposes that rates within segments account for the entire seven-point increase.

| Segment | Share of traffic, baseline → current | Rejection rate, baseline → current |
| --- | ---: | ---: |
| Established | 80% → 40% | 5% → 4% |
| New | 20% → 60% | 25% → 24% |

Second Look reconstructs four overall rates from the returned counts. It changes the traffic weights and segment rates in each possible order.

| Order | Start | Intermediate calculation | Finish | Mix | Within |
| --- | ---: | --- | ---: | ---: | ---: |
| Change rates first | 9% | 80% × 4% + 20% × 24% = **8%** | 16% | +8 pp | −1 pp |
| Change weights first | 9% | 40% × 5% + 60% × 25% = **17%** | 16% | +8 pp | −1 pp |

Averaging each factor's two increments divides any interaction equally. Here both paths give the same answer. The proposed 0 pp from mix and +7 pp from rates adds up, but contradicts the counts. The reviewer reports a consistent peer response and a failed alternative claim. These contributions are an accounting identity. They cannot identify the cause of the shift.

## Seven checks

1. **Tool order.** Require the expected agent, tool, order and result fields. The France sample must skip segment attribution. No write tool belongs in the sequence.
2. **Case and units.** Compare the public example, success flag, source label, units and 0–10 pp threshold across every response against the caller's request.
3. **Read only.** Every result must contain the boolean `production_action_authorized: false`. Missing or ambiguous authorization fails the check.
4. **Counts and shares.** Match the returned counts to a small local reference for the five published examples. Check that both totals equal the sums of their segments and that the reported shares and changes follow from those counts. The reference binds each segment label to its original counts. The France reference instead binds dates, classified counts, exclusions and rejections. A substituted dataset cannot pass simply by agreeing with itself.
5. **95% interval.** For each window with k recorded events among n classified observations, the variance of the percentage is `10000 × k × (n − k) / n³`. Add the two variances and multiply their square root by 1.959963984540054 for the half-width. This descriptive interval assumes independent binomial observations. It cannot resolve missing pages or establish a population trend.
6. **Mix and rates.** Calculate both paths for the whole sample and each segment. Check segment weights, rates, changes and contributions before comparing the two aggregate contributions. Incomplete data leave both contributions unavailable.
7. **Decision.** Rebuild the five evidence checks and compare them to the verifier and strategist responses. The review requires complete coverage, at least 100 classified observations per window, at least 10 of each outcome per window, at least 30 records in every supplied segment per window, a 95% interval excluding zero, an absolute change reaching the threshold and a reconciled split. A complete example below threshold merits monitoring. The France sample remains insufficient at any threshold, even when its decision is internally consistent.

### Decisions and recommendations

The review derives a structured action from the recomputed verdict and group screen, then checks the recommendation text against that action. For a rate shift or joint finding, only flagged groups moving in the direction of the overall change qualify for priority. Rank them by absolute weighted rate contribution, keeping input row order for ties within 1e−10 pp. If none qualify, review the aggregate before prioritizing any group. Joint findings also call for checking traffic allocation. For NYC 311 the next step compares timestamps and request volumes in the flagged boroughs. A changed recommendation fails the review even when every number matches. When both a tool result and its raw receipt result are present, they must agree.

A separate screen compares each group's rate change using a two-sided Bonferroni adjustment across the full set of groups at 5%. A flag requires the aggregate sample checks, at least 100 observations and 10 of each outcome in both windows for that group, an adjusted interval excluding zero, and an absolute change reaching the same threshold. For a sparse margin the interval uses Newcombe's difference of two Wilson score limits. Sparse groups remain ineligible for a flag. A group flag without an aggregate alert calls for group review. The current policy requires all five published examples in the catalog. A three-case catalog cannot silently downgrade a current review.

In **Rate drift** at 4 pp, New passes with an 8 pp change. Established has a larger weighted contribution but a 3 pp change, so a recommendation to review Established first fails verification. In **NYC 311** at either 3 or 4 pp, only Brooklyn passes the borough screen. A recommendation covering both boroughs at those thresholds also fails.

The **Offsetting shifts** example stays at 15% overall. Group A rises 20 pp and group B falls 20 pp. The independent action is `REVIEW_SEGMENTS` while the overall verdict stays `MONITOR`.

The **NYC 311** example compares HPD heat and hot water requests in the Bronx and Brooklyn, January 13–19 and 20–26, 2025. The wire field `rejected` counts requests without a recorded same-day closure. One current-window request lacks a closure timestamp and is included. The change is about +3.51 pp. Independently rounded contributions of +0.14 pp and +3.38 pp differ from the rounded total by 0.01 pp. The values reconcile before rounding. These administrative records do not measure repair times.

The reference contains input counts for the five published examples only. It has no stored intervals, decisions or contributions. A response is required to run the calculation. Counts and identifiers must match exactly. Computed quantities use an absolute tolerance of 1e−9 in percentages or percentage points. The change is normalized to 12 decimal places before threshold comparison. A new example or changed structured contract needs a deliberate verifier update.

## Current and historical formats

Public tool receipts and portable JSON files are separate contracts.

- A live cross-site check accepts the **current five-case catalog**. The archive is available only through an explicit offline call such as `verify(steps, {id: "drift", threshold: 4, allowLegacy: true})`. The optional flag comes from the caller, never the receipts. A three-case archive returns `policy: "legacy-three-case"` and checks the historical aggregate policy without claiming a group decision. A five-case response always uses the current policy, including when that flag is set.
- A **V2 file** carries the action code, ordered review targets and every group’s status. The checker computes all three from counts at the supplied threshold. Row numbers start at 1. A V1 file carries no assignments, even when an action code is present. Use `verifyClaim(packet, {requireV2: true})` for a current assignment check. See the [file guide](./CLAIMS.md) and [installation steps](./INSTALL.md).

## Read the result

```js
import { verify } from './verify.mjs'

const report = verify(output.steps, {
  id: 'mix',
  threshold: 2,
  claim: { mix: 0, within: 7 }
})
// report.peerOK is true for a consistent response.
// report.claim.balanced is true, report.claim.pass and report.ok are false.
```

Pass the case and threshold that the visitor requested. The default threshold is 2 pp. Omit `claim` to review the peer alone. The optional claim stays local. The returned `computed` values are available for comparison when the source inputs pass the initial checks. They can be null for missing, mixed or malformed inputs. Check `peerOK` before relying on the response. Check `ok` for the combined outcome.

The verifier assesses numeric and structured consistency. It requires an exact action match, checks that the shared summary survived the handoff and checks for the presence of other expected text. It does not interpret arbitrary prose, prove who authored the data, establish sampling quality or authorize an intervention. Receipt and origin handling belong to the separate caller. An authority flag only describes what the response declares.

Run `node --test tests/verify.test.mjs tests/claim.test.mjs` from the agentic repository root. The tests exercise the actual public bridge actions through the reference agent runner, then modify the returned data locally to test detection. No live account or model key is needed.
