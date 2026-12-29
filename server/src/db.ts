import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config } from './config.js';

export interface PhotoRecord {
  id: string;
  path: string;
  filename: string;
  directory: string;
  extension: string;
  size: number;
  mtimeMs: number;
  takenAt: string | null;
  width: number;
  height: number;
  camera: string | null;
  lens: string | null;
  latitude: number | null;
  longitude: number | null;
  hidden: boolean;
  favorite: boolean;
  motionKind: 'none' | 'paired' | 'embedded';
  motionPath: string | null;
  motionStart: number | null;
  motionLength: number | null;
  motionFingerprint: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PhotoRow {
  id: string;
  path: string;
  filename: string;
  directory: string;
  extension: string;
  size: number;
  mtime_ms: number;
  taken_at: string | null;
  width: number;
  height: number;
  camera: string | null;
  lens: string | null;
  latitude: number | null;
  longitude: number | null;
  hidden: number;
  favorite: number;
  motion_kind: 'none' | 'paired' | 'embedded';
  motion_path: string | null;
  motion_start: number | null;
  motion_length: number | null;
  motion_fingerprint: string | null;
  created_at: string;
  updated_at: string;
}

export function mapPhoto(row: PhotoRow): PhotoRecord {
  return {
    id: row.id,
    path: row.path,
    filename: row.filename,
    directory: row.directory,
    extension: row.extension,
    size: row.size,
    mtimeMs: row.mtime_ms,
    takenAt: row.taken_at,
    width: row.width,
    height: row.height,
    camera: row.camera,
    lens: row.lens,
    latitude: row.latitude,
    longitude: row.longitude,
    hidden: Boolean(row.hidden),
    favorite: Boolean(row.favorite),
    motionKind: row.motion_kind ?? 'none',
    motionPath: row.motion_path ?? null,
    motionStart: row.motion_start ?? null,
    motionLength: row.motion_length ?? null,
    motionFingerprint: row.motion_fingerprint ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createDatabase(path = join(config.dataDir, 'frameo.db')) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL UNIQUE,
      filename TEXT NOT NULL,
      directory TEXT NOT NULL,
      extension TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      mtime_ms INTEGER NOT NULL DEFAULT 0,
      taken_at TEXT,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      camera TEXT,
      lens TEXT,
      latitude REAL,
      longitude REAL,
      hidden INTEGER NOT NULL DEFAULT 0,
      favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_photos_directory ON photos(directory);
    CREATE INDEX IF NOT EXISTS idx_photos_taken_at ON photos(taken_at);
    CREATE INDEX IF NOT EXISTS idx_photos_flags ON photos(hidden, favorite);
  `);

  const columns = new Set((db.prepare('PRAGMA table_info(photos)').all() as Array<{ name: string }>).map((column) => column.name));
  const migrations: Array<[string, string]> = [
    ['motion_kind', "TEXT NOT NULL DEFAULT 'none'"],
    ['motion_path', 'TEXT'],
    ['motion_start', 'INTEGER'],
    ['motion_length', 'INTEGER'],
    ['motion_fingerprint', 'TEXT'],
  ];
  for (const [name, definition] of migrations) {
    if (!columns.has(name)) db.exec(`ALTER TABLE photos ADD COLUMN ${name} ${definition}`);
  }

  return db;
}

export type AppDatabase = ReturnType<typeof createDatabase>;
export type { PhotoRow };
