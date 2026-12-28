import { registerShift } from "./protocol-shift.mjs";
import { registerDispatch } from "./protocol-dispatch.mjs";
import { registerPublicReads, parameters, isPublicQuery } from "./protocol-actions.mjs";

const getSelection = () => globalThis.riskRCA?.getState();

export function registerActions(actions) {
  registerShift(actions);
  registerDispatch(actions);
  registerPublicReads(actions, getSelection);
  actions.register({
    name: "open_case",
    // This runtime asks first only for the strongest effect. A view change
    // is reversible, but still requires a review of the exact destination.
    effect: "irreversible",
    description: "Call only when the visitor explicitly asks to display a public example. Use their requested threshold or 2 pp. The browser asks before replacing the visible view. No business action is taken.",
    inputSchema: {
      type: "object", required: ["id", "threshold"], additionalProperties: false,
      properties: {
        id: parameters.id,
        threshold: {...parameters.threshold, enum: Array.from({length: 21}, (_, n) => n / 2),
          description: "Visible slider threshold, from 0 to 10 pp in half-point increments."},
      },
    },
    execute({id, threshold}) {
      if (!isPublicQuery({id, threshold}) || !Number.isInteger(threshold * 2)) return {ok: false, reason: "Invalid public case or threshold."};
      const page = globalThis.riskRCA;
      if (!page || typeof page.selectCase !== "function") {
        return {ok: false, reason: "The workspace is unavailable."};
      }
      page.selectCase(id, threshold);
      const selected = getSelection();
      if (selected?.id !== id || selected.threshold !== threshold) {
        throw new Error("Could not verify the new view. Check the workspace.");
      }
      return {ok: true, id, threshold, production_action_authorized: false};
    },
  });
}
