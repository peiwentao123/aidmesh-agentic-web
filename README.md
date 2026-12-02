# AidMesh — Open Agentic Disaster Relief & Mutual-Aid Coordination Network

> **Live Demo**: https://peiwentao123.github.io/aidmesh-agentic-web/  
> **Live Peer Clinic Node**: https://peiwentao123.github.io/aidmesh-agentic-web/peer-clinic/  
> **Repository**: https://github.com/peiwentao123/aidmesh-agentic-web

An open-source, zero-server **Open Agentic Website** built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) (Cognizant AI Lab, Mozilla, MIT Media Lab NANDA, AWS), conforming to **Worldwide Agentic Web MVP Profile 0.3**.

## What Makes AidMesh Different
During floods, earthquakes, or grid outages, centralized cloud platforms fail or lock communities into proprietary silos. **AidMesh** turns any static HTTPS webpage into an interoperable relief coordination node that runs a **4-agent Neuro SAN network + standalone peer medical clinic site** directly inside the visitor's browser:

- **Interactive Sector 4 Live Relief Map (Zero-Dependency SVG)**:
  - Live clickable markers for all 4 shelters with real-time free bed counts, color-coded capacity status, storm-surge flood zone overlay, pulsing update indicators, and an animated `nsdeploy-link/v1` peer link to MedBridge Mobile Clinic.
- **4 Cooperating Internal Agents** (`aidmesh_relief.network.json`):
  - `relief_coordinator` (*front_man*): triages requests, delegates to specialists, enforces `sly_data` privacy rules, and renders CRUSE v1 bar charts/tables/choice cards.
  - `shelter_navigator`: filters shelters by step-free access, backup medical power (CPAP/O₂), pet rules, and live bed counts.
  - `supply_matcher`: tracks critical supply stock levels (potable water, insulin cold-packs, solar power banks, infant formula) and logs confirmed volunteer pledges.
  - `clinic_triage_agent`: handles anonymized clinical resource handoffs (insulin cold-chain slots, CPAP battery swaps, pediatric triage hours).
- **Standalone Live Peer Agent Website** (`peer-clinic/index.html` + `peer-clinic/agent-manifest.json` + `links.json`):
  - Co-hosts an independent **MedBridge Mobile Clinic** Open Agentic Website that publishes its own manifest and network graph while enforcing strict privacy isolation (zero PII or API key forwarding).
- **8 Registered Site Actions** (`site-actions.js`) + **Zero-Key Tool Sandbox & Privacy Audit Log**:
  - Shared single source of truth between the interactive Command Dashboard, the Zero-Key Tool Sandbox (for instant review without an API key), and the LLM (`get_mesh_state`, `search_shelters`, `search_supplies`, `get_safety_protocols`, `prefill_dispatch_form`, plus 3 `irreversible` write actions with browser-owned confirmation: `reserve_shelter_bed`, `dispatch_supply_pledge`, `cancel_dispatch`).
  - Offline `localStorage` persistence + 1-click JSON incident report export for real-world disaster resilience.
- **Reusable Open Agentic Web Inspector**:
  - Built-in live conformance verifier that fetches and validates `agent-manifest.json`, `.network.json`, `links.json`, peer node manifests, `.well-known/agent-card.json`, and Mozilla Otari / BYOK router settings directly in the browser.

## Run Locally
```bash
python -m http.server 8088
# Open http://localhost:8088
```

## License
Apache-2.0 (bundles the Apache-2.0 `nsDeploy` browser runtime from `cognizant-ai-labs/agentic-web`).