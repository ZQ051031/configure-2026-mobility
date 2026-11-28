import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  EnrichedVehicleState,
  FleetAlert,
  Geofence,
  PipelineMetrics,
  StreamEvent,
} from '@fleetpulse/shared';
import {
  Activity,
  AlertTriangle,
  Flame,
  Gauge,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { FleetMap } from './components/FleetMap';
import { VehicleInspector } from './components/VehicleInspector';
import { AlertsPanel } from './components/AlertsPanel';
import { GeofencePanel } from './components/GeofencePanel';

export const App: React.FC = () => {
  const [vehiclesMap, setVehiclesMap] = useState<Record<string, EnrichedVehicleState>>({});
  const [alerts, setAlerts] = useState<FleetAlert[]>([]);
  const [geofences, setGeofences] = useState<Geofence[]>([]);
  const [metrics, setMetrics] = useState<PipelineMetrics | null>(null);
  const [connected, setConnected] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'alerts' | 'geofences'>('alerts');
  const [pickedCoord, setPickedCoord] = useState<[number, number] | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data) as StreamEvent;
        switch (ev.kind) {
          case 'snapshot': {
            const map: Record<string, EnrichedVehicleState> = {};
            for (const v of ev.vehicles) map[v.vehicleId] = v;
            setVehiclesMap(map);
            setAlerts(ev.alerts);
            setGeofences(ev.geofences);
            setMetrics(ev.metrics);
            setSelectedVehicleId((prev) => prev ?? ev.vehicles[0]?.vehicleId ?? null);
            break;
          }
          case 'vehicle':
            setVehiclesMap((prev) => ({ ...prev, [ev.vehicle.vehicleId]: ev.vehicle }));
            break;
          case 'alert':
            setAlerts((prev) => [ev.alert, ...prev].slice(0, 200));
            break;
          case 'alert_ack':
            setAlerts((prev) =>
              prev.map((a) =>
                a.id === ev.alertId
                  ? { ...a, acknowledged: true, acknowledgedAt: ev.acknowledgedAt }
                  : a,
              ),
            );
            break;
          case 'geofences':
            setGeofences(ev.geofences);
            break;
          case 'metrics':
            setMetrics(ev.metrics);
            break;
        }
      } catch {
        // ignore malformed stream frame
      }
    };
    return () => es.close();
  }, []);

  const vehicles = useMemo(
    () => Object.values(vehiclesMap).sort((a, b) => a.vehicleId.localeCompare(b.vehicleId)),
    [vehiclesMap],
  );

  const selectedVehicle = selectedVehicleId ? vehiclesMap[selectedVehicleId] ?? null : null;

  const avgHealth = useMemo(() => {
    if (vehicles.length === 0) return 100;
    return Math.round(vehicles.reduce((acc, v) => acc + v.healthScore, 0) / vehicles.length);
  }, [vehicles]);

  const handleAcknowledge = useCallback(async (alertId: string) => {
    await fetch(`/api/alerts/${encodeURIComponent(alertId)}/ack`, { method: 'POST' });
  }, []);

  const handleInject = useCallback(
    async (scenario: string, vehicleId?: string) => {
      const res = await fetch('/api/simulator/inject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario, vehicleId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { vehicleId: string };
        setSelectedVehicleId(data.vehicleId);
        showToast(`Injected ${scenario.replace('_', ' ')} on ${data.vehicleId}`);
      }
    },
    [showToast],
  );

  const handleTogglePause = useCallback(async () => {
    const res = await fetch('/api/simulator/toggle', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { paused: boolean };
      showToast(data.paused ? 'Stream paused' : 'Stream resumed');
    }
  }, [showToast]);

  const handleCreateGeofence = useCallback(
    async (gf: Omit<Geofence, 'id'>) => {
      const res = await fetch('/api/geofences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gf),
      });
      if (res.ok) showToast(`Added live geofence "${gf.name}"`);
    },
    [showToast],
  );

  const handleToggleGeofence = useCallback(async (id: string, enabled: boolean) => {
    await fetch(`/api/geofences/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
  }, []);

  const handleDeleteGeofence = useCallback(
    async (id: string) => {
      await fetch(`/api/geofences/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast('Geofence removed');
    },
    [showToast],
  );

  const isPaused = metrics?.status === 'paused';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Radio size={18} />
          </div>
          <div>
            <h1>FleetPulse</h1>
            <div className="brand-sub">
              Real-Time Fleet Tracking, Geofencing &amp; CAN Health · Configure 2026 (Condense x Bosch Mobility)
            </div>
          </div>
        </div>

        <div className="kpi-strip">
          <div className="kpi-pill">
            <span
              className={`status-dot ${!connected ? 'disconnected' : isPaused ? 'paused' : ''}`}
            />
            <div>
              <div className="kpi-label">Pipeline</div>
              <div className="kpi-val">
                {metrics?.mode === 'kafka' ? 'Condense Kafka' : 'Local Stream'} ·{' '}
                {connected ? (isPaused ? 'Paused' : 'Live') : 'Reconnecting'}
              </div>
            </div>
          </div>
          <div className="kpi-pill">
            <Truck size={15} color="#38bdf8" />
            <div>
              <div className="kpi-label">Active Fleet</div>
              <div className="kpi-val">{vehicles.length} vehicles</div>
            </div>
          </div>
          <div className="kpi-pill">
            <Activity size={15} color="#22c55e" />
            <div>
              <div className="kpi-label">Throughput</div>
              <div className="kpi-val">
                {metrics?.topics.enriched.messagesPerSec ?? 0} ev/s · {metrics?.avgLatencyMs ?? 0}ms
              </div>
            </div>
          </div>
          <div className="kpi-pill">
            <AlertTriangle size={15} color="#ef4444" />
            <div>
              <div className="kpi-label">Open Alerts</div>
              <div className="kpi-val">{metrics?.unacknowledgedAlerts ?? 0}</div>
            </div>
          </div>
          <div className="kpi-pill">
            <div>
              <div className="kpi-label">Fleet Health</div>
              <div className="kpi-val">{avgHealth}/100</div>
            </div>
          </div>
        </div>
      </header>

      <div className="workspace">
        {/* Left Sidebar: Fleet Roster + Vehicle CAN Inspector */}
        <aside className="sidebar">
          <div className="panel-header">
            <span>Fleet Roster ({vehicles.length})</span>
            <span style={{ color: '#4ade80' }}>
              {metrics?.healthyCount ?? 0} OK · {metrics?.criticalCount ?? 0} CRIT
            </span>
          </div>
          <div className="scroll-body" data-testid="fleet-roster">
            {vehicles.map((v) => (
              <div
                key={v.vehicleId}
                className={`vehicle-card ${v.vehicleId === selectedVehicleId ? 'selected' : ''}`}
                onClick={() => setSelectedVehicleId(v.vehicleId)}
              >
                <div className="vehicle-row">
                  <span className="vehicle-name">{v.vehicleName}</span>
                  <span className={`badge ${v.healthStatus}`}>{v.healthScore}</span>
                </div>
                <div className="vehicle-row" style={{ marginTop: 4 }}>
                  <span className="vehicle-meta">
                    {v.speedKmph} km/h · {v.can.fuelOrSocPct}%{' '}
                    {v.powertrain === 'ev' ? 'SoC' : 'Fuel'}
                  </span>
                  <span className={`badge ${v.powertrain}`}>{v.powertrain}</span>
                </div>
                {v.activeGeofenceNames.length > 0 && (
                  <div className="vehicle-meta" style={{ color: '#7dd3fc', marginTop: 3 }}>
                    Zone: {v.activeGeofenceNames[0]}
                  </div>
                )}
              </div>
            ))}
          </div>

          <VehicleInspector vehicle={selectedVehicle} onInjectFault={handleInject} />
        </aside>

        {/* Center: Interactive Map + Pipeline & Demo Bar */}
        <main className="map-column">
          <FleetMap
            vehicles={vehicles}
            geofences={geofences}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={setSelectedVehicleId}
            onMapClick={(lat, lng) => {
              setPickedCoord([lat, lng]);
              if (rightTab === 'geofences') {
                showToast(`Picked coordinates ${lat}, ${lng}`);
              }
            }}
          />

          {toast && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 1000,
                background: 'rgba(15, 23, 42, 0.94)',
                border: '1px solid var(--accent)',
                color: '#e0f2fe',
                padding: '7px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {toast}
            </div>
          )}

          <div className="demo-bar">
            <div className="topic-strip">
              <span>Topics:</span>
              <span className="topic-pill">
                {metrics?.topics.raw.name ?? 'vehicle.telemetry.raw'} ({metrics?.topics.raw.messagesTotal ?? 0})
              </span>
              <span>→</span>
              <span className="topic-pill">
                {metrics?.topics.enriched.name ?? 'vehicle.telemetry.enriched'}
              </span>
              <span>+</span>
              <span className="topic-pill">
                {metrics?.topics.alerts.name ?? 'fleet.alerts'} ({metrics?.topics.alerts.messagesTotal ?? 0})
              </span>
            </div>

            <div className="demo-actions">
              <button className="btn danger" onClick={() => handleInject('geofence_breach')}>
                <ShieldAlert size={12} /> Breach Restricted Zone
              </button>
              <button className="btn danger" onClick={() => handleInject('overheat')}>
                <Flame size={12} /> Engine Overheat
              </button>
              <button className="btn warn" onClick={() => handleInject('overspeed')}>
                <Gauge size={12} /> Overspeed
              </button>
              <button className="btn primary" onClick={handleTogglePause}>
                {isPaused ? <Play size={12} /> : <Pause size={12} />}
                {isPaused ? 'Resume' : 'Pause'}
              </button>
            </div>
          </div>
        </main>

        {/* Right Sidebar: Live Alerts & Geofences */}
        <aside className="rightbar">
          <div className="tab-bar">
            <button
              className={`tab-btn ${rightTab === 'alerts' ? 'active' : ''}`}
              onClick={() => setRightTab('alerts')}
            >
              Live Alerts ({metrics?.unacknowledgedAlerts ?? 0})
            </button>
            <button
              className={`tab-btn ${rightTab === 'geofences' ? 'active' : ''}`}
              onClick={() => setRightTab('geofences')}
            >
              Geofences ({geofences.length})
            </button>
          </div>

          {rightTab === 'alerts' ? (
            <AlertsPanel
              alerts={alerts}
              onAcknowledge={handleAcknowledge}
              onFocusVehicle={setSelectedVehicleId}
            />
          ) : (
            <GeofencePanel
              geofences={geofences}
              pickedCoord={pickedCoord}
              onCreate={handleCreateGeofence}
              onToggle={handleToggleGeofence}
              onDelete={handleDeleteGeofence}
            />
          )}
        </aside>
      </div>
    </div>
  );
};
