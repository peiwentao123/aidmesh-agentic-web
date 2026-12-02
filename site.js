// Boots the official Open Agentic Web (nsDeploy) browser runtime inside AidMesh.
import { ChatFollow } from "./chat-follow.js";

export class AidMeshMount {
  static GREETING =
    "AidMesh Relief Coordinator is ready. Ask me to find accessible or medical-power shelters, chart critical supply shortages, reserve beds, log a supply pledge, or consult our peer MedBridge Mobile Clinic node.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AidMeshMount.engine = booted.engine;
      ChatFollow.start(document.querySelector("#agent-app"));

      const needsKey =
        !booted.engine.mockLLM &&
        (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "Connect Mozilla Otari or add your own AI provider key below to activate live multi-agent triage (or try the Zero-Key Tool Sandbox on the left)."
          : "Live multi-agent runtime connected (4-agent relief network + standalone peer clinic node).";
      }
      if (!needsKey && typeof booted.engine.addAssistantNote === "function") {
        booted.engine.addAssistantNote(AidMeshMount.GREETING);
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent =
          `Agent runtime could not start (${error?.message || error}); manual shelter & dispatch dashboard remains fully operational.`;
      }
      console.error("AidMesh runtime boot failed:", error);
      return null;
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  AidMeshMount.start();
});