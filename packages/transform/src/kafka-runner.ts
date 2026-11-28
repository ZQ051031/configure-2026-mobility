import http from 'node:http';
import { Kafka, logLevel, type SASLOptions } from 'kafkajs';
import { FleetStreamProcessor } from './processor.js';

function buildKafkaClient(): Kafka {
  const brokers = (process.env.KAFKA_BROKERS ?? 'localhost:9092')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  const clientId = process.env.KAFKA_CLIENT_ID ?? 'fleetpulse-transform';
  const securityProtocol = (process.env.KAFKA_SECURITY_PROTOCOL ?? 'PLAINTEXT').toUpperCase();
  const ssl = securityProtocol.includes('SSL');

  let sasl: SASLOptions | undefined;
  if (securityProtocol.includes('SASL')) {
    const mechanism = (process.env.KAFKA_SASL_MECHANISM ?? 'scram-sha-512').toLowerCase();
    const username = process.env.KAFKA_SASL_USERNAME ?? '';
    const password = process.env.KAFKA_SASL_PASSWORD ?? '';
    if (mechanism === 'plain') {
      sasl = { mechanism: 'plain', username, password };
    } else if (mechanism === 'scram-sha-256') {
      sasl = { mechanism: 'scram-sha-256', username, password };
    } else {
      sasl = { mechanism: 'scram-sha-512', username, password };
    }
  }

  return new Kafka({
    clientId,
    brokers,
    ssl,
    sasl,
    logLevel: logLevel.WARN,
  });
}

async function main(): Promise<void> {
  const inputTopic = process.env.INPUT_TOPIC ?? 'vehicle.telemetry.raw';
  const enrichedTopic = process.env.ENRICHED_TOPIC ?? 'vehicle.telemetry.enriched';
  const alertsTopic = process.env.ALERTS_TOPIC ?? 'fleet.alerts';
  const groupId = process.env.KAFKA_GROUP_ID ?? 'fleetpulse-transform-v1';
  const healthPort = Number(process.env.HEALTH_PORT ?? 8080);

  const processor = new FleetStreamProcessor({
    overspeedDurationMs: Number(process.env.OVERSPEED_DURATION_MS ?? 4000),
    dwellThresholdMs: Number(process.env.DWELL_THRESHOLD_MS ?? 45000),
    overheatTempC: Number(process.env.OVERHEAT_TEMP_C ?? 105),
    lowEnergyPct: Number(process.env.LOW_ENERGY_PCT ?? 15),
    harshBrakeKmphPerSec: Number(process.env.HARSH_BRAKE_KMPH_S ?? 14),
  });

  let processedCount = 0;
  let alertCount = 0;

  const healthServer = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          service: 'fleetpulse-condense-transform',
          status: 'ok',
          inputTopic,
          enrichedTopic,
          alertsTopic,
          processedCount,
          alertCount,
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  healthServer.listen(healthPort, () => {
    console.log(`[transform] health probe listening on :${healthPort}/healthz`);
  });

  const kafka = buildKafkaClient();
  const consumer = kafka.consumer({ groupId });
  const producer = kafka.producer();

  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topic: inputTopic, fromBeginning: false });

  console.log(
    `[transform] consuming ${inputTopic} -> producing ${enrichedTopic} & ${alertsTopic} (group=${groupId})`,
  );

  await consumer.run({
    eachMessage: async ({ message }) => {
      if (!message.value) return;
      try {
        const parsed = JSON.parse(message.value.toString('utf8')) as unknown;
        const result = processor.process(parsed);
        if (!result) return;

        processedCount += 1;
        await producer.send({
          topic: enrichedTopic,
          messages: [
            {
              key: result.enriched.vehicleId,
              value: JSON.stringify(result.enriched),
            },
          ],
        });

        if (result.alerts.length > 0) {
          alertCount += result.alerts.length;
          await producer.send({
            topic: alertsTopic,
            messages: result.alerts.map((alert) => ({
              key: alert.vehicleId,
              value: JSON.stringify(alert),
            })),
          });
        }
      } catch (err) {
        console.error('[transform] failed to process message:', err);
      }
    },
  });

  const shutdown = async () => {
    console.log('[transform] shutting down...');
    healthServer.close();
    await consumer.disconnect();
    await producer.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[transform] fatal error:', err);
  process.exit(1);
});
