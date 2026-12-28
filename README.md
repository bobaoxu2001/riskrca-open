# RiskRCA

**The late reply rate rose 5.1 points. Which team needs help?**

[Check the handover](https://riskrca-open.vercel.app/relay/) · [Start from Second Look](https://riskrca-review.vercel.app/request/connect/?case=2) · [Try a blind round](https://riskrca-open.vercel.app/blind/) · [Verify a CSV](https://riskrca-open.vercel.app/integration/)

A support lead sees the right total and the wrong team. Yesterday's report says Queue 1 rose 10 percentage points and Queue 2 rose 3. A reassignment changed the ticket totals underneath those rates. The team that maintains the counts can supply the revision. The team receiving the alert can check which queue crosses its four-point threshold.

1. On **Shift 1**, choose **Approve & run**. The agent asks what to refresh. Declining or stopping at this question makes no cross-site evidence request.
2. Choose **Refresh ticket totals**. Dispatch returns revision 2. The same 1,920 late replies now represent 16% of 12,000 tickets instead of 24% of 8,000. Queue 1 rose only 2 points. Queue 2 rose 8. The combined rise stays at 5.1. Second Look [recomputes from its own copy using a separate implementation](docs/independent.md). Inspect both receipts or export the review.
3. In [Shift 14](https://riskrca-open.vercel.app/relay/?case=14), inspect two revisions the planner missed. Try **Ask before extra reads**. Select only one field to see why the other blocks the decision.
4. In [Shift 20](https://riskrca-open.vercel.app/relay/?case=20) the model selects two sources, ticket totals and policy. A separate check follows. [Shift 10](https://riskrca-open.vercel.app/relay/?case=10) leaves the decision on hold.
5. [Try three reports](https://riskrca-open.vercel.app/blind/) where any subset can pass. The [exhaustive check](docs/blind.md) covers 8,192 synthetic rounds. A fixed choice of A solves 1 in 8.

**What runs live?** No key is required. The default uses rules and recorded Qwen3-4B choices. With permission, the browser requests evidence from the other two sites and checks the result afresh. The optional live mode requires a personal Otari key and may incur charges. [Fresh local inference on the deployed sites](docs/guard-browser-live.json) is a separate Chrome test. All three sites are project-owned. Records are synthetic and unsigned. No ticket is changed.

**Can we catch a missed update?** On 36 synthetic notes, the hybrid planner completed 27 tasks. Looking for missed revisions within the approved scope brought that to 32. Five more reads corrected three decisions and completed two evidence requests. Keywords with the same revision check completed 28 tasks. [Inspect the four remaining failures](docs/guard-study.md) or replay all five strategies with `node scripts/guard-study.mjs`.

**Call the same tool from another website.** [Find the shift tool](https://riskrca-review.vercel.app/request/connect/?case=2), open RiskRCA and approve one read session. Choose separately whether to send the decision back. [Portable caller](docs/shift-tool.md) · [Permissions](PROTOCOL.md) · [Exercise for volunteers](docs/field.md) · [Earlier 30 handovers](docs/relay-study.md).

## More ways to test

[Compare three reports](https://riskrca-open.vercel.app/compare/) · [Find missing evidence](https://riskrca-open.vercel.app/inquiry/?case=28)

1. **Predict the result.** In sample 17, choose **Read 3 public reports**. Try a report, then inspect the receipts. A follows the four-point rule. B picks the larger increase in late replies. C follows a three-point rule. You can also inspect a clearly marked example offline or move to a separate blind round.
2. **Change who starts the investigation.** In Second Look select **Find RiskRCA’s tool** and review the one-time request. RiskRCA reads the report from Dispatch after approval. Second Look recomputes the decision. Both tool receipts travel back to the caller. All three sites are project-owned. [Protocol and consent](PROTOCOL.md).
3. **Catch an early stop.** On report 28, replay the model and request the missing totals. The browser fetches real files for recorded local model choices. The same check also scores simpler strategies. The conditional rule solved 30/30 with 41 reads. Qwen3-4B solved 28/30 with 69 reads. On 24 separate handover notes, keywords and Qwen each solved 18. [Structured reports](docs/inquiry.md) · [English notes](docs/inquiry-notes.md).
4. **Bring a second schema.** Change four rows of synthetic ticket counts, export a copy and run the [offline verifier](reviewer/INSTALL.md). The [adapter](integration/map.mjs) works locally. The package and [reproduction script](integration/prove.mjs) demonstrate compatibility under test conditions. No independent adoption or operational savings are claimed.

## Inspect one report

[Investigate in your browser](https://riskrca-open.vercel.app/) · [Challenge the explanation on a second site](https://riskrca-review.vercel.app/) · [Agent manifest](https://riskrca-open.vercel.app/agent-manifest.json) · [Portable network](https://riskrca-open.vercel.app/riskrca.network.json) · [Verification runs](https://github.com/bobaoxu2001/riskrca-open/actions/workflows/verify.yml)

[Check the assignment](https://riskrca-open.vercel.app/exchange/) · [Replay real model choices](https://riskrca-open.vercel.app/mission/) · [Build your own report](https://riskrca-open.vercel.app/adopt/)

A support report flags Queue 1 and puts it first. Both fields agree and the total is correct. The proposed review still misses the agreed alert. The receiving browser recomputes the decision from the counts under its own policy. No ticket moves.

![Synthetic Queue 1 recommendation passes the field check but fails independent calculation](docs/dispatch.png)

### Reproduce the discrepancy

1. In Dispatch sample 17, choose **Connect & read report**. One click permits one remote network read. The three deployment origins are maintained by this project.
2. Choose **Check the assignment**. Queue 1 has 444 extra late replies, a rise from 14% to 17%. Queue 2 has 407 extra late replies, a rise from 7% to 18%. Volume and rate changes give different rankings. Only Queue 2 reaches the receiver’s four-point alert threshold and passes the evidence checks.
3. Choose **Correct & recheck**. Save a copy and inspect the untouched receipt. [Second Look](https://riskrca-review.vercel.app/#local) can require both a V2 assignment and a 4 pp threshold before reviewing the file. A verified result does not authenticate the counts.
4. Switch scenarios to see a threshold disagreement, a hold for a small sample or a referral in the wrong order. The [publisher](publisher/README.md) has thirteen synthetic templates. Sample numbers vary the inputs within a template.

## Model choices and independent checks

In six exploratory Chrome runs the local model first chose to stop without reading. Asking explicitly for a read resulted in six calls and six holds. Separating the reporting task from the decision then produced three correct decisions in six cases. Report 17 shows the model succeeding. In 205 the rule check blocks the model’s incorrect queue. [Read the three prompt variants and call logs](docs/mission.md). The hosted replay reuses recorded inference and can read fresh counts.

On 39 separate frozen tables we checked exact action and ordered recipients. Trusting internally consistent referrals matched 27. The free model matched 14 and the overall-first model matched 11. A second implementation of the reference policy matched 39. No production effect is inferred. Run `node scripts/mission-audit.mjs` from a clean checkout to recompute scores and compare recorded calls.

* [Download the package](https://github.com/bobaoxu2001/riskrca-open/releases) and [run the offline checker](reviewer/INSTALL.md). Use `--require-v2 --expect-threshold=4` to pin the receiver policy. [Generate a new report](adopt/connector.mjs) or [deploy a reference publisher](publisher/README.md).
* [The ten-report exercise](https://riskrca-open.vercel.app/trial/) compares field validation alone to field validation plus calculated rate changes. [Protocol and outcome definitions](trial/README.md). No independent user or developer adoption metrics are claimed.

## Investigate a change in rates

In [the ad review](https://riskrca-open.vercel.app/?case=mix), the rejection rate **falls one percentage point in each group**. More traffic comes from the group with a higher rate. At the old traffic weights, the new rate would be 8%. RiskRCA helps an integrity analyst work out whether to investigate traffic allocation, inspect matched examples, or collect better data before changing a policy.

![Traffic mix investigation with four tool results and a seven point aggregate increase](docs/investigation.png)

[Compare a separate 30-case model study](https://riskrca-open.vercel.app/bench/?case=B01). Qwen3-4B matched 11 predefined decisions with tools and 8 without. Tools fixed seven answers and introduced four errors. This earlier experiment scores attribution decisions, not assigned teams. [Inspect the experiment](docs/decision-lab.md).

## What if the tools work and the answer is wrong?

[Replay a recorded model error](https://riskrca-open.vercel.app/#model-replay). In one local trial Qwen3-0.6B obtained four matching reads and still described a move from 16 pp to 7 pp. The counts were 900 / 10,000 and 1,600 / 10,000. Seven points was the change. The prompt named the tools and the first call format was constrained. The model requested the calls together. [Inspect the calls, other attempts, failures and limitations](docs/model-evaluation.md).

[Try a second recorded error with 20,839 NYC 311 requests](https://riskrca-open.vercel.app/#nyc-replay). In a [new 4B run](data/model-sequence.json), a single answer says +3.51 pp is both above and below a 3.75 pp threshold. Open the second site at that exact threshold. The overall result calls for monitoring, while Brooklyn (+4.34 pp) warrants review.

The live chat panel lists confirmed reads by case and threshold, then recalculates the numbers next to the answer. If a turn reads counts but skips the evidence check, use **Run rule-based check**. It performs fresh reads for that exact example and threshold without changing the conversation. A second site checks the operations with its own arithmetic.

[Compare the recorded calls](https://riskrca-open.vercel.app/#model-traces). With the same five initial questions and model weights, ordered completions went from **0/5 to 5/5**. The lead saw four choices and received a reminder at each step. The runtime blocked calls that violated the sequence. These results measure tool use. For instance, the NYC response still leaves the comparison ambiguous even though only Brooklyn crosses the shared threshold. Expand any of the five paired examples to see the original question, the tools the model selected and both responses. These are recorded MLX experiments. To test your own provider, use **Agent chat** and open the model investigation. The separate **Run agents** button always uses the local rule-based policy.

## Reproduce a decision

1. Open **Traffic mix**, select **Rates**, then **What if**. Slide between the original weights and the current ones to see the rate move from 8% to 16%. Select **Run agents**. The four browser agents perform real tool calls under a local, deterministic policy. This path needs no account, key or paid inference. The mix contribution is +8 pp. Within-group changes contribute −1 pp. Open a tool result to inspect the counts, threshold and outcome.
2. Choose **Rate drift**. The same baseline now moves by 4 pp entirely within groups. Under **Evidence**, move the threshold to 5 pp. The aggregate moves to monitoring, but the New group still needs review. At 4 pp, New is the only group flagged and the recommended first review. Changing the threshold clears the previous run and review.
3. Choose **France sample** and run again. The verifier finds incomplete collection and 11 unknown outcomes. The lead skips attribution. Try both extremes in **What if**. The 11 unresolved outcomes alone can change the sign of the selected-sample difference, even before considering missing pages.
4. Open [Offsetting shifts](https://riskrca-open.vercel.app/?case=offset). The total stays at 15%. One group rises from 5% to 25% while another falls by 20 points. Inspect **Evidence** for separate alerts that can change the review action even when the total gives no alert.
5. Open [NYC 311](https://riskrca-open.vercel.app/?case=public). Examine 20,839 public heat and hot water requests in the Bronx and Brooklyn. The share without a closure recorded on the filing date rises from 86.11% to 89.63%. The larger contribution comes from changes inside boroughs. This measure describes timestamps. It cannot tell us when a repair happened. [Open the queries and aggregate counts](sources/nyc-311.json). Run `node scripts/check-nyc.mjs --live` to compare the snapshot against two counting methods on NYC Open Data.
6. Try **Use my data** with the [CSV template](inputs-example.csv) or fill in two sets of aggregate counts. Custom inputs are calculated locally and excluded from agent tools. Record a human decision, then print a brief or export a JSON report before switching inputs. The app has no enforcement operation.

## Test a wrong explanation on another site

1. Open [Second Look](https://riskrca-review.vercel.app/#case=mix&threshold=2) and choose **Connect & verify**. The caller asks permission before contacting RiskRCA. It loads the public graph, executes it in its own browser runtime and gets the counts through an isolated action bridge. Both deployments belong to this project.
2. Check the two paths. Changing traffic weights first gives **9 → 17 → 16%**. Changing rates first gives **9 → 8 → 16%**. The separate [verifier](reviewer/verify.mjs) checks the source counts against the published examples and reconstructs the contributions, confidence interval and review decision. It imports no publisher calculation code.
3. Choose **Test a wrong explanation**. A false claim of 0 pp from mix and +7 pp from rates still explains the total. Drag the slider to find the only allocation that fits the counts. Open a tool receipt or download the review. Repeat with the France sample to see why three receipts are sufficient to withhold attribution.

![Two paths and a balanced explanation that fails the independent check](docs/second-look.png)

[What is checked](reviewer/METHOD.md) · [Reuse the cross-site client](reviewer/PROTOCOL.md)

## Reuse the checker on your own site

**Save claim** exports a small file from a complete comparison. For imported data, generic group names replace original labels. Human notes and model prose stay out of the file. Counts may still be sensitive. Keep them on your device. Open [Check a file](https://riskrca-review.vercel.app/#local) to check or correct its arithmetic locally. File mode requires no connection to the publisher. Source completeness remains unverified.

Use the [schema](reviewer/claim.schema.json), [examples and field guide](reviewer/CLAIMS.md) or [dependency-free module](reviewer/claim.mjs) in another product. To try the checker from this repository with Node.js, run

```sh
node --input-type=module <<'JS'
import {readFileSync} from 'node:fs'
import {parseClaim, verifyClaim} from './reviewer/claim.mjs'
const packet = parseClaim(readFileSync('reviewer/wrong-example.json', 'utf8'))
const result = verifyClaim(packet)
console.log(result.ok, result.correction)
JS
```

[Try six short review tasks](https://riskrca-open.vercel.app/study/) to compare a table alone with a table plus a computed hint. The [study protocol](study/README.md) explains assignment, local scoring and limitations.

## Optional model chat

**Agent chat** uses the same graph with a visitor-selected model provider. Only this optional path requires a key. The provider receives the chat and any public case evidence read during the conversation. Never paste private data into chat. The indicator above the input reports which reads the chat actually made on the latest turn. A model might answer without tools or misinterpret a valid result. Confirm claims against the case. The reference runtime can save keys in browser storage. Use a limited key and delete the saved setup on shared devices.

## What changed during the challenge

The earlier RiskRCA prototype had a frozen public evidence archive, an adaptive demo investigation and a local review workflow. It did not publish a portable network. This new, independently deployable edition reuses the earlier metric, the two archived France aggregates and the rule that humans decide what to do.

During the Open Agentic Web Challenge I built a four-agent graph with executable website tools, a public cross-origin read bridge, a no-key policy, model settings, local custom calculations and exportable evidence. The new engine compares five public examples and custom aggregate counts, recomputes five checks as the threshold changes and validates that the two contributions sum to the observed movement. I also built Second Look, a separate caller that verifies the results, a portable file format, a group-level screen, unknown-outcome bounds, the NYC data check and a small review study. I used Codex to help implement and test this edition. This repository contains the standalone competition edition only.

## Integrate or reuse

- Ask a compatible caller to load the network identifier `https://riskrca-open.vercel.app/riskrca` after the visitor approves. The caller can read example counts, evidence checks, the numerical breakdown and review guidance. It cannot access workspace state or change a case.
- Process a CSV offline in Node with `node scripts/compare.mjs --threshold 5 < inputs-example.csv`. The [CSV and CLI guide](IMPORT.md) explains valid inputs, errors and JSON output. No package installation or network access is needed.
- Import [evidence.mjs](evidence.mjs) into another site for a dependency-free rate decomposition. The [method and examples](EVIDENCE.md) describe all units, limits and validation rules.
- See [PROTOCOL.md](PROTOCOL.md) for the graph, website actions, experimental WebMCP support, model setup, permissions and cross-site checks. The browser bridge works without a hosted MCP server.

## Verify and run locally

Use Node.js 22 or newer. No application dependencies need to be installed.

```sh
node --test --test-concurrency=1 'tests/*.test.mjs'
node scripts/model-audit.mjs docs/model-*.json data/model-*.json
node scripts/check-nyc.mjs
git clone https://github.com/cognizant-ai-labs/agentic-web.git ../agentic-web
git -C ../agentic-web checkout 3655714f0182f834c561b78ba012a9c604b569c1
export SPEC="$(cd ../agentic-web && pwd)"
node "$SPEC/skills/agentify-website/scripts/build_network.mjs" riskrca.hocon --manifest agent-manifest.json --check
node "$SPEC/skills/agentify-website/scripts/serve_site.mjs" . --host 127.0.0.1 --port 8080
```

From another terminal in this folder, open http://127.0.0.1:8080/ or run the optional tests with Playwright and Chromium installed.

```sh
node tests/workspace-browser.mjs http://127.0.0.1:8080/
node tests/decision-browser.mjs http://127.0.0.1:8080/
node tests/protocol-browser.mjs http://127.0.0.1:8080/
node tests/what-if-browser.mjs http://127.0.0.1:8080/
node tests/brief-browser.mjs http://127.0.0.1:8080/
node tests/review-browser.mjs http://127.0.0.1:8080/
node tests/claim-browser.mjs
node tests/peer-browser.mjs
node scripts/build-reviewer.mjs ../second-look
node scripts/build-publisher.mjs ../dispatch-site
node scripts/bench-audit.mjs
node scripts/mission-audit.mjs
node tests/mission-browser.mjs --chrome
node tests/routing-browser.mjs --chrome
node tests/adopt-browser.mjs --chrome
node tests/bench-browser.mjs --chrome
node tests/exchange-browser.mjs --live
# With Google Chrome installed, check the public deployments.
node tests/live-pair.mjs
node ../agentic-web/conformance/check_site.mjs https://riskrca-open.vercel.app/
```

One provenance comparison in the unit suite requires the full historical archive and is skipped in this standalone release. The public counts, arithmetic, graph and permission tests remain runnable. The workflow uses the organizer's unmodified checker without a paid model key. Its scripted requests verify wiring and cannot measure live model quality or count as a judging decision.

## License

Apache 2.0 for the code. See [NOTICE](NOTICE) for upstream runtime, font and data credits. The agent graph and user interface are public. No application secrets, individual ad records or personal review notes are needed.
