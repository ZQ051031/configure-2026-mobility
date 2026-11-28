import {
  DEFAULT_GEOFENCES,
  DEFAULT_SPEED_LIMIT_KMPH,
  DTC_DESCRIPTIONS,
  type AlertSeverity,
  type AlertType,
  type EnrichedVehicleState,
  type FleetAlert,
  type Geofence,
  type HealthStatus,
  type TrailPoint,
  type VehicleTelemetry,
} from '@fleetpulse/shared';
import { computeBearingDeg, haversineMeters, isPointInGeofence } from './geo.js';
import { normalizeTelemetry } from './normalizer.js';

export interface ProcessorOptions {
  geofences?: Geofence[];
  overspeedDurationMs?: number;
  dwellThresholdMs?: number;
  overheatTempC?: number;
  lowEnergyPct?: number;
  lowBatteryVoltageV?: number;
  harshBrakeKmphPerSec?: number;
  excessiveIdleMs?: number;
  alertCooldownMs?: number;
  maxTrailPoints?: number;
}

interface VehicleInternalState {
  lastTelemetry: VehicleTelemetry;
  activeGeofences: Set<string>;
  geofenceEntryTime: Map<string, number>;
  dwellAlerted: Set<string>;
  overspeedStartMs: number | null;
  idleStartMs: number | null;
  tripDistanceKm: number;
  speedSum: number;
  speedSamples: number;
  trail: TrailPoint[];
  lastAlertSentAt: Map<string, number>;
}

export interface ProcessResult {
  enriched: EnrichedVehicleState;
  alerts: FleetAlert[];
}

export class FleetStreamProcessor {
  private geofences: Geofence[];
  private readonly overspeedDurationMs: number;
  private readonly dwellThresholdMs: number;
  private readonly overheatTempC: number;
  private readonly lowEnergyPct: number;
  private readonly lowBatteryVoltageV: number;
  private readonly harshBrakeKmphPerSec: number;
  private readonly excessiveIdleMs: number;
  private readonly alertCooldownMs: number;
  private readonly maxTrailPoints: number;
  private readonly states = new Map<string, VehicleInternalState>();
  private alertSeq = 0;

  constructor(options: ProcessorOptions = {}) {
    this.geofences = (options.geofences ?? DEFAULT_GEOFENCES).map((g) => ({ ...g }));
    this.overspeedDurationMs = options.overspeedDurationMs ?? 4_000;
    this.dwellThresholdMs = options.dwellThresholdMs ?? 45_000;
    this.overheatTempC = options.overheatTempC ?? 105;
    this.lowEnergyPct = options.lowEnergyPct ?? 15;
    this.lowBatteryVoltageV = options.lowBatteryVoltageV ?? 11.8;
    this.harshBrakeKmphPerSec = options.harshBrakeKmphPerSec ?? 14;
    this.excessiveIdleMs = options.excessiveIdleMs ?? 60_000;
    this.alertCooldownMs = options.alertCooldownMs ?? 20_000;
    this.maxTrailPoints = options.maxTrailPoints ?? 45;
  }

  setGeofences(geofences: Geofence[]): void {
    this.geofences = geofences.map((g) => ({ ...g }));
  }

  getGeofences(): Geofence[] {
    return this.geofences.map((g) => ({ ...g }));
  }

  reset(): void {
    this.states.clear();
    this.alertSeq = 0;
  }

  private makeAlert(
    state: VehicleInternalState,
    telemetry: VehicleTelemetry,
    type: AlertType,
    severity: AlertSeverity,
    title: string,
    message: string,
    now: number,
    options?: {
      geofenceId?: string;
      geofenceName?: string;
      metadata?: Record<string, string | number | boolean>;
      skipCooldown?: boolean;
    },
  ): FleetAlert | null {
    const dedupeKey = `${type}:${options?.geofenceId ?? 'global'}`;
    if (!options?.skipCooldown) {
      const prev = state.lastAlertSentAt.get(dedupeKey);
      if (prev !== undefined && now - prev < this.alertCooldownMs) {
        return null;
      }
    }
    state.lastAlertSentAt.set(dedupeKey, now);
    this.alertSeq += 1;
    return {
      id: `alt-${now}-${this.alertSeq}`,
      vehicleId: telemetry.vehicleId,
      vehicleName: telemetry.vehicleName,
      type,
      severity,
      title,
      message,
      timestamp: telemetry.timestamp,
      lat: telemetry.lat,
      lng: telemetry.lng,
      geofenceId: options?.geofenceId,
      geofenceName: options?.geofenceName,
      metadata: options?.metadata,
      acknowledged: false,
    };
  }

