// Second Look owns the caller policy. All graph definitions, example numbers and
// recommendations come from a separate origin after a per-run consent decision.
import { ActionBridgeClient, sameOriginAsset } from "./runtime/action-transport.js";
import { ActionRegistry } from "./runtime/actions.js";
import { AgentNetwork, validateNetwork } from "./runtime/kernel.js";
import { RemoteRegistry } from "./runtime/remote.js";
import { runAgent } from "./runtime/runner.js";
import { TraceBus } from "./runtime/trace.js";

export const PEER_ORIGIN = "https://riskrca-open.vercel.app";
const NETWORK = "riskrca";
const LEAD = "risk_lead";
const READS = Object.freeze({
  risk_lead: "website_inspect_case",
  verifier: "website_verify_evidence",
  attribution: "website_attribute_change",
  strategist: "website_review_strategy",
});
const TOOLS = Object.values(READS);
const AGENTS = Object.keys(READS);
const DISPATCH = "website_audit_dispatch";
const SHIFT = "website_investigate_shift";
const LOCAL_CHANGE = "website_open_case";
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
const sameNames = (actual, allowed) => Array.isArray(actual) && actual.length === allowed.length
  && allowed.every(name => actual.includes(name));
const fail = message => { throw new Error(message); };

function checkOrigin(origin) {
  const url = new URL(origin);
  const localTest = LOOPBACK.has(location.hostname) && LOOPBACK.has(url.hostname)
    && ["http:", "https:"].includes(url.protocol);
  if (origin !== url.origin || origin === location.origin || (origin !== PEER_ORIGIN && !localTest)) {
    fail("Choose the published RiskRCA origin for this cross-site check.");
  }
}

async function readJSON(url, signal) {
  const response = await fetch(url, {credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
    mode:"cors", cache:"no-store", signal});
  if (!response.ok || response.url !== url) fail("RiskRCA discovery failed for " + new URL(url).pathname);
  const text = await response.text();
  if (text.length > 128000) fail("Unexpectedly large network document.");
  return JSON.parse(text);
}

async function discover(origin, signal) {
  const {folder, name, key} = RemoteRegistry.peerOf(origin + "/" + NETWORK, location.origin);
  const manifest = await readJSON(folder + "/agent-manifest.json", signal);
  const matches = manifest.networks?.filter(n => n.name === name);
  const entry = matches?.[0];
  // V7 and V9 add separately authorized popup actions. This caller never
  // registers or invokes either action, or changes its original four-read policy.
  const extra = manifest.actions?.agentTools?.includes("audit_dispatch") ? [DISPATCH] : [];
  if (manifest.actions?.agentTools?.includes("investigate_shift") && extra.length) extra.push(SHIFT);
  if (matches?.length !== 1 || entry.front_man !== LEAD || manifest.actions?.version !== 1
      || manifest.coded_tools || manifest.allowed_peers?.length
      || manifest.peer_policy?.mode !== "closed"
      || !sameNames(manifest.actions.agentTools?.map(n => "website_" + n), [...TOOLS, LOCAL_CHANGE, ...extra])) {
    fail("RiskRCA published a different agent or capability set.");
  }
  const networkURL = sameOriginAsset(folder, entry.hocon);
  const bridgeURL = sameOriginAsset(folder, manifest.actions.bridge);
  if (networkURL !== origin + "/riskrca.network.json" || bridgeURL !== origin + "/bridge/action-bridge.html") {
    fail("Unexpected network or bridge location.");
  }
  const [config, links] = await Promise.all([
    readJSON(networkURL, signal), readJSON(folder + "/links.json", signal),
  ]);
  if (Object.keys(links.networks?.[name] ?? {}).length) fail("Linked sites are outside this review.");
  const network = new AgentNetwork(config, name);
  const validation = validateNetwork(network);
  if (validation.errors.length || validation.externals.length || validation.mcps.length
      || network.findFrontMan() !== LEAD || network.linkSlots.size || Object.keys(network.links).length
      || !sameNames(network.config.tools.map(t=>t.name), [...AGENTS, ...TOOLS, LOCAL_CHANGE, ...extra])) {
    fail("The RiskRCA graph failed local validation.");
  }
  // The graph names its page-local view switch, but a peer cannot call it.
  for (const agent of AGENTS) {
    const expected = agent === LEAD ? [READS[agent], ...AGENTS.slice(1), LOCAL_CHANGE, ...extra] : [READS[agent]];
    if (network.classifyTool(agent).kind !== "agent" || !sameNames(network.getAgentSpec(agent).tools, expected)) {
      fail("Unexpected delegation or tool in the published graph.");
    }
  }
  for (const tool of [...TOOLS, LOCAL_CHANGE, ...extra]) {
    const {kind,spec} = network.classifyTool(tool);
    if (kind !== "toolbox" || spec.toolbox !== tool || spec.args || spec.class) fail("Unexpected executable capability.");
  }
  return {network, manifest, bridgeURL, key, extra};
}

