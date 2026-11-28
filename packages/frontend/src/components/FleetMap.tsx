import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { EnrichedVehicleState, Geofence } from '@fleetpulse/shared';

interface FleetMapProps {
  vehicles: EnrichedVehicleState[];
  geofences: Geofence[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
}

function statusColor(status: EnrichedVehicleState['healthStatus']): string {
  if (status === 'critical') return '#ef4444';
  if (status === 'warning') return '#f59e0b';
  return '#22c55e';
}

function createVehicleIcon(v: EnrichedVehicleState, selected: boolean): L.DivIcon {
  const color = statusColor(v.healthStatus);
  const ring = selected ? '0 0 0 4px rgba(56,189,248,0.55)' : '0 2px 8px rgba(0,0,0,0.6)';
  const html = `
    <div style="
      width: 28px; height: 28px; border-radius: 50%;
      background: #0f172a; border: 2.5px solid ${color};
      box-shadow: ${ring};
      display: flex; align-items: center; justify-content: center;
      transform: rotate(${v.headingDeg}deg);
    ">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="${color}">
        <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/>
      </svg>
    </div>
  `;
  return L.divIcon({
    html,
    className: 'fp-marker-wrap',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export const FleetMap: React.FC<FleetMapProps> = ({
  vehicles,
  geofences,
  selectedVehicleId,
  onSelectVehicle,
  onMapClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const geofenceLayerRef = useRef<L.LayerGroup | null>(null);
  const trailLayerRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [12.935, 77.665],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    geofenceLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onMapClick(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick]);

  // Render geofences
  useEffect(() => {
    const layer = geofenceLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const gf of geofences) {
      if (!gf.enabled) continue;
      const style: L.PathOptions = {
        color: gf.color,
        weight: gf.restricted ? 2.5 : 1.8,
        dashArray: gf.restricted ? '6 4' : undefined,
        fillColor: gf.color,
        fillOpacity: gf.restricted ? 0.18 : 0.11,
      };
      const label = `${gf.name} (${gf.speedLimitKmph} km/h${gf.restricted ? ' · Zero-Emission' : ''})`;

      if (gf.shape === 'polygon' && gf.polygon) {
        L.polygon(gf.polygon, style).bindTooltip(label, { sticky: true }).addTo(layer);
      } else if (gf.shape === 'circle' && gf.center && gf.radiusMeters) {
        L.circle(gf.center, { ...style, radius: gf.radiusMeters })
          .bindTooltip(label, { sticky: true })
          .addTo(layer);
      }
    }
  }, [geofences]);

  // Update vehicle markers & selected trail
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set<string>();
    for (const v of vehicles) {
      activeIds.add(v.vehicleId);
      const selected = v.vehicleId === selectedVehicleId;
      const existing = markersRef.current.get(v.vehicleId);
      const tooltipHtml = `<strong>${v.vehicleName}</strong> (${v.vehicleId})<br/>${v.speedKmph} km/h · Health ${v.healthScore}/100`;

      if (existing) {
        existing.setLatLng([v.lat, v.lng]);
        existing.setIcon(createVehicleIcon(v, selected));
        existing.setTooltipContent(tooltipHtml);
      } else {
        const marker = L.marker([v.lat, v.lng], {
          icon: createVehicleIcon(v, selected),
        })
          .bindTooltip(tooltipHtml, { direction: 'top', offset: [0, -14] })
          .on('click', () => onSelectVehicle(v.vehicleId))
          .addTo(map);
        markersRef.current.set(v.vehicleId, marker);
      }
    }

    for (const [id, marker] of markersRef.current.entries()) {
      if (!activeIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    // Selected vehicle trail
    if (trailLayerRef.current) {
      trailLayerRef.current.remove();
      trailLayerRef.current = null;
    }
    const sel = vehicles.find((v) => v.vehicleId === selectedVehicleId);
    if (sel && sel.trail.length > 1) {
      trailLayerRef.current = L.polyline(
        sel.trail.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#38bdf8',
          weight: 3,
          opacity: 0.85,
          dashArray: '5 5',
        },
      ).addTo(map);
    }
  }, [vehicles, selectedVehicleId, onSelectVehicle]);

  return <div ref={containerRef} className="map-container" data-testid="fleet-map" />;
};
