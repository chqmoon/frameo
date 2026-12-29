import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { FastifyBaseLogger } from 'fastify';
import { bucketViewport } from '../src/shared/viewport.js';

process.env.DATA_DIR = await mkdtemp(join(tmpdir(), 'frameo-config-'));
const { CacheManager, formatBytes } = await import('../src/shared/cache.js');

const silentLog = {
  info() {}, warn() {}, error() {}, debug() {}, fatal() {}, trace() {},
  child() { return this; },
} as unknown as FastifyBaseLogger;

test('bucketViewport collapses nearby viewport sizes into shared buckets', () => {
  assert.equal(bucketViewport(1440, 3840), bucketViewport(1401, 3840));
  assert.equal(bucketViewport(1188, 3840), 1280);
  assert.equal(bucketViewport(100, 3840), 256);
  assert.equal(bucketViewport(4000, 2560), 2560);
  assert.equal(bucketViewport(Number.NaN, 1920), 1920);
});

test('formatBytes reports human readable sizes', () => {
  assert.equal(formatBytes(0), '0 MB');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
});

test('cache manager evicts least recently used files down to the target and keeps motion stats', async () => {
  const root = await mkdtemp(join(tmpdir(), 'frameo-cache-'));
  const motionDir = join(root, 'motion', 'ab');
  const imageDir = join(root, 'cd');
  await mkdir(motionDir, { recursive: true });
  await mkdir(imageDir, { recursive: true });

  const old = new Date(Date.now() - 60_000);
  const recent = new Date();
  const files = [
    { path: join(imageDir, 'old.jpg'), time: old },
    { path: join(imageDir, 'mid.jpg'), time: new Date(Date.now() - 40_000) },
    { path: join(imageDir, 'third.jpg'), time: new Date(Date.now() - 30_000) },
    { path: join(imageDir, 'new.jpg'), time: new Date(Date.now() - 20_000) },
    { path: join(motionDir, 'clip.mp4'), time: recent },
  ];
  for (const file of files) {
    await writeFile(file.path, Buffer.alloc(100));
    await utimes(file.path, file.time, file.time);
  }
  await writeFile(join(imageDir, 'busy.jpg.1.2.tmp.jpg'), Buffer.alloc(100));

  const cache = new CacheManager(silentLog, root, 400);
  const before = await cache.usage(true);
  assert.equal(before.imageFiles, 5);
  assert.equal(before.motionFiles, 1);
  assert.equal(before.limitBytes, 400);

  await cache.enforce();
  const remaining = (await readdir(imageDir)).sort();
  assert.ok(!remaining.includes('old.jpg'));
  assert.ok(remaining.includes('new.jpg'));
  assert.ok(remaining.some((name) => name.includes('.tmp.')));
  assert.equal((await stat(join(motionDir, 'clip.mp4'))).size, 100);

  const after = await cache.usage(true);
  assert.equal(after.motionFiles, 1);
  assert.ok(after.bytes <= 400);
});
