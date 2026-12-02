// Core reactive state & interactive UI controller for AidMesh.
// Shared singleton (App.page) ensures the manual UI and Open Agentic Web site-actions
// always read and mutate the exact same state.

import { AidMeshData } from "./aidmesh-data.js";

const STORAGE_KEY = "aidmesh_state_v1";

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function severityOf(current, target) {
  const ratio = target > 0 ? current / target : 1;
  if (ratio < 0.3) return "critical";
  if (ratio < 0.65) return "low";
  return "adequate";
}

function genCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `AM-${num}`;
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export class AidMeshPage {
  constructor() {
    this.shelters = clone(AidMeshData.SHELTERS);
    this.supplies = clone(AidMeshData.SUPPLIES);
    this.dispatches = clone(AidMeshData.INITIAL_DISPATCHES);
    this.auditLog = [
      {
        time: nowHHMM(),
        source: "system",
        tool: "nsdeploy_boot",
        effect: "read",
        privacy: "LOCAL ONLY",
        summary: "Initialized zero-server AidMesh state & verified 8 site-actions.",
      },
    ];
    this.selectedMapNodeId = "harbor-civic";
    this.lastUpdatedHubId = null;
    this._loadState();
    this.filters = {
      stepFree: false,
      medicalPower: false,
      petFriendly: false,
      minBeds: 1,
    };
  }

  recordAudit({ source = "ui", tool, effect = "read", privacy = "LOCAL ONLY", summary }) {
    this.auditLog.unshift({
      time: nowHHMM(),
      source,
      tool,
      effect,
      privacy,
      summary,
    });
    if (this.auditLog.length > 20) this.auditLog.length = 20;
    this._renderAuditLog();
  }

  _loadState() {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.shelters) && Array.isArray(parsed.supplies) && Array.isArray(parsed.dispatches)) {
        this.shelters = parsed.shelters;
        this.supplies = parsed.supplies;
        this.dispatches = parsed.dispatches;
      }
    } catch {
      // Ignore corrupt localStorage and fall back to seed data
    }
  }

  _saveState() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          shelters: this.shelters,
          supplies: this.supplies,
          dispatches: this.dispatches,
        })
      );
    } catch {
      // Storage quota or private browsing
    }
  }

  resetState() {
    this.shelters = clone(AidMeshData.SHELTERS);
    this.supplies = clone(AidMeshData.SUPPLIES);
    this.dispatches = clone(AidMeshData.INITIAL_DISPATCHES);
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    this.render();
    return { ok: true, message: "AidMesh demo state reset to initial incident snapshot." };
  }

  getState() {
    return {
      incident: AidMeshData.INCIDENT,
      shelters: clone(this.shelters),
      supplies: clone(this.supplies),
      dispatches: clone(this.dispatches),
      peerNodes: [
        {
          alias: "medbridge_clinic",
          name: "MedBridge Mobile Clinic",
          url: "./peer-clinic/medbridge_clinic",
          capabilities: ["insulin cold-chain storage", "pediatric triage hours", "oxygen battery swaps"],
        },
      ],
    };
  }

  searchShelters({ stepFree = false, medicalPower = false, petFriendly = false, minBeds = 1 } = {}) {
    return this.shelters
      .filter((s) => {
        if (stepFree && !s.stepFree) return false;
        if (medicalPower && !s.medicalPower) return false;
        if (petFriendly && !s.petFriendly) return false;
        if (s.availableBeds < minBeds) return false;
        return true;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .map((s) => ({ ...s }));
  }

  searchSupplies({ severity = "all", hubId = "" } = {}) {
    return this.supplies
      .filter((item) => {
        if (severity && severity !== "all" && item.severity !== severity) return false;
        if (hubId && item.hubId !== hubId) return false;
        return true;
      })
      .map((item) => ({
        ...item,
        fillPercent: Math.min(100, Math.round((item.currentQty / item.targetQty) * 100)),
      }));
  }

  getSafetyProtocols() {
    return {
      incident: AidMeshData.INCIDENT,
      protocols: clone(AidMeshData.SAFETY_PROTOCOLS),
    };
  }

  prefillForm({ actionType, shelterId, supplyId, quantity, contactName, contactInfo }) {
    const typeEl = document.getElementById("dispatch-type");
    const shelterEl = document.getElementById("dispatch-shelter");
    const supplyEl = document.getElementById("dispatch-supply");
    const qtyEl = document.getElementById("dispatch-qty");
    const nameEl = document.getElementById("dispatch-name");
    const contactEl = document.getElementById("dispatch-contact");

    if (typeEl && actionType) typeEl.value = actionType;
    if (shelterEl && shelterId) shelterEl.value = shelterId;
    if (supplyEl && supplyId) supplyEl.value = supplyId;
    if (qtyEl && quantity != null) qtyEl.value = String(quantity);
    if (nameEl && contactName) nameEl.value = contactName;
    if (contactEl && contactInfo) contactEl.value = contactInfo;

    this._toggleFormFields();
    const sec = document.getElementById("dispatch-panel");
    if (sec) sec.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return { ok: true, message: "Prefilled the on-page dispatch form for visitor review." };
  }

  reserveShelterBed({ shelterId, partySize, contactName, contactInfo, needsMedicalPower = false, hasPets = false }) {
    const shelter = this.shelters.find((s) => s.id === shelterId);
    if (!shelter) {
      return { ok: false, reason: `Unknown shelterId "${shelterId}".` };
    }
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) {
      return { ok: false, reason: "partySize must be an integer between 1 and 12." };
    }
    if (shelter.availableBeds < partySize) {
      return { ok: false, reason: `${shelter.name} only has ${shelter.availableBeds} beds available.` };
    }
    if (needsMedicalPower && !shelter.medicalPower) {
      return { ok: false, reason: `${shelter.name} does not have backup medical power outlets.` };
    }
    if (hasPets && !shelter.petFriendly) {
      return { ok: false, reason: `${shelter.name} cannot accommodate pets. Try Harbor Civic Center or Riverbend.` };
    }

    shelter.availableBeds -= partySize;
    shelter.status = shelter.availableBeds === 0 ? "full" : shelter.availableBeds <= 12 ? "nearly_full" : "open";

    const code = genCode();
    const tags = [
      needsMedicalPower ? "medical power" : null,
      hasPets ? "with pet" : null,
    ].filter(Boolean);
    const dispatch = {
      code,
      type: "bed_reservation",
      status: "confirmed",
      hubId: shelter.id,
      hubName: shelter.name,
      partySize,
      summary: `${partySize} bed(s) reserved at ${shelter.name}${tags.length ? ` (${tags.join(", ")})` : ""}`,
      contactName: contactName.trim(),
      contactInfo: contactInfo.trim(),
      createdAt: nowHHMM(),
    };
    this.lastUpdatedHubId = shelter.id;
    this.selectedMapNodeId = shelter.id;
    this.dispatches.unshift(dispatch);
    this._saveState();
    this.recordAudit({
      source: "action",
      tool: "reserve_shelter_bed",
      effect: "irreversible",
      privacy: "LOCAL ONLY",
      summary: `${code}: Reserved ${partySize} bed(s) at ${shelter.name}`,
    });
    this.render();
    return {
      ok: true,
      code,
      shelterName: shelter.name,
      remainingBeds: shelter.availableBeds,
      dispatch,
    };
  }

  dispatchSupplyPledge({ supplyId, quantity, contactName, contactInfo }) {
    const item = this.supplies.find((s) => s.id === supplyId);
    if (!item) {
      return { ok: false, reason: `Unknown supplyId "${supplyId}".` };
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
      return { ok: false, reason: "quantity must be a positive number up to 10,000." };
    }

    item.currentQty += Math.round(quantity);
    item.severity = severityOf(item.currentQty, item.targetQty);

    const code = genCode();
    const dispatch = {
      code,
      type: "supply_pledge",
      status: "confirmed",
      hubId: item.hubId,
      hubName: item.hubName,
      supplyId: item.id,
      quantity: Math.round(quantity),
      summary: `+${Math.round(quantity)} ${item.unit} ${item.name} pledged to ${item.hubName}`,
      contactName: contactName.trim(),
      contactInfo: contactInfo.trim(),
      createdAt: nowHHMM(),
    };
    this.lastUpdatedHubId = item.hubId;
    this.selectedMapNodeId = item.hubId;
    this.dispatches.unshift(dispatch);
    this._saveState();
    this.recordAudit({
      source: "action",
      tool: "dispatch_supply_pledge",
      effect: "irreversible",
      privacy: "LOCAL ONLY",
      summary: `${code}: +${Math.round(quantity)} ${item.unit} ${item.name} → ${item.hubName}`,
    });
    this.render();
    return {
      ok: true,
      code,
      supplyName: item.name,
      hubName: item.hubName,
      newQty: item.currentQty,
      newSeverity: item.severity,
      dispatch,
    };
  }

  cancelDispatch({ code }) {
    const target = this.dispatches.find((d) => d.code.toUpperCase() === String(code).trim().toUpperCase());
    if (!target) {
      return { ok: false, reason: `No dispatch found with code "${code}".` };
    }
    if (target.status === "cancelled") {
      return { ok: false, reason: `Dispatch ${target.code} is already cancelled.` };
    }

    target.status = "cancelled";
    if (target.type === "bed_reservation" && target.partySize) {
      const shelter = this.shelters.find((s) => s.id === target.hubId);
      if (shelter) {
        shelter.availableBeds = Math.min(shelter.totalBeds, shelter.availableBeds + target.partySize);
        shelter.status = shelter.availableBeds <= 12 ? "nearly_full" : "open";
      }
    } else if (target.type === "supply_pledge" && target.supplyId && target.quantity) {
      const item = this.supplies.find((s) => s.id === target.supplyId);
      if (item) {
        item.currentQty = Math.max(0, item.currentQty - target.quantity);
        item.severity = severityOf(item.currentQty, item.targetQty);
      }
    }
    this._saveState();
    this.render();
    return { ok: true, code: target.code, status: "cancelled", dispatch: target };
  }

  async runConformanceCheck() {
    const out = document.getElementById("conformance-results");
    if (!out) return;
    out.innerHTML = `<p class="muted">Running Open Agentic Web MVP 0.3 conformance checks...</p>`;

    const checks = [];
    const fetchJson = async (path) => {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
      return res.json();
    };

    try {
      const manifest = await fetchJson("./agent-manifest.json");
      const net = manifest.networks && manifest.networks[0];
      checks.push({
        name: "Public agent-manifest.json",
        ok: Boolean(net && net.name && net.front_man && net.hocon),
        detail: net ? `network="${net.name}", front_man="${net.front_man}", tools=${(manifest.actions?.agentTools || []).length}` : "missing network",
      });

      const network = await fetchJson(net.hocon);
      const agents = Array.isArray(network.tools) ? network.tools : [];
      checks.push({
        name: "Portable Neuro SAN Network (.network.json)",
        ok: agents.length >= 2 && agents.some((a) => a.name === net.front_man),
        detail: `${agents.length} internal agents (${agents.map((a) => a.name).join(", ")})`,
      });

      const links = await fetchJson("./links.json");
      const peerCount = Object.keys(links.networks?.[net.name] || {}).length;
      checks.push({
        name: "Peer-Network Link Map (links.json)",
        ok: links.version === 1 && peerCount >= 1,
        detail: `${peerCount} linked peer node(s): ${Object.keys(links.networks?.[net.name] || {}).join(", ")}`,
      });

      const peerManifest = await fetchJson("./peer-clinic/agent-manifest.json");
      const peerNet = peerManifest.networks && peerManifest.networks[0];
      checks.push({
        name: "Live Peer Agent Site (MedBridge Clinic)",
        ok: Boolean(peerNet && peerNet.name === "medbridge_clinic"),
        detail: `peer="${peerNet?.name}", front_man="${peerNet?.front_man}"`,
      });

      const card = await fetchJson("./.well-known/agent-card.json");
      checks.push({
        name: "A2A Agent Card (/.well-known/agent-card.json)",
        ok: Boolean(card.name && Array.isArray(card.skills) && card.skills.length >= 1),
        detail: `${card.skills?.length || 0} published skills`,
      });

      checks.push({
        name: "Pluggable Inference (Mozilla Otari + Direct BYOK)",
        ok: Boolean(manifest.llm_router?.base_url && manifest.deployment?.direct_byok),
        detail: `router=${manifest.llm_router?.base_url}, direct_byok=${manifest.deployment?.direct_byok}`,
      });
    } catch (err) {
      checks.push({ name: "Fetch / Parse Error", ok: false, detail: String(err) });
    }

    const passed = checks.filter((c) => c.ok).length;
    out.innerHTML = `
      <div class="conformance-summary ${passed === checks.length ? "pass" : "warn"}">
        <strong>${passed} / ${checks.length} Open Agentic Web MVP 0.3 Checks Passed</strong>
      </div>
      <ul class="conformance-list">
        ${checks.map((c) => `
          <li class="${c.ok ? "ok" : "fail"}">
            <span class="badge ${c.ok ? "badge-ok" : "badge-crit"}">${c.ok ? "PASS" : "FAIL"}</span>
            <strong>${c.name}</strong> — <span class="muted">${c.detail}</span>
          </li>
        `).join("")}
      </ul>
    `;
  }

  _toggleFormFields() {
    const typeEl = document.getElementById("dispatch-type");
    const shelterRow = document.getElementById("row-shelter");
    const supplyRow = document.getElementById("row-supply");
    const flagsRow = document.getElementById("row-flags");
    const qtyLabel = document.getElementById("qty-label");
    if (!typeEl) return;
    const isBed = typeEl.value === "bed_reservation";
    if (shelterRow) shelterRow.hidden = !isBed;
    if (flagsRow) flagsRow.hidden = !isBed;
    if (supplyRow) supplyRow.hidden = isBed;
    if (qtyLabel) qtyLabel.textContent = isBed ? "Party size (beds)" : "Quantity pledged";
  }

  render() {
    this._renderMap();
    this._renderAuditLog();

    const totalAvail = this.shelters.reduce((sum, s) => sum + s.availableBeds, 0);
    const critCount = this.supplies.filter((s) => s.severity === "critical").length;
    const activeDisp = this.dispatches.filter((d) => d.status === "confirmed").length;
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    set("kpi-beds", totalAvail);
    set("kpi-critical", critCount);
    set("kpi-dispatches", activeDisp);

    const shelterList = document.getElementById("shelter-list");
    if (shelterList) {
      const filtered = this.searchShelters(this.filters);
      if (!filtered.length) {
        shelterList.innerHTML = `<p class="muted">No shelters match all active filters. Try relaxing a filter or ask the Relief Coordinator.</p>`;
      } else {
        shelterList.innerHTML = filtered.map((s) => {
          const pct = Math.round(((s.totalBeds - s.availableBeds) / s.totalBeds) * 100);
          return `
            <article class="card shelter-card">
              <div class="card-head">
                <div>
                  <h3>${esc(s.name)}</h3>
                  <p class="muted">${esc(s.district)} · ${esc(s.address)} · ${esc(s.distanceKm)} km</p>
                </div>
                <span class="badge ${s.status === "open" ? "badge-ok" : s.status === "nearly_full" ? "badge-low" : "badge-crit"}">
                  ${esc(s.availableBeds)} beds free
                </span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
              <div class="tag-row">
                ${s.stepFree ? `<span class="chip">♿ Step-Free</span>` : ""}
                ${s.medicalPower ? `<span class="chip chip-med">⚡ Medical Power</span>` : ""}
                ${s.petFriendly ? `<span class="chip">🐾 Pet-Friendly</span>` : ""}
                ${s.quietFamilyArea ? `<span class="chip">👪 Family Zone</span>` : ""}
              </div>
              <div class="card-foot">
                <p class="small-note">${esc(s.notes)}</p>
                <button type="button" class="btn-ghost btn-sm" data-prefill-shelter="${esc(s.id)}">Reserve Here</button>
              </div>
            </article>
          `;
        }).join("");

        shelterList.querySelectorAll("[data-prefill-shelter]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.prefillForm({
              actionType: "bed_reservation",
              shelterId: btn.getAttribute("data-prefill-shelter"),
              quantity: 2,
            });
          });
        });
      }
    }

    const shelterSel = document.getElementById("dispatch-shelter");
    if (shelterSel) {
      const prev = shelterSel.value;
      shelterSel.innerHTML = this.shelters
        .map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.availableBeds)} free)</option>`)
        .join("");
      if (prev && this.shelters.some((s) => s.id === prev)) {
        shelterSel.value = prev;
      }
    }

    const supplyList = document.getElementById("supply-list");
    if (supplyList) {
      supplyList.innerHTML = this.supplies.map((item) => {
        const pct = Math.min(100, Math.round((item.currentQty / item.targetQty) * 100));
        return `
          <div class="supply-row">
            <div class="supply-meta">
              <strong>${esc(item.name)}</strong>
              <span class="muted">${esc(item.hubName)}</span>
            </div>
            <div class="supply-bar-wrap">
              <div class="bar-track">
                <div class="bar-fill fill-${esc(item.severity)}" style="width:${pct}%"></div>
              </div>
              <span class="supply-nums">${esc(item.currentQty)} / ${esc(item.targetQty)} ${esc(item.unit)}</span>
            </div>
            <span class="badge badge-${item.severity === "critical" ? "crit" : item.severity === "low" ? "low" : "ok"}">
              ${esc(item.severity.toUpperCase())}
            </span>
          </div>
        `;
      }).join("");
    }

    const dispList = document.getElementById("dispatch-list");
    if (dispList) {
      dispList.innerHTML = this.dispatches.map((d) => `
        <div class="dispatch-item ${d.status === "cancelled" ? "is-cancelled" : ""}">
          <div>
            <span class="code-pill">${esc(d.code)}</span>
            <strong>${esc(d.summary)}</strong>
            <div class="muted">${esc(d.contactName)} · ${esc(d.createdAt)} · ${esc(d.status)}</div>
          </div>
          ${d.status === "confirmed" ? `<button class="btn-ghost" data-cancel-code="${esc(d.code)}">Cancel</button>` : ""}
        </div>
      `).join("");

      dispList.querySelectorAll("[data-cancel-code]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.cancelDispatch({ code: btn.getAttribute("data-cancel-code") });
        });
      });
    }
  }

  mount() {
    const shelterSel = document.getElementById("dispatch-shelter");
    if (shelterSel) {
      shelterSel.innerHTML = this.shelters
        .map((s) => `<option value="${s.id}">${s.name} (${s.availableBeds} free)</option>`)
        .join("");
    }
    const supplySel = document.getElementById("dispatch-supply");
    if (supplySel) {
      supplySel.innerHTML = this.supplies
        .map((s) => `<option value="${s.id}">${s.name} — ${s.hubName}</option>`)
        .join("");
    }

    ["stepFree", "medicalPower", "petFriendly"].forEach((key) => {
      const el = document.getElementById(`filter-${key}`);
      if (el) {
        el.addEventListener("change", () => {
          this.filters[key] = el.checked;
          this.render();
        });
      }
    });

    const typeEl = document.getElementById("dispatch-type");
    if (typeEl) {
      typeEl.addEventListener("change", () => this._toggleFormFields());
      this._toggleFormFields();
    }

    const form = document.getElementById("dispatch-form");
    const feedback = document.getElementById("dispatch-feedback");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const type = document.getElementById("dispatch-type").value;
        const qty = Number(document.getElementById("dispatch-qty").value || 1);
        const contactName = document.getElementById("dispatch-name").value || "Community Member";
        const contactInfo = document.getElementById("dispatch-contact").value || "on-site";
        let res;
        if (type === "bed_reservation") {
          res = this.reserveShelterBed({
            shelterId: document.getElementById("dispatch-shelter").value,
            partySize: qty,
            contactName,
            contactInfo,
            needsMedicalPower: document.getElementById("flag-medpower").checked,
            hasPets: document.getElementById("flag-pets").checked,
          });
        } else {
          res = this.dispatchSupplyPledge({
            supplyId: document.getElementById("dispatch-supply").value,
            quantity: qty,
            contactName,
            contactInfo,
          });
        }
        if (feedback) {
          feedback.textContent = res.ok
            ? `Confirmed! Dispatch code: ${res.code}`
            : `Could not submit: ${res.reason}`;
          feedback.className = res.ok ? "feedback ok" : "feedback err";
        }
      });
    }

    const checkBtn = document.getElementById("btn-run-conformance");
    if (checkBtn) {
      checkBtn.addEventListener("click", () => this.runConformanceCheck());
    }

    const exportBtn = document.getElementById("btn-export-report");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => this.exportReport());
    }

    document.querySelectorAll("[data-copy-prompt]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const text = btn.getAttribute("data-copy-prompt");
        const orig = btn.textContent;
        try {
          if (navigator.clipboard && text) {
            await navigator.clipboard.writeText(text);
          }
          btn.textContent = "✓ Copied!";
          setTimeout(() => { btn.textContent = orig; }, 1400);
        } catch {
          btn.textContent = "Copy manually";
          setTimeout(() => { btn.textContent = orig; }, 1400);
        }
      });
    });

    const resetBtn = document.getElementById("btn-reset-demo");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const res = this.resetState();
        this.recordAudit({
          source: "ui",
          tool: "reset_demo_state",
          effect: "write",
          privacy: "LOCAL ONLY",
          summary: "Restored initial Sector 4 incident snapshot.",
        });
        const sandboxOut = document.getElementById("sandbox-output");
        if (sandboxOut) sandboxOut.textContent = JSON.stringify({ tool: "reset_demo_state", result: res }, null, 2);
      });
    }

    const sandboxOut = document.getElementById("sandbox-output");
    document.querySelectorAll("[data-sandbox-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tool = btn.getAttribute("data-sandbox-tool");
        let payload;
        if (tool === "search_shelters") {
          const args = { stepFree: true, medicalPower: true, petFriendly: true, minBeds: 2 };
          const res = { ok: true, shelters: this.searchShelters(args) };
          this.recordAudit({
            source: "sandbox",
            tool: "search_shelters",
            effect: "read",
            privacy: "LOCAL ONLY",
            summary: `Matched ${res.shelters.length} shelter(s) with CPAP + Step-Free + Pets.`,
          });
          payload = { tool: "website_search_shelters", args, result: res };
        } else if (tool === "search_supplies") {
          const args = { severity: "critical" };
          const res = { ok: true, supplies: this.searchSupplies(args) };
          this.recordAudit({
            source: "sandbox",
            tool: "search_supplies",
            effect: "read",
            privacy: "LOCAL ONLY",
            summary: `Found ${res.supplies.length} critical supply shortage(s).`,
          });
          payload = { tool: "website_search_supplies", args, result: res };
        } else if (tool === "prefill_dispatch_form") {
          const args = {
            actionType: "bed_reservation",
            shelterId: "harbor-civic",
            quantity: 2,
            contactName: "Maya Chen",
            contactInfo: "maya@example.org",
          };
          const res = this.prefillForm(args);
          this.recordAudit({
            source: "sandbox",
            tool: "prefill_dispatch_form",
            effect: "write",
            privacy: "LOCAL ONLY",
            summary: "Pre-filled Harbor Civic Center reservation form for visitor review.",
          });
          payload = { tool: "website_prefill_dispatch_form", args, result: res };
        } else if (tool === "dispatch_supply_pledge") {
          const args = {
            supplyId: "potable-water",
            quantity: 40,
            contactName: "Volunteer Van #3",
            contactInfo: "radio-ch4",
          };
          payload = { tool: "website_dispatch_supply_pledge", args, result: this.dispatchSupplyPledge(args) };
        }
        if (sandboxOut && payload) {
          sandboxOut.textContent = JSON.stringify(payload, null, 2);
        }
      });
    });

    this.render();
    this.runConformanceCheck();
  }

  _renderMap() {
    const wrap = document.getElementById("sector-map-canvas");
    if (!wrap) return;

    const peerX = 365;
    const peerY = 160;
    const harbor = this.shelters.find((s) => s.id === "harbor-civic") || this.shelters[0];

    const nodesSvg = this.shelters.map((s) => {
      const fill = s.status === "full" ? "#dc2626" : s.status === "nearly_full" ? "#d97706" : "#0f766e";
      const isSelected = this.selectedMapNodeId === s.id;
      const isPulsing = this.lastUpdatedHubId === s.id || isSelected;
      return `
        <g class="map-node" data-map-node="${esc(s.id)}" tabindex="0" role="button" aria-label="${esc(s.name)}: ${esc(s.availableBeds)} beds free">
          ${isPulsing ? `<circle cx="${s.mapX}" cy="${s.mapY}" r="18" fill="none" stroke="${fill}" stroke-width="2" class="pulse-ring"></circle>` : ""}
          <circle class="node-ring" cx="${s.mapX}" cy="${s.mapY}" r="14" fill="${fill}" stroke="${isSelected ? "#ffffff" : "#cbd5e1"}" stroke-width="${isSelected ? "3" : "1.8"}"></circle>
          <text x="${s.mapX}" y="${s.mapY + 4}" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="700">${esc(s.availableBeds)}</text>
          <rect x="${s.mapX - 66}" y="${s.mapY + 19}" width="132" height="20" rx="6" fill="rgba(15,23,42,0.88)" stroke="rgba(148,163,184,0.4)" stroke-width="1"></rect>
          <text x="${s.mapX}" y="${s.mapY + 32}" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="600">${esc(s.name.replace(" School Gym", "").replace(" Recreation Annex", ""))}</text>
        </g>
      `;
    }).join("");

    const peerSelected = this.selectedMapNodeId === "medbridge-clinic";
    wrap.innerHTML = `
      <svg viewBox="0 0 740 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sector 4 Emergency Relief Tactical Map">
        <defs>
          <pattern id="grid40" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.10)" stroke-width="1"/>
          </pattern>
          <pattern id="surgeHatch" width="10" height="10" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
            <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(239,68,68,0.38)" stroke-width="2.5"/>
          </pattern>
        </defs>
        <rect width="740" height="300" fill="#0b1622"/>
        <rect width="740" height="300" fill="url(#grid40)"/>

        <path d="M 0,250 Q 170,220 350,255 T 740,245 L 740,300 L 0,300 Z" fill="#0f2942"/>
        <path d="M 420,235 Q 570,205 740,225 L 740,295 L 410,295 Z" fill="url(#surgeHatch)" stroke="rgba(239,68,68,0.55)" stroke-width="1.2"/>
        <text x="645" y="282" text-anchor="middle" fill="#fca5a5" font-size="10" font-weight="600">⚠ STORM SURGE ZONE</text>

        <path d="M 40,100 L 700,92" stroke="rgba(148,163,184,0.22)" stroke-width="4" fill="none"/>
        <path d="M 170,20 L 260,245" stroke="rgba(148,163,184,0.20)" stroke-width="3.5" fill="none"/>
        <path d="M 430,20 L 365,160 L 585,225" stroke="rgba(148,163,184,0.20)" stroke-width="3" fill="none"/>

        <line x1="${harbor.mapX}" y1="${harbor.mapY}" x2="${peerX}" y2="${peerY}" stroke="#60a5fa" stroke-width="2" class="peer-link-line"/>
        <rect x="205" y="135" width="136" height="17" rx="5" fill="rgba(11,22,34,0.92)" stroke="rgba(96,165,250,0.45)" stroke-width="1"/>
        <text x="273" y="146.5" text-anchor="middle" fill="#93c5fd" font-size="8.8" font-weight="600">nsdeploy-link/v1 · PII-safe</text>

        ${nodesSvg}

        <g class="map-node" data-map-node="medbridge-clinic" tabindex="0" role="button" aria-label="MedBridge Mobile Clinic Peer Node">
          <circle cx="${peerX}" cy="${peerY}" r="18" fill="none" stroke="#3b82f6" stroke-width="2" class="pulse-ring"></circle>
          <circle class="node-ring" cx="${peerX}" cy="${peerY}" r="14" fill="#2563eb" stroke="${peerSelected ? "#ffffff" : "#bfdbfe"}" stroke-width="${peerSelected ? "3" : "1.8"}"></circle>
          <text x="${peerX}" y="${peerY + 4.5}" text-anchor="middle" fill="#ffffff" font-size="13" font-weight="700">✚</text>
          <rect x="${peerX - 72}" y="${peerY + 19}" width="144" height="20" rx="6" fill="rgba(30,58,138,0.92)" stroke="#60a5fa" stroke-width="1"></rect>
          <text x="${peerX}" y="${peerY + 32}" text-anchor="middle" fill="#eff6ff" font-size="10" font-weight="600">MedBridge Clinic (Peer)</text>
        </g>

        <text x="16" y="24" fill="rgba(226,232,240,0.75)" font-size="11" font-weight="700">SECTOR 4 · LIVE MESH TOPOLOGY</text>
        <text x="16" y="39" fill="rgba(148,163,184,0.85)" font-size="9.5">Numbers inside pins = live free beds · Click any node to inspect</text>
      </svg>
    `;

    wrap.querySelectorAll("[data-map-node]").forEach((el) => {
      const select = () => {
        this.selectedMapNodeId = el.getAttribute("data-map-node");
        this._renderMap();
        this._renderMapInspector();
      };
      el.addEventListener("click", select);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      });
    });

    this._renderMapInspector();
  }

  _renderMapInspector() {
    const box = document.getElementById("map-inspector");
    if (!box) return;

    if (this.selectedMapNodeId === "medbridge-clinic") {
      box.innerHTML = `
        <div>
          <strong>✚ MedBridge Mobile Clinic (Standalone Peer Agent Node)</strong>
          <div class="muted">410 Cedar Ave · 14/16 Insulin Solar Fridge Slots · 6 CPAP Battery Bays · Pediatric Triage 08:00–18:00</div>
        </div>
        <a href="peer-clinic/" target="_blank" class="btn-primary btn-sm" style="text-decoration:none;">Open Peer Clinic Site ↗</a>
      `;
      return;
    }

    const s = this.shelters.find((x) => x.id === this.selectedMapNodeId) || this.shelters[0];
    if (!s) return;
    const badges = [
      s.stepFree ? "♿ Step-Free" : null,
      s.medicalPower ? "⚡ Medical Power" : null,
      s.petFriendly ? "🐾 Pets OK" : null,
    ].filter(Boolean).join(" · ");
    box.innerHTML = `
      <div>
        <strong>${esc(s.name)}</strong> (${esc(s.district)} · ${esc(s.availableBeds)}/${esc(s.totalBeds)} beds free)
        <div class="muted">${esc(s.address)}${badges ? ` · ${badges}` : ""}</div>
      </div>
      <button type="button" class="btn-primary btn-sm" id="btn-map-reserve">Reserve at ${esc(s.name.split(" ")[0])}</button>
    `;
    const btn = document.getElementById("btn-map-reserve");
    if (btn) {
      btn.addEventListener("click", () => {
        this.prefillForm({ actionType: "bed_reservation", shelterId: s.id, quantity: 2 });
      });
    }
  }

  _renderAuditLog() {
    const list = document.getElementById("audit-log");
    if (!list) return;
    list.innerHTML = this.auditLog.map((e) => `
      <li class="audit-item">
        <div class="audit-meta">
          <span class="muted">${esc(e.time)}</span>
          <span class="pill-effect ${esc(e.effect)}">${esc(e.effect)}</span>
          <code>${esc(e.tool)}</code>
          <span>${esc(e.summary)}</span>
        </div>
        <span class="badge badge-ok" style="font-size:0.68rem;">${esc(e.privacy)}</span>
      </li>
    `).join("");
  }

  exportReport() {
    const report = {
      exportedAt: new Date().toISOString(),
      protocol: "worldwide-agentic-web-mvp-0.3",
      ...this.getState(),
      auditLog: this.auditLog,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aidmesh-sector4-report-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.recordAudit({
      source: "ui",
      tool: "export_dispatch_report",
      effect: "read",
      privacy: "LOCAL ONLY",
      summary: "Downloaded offline JSON incident & dispatch snapshot.",
    });
  }
}

export const App = {
  page: new AidMeshPage(),
};

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => App.page.mount());
}