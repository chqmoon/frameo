import { readdir, stat, unlink, utimes } from 'node:fs/promises';
import { join, sep } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';

export interface CacheUsage {
  files: number;
  bytes: number;
  imageFiles: number;
  imageBytes: number;
  motionFiles: number;
  motionBytes: number;
  limitBytes: number;
}

interface CacheFile {
  path: string;
  bytes: number;
  mtimeMs: number;
  motion: boolean;
  temporary: boolean;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

const USAGE_TTL_MS = 15_000;

/**
 * Keeps derived images and transcoded motion clips bounded on long-running devices.
 * Files are evicted least-recently-used first; source photos are never touched.
 */
export class CacheManager {
  private usageSnapshot: { at: number; value: CacheUsage } | null = null;
  private enforcing: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly log: FastifyBaseLogger,
    private readonly root = config.cacheDir,
    readonly limitBytes = config.CACHE_MAX_MB * 1024 * 1024,
  ) {}

  invalidate(): void {
    this.usageSnapshot = null;
  }

  async usage(refresh = false): Promise<CacheUsage> {
    if (!refresh && this.usageSnapshot && Date.now() - this.usageSnapshot.at < USAGE_TTL_MS) {
      return this.usageSnapshot.value;
    }
    const files = await this.collect();
    const usage: CacheUsage = {
      files: files.length,
      bytes: 0,
      imageFiles: 0,
      imageBytes: 0,
      motionFiles: 0,
      motionBytes: 0,
      limitBytes: this.limitBytes,
    };
    for (const file of files) {
      usage.bytes += file.bytes;
      if (file.motion) {
        usage.motionFiles += 1;
        usage.motionBytes += file.bytes;
      } else {
        usage.imageFiles += 1;
        usage.imageBytes += file.bytes;
      }
    }
    this.usageSnapshot = { at: Date.now(), value: usage };
    return usage;
  }

  /** Cache hits refresh the timestamp so LRU eviction keeps hot files. */
  touch(path: string): void {
    const now = new Date();
    void utimes(path, now, now).catch(() => undefined);
  }

  scheduleEnforce(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enforce().catch((error) => {
        this.log.warn({ err: error }, '缓存清理失败，将在下次写入时重试');
      });
    }, 2_000);
    this.timer.unref();
  }

  async enforce(): Promise<void> {
    if (this.enforcing) return this.enforcing;
    this.enforcing = this.runEnforce().finally(() => {
      this.enforcing = null;
    });
    return this.enforcing;
  }

  private async runEnforce(): Promise<void> {
    const files = await this.collect();
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    if (total <= this.limitBytes) {
      this.invalidate();
      return;
    }
    const target = Math.floor(this.limitBytes * 0.8);
    const candidates = files.filter((file) => !file.temporary).sort((a, b) => a.mtimeMs - b.mtimeMs);
    let freed = 0;
    let deleted = 0;
    for (const file of candidates) {
      if (total - freed <= target) break;
      try {
        await unlink(file.path);
        freed += file.bytes;
        deleted += 1;
      } catch {
        // Files being read by an active response are retried on the next pass.
      }
    }
    this.invalidate();
    this.log.info({
      deleted,
      freed: formatBytes(freed),
      before: formatBytes(total),
      after: formatBytes(total - freed),
      limit: formatBytes(this.limitBytes),
    }, '缓存超出上限，已清理最久未使用的派生文件');
  }

  private async collect(): Promise<CacheFile[]> {
    const files: CacheFile[] = [];
    const walk = async (directory: string, motion: boolean): Promise<void> => {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) {
          await walk(path, motion || entry.name === 'motion');
          continue;
        }
        if (!entry.isFile()) continue;
        try {
          const info = await stat(path);
          files.push({
            path,
            bytes: info.size,
            mtimeMs: info.mtimeMs,
            motion,
            temporary: entry.name.includes('.tmp.') || entry.name.includes('.src.'),
          });
        } catch {
          // Files may disappear between readdir and stat.
        }
      }
    };
    await walk(this.root, this.root.split(sep).includes('motion'));
    return files;
  }
}
