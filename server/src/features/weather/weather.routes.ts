import { isIP } from 'node:net';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { weatherSettingsSchema } from '../settings/settings.schema.js';
import type { WeatherService } from './weather.service.js';

function publicIp(value: string): string | null {
  let ip = value.trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  const version = isIP(ip);
  if (version === 6) {
    return /^(::1|::|fc|fd|fe[89ab])/i.test(ip) ? null : ip;
  }
  if (version !== 4) return null;
  const parts = ip.split('.').map(Number);
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  const privateRange = a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19));
  return privateRange ? null : ip;
}

function requestPublicIp(request: FastifyRequest): string | undefined {
  const forwarded = request.headers['x-forwarded-for'];
  const candidates = Array.isArray(forwarded) ? forwarded : [forwarded ?? ''];
  candidates.push(request.ip);
  for (const candidate of candidates) {
    for (const value of candidate.split(',')) {
      const ip = publicIp(value);
      if (ip) return ip;
    }
  }
  return undefined;
}

export function registerWeatherRoutes(app: FastifyInstance, service: WeatherService): void {
  app.get('/api/weather', async () => service.get());
  app.post('/api/weather/preview', async (request) => {
    const weather = weatherSettingsSchema.parse(request.body ?? {});
    return service.preview(weather);
  });
  app.get('/api/weather/ip-location', async (request) => service.locate(requestPublicIp(request)));
  app.get('/api/weather/search', async (request) => {
    const query = z.object({ q: z.string().trim().min(1).max(80) }).parse(request.query);
    const items = await service.search(query.q);
    return { items };
  });
}
