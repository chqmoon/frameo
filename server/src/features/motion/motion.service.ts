import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyBaseLogger } from 'fastify';
import type { AppDatabase } from '../../db.js';
import { config } from '../../config.js';
import { CacheManager, formatBytes } from '../../shared/cache.js';
import { AppError, NotFoundError } from '../../shared/errors.js';
import { resolvePhotoPath } from '../../shared/paths.js';

export type MotionMode = 'silent' | 'full';

const TRANSCODE_TIMEOUT_MS = 90_000;
const MAX_MOTION_SECONDS = 5;

interface MotionRow {
  id: string;
  path: string;
  filename: string;
  size: number;
  mtime_ms: number;
  motion_kind: 'none' | 'paired' | 'embedded';
  motion_path: string | null;
  motion_start: number | null;
  motion_length: number | null;
  motion_fingerprint: string | null;
}

export class MotionService {
  private readonly inFlight = new Map<string, Promise<string>>();
  private queue: Promise<unknown> = Promise.resolve();
  private ffmpegInfo: string | null | undefined;
  readonly stats = { transcodes: 0, failures: 0, cacheHits: 0 };

  constructor(
    private readonly db: AppDatabase,
    private readonly log: FastifyBaseLogger,
    private readonly cache: CacheManager,
  ) {}

  async ensureMotion(photoId: string, mode: MotionMode): Promise<string> {
    const row = this.db.prepare('SELECT * FROM photos WHERE id = ?').get(photoId) as MotionRow | undefined;
    if (!row) throw new NotFoundError('照片不存在或已被移除');
    if (row.motion_kind === 'none' || !row.motion_fingerprint) {
      throw new NotFoundError('这张照片没有动态画面');
    }

    const key = createHash('sha256').update(JSON.stringify([
      row.id, row.size, row.mtime_ms, row.motion_fingerprint, mode,
    ])).digest('hex');
    const directory = join(config.cacheDir, 'motion', key.slice(0, 2));
    const cachePath = join(directory, `${key}.mp4`);
    try {
      const info = await stat(cachePath);
      if (info.size > 0) {
        this.stats.cacheHits += 1;
        this.cache.touch(cachePath);
        this.log.debug({ photo: row.filename, mode, bytes: info.size }, '动态照片命中缓存');
        return cachePath;
      }
    } catch {
      // Cache miss: transcode below.
    }

    let pending = this.inFlight.get(cachePath);
    if (!pending) {
      pending = this.enqueue(() => this.transcode(row, mode, directory, cachePath))
        .finally(() => this.inFlight.delete(cachePath));
      this.inFlight.set(cachePath, pending);
    }
    return pending;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async transcode(
    row: MotionRow,
    mode: MotionMode,
    directory: string,
    cachePath: string,
  ): Promise<string> {
    const startedAt = Date.now();
    this.log.info({ photo: row.filename, mode, kind: row.motion_kind }, '动态照片转码开始');
    await mkdir(directory, { recursive: true });
    const temporaryInput = row.motion_kind === 'embedded'
      ? `${cachePath}.${process.pid}.${Date.now()}.src.mp4`
      : null;
    const temporaryOutput = `${cachePath}.${process.pid}.${Date.now()}.tmp.mp4`;
    try {
      let input = resolvePhotoPath(config.photosDir, row.path);
      if (row.motion_kind === 'paired') {
        if (!row.motion_path) throw new Error('Missing paired motion path');
        input = resolvePhotoPath(config.photosDir, row.motion_path);
      } else {
        if (!temporaryInput || row.motion_start === null || row.motion_length === null) {
          throw new Error('Missing embedded motion range');
        }
        await pipeline(
          createReadStream(input, { start: row.motion_start, end: row.motion_start + row.motion_length - 1 }),
          createWriteStream(temporaryInput),
        );
        input = temporaryInput;
      }

      const args = [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', input,
        '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
        '-t', String(MAX_MOTION_SECONDS),
        '-vf', "scale='min(1280,iw)':-2",
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        ...(mode === 'silent' ? ['-an'] : ['-c:a', 'aac', '-b:a', '96k']),
        temporaryOutput,
      ];
      await this.runFfmpeg(args);
      const info = await stat(temporaryOutput);
      if (info.size === 0) throw new Error('Transcoded video is empty');
      await rename(temporaryOutput, cachePath);
      this.stats.transcodes += 1;
      this.cache.scheduleEnforce();
      this.log.info({
        photo: row.filename,
        mode,
        output: formatBytes(info.size),
        seconds: ((Date.now() - startedAt) / 1000).toFixed(1),
      }, '动态照片转码完成');
      return cachePath;
    } catch (error) {
      this.stats.failures += 1;
      try { await unlink(temporaryOutput); } catch { /* No temporary output to clean. */ }
      this.log.warn({ photo: row.filename, mode, err: error }, '动态照片转码失败，本次按静态照片展示');
      throw new AppError(422, 'MOTION_TRANSCODE_FAILED', '动态照片无法解码，将按静态照片展示', {
        source: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (temporaryInput) {
        try { await unlink(temporaryInput); } catch { /* No temporary input to clean. */ }
      }
    }
  }

  /** Detects the bundled ffmpeg once so startup logs can report real capability. */
  async ffmpegVersion(): Promise<string | null> {
    if (this.ffmpegInfo !== undefined) return this.ffmpegInfo;
    this.ffmpegInfo = await new Promise<string | null>((resolve) => {
      const child = spawn('ffmpeg', ['-hide_banner', '-version'], { stdio: ['ignore', 'pipe', 'ignore'] });
      let output = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve(null);
      }, 5_000);
      child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const firstLine = output.split('\n')[0]?.replace(/^ffmpeg version\s*/i, '').trim() ?? '';
        resolve(code === 0 ? (firstLine.split(/\s+/)[0] || 'unknown') : null);
      });
    });
    return this.ffmpegInfo;
  }

  getDiagnostics() {
    return { ffmpeg: this.ffmpegInfo ?? null, ...this.stats };
  }

  private runFfmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
      }, TRANSCODE_TIMEOUT_MS);
      child.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `ffmpeg exited with code ${code}`));
      });
    });
  }
}