async function bridgeActions(client, origin, signal, extra) {
  // Use one sandboxed frame. No window fallback, authentication or remote writes.
  await client.connect(false, signal);
  signal.throwIfAborted();
  const catalog = await client.request("catalog");
  if (!Array.isArray(catalog) || !sameNames(catalog.map(t=>"website_" + t.name), [...TOOLS, ...extra])) {
    fail("The RiskRCA bridge did not offer exactly four public reads.");
  }
  const registry = new ActionRegistry();
  for (const item of catalog) {
    if (item.name === "investigate_shift") {
      const schema = item.inputSchema, id = schema?.properties?.id;
      if (item.effect !== "irreversible" || item.availability !== "bridge" ||
          item.slyData?.reads?.length || item.slyData?.writes?.length ||
          !sameNames(Object.keys(schema?.properties ?? {}), ["id"]) || !sameNames(schema.required, ["id"]) ||
          id?.type !== "integer" || id.minimum !== 1 || id.maximum !== 31 ||
          schema.additionalProperties !== false) fail("Unexpected shift permissions.");
      continue;
    }
    if (item.name === "audit_dispatch") {
      if (item.effect !== "irreversible" || item.availability !== "bridge" ||
          item.slyData?.reads?.length || item.slyData?.writes?.length ||
          !sameNames(Object.keys(item.inputSchema?.properties ?? {}), ["sample","mode"]) ||
          item.inputSchema?.additionalProperties !== false) fail("Unexpected protected read definition.");
      continue;
    }
    if (item.effect !== "read" || item.availability !== "bridge" ||
        item.slyData?.reads?.length || item.slyData?.writes?.length ||
        !sameNames(Object.keys(item.inputSchema?.properties ?? {}), ["id","threshold"]) ||
        item.inputSchema?.additionalProperties !== false) fail("Unexpected bridge permission or input.");
    registry.register({base:origin, network:NETWORK}, item, (args, {requestId}) => {
      signal.throwIfAborted();
      return client.request("execute", {name:item.name, args:{id:args.id,threshold:args.threshold}, requestId});
    });
  }
  return registry;
}

const answer = content => ({content, toolCalls:[]});

