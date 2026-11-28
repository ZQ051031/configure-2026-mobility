import { describe, expect, it } from 'vitest';
import { DEFAULT_GEOFENCES } from '@fleetpulse/shared';
import {
  FleetStreamProcessor,
  computeBearingDeg,
  haversineMeters,
  isPointInGeofence,
  isPointInPolygon,
  normalizeTelemetry,
} from '@fleetpulse/transform';

describe('Schema Normalizer', () => {
  it('normalizes Condense Telematics Data Simulator flat snake_case payloads', () => {
    const raw = {
      device_id: 'TEL-9001',
      latitude: 12.9425,
      longitude: 77.6115,
      speed: 48.6,
      ignition: 'on',
      fuel_level: 64.5,
      engine_temp: 91.2,
      rpm: 2450,
      odometer: 45120,
      timestamp: 1732752000,
    };

    const norm = normalizeTelemetry(raw);
    expect(norm).not.toBeNull();
    expect(norm!.vehicleId).toBe('TEL-9001');
    expect(norm!.lat).toBe(12.9425);
    expect(norm!.lng).toBe(77.6115);
    expect(norm!.speedKmph).toBe(48.6);
    expect(norm!.ignitionOn).toBe(true);
    expect(norm!.can.fuelOrSocPct).toBe(64.5);
    expect(norm!.can.coolantTempC).toBe(91.2);
    expect(norm!.timestamp).toBe(1732752000000);
  });

  it('normalizes nested GPS + CAN payloads with comma-separated DTCs', () => {
    const norm = normalizeTelemetry({
      vehicle_id: 'EV-202',
      powertrain: 'ev',
      gps: { lat: 12.97, lng: 77.75, speed: 35, heading: 90 },
      can: { soc: 14, coolant_temp: 44, battery_voltage: 12.9, dtc_codes: 'P0A80, U0100' },
    });
    expect(norm).not.toBeNull();
    expect(norm!.powertrain).toBe('ev');
    expect(norm!.can.fuelOrSocPct).toBe(14);
    expect(norm!.can.dtcCodes).toEqual(['P0A80', 'U0100']);
  });

  it('rejects malformed payloads or out-of-range coordinates', () => {
    expect(normalizeTelemetry(null)).toBeNull();
    expect(normalizeTelemetry({ lat: 12.9, lng: 77.6 })).toBeNull();
    expect(normalizeTelemetry({ vehicleId: 'V1', lat: 95, lng: 77.6 })).toBeNull();
    expect(normalizeTelemetry({ vehicleId: 'V1', lat: 12.9, lng: -200 })).toBeNull();
  });
});

describe('Geospatial Utilities', () => {
  it('computes accurate Haversine distance and compass bearing', () => {
    const d = haversineMeters(12.9425, 77.6115, 12.9525, 77.6115);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1150);

    const bearingNorth = computeBearingDeg(12.94, 77.61, 12.95, 77.61);
    expect(bearingNorth).toBeLessThan(2);

    const bearingEast = computeBearingDeg(12.94, 77.61, 12.94, 77.62);
    expect(bearingEast).toBeGreaterThan(88);
    expect(bearingEast).toBeLessThan(92);
  });

  it('evaluates polygon and circle geofences accurately', () => {
    const boschHub = DEFAULT_GEOFENCES.find((g) => g.id === 'gf-bosch-hub')!;
    expect(isPointInPolygon(12.942, 77.611, boschHub.polygon!)).toBe(true);
    expect(isPointInPolygon(12.99, 77.611, boschHub.polygon!)).toBe(false);

    const ecity = DEFAULT_GEOFENCES.find((g) => g.id === 'gf-ecity-logistics')!;
    expect(isPointInGeofence(12.8452, 77.6632, ecity)).toBe(true);
    expect(isPointInGeofence(12.942, 77.611, ecity)).toBe(false);
    expect(isPointInGeofence(12.8452, 77.6632, { ...ecity, enabled: false })).toBe(false);
  });
});

