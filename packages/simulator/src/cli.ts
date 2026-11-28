import { Kafka, logLevel, type SASLOptions } from 'kafkajs';
import { FleetSimulator } from './simulator.js';

function buildKafkaClient(): Kafka {
  const brokers = (process.env.KAFKA_BROKERS ?? 'localhost:9092')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);
  const securityProtocol = (process.env.KAFKA_SECURITY_PROTOCOL ?? 'PLAINTEXT').toUpperCase();
  const ssl = securityProtocol.includes('SSL');
  let sasl: SASLOptions | undefined;
  if (securityProtocol.includes('SASL')) {
    const mechanism = (process.env.KAFKA_SASL_MECHANISM ?? 'scram-sha-512').toLowerCase();
    const username = process.env.KAFKA_SASL_USERNAME ?? '';
    const password = process.env.KAFKA_SASL_PASSWORD ?? '';
    if (mechanism === 'plain') sasl = { mechanism: 'plain', username, password };
    else if (mechanism === 'scram-sha-256') sasl = { mechanism: 'scram-sha-256', username, password };
    else sasl = { mechanism: 'scram-sha-512', username, password };
  }
  return new Kafka({
    clientId: process.env.KAFKA_CLIENT_ID ?? 'fleetpulse-simulator',
    brokers,
    ssl,
    sasl,
    logLevel: logLevel.WARN,
  });
}

async function main(): Promise<void> {
  const target = (process.env.SIMULATOR_TARGET ?? 'kafka').toLowerCase();
  const intervalMs = Number(process.env.SIMULATOR_INTERVAL_MS ?? 1200);
  const inputTopic = process.env.INPUT_TOPIC ?? 'vehicle.telemetry.raw';
  const ingestUrl = process.env.INGEST_URL ?? 'http://localhost:4000/api/ingest';

  const sim = new FleetSimulator();

  if (target === 'http') {
    console.log(`[simulator] publishing GPS+CAN telemetry to HTTP ${ingestUrl} every ${intervalMs}ms`);
    setInterval(async () => {
      const batch = sim.step();
      try {
        await fetch(ingestUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(batch),
        });
      } catch (err) {
        console.error('[simulator] HTTP publish error:', err);
      }
    }, intervalMs);
    return;
  }

  const kafka = buildKafkaClient();
  const producer = kafka.producer();
  await producer.connect();
  console.log(`[simulator] publishing GPS+CAN telemetry to Kafka topic ${inputTopic} every ${intervalMs}ms`);

  const timer = setInterval(async () => {
    const batch = sim.step();
    try {
      await producer.send({
        topic: inputTopic,
        messages: batch.map((ev) => ({
          key: ev.vehicleId,
          value: JSON.stringify(ev),
        })),
      });
    } catch (err) {
      console.error('[simulator] Kafka publish error:', err);
    }
  }, intervalMs);

  const shutdown = async () => {
    clearInterval(timer);
    await producer.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[simulator] fatal error:', err);
  process.exit(1);
});
