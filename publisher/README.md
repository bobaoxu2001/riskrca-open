# Publish a support report another site can check

[Dispatch](https://riskrca-publisher.vercel.app/) is a standalone reference publisher maintained by the RiskRCA project. [Check report 17](https://riskrca-open.vercel.app/exchange/?sample=17&mode=proposal) and switch between the two proposals. The queues have identical counts in both. The high-volume queue contributes more to the aggregate. Only the smaller queue crosses the four-point threshold. Selecting it fixes the review order without changing the total.

All 9,999 sample numbers are variations on this synthetic design, not independent observations. Sample numbers are public. Neither the supplied counts nor the publisher's assertions are proof of a real incident.

## Reuse without a website

1. Export complete aggregate counts using the [version 2 schema](../reviewer/claim.schema.json). Represent a late ticket with the event field `rejected`. Include the threshold, proposed action, ordered group numbers and per-group status. Do not include staff names or user identifiers.
2. [Install the verifier](../reviewer/INSTALL.md) or open [the local file checker](https://riskrca-review.vercel.app/#local) and choose a file. No publisher or account is required. Check source quality separately.
3. Keep the original file. Review the suggested correction and save a new file if appropriate. The verifier never assigns a ticket.

## Deploy a compatible publisher

1. From the repository root, run `node scripts/build-publisher.mjs ../dispatch-site`. That builds a separate static origin including the reference runtime, network, manifest, bridge and example interface. Serve the folder over HTTPS. Supply the response headers and route in [vercel.json](vercel.json) or their equivalents. Never embed secrets.
2. Replace `makeReport` in [site-actions.js](site-actions.js) with your own public, read-only aggregate source. Keep the `fetch_report` contract, one proposed group, threshold of four points and the two input modes. Change copy and labels to match your own event definition. Do not expose private data through a public bridge. The reference sends a sample number and mode, never a local file. The public network exposes no write. Rebuild after edits.
3. A caller can discover `https://your-host/dispatch` using the published manifest. To use the supplied [caller](../exchange/peer.mjs) in your deployment, replace its registered Dispatch origin, update the host allowed in the main site's `/exchange/` frame and connection headers, and update the return URL in [page.mjs](page.mjs). Register a host only after checking its ownership and contract. Query parameters never grant permission to load arbitrary origins. The hosted demonstration trusts only this project's Dispatch site.
4. Verify the deployed network with the upstream `check_partner.mjs`. Run `node tests/exchange-browser.mjs --live` against the project's deployments, or update its origin constants for your deployment. The caller checks the graph, a one-action catalog and the identity of each receipt. One explicit click opens a fresh read. A timeout or disconnect ends the run. The arithmetic and group assignment are recomputed locally. The original receipt remains visible after a correction.

This is a deterministic client running a remote Open Agentic Web graph. None of the transfer, arithmetic or assignment checks require a model. The [decision lab](https://riskrca-open.vercel.app/bench/) covers model behavior separately.
