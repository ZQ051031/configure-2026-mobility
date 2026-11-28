import type { PowertrainType, VehicleTelemetry } from '@fleetpulse/shared';

export type FaultScenario =
  | 'geofence_breach'
  | 'overheat'
  | 'overspeed'
  | 'low_energy'
  | 'harsh_brake'
  | 'dtc_fault';

interface RouteVehicleConfig {
  vehicleId: string;
  vehicleName: string;
  driverName: string;
  fleetGroup: string;
  powertrain: PowertrainType;
  baseSpeedKmph: number;
  initialEnergyPct: number;
  initialOdometerKm: number;
  waypoints: [number, number][];
}

const FLEET_CONFIGS: RouteVehicleConfig[] = [
  {
    vehicleId: 'KA-01-EV-101',
    vehicleName: 'Bosch-EV-Van-01',
    driverName: 'Arjun Nair',
    fleetGroup: 'Last-Mile EV',
    powertrain: 'ev',
    baseSpeedKmph: 42,
    initialEnergyPct: 86,
    initialOdometerKm: 18420,
    waypoints: [
      [12.9425, 77.6115], // Bosch Adugodi Hub
      [12.9520, 77.6240],
      [12.9635, 77.6380], // Indiranagar
      [12.9740, 77.6120],
      [12.9755, 77.5990], // CBD (EV allowed)
      [12.9610, 77.6020],
      [12.9425, 77.6115],
    ],
  },
  {
    vehicleId: 'KA-01-TR-204',
    vehicleName: 'FreightHauler-04',
    driverName: 'Vikram Rao',
    fleetGroup: 'Heavy Freight',
    powertrain: 'ice',
    baseSpeedKmph: 54,
    initialEnergyPct: 68,
    initialOdometerKm: 64210,
    waypoints: [
      [12.8452, 77.6632], // E-City Logistics Park
      [12.8740, 77.6540],
      [12.9080, 77.6520], // HSR
      [12.9220, 77.6850], // ORR Corridor
      [12.9380, 77.6940],
      [12.9180, 77.6740],
      [12.8820, 77.6610],
      [12.8452, 77.6632],
    ],
  },
  {
    vehicleId: 'KA-03-EV-309',
    vehicleName: 'VoltCargo-09',
    driverName: 'Priya Menon',
    fleetGroup: 'Last-Mile EV',
    powertrain: 'ev',
    baseSpeedKmph: 46,
    initialEnergyPct: 74,
    initialOdometerKm: 23910,
    waypoints: [
      [12.9698, 77.7499], // Whitefield EV Hub
      [12.9600, 77.7210],
      [12.9520, 77.6980], // Marathahalli
      [12.9310, 77.6880], // ORR Corridor
      [12.9450, 77.7160],
      [12.9698, 77.7499],
    ],
  },
  {
    vehicleId: 'KA-05-HY-412',
    vehicleName: 'ColdChain-Hybrid-12',
    driverName: 'Karthik Gowda',
    fleetGroup: 'Cold Chain',
    powertrain: 'hybrid',
    baseSpeedKmph: 48,
    initialEnergyPct: 58,
    initialOdometerKm: 41850,
    waypoints: [
      [12.9350, 77.6140],
      [12.9260, 77.6300], // Koramangala
      [12.9170, 77.6480],
      [12.9120, 77.6690],
      [12.9340, 77.6620],
      [12.9440, 77.6360],
      [12.9420, 77.6120], // Bosch Hub
    ],
  },
  {
    vehicleId: 'KA-02-TR-518',
    vehicleName: 'MetroTruck-18',
    driverName: 'Suresh Kulkarni',
    fleetGroup: 'Heavy Freight',
    powertrain: 'ice',
    baseSpeedKmph: 58,
    initialEnergyPct: 52,
    initialOdometerKm: 88300,
    waypoints: [
      [12.9150, 77.6880], // ORR Corridor
      [12.9380, 77.6950],
      [12.9590, 77.7040],
      [12.9710, 77.7340],
      [12.9660, 77.7480], // Whitefield
      [12.9460, 77.7260],
      [12.9250, 77.6960],
      [12.9150, 77.6880],
    ],
  },
  {
    vehicleId: 'KA-01-EV-622',
    vehicleName: 'ShuttlePod-22',
    driverName: 'Deepa Krishnan',
    fleetGroup: 'Corporate Shuttle',
    powertrain: 'ev',
    baseSpeedKmph: 38,
    initialEnergyPct: 91,
    initialOdometerKm: 11240,
    waypoints: [
      [12.9410, 77.6100], // Bosch Hub
      [12.9560, 77.6060],
      [12.9720, 77.5960], // CBD
      [12.9780, 77.6040],
      [12.9650, 77.6180],
      [12.9480, 77.6150],
      [12.9410, 77.6100],
    ],
  },
  {
    vehicleId: 'KA-04-ICE-731',
    vehicleName: 'ExpressCargo-31',
    driverName: 'Ramesh Verma',
    fleetGroup: 'Regional Logistics',
    powertrain: 'ice',
    baseSpeedKmph: 51,
    initialEnergyPct: 31,
    initialOdometerKm: 102400,
    waypoints: [
      [12.8520, 77.6680], // E-City
      [12.8680, 77.6740],
      [12.8940, 77.6820],
      [12.9160, 77.6860],
      [12.9020, 77.6620],
      [12.8750, 77.6580],
      [12.8520, 77.6680],
    ],
  },
  {
    vehicleId: 'KA-03-HY-845',
    vehicleName: 'PharmaVan-45',
    driverName: 'Ananya Sharma',
    fleetGroup: 'Cold Chain',
    powertrain: 'hybrid',
    baseSpeedKmph: 44,
    initialEnergyPct: 79,
    initialOdometerKm: 29750,
    waypoints: [
      [12.9680, 77.6420],
      [12.9780, 77.6680],
      [12.9720, 77.7050],
      [12.9690, 77.7420], // Whitefield
      [12.9550, 77.7120],
      [12.9580, 77.6680],
      [12.9680, 77.6420],
    ],
  },
];

