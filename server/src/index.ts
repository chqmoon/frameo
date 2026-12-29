import { readFile } from 'node:fs/promises';
import { buildApp } from './app.js';
import { config } from './config.js';
import { logStartupSummary, startStatusReporter } from './features/system/runtime.js';

const { app, db, settings, library, cache, motion } = await buildApp();
const stopStatusReporter = startStatusReporter(app.log, { db, settings, cache, motion });

try {
  await app.listen({ port: config.PORT, host: config.HOST });
  library.startScheduler();
  const packageInfo = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string };
  await logStartupSummary(app.log, { db, settings, cache, motion }, packageInfo.version ?? '0.0.0');
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, '收到退出信号，正在安全关闭 Frameo');
  stopStatusReporter();
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  await app.close();
  clearTimeout(timeout);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
