import { readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { RuntimeContext } from './runtime.js';
import { countPhotos } from './runtime.js';

export function registerSystemRoutes(app: FastifyInstance, context: RuntimeContext): void {
  app.get('/api/system/status', async () => {
    const packageInfo = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8')) as { version?: string };
    const usage = await context.cache.usage();
    return {
      version: packageInfo.version ?? '0.0.0',
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssBytes: process.memoryUsage().rss,
      ...countPhotos(context.db),
      cache: usage,
      motion: context.motion.getDiagnostics(),
    };
  });
}
