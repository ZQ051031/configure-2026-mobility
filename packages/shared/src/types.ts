export type PowertrainType = 'ev' | 'ice' | 'hybrid';

export type HealthStatus = 'healthy' | 'warning' | 'critical';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type AlertType =
  | 'GEOFENCE_ENTER'
  | 'GEOFENCE_EXIT'
  | 'GEOFENCE_DWELL_EXCEEDED'
  | 'RESTRICTED_ZONE_BREACH'
  | 'OVERSPEED'
  | 'HARSH_BRAKING'
  | 'ENGINE_OVERHEAT'
  | 'LOW_ENERGY'
  | 'BATTERY_FAULT'
  | 'DTC_FAULT'
  | 'EXCESSIVE_IDLE';

export interface CanMetrics {
  rpm: number;
  coolantTempC: number;
  batteryVoltageV: number;
  fuelOrSocPct: number;
  odometerKm: number;
  engineLoadPct: number;
  tirePressurePsi?: number;
  dtcCodes: string[];
}

export interface VehicleTelemetry {
  vehicleId: string;
  vehicleName: string;
  driverName: string;
  fleetGroup: string;
  powertrain: PowertrainType;
  timestamp: number;
  lat: number;
  lng: number;
  speedKmph: number;
  headingDeg: number;
  ignitionOn: boolean;
  can: CanMetrics;
  source: string;
}

export interface TrailPoint {
  lat: number;
  lng: number;
  speedKmph: number;
  timestamp: number;
}

export interface EnrichedVehicleState extends VehicleTelemetry {
  activeGeofenceIds: string[];
  activeGeofenceNames: string[];
  healthScore: number;
  healthStatus: HealthStatus;
  healthReasons: string[];
  tripDistanceKm: number;
  avgSpeedKmph: number;
  idleDurationMs: number;
  isSpeeding: boolean;
  speedLimitKmph: number;
  lastUpdatedAt: number;
  processingLatencyMs: number;
  trail: TrailPoint[];
}

export type GeofenceShape = 'polygon' | 'circle';

export type GeofenceCategory = 'depot' | 'logistics' | 'ev_hub' | 'restricted' | 'corridor';

export interface Geofence {
  id: string;
  name: string;
  category: GeofenceCategory;
  shape: GeofenceShape;
  /** For polygon geofences: array of [lat, lng] vertices */
  polygon?: [number, number][];
  /** For circle geofences: [lat, lng] center and radius in meters */
  center?: [number, number];
  radiusMeters?: number;
  speedLimitKmph: number;
  restricted?: boolean;
  maxDwellMs?: number;
  color: string;
  enabled: boolean;
}

export interface FleetAlert {
  id: string;
  vehicleId: string;
  vehicleName: string;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  timestamp: number;
  lat: number;
  lng: number;
  geofenceId?: string;
  geofenceName?: string;
  metadata?: Record<string, string | number | boolean>;
  acknowledged: boolean;
  acknowledgedAt?: number;
}

export interface TopicMetrics {
  name: string;
  messagesTotal: number;
  messagesPerSec: number;
}

export interface PipelineMetrics {
  mode: 'kafka' | 'local';
  status: 'running' | 'paused' | 'degraded';
  startedAt: number;
  uptimeSec: number;
  avgLatencyMs: number;
  activeVehicles: number;
  healthyCount: number;
  warningCount: number;
  criticalCount: number;
  unacknowledgedAlerts: number;
  topics: {
    raw: TopicMetrics;
    enriched: TopicMetrics;
    alerts: TopicMetrics;
  };
}

export type StreamEvent =
  | { kind: 'snapshot'; vehicles: EnrichedVehicleState[]; alerts: FleetAlert[]; geofences: Geofence[]; metrics: PipelineMetrics }
  | { kind: 'vehicle'; vehicle: EnrichedVehicleState }
  | { kind: 'alert'; alert: FleetAlert }
  | { kind: 'alert_ack'; alertId: string; acknowledgedAt: number }
  | { kind: 'geofences'; geofences: Geofence[] }
  | { kind: 'metrics'; metrics: PipelineMetrics };
