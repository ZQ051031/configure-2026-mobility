# FleetPulse — Real-Time Fleet Tracking, Geofencing & CAN Health on Condense

Built for **Configure 2026 (Condense x Bosch Mobility)**.

**Domain:** Fleet Management and Tracking — live interactive map, dynamic polygon & circle geofencing, zero-emission zone enforcement, and real-time CAN-bus vehicle health alerts.

> **Why this direction:** Fleet Management and Tracking is our registered mobility area of interest and directly showcases Condense's core strengths: high-frequency telematics ingestion (Condense Telematics Data Simulator / HTTP / Teltonika / iTriangle), stateful real-time stream processing via a Condense Custom Transform (`Dockerfile` + KafkaJS), and sub-second alert routing to a live operations dashboard.

---

## What It Does

1. **Multi-Format Real-Time Ingestion (`vehicle.telemetry.raw`)**
   - Normalizes heterogeneous payloads seamlessly: Condense's built-in **Telematics Data Simulator** (flat snake_case), nested GPS + CAN/OBD-II JSON, and FleetPulse's synthetic 8-vehicle Bengaluru fleet simulator (EVs, ICE freight trucks, and cold-chain hybrids).
2. **Stateful Condense Custom Transform (`packages/transform`)**
   - **Polygon & Circle Geofencing:** Ray-casting point-in-polygon and Haversine radius evaluation across 5 Bengaluru mobility zones (Bosch Adugodi Mobility Hub, Electronic City Logistics Park, Whitefield EV Charging Depot, CBD Zero-Emission Restricted Zone, Outer Ring Road Freight Corridor) plus runtime user-created zones.
   - **Powertrain-Aware Policy Enforcement:** ICE vehicles entering the CBD Zero-Emission Restricted Zone trigger a `critical` `RESTRICTED_ZONE_BREACH` alert, while EVs log a standard `info` `GEOFENCE_ENTER`.
   - **Noise-Resistant Safety & Dwell Rules:** `OVERSPEED` requires sustained speeding past `OVERSPEED_DURATION_MS` (eliminating GPS jitter false positives), `GEOFENCE_DWELL_EXCEEDED` tracks zone dwell times, and `HARSH_BRAKING` detects sudden deceleration.
   - **CAN-Bus Vehicle Health Scoring (0–100):** Evaluates coolant/thermal temperature, fuel/EV SoC, 12V auxiliary voltage, tire pressure, and OBD-II DTC fault codes (`P0217`, `P0562`, `P0A80`, `U0100`, etc.) to classify each vehicle as `healthy`, `warning`, or `critical`.
   - Routes enriched vehicle state to `vehicle.telemetry.enriched` and deduplicated alerts to `fleet.alerts`.
3. **Live Mission-Control Dashboard (`packages/frontend` + `packages/backend`)**
   - **Interactive Dark Map (Leaflet + free CartoDB tiles, zero paid API keys):** Heading-rotated vehicle markers color-coded by health, clickable route trails, and geofence overlays.
   - **Vehicle CAN-Bus Inspector:** Live speed vs. zone limit, thermal/RPM/voltage/SoC gauges, active DTC breakdown, and per-vehicle fault injection.
   - **Live Alerts & Dynamic Geofence Manager:** Filterable alert stream with one-click Acknowledge + map focus, plus click-on-map creation of new circular geofences evaluated immediately on the live stream.
   - **SSE Push Streaming (`/api/stream`):** Sub-second UI updates without polling.

---

## Architecture

```
  Condense Telematics Simulator / HTTP Input Connector / FleetPulse GPS+CAN Simulator
                                       |
                                       v
                     Kafka Topic: vehicle.telemetry.raw
                                       |
                                       v
        +--------------------------------------------------------------+
        |  Condense Custom Transform (packages/transform, Dockerfile)  |
        |  - Schema Normalizer (Condense Simulator + GPS/CAN JSON)     |
        |  - Ray-Casting Polygon & Haversine Circle Geofence Engine    |
        |  - Stateful Dwell, Sustained Overspeed & Harsh Brake Rules   |
        |  - CAN-Bus Health Score (0-100) & Alert Deduplication        |
        +--------------------------------------------------------------+
                        |                             |
                        v                             v
         Kafka: vehicle.telemetry.enriched     Kafka: fleet.alerts
                        |                             |
                        +--------------+--------------+
                                       v
             FleetPulse Streaming Gateway (packages/backend)
             - KafkaJS Consumer/Producer OR Local Kafka-Compatible Broker
             - REST API (/api/vehicles, /api/geofences, /api/alerts, /api/ingest)
             - Server-Sent Events (/api/stream)
                                       |
                                       v
               FleetPulse Live Dashboard (packages/frontend)
               React 18 + TypeScript + Leaflet (OpenStreetMap/CARTO)
```

---

## Quick Start (Local, Zero Cost, No Paid API Keys)

### Option 1: Single-Command Local Mode (No Docker Required)

