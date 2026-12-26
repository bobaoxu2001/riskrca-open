// The isolated frame can only calculate facts already present in public examples.
import { registerPublicReads } from "../protocol-actions.mjs";

export function registerActions(actions) {
  registerPublicReads(actions);
}
