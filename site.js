// Adapted from Cognizant AI Lab's Apache-2.0 agentify-website mount template.
// Keep the investigation usable if a module or discovery file is unavailable.
import { shiftInput } from "./protocol-shift.mjs";
import { dispatchInput } from "./protocol-dispatch.mjs";
import { isPublicQuery } from "./protocol-actions.mjs";
import { observeChat } from "./chat-evidence.mjs";
import { mountModelReview } from "./model-panel.mjs";
import { cases } from "./evidence.mjs";

export async function confirmView(items) {
  const item = items[0];
  // Each cross-site adapter owns its first-party permission dialog. Forward
  // one valid request to the dialog only. The user still decides every read.
  if (items.length === 1 && item.origin === location.origin && item.action === "investigate_shift"
      && item.effect === "irreversible") return shiftInput(item.arguments);
  if (items.length === 1 && item.origin === location.origin && item.action === "audit_dispatch"
      && item.effect === "irreversible") return dispatchInput(item.arguments);
  // The only model-initiated change is the local case switch. Never accept a
  // form that bundles other actions, or a proposal from a different origin.
  if (items.length !== 1 || item.origin !== location.origin || item.action !== "open_case"
    || item.effect !== "irreversible" || !isPublicQuery(item.arguments)) return false;

  const {id, threshold} = item.arguments;
  const example = cases.find(entry => entry.id === id);
  if (!example || !Number.isInteger(threshold * 2)) return false;
  const dialog = document.createElement("dialog");
  dialog.className = "assistant-review";
  dialog.setAttribute("aria-labelledby", "assistant-review-title");
  const heading = document.createElement("h2");
  heading.id = "assistant-review-title";
  heading.textContent = "Switch the displayed case?";
  heading.tabIndex = -1;
  heading.autofocus = true;
  const description = document.createElement("p");
  description.textContent = "Show " + example.title + " at a " + threshold + " pp alert threshold. This resets the current trace and any unexported review note. No policy will change.";
  const payload = document.createElement("pre");
  payload.textContent = item.origin + " · " + item.action + "\n" + JSON.stringify(item.arguments, null, 2);
  dialog.append(heading, description, payload);
  for (const [name, label] of [["confirm", "Switch case"], ["decline", "Keep current case"]]) {
    const button = document.createElement("button");
    button.type = "button";
    if (name === "decline") button.className = "assistant-decline";
    button.textContent = label;
    button.addEventListener("click", () => dialog.close(name));
    dialog.append(button);
  }
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (document.activeElement === document.body) document.querySelector("#ns-input")?.focus();
      resolve(dialog.returnValue === "confirm");
    }, {once:true});
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function mount() {
  const status = document.querySelector("#assistant-status");
  if (!status || !document.querySelector("#agent-app")) return;
  try {
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href,
      sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", import.meta.url).href,
    });
    engine.onActionConfirm = confirmView;
    observeChat(engine);
    mountModelReview(engine,status);
    engine.onConsent = async () => "decline"; // No outbound agent sites or MCP servers.
    if (!engine.byokKey || engine.byokKey === "demo") {
      status.textContent = "Choose a tool-capable model in AI model settings. Saved keys stay in browser storage.";
    } else {
      status.textContent = "Provider configured. You review any case switch before it runs.";
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) first.textContent = "Ask me to investigate a public example, check a result or suggest what to review next.";
    }
  } catch (error) {
    status.textContent = "Chat is unavailable. You can still use the investigation workspace.";
    console.error("RiskRCA assistant failed to load", error);
  }
}

if (typeof window !== "undefined") {
  // Optional native tools never hold up the primary UI or the reference runtime.
  if ("modelContext" in document) {
    void import("./protocol-webmcp.mjs").then(module => module.registerWebMCP()).catch(() => {});
  }
  await mount();
}
