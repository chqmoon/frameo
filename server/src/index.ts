import { buildApp } from './app.js';
import { config } from './config.js';

const { app, library } = await buildApp();

try {
  await app.listen({ port: config.PORT, host: config.HOST });
  library.startScheduler();
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'Shutting down Frameo');
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  await app.close();
  clearTimeout(timeout);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
