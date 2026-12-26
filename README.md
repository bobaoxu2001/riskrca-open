# RiskRCA

**When ad rejections climb from 9% to 16%, did anyone actually get worse?**

[Investigate in your browser](https://riskrca-open.vercel.app/) · [Agent manifest](https://riskrca-open.vercel.app/agent-manifest.json) · [Portable network](https://riskrca-open.vercel.app/riskrca.network.json) · [Verification runs](https://github.com/bobaoxu2001/riskrca-open/actions/workflows/verify.yml)

In the first case, the rejection rate **falls one percentage point in each group**. More traffic comes from the group with a higher rate. At the old traffic weights, the new rate would be 8%. RiskRCA helps an integrity analyst work out whether to investigate traffic allocation, inspect matched examples, or collect better data before changing a policy.

![Traffic mix investigation with four tool results and a seven point aggregate increase](docs/investigation.png)

## Reproduce a decision in a minute

1. Open **Traffic mix**, select **Rates**, then **Run agents**. The four browser agents perform real tool calls under a local, deterministic policy. This path needs no account, key or paid inference. The mix contribution is +8 pp. Within-group changes contribute −1 pp. Open a tool result to inspect its inputs and output.
2. Choose **Rate drift**. The same baseline now moves by 4 pp entirely within groups. Under **Evidence**, move the threshold to 5 pp. The recommendation changes to monitoring and the previous run and review are cleared.
3. Choose **France sample** and run again. The verifier finds incomplete collection and 11 unknown outcomes. The lead skips attribution. The public comparison cannot support a market-wide conclusion.
4. Try **Use my data** with two sets of aggregate counts. Custom inputs are calculated locally and excluded from agent tools. Record a human decision and export a JSON report before switching inputs. The app has no enforcement operation.

**Agent chat** uses the same graph with a visitor-selected model provider. Only this optional path requires a key. The provider receives the chat and any public case evidence read during the conversation. Never paste private data into chat. The reference runtime can save keys in browser storage. Use a limited key and delete the saved setup on shared devices.

## What changed during the challenge

The earlier RiskRCA prototype had a frozen public evidence archive, an adaptive demo investigation and a local review workflow. It did not publish a portable network. This new, independently deployable edition reuses the earlier metric, the two archived France aggregates and the rule that humans decide what to do.

During the Open Agentic Web Challenge I built a four-agent graph with executable website tools, a public cross-origin read bridge, a no-key policy, model settings, local custom calculations and exportable evidence. The new engine tests two synthetic explanations against the same baseline, recomputes five checks as the threshold changes and validates that the two contributions sum to the observed movement. This repository contains the standalone competition edition only.

## Integrate or reuse

- Ask a compatible caller to load the network identifier `https://riskrca-open.vercel.app/riskrca` after the visitor approves. The caller can read example counts, evidence checks, the numerical breakdown and review guidance. It cannot access workspace state or change a case.
- Import [evidence.mjs](evidence.mjs) into another site for a dependency-free rate decomposition. The [method and examples](EVIDENCE.md) describe all units, limits and validation rules.
- See [PROTOCOL.md](PROTOCOL.md) for the graph, website actions, experimental WebMCP support, model setup, permissions and cross-site checks. The browser bridge works without a hosted MCP server.

## Verify and run locally

Use Node.js 22 or newer. No application dependencies need to be installed.

```sh
node --test 'tests/*.test.mjs'
git clone https://github.com/cognizant-ai-labs/agentic-web.git ../agentic-web
git -C ../agentic-web checkout 3655714f0182f834c561b78ba012a9c604b569c1
export SPEC="$(cd ../agentic-web && pwd)"
node "$SPEC/skills/agentify-website/scripts/build_network.mjs" riskrca.hocon --manifest agent-manifest.json --check
node "$SPEC/skills/agentify-website/scripts/serve_site.mjs" . --host 127.0.0.1 --port 8080
```

From another terminal in this folder, open http://127.0.0.1:8080/ or run the optional tests with Playwright and Chromium installed.

```sh
node tests/workspace-browser.mjs http://127.0.0.1:8080/
node tests/protocol-browser.mjs http://127.0.0.1:8080/
node ../agentic-web/conformance/check_site.mjs https://riskrca-open.vercel.app/
```

One provenance comparison in the unit suite requires the full historical archive and is skipped in this standalone release. The public counts, arithmetic, graph and permission tests remain runnable. The workflow uses the organizer's unmodified checker without a paid model key. Its scripted requests verify wiring and cannot measure live model quality or count as a judging decision.

## License

Apache 2.0 for the code. See [NOTICE](NOTICE) for upstream runtime, font and data credits. The agent graph and user interface are public. No application secrets, individual ad records or personal review notes are needed.
