import { createApp } from './app.js';
import { FleetPipelineService } from './pipeline.js';

const port = Number(process.env.PORT ?? 4000);

async function main(): Promise<void> {
  const pipeline = new FleetPipelineService();
  await pipeline.start();

  const app = createApp(pipeline);
  const server = app.listen(port, '0.0.0.0', () => {
    const metrics = pipeline.getMetrics();
    console.log(
      `[backend] FleetPulse listening on http://localhost:${port} (mode=${metrics.mode}, topics=${metrics.topics.raw.name} -> ${metrics.topics.enriched.name}, ${metrics.topics.alerts.name})`,
    );
  });

  const shutdown = async () => {
    console.log('[backend] shutting down...');
    server.close();
    await pipeline.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[backend] fatal error:', err);
  process.exit(1);
});
