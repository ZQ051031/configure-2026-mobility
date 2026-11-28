import React, { useState } from 'react';
import type { Geofence } from '@fleetpulse/shared';
import { Plus, Trash2 } from 'lucide-react';

interface GeofencePanelProps {
  geofences: Geofence[];
  pickedCoord: [number, number] | null;
  onCreate: (gf: Omit<Geofence, 'id'>) => Promise<void>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const GeofencePanel: React.FC<GeofencePanelProps> = ({
  geofences,
  pickedCoord,
  onCreate,
  onToggle,
  onDelete,
}) => {
  const [name, setName] = useState('Koramangala Depot Zone');
  const [lat, setLat] = useState('12.9352');
  const [lng, setLng] = useState('77.6245');
  const [radiusMeters, setRadiusMeters] = useState('1200');
  const [speedLimitKmph, setSpeedLimitKmph] = useState('35');
  const [restricted, setRestricted] = useState(false);

  React.useEffect(() => {
    if (pickedCoord) {
      setLat(String(pickedCoord[0]));
      setLng(String(pickedCoord[1]));
    }
  }, [pickedCoord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(lat);
    const lngNum = Number(lng);
    const radiusNum = Number(radiusMeters);
    const speedNum = Number(speedLimitKmph);
    if (!name.trim() || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

    await onCreate({
      name: name.trim(),
      category: restricted ? 'restricted' : 'logistics',
      shape: 'circle',
      center: [latNum, lngNum],
      radiusMeters: Math.max(200, radiusNum || 1000),
      speedLimitKmph: Math.max(15, speedNum || 40),
      restricted,
      maxDwellMs: 45000,
      color: restricted ? '#ef4444' : '#06b6d4',
      enabled: true,
    });
    setName('');
  };

  return (
    <div className="scroll-body" data-testid="geofence-panel">
      <form
        onSubmit={handleSubmit}
        className="gf-card"
        style={{ borderColor: 'rgba(56,189,248,0.35)' }}
      >
        <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>
          + Add Live Circular Geofence
        </div>
        <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>
          Tip: Click anywhere on the map to fill Lat / Lng automatically.
        </div>
        <input
          className="input"
          placeholder="Zone name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <div className="form-grid">
          <input
            className="input"
            placeholder="Latitude"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
          <input
            className="input"
            placeholder="Longitude"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
          />
          <input
            className="input"
            placeholder="Radius (m)"
            type="number"
            value={radiusMeters}
            onChange={(e) => setRadiusMeters(e.target.value)}
          />
          <input
            className="input"
            placeholder="Speed limit (km/h)"
            type="number"
            value={speedLimitKmph}
            onChange={(e) => setSpeedLimitKmph(e.target.value)}
          />
        </div>
        <div className="vehicle-row" style={{ marginTop: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
            <input
              type="checkbox"
              checked={restricted}
              onChange={(e) => setRestricted(e.target.checked)}
            />
            Zero-Emission Restricted (alert ICE)
          </label>
          <button type="submit" className="btn primary">
            <Plus size={12} /> Add Zone
          </button>
        </div>
      </form>

      {geofences.map((gf) => (
        <div key={gf.id} className="gf-card">
          <div className="vehicle-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: gf.color,
                  display: 'inline-block',
                }}
              />
              <strong style={{ fontSize: 12 }}>{gf.name}</strong>
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={gf.enabled}
                onChange={(e) => onToggle(gf.id, e.target.checked)}
                title="Enable/disable geofence"
              />
              <button
                className="btn"
                style={{ padding: '2px 5px' }}
                onClick={() => onDelete(gf.id)}
                title="Delete geofence"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
          <div className="vehicle-meta" style={{ marginTop: 4 }}>
            {gf.shape.toUpperCase()} · Limit {gf.speedLimitKmph} km/h
            {gf.restricted ? ' · Zero-Emission Restricted' : ''}
            {gf.radiusMeters ? ` · ${gf.radiusMeters}m radius` : ''}
          </div>
        </div>
      ))}
    </div>
  );
};
