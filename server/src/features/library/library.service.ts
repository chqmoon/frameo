import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import exifr from 'exifr';
import type { FastifyBaseLogger } from 'fastify';
import sharp from 'sharp';
import type { AppDatabase } from '../../db.js';
import { config } from '../../config.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors.js';
import { eventBus } from '../../shared/events.js';
import { isInside, normalizeRelativePath, resolvePhotoPath, toPosixPath } from '../../shared/paths.js';
import type { SettingsService } from '../settings/settings.service.js';
import { decodeBmp } from '../photos/bmp.js';
import { detectEmbeddedMotion } from '../motion/detect.js';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff', '.bmp', '.gif', '.heic', '.heif']);
const MOTION_SIDECAR_EXTENSIONS = new Set(['.mov']);
export const EMBEDDED_MOTION_EXTENSIONS = new Set(['jpg', 'jpeg', 'heic', 'heif']);
const IGNORED_DIRECTORIES = new Set(['@eaDir', '#recycle', '.git', 'node_modules', '$RECYCLE.BIN', 'System Volume Information']);

interface ScanStatus {
  state: 'idle' | 'running' | 'complete' | 'error';
  running: boolean;
  discovered: number;
  processed: number;
  added: number;
  updated: number;
  errors: number;
  startedAt: string | null;
  finishedAt: string | null;
  lastScanAt: string | null;
  lastError: string | null;
}

interface FileEntry {
  absolutePath: string;
  path: string;
  filename: string;
  directory: string;
  extension: string;
  size: number;
  mtimeMs: number;
}

interface ExistingPhoto {
  size: number;
  mtime_ms: number;
  motion_kind: 'none' | 'paired' | 'embedded';
  motion_fingerprint: string | null;
}

function motionPairKey(entry: FileEntry): string {
  return `${entry.directory}/${basename(entry.filename, extname(entry.filename)).toLowerCase()}`;
}

interface ExifMetadata {
  DateTimeOriginal?: Date | string;
  CreateDate?: Date | string;
  Make?: string;
  Model?: string;
  LensModel?: string;
  latitude?: number;
  longitude?: number;
  ExifImageWidth?: number;
  ExifImageHeight?: number;
}

export class LibraryService {
  private status: ScanStatus = {
    state: 'idle',
    running: false,
    discovered: 0,
    processed: 0,
    added: 0,
    updated: 0,
    errors: 0,
    startedAt: null,
    finishedAt: null,
    lastScanAt: null,
    lastError: null,
  };
  private scheduler: NodeJS.Timeout | undefined;
  private lastAutomaticAttempt = 0;

  constructor(
    private readonly db: AppDatabase,
    private readonly settings: SettingsService,
    private readonly log: FastifyBaseLogger,
  ) {
    const row = this.db.prepare("SELECT value FROM app_state WHERE key = 'lastScanAt'").get() as { value: string } | undefined;
    this.status.lastScanAt = row?.value ?? null;
  }

