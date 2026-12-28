// Run with a local server from agentify-website. See PROTOCOL.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const recorded = JSON.parse(readFileSync(new URL("../docs/model-4b.json",import.meta.url)));
const trial = name => recorded.trials.find(t=>t.test===name);

// Replay only the recorded model choices. The local runtime must run the actual
// tools and emit fresh receipts for every assertion. No recorded prose or
// receipt is injected into the trace.
async function chatReads(page, run) {
  return page.evaluate(async ({prompt,rounds})=>{
    const {engine}=window.__nsweb;
    const original=engine.top.llm;
    const note=document.querySelector('#turnEvidence');
    let seq=0;
    try {
      engine.top.llm={async chat({parentSpan}){
        const agent=engine.trace.spans.get(parentSpan)?.agent;
        const index=rounds.findIndex(r=>r.agent===agent);
        if(index<0)throw new Error('Unexpected generation for '+agent);
        const [round]=rounds.splice(index,1);
        return {content:round.calls.length?'':'Read complete.',toolCalls:round.calls.map(c=>({
          id:'replay-'+(++seq),type:'function',function:{name:c.name,arguments:JSON.stringify(c.arguments)},
        }))};
      }};
      await engine.runTurn(prompt);
      if(rounds.length)throw new Error('Missing agent calls from test replay');
      return {text:note.textContent,caution:note.classList.contains('caution'),
        base:engine.top.base, references:note.querySelectorAll('.recomputed').length};
    } finally {engine.top.llm=original;}
  },{prompt:run.prompt,rounds:run.rounds});
}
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
  assert.equal(bridged.reads.length,6);
  assert.equal(bridged.reads.filter(([,effect])=>effect==="read").length,4);
  assert.deepEqual(bridged.reads.find(([name])=>name==="investigate_shift"),["investigate_shift","irreversible"]);
  assert.deepEqual(bridged.reads.find(([name])=>name==="audit_dispatch"),["audit_dispatch","irreversible"]);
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

  const shift=()=>page.evaluate(async()=>{
    const e=window.__nsweb.engine;
    const action=e.actions.catalog({base:e.top.base,network:"riskrca"}).find(a=>a.name==="investigate_shift");
    const plan=e.actions.prepare({kind:"action",action:action.ref,arguments:{id:4}});
    return (await e.actions.execute(plan,e.onActionConfirm,"shift-test"))?.[0]?.result;
  });
  const shiftRequest=shift();
  await page.click("#shift-decline");
  assert.equal((await shiftRequest).reason,"declined");
  assert.equal((await shift()).reason,"duplicate_or_busy");
  assert.equal(await page.locator("#shift-permission").count(),0);
  console.log("PASS · Local shift permission declined, repeated invocation stopped");
  const dispatch=()=>page.evaluate(async()=>{
    const e=window.__nsweb.engine;
    const scope={base:e.top.base,network:"riskrca"};
    const action=e.actions.catalog(scope).find(a=>a.name==="audit_dispatch");
    const plan=e.actions.prepare({kind:"action",action:action.ref,arguments:{sample:731,mode:"proposal"}});
    return (await e.actions.execute(plan,e.onActionConfirm,"dispatch-test"))?.[0]?.result;
  });
  const denied=dispatch();
  await page.click("#dispatch-decline");
  assert.equal((await denied).reason,"declined");
  assert.equal((await dispatch()).reason,"duplicate_or_busy");
  assert.equal(await page.locator("#dispatch-permission").count(),0);
  console.log("PASS · Dispatch declined and a repeated ID stopped without a new request");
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
  const counts=await chatReads(page,trial('natural'));
  assert.match(counts.text,/mix at 2 pp · counts only\. No evidence checks confirmed/);
  assert.equal(counts.caution,true);
  const check=page.locator('#turnEvidence .local-check');
  const fresh=page.locator('#turnEvidence .local-check-result');
  const savedState=()=>page.evaluate(()=>({
    view:window.riskRCA.getState(),history:window.__nsweb.engine.history,
    calls:window.__nsweb.engine.trace.events.length,
    timeline:document.querySelector('#timeline').textContent,
    decision:document.querySelector('#action').textContent,
  }));
  for(const [id,threshold,expected] of [
    ['mix',2,/4 reads · MIX_SHIFT\. Check the change in traffic composition/],
    ['partial',3.5,/3 reads · INSUFFICIENT\. Attribution skipped\. Complete collection/],
    ['drift',5,/4 reads · MONITOR\. Review the flagged groups/],
  ]){
    if(id!=='mix')await chatReads(page,{
      // Use only the tool receipt, even if the prompt and workspace disagree.
      prompt:'Inspect mix at 2 pp.',
      rounds:[{agent:'risk_lead',calls:[{name:'website_inspect_case',arguments:{id,threshold}}]},
        {agent:'risk_lead',calls:[]}],
    });
    const key=id+' at '+threshold+' pp';
    const before=await savedState();
    assert.deepEqual(before.view,{id:'drift',threshold:4.5});
    assert.equal(await check.textContent(),'Run rule-based check · '+key);
    assert.equal(await fresh.count(),0);
    await check.click({timeout:3000});
    const result=await fresh.innerText({timeout:4000});
    assert.ok(result.startsWith('Separate rule-based check · '+key));
    assert.match(result,expected);
    assert.match(await page.locator('#turnEvidence').textContent(),/counts only\. No evidence checks confirmed/);
    assert.deepEqual(await savedState(),before);
  }
  const partial=await chatReads(page,trial('partial'));
  assert.equal(await check.count(),0);
  assert.equal(await fresh.count(),0);
  assert.match(partial.text,/partial at 2 pp · counts, checks, attribution withheld, strategy/);
  assert.match(partial.text,/Incomplete coverage\. Withhold attribution/);
  assert.doesNotMatch(partial.text,/breakdown/);
  assert.equal(partial.caution,true);
  const unverified=await chatReads(page,{
    prompt:'Inspect the change without verification.',
    rounds:[
      {agent:'risk_lead',calls:[{name:'website_inspect_case',arguments:{id:'mix',threshold:2}},
        {name:'attribution',arguments:{request:'mix at 2 pp'}}]},
      ...trial('mix').rounds.filter(r=>r.agent==='attribution'),
      {agent:'risk_lead',calls:[]},
    ],
  });
  assert.match(unverified.text,/counts, breakdown\. No evidence checks confirmed/);
  assert.equal(unverified.caution,true);
  const refused=await chatReads(page,{
    prompt:'Review a valid and an invalid query together.',
    rounds:[
      {agent:'risk_lead',calls:[{name:'website_inspect_case',arguments:{id:'mix'}},
        {name:'website_inspect_case',arguments:{id:'custom'}}]},
      {agent:'risk_lead',calls:[]},
    ],
  });
  assert.match(refused.text,/Some reads could not be confirmed/);
  assert.equal(refused.references,1);
  assert.equal(refused.caution,true);
  const markers=await page.evaluate(async()=>{
    const {engine}=window.__nsweb;
    const {GuidedPolicy}=await import('./protocol-guided.mjs');
    const note=document.querySelector('#turnEvidence');
    const original=engine.top.llm;
    try {
      engine.top.llm=new GuidedPolicy(engine.trace,'mix',2);
      await engine.runTurn('Check the mix example.');
      const withReads=note.textContent;
      const completeCaution=note.classList.contains('caution');
      engine.top.llm=new GuidedPolicy(engine.trace,'partial',2);
      await engine.runTurn('Review partial coverage.');
      const skipped=note.textContent;
      const incompleteCaution=note.classList.contains('caution');
      engine.top.llm={chat:async()=>({content:'An answer without a tool call.',toolCalls:[]})};
      await engine.runTurn('Answer without using tools.');
      const withoutReads=note.textContent;
      document.querySelector('#ns-newchat').click();
      return {withReads,withoutReads,completeCaution,skipped,incompleteCaution,cleared:note.hidden&&!note.textContent};
    } finally {engine.top.llm=original;}
  });
  assert.match(markers.withReads,/mix at 2 pp · counts, checks, breakdown, strategy/);
  assert.match(markers.withReads,/Recomputed from public counts .*9% → 16%/);
  assert.equal(markers.completeCaution,false);
  assert.match(markers.skipped,/partial at 2 pp · counts, checks, strategy/);
  assert.doesNotMatch(markers.skipped,/breakdown|attribution withheld/);
  assert.equal(markers.incompleteCaution,true);
  assert.doesNotMatch(markers.withoutReads,/Recomputed/);
  assert.match(markers.withoutReads,/No confirmed case read/);
  assert.equal(await check.count(),0);
  assert.ok(markers.cleared);
  await page.locator('#tips').click();
  await page.locator('[data-prompt]').filter({hasText:"drift at a 5 pp"}).click();
  assert.match(await page.locator('#ns-input').inputValue(),/drift/);
  assert.equal(await page.locator('#turnEvidence').isHidden(),true);
  console.log('PASS · Chat marks evidence per turn, flags a tool-free response and stages a question without sending');
  console.log('PASS · Actual reads distinguish counts only, missing checks, refused reads, skipped and withheld attribution');
  console.log('PASS · Fresh checks use only the confirmed pair and leave the chat and workspace unchanged');
  // Serve the very same site at a nested path, preserving the browser URL.
  // This exercises the actual manifest, action scope and chat overlay together.
  const nested=new URL("demo/risk/",base);
  await page.route(nested.href+"**",async route=>{
    const relative=route.request().url().slice(nested.href.length);
    const asset=new URL(relative || "index.html",base);
    assert.equal(asset.origin,base.origin);
    await route.fulfill({response:await route.fetch({url:asset.href})});
  });
  await page.goto(nested.href);
  await page.waitForFunction(()=>window.__nsweb?.engine?.top?.network&&document.querySelector('#turnEvidence'));
  const scoped=await chatReads(page,trial('mix'));
  assert.equal(scoped.base,nested.href.slice(0,-1));
  assert.match(scoped.text,/mix at 2 pp · counts, checks, breakdown, strategy/);
  assert.equal(scoped.references,1);
  assert.equal(scoped.caution,false);
  console.log('PASS · A nested deployment recognizes the four reads from its own manifest folder');
  assert.deepEqual(errors,[]);
  console.log("PASS · Switch requires confirmation, both cancel paths preserve the old view and the selected case updates visibly");
} finally {
  await browser.close();
}
