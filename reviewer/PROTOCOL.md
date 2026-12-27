# Second Look · Independent caller

The [RiskRCA network](https://riskrca-open.vercel.app/riskrca) publishes its graph as data. Second Look runs that graph on a different origin. A browser tool reads the published examples in a sandboxed frame on RiskRCA's origin. The separate verifier can then recompute the reported quantities from the receipts and challenge a proposed explanation.

The separate [Check a file](./#local) mode accepts a [portable JSON claim](CLAIMS.md). A local file stays in memory and never enters the agent network. Importing a packet does not require a model, a second site or an authenticated account. Use [claim.mjs](claim.mjs) alone for offline integrations.

## What crosses the boundary

1. Before every run, Second Look asks for permission to contact one origin for one public example. The consent callback receives the destination, network, case, threshold and the four possible tool names. Only an explicit `true` allows any request.
2. The caller reads [the manifest](https://riskrca-open.vercel.app/agent-manifest.json), [the graph](https://riskrca-open.vercel.app/riskrca.network.json) and [public links](https://riskrca-open.vercel.app/links.json). These cross-origin requests use GET, omit credentials and refuse redirects. The caller requires the exact network name, approved graph, closed peer policy and expected bridge location. There is no model provider, API key, private context, storage setup or additional peer.
3. The reference `ActionBridgeClient` opens [the bridge](https://riskrca-open.vercel.app/bridge/action-bridge.html) in one sandboxed iframe. It checks the source window and origin before transferring a message port. The caller registers only the four expected public reads. There is no popup fallback. The page-local view switch exists in the published graph but is unavailable through the bridge.
4. The reference `AgentNetwork` and `runAgent` execute the remote graph in the caller's browser. A local deterministic router requests reads and handoffs. Action arguments contain only the public case ID and threshold. The bridge also receives the tool name and request identifier. The browser makes ordinary requests for the frame and its static dependencies. The independent verifier and any proposed alternative explanation stay on the caller's origin.
5. The caller checks the origin, receipt status, requested case, threshold and absence of production authority. After a timeout, abort, disconnect or unexpected capability, the run fails and the frame closes. There is no fallback to cached evidence or locally invented results. Receipt identifiers correlate calls within the run. They do not establish who authored the numbers.

## Tool sequence

| Agent | Read | Purpose |
| --- | --- | --- |
| `risk_lead` | `website_inspect_case` | Read window counts and observed change |
| `verifier` | `website_verify_evidence` | Read coverage, exclusions, interval and alert gates |
| `attribution` | `website_attribute_change` | Read segment counts and contributions only when the verifier reports complete coverage |
| `strategist` | `website_review_strategy` | Read the recommended next check for a human |

The router supports `mix`, `drift`, `partial`, `offset` and `public`. Thresholds are numeric percentage points from 0 to 10, inclusive. A complete review normally returns four reads. The incomplete France case skips attribution and returns three. The transport contains no example counts and imports no primary-site evidence engine.

## Caller API

```js
import { runPeer } from "./peer.mjs";
import { verify } from "./verify.mjs";

const request = {id: "mix", threshold: 2};
const output = await runPeer({
  ...request,
  consent: ({origin, network, id, threshold, tools}) =>
    window.confirm(`Read ${id} at ${threshold} pp from ${origin}/${network}?\n${tools.join("\n")}`),
  onStep: ({agent, tool}) => console.log(agent, tool),
});
const review = verify(output.steps, request);
```

`runPeer` returns a JSON-compatible object containing `origin`, `network`, `id`, `threshold`, `tools`, `steps` and `production_action_authorized: false`. Steps have `agent`, `tool`, `result` and the reference action `receipt`. The step callback is awaited and receives a copy. Treat it as progress only until the whole run finishes and verification succeeds. An optional `signal` cancels the run. The default 30-second deadline starts after consent. Declining raises `AbortError`. A caller deadline raises `TimeoutError`.

## Reproduce the integration

Run from the repository root with Node 22+, Playwright and Chromium installed.

```sh
node tests/peer-browser.mjs
node tests/peer-browser.mjs --live
```

Both commands serve an isolated caller containing only `peer.mjs` and the unmodified runtime. The first also serves the main site's real graph and bridge on a different loopback origin. It checks that a modified graph, a write-capable catalog and a disconnected frame fail closed. The second calls the public deployment. Both exercise all five cases in Chromium, deny browser storage access to the calling page, check the actual receipts and verify zero contact on refusal. The public site must be reachable for the second command.

Run `node tests/claim-browser.mjs` for an offline full-page test. It builds a fresh reviewer, serves both sets of local assets through Playwright, checks file import and correction with networking disabled, and verifies the five public cases in the UI. The verifier tests run separately with `node --test tests/verify.test.mjs tests/claim.test.mjs`.

## Hosting

To build a separate static site, run `node scripts/build-reviewer.mjs ../second-look` in the repository root and serve that output on another origin. The main deployment excludes `reviewer/` and `scripts/`. The reviewer's production peer is pinned to the public RiskRCA origin.

To check both hosted pages in Chrome, run `node tests/live-pair.mjs` with Playwright installed. That test exercises the consent button, reads each receipt from the UI and tries 25 or 97 allocations per complete case with the headline total held fixed. It covers eleven case and threshold combinations including zero, the 4 pp drift decision boundary and half-point values. The staged browser test also follows a 3.75 pp NYC deep link and checks the Brooklyn decision.

At deployment, stage an unchanged copy of the repository's `runtime/` at the caller's own `./runtime/`. The caller does not import scripts from the publisher. Keep the [Apache 2.0 license](../runtime/LICENSE.txt) and [upstream attribution](../NOTICE). Set `Referrer-Policy: no-referrer`. Limit scripts to the caller itself, connections to the caller and `https://riskrca-open.vercel.app`, and frames to that one publisher. Local origin overrides are accepted only when both hosts are loopback addresses.
