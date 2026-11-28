import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cors from 'cors';
import type { Geofence, StreamEvent } from '@fleetpulse/shared';
import type { FaultScenario } from '@fleetpulse/simulator';
import type { FleetPipelineService } from './pipeline.js';

const VALID_SCENARIOS: FaultScenario[] = [
  'geofence_breach',
  'overheat',
  'overspeed',
  'low_energy',
  'harsh_brake',
  'dtc_fault',
];

export function createApp(pipeline: FleetPipelineService): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      service: 'fleetpulse-backend',
      ok: true,
      metrics: pipeline.getMetrics(),
    });
  });

  app.get('/api/vehicles', (_req, res) => {
    res.json({ vehicles: pipeline.getVehicles() });
  });

  app.get('/api/vehicles/:id', (req, res) => {
    const vehicle = pipeline.getVehicle(req.params.id);
    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }
    const alerts = pipeline.getAlerts({ vehicleId: vehicle.vehicleId });
    res.json({ vehicle, alerts });
  });

  app.get('/api/geofences', (_req, res) => {
    res.json({ geofences: pipeline.getGeofences() });
  });

  app.post('/api/geofences', (req, res) => {
    const body = req.body as Partial<Geofence>;
    if (!body.name || !body.shape || typeof body.speedLimitKmph !== 'number') {
      res.status(400).json({ error: 'name, shape, and speedLimitKmph are required' });
      return;
    }
    if (body.shape === 'circle' && (!body.center || typeof body.radiusMeters !== 'number')) {
      res.status(400).json({ error: 'circle geofence requires center [lat, lng] and radiusMeters' });
      return;
    }
    if (body.shape === 'polygon' && (!Array.isArray(body.polygon) || body.polygon.length < 3)) {
      res.status(400).json({ error: 'polygon geofence requires at least 3 vertices' });
      return;
    }
    const created = pipeline.addGeofence({
      id: body.id,
      name: body.name,
      category: body.category ?? 'logistics',
      shape: body.shape,
      polygon: body.polygon,
      center: body.center,
      radiusMeters: body.radiusMeters,
      speedLimitKmph: body.speedLimitKmph,
      restricted: body.restricted ?? false,
      maxDwellMs: body.maxDwellMs ?? 45000,
      color: body.color ?? '#38bdf8',
      enabled: body.enabled ?? true,
    });
    res.status(201).json({ geofence: created });
  });

  app.patch('/api/geofences/:id', (req, res) => {
    const updated = pipeline.updateGeofence(req.params.id, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Geofence not found' });
      return;
    }
    res.json({ geofence: updated });
  });

  app.delete('/api/geofences/:id', (req, res) => {
    const ok = pipeline.deleteGeofence(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Geofence not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  app.get('/api/alerts', (req, res) => {
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : undefined;
    const unacknowledgedOnly = req.query.unacknowledged === 'true';
    res.json({
      alerts: pipeline.getAlerts({ severity, vehicleId, unacknowledgedOnly }),
    });
  });

  app.post('/api/alerts/:id/ack', (req, res) => {
    const updated = pipeline.acknowledgeAlert(req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Alert not found' });
      return;
    }
    res.json({ alert: updated });
  });

  app.post('/api/ingest', async (req, res) => {
    try {
      const result = await pipeline.ingest(req.body);
      res.status(202).json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/simulator/inject', (req, res) => {
    const { scenario, vehicleId } = (req.body ?? {}) as {
      scenario?: FaultScenario;
      vehicleId?: string;
    };
    if (!scenario || !VALID_SCENARIOS.includes(scenario)) {
      res.status(400).json({ error: `scenario must be one of: ${VALID_SCENARIOS.join(', ')}` });
      return;
    }
    const targetVehicleId = pipeline.injectScenario(scenario, vehicleId);
    res.json({ injected: true, scenario, vehicleId: targetVehicleId });
  });

  app.post('/api/simulator/toggle', (req, res) => {
    const desired =
      typeof req.body?.paused === 'boolean' ? req.body.paused : !pipeline.isPaused();
    const paused = pipeline.setPaused(desired);
    res.json({ paused });
  });

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (ev: StreamEvent) => {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    send(pipeline.getSnapshotEvent());

    const listener = (ev: StreamEvent) => send(ev);
    pipeline.events.on('stream', listener);

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      pipeline.events.off('stream', listener);
      res.end();
    });
  });

  // Serve built frontend if present
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  return app;
}
