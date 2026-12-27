# RiskRCA

**Two explanations add up to seven points. Only one fits the counts.**

[Investigate in your browser](https://riskrca-open.vercel.app/) · [Challenge the explanation on a second site](https://riskrca-review.vercel.app/) · [Agent manifest](https://riskrca-open.vercel.app/agent-manifest.json) · [Portable network](https://riskrca-open.vercel.app/riskrca.network.json) · [Verification runs](https://github.com/bobaoxu2001/riskrca-open/actions/workflows/verify.yml)

In the first case, the rejection rate **falls one percentage point in each group**. More traffic comes from the group with a higher rate. At the old traffic weights, the new rate would be 8%. RiskRCA helps an integrity analyst work out whether to investigate traffic allocation, inspect matched examples, or collect better data before changing a policy.

![Traffic mix investigation with four tool results and a seven point aggregate increase](docs/investigation.png)

## Can a correct total send a reviewer to the wrong team?

[Read a support report from Dispatch](https://riskrca-open.vercel.app/exchange/). Choose **Connect & read report**, then **Check the assignment**. In sample 17 the larger queue contributes more late replies. Its rate rises by just 3 percentage points. Only Queue 2 clears the 4-point rule. Correct the assignment and save a copy. This local calculation preserves the original remote receipt. All three demonstration sites belong to this project.

* [Publish your own case](publisher/README.md) using the standalone reference site, or [install Second Look](reviewer/INSTALL.md) as a dependency-free verifier. [Try a misassigned file](https://riskrca-review.vercel.app/#assignment) to see exactly which check fails. Historical V1 files have no assignment and are marked accordingly.
* [Compare 30 new cases](https://riskrca-open.vercel.app/bench/?case=B01). A local Qwen3-4B chose its own tool order and stopping point. It matched 11 of 30 predefined decisions with tools and 8 without. Tools fixed seven answers and introduced four errors. The rules implemented the scoring policy and matched all 30 synthetic examples. This evaluates policy following, not prediction. Inspect [the experiment](docs/decision-lab.md) and [raw runs](data/bench-v5.json).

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
node tests/bench-browser.mjs --chrome
node tests/exchange-browser.mjs --live
# With Google Chrome installed, check both public deployments.
node tests/live-pair.mjs
node ../agentic-web/conformance/check_site.mjs https://riskrca-open.vercel.app/
```

One provenance comparison in the unit suite requires the full historical archive and is skipped in this standalone release. The public counts, arithmetic, graph and permission tests remain runnable. The workflow uses the organizer's unmodified checker without a paid model key. Its scripted requests verify wiring and cannot measure live model quality or count as a judging decision.

## License

Apache 2.0 for the code. See [NOTICE](NOTICE) for upstream runtime, font and data credits. The agent graph and user interface are public. No application secrets, individual ad records or personal review notes are needed.
