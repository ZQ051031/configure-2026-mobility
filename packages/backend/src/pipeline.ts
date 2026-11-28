import { EventEmitter } from 'node:events';
import { Kafka, logLevel, type Consumer, type Producer, type SASLOptions } from 'kafkajs';
import {
  DEFAULT_GEOFENCES,
  type EnrichedVehicleState,
  type FleetAlert,
  type Geofence,
  type PipelineMetrics,
  type StreamEvent,
} from '@fleetpulse/shared';
import { FleetStreamProcessor } from '@fleetpulse/transform';
import { FleetSimulator, type FaultScenario } from '@fleetpulse/simulator';

export interface PipelineConfig {
  mode: 'local' | 'kafka';
  inputTopic: string;
  enrichedTopic: string;
  alertsTopic: string;
  enableLocalSimulator: boolean;
  simulatorIntervalMs: number;
  kafkaBrokers?: string[];
  kafkaClientId?: string;
  kafkaGroupId?: string;
  kafkaSecurityProtocol?: string;
  kafkaSaslMechanism?: string;
  kafkaSaslUsername?: string;
  kafkaSaslPassword?: string;
}

class RollingRateCounter {
  total = 0;
  private timestamps: number[] = [];

  record(count = 1, now = Date.now()): void {
    this.total += count;
    for (let i = 0; i < count; i += 1) {
      this.timestamps.push(now);
    }
    this.prune(now);
  }

  ratePerSec(now = Date.now()): number {
    this.prune(now);
    return Math.round((this.timestamps.length / 5) * 10) / 10;
  }

  private prune(now: number): void {
    const cutoff = now - 5_000;
    while (this.timestamps.length > 0 && this.timestamps[0] < cutoff) {
      this.timestamps.shift();
    }
  }
}

export class FleetPipelineService {
  readonly events = new EventEmitter();
  private readonly config: PipelineConfig;
  private readonly processor: FleetStreamProcessor;
  private readonly simulator = new FleetSimulator();
  private readonly vehicles = new Map<string, EnrichedVehicleState>();
  private readonly alerts: FleetAlert[] = [];
  private geofences: Geofence[] = DEFAULT_GEOFENCES.map((g) => ({ ...g }));

  private readonly rawCounter = new RollingRateCounter();
  private readonly enrichedCounter = new RollingRateCounter();
  private readonly alertsCounter = new RollingRateCounter();
  private readonly latencySamples: number[] = [];

  private readonly startedAt = Date.now();
  private simTimer: NodeJS.Timeout | null = null;
  private metricsTimer: NodeJS.Timeout | null = null;
  private paused = false;

  private kafkaConsumer: Consumer | null = null;
  private kafkaProducer: Producer | null = null;

