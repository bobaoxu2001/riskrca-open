# How Second Look checks a response

A seven-point increase can support several stories that add up. Second Look asks whether the **segment counts** support a particular story. It runs a separate calculation in the caller's browser. The verifier makes no network requests and imports no RiskRCA code. [The caller](PROTOCOL.md) obtains the public responses first.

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
4. **Counts and shares.** Match the returned counts to a small local reference for the three published examples. Check that both totals equal the sums of their segments and that the reported shares and changes follow from those counts. The reference binds each segment label to its original counts. The France reference instead binds dates, classified counts, exclusions and rejections. A substituted dataset cannot pass simply by agreeing with itself.
5. **95% interval.** For each window with k observed rejections among n classified ads, the variance of the percentage is `10000 × k × (n − k) / n³`. Add the two variances and multiply their square root by 1.959963984540054 for the half-width. This descriptive interval assumes independent binomial observations. It cannot resolve missing pages or establish a population trend.
6. **Mix and rates.** Calculate both paths for the whole sample and each segment. Check segment weights, rates, changes and contributions before comparing the two aggregate contributions. Incomplete data leaves both contributions unavailable.
7. **Decision.** Rebuild the five evidence checks and compare them to the verifier and strategist responses. The review requires complete coverage, at least 100 classified observations per window, at least 10 of each outcome per window, at least 30 records in every supplied segment per window, a 95% interval excluding zero, an absolute change reaching the threshold and a reconciled split. A complete example below threshold merits monitoring. The France sample remains insufficient at any threshold, even when its decision is internally consistent.

The reference contains input counts for the three published examples only. It has no stored intervals, decisions or contributions. A response is required to run the calculation. Counts and identifiers must match exactly. Computed quantities use an absolute tolerance of 1e−9 in percentages or percentage points. The change is normalized to 12 decimal places before threshold comparison. A new example or changed structured contract needs a deliberate verifier update.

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

The verifier assesses numeric and structured consistency. It checks that the shared summary survived the handoff and that expected text is present. It does not interpret arbitrary prose, prove who authored the data, establish sampling quality or authorize an intervention. Receipt and origin handling belong to the separate caller. An authority flag only describes what the response declares.

Run `node --test tests/verify.test.mjs` from the agentic repository root. The tests exercise the actual public bridge actions through the reference agent runner, then modify the returned data locally to test detection. No live account or model key is needed.