  private computeHealth(
    telemetry: VehicleTelemetry,
    isSpeeding: boolean,
  ): { score: number; status: HealthStatus; reasons: string[] } {
    let score = 100;
    const reasons: string[] = [];
    const { can, powertrain } = telemetry;

    const tempWarn = powertrain === 'ev' ? 58 : 98;
    const tempCrit = powertrain === 'ev' ? 68 : this.overheatTempC;

    if (can.coolantTempC >= tempCrit) {
      score -= 38;
      reasons.push(`Thermal critical (${can.coolantTempC}°C)`);
    } else if (can.coolantTempC >= tempWarn) {
      score -= 16;
      reasons.push(`Elevated thermal (${can.coolantTempC}°C)`);
    }

    if (can.batteryVoltageV < this.lowBatteryVoltageV) {
      score -= 22;
      reasons.push(`Low 12V battery (${can.batteryVoltageV}V)`);
    } else if (can.batteryVoltageV < 12.2) {
      score -= 10;
      reasons.push(`Weak 12V battery (${can.batteryVoltageV}V)`);
    }

    if (can.fuelOrSocPct <= 8) {
      score -= 24;
      reasons.push(powertrain === 'ev' ? `Critical EV SoC (${can.fuelOrSocPct}%)` : `Critical fuel (${can.fuelOrSocPct}%)`);
    } else if (can.fuelOrSocPct <= this.lowEnergyPct) {
      score -= 12;
      reasons.push(powertrain === 'ev' ? `Low EV SoC (${can.fuelOrSocPct}%)` : `Low fuel (${can.fuelOrSocPct}%)`);
    }

    if (can.dtcCodes.length > 0) {
      score -= Math.min(35, can.dtcCodes.length * 20);
      reasons.push(`Active DTC: ${can.dtcCodes.join(', ')}`);
    }

    if (can.tirePressurePsi !== undefined && can.tirePressurePsi < 28) {
      score -= 10;
      reasons.push(`Low tire pressure (${can.tirePressurePsi} PSI)`);
    }

    if (isSpeeding) {
      score -= 8;
      reasons.push(`Exceeding zone speed limit`);
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    let status: HealthStatus = 'healthy';
    if (score < 60 || can.coolantTempC >= tempCrit || can.dtcCodes.length > 0) {
      status = 'critical';
    } else if (score < 85 || reasons.length > 0) {
      status = 'warning';
    }

    return { score, status, reasons };
  }

  process(rawPayload: unknown, nowMs: number = Date.now()): ProcessResult | null {
    const startMs = Date.now();
    const telemetry = normalizeTelemetry(rawPayload, nowMs);
    if (!telemetry) return null;

    const eventTime = telemetry.timestamp;
    const alerts: FleetAlert[] = [];

    let state = this.states.get(telemetry.vehicleId);
    const isFirstSeen = !state;

    if (!state) {
      state = {
        lastTelemetry: telemetry,
        activeGeofences: new Set<string>(),
        geofenceEntryTime: new Map<string, number>(),
        dwellAlerted: new Set<string>(),
        overspeedStartMs: null,
        idleStartMs: null,
        tripDistanceKm: 0,
        speedSum: 0,
        speedSamples: 0,
        trail: [],
        lastAlertSentAt: new Map<string, number>(),
      };
      this.states.set(telemetry.vehicleId, state);
    }

    const prev = state.lastTelemetry;
    const dtMs = Math.max(0, eventTime - prev.timestamp);

    if (!isFirstSeen && dtMs > 0) {
      const distM = haversineMeters(prev.lat, prev.lng, telemetry.lat, telemetry.lng);
      // Filter impossible GPS teleport jumps (> 250 km/h equivalent)
      const impliedKmph = (distM / 1000) / (dtMs / 3_600_000);
      if (distM > 1 && impliedKmph < 250) {
        state.tripDistanceKm += distM / 1000;
        if (telemetry.headingDeg === 0 && distM > 3) {
          telemetry.headingDeg = Math.round(
            computeBearingDeg(prev.lat, prev.lng, telemetry.lat, telemetry.lng),
          );
        }
      }

      // Harsh braking check
      const dtSec = dtMs / 1000;
      if (dtSec >= 0.4 && dtSec <= 10) {
        const decelKmphPerSec = (prev.speedKmph - telemetry.speedKmph) / dtSec;
        if (prev.speedKmph >= 25 && decelKmphPerSec >= this.harshBrakeKmphPerSec) {
          const a = this.makeAlert(
            state,
            telemetry,
            'HARSH_BRAKING',
            'warning',
            'Harsh Braking Detected',
            `${telemetry.vehicleName} decelerated by ${Math.round(prev.speedKmph - telemetry.speedKmph)} km/h in ${dtSec.toFixed(1)}s`,
            eventTime,
            {
              metadata: {
                prevSpeedKmph: prev.speedKmph,
                speedKmph: telemetry.speedKmph,
                decelKmphPerSec: Math.round(decelKmphPerSec * 10) / 10,
              },
            },
          );
          if (a) alerts.push(a);
        }
      }
    }

    // Evaluate all enabled geofences
    const currentGeofences = this.geofences.filter((g) =>
      isPointInGeofence(telemetry.lat, telemetry.lng, g),
    );
    const currentIds = new Set(currentGeofences.map((g) => g.id));

    for (const gf of currentGeofences) {
      if (!state.activeGeofences.has(gf.id)) {
        state.geofenceEntryTime.set(gf.id, eventTime);
        state.dwellAlerted.delete(gf.id);
        if (!isFirstSeen) {
          if (gf.restricted && telemetry.powertrain === 'ice') {
            const a = this.makeAlert(
              state,
              telemetry,
              'RESTRICTED_ZONE_BREACH',
              'critical',
              'Restricted Zone Breach',
              `ICE vehicle ${telemetry.vehicleName} entered ${gf.name} (zero-emission zone)`,
              eventTime,
              {
                geofenceId: gf.id,
                geofenceName: gf.name,
                metadata: { powertrain: telemetry.powertrain },
                skipCooldown: true,
              },
            );
            if (a) alerts.push(a);
          } else {
            const a = this.makeAlert(
              state,
              telemetry,
              'GEOFENCE_ENTER',
              'info',
              `Entered ${gf.name}`,
              `${telemetry.vehicleName} entered ${gf.name} at ${telemetry.speedKmph} km/h`,
              eventTime,
              {
                geofenceId: gf.id,
                geofenceName: gf.name,
                skipCooldown: true,
              },
            );
            if (a) alerts.push(a);
          }
        }
      } else {
        const enteredAt = state.geofenceEntryTime.get(gf.id) ?? eventTime;
        const maxDwell = gf.maxDwellMs ?? this.dwellThresholdMs;
        if (
          !state.dwellAlerted.has(gf.id) &&
          maxDwell > 0 &&
          eventTime - enteredAt >= maxDwell
        ) {
          state.dwellAlerted.add(gf.id);
          const dwellSec = Math.round((eventTime - enteredAt) / 1000);
          const a = this.makeAlert(
            state,
            telemetry,
            'GEOFENCE_DWELL_EXCEEDED',
            'warning',
            'Geofence Dwell Exceeded',
            `${telemetry.vehicleName} dwelled in ${gf.name} for ${dwellSec}s`,
            eventTime,
            {
              geofenceId: gf.id,
              geofenceName: gf.name,
              metadata: { dwellSec },
              skipCooldown: true,
            },
          );
          if (a) alerts.push(a);
        }
      }
    }

    for (const prevGfId of state.activeGeofences) {
      if (!currentIds.has(prevGfId)) {
        const gf = this.geofences.find((g) => g.id === prevGfId);
        state.geofenceEntryTime.delete(prevGfId);
        state.dwellAlerted.delete(prevGfId);
        if (gf) {
          const a = this.makeAlert(
            state,
            telemetry,
            'GEOFENCE_EXIT',
            'info',
            `Exited ${gf.name}`,
            `${telemetry.vehicleName} exited ${gf.name}`,
            eventTime,
            {
              geofenceId: gf.id,
              geofenceName: gf.name,
              skipCooldown: true,
            },
          );
          if (a) alerts.push(a);
        }
      }
    }
    state.activeGeofences = currentIds;

    // Effective speed limit = strictest active geofence speed limit, else default
    const speedLimitKmph =
      currentGeofences.length > 0
        ? Math.min(...currentGeofences.map((g) => g.speedLimitKmph))
        : DEFAULT_SPEED_LIMIT_KMPH;
    const isSpeeding = telemetry.speedKmph > speedLimitKmph;

    if (isSpeeding) {
      if (state.overspeedStartMs === null) {
        state.overspeedStartMs = eventTime;
      } else if (eventTime - state.overspeedStartMs >= this.overspeedDurationMs) {
        const overBy = Math.round(telemetry.speedKmph - speedLimitKmph);
        const a = this.makeAlert(
          state,
          telemetry,
          'OVERSPEED',
          overBy >= 18 ? 'critical' : 'warning',
          'Sustained Overspeed',
          `${telemetry.vehicleName} traveling ${telemetry.speedKmph} km/h in ${speedLimitKmph} km/h zone (+${overBy} km/h)`,
          eventTime,
          {
            geofenceId: currentGeofences[0]?.id,
            geofenceName: currentGeofences[0]?.name,
            metadata: { speedKmph: telemetry.speedKmph, speedLimitKmph },
          },
        );
        if (a) alerts.push(a);
      }
    } else {
      state.overspeedStartMs = null;
    }

    // Idle tracking
    let idleDurationMs = 0;
    if (telemetry.ignitionOn && telemetry.speedKmph < 2) {
      if (state.idleStartMs === null) {
        state.idleStartMs = eventTime;
      }
      idleDurationMs = Math.max(0, eventTime - state.idleStartMs);
      if (idleDurationMs >= this.excessiveIdleMs) {
        const a = this.makeAlert(
          state,
          telemetry,
          'EXCESSIVE_IDLE',
          'warning',
          'Excessive Engine Idling',
          `${telemetry.vehicleName} has idled with ignition on for ${Math.round(idleDurationMs / 1000)}s`,
          eventTime,
          { metadata: { idleSec: Math.round(idleDurationMs / 1000) } },
        );
        if (a) alerts.push(a);
      }
    } else {
      state.idleStartMs = null;
    }

    // CAN-bus health alerts
    const tempCrit = telemetry.powertrain === 'ev' ? 68 : this.overheatTempC;
    if (telemetry.can.coolantTempC >= tempCrit) {
      const a = this.makeAlert(
        state,
        telemetry,
        'ENGINE_OVERHEAT',
        'critical',
        telemetry.powertrain === 'ev' ? 'Battery Thermal Warning' : 'Engine Overheat',
        `${telemetry.vehicleName} reached ${telemetry.can.coolantTempC}°C (limit ${tempCrit}°C)`,
        eventTime,
        { metadata: { coolantTempC: telemetry.can.coolantTempC, limitC: tempCrit } },
      );
      if (a) alerts.push(a);
    }

    if (telemetry.can.fuelOrSocPct <= this.lowEnergyPct) {
      const label = telemetry.powertrain === 'ev' ? 'EV Battery SoC' : 'Fuel Level';
      const a = this.makeAlert(
        state,
        telemetry,
        'LOW_ENERGY',
        telemetry.can.fuelOrSocPct <= 8 ? 'critical' : 'warning',
        `Low ${label}`,
        `${telemetry.vehicleName} ${label.toLowerCase()} dropped to ${telemetry.can.fuelOrSocPct}%`,
        eventTime,
        { metadata: { fuelOrSocPct: telemetry.can.fuelOrSocPct } },
      );
      if (a) alerts.push(a);
    }

    if (telemetry.can.batteryVoltageV < this.lowBatteryVoltageV) {
      const a = this.makeAlert(
        state,
        telemetry,
        'BATTERY_FAULT',
        'warning',
        '12V Auxiliary Battery Low',
        `${telemetry.vehicleName} 12V rail at ${telemetry.can.batteryVoltageV}V`,
        eventTime,
        { metadata: { batteryVoltageV: telemetry.can.batteryVoltageV } },
      );
      if (a) alerts.push(a);
    }

    for (const dtc of telemetry.can.dtcCodes) {
      const desc = DTC_DESCRIPTIONS[dtc] ?? 'Diagnostic Trouble Code';
      const a = this.makeAlert(
        state,
        telemetry,
        'DTC_FAULT',
        'critical',
        `OBD-II Fault ${dtc}`,
        `${telemetry.vehicleName} reported ${dtc}: ${desc}`,
        eventTime,
        { geofenceId: dtc, metadata: { dtc } },
      );
      if (a) alerts.push(a);
    }

    // Running averages & trail
    state.speedSum += telemetry.speedKmph;
    state.speedSamples += 1;
    state.trail.push({
      lat: telemetry.lat,
      lng: telemetry.lng,
      speedKmph: telemetry.speedKmph,
      timestamp: eventTime,
    });
    if (state.trail.length > this.maxTrailPoints) {
      state.trail.splice(0, state.trail.length - this.maxTrailPoints);
    }
    state.lastTelemetry = telemetry;

    const health = this.computeHealth(telemetry, isSpeeding);
    const processingLatencyMs = Math.max(1, Date.now() - startMs);

    const enriched: EnrichedVehicleState = {
      ...telemetry,
      activeGeofenceIds: currentGeofences.map((g) => g.id),
      activeGeofenceNames: currentGeofences.map((g) => g.name),
      healthScore: health.score,
      healthStatus: health.status,
      healthReasons: health.reasons,
      tripDistanceKm: Math.round(state.tripDistanceKm * 100) / 100,
      avgSpeedKmph: Math.round((state.speedSum / state.speedSamples) * 10) / 10,
      idleDurationMs,
      isSpeeding,
      speedLimitKmph,
      lastUpdatedAt: nowMs,
      processingLatencyMs,
      trail: [...state.trail],
    };

    return { enriched, alerts };
  }
}
