// Experimental WebMCP integration. The browser sees the same isolated public
// tools as a calling site, without access to the local page's action registry.
import { validateData } from "./runtime/actions.js";
import { publicIds, registerPublicReads } from "./protocol-actions.mjs";

const jobs = new WeakMap();

export function registerWebMCP(context = globalThis.document?.modelContext) {
  if (typeof context?.registerTool !== "function") return Promise.resolve([]);
  if (jobs.has(context)) return jobs.get(context);
  const tools = [];
  registerPublicReads({register(action) {
    if (action.effect !== "read" || action.availability !== "bridge") return;
    tools.push({
      name: "riskrca_" + action.name,
      description: action.description,
      inputSchema: structuredClone(action.inputSchema),
      async execute(input = {}, {signal} = {}) {
        if (signal?.aborted) return {ok:false, reason:"Cancelled."};
        try {
          validateData(action.inputSchema, input);
        } catch {
          return {ok:false, reason:"Use only a public id (" + publicIds.join(", ") + ") and a numeric threshold from 0 to 10 pp."};
        }
        return action.execute(input);
      },
      annotations: {readOnlyHint: true},
    });
  }});
  const job = Promise.all(tools.map(async tool => {
    try {
      await context.registerTool(tool);
      return tool.name;
    } catch {
      // An older browser or existing name must not interfere with the chat.
      return null;
    }
  })).then(names => names.filter(Boolean));
  jobs.set(context, job);
  context.waitForToolsUntil?.(job);
  return job;
}
