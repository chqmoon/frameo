import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import Fastify, { LogController } from 'fastify';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { config } from './config.js';
import { CacheManager } from './shared/cache.js';
import { createPrettyStream } from './shared/log-format.js';
import { createDatabase } from './db.js';
import { AppError } from './shared/errors.js';
import { eventBus, type FrameoEvent } from './shared/events.js';
import { registerHealthRoutes } from './features/health/health.routes.js';
import { LibraryService } from './features/library/library.service.js';
import { registerLibraryRoutes } from './features/library/library.routes.js';
import { MotionService } from './features/motion/motion.service.js';
import { PhotosService } from './features/photos/photos.service.js';
import { registerPhotosRoutes } from './features/photos/photos.routes.js';
import { SettingsService } from './features/settings/settings.service.js';
import { registerSettingsRoutes } from './features/settings/settings.routes.js';
import { WeatherService } from './features/weather/weather.service.js';
import { registerWeatherRoutes } from './features/weather/weather.routes.js';
import { registerSystemRoutes } from './features/system/system.routes.js';

export interface AppContext {
  app: FastifyInstance;
  db: ReturnType<typeof createDatabase>;
  settings: SettingsService;
  library: LibraryService;
  photos: PhotosService;
  motion: MotionService;
  weather: WeatherService;
  cache: CacheManager;
}

export async function buildApp(): Promise<AppContext> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: { paths: ['req.headers.authorization', 'req.headers.cookie'], censor: '[redacted]' },
      ...(config.LOG_FORMAT === 'pretty' ? { stream: createPrettyStream() } : {}),
    },
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    bodyLimit: 1_048_576,
    trustProxy: false,
  });
  const db = createDatabase();
  const cache = new CacheManager(app.log);
  const settings = new SettingsService(db, app.log);
  const library = new LibraryService(db, settings, app.log);
  const photos = new PhotosService(db, settings, app.log, cache);
  const motion = new MotionService(db, app.log, cache);
  const weather = new WeatherService(settings);

  const quietPaths = new Set(['/api/library/status', '/api/events']);
  app.addHook('onResponse', (request, reply, done) => {
    const url = request.raw.url ?? '';
    if (!url.startsWith('/api/')) return done();
    const path = url.split('?')[0] ?? url;
    if (quietPaths.has(path)) return done();
    const isMedia = /^\/api\/photos\/[a-f0-9]{24}\/(image|motion)$/.test(path);
    const ms = Math.round(reply.elapsedTime);
    const summary = `${request.method} ${url} ${reply.statusCode} · ${ms} ms`;
    if (reply.statusCode >= 500) app.log.error(summary);
    else if (reply.statusCode >= 400 || ms > 2000) app.log.warn(summary);
    else if (isMedia) app.log.debug(summary);
    else app.log.info(summary);
    return done();
  });

  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: 'same-origin' },
    crossOriginOpenerPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        upgradeInsecureRequests: null,
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  });

  registerHealthRoutes(app, db, library);
  registerSettingsRoutes(app, settings);
  registerLibraryRoutes(app, library);
  registerPhotosRoutes(app, photos, motion);
  registerWeatherRoutes(app, weather);
  registerSystemRoutes(app, { db, settings, cache, motion });

  app.get('/api/events', (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write(': frameo connected\n\n');
    const send = (event: FrameoEvent) => {
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
    };
    const heartbeat = setInterval(() => reply.raw.write(': heartbeat\n\n'), 25_000);
    eventBus.on('frameo-event', send);
    request.raw.on('close', () => {
      clearInterval(heartbeat);
      eventBus.off('frameo-event', send);
    });
  });

  if (existsSync(config.publicDir)) {
    await app.register(fastifyStatic, {
      root: config.publicDir,
      prefix: '/',
      cacheControl: false,
      setHeaders: (response, filePath) => {
        const updateFile = filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest');
        response.setHeader('Cache-Control', updateFile || !config.isProduction ? 'no-cache' : 'public, max-age=3600');
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: '接口不存在', requestId: request.id } });
    }
    if (request.method === 'GET' && existsSync(config.publicDir)) {
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    }
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: '页面不存在', requestId: request.id } });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message, details: error.details, requestId: request.id },
      });
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? '输入参数不正确',
          details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
          requestId: request.id,
        },
      });
    }
    request.log.error({ err: error }, 'Unhandled request error');
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务暂时不可用，请稍后重试', requestId: request.id },
    });
  });

  app.addHook('onClose', async () => {
    library.close();
    db.close();
  });

  void cache.enforce().catch(() => undefined);

  return { app, db, settings, library, photos, motion, weather, cache };
}
