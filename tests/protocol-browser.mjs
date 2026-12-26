// Run with a local server from agentify-website. See PROTOCOL.md.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve("playwright", {paths:[process.cwd(), fileURLToPath(new URL("../../frontend/", import.meta.url))]}));
const base = new URL(process.argv[2] || "http://127.0.0.1:8080/");
assert.equal(base.hostname, "127.0.0.1", "Use the local 127.0.0.1 server.");
const peer = new URL(base);
peer.hostname = "localhost";
const allowed = new Set([base.origin,peer.origin]);
const experimental = process.argv.includes("--webmcp");
const browser = await chromium.launch(experimental ? {args:["--enable-experimental-web-platform-features"]} : {});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("requestfailed",req=>console.error("Failed",req.url(),req.failure()));
  page.on("console",msg=>{ if(msg.type()==="error") console.error(msg.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (!allowed.has(url.origin)) {
      errors.push("Unexpected outside request to " + url.origin);
      return route.abort();
    }
    return route.continue();
  });

  await page.goto(peer.href + "agent-manifest.json");
  const bridged = await page.evaluate(async origin => {
    const {Engine} = await import("./runtime/engine.js");
    const {GuidedPolicy} = await import("./protocol-guided.mjs");
    const engine = new Engine({originUrl: location.origin});
    await engine.loadTop();
    // The test acts as a caller that has already approved this one peer.
    const session = await engine.resolveRemote(origin + "/riskrca", [], null, {allowed_peers:[origin]});
    session.llm = new GuidedPolicy(engine.trace, "mix", 2);
    const {result, slyData} = await session.invoke({user_message:{text:"Check mix."}});
    const catalog = engine.actions.catalog({base:origin, network:"riskrca"});
    const steps = session.llm.steps.map(a => a.tool);
    session.llm = new GuidedPolicy(engine.trace, "partial", 0);
    const incomplete = await session.invoke({user_message:{text:"Check partial."}});
    return {
      reads: catalog.map(a => [a.name, a.effect]),
      steps, text:result.text, slyData,
      incomplete: {tools:session.llm.steps.map(a=>a.tool), text:incomplete.result.text},
      resultOrigins: engine.trace.events.filter(e=>e.kind==="agent_result").map(e=>e.origin),
    };
  }, base.origin);
  assert.equal(bridged.reads.length,4);
  assert.ok(bridged.reads.every(([,effect])=>effect === "read"));
  assert.deepEqual(bridged.steps,["website_inspect_case","website_verify_evidence","website_attribute_change","website_review_strategy"]);
  assert.match(bridged.text,/\+8\.00 pp/);
  assert.deepEqual(bridged.slyData,{});
  assert.deepEqual(bridged.incomplete.tools,["website_inspect_case","website_verify_evidence","website_review_strategy"]);
  assert.match(bridged.incomplete.text,/Attribution is blocked/);
  assert.equal(bridged.resultOrigins.length,7);
  assert.ok(bridged.resultOrigins.every(o=>o===base.host));
  console.log("PASS · Caller fetched and executed the remote graph with four read-only iframe tools");

  await page.goto(base.href);
  await page.waitForFunction(()=>window.__nsweb?.engine && window.riskRCA?.getState, null, {timeout:10000});
  if (experimental) {
    const native = await page.evaluate(async () => {
      const api = document.modelContext;
      if (!api?.getTools || !api?.executeTool) return null;
      const list = (await api.getTools()).filter(t=>t.name.startsWith("riskrca_"));
      const outputs = [];
      for (const tool of list) {
        let result;
        // Earlier Chromium versions accepted a serialized arguments object.
        try {
          result = await api.executeTool(tool, {id:"drift"});
        } catch (err) {
          if (!/parse input/.test(err.message)) throw err;
          result = await api.executeTool(tool, JSON.stringify({id:"drift"}));
        }
        const value = typeof result === "string" ? JSON.parse(result) : result;
        outputs.push({name:tool.name, read:tool.annotations.readOnlyHint, id:value.id, delta:value.delta});
      }
      return outputs;
    });
    assert.equal(native?.length,4,"This test requires a WebMCP-capable Chromium build.");
    assert.ok(native.every(output=>output.read && output.id==="drift" && output.delta===4));
    assert.equal(new Set(native.map(tool=>tool.name)).size,4);
    console.log("PASS · Native experimental WebMCP exposed four unique, callable public reads");
  }
  const local = await page.evaluate(async () => {
    const { runGuided } = await import("./protocol-guided.mjs");
    const before = window.riskRCA.getState();
    const outcomes = [];
    for (const id of ["mix","drift","partial","offset","public"]) {
      const record = await runGuided(id, 2);
      outcomes.push([record.steps.length, record.steps.at(-1).result.verdict]);
    }
    return {before, after:window.riskRCA.getState(), outcomes};
  });
  assert.deepEqual(local.before,local.after);
  assert.deepEqual(local.outcomes,[[4,"MIX_SHIFT"],[4,"RATE_SHIFT"],[3,"INSUFFICIENT"],[4,"MONITOR"],[4,"RATE_SHIFT"]]);
  console.log("PASS · Guided policy ran all five cases without a provider, skipping incomplete attribution");

  for (const choice of ["Keep current case","Escape","Switch case"]) {
    const pending = page.evaluate(async () => {
      const e = window.__nsweb.engine;
      const scope = {base:e.top.base, network:"riskrca"};
      const action = e.actions.catalog(scope).find(a => a.name === "open_case");
      const plan = e.actions.prepare({kind:"action", action:action.ref, arguments:{id:"drift",threshold:4.5}});
      const result = await e.actions.execute(plan,e.onActionConfirm,"review-test");
      return {state:window.riskRCA.getState(),receipt:result?.[0] ?? null};
    });
    const dialog = page.getByRole("dialog",{name:"Switch the displayed case?"});
    await dialog.waitFor({state:"visible"});
    const content = await dialog.innerText();
    assert.ok(content.includes(base.origin) && content.includes("drift") && content.includes("4.5 pp"));
    if (choice === "Escape") await page.keyboard.press("Escape");
    else await dialog.getByRole("button",{name:choice,exact:true}).click();
    const {state,receipt} = await pending;
    if (choice === "Switch case") {
      assert.equal(receipt.status,"succeeded");
      assert.equal(state.id,"drift");
      assert.equal(state.threshold,4.5);
      assert.equal(await page.locator("#threshold").inputValue(),"4.5");
      assert.match(await page.locator("#caseName").innerText(),/drift/i);
    } else {
      assert.equal(receipt,null);
      assert.deepEqual(state,local.before);
    }
  }
  const markers=await page.evaluate(async()=>{
    const {engine}=window.__nsweb;
    const {GuidedPolicy}=await import('./protocol-guided.mjs');
    const note=document.querySelector('#turnEvidence');
    const original=engine.top.llm;
    try {
      engine.top.llm=new GuidedPolicy(engine.trace,'mix',2);
      await engine.runTurn('Check the mix example.');
      const withReads=note.textContent;
      engine.top.llm={chat:async()=>({content:'An answer without a tool call.',toolCalls:[]})};
      await engine.runTurn('Answer without using tools.');
      const withoutReads=note.textContent;
      document.querySelector('#ns-newchat').click();
      return {withReads,withoutReads,cleared:note.hidden&&!note.textContent};
    } finally {engine.top.llm=original;}
  });
  assert.match(markers.withReads,/mix at 2 pp · counts, checks, breakdown, strategy/);
  assert.match(markers.withReads,/Recomputed from public counts .*9% → 16%/);
  assert.doesNotMatch(markers.withoutReads,/Recomputed/);
  assert.match(markers.withoutReads,/No confirmed case read/);
  assert.ok(markers.cleared);
  await page.locator('#tips').click();
  await page.locator('[data-prompt]').filter({hasText:"drift at a 5 pp"}).click();
  assert.match(await page.locator('#ns-input').inputValue(),/drift/);
  assert.equal(await page.locator('#turnEvidence').isHidden(),true);
  console.log('PASS · Chat marks evidence per turn, flags a tool-free response and stages a question without sending');
  assert.deepEqual(errors,[]);
  console.log("PASS · Switch requires confirmation, both cancel paths preserve the old view and the selected case updates visibly");
} finally {
  await browser.close();
}
