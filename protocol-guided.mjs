// A local decision policy for exploring the published graph without a model key.
// The unmodified runtime still validates and executes every handoff and read.
// This policy has no provider client, saved setup, free-text input or write path.
import { Engine } from "./runtime/engine.js";
import { isPublicQuery } from "./protocol-actions.mjs";

const reads = Object.freeze({
  risk_lead: "website_inspect_case",
  verifier: "website_verify_evidence",
  attribution: "website_attribute_change",
  strategist: "website_review_strategy",
});

const reply = content => ({content, toolCalls: []});

// Exported so tests can run this policy through the same agent runner in Node.
export class GuidedPolicy {
  constructor(trace, id, threshold, onStep = () => {}) {
    if (!isPublicQuery({id, threshold})) throw new RangeError("Choose a public example and a threshold from 0 to 10 pp.");
    this.trace = trace;
    this.query = {id, threshold};
    this.onStep = onStep;
    this.steps = [];
    this.sequence = 0;
  }

  async chat({parentSpan, messages, tools}) {
    const agent = this.trace.spans.get(parentSpan)?.agent;
    const tool = reads[agent];
    if (!tool) throw new Error("Unknown agent in guided investigation.");
    const call = (name, args) => {
      if (!tools.some(t => t.function.name === name)) throw new Error("Required capability is unavailable: " + name);
      return {content:"", toolCalls:[{id:"local-" + ++this.sequence, type:"function",
        function:{name, arguments: JSON.stringify(args)}}]};
    };

    const results = messages.filter(m => m.role === "tool");
    if (!results.length) return call(tool, this.query);

    if (results.length === 1) {
      const {status, result} = JSON.parse(results[0].content);
      if (results[0].name !== tool || status !== "succeeded" || !result?.ok ||
          result.id !== this.query.id || result.threshold !== this.query.threshold ||
          result.production_action_authorized !== false) {
        throw new Error("The website could not verify this public example.");
      }
      const step = {agent, tool, result};
      this.steps.push(step);
      await this.onStep(structuredClone(step));
      if (agent === "verifier") return reply(JSON.stringify({complete: result.complete, verdict: result.verdict}));
      if (agent === "attribution") return reply(result.summary);
      if (agent === "strategist") return reply(result.action);
    }

    // Each specialist result comes back through the actual parent tool channel.
    // Stop on a failed handoff, even if another specialist could still run.
    const handoffs = new Map(results.slice(1).map(message => {
      const child = JSON.parse(message.content);
      if (!child.text) throw new Error("Missing response from " + message.name);
      return [message.name, child.text];
    }));
    const request = JSON.stringify(this.query);
    if (!handoffs.has("verifier")) return call("verifier", {request});
    const gate = JSON.parse(handoffs.get("verifier"));
    if (typeof gate.complete !== "boolean" || !gate.verdict) throw new Error("Missing evidence gate.");
    if (gate.complete && !handoffs.has("attribution")) return call("attribution", {request});
    if (!handoffs.has("strategist")) return call("strategist", {request: JSON.stringify({...this.query, ...gate})});
    const recommendation = this.steps.at(-1).result;
    if (recommendation.verdict !== gate.verdict) throw new Error("The evidence and review outcomes differ.");
    const summary = handoffs.get("attribution") || recommendation.summary;
    return reply([recommendation.headline, summary, handoffs.get("strategist")].join("\n"));
  }
}

export async function runGuided(id, threshold = 2, onStep) {
  const engine = new Engine({originUrl: new URL("./", import.meta.url).href});
  const policy = new GuidedPolicy(engine.trace, id, threshold, onStep);
  engine.onActionConfirm = async () => false;
  engine.onConsent = async () => "decline";
  await engine.loadTop();
  engine.top.llm = policy;
  const {text} = await engine.runTurn("Investigate public example " + id + " at " + threshold + " pp.");
  return {id, threshold, steps: policy.steps, text, production_action_authorized: false};
}