  getStatus() {
    const counts = this.db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN hidden = 0 THEN 1 ELSE 0 END) AS visible,
             SUM(CASE WHEN favorite = 1 THEN 1 ELSE 0 END) AS favorites
      FROM photos
    `).get() as { total: number; visible: number | null; favorites: number | null };
    return {
      ...this.status,
      photos: counts.total,
      visiblePhotos: counts.visible ?? 0,
      favorites: counts.favorites ?? 0,
      selectedSources: this.settings.get().sources.length,
      formats: [...IMAGE_EXTENSIONS].map((extension) => extension.slice(1)),
    };
  }

  async browse(input = '') {
    const relativeInput = normalizeRelativePath(input);
    const absolutePath = resolvePhotoPath(config.photosDir, relativeInput);
    const info = await stat(absolutePath);
    if (!info.isDirectory()) throw new BadRequestError('请选择文件夹');

    const entries = await readdir(absolutePath, { withFileTypes: true });
    const directories: Array<{ name: string; path: string }> = [];
    let directPhotos = 0;
    const realBase = await realpath(config.photosDir);

    for (const entry of entries) {
      if (entry.name.startsWith('.') || IGNORED_DIRECTORIES.has(entry.name)) continue;
      const candidate = join(absolutePath, entry.name);
      if (entry.isFile()) {
        if (IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase())) directPhotos += 1;
        continue;
      }
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      try {
        const [entryStat, realCandidate] = await Promise.all([stat(candidate), realpath(candidate)]);
        if (!entryStat.isDirectory() || !isInside(realBase, realCandidate)) continue;
        const childRelative = toPosixPath(relative(config.photosDir, realCandidate));
        directories.push({ name: entry.name, path: childRelative });
      } catch {
        // Broken links and inaccessible folders stay out of the picker.
      }
    }

    directories.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    return {
      path: toPosixPath(relative(config.photosDir, absolutePath)),
      parent: absolutePath === config.photosDir || relativeInput === '' ? null : toPosixPath(dirname(relativeInput)),
      directories,
      directPhotos,
    };
  }

  startScan(): ScanStatus {
    if (this.status.running) throw new ConflictError('照片库正在扫描，请稍候');
    if (this.settings.get().sources.length === 0) throw new BadRequestError('请先选择至少一个照片文件夹');
    void this.runScan('manual');
    return this.status;
  }

  async scanAndWait(): Promise<ScanStatus> {
    if (this.status.running) throw new ConflictError('照片库正在扫描，请稍候');
    await this.runScan();
    return this.status;
  }

  startScheduler(): void {
    this.scheduler = setInterval(() => {
      const settings = this.settings.get();
      if (!settings.library.autoScan || settings.sources.length === 0 || this.status.running) return;
      const intervalMs = settings.library.scanIntervalMinutes * 60_000;
      if (Date.now() - this.lastAutomaticAttempt < intervalMs) return;
      this.lastAutomaticAttempt = Date.now();
      void this.runScan('auto');
    }, 60_000);
    this.scheduler.unref();

    if (this.settings.get().sources.length > 0 && this.getStatus().photos === 0) {
      setTimeout(() => {
        if (!this.status.running) void this.runScan('startup');
      }, 1_500).unref();
    }
  }

  close(): void {
    if (this.scheduler) clearInterval(this.scheduler);
  }

  private async runScan(trigger: 'manual' | 'auto' | 'startup' = 'manual'): Promise<void> {
    if (this.status.running) return;
    this.status = {
      state: 'running',
      running: true,
      discovered: 0,
      processed: 0,
      added: 0,
      updated: 0,
      errors: 0,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      lastScanAt: this.status.lastScanAt,
      lastError: null,
    };
    this.publishScan();
    this.log.info({ trigger, sources: this.settings.get().sources.length }, '照片库扫描开始');

    try {
      const files = new Map<string, FileEntry>();
      const sidecars = new Map<string, FileEntry>();
      const visitedDirectories = new Set<string>();
      for (const source of this.settings.get().sources) {
        const sourcePath = resolvePhotoPath(config.photosDir, source);
        await this.walk(sourcePath, files, sidecars, visitedDirectories);
      }

      const entries = [...files.values()];
      let cursor = 0;
      const workers = Array.from({ length: Math.min(3, Math.max(1, entries.length)) }, async () => {
        while (cursor < entries.length) {
          const entry = entries[cursor++];
          if (!entry) break;
          try {
            await this.indexPhoto(entry, sidecars);
          } catch (error) {
            this.status.errors += 1;
            this.log.warn({ photo: entry.path, err: error }, '照片索引失败，已跳过该文件');
          }
          this.status.processed += 1;
          if (this.status.processed % 25 === 0 || this.status.processed === entries.length) this.publishScan();
        }
      });
      await Promise.all(workers);

      let removed = 0;
      const deleteStatement = this.db.prepare('DELETE FROM photos WHERE id = ?');
      const rows = this.db.prepare('SELECT id, path FROM photos').all() as Array<{ id: string; path: string }>;
      const deleteStale = this.db.transaction(() => {
        for (const row of rows) {
          if (!files.has(row.path)) { deleteStatement.run(row.id); removed += 1; }
        }
      });
      deleteStale();

      this.status.state = 'complete';
      this.status.running = false;
      this.status.finishedAt = new Date().toISOString();
      this.status.lastScanAt = this.status.finishedAt;
      this.db.prepare("INSERT INTO app_state (key, value) VALUES ('lastScanAt', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run(this.status.lastScanAt);
      this.publishScan();
      eventBus.publish({ type: 'library', data: this.getStatus() });
      const summary = {
        trigger,
        discovered: this.status.discovered,
        added: this.status.added,
        updated: this.status.updated,
        removed,
        errors: this.status.errors,
        seconds: this.status.startedAt ? ((Date.now() - new Date(this.status.startedAt).getTime()) / 1000).toFixed(1) : '0',
      };
      if (this.status.errors > 0) this.log.warn(summary, '照片库扫描完成，但有文件索引失败');
      else this.log.info(summary, '照片库扫描完成');
    } catch (error) {
      this.status.state = 'error';
      this.status.running = false;
      this.status.finishedAt = new Date().toISOString();
      this.status.lastError = error instanceof Error ? error.message : '扫描失败';
      this.log.error({ trigger, err: error }, '照片库扫描失败');
      this.publishScan();
    }
  }

  private async walk(
    absolutePath: string,
    files: Map<string, FileEntry>,
    sidecars: Map<string, FileEntry>,
    visited: Set<string>,
  ): Promise<void> {
    const realDirectory = await realpath(absolutePath);
    if (visited.has(realDirectory)) return;
    visited.add(realDirectory);

    const entries = await readdir(realDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || IGNORED_DIRECTORIES.has(entry.name)) continue;
      const candidate = join(realDirectory, entry.name);
      let isDirectory = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        try {
          const [entryStat, realCandidate] = await Promise.all([stat(candidate), realpath(candidate)]);
          const realBase = await realpath(config.photosDir);
          if (!isInside(realBase, realCandidate)) continue;
          isDirectory = entryStat.isDirectory();
          isFile = entryStat.isFile();
        } catch {
          continue;
        }
      }
      if (isDirectory) {
        await this.walk(candidate, files, sidecars, visited);
        continue;
      }
      if (!isFile) continue;
      const extension = extname(entry.name).toLowerCase();
      const isImage = IMAGE_EXTENSIONS.has(extension);
      const isSidecar = MOTION_SIDECAR_EXTENSIONS.has(extension);
      if (!isImage && !isSidecar) continue;
      const fileStat = await stat(candidate);
      const path = toPosixPath(relative(config.photosDir, candidate));
      const fileEntry: FileEntry = {
        absolutePath: candidate,
        path,
        filename: entry.name,
        directory: toPosixPath(dirname(path)) === '.' ? '' : toPosixPath(dirname(path)),
        extension: extension.slice(1),
        size: fileStat.size,
        mtimeMs: Math.round(fileStat.mtimeMs),
      };
      if (isSidecar) {
        sidecars.set(motionPairKey(fileEntry), fileEntry);
        continue;
      }
      if (files.has(path)) continue;
      files.set(path, fileEntry);
      this.status.discovered += 1;
      if (this.status.discovered % 100 === 0) this.publishScan();
    }
  }

  private async indexPhoto(entry: FileEntry, sidecars: Map<string, FileEntry>): Promise<void> {
    const id = createHash('sha256').update(entry.path).digest('hex').slice(0, 24);
    const existing = this.db.prepare('SELECT size, mtime_ms, motion_kind, motion_fingerprint FROM photos WHERE id = ?')
      .get(id) as ExistingPhoto | undefined;
    const pair = sidecars.get(motionPairKey(entry));
    const pairedFingerprint = pair ? `p:1:${pair.path}:${pair.size}:${pair.mtimeMs}` : null;
    if (existing && existing.size === entry.size && existing.mtime_ms === entry.mtimeMs) {
      const sidecarUnchanged = !pairedFingerprint || existing.motion_fingerprint === pairedFingerprint;
      const removalHandled = Boolean(pairedFingerprint) || existing.motion_kind !== 'paired';
      if (sidecarUnchanged && removalHandled) return;
    }

    let motionKind: 'none' | 'paired' | 'embedded' = 'none';
    let motionPath: string | null = null;
    let motionStart: number | null = null;
    let motionLength: number | null = null;
    let motionFingerprint = 'n:1';
    if (pair) {
      motionKind = 'paired';
      motionPath = pair.path;
      motionFingerprint = pairedFingerprint!;
    } else if (EMBEDDED_MOTION_EXTENSIONS.has(entry.extension)) {
      const embedded = await detectEmbeddedMotion(entry.absolutePath, entry.size);
      if (embedded) {
        motionKind = 'embedded';
        motionStart = embedded.start;
        motionLength = embedded.length;
        motionFingerprint = `e:1:${entry.size}:${embedded.start}:${embedded.length}`;
      }
    }

    let width = 0;
    let height = 0;
    let exif: ExifMetadata | undefined;
    try {
      if (entry.extension === 'bmp') {
        const bitmap = decodeBmp(await readFile(entry.absolutePath));
        width = bitmap.width;
        height = bitmap.height;
      } else {
        const metadata = await sharp(entry.absolutePath, { limitInputPixels: 1_000_000_000 }).metadata();
        width = metadata.width ?? 0;
        height = metadata.height ?? 0;
        if (metadata.orientation && metadata.orientation >= 5) [width, height] = [height, width];
      }
    } catch {
      // HEIC dimensions and EXIF can still be recovered by exifr below.
    }
    try {
      exif = await exifr.parse(entry.absolutePath, { gps: true }) as ExifMetadata | undefined;
    } catch {
      // A photo without readable EXIF remains playable using file timestamps.
    }

    width ||= exif?.ExifImageWidth ?? 0;
    height ||= exif?.ExifImageHeight ?? 0;
    const rawDate = exif?.DateTimeOriginal ?? exif?.CreateDate;
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const takenAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;
    const make = exif?.Make?.trim();
    const model = exif?.Model?.trim();
    const camera = [make, model].filter(Boolean).join(' ').trim() || null;
    const latitude = typeof exif?.latitude === 'number' && Number.isFinite(exif.latitude) ? exif.latitude : null;
    const longitude = typeof exif?.longitude === 'number' && Number.isFinite(exif.longitude) ? exif.longitude : null;

    this.db.prepare(`
      INSERT INTO photos (
        id, path, filename, directory, extension, size, mtime_ms, taken_at,
        width, height, camera, lens, latitude, longitude,
        motion_kind, motion_path, motion_start, motion_length, motion_fingerprint, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        path = excluded.path, filename = excluded.filename, directory = excluded.directory,
        extension = excluded.extension, size = excluded.size, mtime_ms = excluded.mtime_ms,
        taken_at = excluded.taken_at, width = excluded.width, height = excluded.height,
        camera = excluded.camera, lens = excluded.lens, latitude = excluded.latitude,
        longitude = excluded.longitude, motion_kind = excluded.motion_kind,
        motion_path = excluded.motion_path, motion_start = excluded.motion_start,
        motion_length = excluded.motion_length, motion_fingerprint = excluded.motion_fingerprint,
        updated_at = datetime('now')
    `).run(
      id, entry.path, entry.filename, entry.directory, entry.extension, entry.size, entry.mtimeMs,
      takenAt, width, height, camera, exif?.LensModel?.trim() || null, latitude, longitude,
      motionKind, motionPath, motionStart, motionLength, motionFingerprint,
    );
    if (existing) this.status.updated += 1;
    else this.status.added += 1;
  }

  private publishScan(): void {
    eventBus.publish({ type: 'scan', data: this.status });
  }
}
