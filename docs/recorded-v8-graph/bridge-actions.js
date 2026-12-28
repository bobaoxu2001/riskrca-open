import { registerDispatch } from "../protocol-dispatch.mjs";
// The four fixed reads can run in an iframe. A Dispatch read needs its own window.
import { registerPublicReads } from "../protocol-actions.mjs";

export function registerActions(actions) {
  registerDispatch(actions, true);
  registerPublicReads(actions);
}
