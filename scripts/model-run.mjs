// Read-only offline run of the published graph. Model choices are made by MLX.
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {AgentNetwork, validateNetwork, ActionRegistry, TraceBus} from '../runtime/index.js';
import {runAgent, DeadlineClock} from '../runtime/runner.js';
import {collaboration, investigationQuestion} from '../model-collaboration.mjs';
import {registerActions} from '../site-actions.js';

const named = (id,threshold) => [id,threshold,`For ${id} at ${threshold} pp, use website_inspect_case, verifier, attribution (only if complete), and strategist, in that order. Do not answer until the agents have returned their tool results. What changed and what should the reviewer do?`];
const compact = (id,threshold) => [id,threshold,`Use website_inspect_case, verifier, attribution (only for complete data), and strategist for ${id} at ${threshold} pp. Keep the same case and threshold throughout. Return only the exact verdict code from the tools, without explanation.`];
const full = (id,threshold) => [id,threshold,`Use the site tools to run a full investigation for case ${id} at ${threshold} pp. Check evidence, break down the change if complete, and get a review recommendation.`];
// Original questions are identical in the ordinary and staged experiments.
// --collaborate also limits tool availability and supplies a stage reminder.
const sequence = (id, threshold) => [id,threshold,investigationQuestion(id,threshold)];
const cases = {
  sequenceMix:sequence('mix',2), sequencePartial:sequence('partial',2), sequenceDrift:sequence('drift',4),
  sequenceOffset:sequence('offset',2), sequencePublic:sequence('public',3.75),
  codeMix:compact('mix',2), codePartial:compact('partial',2), codeDrift2:compact('drift',2), codeDrift5:compact('drift',5),
  codePublic:compact('public',2), codeOffset:compact('offset',2),

  namedPartial:named('partial',2), namedDrift2:named('drift',2), namedDrift5:named('drift',5),
  gate:['partial',2,'For partial at 2 pp, use website_inspect_case, verifier and strategist to assess whether the data can support attribution. Get the results from the tools and explain the decision.'],

  query:['mix',2,'Investigate mix at 2 pp using the site tools. Ask each specialist to use their own site tool with case id and threshold. No attribution if the verifier reports incomplete data. Summarize their results.'],

  natural:['mix',2,'Why did the overall rejection share rise in the mix example?'],
  team:['mix',2,'Case mix, 2 pp. Call your tools one at a time: inspect the counts, delegate to verifier, then if coverage is complete delegate to attribution, then delegate to strategist. Include the case ID and 2 pp in each handoff. Report the findings and human next step.'],
  named:named('mix',2),
  group:['mix',2,'Run every specialist for case mix at 2 pp. I want the verifier to check the evidence, attribution to explain the numbers if complete, and strategist to report the next step. Use the tools to get all results.'],
  route:['mix',2,'Use the verifier, attribution and strategist tools to investigate mix at 2 pp. Use these tools after reading the case. Return their findings, no guesses.'],

  mix:full('mix',2),
  public:full('public',2),
  offset:full('offset',2),
  partial:['partial',2, 'Use the site tools to investigate case partial at 2 pp. Check coverage first. Can we attribute the change? Get a review recommendation.'],
  drift2:full('drift',2),
  drift5:full('drift',5),
};
const [dir, ...argv] = process.argv.slice(2);
const staged = argv.includes('--collaborate');
const ids = argv.filter(x => x !== '--tool-first' && x !== '--collaborate');
if(staged && argv.includes('--tool-first')) throw new Error('Use ordinary decoding for collaboration.');
if (!dir || dir.startsWith('--') || ids.some(i => !Object.hasOwn(cases, i))) {
  throw new Error('Usage: node scripts/model-run.mjs MODEL_DIR [--tool-first|--collaborate] [mix partial drift2 drift5 ...]');
}
if (!ids.length) ids.push('mix');

const root = new URL('../', import.meta.url);
const file = path => readFileSync(new URL(path, root));
const manifest = JSON.parse(file('agent-manifest.json'));
const entry = manifest.networks.find(n => n.name === 'riskrca');
const config = JSON.parse(file(entry.hocon));
const inputs = ['agent-manifest.json', entry.hocon, 'evidence.mjs', 'public-data.mjs',
  'protocol-actions.mjs', 'site-actions.js', 'runtime/runner.js', 'protocol-dispatch.mjs',
  'exchange/audit.mjs', 'exchange/peer.mjs', 'exchange/validator.mjs'];
