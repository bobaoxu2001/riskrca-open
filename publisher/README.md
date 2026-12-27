# Publish a support report another site can check

[Dispatch](https://riskrca-publisher.vercel.app/) is a standalone reference publisher maintained by the RiskRCA project. Its single read-only action exposes synthetic counts and proposed review assignments over an Open Agentic Web bridge. [Check sample 17](https://riskrca-open.vercel.app/exchange/?sample=17&mode=proposal) or [build a report with your own counts](https://riskrca-open.vercel.app/adopt/).

## Why count the tickets again?

Dispatch marks Queue 1 for review and names it first. A reader checking that every target carries a review flag will accept the report. The overall change of +4.6 percentage points also reconciles. The receiving team has a different question. Which queue clears its rate rule?

| Sample 17 | Prior late / total | Current late / total | Additional late replies | Change in late rate |
| --- | ---: | ---: | ---: | ---: |
| Queue 1 | 2,072 / 14,800 | 2,516 / 14,800 | +444 | +3 pp |
| Queue 2 | 259 / 3,700 | 666 / 3,700 | +407 | +11 pp |

A workload review can reasonably start with Queue 1. Under the receiver’s four-point threshold, only Queue 2 qualifies for a rate review. The proposed target and the proposed flags both conflict with that rule. **Correct & recheck** updates a local copy. The read receipt remains unchanged. No ticket moves.

The publisher is independent of the calculator code. Both sites and all example data belong to this project. The demonstration checks consistency with a stated policy. It cannot verify source completeness, determine whether late replies were preventable or establish staffing needs.

## Scenarios

Each scenario accepts an integer sample number from 1 through 9,999. Queue order, rates or counts vary deterministically within each design. Some inputs repeat the same table. These examples are neither independent incidents nor a representative distribution of support problems.

| Mode | What to look for at the receiver |
| --- | --- |
| `proposal` | Review flag and target agree with each other but conflict with the counts. |
| `checked` | Same counts, corrected flags and target. |
| `policy` | Same counts, internally consistent at 3 pp. The receiver requires 4 pp. |
| `insufficient` | Only 80 tickets per window. Collect more data. |
| `sparse` | Same sparse counts with an unsupported proposal to escalate. |
| `none` | A pooled change clears the interval check. Neither queue clears its own adjusted interval. |
| `multiple` | Both queues clear the rule, ranked by contribution to the within-queue change. |
| `rerank` | Same counts and flags with the priority reversed. |
| `masked` | Two opposing changes cancel overall. Review both flags separately. |
| `mix` | Traffic mix adds 8 pp while within-queue changes subtract 1 pp. |
| `boundary` | The overall change is 3.995 pp. Only the queue at 4 pp qualifies individually. |
| `mixed` | Mix and within-queue changes each contribute 4 pp. |
| `quiet` | Small changes, no review. |

The [receiver](../exchange/audit.mjs) pins its own threshold before the read. Its intentionally weak field check asks only whether every named target is marked REVIEW. An empty list passes without evidence. The count check independently reconstructs the total, both contributions, the decision, flags and ordered targets at the receiver threshold. Acceptance requires that check and an exact threshold match. The [verifier](../exchange/validator.mjs) uses independent-binomial intervals with a Bonferroni group adjustment and sample minimums. Correlated tickets, repeat contacts and changes in event definitions require separate review.

## Reuse without a website

1. Export classified aggregate counts using the [V2 contract](../reviewer/claim.schema.json). The generic event count `rejected` represents late replies here. Include the threshold, action, ordered group numbers and per-group statuses. Exclude private identifiers and incomplete extracts.
2. [Install the verifier](../reviewer/INSTALL.md) or open the [local file checker](https://riskrca-review.vercel.app/#local). Compare the sender’s threshold to your own policy. Check the source separately.
3. Preserve the original file and review any correction before sharing a new copy. A verified claim gives no authority to change production data.

## Deploy a compatible publisher

1. From the repository root, run `node scripts/build-publisher.mjs ../dispatch-site`. This builds a separate static origin with its own web page, manifest, graph, bridge and reference runtime. Serve it over HTTPS with the response headers and route in [vercel.json](vercel.json). Keep secrets off the site.
2. Replace `makeReport` in [site-actions.js](site-actions.js) with a public aggregate source. Keep `fetch_report({sample, mode})` and the V2 response shape. Advertise supported modes in the tool catalog. Original V5 clients expect one queue and 4 pp for `proposal` and `checked`. They can still read both. Update labels, event definition and scenario selection to match your reports. Rebuild after edits.
3. To connect your own deployments, register the publisher in [peer.mjs](../exchange/peer.mjs), update allowed frame and connection hosts in the caller’s headers and change the return URL in [page.mjs](page.mjs). Review the receiver’s [policy and supported modes](../exchange/audit.mjs) independently. The hosted example accepts only the project’s Dispatch site. A query string cannot request an arbitrary origin.
4. Run `node --test tests/exchange.test.mjs` to check every sample and mode. With Playwright and Chrome available, `node tests/exchange-browser.mjs --offline` serves both origins from disk and exercises the real iframe bridge. After deployment, verify the network with the upstream `check_partner.mjs` and run `node tests/exchange-browser.mjs --live` against the project deployments. Update the origin constants first for your own deployments.

The exchange page uses a deterministic read policy. It validates the graph and catalog, requests one report after an explicit click, checks the receipt and recomputes the decision locally. The [model mission](https://riskrca-open.vercel.app/mission/) examines model decisions separately.
