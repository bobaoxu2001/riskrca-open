import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AgentNetwork, validateNetwork, ActionRegistry, TraceBus } from "../runtime/index.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { registerActions } from "../site-actions.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { GuidedPolicy, runGuided } from "../protocol-guided.mjs";
import { investigate } from "../evidence.mjs";

const json = async path => JSON.parse(await readFile(new URL("../" + path, import.meta.url)));
const manifest = await json("agent-manifest.json");
const entry = manifest.networks[0];
const config = await json(entry.hocon);
const scope = {base: "https://example.invalid", network: entry.name};
const base = scope.base;
const toolsByAgent = {
  risk_lead: ["website_inspect_case", "verifier", "attribution", "strategist", "website_open_case", "website_audit_dispatch", "website_investigate_shift"],
  verifier: ["website_verify_evidence"],
  attribution: ["website_attribute_change"],
  strategist: ["website_review_strategy"],
};

function context(bridge = false) {
  const actions = new ActionRegistry();
  (bridge ? registerBridge : registerActions)({register: def => actions.register(scope, def)});
  const network = new AgentNetwork(structuredClone(config), entry.name);
  return {network, manifest, actions, baseOrigin: base, displayOrigin: new URL(base).host,
    trace: new TraceBus(), isTop: !bridge, frontMan: entry.front_man, history: [],
    confirmWebsiteActions: async () => false};
}

async function table(ctx, name) {
  return (await buildToolTable(ctx, ctx.network.getAgentSpec(name), [], null)).toolByName;
}

async function invoke(ctx, agent, tool, args = {}) {
  return dispatchToolCall(ctx, (await table(ctx, agent)).get(tool), args, null, []);
}

function selection(t, id, threshold) {
  const state = {id, threshold, private: "never-return-me"};
  globalThis.riskRCA = {
    getState: () => ({...state}),
    selectCase: (id, threshold) => Object.assign(state, {id, threshold}),
  };
  t.after(() => { delete globalThis.riskRCA; });
  return state;
}

test("published graph is valid, resolved and tied to both discovery documents", async () => {
  const ctx = context();
  const validation = validateNetwork(ctx.network);
  assert.deepEqual(validation.errors, []);
  assert.equal(ctx.network.findFrontMan(), entry.front_man);
  assert.deepEqual(entry.sample_queries, config.metadata.sample_queries);
  assert.deepEqual(await json(".well-known/nsdeploy.json"), manifest.linking);
  assert.deepEqual(await json(".well-known/nsdeploy-agent.json"), manifest.agent_mcp);
  assert.deepEqual(await json("agent-mcp.json"), manifest.agent_mcp);
  assert.deepEqual((await json("links.json")).networks, {riskrca:{}});
  assert.equal(manifest.llm_router.mock, false);
  assert.deepEqual(manifest.allowed_peers, []);
  const catalog = ctx.actions.catalog(scope);
  assert.deepEqual(catalog.map(it => it.name).sort(), [...manifest.actions.agentTools].sort());
  for (const action of catalog) {
    assert.equal(action.availability, "local-only");
    assert.ok(manifest.actions.effects[action.effect].includes(action.name));
  }
  for (const [agent, expected] of Object.entries(toolsByAgent)) {
    const actual = await table(ctx,agent);
    assert.deepEqual([...actual.keys()], [...expected, "render_cruse"]);
  }
});

test("public reads never change the selected view or return private fields", async t => {
  const state = selection(t, "drift", 5);
  const original = {...state};
  const ctx = context();
  for (const [agent, [tool]] of Object.entries(toolsByAgent)) {
    for (const [id,threshold] of [["mix",0],["partial",10],["drift",4.5]]) {
      const {status, result} = await invoke(ctx, agent, tool, {id, threshold});
      assert.equal(status, "succeeded");
      assert.equal(result.id, id);
      assert.equal(result.threshold, threshold);
      assert.equal(result.production_action_authorized, false);
      assert.ok(!JSON.stringify(result).includes(state.private));
    }
    const current = (await invoke(ctx, agent, tool)).result;
    assert.equal(current.id,"drift");
    assert.equal(current.threshold,5);
  }
  assert.deepEqual(state,original);
});

