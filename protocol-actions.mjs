// Only the public examples cross this interface. This module is shared by the
// page and the isolated bridge. The bridge supplies no page-state accessor.
import { cases, investigate } from "./evidence.mjs";

export const publicIds = Object.freeze(["mix", "drift", "partial", "offset", "public"]);
export const parameters = {
  id: { type: "string", enum: publicIds, description: "Public example. Use mix for traffic mix, drift for rate drift, partial for France, offset for opposing groups or public for NYC 311." },
  threshold: { type: "number", minimum: 0, maximum: 10, description: "Alert threshold in percentage points, from 0 to 10." }
};

export function isPublicQuery({id, threshold}) {
  return publicIds.includes(id) && Number.isFinite(threshold) && threshold >= 0 && threshold <= 10;
}

const readTools = {
  inspect_case: {
    description: "Read observed event counts and the public case list. Call this once per case each turn before answering a question or delegating.",
    fields: ({baseline, current, delta, description}) => ({
      baseline, current, delta, description,
      examples: cases.filter(item => publicIds.includes(item.id)).map(({id, title, source}) => ({id, title, source})),
    }),
  },
  verify_evidence: {
    description: "Read coverage, exclusions, materiality, 95% interval and checks. Check these before reporting an attribution.",
    fields: ({baseline, current, delta, ci, complete, material, checks, verdict}) =>
      ({baseline, current, delta, ci, complete, material, checks, verdict}),
  },
  attribute_change: {
    description: "Read the segment breakdown and total mix and within-segment contributions in pp. Null means missing. Changes nothing.",
    fields: ({delta, segments, mix, within, complete, summary}) => ({delta, segments, mix, within, complete, summary}),
  },
  review_strategy: {
    description: "Look up the gated next step for a human reviewer. Returns the policy decision and supporting facts. Executes no intervention.",
    fields: ({delta, verdict, headline, summary, action, material, complete}) =>
      ({delta, verdict, headline, summary, action, material, complete}),
  },
};

// Passing a page getter is explicit. Bridge callers always start at mix/2 and
// cannot see the page selection, threshold, custom inputs, decisions or chat.
export function registerPublicReads(actions, getSelection) {
  const bridge = typeof getSelection !== "function";
  const defaults = bridge
    ? "Defaults to mix and 2 pp. No access to the visitor's workspace."
    : "Omit id to inspect the selected public example. Threshold defaults to the displayed public threshold, otherwise 2 pp.";
  for (const [name, tool] of Object.entries(readTools)) {
    actions.register({
      name, effect: "read", description: tool.description + " " + defaults,
      inputSchema: { type: "object", properties: parameters, additionalProperties: false },
      ...(bridge ? { availability: "bridge", callerOrigins: ["*"] } : {}),
      execute(args) {
        const selection = bridge ? {id: "mix", threshold: 2} : getSelection();
        const available = !!selection && isPublicQuery(selection);
        const id = args.id === undefined && available ? selection.id : args.id;
        const threshold = args.threshold === undefined ? available ? selection.threshold : 2 : args.threshold;
        if (!isPublicQuery({id, threshold})) {
          return {ok: false, reason: "Choose a public case (mix, drift, partial, offset or public) and a threshold from 0 to 10 pp. Custom inputs stay private."};
        }
        const result = investigate(id, {threshold});
        // Explicit allowlist, so future additions to the engine remain private.
        return {ok: true, id, threshold, title: result.title, source: result.source,
          units: "Rates and weights in %, changes and threshold in pp",
          ...tool.fields(result), production_action_authorized: false};
      },
    });
  }
}
