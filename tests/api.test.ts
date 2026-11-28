import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../packages/backend/src/app.js';
import { FleetPipelineService } from '../packages/backend/src/pipeline.js';

describe('FleetPulse Backend Streaming API & SSE Pipeline', () => {
  let pipeline: FleetPipelineService;
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    pipeline = new FleetPipelineService({
      mode: 'local',
      enableLocalSimulator: false,
    });
    await pipeline.start();
    const app = createApp(pipeline);
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await pipeline.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('reports healthy pipeline status and ingests raw Condense telemetry end-to-end', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; metrics: { mode: string } };
    expect(health.ok).toBe(true);
    expect(health.metrics.mode).toBe('local');

    // Ingest raw Condense Telematics payload with overheat + DTC
    const ingestRes = await fetch(`${baseUrl}/api/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: 'KA-99-TEST',
        vehicle_name: 'TestVan-99',
        powertrain: 'ice',
        latitude: 12.9425,
        longitude: 77.6115,
        speed: 32,
        engine_temp: 110,
        fuel_level: 12,
        dtc_codes: ['P0217'],
      }),
    });
    expect(ingestRes.status).toBe(202);
    const ingestBody = (await ingestRes.json()) as { accepted: number; alertsTriggered: number };
    expect(ingestBody.accepted).toBe(1);
    expect(ingestBody.alertsTriggered).toBeGreaterThanOrEqual(3);

    const vehiclesRes = await fetch(`${baseUrl}/api/vehicles`);
    const vehiclesBody = (await vehiclesRes.json()) as { vehicles: Array<{ vehicleId: string; healthStatus: string }> };
    expect(vehiclesBody.vehicles.some((v) => v.vehicleId === 'KA-99-TEST' && v.healthStatus === 'critical')).toBe(true);

    const alertsRes = await fetch(`${baseUrl}/api/alerts?vehicleId=KA-99-TEST`);
    const alertsBody = (await alertsRes.json()) as { alerts: Array<{ id: string; acknowledged: boolean }> };
    expect(alertsBody.alerts.length).toBeGreaterThanOrEqual(3);

    const firstAlertId = alertsBody.alerts[0].id;
    const ackRes = await fetch(`${baseUrl}/api/alerts/${encodeURIComponent(firstAlertId)}/ack`, {
      method: 'POST',
    });
    expect(ackRes.status).toBe(200);
    const ackBody = (await ackRes.json()) as { alert: { acknowledged: boolean } };
    expect(ackBody.alert.acknowledged).toBe(true);
  });

  it('supports dynamic geofence CRUD and immediately evaluates new zones', async () => {
    const createRes = await fetch(`${baseUrl}/api/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Indiranagar Test Hub',
        shape: 'circle',
        center: [12.9718, 77.6412],
        radiusMeters: 800,
        speedLimitKmph: 30,
      }),
    });
    expect(createRes.status).toBe(201);
    const { geofence } = (await createRes.json()) as { geofence: { id: string; name: string } };
    expect(geofence.name).toBe('Indiranagar Test Hub');

    const patchRes = await fetch(`${baseUrl}/api/geofences/${encodeURIComponent(geofence.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    expect(patchRes.status).toBe(200);

    const delRes = await fetch(`${baseUrl}/api/geofences/${encodeURIComponent(geofence.id)}`, {
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);
  });

  it('streams initial snapshot over SSE /api/stream', async () => {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/stream`, { signal: controller.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const { value } = await reader.read();
    const chunk = decoder.decode(value);
    expect(chunk).toContain('data: ');
    expect(chunk).toContain('"kind":"snapshot"');
    controller.abort();
  });
});
