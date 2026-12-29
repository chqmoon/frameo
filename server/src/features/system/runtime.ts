import type { FastifyBaseLogger } from 'fastify';
import type { AppDatabase } from '../../db.js';
import { config } from '../../config.js';
import { CacheManager, formatBytes } from '../../shared/cache.js';
import type { MotionService } from '../motion/motion.service.js';
import type { SettingsService } from '../settings/settings.service.js';

export interface RuntimeContext {
  db: AppDatabase;
  settings: SettingsService;
  cache: CacheManager;
  motion: MotionService;
}

export function countPhotos(db: AppDatabase): { photos: number; motionPhotos: number } {
  const row = db.prepare(`
    SELECT COUNT(*) AS photos,
           SUM(CASE WHEN motion_kind <> 'none' THEN 1 ELSE 0 END) AS motionPhotos
    FROM photos
  `).get() as { photos: number; motionPhotos: number | null };
  return { photos: row.photos, motionPhotos: row.motionPhotos ?? 0 };
}

function formatUptime(seconds: number): string {
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours >= 24 ? `${(hours / 24).toFixed(1)} 天` : `${hours} 小时 ${minutes} 分`;
}

/** One concise capability summary at boot, so problems are visible without opening the UI. */
export async function logStartupSummary(log: FastifyBaseLogger, context: RuntimeContext, version: string): Promise<void> {
  const { photos, motionPhotos } = countPhotos(context.db);
  const settings = context.settings.get();
  const ffmpeg = await context.motion.ffmpegVersion();
  const usage = await context.cache.usage(true);

  log.info({
    version,
    listen: `${config.HOST}:${config.PORT}`,
    photosDir: config.photosDir,
    dataDir: config.dataDir,
  }, 'Frameo 启动完成，原图只读');
  log.info({
    photos,
    motionPhotos,
    sources: settings.sources.length,
    autoScan: settings.library.autoScan ? `每 ${settings.library.scanIntervalMinutes} 分钟` : '关闭',
    livePhotoMode: settings.playback.livePhotoMode,
  }, '照片库与播放配置已加载');
  if (ffmpeg) log.info({ ffmpeg }, 'ffmpeg 自检通过，动态照片可转码');
  else log.warn('未检测到可用的 ffmpeg：动态照片将自动回退为静态展示，其余功能不受影响');
  log.info({
    used: formatBytes(usage.bytes),
    limit: formatBytes(usage.limitBytes),
    imageFiles: usage.imageFiles,
    motionFiles: usage.motionFiles,
  }, '缓存占用已统计，超限将自动清理最久未使用文件');
}

/** Periodic one-line health report: memory, library size, cache and transcode counters. */
export function startStatusReporter(log: FastifyBaseLogger, context: RuntimeContext): () => void {
  const minutes = config.STATUS_LOG_INTERVAL_MINUTES;
  if (minutes <= 0) return () => undefined;
  const report = async () => {
    try {
      const { photos, motionPhotos } = countPhotos(context.db);
      const usage = await context.cache.usage(true);
      const stats = context.motion.stats;
      log.info({
        uptime: formatUptime(process.uptime()),
        memoryRss: formatBytes(process.memoryUsage().rss),
        photos,
        motionPhotos,
        cache: `${formatBytes(usage.bytes)} / ${formatBytes(usage.limitBytes)}`,
        cacheFiles: usage.files,
        transcodes: stats.transcodes,
        transcodeFailures: stats.failures,
        motionCacheHits: stats.cacheHits,
      }, '运行状态');
    } catch (error) {
      log.debug({ err: error }, '运行状态统计暂时不可用');
    }
  };
  const timer = setInterval(() => void report(), minutes * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