// A visitor-selected, deterministic router. The official runner performs each
// handoff, schema check and tool invocation. Only the verifier's actual coverage
// result decides whether an attribution tool is requested.
function makeRouter({origin, id, threshold, onStep, signal, trace, steps}) {
  const host = new URL(origin).host;
  const request = JSON.stringify({id,threshold});
  let sequence = 0;
  return {
    async chat({parentSpan, tools, messages}) {
      signal.throwIfAborted();
      const span = trace.spans.get(parentSpan);
      const agent = span?.agent;
      const tool = READS[agent];
      const allowed = agent === LEAD ? [tool, ...AGENTS.slice(1)] : [tool];
      const available = tools.map(t => t.function.name).filter(name=>name !== "render_cruse");
      if (span?.origin !== host || span?.network !== NETWORK || !AGENTS.includes(agent)
          || !sameNames(available, allowed)) fail("Agent origin or capability mismatch.");
      const call = (name, args) => {
        if (!available.includes(name)) fail("The requested public tool is unavailable.");
        return {content:"",toolCalls:[{id:"review-" + ++sequence,type:"function",
          function:{name,arguments:JSON.stringify(args)}}]};
      };
      const responses = messages.filter(m => m.role === "tool");
      if (!responses.length) return call(tool, {id,threshold});
      if (responses.length === 1) {
        const receipt = JSON.parse(responses[0].content);
        const result = receipt?.result;
        const expected = origin + "/" + NETWORK + "#" + tool.slice("website_".length);
        if (responses[0].name !== tool || receipt?.action !== expected || receipt.status !== "succeeded"
            || !receipt.requestId || result?.ok !== true || result.id !== id || result.threshold !== threshold
            || result.production_action_authorized !== false) fail("Missing or mismatched public tool receipt.");
        const step = {agent,tool,result,receipt};
        steps.push(step);
        await onStep(structuredClone(step));
        signal.throwIfAborted();
        if (agent === "verifier") return answer(JSON.stringify({complete:result.complete}));
        if (agent !== LEAD) return answer("Read complete.");
        return call("verifier", {request});
      }
      const child = JSON.parse(responses.at(-1).content);
      if (!child?.text || child.source?.agent !== responses.at(-1).name ||
          child.source.origin !== host || child.source.network !== NETWORK) fail("Agent handoff failed.");
      if (child.source.agent === "verifier") {
        const {complete} = JSON.parse(child.text);
        if (typeof complete !== "boolean") fail("Missing evidence coverage result.");
        return call(complete ? "attribution" : "strategist", {request});
      }
      if (child.source.agent === "attribution") return call("strategist", {request});
      if (child.source.agent !== "strategist") fail("Unexpected specialist response.");
      return answer("Public evidence collected.");
    },
  };
}

export async function runPeer({id, threshold = 2, consent, onStep = () => {},
                               origin = PEER_ORIGIN, signal, timeoutMs = 30000} = {}) {
  checkOrigin(origin);
  if (!["mix","drift","partial","offset","public"].includes(id) || !Number.isFinite(threshold) || threshold < 0 || threshold > 10) {
    throw new RangeError("Choose a public example and a threshold from 0 to 10 pp.");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw new RangeError("Invalid review deadline.");
  signal?.throwIfAborted();
  if (typeof consent !== "function" ||
      await consent({origin, network:NETWORK, id, threshold, tools:[...TOOLS]}) !== true) {
    throw new DOMException("Peer review declined.", "AbortError");
  }
  signal?.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort(new DOMException("Review cancelled.", "AbortError"));
  signal?.addEventListener("abort", stop, {once:true});
  const timer = setTimeout(() => controller.abort(new DOMException("RiskRCA did not finish in time.", "TimeoutError")), timeoutMs);
  const active = controller.signal;
  let client;
  async function collect() {
    const {network, manifest, bridgeURL, key, extra} = await discover(origin, active);
    active.throwIfAborted();
    client = new ActionBridgeClient(bridgeURL, "RiskRCA");
    const actions = await bridgeActions(client, origin, active, extra);
    const trace = new TraceBus();
    const steps = [];
    const llm = makeRouter({origin,id,threshold,onStep,signal:active,trace,steps});
    const context = {network,manifest,actions,trace,llm,isTop:false,frontMan:LEAD,maxSteps:6,
      baseOrigin:origin, displayOrigin:new URL(origin).host, history:[], slyData:{}};
    const response = await runAgent(context, LEAD, JSON.stringify({id,threshold}), null, [key]);
    const expected = steps[1]?.result.complete ? TOOLS : TOOLS.filter(t=>t !== READS.attribution);
    const tools = steps.map(step => step.tool);
    const observed = new URL(steps[0].receipt.action).origin;
    if (response.source?.origin !== new URL(observed).host || observed !== origin ||
        !sameNames(tools,expected) || tools.some((t,i)=>t!==expected[i])) fail("Incomplete remote investigation.");
    return {id,threshold,origin:observed,network:network.name,tools,steps,production_action_authorized:false};
  }
  try {
    return await Promise.race([collect(), new Promise((_,reject) => {
      active.addEventListener("abort",()=>reject(active.reason),{once:true});
    })]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort",stop);
    client?.dispose();
    if (!active.aborted) controller.abort();
  }
}