  constructor(config: Partial<PipelineConfig> = {}) {
    this.config = {
      mode: config.mode ?? (process.env.STREAM_MODE === 'kafka' ? 'kafka' : 'local'),
      inputTopic: config.inputTopic ?? process.env.INPUT_TOPIC ?? 'vehicle.telemetry.raw',
      enrichedTopic: config.enrichedTopic ?? process.env.ENRICHED_TOPIC ?? 'vehicle.telemetry.enriched',
      alertsTopic: config.alertsTopic ?? process.env.ALERTS_TOPIC ?? 'fleet.alerts',
      enableLocalSimulator:
        config.enableLocalSimulator ?? process.env.ENABLE_LOCAL_SIMULATOR !== 'false',
      simulatorIntervalMs:
        config.simulatorIntervalMs ?? Number(process.env.SIMULATOR_INTERVAL_MS ?? 1200),
      kafkaBrokers: config.kafkaBrokers ?? (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(',').map((s) => s.trim()).filter(Boolean),
      kafkaClientId: config.kafkaClientId ?? process.env.KAFKA_CLIENT_ID ?? 'fleetpulse-backend',
      kafkaGroupId: config.kafkaGroupId ?? process.env.KAFKA_GROUP_ID ?? 'fleetpulse-gateway-v1',
      kafkaSecurityProtocol: config.kafkaSecurityProtocol ?? process.env.KAFKA_SECURITY_PROTOCOL ?? 'PLAINTEXT',
      kafkaSaslMechanism: config.kafkaSaslMechanism ?? process.env.KAFKA_SASL_MECHANISM ?? 'scram-sha-512',
      kafkaSaslUsername: config.kafkaSaslUsername ?? process.env.KAFKA_SASL_USERNAME ?? '',
      kafkaSaslPassword: config.kafkaSaslPassword ?? process.env.KAFKA_SASL_PASSWORD ?? '',
    };

    this.processor = new FleetStreamProcessor({
      geofences: this.geofences,
      overspeedDurationMs: Number(process.env.OVERSPEED_DURATION_MS ?? 4000),
      dwellThresholdMs: Number(process.env.DWELL_THRESHOLD_MS ?? 45000),
      overheatTempC: Number(process.env.OVERHEAT_TEMP_C ?? 105),
      lowEnergyPct: Number(process.env.LOW_ENERGY_PCT ?? 15),
      harshBrakeKmphPerSec: Number(process.env.HARSH_BRAKE_KMPH_S ?? 14),
    });

    this.events.setMaxListeners(100);
  }

  async start(): Promise<void> {
    if (this.config.mode === 'kafka') {
      await this.startKafkaMode();
    } else if (this.config.enableLocalSimulator) {
      // Seed initial snapshot immediately so the map is populated on first paint
      this.tickLocalSimulator();
      this.simTimer = setInterval(() => {
        if (!this.paused) this.tickLocalSimulator();
      }, this.config.simulatorIntervalMs);
    }

    this.metricsTimer = setInterval(() => {
      this.emit({ kind: 'metrics', metrics: this.getMetrics() });
    }, 2000);
  }

  async stop(): Promise<void> {
    if (this.simTimer) clearInterval(this.simTimer);
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    if (this.kafkaConsumer) await this.kafkaConsumer.disconnect();
    if (this.kafkaProducer) await this.kafkaProducer.disconnect();
  }

  private async startKafkaMode(): Promise<void> {
    const protocol = (this.config.kafkaSecurityProtocol ?? 'PLAINTEXT').toUpperCase();
    const ssl = protocol.includes('SSL');
    let sasl: SASLOptions | undefined;
    if (protocol.includes('SASL')) {
      const mech = (this.config.kafkaSaslMechanism ?? 'scram-sha-512').toLowerCase();
      const username = this.config.kafkaSaslUsername ?? '';
      const password = this.config.kafkaSaslPassword ?? '';
      if (mech === 'plain') sasl = { mechanism: 'plain', username, password };
      else if (mech === 'scram-sha-256') sasl = { mechanism: 'scram-sha-256', username, password };
      else sasl = { mechanism: 'scram-sha-512', username, password };
    }

    const kafka = new Kafka({
      clientId: this.config.kafkaClientId,
      brokers: this.config.kafkaBrokers ?? ['localhost:9092'],
      ssl,
      sasl,
      logLevel: logLevel.WARN,
    });

    this.kafkaProducer = kafka.producer();
    this.kafkaConsumer = kafka.consumer({ groupId: this.config.kafkaGroupId ?? 'fleetpulse-gateway-v1' });
    await this.kafkaProducer.connect();
    await this.kafkaConsumer.connect();
    await this.kafkaConsumer.subscribe({ topic: this.config.enrichedTopic, fromBeginning: false });
    await this.kafkaConsumer.subscribe({ topic: this.config.alertsTopic, fromBeginning: false });

    await this.kafkaConsumer.run({
      eachMessage: async ({ topic, message }) => {
        if (!message.value) return;
        try {
          const payload = JSON.parse(message.value.toString('utf8')) as unknown;
          if (topic === this.config.enrichedTopic) {
            this.handleEnriched(payload as EnrichedVehicleState);
          } else if (topic === this.config.alertsTopic) {
            this.handleAlert(payload as FleetAlert);
          }
        } catch (err) {
          console.error('[backend] failed to parse Kafka message:', err);
        }
      },
    });
  }

  private tickLocalSimulator(): void {
    const batch = this.simulator.step();
    for (const ev of batch) {
      this.ingestLocal(ev);
    }
  }

  private emit(event: StreamEvent): void {
    this.events.emit('stream', event);
  }

  private handleEnriched(enriched: EnrichedVehicleState): void {
    this.enrichedCounter.record();
    this.latencySamples.push(enriched.processingLatencyMs ?? 1);
    if (this.latencySamples.length > 100) this.latencySamples.shift();
    this.vehicles.set(enriched.vehicleId, enriched);
    this.emit({ kind: 'vehicle', vehicle: enriched });
  }

  private handleAlert(alert: FleetAlert): void {
    this.alertsCounter.record();
    this.alerts.unshift(alert);
    if (this.alerts.length > 200) {
      this.alerts.length = 200;
    }
    this.emit({ kind: 'alert', alert });
  }

  ingestLocal(raw: unknown): { accepted: boolean; vehicleId?: string; alertCount: number } {
    this.rawCounter.record();
    const res = this.processor.process(raw);
    if (!res) return { accepted: false, alertCount: 0 };
    this.handleEnriched(res.enriched);
    for (const alert of res.alerts) {
      this.handleAlert(alert);
    }
    return {
      accepted: true,
      vehicleId: res.enriched.vehicleId,
      alertCount: res.alerts.length,
    };
  }

  async ingest(rawPayload: unknown): Promise<{ accepted: number; rejected: number; alertsTriggered: number }> {
    const items = Array.isArray(rawPayload) ? rawPayload : [rawPayload];
    let accepted = 0;
    let rejected = 0;
    let alertsTriggered = 0;

    if (this.config.mode === 'kafka' && this.kafkaProducer) {
      const messages: { key: string; value: string }[] = [];
      for (const item of items) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const key = String(rec.vehicleId ?? rec.vehicle_id ?? rec.device_id ?? 'unknown');
          messages.push({ key, value: JSON.stringify(item) });
          accepted += 1;
          this.rawCounter.record();
        } else {
          rejected += 1;
        }
      }
      if (messages.length > 0) {
        await this.kafkaProducer.send({
          topic: this.config.inputTopic,
          messages,
        });
      }
      return { accepted, rejected, alertsTriggered };
    }

