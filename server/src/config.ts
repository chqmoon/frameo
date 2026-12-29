import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  HOST: z.string().min(1).default('0.0.0.0'),
  PHOTOS_DIR: z.string().min(1).default('/photos'),
  DATA_DIR: z.string().min(1).default('/data'),
  PUBLIC_DIR: z.string().min(1).default(
    resolve(dirname(fileURLToPath(import.meta.url)), '../../client/dist'),
  ),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_FORMAT: z.enum(['pretty', 'json']).default('pretty'),
  CACHE_MAX_MB: z.coerce.number().int().min(128).max(102400).default(2048),
  STATUS_LOG_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(10),
  IMAGE_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
  TZ: z.string().default('Asia/Shanghai'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`);
}

const env = parsed.data;
const photosDir = resolve(env.PHOTOS_DIR);
const dataDir = resolve(env.DATA_DIR);

if (dataDir === photosDir || dataDir.startsWith(`${photosDir}/`) || dataDir.startsWith(`${photosDir}\\`)) {
  throw new Error('DATA_DIR must be outside PHOTOS_DIR');
}

mkdirSync(resolve(dataDir, 'cache'), { recursive: true });

export const config = {
  ...env,
  photosDir,
  dataDir,
  cacheDir: resolve(dataDir, 'cache'),
  publicDir: resolve(env.PUBLIC_DIR),
  isProduction: env.NODE_ENV === 'production',
};
