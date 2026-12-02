// Registers AidMesh's website operations with the Open Agentic Web runtime.
// Declared via "actions.module" in agent-manifest.json.
// Only names listed in "actions.agentTools" are exposed to the LLM as website_<name>.

import { App } from "./js/aidmesh-app.js";
import { AidMeshData } from "./js/aidmesh-data.js";

const SHELTER_IDS = AidMeshData.SHELTERS.map((s) => s.id);
const SUPPLY_IDS = AidMeshData.SUPPLIES.map((s) => s.id);

export function registerActions(actions) {
  actions.register({
    name: "get_mesh_state",
    description: "Read the complete live AidMesh state: incident alert, all shelters, supply stock levels, active dispatches, and linked peer relief nodes.",
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => App.page.getState(),
  });

  actions.register({
    name: "search_shelters",
    description: "Filter emergency shelters by step-free accessibility, backup medical power (CPAP/oxygen), pet policy, and minimum available beds.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        stepFree: { type: "boolean", description: "Require step-free / wheelchair access." },
        medicalPower: { type: "boolean", description: "Require backup medical power outlets." },
        petFriendly: { type: "boolean", description: "Require pet-friendly shelter." },
        minBeds: { type: "integer", minimum: 1, maximum: 50, description: "Minimum free beds needed." },
      },
    },
    execute: (args) => ({ ok: true, shelters: App.page.searchShelters(args) }),
  });

  actions.register({
    name: "search_supplies",
    description: "Query critical supply stock levels across relief hubs, optionally filtered by severity (critical, low, adequate) or hubId.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        severity: { type: "string", enum: ["all", "critical", "low", "adequate"] },
        hubId: { type: "string", enum: SHELTER_IDS },
      },
    },
    execute: (args) => ({ ok: true, supplies: App.page.searchSupplies(args) }),
  });

  actions.register({
    name: "get_safety_protocols",
    description: "Read official disaster safety advisories, medical power guidance, and zero-server privacy guarantees.",
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => App.page.getSafetyProtocols(),
  });

  actions.register({
    name: "prefill_dispatch_form",
    description: "Pre-fill the on-page shelter reservation or supply pledge form so the visitor can inspect and submit manually.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["actionType"],
      properties: {
        actionType: { type: "string", enum: ["bed_reservation", "supply_pledge"] },
        shelterId: { type: "string", enum: SHELTER_IDS },
        supplyId: { type: "string", enum: SUPPLY_IDS },
        quantity: { type: "integer", minimum: 1, maximum: 5000 },
        contactName: { type: "string", maxLength: 80 },
        contactInfo: { type: "string", maxLength: 100 },
      },
    },
    execute: (args) => App.page.prefillForm(args),
  });

  actions.register({
    name: "reserve_shelter_bed",
    description: "Reserve emergency shelter beds and generate a confirmation dispatch code. The browser asks the visitor to confirm before executing.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["shelterId", "partySize", "contactName", "contactInfo"],
      properties: {
        shelterId: { type: "string", enum: SHELTER_IDS, description: "Shelter ID from website_search_shelters." },
        partySize: { type: "integer", minimum: 1, maximum: 12, description: "Number of people needing beds." },
        contactName: { type: "string", minLength: 1, maxLength: 80 },
        contactInfo: { type: "string", minLength: 1, maxLength: 100 },
        needsMedicalPower: { type: "boolean" },
        hasPets: { type: "boolean" },
      },
    },
    execute: (args) => App.page.reserveShelterBed(args),
  });

  actions.register({
    name: "dispatch_supply_pledge",
    description: "Record a volunteer supply pledge to a relief hub, updating live stock and issuing a dispatch receipt code. The browser asks the visitor to confirm before executing.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["supplyId", "quantity", "contactName", "contactInfo"],
      properties: {
        supplyId: { type: "string", enum: SUPPLY_IDS, description: "Supply ID from website_search_supplies." },
        quantity: { type: "integer", minimum: 1, maximum: 10000 },
        contactName: { type: "string", minLength: 1, maxLength: 80 },
        contactInfo: { type: "string", minLength: 1, maxLength: 100 },
      },
    },
    execute: (args) => App.page.dispatchSupplyPledge(args),
  });

  actions.register({
    name: "cancel_dispatch",
    description: "Cancel an existing bed reservation or supply pledge by its AM-XXXX dispatch code, restoring shelter beds or inventory. The browser asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["code"],
      properties: {
        code: { type: "string", minLength: 4, maxLength: 12, description: "Dispatch code such as AM-4821." },
      },
    },
    execute: (args) => App.page.cancelDispatch(args),
  });
}