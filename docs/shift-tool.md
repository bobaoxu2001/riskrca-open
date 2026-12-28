# Request a shift decision from your own site

[Try the working caller](https://riskrca-review.vercel.app/request/connect/?case=4). Choose **Find shift tool**, then **Open RiskRCA**. The first RiskRCA prompt names the requesting origin and asks before any shift record is read. The second shows what would be returned. Select **Keep private** to discard the decision or **Share decision** to send it to the caller.

| Shift | Expected response | Evidence |
| --- | --- | --- |
| 2 | CHECKED, Queue 2 | Revised totals and a fresh independent review |
| 4 | HOLD | The two windows cover 28 and 22 days |
| 1 | ASK | The recorded planner asks for clarification before any read |
| 20 | CHECKED, Queue 2 | Totals, policy and independent review |

## Portable browser kit

Copy [shift-client.mjs](../reviewer/request/shift-client.mjs) into a folder named `request/` on your HTTPS origin. Copy the unmodified [runtime directory](../runtime/) alongside that folder, including its subdirectories. Serve JavaScript modules as JavaScript. Permit `https://riskrca-open.vercel.app` in `connect-src` and `frame-src`. The browser must allow a user-opened popup and retain the opener channel. No reviewer data, build process or credentials are needed.

Call the module from an explicit user action. This example uses the runtime’s standard window prompt. The [Second Look page](../reviewer/request/connect/page.mjs) replaces it with its own button and independently checks the returned recommendation.

```js
import { requestShift } from './request/shift-client.mjs';
const start = document.querySelector('#start');
const output = document.querySelector('#result');
start.onclick = async () => {
  const controller = new AbortController();
  start.disabled = true;
  document.querySelector('#cancel').onclick = () => controller.abort();
  output.textContent = 'Checking shift 4…';
  try {
    const {state, receipt} = await requestShift({id: 4, signal: controller.signal});
    output.textContent = state === 'checked'
      ? JSON.stringify(receipt.result)
      : 'No recommendation · ' + state;
  } catch {
    output.textContent = 'No decision accepted.';
  } finally {
    start.disabled = false;
  }
};
```

## Authority and limits

- The kit fetches the main manifest, resolved graph and links, then discovers the catalog in a sandboxed frame. It registers only `website_investigate_shift` and invokes the published lead via the reference runner with a fixed one-call policy. The caller sends only `{"id":4}`. The schema permits integers 1 through 31. No permission flag, URL, prompt or business command is accepted.
- The [site action](../protocol-shift.mjs) uses the runtime's strongest confirmation class because reading from another site discloses the selected shift. A remote call requires a dedicated first-party window. Each request can read totals, dates and policy once each, then obtain a receiver calculation only for a complete recommendation. Rules or previously recorded model choices select fields. A guard can complete missing stale reads within permission after DONE. ASK stops the run. No inference provider is contacted by this kit.
- The binding includes the channel’s caller origin, shift ID, runtime request ID, one fresh receipt ID, record revision numbers and individual read IDs. The remote approval window expires after 110 seconds. The kit checks the response within that window. The expiry concerns accepting a new response. It cannot revoke information already shared. No count table, original handover, private workspace data or key crosses back in the decision.
- A successful transport can carry a refusal. Only `state === 'checked'` carries a recommendation. Never route from `ask`, `hold`, `declined`, `withheld`, `timeout`, `stopped`, `read_failed`, or a thrown error. A cancelled or interrupted read cannot be recalled. Never auto-retry. The signed-in identity of the source and data quality are unverified. All records are synthetic, all three public services are project-owned and receipts are unsigned. No ticket is moved.
- Second Look also compares complete answers with its own local snapshot. The portable module checks protocol structure and request binding only. A new caller must implement any independent business checks it needs.

## Reproduce

From the project root run `node --test tests/protocol-shift.test.mjs` and `node tests/protocol-shift-browser.mjs`. The browser test serves three project origins from disk. It also runs the kit on a fourth offline origin containing just the kit and runtime. Only `node tests/protocol-shift-browser.mjs --live` contacts the three project deployments. No model key is used. The legacy four-read client checks the extra capability and skips it. `node tests/peer-browser.mjs --chrome` exercises that policy against current and archived V6 and V8 graphs.
