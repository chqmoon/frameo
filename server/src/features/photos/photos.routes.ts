import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PhotosService } from './photos.service.js';

const idSchema = z.string().regex(/^[a-f0-9]{24}$/);

export function registerPhotosRoutes(app: FastifyInstance, service: PhotosService): void {
  app.get('/api/photos', async (request) => {
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(12).max(96).default(48),
      search: z.string().max(100).default(''),
      view: z.enum(['all', 'favorites', 'hidden']).default('all'),
    }).parse(request.query);
    return service.list(query);
  });

  app.get('/api/playlist', async () => service.playlist());

  app.patch('/api/photos/:id', async (request) => {
    const params = z.object({ id: idSchema }).parse(request.params);
    const body = z.object({ hidden: z.boolean().optional(), favorite: z.boolean().optional() })
      .strict().refine((value) => value.hidden !== undefined || value.favorite !== undefined, '没有需要更新的字段')
      .parse(request.body);
    return service.update(params.id, body);
  });

  app.get('/api/photos/:id/image', async (request, reply) => {
    const params = z.object({ id: idSchema }).parse(request.params);
    const query = z.object({
      variant: z.enum(['thumb', 'display']).default('display'),
      w: z.coerce.number().int().min(320).max(3840).optional(),
      h: z.coerce.number().int().min(240).max(2160).optional(),
    }).parse(request.query);
    const image = await service.image(params.id, {
      variant: query.variant,
      viewportWidth: query.w,
      viewportHeight: query.h,
    });
    return reply
      .type(image.contentType ?? 'image/jpeg')
      .header('Content-Length', image.size)
      .header('Cache-Control', image.cacheControl ?? 'public, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .send(image.stream);
  });
}
