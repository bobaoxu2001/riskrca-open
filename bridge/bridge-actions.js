import { registerShift } from "../protocol-shift.mjs";
import { registerDispatch } from "../protocol-dispatch.mjs";
// The four fixed reads can run in an iframe. Dispatch and shift investigations require their own window.
import { registerPublicReads } from "../protocol-actions.mjs";

export function registerActions(actions) {
  registerShift(actions, true);
  registerDispatch(actions, true);
  registerPublicReads(actions);
}
