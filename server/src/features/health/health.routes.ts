import { access, readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { AppDatabase } from '../../db.js';
import { config } from '../../config.js';
import type { LibraryService } from '../library/library.service.js';

export function registerHealthRoutes(app: FastifyInstance, db: AppDatabase, library: LibraryService): void {
  app.get('/health', async () => {
    const packageInfo = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8')) as { version?: string };
    return {
      status: 'ok',
      service: 'frameo',
      version: packageInfo.version ?? '0.0.0',
      uptimeSeconds: Math.round(process.uptime()),
    };
  });

  app.get('/ready', async (_request, reply) => {
    try {
      await access(config.photosDir);
      db.prepare('SELECT 1 AS ready').get();
      return { status: 'ready', photosDirectory: true, database: true, library: library.getStatus() };
    } catch {
      return reply.code(503).send({ status: 'not_ready', photosDirectory: false, database: true });
    }
  });
}
