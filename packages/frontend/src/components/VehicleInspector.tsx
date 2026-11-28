import React from 'react';
import type { EnrichedVehicleState } from '@fleetpulse/shared';
import { DTC_DESCRIPTIONS } from '@fleetpulse/shared';
import { Activity, AlertTriangle, Battery, Flame, Gauge, MapPin, ShieldAlert } from 'lucide-react';

interface VehicleInspectorProps {
  vehicle: EnrichedVehicleState | null;
  onInjectFault: (scenario: string, vehicleId: string) => void;
}

export const VehicleInspector: React.FC<VehicleInspectorProps> = ({ vehicle, onInjectFault }) => {
  if (!vehicle) {
    return (
      <div className="inspector" style={{ color: 'var(--muted)' }}>
        Select a vehicle from the fleet list or map to inspect live CAN-bus telemetry and geofence status.
      </div>
    );
  }

  const barColor =
    vehicle.healthStatus === 'critical'
      ? 'var(--critical)'
      : vehicle.healthStatus === 'warning'
        ? 'var(--warning)'
        : 'var(--healthy)';

  return (
    <div className="inspector" data-testid="vehicle-inspector">
      <div className="vehicle-row">
        <div>
          <div className="vehicle-name">{vehicle.vehicleName}</div>
          <div className="vehicle-meta">
            {vehicle.vehicleId} · {vehicle.driverName} · {vehicle.fleetGroup}
          </div>
        </div>
        <span className={`badge ${vehicle.healthStatus}`}>
          {vehicle.healthStatus} {vehicle.healthScore}
        </span>
      </div>

      <div className="health-bar-bg">
        <div
          className="health-bar-fill"
          style={{ width: `${vehicle.healthScore}%`, background: barColor }}
        />
      </div>

      {vehicle.healthReasons.length > 0 && (
        <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {vehicle.healthReasons.map((r) => (
            <span key={r} className={`badge ${vehicle.healthStatus}`}>
              <AlertTriangle size={10} /> {r}
            </span>
          ))}
        </div>
      )}

      <div className="metric-grid">
        <div className="metric-box">
          <div className="label">
            <Gauge size={11} style={{ verticalAlign: 'middle' }} /> Speed / Limit
          </div>
          <div
            className="val"
            style={{ color: vehicle.isSpeeding ? 'var(--critical)' : 'var(--text)' }}
          >
            {vehicle.speedKmph} <span style={{ fontSize: 11, color: 'var(--muted)' }}>/ {vehicle.speedLimitKmph} km/h</span>
          </div>
        </div>
        <div className="metric-box">
          <div className="label">
            <Flame size={11} style={{ verticalAlign: 'middle' }} /> Coolant / Thermal
          </div>
          <div className="val">{vehicle.can.coolantTempC}°C</div>
        </div>
        <div className="metric-box">
          <div className="label">
            <Battery size={11} style={{ verticalAlign: 'middle' }} />{' '}
            {vehicle.powertrain === 'ev' ? 'EV Battery SoC' : 'Fuel Level'}
          </div>
          <div className="val">{vehicle.can.fuelOrSocPct}%</div>
        </div>
        <div className="metric-box">
          <div className="label">
            <Activity size={11} style={{ verticalAlign: 'middle' }} /> RPM / 12V Rail
          </div>
          <div className="val">
            {vehicle.can.rpm} <span style={{ fontSize: 11, color: 'var(--muted)' }}>· {vehicle.can.batteryVoltageV}V</span>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 8, fontSize: 11, color: 'var(--muted)' }}>
        <MapPin size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
        Zones:{' '}
        {vehicle.activeGeofenceNames.length > 0 ? (
          <strong style={{ color: '#e2e8f0' }}>{vehicle.activeGeofenceNames.join(', ')}</strong>
        ) : (
          <span>Open Road</span>
        )}
      </div>

      {vehicle.can.dtcCodes.length > 0 && (
        <div
          style={{
            marginTop: 8,
            padding: '6px 8px',
            borderRadius: 6,
            background: 'rgba(239,68,68,0.12)',
            border: '1px solid rgba(239,68,68,0.35)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: '#fca5a5', marginBottom: 2 }}>
            <ShieldAlert size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Active OBD-II DTC Faults
          </div>
          {vehicle.can.dtcCodes.map((code) => (
            <div key={code} style={{ fontSize: 11, color: '#fecaca' }}>
              <strong>{code}</strong>: {DTC_DESCRIPTIONS[code] ?? 'Diagnostic Fault'}
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 8, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        <button
          className="btn danger"
          onClick={() => onInjectFault('overheat', vehicle.vehicleId)}
        >
          Inject Overheat
        </button>
        <button
          className="btn warn"
          onClick={() => onInjectFault('overspeed', vehicle.vehicleId)}
        >
          Inject Overspeed
        </button>
        <button
          className="btn"
          onClick={() => onInjectFault('dtc_fault', vehicle.vehicleId)}
        >
          Inject DTC
        </button>
      </div>
    </div>
  );
};
