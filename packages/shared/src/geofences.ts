import type { Geofence } from './types.js';

/**
 * Default Bengaluru mobility geofences (Bosch Mobility & Condense home hub).
 * Includes both polygon and circle geofences with realistic speed limits and rules.
 */
export const DEFAULT_GEOFENCES: Geofence[] = [
  {
    id: 'gf-bosch-hub',
    name: 'Bosch Adugodi Mobility Hub',
    category: 'depot',
    shape: 'polygon',
    polygon: [
      [12.9485, 77.6040],
      [12.9485, 77.6190],
      [12.9365, 77.6190],
      [12.9365, 77.6040],
    ],
    speedLimitKmph: 35,
    maxDwellMs: 45000,
    color: '#38bdf8',
    enabled: true,
  },
  {
    id: 'gf-ecity-logistics',
    name: 'Electronic City Logistics Park',
    category: 'logistics',
    shape: 'circle',
    center: [12.8452, 77.6632],
    radiusMeters: 1600,
    speedLimitKmph: 45,
    maxDwellMs: 60000,
    color: '#22c55e',
    enabled: true,
  },
  {
    id: 'gf-whitefield-ev',
    name: 'Whitefield EV Charging Depot',
    category: 'ev_hub',
    shape: 'circle',
    center: [12.9698, 77.7499],
    radiusMeters: 1400,
    speedLimitKmph: 40,
    maxDwellMs: 50000,
    color: '#a855f7',
    enabled: true,
  },
  {
    id: 'gf-cbd-restricted',
    name: 'CBD Zero-Emission Restricted Zone',
    category: 'restricted',
    shape: 'polygon',
    polygon: [
      [12.9805, 77.5900],
      [12.9805, 77.6085],
      [12.9690, 77.6085],
      [12.9690, 77.5900],
    ],
    speedLimitKmph: 30,
    restricted: true,
    color: '#ef4444',
    enabled: true,
  },
  {
    id: 'gf-orr-corridor',
    name: 'Outer Ring Road Freight Corridor',
    category: 'corridor',
    shape: 'polygon',
    polygon: [
      [12.9420, 77.6780],
      [12.9420, 77.7020],
      [12.9120, 77.7020],
      [12.9120, 77.6780],
    ],
    speedLimitKmph: 65,
    color: '#f59e0b',
    enabled: true,
  },
];

export const DEFAULT_SPEED_LIMIT_KMPH = 60;

export const DTC_DESCRIPTIONS: Record<string, string> = {
  P0217: 'Engine Coolant Over-Temperature Condition',
  P0562: 'System Voltage Low (12V Auxiliary Battery)',
  P0300: 'Random/Multiple Cylinder Misfire Detected',
  P0A80: 'High-Voltage EV Battery Pack Cell Imbalance',
  U0100: 'Lost Communication with ECM/PCM over CAN Bus',
  C0035: 'Left Front Wheel Speed Sensor Circuit Fault',
};
