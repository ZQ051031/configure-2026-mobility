import React, { useState } from 'react';
import type { FleetAlert } from '@fleetpulse/shared';
import { Check, MapPin } from 'lucide-react';

interface AlertsPanelProps {
  alerts: FleetAlert[];
  onAcknowledge: (alertId: string) => void;
  onFocusVehicle: (vehicleId: string) => void;
}

export const AlertsPanel: React.FC<AlertsPanelProps> = ({
  alerts,
  onAcknowledge,
  onFocusVehicle,
}) => {
  const [filter, setFilter] = useState<'all' | 'critical' | 'warning' | 'geofence'>('all');

  const filtered = alerts.filter((a) => {
    if (filter === 'critical') return a.severity === 'critical';
    if (filter === 'warning') return a.severity === 'warning';
    if (filter === 'geofence') {
      return (
        a.type === 'GEOFENCE_ENTER' ||
        a.type === 'GEOFENCE_EXIT' ||
        a.type === 'GEOFENCE_DWELL_EXCEEDED' ||
        a.type === 'RESTRICTED_ZONE_BREACH'
      );
    }
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="filter-row">
        {(['all', 'critical', 'warning', 'geofence'] as const).map((f) => (
          <button
            key={f}
            className={`chip ${filter === f ? 'active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? `All (${alerts.length})` : f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      <div className="scroll-body" data-testid="alerts-feed">
        {filtered.length === 0 ? (
          <div style={{ color: 'var(--muted)', padding: 12, textAlign: 'center' }}>
            No matching alerts yet. Trigger a scenario or wait for vehicles to cross geofences.
          </div>
        ) : (
          filtered.map((a) => (
            <div
              key={a.id}
              className={`alert-card ${a.severity} ${a.acknowledged ? 'acked' : ''}`}
            >
              <div className="vehicle-row">
                <strong style={{ fontSize: 12 }}>{a.title}</strong>
                <span className={`badge ${a.severity}`}>{a.severity}</span>
              </div>
              <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>{a.message}</div>
              <div
                className="vehicle-row"
                style={{ marginTop: 6, fontSize: 10, color: 'var(--muted)' }}
              >
                <span>
                  {new Date(a.timestamp).toLocaleTimeString()} · {a.vehicleId}
                </span>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    className="btn"
                    style={{ padding: '2px 6px', fontSize: 10 }}
                    onClick={() => onFocusVehicle(a.vehicleId)}
                  >
                    <MapPin size={10} /> Focus
                  </button>
                  {!a.acknowledged && (
                    <button
                      className="btn"
                      style={{ padding: '2px 6px', fontSize: 10 }}
                      onClick={() => onAcknowledge(a.id)}
                    >
                      <Check size={10} /> Ack
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
