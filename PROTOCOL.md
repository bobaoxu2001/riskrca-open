# Connecting to RiskRCA

The main site publishes a portable agent network. A visiting site can load the graph, run it in its own browser and read the same example calculations a human sees here. It gets no access to custom rows, recorded decisions, private chat or credentials.

## Call a shift investigation

Open [Second Look’s shift caller](https://riskrca-review.vercel.app/request/connect/?case=4) or use the [portable browser kit](docs/shift-tool.md). The published lead exposes `website_investigate_shift` for any one public shift from 1 to 31. Approve record reads and sharing separately in the RiskRCA window. Shift 4 returns HOLD for unequal windows, shift 2 recommends Queue 2 and shift 1 asks for clarification. The caller runs the official graph with a fixed invocation policy. Inside that action the planner uses rules or recorded choices with fresh reads. No provider is required.

## Shift review across three sites

[RiskRCA](https://riskrca-open.vercel.app/relay/) owns the review session. The caller approves one shift in the support-shift-8 collection. [Planning](relay/planning.mjs) handles a note using rules or allowed tool choices. A clarification starts a new run with narrower permission. A declined request, an ASK before any read or a malformed choice gives the agent no further authority. Stop discards the decision and leaves completed reads visible.

| Site | Graph at its records path | Read-only capability |
| --- | --- | --- |
| [Dispatch](https://riskrca-publisher.vercel.app/records/agent-manifest.json) | [totals](publisher/records/totals.hocon) | Ticket totals and period lengths |
| [Second Look](https://riskrca-review.vercel.app/records/agent-manifest.json) | [policy](reviewer/records/policy.hocon) | Receiving rule and a fresh calculation on the receiver's own snapshot |

The [transport](relay/transport.mjs) discovers each allowed graph and uses its action bridge through the reference runtime. The planner selects fields. After DONE, the [revision check](relay/guard.mjs) can fill missing stale fields within the original approval. A question, failure, manual scope or opt-out prevents automatic additions. The application supplies the origin, shift number and expected revision and checks each receipt. [A separately implemented calculation](docs/independent.md) runs only for a complete recommendation. The receiver must agree on the change, action and ordered queues. The two calculations use the same underlying synthetic data. They test implementation agreement and cannot detect a false source. The saved JSON contains no key. A request ID traces the review and does not authenticate an issuer.

Build the two hosts with `node scripts/build-publisher.mjs ../publisher-site` and `node scripts/build-reviewer.mjs ../review-site`. These commands include the records bridges and runtime. Use empty dedicated output directories. Serve the main project separately. See [the study](docs/relay-study.md) for offline and browser checks.

## Try it without a key

Open the site and choose **Run agents**. The lead reads the named example, asks the verifier to check it and uses the result to decide whether to request attribution. The strategist returns a bounded next step for a reviewer. Select the France sample to see the attribution call disappear when coverage is incomplete. Try rate drift at 2 pp and 5 pp to change the recommendation without changing the counts.

The guided mode uses a deterministic policy, with no language model. [protocol-guided.mjs](./protocol-guided.mjs) creates a separate instance of the browser engine, loads the published graph and supplies a local tool-calling policy. The runtime executes agent handoffs and checks each action's schema. The display receives actual tool receipts. A mismatched case, threshold, verdict or missing result stops the run. The policy cannot read an API key from the interactive chat or invoke a change.

## Ask RiskRCA to check another publisher

Open [Second Look’s request page](https://riskrca-review.vercel.app/request/). Choose a synthetic sample, then select **Find RiskRCA’s tool**. This contacts RiskRCA for discovery only. Select **Open RiskRCA** to inspect the request in a separate first-party window. Check the requesting origin, report number and scenario. Choose **Decline** to keep Dispatch out of the request or **Allow one read** to continue. You can stop a pending read. Once sent, a request cannot be recalled.

For sample 731 in proposal mode, the sender's target and flag agree. The caller should find that the receiver’s four-point rule selects a different queue. Try 1277 in different-threshold mode or 6024 in sparse-evidence mode. Inspect the two receipt identifiers. A fresh run issues a fresh request. These are technical examples across three project-owned sites with synthetic data, fixed routing and no inference. They do not demonstrate external adoption.

1. The [caller](./reviewer/request/client.mjs) fetches the main site's manifest, network and links. The reference `registerRemoteActions` discovers the action through a sandboxed frame. The caller makes just one action available to its deterministic policy. The official `runAgent` executes the downloaded RiskRCA graph with `risk_lead` and `website_audit_dispatch`.
2. The only arguments are `{"sample":731,"mode":"proposal"}` with an integer in 1–9,999 and a [published scenario](./publisher/README.md). The caller cannot supply a threshold, URL, consent value or private data. The [approval adapter](./protocol-dispatch.mjs) takes the caller origin from the authenticated browser message channel. The [reference transport](./runtime/action-transport.js) requires its own top-level bridge window. The iframe can advertise this capability but cannot execute it.
3. The outbound sample request cannot be unsent. The action therefore uses the runtime’s `irreversible` confirmation class and `availability: "bridge"`. The bridge's `confirmsInWindow` flag places a dedicated, single-use dialog on the owning origin. A trusted click approves the displayed request only. The same dialog guards a local chat call. Refusal, Escape or cancellation before approval sends no Dispatch request. Duplicate request IDs are refused within the document. There is no shared authorization or persistent receipt store.
4. A successful approval runs [one public read](./exchange/peer.mjs) from the registered Dispatch origin. RiskRCA verifies the returned graph and receipt, then [rebuilds the decision](./exchange/audit.mjs) using its own 4 pp threshold. This is a fixed website capability. The lead cannot choose an arbitrary outbound peer, alter a policy or move a ticket.
5. The outer action receipt identifies `riskrca#audit_dispatch`. Its `result.report` carries Dispatch’s request ID, source, selected mode and original packet. Check the outer status and `result.ok` before using any numbers. A successful check can still have `publisherOK: false`. Inspect `failed`, `expected` and `queues`. Second Look executes its own copy of the same portable validator against the counts before displaying a result. It never accepts a missing receipt as proof. A stopped or disconnected request has no usable result. Never automatically retry it.

This is a different path from the [recorded model mission](./docs/mission.md). Older four-agent model logs are checked against the [archived action and graph files](./docs/recorded-v6-graph/). Their scores do not describe the new tool. The [audit script](./scripts/model-audit.mjs) associates archived files by fingerprint and refuses mixed versions.

## Ask an AI model

Under **Agent chat**, open **AI model settings** and choose a browser-compatible provider and model with function calling. Use that provider's sign-in button when offered or enter a limited-use key in the settings panel. The supplied default provider is hosted Otari. Only the optional chat requires a model. Try one of these prompts.

- “Investigate the traffic mix example and tell me whether rates got worse.”
- “Why is the France comparison blocked?”
- “Open the drift example at 4.5 pp.”
- “Check Dispatch report 731 in proposal mode against the 4 pp rule.”

Public examples and your messages are sent directly to your chosen provider when you use chat, subject to that provider's terms and charges. Keep private information out of messages. The upstream runtime saves provider profiles in browser storage. On loopback hosts, a cookie can make a saved setup visible to other local ports on the same host. On a shared computer, delete the saved setup and close the tab after testing. No publisher API key is bundled. A successful scripted test cannot establish the quality, availability or cost of any live model.

## Capabilities and permissions

| Agent | Registered actions | What returns |
| --- | --- | --- |
| `risk_lead` | `website_inspect_case` | Public case list, source, counts, shares and overall change |
| `verifier` | `website_verify_evidence` | Coverage, exclusions, interval, threshold and gate results |
| `attribution` | `website_attribute_change` | Segment weights, rates and additive contributions when available |
| `strategist` | `website_review_strategy` | Gated review recommendation and rationale |
| `risk_lead`, local page only | `website_open_case` | Confirmed view change with readback, or refusal |
| `risk_lead`, confirmed window | `website_audit_dispatch` | One approved Dispatch report, receiver checks and recommended review order, or refusal |
| `risk_lead`, confirmed window | `website_investigate_shift` | One separately approved shift decision with read IDs and revisions, or refusal |

The first four actions accept optional `id` (one of `mix`, `drift`, `partial`, `offset`, `public`) and `threshold` (0–10 percentage points). A read with no arguments on the page uses the selected public case. In a private view it instead requests an explicit public case. The bridge has no page accessor. It defaults to `mix` and 2 pp regardless of the site owner's selection. Every public calculation uses [the shared evidence engine](./evidence.mjs). [Method and data](./EVIDENCE.md) covers the underlying counts and limits.

The fifth action requires both fields and restricts the threshold to the slider's half-point increments. The reference runtime only prompts before its strongest action class. The site therefore marks this reversible local change `irreversible` to require confirmation. The dialog shows the origin, operation and parameters, and warns that switching clears the trace and any unexported note. A refusal changes nothing. A failed readback returns an unknown outcome. The tool cannot record a human decision or act on an ad.

## Call it from another website

Use the site's base URL followed by `/riskrca` as the network identifier. For instance, if the app is hosted at `https://example.org/`, the identifier is `https://example.org/riskrca`. A compatible caller resolves the identifier through [agent-manifest.json](./agent-manifest.json), finds the exact network name, then fetches [riskrca.network.json](./riskrca.network.json) and [links.json](./links.json).

1. Add the actual RiskRCA origin to the caller's allowed peers. Add the full network identifier to the calling agent's tools and give the link a readable label.
2. Ask the visitor before contacting RiskRCA. Send a short public question such as “Compare the mix example at 2 pp.” The caller supplies the model and budgets.
3. The caller runs the graph and uses [the action bridge](./bridge/bridge-actions.js) to request the four public reads. These four reads support any calling origin. Dispatch and shift investigation each require a separate approval window. No path exposes the workspace or a production write. A peer using an older runtime without toolbox support may need to update.
4. Check the answer against a known result. For `mix`, the overall increase is 7 pp, from +8 pp of mix and −1 pp within segments. For `partial`, both contributions are unavailable.

The graph has no outbound agent links or MCP calls. The separately confirmed actions can read only the preselected Dispatch and Second Look endpoints. Its MCP discovery document marks a server façade as unavailable. The integration uses the browser protocol. Private context has no cross-site grants.

## Experimental WebMCP

[The optional native adapter](./protocol-webmcp.mjs) detects [document.modelContext](https://developer.chrome.com/docs/ai/webmcp/imperative-api). On compatible browsers it registers four read-only tools once per context. They use the isolated public examples, independently of the current selection. No key, setup, free-text input, write or remote server is involved. Browsers without this API can use the guided path, the portable graph and the iframe bridge.

| Tool | Example input |
| --- | --- |
| `riskrca_inspect_case` | `{"id":"mix"}` |
| `riskrca_verify_evidence` | `{"id":"partial"}` |
| `riskrca_attribute_change` | `{"id":"drift"}` |
| `riskrca_review_strategy` | `{"id":"drift","threshold":5}` |

## Build and validate

Use Node 22 or newer. Run the following from the directory containing this file. Set `SPEC` to your checkout of [Cognizant's agentic-web repository](https://github.com/cognizant-ai-labs/agentic-web/tree/3655714f0182f834c561b78ba012a9c604b569c1) at the linked revision.

```sh
S="$SPEC/skills/agentify-website"
node "$S/scripts/build_network.mjs" riskrca.hocon --manifest agent-manifest.json --check
node --test tests/protocol.test.mjs
node "$S/scripts/serve_site.mjs" . --port 8080
```

Edit the [HOCON source](./riskrca.hocon) or manifest, then run the build without `--check` to regenerate the public files. Keep the server running and use a second terminal for these checks.

```sh
node "$SPEC/skills/agentify-website/scripts/check_partner.mjs" http://127.0.0.1:8080/riskrca
node "$SPEC/conformance/check_site.mjs" http://127.0.0.1:8080/ --local-site --scripted-only
node tests/protocol-browser.mjs http://127.0.0.1:8080/
```

The last test needs Playwright with Chromium installed in the project or the sibling RiskRCA frontend. It uses a clean browser context and two loopback origins, rejects external requests and runs the peer graph through the real iframe bridge. It checks each guided example and both cancellation paths for the local view change. These tests use no hosted model. Add `--webmcp` after the URL to check native discovery and execution in a separate test instance of Chromium with experimental web platform features enabled.

For the three-site integration use Chrome and Playwright. The first command loads three distinct origins from the working tree, preserving the real bridge protocols and public response headers. It checks approval, refusal, cancellation, interruption, a scripted click, invalid consent arguments, iframe isolation, receipt freshness and fresh samples. The second command performs the public integration checks after deployment.

```sh
node tests/protocol-dispatch-browser.mjs
node tests/protocol-dispatch-browser.mjs --live
```

## Publish

Build the separate caller with `node scripts/build-reviewer.mjs ../review-site`. Deploy that caller first. Its original four-read workflow supports both the V6 and V7 graphs. The request page needs the new V7 main site. Permit the caller to frame and connect to RiskRCA. Permit RiskRCA to frame and connect to Dispatch. The popup bridge needs its opener intact. Test that the three sites preserve these response headers before announcing availability.

Serve over HTTPS with JavaScript MIME types for both `.js` and `.mjs`. Allow cross-origin GET with `Access-Control-Allow-Origin: *` on the manifest, resolved network, links, `agent-mcp.json`, `.well-known/nsdeploy.json` and `.well-known/nsdeploy-agent.json`. Permit the bridge HTML to load in a frame. Set `Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` on `runtime/sandbox-worker.js`. Serve scripts locally and allow browser connections to the selected model provider.

The reference graph format is [MVP 0.2 at the start of submissions](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/docs/worldwide_agentic_web_mvp_spec.md). The later [0.3 document](https://github.com/cognizant-ai-labs/agentic-web/blob/3655714f0182f834c561b78ba012a9c604b569c1/docs/worldwide_agentic_web_mvp_spec.md) updates links and wording. The unmodified runtime and generated bridge come from the pinned Cognizant skill under Apache 2.0. See [runtime provenance](./runtime/README.md), [runtime license](./runtime/LICENSE.txt) and [project license](./LICENSE). The network, public read adapters, supervised case switch and guided policy are RiskRCA additions.

## Independent caller and chat evidence

[Second Look](https://riskrca-review.vercel.app/) runs on a second origin. It does not load the publisher's workspace. After explicit consent it reads discovery metadata, validates the graph and invokes the website tools across the sandboxed action bridge. Its [separate calculation](reviewer/METHOD.md) checks the numerical response against pinned inputs. See [caller setup](reviewer/PROTOCOL.md) for the exact contract and tests. The same project maintains both sites. This test cannot establish a third party's identity or the truth of the underlying sample.

When someone asks a model a question, [chat-evidence.mjs](chat-evidence.mjs) observes only the chat engine's run boundaries and tool events. A case marker requires the pinned runtime's successful local website receipt prefix, a known read action, a public example and a numeric threshold. A missing, unknown or truncated prefix cannot establish a read. The helper neither sends prompts nor evaluates model prose. It records only the current turn's public case, threshold and types of reads. It clears on a new turn or New chat. If a model answers from memory, a warning directs the reader to the deterministic investigation.

## Verify what a model actually used

[Review a captured failure](https://riskrca-open.vercel.app/#model-replay) or [inspect the trials and rerun instructions](docs/model-evaluation.md). The local experiment uses the reference runner with MLX. It is separate from the default guided policy and visitor-configured chat. The recorded model responses are included only in the test evidence.

On the website, a completed chat turn lists confirmed read tools by case and threshold. The page recomputes reference figures for each observed case. It cannot tell whether the model answered the question you intended. Compare the case, units and direction before acting. This view reads trace markers only and never interprets a reply as a tool result.

For a separate site's check with a different implementation, see the [caller](reviewer/PROTOCOL.md) and the [local file contract](reviewer/CLAIMS.md). File verification does not invoke the agent graph or send counts to its publisher.

## Isolate a provider problem

The published [router settings](./agent-manifest.json) select hosted Otari. Run `node scripts/check-otari.mjs` to check whether the production origin is allowed to send the browser request. This command uses OPTIONS only. It cannot test credentials, credit, or generation.

Run the organizer's original Stage 1 checker on a network where public hosts resolve to public addresses. A local network returning 198.18.0.0/15 for a provider can make the checker's address guard deny that connection even when ordinary HTTPS works. Keep that guard enabled. The [release workflow](./.github/workflows/verify.yml) runs the public checks separately on a hosted runner. Inspect the P2 result. An INFO about a missing Otari key means the checker did not confirm real inference. The [model trials](./docs/model-evaluation.md) measure a separate local model.

## Returning a shift to Second Look

At [the receiver](https://riskrca-review.vercel.app/request/), choose shift 1, 20 or 10 and select **Open shift**. Follow the same approval steps. Send a complete result back explicitly in the same tab. Second Look compares the selected shift, series, revision and supplied facts against its own snapshot, then recalculates the decision. The link carries public fields in its fragment. The originating tab keeps a single pending request for up to 20 minutes. A held assessment has no return link. This correlation check cannot establish authorship. Use Chrome and Playwright to run `node tests/shift-return.mjs` or add `--live` for the hosted example.