describe('FleetStreamProcessor (Stateful Condense Transform)', () => {
  it('detects geofence enter/exit and differentiates ICE restricted zone breach vs EV entry', () => {
    const processor = new FleetStreamProcessor({ alertCooldownMs: 1000 });
    const t0 = 1_700_000_000_000;

    // ICE truck starts outside CBD restricted zone, then enters it
    processor.process({
      vehicleId: 'ICE-1',
      vehicleName: 'Freight-1',
      powertrain: 'ice',
      lat: 12.96,
      lng: 77.58,
      speedKmph: 35,
      timestamp: t0,
    });
    const enterRes = processor.process({
      vehicleId: 'ICE-1',
      vehicleName: 'Freight-1',
      powertrain: 'ice',
      lat: 12.974,
      lng: 77.599,
      speedKmph: 28,
      timestamp: t0 + 2000,
    });

    expect(enterRes!.enriched.activeGeofenceIds).toContain('gf-cbd-restricted');
    expect(enterRes!.alerts.some((a) => a.type === 'RESTRICTED_ZONE_BREACH' && a.severity === 'critical')).toBe(true);

    // Exit zone
    const exitRes = processor.process({
      vehicleId: 'ICE-1',
      vehicleName: 'Freight-1',
      powertrain: 'ice',
      lat: 12.96,
      lng: 77.58,
      speedKmph: 30,
      timestamp: t0 + 4000,
    });
    expect(exitRes!.alerts.some((a) => a.type === 'GEOFENCE_EXIT')).toBe(true);

    // EV entering same restricted zero-emission zone gets info GEOFENCE_ENTER, not breach
    processor.process({
      vehicleId: 'EV-1',
      vehicleName: 'CleanVan-1',
      powertrain: 'ev',
      lat: 12.96,
      lng: 77.58,
      speedKmph: 28,
      timestamp: t0,
    });
    const evEnter = processor.process({
      vehicleId: 'EV-1',
      vehicleName: 'CleanVan-1',
      powertrain: 'ev',
      lat: 12.974,
      lng: 77.599,
      speedKmph: 25,
      timestamp: t0 + 2000,
    });
    expect(evEnter!.alerts.some((a) => a.type === 'GEOFENCE_ENTER' && a.severity === 'info')).toBe(true);
    expect(evEnter!.alerts.some((a) => a.type === 'RESTRICTED_ZONE_BREACH')).toBe(false);
  });

  it('requires sustained duration before firing OVERSPEED and detects HARSH_BRAKING', () => {
    const processor = new FleetStreamProcessor({
      overspeedDurationMs: 4000,
      harshBrakeKmphPerSec: 14,
      alertCooldownMs: 10_000,
    });
    const t0 = 1_700_000_000_000;

    // Outside geofences, default speed limit is 60 km/h
    const r1 = processor.process({ vehicleId: 'V-SPD', lat: 12.9, lng: 77.6, speedKmph: 78, timestamp: t0 });
    expect(r1!.alerts.some((a) => a.type === 'OVERSPEED')).toBe(false);

    // Still speeding at +2s -> not yet sustained for 4s
    const r2 = processor.process({ vehicleId: 'V-SPD', lat: 12.9005, lng: 77.6, speedKmph: 80, timestamp: t0 + 2000 });
    expect(r2!.alerts.some((a) => a.type === 'OVERSPEED')).toBe(false);

    // Sustained at +5s -> triggers OVERSPEED
    const r3 = processor.process({ vehicleId: 'V-SPD', lat: 12.901, lng: 77.6, speedKmph: 82, timestamp: t0 + 5000 });
    expect(r3!.alerts.some((a) => a.type === 'OVERSPEED')).toBe(true);

    // Sudden deceleration from 82 -> 30 in 2s (26 km/h/s >= 14) -> HARSH_BRAKING
    const r4 = processor.process({ vehicleId: 'V-SPD', lat: 12.9013, lng: 77.6, speedKmph: 30, timestamp: t0 + 7000 });
    expect(r4!.alerts.some((a) => a.type === 'HARSH_BRAKING')).toBe(true);
  });

  it('triggers CAN health alerts (overheat, low energy, battery fault, DTC) and lowers health score', () => {
    const processor = new FleetStreamProcessor();
    const res = processor.process({
      vehicleId: 'TRUCK-99',
      vehicleName: 'Hauler-99',
      powertrain: 'ice',
      lat: 12.92,
      lng: 77.65,
      speedKmph: 45,
      can: {
        coolantTempC: 112,
        fuelOrSocPct: 7,
        batteryVoltageV: 11.4,
        dtcCodes: ['P0217'],
      },
    });

    expect(res).not.toBeNull();
    const types = res!.alerts.map((a) => a.type);
    expect(types).toContain('ENGINE_OVERHEAT');
    expect(types).toContain('LOW_ENERGY');
    expect(types).toContain('BATTERY_FAULT');
    expect(types).toContain('DTC_FAULT');
    expect(res!.enriched.healthStatus).toBe('critical');
    expect(res!.enriched.healthScore).toBeLessThan(40);
  });

  it('triggers GEOFENCE_DWELL_EXCEEDED after vehicle remains in zone past threshold', () => {
    const processor = new FleetStreamProcessor({ dwellThresholdMs: 10_000 });
    const t0 = 1_700_000_000_000;
    const customZone = {
      id: 'gf-short-dwell',
      name: 'Loading Bay',
      category: 'depot' as const,
      shape: 'circle' as const,
      center: [12.94, 77.61] as [number, number],
      radiusMeters: 500,
      speedLimitKmph: 25,
      maxDwellMs: 10_000,
      color: '#38bdf8',
      enabled: true,
    };
    processor.setGeofences([customZone]);

    processor.process({ vehicleId: 'D1', lat: 12.94, lng: 77.61, speedKmph: 5, timestamp: t0 });
    const res = processor.process({
      vehicleId: 'D1',
      lat: 12.9401,
      lng: 77.6101,
      speedKmph: 0,
      timestamp: t0 + 12_000,
    });
    expect(res!.alerts.some((a) => a.type === 'GEOFENCE_DWELL_EXCEEDED')).toBe(true);
  });
});
