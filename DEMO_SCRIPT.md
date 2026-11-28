# FleetPulse — Demo Video Script (Target: 2:45, <= 3 Minutes)

**Goal:** Show a real mobility problem, prove real-time streaming on Condense (Kafka topics + Custom Transform), and demonstrate live fleet tracking, geofencing, CAN-bus health, and sub-second alerts.

---

## 0:00 – 0:25 | The Problem & Solution (Title + Dashboard Overview)
- **On screen:** FleetPulse live dashboard (`http://localhost:4000`) with 8 Bengaluru fleet vehicles moving in real time across 5 geofenced zones.
- **Narration:**
  > "Commercial fleet operators in cities like Bengaluru manage mixed fleets of EVs, hybrids, and diesel trucks across depots, freight corridors, and zero-emission zones. Batch reports tell you hours too late that a truck breached a restricted zone or overheated on the Outer Ring Road.
  > Meet **FleetPulse** — a real-time fleet tracking, geofencing, and CAN-bus vehicle health application built on **Condense**."

## 0:25 – 0:55 | Condense Streaming Architecture
- **On screen:** Switch to your Condense workspace Pipeline view (or the architecture diagram in `README.md`) showing:
  - Input: Telematics Data Simulator / GPS+CAN Simulator → `vehicle.telemetry.raw`
  - Custom Transform: `fleetpulse-transform` (built from this repo's `Dockerfile`)
  - Output topics: `vehicle.telemetry.enriched` and `fleet.alerts`
- **Narration:**
  > "Every vehicle publishes GPS and CAN-bus telemetry to Condense topic `vehicle.telemetry.raw`. Our containerized Condense Custom Transform normalizes both Condense's built-in Telematics Simulator payloads and standard OBD-II/CAN streams, runs stateful ray-casting polygon and circle geofencing, evaluates sustained overspeed and thermal rules, computes a 0–100 vehicle health score, and routes enriched events to `vehicle.telemetry.enriched` and deduplicated alerts to `fleet.alerts` in milliseconds."

## 0:55 – 1:40 | Live Geofencing & Zero-Emission Zone Breach
- **On screen:** Back on the FleetPulse dashboard:
  1. Point to the KPI strip (`Pipeline: Live`, `Throughput ev/s`, `Latency ms`) and the bottom topic counters incrementing in real time.
  2. Click **`Breach Restricted Zone`** in the bottom demo bar.
  3. Watch `FreightHauler-04` (an ICE truck) enter the red **CBD Zero-Emission Restricted Zone** and immediately trigger a **Critical: Restricted Zone Breach** alert in the right-hand Live Alerts feed.
  4. Click **`Focus`** on the alert, then click **`Ack`** to acknowledge it.
- **Narration:**
  > "Watch what happens in real time: our EV vans can enter the CBD Zero-Emission Zone with an info event, but when an ICE freight truck crosses that same polygon boundary, FleetPulse immediately fires a critical Restricted Zone Breach alert over Server-Sent Events. Dispatchers can focus the vehicle on the map and acknowledge the alert in one click."

## 1:40 – 2:15 | CAN-Bus Vehicle Health & Dynamic Geofence Creation
- **On screen:**
  1. Click **`Engine Overheat`** (or click any vehicle and press `Inject Overheat`).
  2. Point to the **Vehicle Inspector** on the bottom-left: Coolant jumps above 105°C, active OBD-II DTC `P0217` appears with its human-readable description, the Health Score drops to Critical, and the vehicle marker turns red on the map.
  3. Switch the right sidebar tab to **`Geofences`**, click a point on the map to auto-fill coordinates, name it `HSR Dispatch Hub`, and click **`Add Zone`**.
- **Narration:**
  > "FleetPulse also monitors live CAN-bus health. When coolant temperature spikes and DTC `P0217` fires, the vehicle's health score drops immediately and surfaces in the inspector. Operators can also create new circular geofences live on the map — no redeployment needed — and the stream processor evaluates them on the very next telemetry tick."

## 2:15 – 2:45 | Verification & Wrap-Up
- **On screen:** Quick terminal cut showing `npm test` passing (12/12 unit + integration tests) and the GitHub repository URL (`https://github.com/ZQ051031/configure-2026-mobility`).
- **Narration:**
  > "Everything is open-source, tested with 12 automated unit and end-to-end streaming tests, runs with zero paid API keys, and deploys directly as a Condense Custom Transform via our root Dockerfile. That's FleetPulse for Configure 2026 — thank you!"
