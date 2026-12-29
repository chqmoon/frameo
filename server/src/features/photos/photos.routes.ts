import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { MotionService } from '../motion/motion.service.js';
import type { PhotosService } from './photos.service.js';

const idSchema = z.string().regex(/^[a-f0-9]{24}$/);

export function registerPhotosRoutes(app: FastifyInstance, service: PhotosService, motion: MotionService): void {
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

  app.get('/api/photos/:id/motion', async (request, reply) => {
    const params = z.object({ id: idSchema }).parse(request.params);
    const query = z.object({ mode: z.enum(['silent', 'full']).default('silent') }).parse(request.query);
    const filePath = await motion.ensureMotion(params.id, query.mode);
    const total = (await stat(filePath)).size;
    const headers = {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    };
    const range = request.headers.range;
    const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
        return reply.code(416).header('Content-Range', `bytes */${total}`).send();
      }
      return reply.code(206).type('video/mp4').headers(headers)
        .header('Content-Range', `bytes ${start}-${end}/${total}`)
        .header('Content-Length', end - start + 1)
        .send(createReadStream(filePath, { start, end }));
    }
    return reply.type('video/mp4').headers(headers)
      .header('Content-Length', total)
      .send(createReadStream(filePath));
  });
}