Runs the exact same `@fleetpulse/transform` stream processor over an in-process Kafka-compatible topic pipeline (`vehicle.telemetry.raw` → `vehicle.telemetry.enriched` + `fleet.alerts`) with the 8-vehicle Bengaluru GPS+CAN simulator:

```bash
npm install
npm start
```

Open **http://localhost:4000** in your browser.

For hot-reload development (backend on `:4000`, Vite frontend on `:5173`):

```bash
npm run dev
```

### Option 2: Full Local Kafka Broker Mode (Docker Compose + Redpanda)

Runs an Apache Kafka-compatible Redpanda broker, creates the 3 topics, and runs the Condense Custom Transform container, simulator container, and backend/dashboard container end-to-end:

```bash
docker compose up --build
```

Open **http://localhost:4000**. Check the transform container health probe at `http://localhost:8080/healthz`.

---

## Condense Workspace Setup (Configure 2026)

Deploy FleetPulse directly onto your team's **Condense** workspace:

1. **Create Kafka Topics** in your Condense workspace (`Kafka → Topics`):
   - `vehicle.telemetry.raw`
   - `vehicle.telemetry.enriched`
   - `fleet.alerts`
2. **Create & Publish the Custom Transform** (`Applications → Create Application`):
   - Connect GitHub repository `ZQ051031/configure-2026-mobility`, branch `main`.
   - Application Name: `fleetpulse-transform`
   - Publish as: **Custom Transform**
   - The root `Dockerfile` builds and runs `packages/transform/dist/kafka-runner.js` and exposes `/healthz` on port `8080`.
   - Click **Build Application**, then **Publish Application**.
3. **Wire the Pipeline in Condense Pipeline Editor**:
   - **Input Connector:** Add either Condense's built-in **Data Simulator (`Telematics Data Simulator`, interval `1000ms`, topic `vehicle.telemetry.raw`)** or an **HTTP Input Connector** (or point `packages/simulator` at your Condense Kafka broker).
   - **Transform:** Add **Custom Transform → `fleetpulse-transform`** and configure ENVs:
     ```env
     KAFKA_BROKERS=<your-condense-kafka-bootstrap>
     KAFKA_SECURITY_PROTOCOL=SASL_SSL
     KAFKA_SASL_MECHANISM=scram-sha-512
     KAFKA_SASL_USERNAME=<your-workspace-username>
     KAFKA_SASL_PASSWORD=<your-workspace-password>
     KAFKA_GROUP_ID=fleetpulse-transform-v1
     INPUT_TOPIC=vehicle.telemetry.raw
     ENRICHED_TOPIC=vehicle.telemetry.enriched
     ALERTS_TOPIC=fleet.alerts
     ```
   - **Deploy** the pipeline and verify messages flowing in `vehicle.telemetry.enriched` and `fleet.alerts` via Condense's Subscribe tester.
4. **Connect the FleetPulse Dashboard to Condense**:
   ```bash
   cp .env.example .env
   # Set STREAM_MODE=kafka and your Condense KAFKA_* credentials in .env
   npm start
   ```

---

## Testing

Run all unit and end-to-end API/SSE integration tests:

```bash
npm test
npm run typecheck
```

Test coverage includes:
- `tests/transform.test.ts`: Condense Telematics Simulator normalizer, nested GPS+CAN normalizer, Haversine/bearing/ray-casting geometry, geofence enter/exit/dwell, ICE vs EV zero-emission restricted zone enforcement, sustained overspeed duration filter, harsh braking, and CAN-bus overheat/low-energy/battery/DTC health scoring.
- `tests/api.test.ts`: End-to-end `/api/ingest` → transform → `/api/vehicles` & `/api/alerts`, alert acknowledgement, dynamic geofence CRUD, and `/api/stream` SSE snapshot delivery.

---

## REST & Streaming API

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Pipeline mode, topic counters, throughput (ev/s), and latency |
| `/api/vehicles` | `GET` | Live enriched state for all tracked vehicles |
| `/api/vehicles/:id` | `GET` | Detailed telemetry, trail, and alert history for one vehicle |
| `/api/geofences` | `GET / POST` | List or create live polygon/circle geofences |
| `/api/geofences/:id` | `PATCH / DELETE` | Toggle/edit or delete a geofence at runtime |
| `/api/alerts` | `GET` | Live alert feed (`?severity=`, `?vehicleId=`, `?unacknowledged=true`) |
| `/api/alerts/:id/ack` | `POST` | Acknowledge an alert |
| `/api/ingest` | `POST` | Ingest raw telemetry JSON (Condense Telematics or GPS+CAN format) |
| `/api/simulator/inject` | `POST` | Inject demo scenario (`geofence_breach`, `overheat`, `overspeed`, `low_energy`, `harsh_brake`, `dtc_fault`) |
| `/api/stream` | `GET` | Server-Sent Events (SSE) real-time push stream |
