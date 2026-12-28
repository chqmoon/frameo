import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LibraryService } from './library.service.js';

export function registerLibraryRoutes(app: FastifyInstance, service: LibraryService): void {
  app.get('/api/fs', async (request) => {
    const query = z.object({ path: z.string().max(500).optional().default('') }).parse(request.query);
    return service.browse(query.path);
  });

  app.get('/api/library/status', async () => service.getStatus());

  app.post('/api/library/scan', async (_request, reply) => {
    service.startScan();
    return reply.code(202).send({ message: '扫描已开始', status: service.getStatus() });
  });
}