    for (const item of items) {
      const res = this.ingestLocal(item);
      if (res.accepted) {
        accepted += 1;
        alertsTriggered += res.alertCount;
      } else {
        rejected += 1;
      }
    }
    return { accepted, rejected, alertsTriggered };
  }

  injectScenario(scenario: FaultScenario, vehicleId?: string): string {
    const targetId = this.simulator.injectScenario(scenario, vehicleId);
    if (this.config.mode === 'local') {
      // Push two immediate ticks for responsive demo feedback (sustained alerts trigger faster)
      this.tickLocalSimulator();
    }
    return targetId;
  }

  setPaused(paused: boolean): boolean {
    this.paused = paused;
    this.emit({ kind: 'metrics', metrics: this.getMetrics() });
    return this.paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  getVehicles(): EnrichedVehicleState[] {
    return Array.from(this.vehicles.values()).sort((a, b) =>
      a.vehicleId.localeCompare(b.vehicleId),
    );
  }

  getVehicle(id: string): EnrichedVehicleState | undefined {
    return this.vehicles.get(id);
  }

  getAlerts(filters?: { severity?: string; vehicleId?: string; unacknowledgedOnly?: boolean }): FleetAlert[] {
    return this.alerts.filter((a) => {
      if (filters?.severity && filters.severity !== 'all' && a.severity !== filters.severity) return false;
      if (filters?.vehicleId && a.vehicleId !== filters.vehicleId) return false;
      if (filters?.unacknowledgedOnly && a.acknowledged) return false;
      return true;
    });
  }

  acknowledgeAlert(alertId: string): FleetAlert | null {
    const found = this.alerts.find((a) => a.id === alertId);
    if (!found) return null;
    found.acknowledged = true;
    found.acknowledgedAt = Date.now();
    this.emit({ kind: 'alert_ack', alertId, acknowledgedAt: found.acknowledgedAt });
    this.emit({ kind: 'metrics', metrics: this.getMetrics() });
    return found;
  }

  getGeofences(): Geofence[] {
    return this.geofences.map((g) => ({ ...g }));
  }

  addGeofence(input: Omit<Geofence, 'id'> & { id?: string }): Geofence {
    const gf: Geofence = {
      ...input,
      id: input.id?.trim() || `gf-custom-${Date.now()}`,
      enabled: input.enabled ?? true,
    };
    this.geofences.push(gf);
    this.processor.setGeofences(this.geofences);
    this.emit({ kind: 'geofences', geofences: this.getGeofences() });
    return gf;
  }

  updateGeofence(id: string, patch: Partial<Pick<Geofence, 'enabled' | 'speedLimitKmph' | 'name' | 'restricted'>>): Geofence | null {
    const idx = this.geofences.findIndex((g) => g.id === id);
    if (idx === -1) return null;
    this.geofences[idx] = { ...this.geofences[idx], ...patch };
    this.processor.setGeofences(this.geofences);
    this.emit({ kind: 'geofences', geofences: this.getGeofences() });
    return this.geofences[idx];
  }

  deleteGeofence(id: string): boolean {
    const prevLen = this.geofences.length;
    this.geofences = this.geofences.filter((g) => g.id !== id);
    if (this.geofences.length === prevLen) return false;
    this.processor.setGeofences(this.geofences);
    this.emit({ kind: 'geofences', geofences: this.getGeofences() });
    return true;
  }

  getMetrics(): PipelineMetrics {
    const list = this.getVehicles();
    let healthyCount = 0;
    let warningCount = 0;
    let criticalCount = 0;
    for (const v of list) {
      if (v.healthStatus === 'healthy') healthyCount += 1;
      else if (v.healthStatus === 'warning') warningCount += 1;
      else criticalCount += 1;
    }

    const avgLatencyMs =
      this.latencySamples.length > 0
        ? Math.round(
            (this.latencySamples.reduce((acc, x) => acc + x, 0) / this.latencySamples.length) * 10,
          ) / 10
        : 0;

    return {
      mode: this.config.mode,
      status: this.paused ? 'paused' : 'running',
      startedAt: this.startedAt,
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      avgLatencyMs,
      activeVehicles: list.length,
      healthyCount,
      warningCount,
      criticalCount,
      unacknowledgedAlerts: this.alerts.filter((a) => !a.acknowledged).length,
      topics: {
        raw: {
          name: this.config.inputTopic,
          messagesTotal: this.rawCounter.total,
          messagesPerSec: this.rawCounter.ratePerSec(),
        },
        enriched: {
          name: this.config.enrichedTopic,
          messagesTotal: this.enrichedCounter.total,
          messagesPerSec: this.enrichedCounter.ratePerSec(),
        },
        alerts: {
          name: this.config.alertsTopic,
          messagesTotal: this.alertsCounter.total,
          messagesPerSec: this.alertsCounter.ratePerSec(),
        },
      },
    };
  }

  getSnapshotEvent(): StreamEvent {
    return {
      kind: 'snapshot',
      vehicles: this.getVehicles(),
      alerts: this.getAlerts(),
      geofences: this.getGeofences(),
      metrics: this.getMetrics(),
    };
  }
}
