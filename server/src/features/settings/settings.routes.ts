import type { FastifyInstance } from 'fastify';
import { settingsPatchSchema } from './settings.schema.js';
import type { SettingsService } from './settings.service.js';

export function registerSettingsRoutes(app: FastifyInstance, service: SettingsService): void {
  app.get('/api/settings', async () => service.get());

  app.put('/api/settings', async (request) => {
    const patch = settingsPatchSchema.parse(request.body ?? {});
    return service.update(patch);
  });
}