test("a custom workspace cannot leak into model reads or bridge defaults", async t => {
  const state = selection(t, "custom", 8.75);
  const ctx = context();
  const peer = context(true);
  for (const [agent, [tool]] of Object.entries(toolsByAgent)) {
    assert.equal((await invoke(ctx, agent, tool)).result.ok, false);
    const publicResult = (await invoke(ctx, agent, tool, {id:"partial"})).result;
    assert.equal(publicResult.threshold,2);
    const remote = (await invoke(peer, agent, tool)).result;
    assert.equal(remote.id, "mix");
    assert.equal(remote.threshold,2);
    assert.ok(!JSON.stringify(remote).includes(state.private));
    for (const bad of [{id:"custom"},{id:"other"},{threshold:-0.01},{threshold:11},{rows:[]}]) {
      await assert.rejects(invoke(ctx, agent, tool, bad), /Invalid|Unexpected/);
      await assert.rejects(invoke(peer, agent, tool, bad), /Invalid|Unexpected/);
    }
  }
  assert.equal(peer.actions.catalog(scope).length,6);
  for (const item of peer.actions.entries.values()) {
    assert.equal(item.effect,["audit_dispatch","investigate_shift"].includes(item.name)?"irreversible":"read");
    assert.equal(item.availability,"bridge");
    assert.deepEqual(item.callerOrigins,["*"]);
    assert.deepEqual(item.slyData,{reads:[],writes:[]});
  }
  assert.equal((await table(peer,"risk_lead")).has("website_open_case"),false);
});

test("only an approved, schema-valid local view switch can change the page", async t => {
  const state = selection(t,"mix",2);
  const original = {...state};
  const ctx = context();
  const open = args => invoke(ctx,"risk_lead","website_open_case",args);
  const args = {id:"drift",threshold:3};
  ctx.confirmWebsiteActions = undefined;
  assert.equal((await table(ctx,"risk_lead")).has("website_open_case"),false);
  ctx.confirmWebsiteActions = async () => false;
  assert.equal((await open(args)).status, "cancelled");
  let reviews = 0;
  ctx.confirmWebsiteActions = async items => {
    reviews++;
    assert.equal(items.length,1);
    assert.equal(items[0].origin,base);
    assert.deepEqual(items[0].arguments,args);
    return true;
  };
  for (const bad of [{}, {id:"mix"}, {id:"custom",threshold:2}, {...args, threshold:20}, {...args, threshold:4.25}, {...args, rows:[]}]) {
    await assert.rejects(open(bad),/Invalid|Missing|Unexpected/);
  }
  assert.equal(reviews,0);
  assert.deepEqual(state,original);
  const receipt = await open(args);
  assert.equal(receipt.status,"succeeded");
  assert.deepEqual(receipt.result,{ok:true,...args,production_action_authorized:false});
  assert.deepEqual(state,{...original,...args});
  assert.equal(reviews,1);
});

test("a stale UI after a requested switch yields unknown, never a false success", async t => {
  selection(t,"mix",2);
  const ctx = context();
  ctx.confirmWebsiteActions = async () => true;
  globalThis.riskRCA.selectCase = () => {};
  const receipt = await invoke(ctx,"risk_lead","website_open_case",{id:"drift",threshold:5});
  assert.equal(receipt.status,"unknown");
  assert.match(receipt.error,/Could not verify/);
});

