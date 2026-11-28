import type { PowertrainType, VehicleTelemetry } from '@fleetpulse/shared';

function asNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const low = value.toLowerCase();
    if (low === 'true' || low === '1' || low === 'on') return true;
    if (low === 'false' || low === '0' || low === 'off') return false;
  }
  return fallback;
}

function parseTimestamp(value: unknown, fallbackMs: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const num = Number(value);
    if (Number.isFinite(num)) {
      return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
    }
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallbackMs;
}

function parsePowertrain(value: unknown): PowertrainType {
  if (value === 'ev' || value === 'ice' || value === 'hybrid') return value;
  if (typeof value === 'string') {
    const low = value.toLowerCase();
    if (low.includes('ev') || low.includes('electric')) return 'ev';
    if (low.includes('hybrid')) return 'hybrid';
  }
  return 'ice';
}

function parseDtcCodes(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      .map((s) => s.trim().toUpperCase());
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return value
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
}

/**
 * Normalizes heterogeneous mobility telemetry payloads into canonical VehicleTelemetry.
 * Supports:
 * 1) Canonical FleetPulse JSON
 * 2) Condense built-in Telematics Data Simulator payloads (flat snake_case fields)
 * 3) Nested GPS + CAN/OBD-II JSON payloads
 */
export function normalizeTelemetry(
  raw: unknown,
  nowMs: number = Date.now(),
): VehicleTelemetry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const gps = (obj.gps && typeof obj.gps === 'object' ? obj.gps : {}) as Record<string, unknown>;
  const can = (obj.can && typeof obj.can === 'object' ? obj.can : {}) as Record<string, unknown>;

  const vehicleId = asString(
    obj.vehicleId ?? obj.vehicle_id ?? obj.deviceId ?? obj.device_id ?? obj.vin ?? obj.imei,
    '',
  );
  if (!vehicleId) return null;

  const lat = asOptionalNumber(obj.lat ?? obj.latitude ?? gps.lat ?? gps.latitude);
  const lng = asOptionalNumber(obj.lng ?? obj.lon ?? obj.longitude ?? gps.lng ?? gps.lon ?? gps.longitude);
  if (lat === null || lng === null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const speedKmph = Math.max(
    0,
    asNumber(obj.speedKmph ?? obj.speed_kmph ?? obj.speed ?? gps.speedKmph ?? gps.speed, 0),
  );
  const headingDeg =
    ((asNumber(obj.headingDeg ?? obj.heading ?? obj.bearing ?? gps.headingDeg ?? gps.heading, 0) % 360) + 360) %
    360;

  const ignitionOn = asBoolean(
    obj.ignitionOn ?? obj.ignition ?? obj.engine_on ?? obj.engineOn,
    speedKmph > 0.5,
  );

  const powertrain = parsePowertrain(obj.powertrain ?? obj.vehicleType ?? obj.fuel_type);
  const defaultTemp = powertrain === 'ev' ? 42 : 84;

  return {
    vehicleId,
    vehicleName: asString(obj.vehicleName ?? obj.vehicle_name ?? obj.name, vehicleId),
    driverName: asString(obj.driverName ?? obj.driver_name ?? obj.driver, 'Unassigned'),
    fleetGroup: asString(obj.fleetGroup ?? obj.fleet_group ?? obj.fleet, 'Bengaluru Metro Fleet'),
    powertrain,
    timestamp: parseTimestamp(obj.timestamp ?? obj.ts ?? obj.event_time, nowMs),
    lat,
    lng,
    speedKmph: Math.round(speedKmph * 10) / 10,
    headingDeg: Math.round(headingDeg),
    ignitionOn,
    can: {
      rpm: Math.max(0, Math.round(asNumber(can.rpm ?? obj.rpm ?? obj.engine_rpm, ignitionOn ? 900 + speedKmph * 32 : 0))),
      coolantTempC: Math.round(
        asNumber(can.coolantTempC ?? can.coolant_temp ?? obj.coolantTempC ?? obj.coolant_temp ?? obj.engine_temp, defaultTemp) * 10,
      ) / 10,
      batteryVoltageV: Math.round(
        asNumber(can.batteryVoltageV ?? can.battery_voltage ?? obj.batteryVoltageV ?? obj.battery_voltage, 13.6) * 100,
      ) / 100,
      fuelOrSocPct: Math.min(
        100,
        Math.max(
          0,
          Math.round(
            asNumber(
              can.fuelOrSocPct ??
                can.fuel_level ??
                can.soc ??
                obj.fuelOrSocPct ??
                obj.fuel_level ??
                obj.battery_level ??
                obj.soc,
              72,
            ) * 10,
          ) / 10,
        ),
      ),
      odometerKm: Math.round(
        asNumber(can.odometerKm ?? can.odometer ?? obj.odometerKm ?? obj.odometer, 12400) * 10,
      ) / 10,
      engineLoadPct: Math.min(
        100,
        Math.max(0, Math.round(asNumber(can.engineLoadPct ?? obj.engine_load, ignitionOn ? 25 + speedKmph * 0.6 : 0))),
      ),
      tirePressurePsi: asOptionalNumber(can.tirePressurePsi ?? obj.tire_pressure_psi) ?? 34,
      dtcCodes: parseDtcCodes(can.dtcCodes ?? can.dtc_codes ?? obj.dtcCodes ?? obj.dtc_codes),
    },
    source: asString(obj.source, 'condense-stream'),
  };
}