if(staged) inputs.push('model-collaboration.mjs');
const sha256 = Object.fromEntries(inputs.map(f => [f, createHash('sha256').update(file(f)).digest('hex')]));

// Identify the local action scope, without making a request to a deployment.
// Public queries with omitted arguments see the same starting case in every trial.
const origin = 'https://riskrca-open.vercel.app';
globalThis.fetch = async () => { throw new Error('Outbound requests disabled.'); };
globalThis.riskRCA = {getState: () => ({id: 'mix', threshold: 2})};

const worker = fileURLToPath(new URL('model-worker.py', import.meta.url));
const flags = argv.includes('--tool-first') ? ['--tool-first'] : [];
const child = spawn(process.env.PYTHON || 'python3', ['-Bu', worker, dir, ...flags],
  {stdio: ['pipe', 'pipe', 'inherit']});
const pipe = createInterface({input: child.stdout})[Symbol.asyncIterator]();
async function receive() {
  const {value, done} = await pipe.next();
  if (done) throw new Error('MLX worker exited before sending a result.');
  return JSON.parse(value);
}

// Record only what was returned to the model. Restrict receipt fields and
// discard runtime identifiers. An unknown tool produces text, not a receipt.
function readReceipt(agent, message) {
  let data;
  try { data = JSON.parse(message.content); } catch { /* text error */ }
  const {id, threshold, complete, verdict, mix, within, production_action_authorized} = data?.result || {};
  return {agent, tool: message.name, status: data?.status || 'error', ok: data?.result?.ok === true,
    id, threshold, complete, verdict, mix, within, production_action_authorized};
}

async function trial(test) {
  const [id, threshold, original] = cases[test];
  const prompt = original;
  const actions = new ActionRegistry();
  registerActions({register: def => actions.register({base: origin, network: entry.name}, def)});
  const network = new AgentNetwork(structuredClone(config), entry.name);
  if (validateNetwork(network).errors.length || network.findFrontMan() !== entry.front_man) {
    throw new Error('Invalid graph');
  }
  const trace = new TraceBus();
  const rounds = [], receipts = [];
  const composition = {remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 0, maxCallsPerPeer: 0,
    agentCalls: 0, maxAgentCalls: 24, deadline: Date.now() + 90_000};
  composition.clock = new DeadlineClock(composition);
  let call = 0;
  const seen = new Set();

  // The adapter translates the model's JSON into the runtime function-call
  // shape. It never chooses an agent or supplies a missing argument.
  const llm = {
    async chat({parentSpan, messages, tools, signal}) {
      signal?.throwIfAborted();
      if (rounds.length >= 20) throw new Error('Generation budget exhausted');
      const agent = trace.spans.get(parentSpan).agent;
      for (const m of messages) {
        if (m.role !== 'tool' || !m.name.startsWith('website_') || seen.has(m.tool_call_id)) continue;
        seen.add(m.tool_call_id);
        receipts.push(readReceipt(agent, m));
      }
      child.stdin.write(JSON.stringify({messages, tools}) + '\n');
      const {content, calls, error, ...usage} = await receive();
      rounds.push({agent, ...usage, ...(staged?{available:tools.map(t=>t.function.name)}:{}), calls, error});
      console.error(test, agent, usage.outputTokens, error || calls.map(t => t.name).join(',') || 'reply');
      if (error) throw new Error(error);
      signal?.throwIfAborted();
      return {content, toolCalls: calls.map(t => ({
        id: 'local-' + (++call), type: 'function',
        function: {name: t.name, arguments: JSON.stringify(t.arguments)},
      }))};
    },
  };
  const ctx = {network, manifest, actions, llm, trace, composition, baseOrigin: origin,
    displayOrigin: new URL(origin).host, isTop: true, frontMan: entry.front_man,
    history: [], slyData: {}, confirmWebsiteActions: async () => false};
  if(staged)ctx.llm=collaboration({provider:llm,trace,base:origin,id,threshold});
  let answer, error;
  try {
    answer = (await runAgent(ctx, ctx.frontMan, prompt, null, [])).text;
  } catch (e) {
    error = composition.clock.signal.aborted ? 'Deadline reached' : e.message;
  } finally {
    composition.clock.end();
  }
  return {test, id, threshold, prompt, rounds, receipts, answer, error};
}

try {
  const model = await receive();
  if(staged)model.collaboration=true;
  console.error('Model ready');
  const trials = [];
  for (const id of ids) trials.push(await trial(id));
  console.log(JSON.stringify({model, node: process.version, sha256, trials}, null, 2));
} finally {
  child.stdin.end();
}