for (const [id, threshold, verdict] of [
  ["mix",2,"MIX_SHIFT"], ["drift",2,"RATE_SHIFT"], ["drift",5,"MONITOR"], ["partial",2,"INSUFFICIENT"], ["offset",2,"MONITOR"], ["public",2,"RATE_SHIFT"],
]) {
  test("guided runtime delegates from actual evidence: " + id + " / " + verdict, async t => {
    const state = selection(t,"custom",7);
    const ctx = context();
    const callbacks = [];
    ctx.llm = new GuidedPolicy(ctx.trace,id,threshold, async step => {
      await new Promise(resolve => setTimeout(resolve,1));
      callbacks.push(step);
    });
    const response = await runAgent(ctx,ctx.frontMan,"Inspect public " + id,null,[]);
    const expected = investigate(id,{threshold});
    const agents = Object.keys(toolsByAgent).filter(a => a !== "attribution" || expected.complete);
    assert.deepEqual(callbacks,ctx.llm.steps);
    assert.deepEqual(callbacks.map(s=>s.agent),agents);
    const spans = [...ctx.trace.spans.values()];
    assert.deepEqual(spans.filter(s=>s.kind === "agent").map(s=>s.agent),agents);
    assert.ok(spans.every(s => s.status === "ok"));
    for (const {agent,tool,result} of callbacks) {
      assert.equal(tool,toolsByAgent[agent][0]);
      assert.equal(result.id,id);
      assert.equal(result.threshold,threshold);
      assert.equal(result.production_action_authorized,false);
    }
    assert.equal(callbacks[1].result.verdict, verdict);
    assert.equal(callbacks.at(-1).result.action,expected.action);
    assert.ok(response.text.includes(expected.action));
    assert.equal(state.id,"custom");
  });
}

test("guided investigations refuse invalid examples before loading a network",async () => {
  for (const [id,threshold] of [["custom",2],["other",2],["mix",Infinity],["mix","3"]]) {
    await assert.rejects(runGuided(id,threshold),RangeError);
  }
});

test("experimental WebMCP registers four isolated public reads once, even with concurrent starts", async t => {
  const {registerWebMCP} = await import("../protocol-webmcp.mjs");
  selection(t, "custom", 7.5);
  assert.deepEqual(await registerWebMCP({}),[]);
  const tools = [];
  const context = {registerTool: async tool => tools.push(tool)};
  const [first,second] = await Promise.all([registerWebMCP(context),registerWebMCP(context)]);
  assert.deepEqual(first,second);
  assert.deepEqual(first,manifest.actions.effects.read.map(name => "riskrca_" + name));
  assert.equal(tools.length,4);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint,true);
    const receipt = await tool.execute({});
    assert.equal(receipt.id,"mix");
    assert.equal(receipt.threshold,2);
    assert.equal(receipt.production_action_authorized,false);
    assert.ok(!JSON.stringify(receipt).includes("never-return-me"));
    assert.equal((await tool.execute({id:"partial",threshold:0})).id, "partial");
    assert.equal((await tool.execute({id:"custom"})).ok,false);
    assert.equal((await tool.execute({id:"mix",rows:[]})).ok,false);
    assert.equal((await tool.execute({id:"drift",threshold:"4"})).ok,false);
    assert.equal((await tool.execute({}, {signal:AbortSignal.abort()})).ok,false);
  }
  assert.deepEqual(await registerWebMCP({registerTool:()=>{ throw new Error("Unsupported"); }}),[]);
});

test("Dispatch requires a real confirmation window, never caller-supplied approval or a policy override",async()=>{
  const args={sample:731,mode:"proposal"};
  for (const peer of [false,true]) {
    const ctx=context(peer);
    ctx.confirmWebsiteActions=async()=>true;
    const call=args=>invoke(ctx,"risk_lead","website_audit_dispatch",args);
    for(const bad of [{},{...args,mode:"live"},{...args,sample:10000},{...args,sample:1.5},
        {...args,consent:true},{...args,threshold:3},{...args,origin:"https://other.invalid"},
        {...args,requestId:"approved"},{...args,rows:[]}]) {
      await assert.rejects(call(bad),/Missing|Invalid|Unexpected/);
    }
    assert.deepEqual((await call(args)).result,{ok:false,reason:"window_required",production_action_authorized:false});
  }
});
