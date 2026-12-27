# Following a Dispatch receipt

A Dispatch sample number identifies a synthetic support report only within that publisher and scenario. A matching number in another collection says nothing about the counts.

* **Compare.** Select a sample, connect, reveal and inspect a card. The preview cards have no receipts. After the three real reads, each detail link keeps its own sample, scenario, publisher receipt and V2 packet.
* **Second Look.** On the request page, use either detail link after an approved result. The link includes the RiskRCA action ID and the inner Dispatch receipt. A selection without a result carries just the sample and scenario.
* **Chat.** The evidence note binds a successful local action trace to the actual execution by request ID. The complete result comes from a short-lived in-memory map. Model prose cannot supply the packet. Declined, stopped, timed-out and failed attempts have no detail link. Case reads remain separate.

The URL fragment carries only a public synthetic snapshot. The browser can retain it in history or a copied link. The server receives the selection in the query and never receives the fragment with the HTTP request. The link grants no permission. Loading it checks the shape, IDs, source fields, selection and V2 data before recalculating locally. These checks cannot authenticate the source or detect every edit to an unsigned snapshot. The displayed version identifies the packet schema. It does not date the source data.

Choose **Read again & compare** to authorize a new read. The comparison checks the counts, sender threshold and proposal against the first snapshot. A new request ID alone does not indicate changed evidence. An interrupted read keeps the previous receipt identified as earlier evidence. Changing the selection clears it.

## When rules differ

The 4 pp receiver rule stays fixed. The original V2 report remains in conflict even if its own math is correct. A local preview shows what the result would be at 4 pp. Checking the acknowledgement and confirming the local rule enables two separate downloads.

* **Local V2 copy** uses unchanged rows and a rechecked 4 pp decision. A standalone copy does not document the sender's original policy.
* **Review record** uses `riskrca.policy-review.v1` and contains the original and local packets, both thresholds, source, available receipt IDs, browser timestamp and local-only decision. It is an unsigned record for human review. The V2 verifier accepts the individual packets, not this wrapper.

The same preview and confirmation apply to the CSV adapter and Second Look's strict 4 pp file mode. The CSV adapter asserts a single target, so equal counts can still yield a different submitted claim. Legacy V1 reports cannot use the strict V2 workflow. A confirmation changes no publisher policy, sends no message and moves no ticket.

## Local regression checks

Run in the agentic directory with Node 22+, Playwright and Chrome installed.

```sh
node --test tests/receipt.test.mjs
node tests/receipt-browser.mjs
node tests/protocol-dispatch-browser.mjs
node tests/exchange-browser.mjs --offline
node tests/compare-browser.mjs
node tests/claim-browser.mjs
```

The browser tests load the application code from disk on distinct browser origins. The chat test scripts a model's tool choice and reply, advances a browser clock for the timeout and pauses or fails requests to exercise interruption. It also edits a copied URL snapshot to test the change warning. It leaves the underlying publisher unchanged. These checks establish technical behavior only. They do not measure autonomous tool selection or outside adoption.