interface VehicleRuntime {
  config: RouteVehicleConfig;
  segmentIndex: number;
  segmentProgress: number;
  energyPct: number;
  odometerKm: number;
  coolantTempC: number;
  batteryVoltageV: number;
  speedKmph: number;
  dtcCodes: string[];
  overrideTicks: number;
  activeScenario: FaultScenario | null;
}

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export class FleetSimulator {
  private readonly vehicles: VehicleRuntime[];
  private tickCount = 0;

  constructor() {
    this.vehicles = FLEET_CONFIGS.map((config, idx) => ({
      config,
      segmentIndex: idx % (config.waypoints.length - 1),
      segmentProgress: (idx * 0.17) % 0.85,
      energyPct: config.initialEnergyPct,
      odometerKm: config.initialOdometerKm,
      coolantTempC: config.powertrain === 'ev' ? 39 + (idx % 5) : 84 + (idx % 6),
      batteryVoltageV: 13.5 + (idx % 4) * 0.1,
      speedKmph: config.baseSpeedKmph,
      dtcCodes: [],
      overrideTicks: 0,
      activeScenario: null,
    }));
  }

  getVehicleIds(): string[] {
    return this.vehicles.map((v) => v.config.vehicleId);
  }

  injectScenario(scenario: FaultScenario, targetVehicleId?: string): string {
    let target = targetVehicleId
      ? this.vehicles.find((v) => v.config.vehicleId === targetVehicleId)
      : undefined;

    if (!target) {
      if (scenario === 'geofence_breach') {
        target = this.vehicles.find((v) => v.config.powertrain === 'ice') ?? this.vehicles[0];
      } else if (scenario === 'overheat') {
        target = this.vehicles.find((v) => v.config.powertrain === 'ice') ?? this.vehicles[1];
      } else {
        target = this.vehicles[0];
      }
    }

    target.activeScenario = scenario;
    target.overrideTicks = 6;
    return target.config.vehicleId;
  }

  step(nowMs: number = Date.now()): VehicleTelemetry[] {
    this.tickCount += 1;
    const events: VehicleTelemetry[] = [];

    for (const v of this.vehicles) {
      const wps = v.config.waypoints;
      const from = wps[v.segmentIndex];
      const to = wps[(v.segmentIndex + 1) % wps.length];

      // Advance smoothly along route
      const stepDelta = 0.08 + (v.config.baseSpeedKmph / 500);
      v.segmentProgress += stepDelta;
      if (v.segmentProgress >= 1) {
        v.segmentProgress -= 1;
        v.segmentIndex = (v.segmentIndex + 1) % (wps.length - 1);
      }

      const curFrom = wps[v.segmentIndex];
      const curTo = wps[(v.segmentIndex + 1) % wps.length];
      let lat = curFrom[0] + (curTo[0] - curFrom[0]) * v.segmentProgress;
      let lng = curFrom[1] + (curTo[1] - curFrom[1]) * v.segmentProgress;
      const heading = Math.round(bearingDeg(curFrom[0], curFrom[1], curTo[0], curTo[1]));

      const wave = Math.sin((this.tickCount + v.segmentIndex * 3) * 0.45);
      let speed = Math.max(8, Math.round((v.config.baseSpeedKmph + wave * 9) * 10) / 10);
      let coolant =
        v.config.powertrain === 'ev'
          ? 40 + Math.abs(wave) * 6
          : 85 + Math.abs(wave) * 7;
      let voltage = 13.6 + wave * 0.25;
      let dtcs: string[] = [];

      v.energyPct = Math.max(6, v.energyPct - 0.06);
      if (v.energyPct <= 10 && v.activeScenario !== 'low_energy') {
        v.energyPct = 85;
      }
      v.odometerKm = Math.round((v.odometerKm + speed / 3000) * 10) / 10;

      // Apply injected scenario if active
      if (v.overrideTicks > 0 && v.activeScenario) {
        v.overrideTicks -= 1;
        switch (v.activeScenario) {
          case 'geofence_breach':
            // Route directly into CBD Zero-Emission Restricted Zone
            lat = 12.9748 + (Math.random() - 0.5) * 0.001;
            lng = 77.5992 + (Math.random() - 0.5) * 0.001;
            speed = 42;
            break;
          case 'overheat':
            coolant = v.config.powertrain === 'ev' ? 72.5 : 112.4;
            dtcs = ['P0217'];
            break;
          case 'overspeed':
            speed = 84.5;
            break;
          case 'low_energy':
            v.energyPct = 7.4;
            break;
          case 'harsh_brake':
            speed = v.overrideTicks === 5 ? 62 : 12;
            break;
          case 'dtc_fault':
            voltage = 11.35;
            dtcs = ['P0562', 'U0100'];
            break;
        }
        if (v.overrideTicks === 0) {
          v.activeScenario = null;
        }
      }

      v.speedKmph = speed;
      v.coolantTempC = Math.round(coolant * 10) / 10;
      v.batteryVoltageV = Math.round(voltage * 100) / 100;
      v.dtcCodes = dtcs;

      events.push({
        vehicleId: v.config.vehicleId,
        vehicleName: v.config.vehicleName,
        driverName: v.config.driverName,
        fleetGroup: v.config.fleetGroup,
        powertrain: v.config.powertrain,
        timestamp: nowMs,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        speedKmph: v.speedKmph,
        headingDeg: heading,
        ignitionOn: true,
        can: {
          rpm: v.config.powertrain === 'ev' ? Math.round(speed * 115) : Math.round(950 + speed * 38),
          coolantTempC: v.coolantTempC,
          batteryVoltageV: v.batteryVoltageV,
          fuelOrSocPct: Math.round(v.energyPct * 10) / 10,
          odometerKm: v.odometerKm,
          engineLoadPct: Math.min(98, Math.round(22 + speed * 0.85)),
          tirePressurePsi: 34,
          dtcCodes: v.dtcCodes,
        },
        source: 'fleetpulse-gps-can-simulator',
      });
    }

    return events;
  }
}
