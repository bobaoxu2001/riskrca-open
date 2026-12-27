// End-to-end browser smoke test of the two deployments, in a clean Chrome
// profile. It uses the visible consent control and checks actual UI receipts.
// Run with Playwright 1.62.1 and Google Chrome: node tests/live-pair.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { verify } from "../reviewer/verify.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve("playwright", {
  paths: [process.cwd(), fileURLToPath(new URL("../../frontend/", import.meta.url))],
}));
const reviewer = "https://riskrca-review.vercel.app";
const publisher = "https://riskrca-open.vercel.app";
const discovery = ["/agent-manifest.json", "/riskrca.network.json", "/links.json", "/bridge/action-bridge.html"];
const actions = [
  ["risk_lead", "website_inspect_case"],
  ["verifier", "website_verify_evidence"],
  ["attribution", "website_attribute_change"],
  ["strategist", "website_review_strategy"],
];
// Exercise the default cases and the edges of both the aggregate alert and
// the adjusted group screen. A zero threshold still needs interval support.
const runs = [
  ["mix",2,"MIX_SHIFT","CHECK_MIX"],
  ["drift",2,"RATE_SHIFT","REVIEW_RATES"],
  ["drift",4,"RATE_SHIFT","REVIEW_RATES"],
  ["partial",2,"INSUFFICIENT","GATHER_DATA"],
  ["offset",2,"MONITOR","REVIEW_SEGMENTS"],
  ["public",2,"RATE_SHIFT","REVIEW_RATES"],
  ["offset",0,"MONITOR","REVIEW_SEGMENTS"],
  ["public",3.5,"RATE_SHIFT","REVIEW_RATES"],
  ["public",4,"MONITOR","REVIEW_SEGMENTS"],
  ["drift",4.5,"MONITOR","REVIEW_SEGMENTS"],
  ["mix",7.5,"MONITOR","MONITOR"],
];

const browser = await chromium.launch({channel:"chrome"});
try {
  const context = await browser.newContext({serviceWorkers:"block", reducedMotion:"reduce"});
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  const violations = [];
  const receiptIds = new Set();
  const successful = new Set();
  let approved = false;
  page.on("pageerror", () => violations.push("Unhandled error on the reviewer page"));
  context.on("page", () => violations.push("Unexpected additional window"));
  await context.route("**/*", route => {
    const request = route.request();
    const {origin} = new URL(request.url());
    const headers = request.headers();
    if (request.method() !== "GET" || headers.authorization || headers.cookie ||
        (origin !== reviewer && !(origin === publisher && approved))) {
      violations.push(origin === publisher && !approved
        ? "Contacted RiskRCA outside an approved run"
        : "Unexpected destination, credentials or write");
      return route.abort();
    }
    return route.continue();
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === publisher && response.ok()) successful.add(url.pathname);
  });

  const home = await page.goto(reviewer + "/", {waitUntil:"networkidle"});
  assert.ok(home?.ok(), "Reviewer deployment unavailable");
  assert.equal(new URL(page.url()).origin,reviewer);
  assert.deepEqual(violations, []);
  assert.equal(successful.size,0);
  console.log("PASS · The public reviewer opened without contacting the publisher");

  for (const [id,threshold,verdict,action] of runs) {
    successful.clear();
    await page.locator("#case").selectOption(id);
    await page.locator("#threshold").selectOption(String(threshold));
    const connect = page.locator("#connect");
    await connect.click({trial:true});
    assert.equal(await page.locator("#threshold").inputValue(),String(threshold));
    const selection = new URLSearchParams(new URL(page.url()).hash.slice(1));
    assert.equal(selection.get("case"),id);
    assert.equal(selection.get("threshold"),String(threshold));
    assert.deepEqual(violations, []);
    assert.equal(successful.size,0,"Example selection must stay local");
    approved = true;
    try {
      await connect.click();
      await page.locator('#outcome[data-state="verified"]').waitFor({state:"visible"});
    } finally {
      approved = false;
    }
    for (const file of discovery) assert.ok(successful.has(file), "Missing approved request for " + file);
    assert.equal(await page.locator("iframe").count(),0,"The peer bridge should be closed after collection");
    const expected = actions.filter(([agent]) => id !== "partial" || agent !== "attribution");
    const items = page.locator("details[data-tool]");
    assert.equal(await items.count(),expected.length);
    const steps = [];
    for (const [index, [agent,tool]] of expected.entries()) {
      const item = items.nth(index);
      assert.equal(await item.getAttribute("data-tool"),tool);
      const receipt = JSON.parse(await item.locator("pre").textContent());
      assert.equal(receipt.status,"succeeded");
      assert.equal(receipt.action,publisher + "/riskrca#" + tool.slice("website_".length));
      assert.ok(receipt.requestId && !receiptIds.has(receipt.requestId),"Missing or reused action receipt");
      receiptIds.add(receipt.requestId);
      assert.equal(receipt.result.id,id);
      assert.equal(receipt.result.threshold,threshold);
      assert.equal(receipt.result.production_action_authorized,false);
      steps.push({agent,tool,result:receipt.result,receipt});
    }
    const checked = verify(steps,{id,threshold});
    assert.ok(checked.peerOK,"The checked-out verifier rejected the deployed receipts");
    assert.equal(checked.computed.verdict,verdict);
    assert.equal(checked.computed.action,action);
    assert.equal(checked.computed.masked,action==="REVIEW_SEGMENTS");
    if (id !== "partial") {
      assert.equal(await page.locator("#experiment").getAttribute("data-state"),"matched");
      await page.locator("#challenge").click();
      await page.locator('#experiment[data-state="rejected"]').waitFor({state:"visible"});
      const totals = await page.locator("#comparison tbody tr:last-child td").allTextContents();
      assert.equal(totals.length,2);
      assert.equal(totals[0],totals[1],"The challenged split must preserve the total");
      assert.equal(await page.locator("#outcome").getAttribute("data-state"),"verified");
      // NYC maps the nearest 1/8-pp tick to its unrounded composition
      // effect. Every other case has an exact half-point allocation.
      const step=id==="public"?0.125:0.5;
      const expectedTick=Math.round(checked.computed.mix/step)*step;
      const slider=page.locator("#allocation");
      assert.equal(Number(await slider.getAttribute("step")),step);
      const matches=[];
      for(let tick=-2;tick<=10;tick+=step){
        const result=await slider.evaluate((slider,x)=>{
          slider.value=String(x);
          slider.dispatchEvent(new Event("input",{bubbles:true}));
          const cells=document.querySelectorAll("#comparison tbody tr:last-child td");
          return {state:document.querySelector("#experiment").dataset.state,
            tick:slider.valueAsNumber,actual:cells[0].textContent,claimed:cells[1].textContent};
        },tick);
        assert.equal(result.tick,tick);
        assert.equal(result.actual,result.claimed,"Every allocation must preserve the total");
        assert.equal(result.state,tick===expectedTick?"matched":"rejected");
        if(result.state==="matched")matches.push(tick);
      }
      assert.deepEqual(matches,[expectedTick]);
      await page.locator("#challenge").click();
      assert.equal(await page.locator("#experiment").getAttribute("data-state"),"matched");
    } else {
      assert.equal(await page.locator("#challenge").count(),0);
    }
    assert.deepEqual(violations, []);
    console.log("PASS · " + id + " · " + threshold + " pp · " + action + " · " + steps.length + " live receipts verified · " +
      (id === "partial" ? "attribution withheld" : "incorrect contribution split rejected locally"));
  }
} finally {
  await browser.close();
}
