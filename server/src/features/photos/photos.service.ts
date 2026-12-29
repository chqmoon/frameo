import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import convertHeic from 'heic-convert';
import sharp from 'sharp';
import type { FastifyBaseLogger } from 'fastify';
import { mapPhoto, type AppDatabase, type PhotoRecord, type PhotoRow } from '../../db.js';
import { config } from '../../config.js';
import { CacheManager } from '../../shared/cache.js';
import { AppError, NotFoundError } from '../../shared/errors.js';
import { resolvePhotoPath } from '../../shared/paths.js';
import { bucketViewport } from '../../shared/viewport.js';
import type { SettingsService } from '../settings/settings.service.js';
import { decodeBmp } from './bmp.js';

sharp.concurrency(config.IMAGE_CONCURRENCY);

const MAX_ANIMATED_GIF_BYTES = 50 * 1024 * 1024;

export interface PhotoDto {
  id: string;
  path: string;
  filename: string;
  directory: string;
  width: number;
  height: number;
  takenAt: string;
  camera: string | null;
  lens: string | null;
  latitude: number | null;
  longitude: number | null;
  hidden: boolean;
  favorite: boolean;
  hasMotion: boolean;
  url: string;
  thumbUrl: string;
}

interface ListOptions {
  page: number;
  pageSize: number;
  search: string;
  view: 'all' | 'favorites' | 'hidden';
}

interface ImageOptions {
  variant: 'thumb' | 'display';
  viewportWidth?: number;
  viewportHeight?: number;
}

export class PhotosService {
  private readonly inFlight = new Map<string, Promise<string>>();
  private activeRenders = 0;
  private readonly renderWaiters: Array<() => void> = [];

  constructor(
    private readonly db: AppDatabase,
    private readonly settings: SettingsService,
    private readonly log: FastifyBaseLogger,
    private readonly cache: CacheManager,
  ) {}

  list(options: ListOptions) {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (options.view === 'favorites') where.push('favorite = 1', 'hidden = 0');
    if (options.view === 'hidden') where.push('hidden = 1');
    if (options.view === 'all') where.push('hidden = 0');
    if (options.search) {
      where.push("(filename LIKE ? ESCAPE '\\' OR directory LIKE ? ESCAPE '\\')");
      const escaped = options.search.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
      params.push(`%${escaped}%`, `%${escaped}%`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (this.db.prepare(`SELECT COUNT(*) AS count FROM photos ${clause}`).get(...params) as { count: number }).count;
    const rows = this.db.prepare(`
      SELECT * FROM photos ${clause}
      ORDER BY COALESCE(taken_at, datetime(mtime_ms / 1000, 'unixepoch')) DESC, filename COLLATE NOCASE
      LIMIT ? OFFSET ?
    `).all(...params, options.pageSize, (options.page - 1) * options.pageSize) as PhotoRow[];
    return {
      items: rows.map((row) => this.toDto(mapPhoto(row))),
      total,
      page: options.page,
      pageSize: options.pageSize,
      pages: Math.max(1, Math.ceil(total / options.pageSize)),
    };
  }

  playlist() {
    const current = this.settings.get();
    const where = ['hidden = 0'];
    const params: Array<string | number> = [];
    if (current.filters.favoritesOnly) where.push('favorite = 1');
    if (current.filters.orientation === 'landscape') where.push('width > height', 'height > 0');
    if (current.filters.orientation === 'portrait') where.push('height > width', 'width > 0');
    if (current.filters.orientation === 'square') where.push('width = height', 'width > 0');
    if (current.filters.dateFrom) {
      where.push("date(COALESCE(taken_at, datetime(mtime_ms / 1000, 'unixepoch'))) >= date(?)");
      params.push(current.filters.dateFrom);
    }
    if (current.filters.dateTo) {
      where.push("date(COALESCE(taken_at, datetime(mtime_ms / 1000, 'unixepoch'))) <= date(?)");
      params.push(current.filters.dateTo);
    }

    let orderBy = 'filename COLLATE NOCASE';
    let limit = 2000;
    if (current.playback.order === 'shuffle') {
      orderBy = 'RANDOM()';
      limit = 1000;
    }
    if (current.playback.order === 'newest') orderBy = "COALESCE(taken_at, datetime(mtime_ms / 1000, 'unixepoch')) DESC";
    if (current.playback.order === 'oldest') orderBy = "COALESCE(taken_at, datetime(mtime_ms / 1000, 'unixepoch')) ASC";
    const rows = this.db.prepare(`SELECT * FROM photos WHERE ${where.join(' AND ')} ORDER BY ${orderBy} LIMIT ?`)
      .all(...params, limit) as PhotoRow[];
    const items = rows.map((row) => this.toDto(mapPhoto(row)));
    return {
      items,
      total: items.length,
      generatedAt: new Date().toISOString(),
      truncated: items.length === limit,
    };
  }

  get(id: string): PhotoRecord {
    const row = this.db.prepare('SELECT * FROM photos WHERE id = ?').get(id) as PhotoRow | undefined;
    if (!row) throw new NotFoundError('照片不存在或已被移除');
    return mapPhoto(row);
  }

  update(id: string, patch: { hidden?: boolean; favorite?: boolean }): PhotoDto {
    this.get(id);
    if (patch.hidden !== undefined) this.db.prepare('UPDATE photos SET hidden = ?, updated_at = datetime(\'now\') WHERE id = ?').run(patch.hidden ? 1 : 0, id);
    if (patch.favorite !== undefined) this.db.prepare('UPDATE photos SET favorite = ?, updated_at = datetime(\'now\') WHERE id = ?').run(patch.favorite ? 1 : 0, id);
    return this.toDto(this.get(id));
  }

  async image(id: string, options: ImageOptions): Promise<{
    stream: NodeJS.ReadableStream;
    size: number;
    contentType?: string;
    cacheControl?: string;
  }> {
    const photo = this.get(id);
    const absolutePath = resolvePhotoPath(config.photosDir, photo.path);
    const sourceStat = await stat(absolutePath);
    if (options.variant === 'display' && photo.extension === 'gif' && sourceStat.size <= MAX_ANIMATED_GIF_BYTES
      && await this.isAnimatedGif(absolutePath)) {
      return {
        stream: createReadStream(absolutePath),
        size: sourceStat.size,
        contentType: 'image/gif',
        cacheControl: 'public, max-age=86400',
      };
    }
    const current = this.settings.get();
    const maxResolution = current.display.maxResolution;
    const width = bucketViewport(options.viewportWidth ?? maxResolution, maxResolution);
    const height = bucketViewport(options.viewportHeight ?? maxResolution, maxResolution);
    const quality = current.display.quality;
    const key = createHash('sha256').update(JSON.stringify({
      id: photo.id,
      mtime: photo.mtimeMs,
      variant: options.variant,
      width,
      height,
      quality,
    })).digest('hex');
    const directory = join(config.cacheDir, key.slice(0, 2));
    const outputPath = join(directory, `${key}.jpg`);

    try {
      const info = await stat(outputPath);
      if (info.size > 0) {
        this.cache.touch(outputPath);
        return { stream: createReadStream(outputPath), size: info.size };
      }
    } catch {
      // Cache miss: render below.
    }

    let pending = this.inFlight.get(outputPath);
    if (!pending) {
      pending = this.render(absolutePath, photo.extension, outputPath, directory, options.variant, width, height, quality)
        .finally(() => this.inFlight.delete(outputPath));
      this.inFlight.set(outputPath, pending);
    }
    let cachedPath: string;
    try {
      cachedPath = await pending;
    } catch (error) {
      this.log.warn({ photo: photo.filename, variant: options.variant, err: error }, '照片派生图生成失败');
      throw error;
    }
    this.cache.scheduleEnforce();
    const info = await stat(cachedPath);
    return { stream: createReadStream(cachedPath), size: info.size };
  }

  private async render(
    sourcePath: string,
    extension: string,
    outputPath: string,
    directory: string,
    variant: 'thumb' | 'display',
    width: number,
    height: number,
    quality: number,
  ): Promise<string> {
    await this.acquireRenderSlot();
    const temporaryPath = `${outputPath}.${process.pid}.${Date.now()}.tmp.jpg`;
    try {
      await mkdir(directory, { recursive: true });
      let input: string | Buffer = sourcePath;
      let rawInput: { width: number; height: number; channels: 4 } | undefined;
      if (extension === 'heic' || extension === 'heif' || extension === 'bmp') {
        const { readFile } = await import('node:fs/promises');
        const buffer = await readFile(sourcePath);
        if (extension === 'bmp') {
          const bitmap = decodeBmp(buffer);
          input = bitmap.data;
          rawInput = { width: bitmap.width, height: bitmap.height, channels: 4 };
        } else {
          input = await convertHeic({ buffer, format: 'JPEG', quality: 0.95 });
        }
      }
      const isThumb = variant === 'thumb';
      await sharp(input, { limitInputPixels: 1_000_000_000, ...(rawInput ? { raw: rawInput } : {}) })
        .rotate()
        .resize({
          width: isThumb ? 640 : width,
          height: isThumb ? 480 : height,
          fit: isThumb ? 'cover' : 'inside',
          position: 'attention',
          withoutEnlargement: !isThumb,
        })
        .flatten({ background: '#171716' })
        .jpeg({ quality, mozjpeg: true })
        .toFile(temporaryPath);
      await rename(temporaryPath, outputPath);
      return outputPath;
    } catch (error) {
      try { await unlink(temporaryPath); } catch { /* No temporary file to clean. */ }
      throw new AppError(422, 'IMAGE_DECODE_FAILED', '这张照片无法解码，可能已损坏或使用了不兼容的编码', {
        source: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.releaseRenderSlot();
    }
  }

  private async isAnimatedGif(sourcePath: string): Promise<boolean> {
    try {
      const metadata = await sharp(sourcePath, { animated: true, limitInputPixels: 1_000_000_000 }).metadata();
      return metadata.format === 'gif' && (metadata.pages ?? 1) > 1;
    } catch {
      return false;
    }
  }

  private async acquireRenderSlot(): Promise<void> {
    if (this.activeRenders < config.IMAGE_CONCURRENCY) {
      this.activeRenders += 1;
      return;
    }
    await new Promise<void>((resolve) => this.renderWaiters.push(resolve));
    this.activeRenders += 1;
  }

  private releaseRenderSlot(): void {
    this.activeRenders -= 1;
    this.renderWaiters.shift()?.();
  }

  private toDto(photo: PhotoRecord): PhotoDto {
    return {
      ...photo,
      hasMotion: photo.motionKind !== 'none',
      takenAt: photo.takenAt ?? new Date(photo.mtimeMs).toISOString(),
      url: `/api/photos/${photo.id}/image?variant=display`,
      thumbUrl: `/api/photos/${photo.id}/image?variant=thumb`,
    };
  }
}
