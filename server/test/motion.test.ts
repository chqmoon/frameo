import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { detectEmbeddedMotion } from '../src/features/motion/detect.js';
import { EMBEDDED_MOTION_EXTENSIONS } from '../src/features/library/library.service.js';

function box(type: string, payload: Buffer): Buffer {
  const result = Buffer.alloc(8 + payload.length);
  result.writeUInt32BE(result.length, 0);
  result.write(type, 4, 4, 'latin1');
  payload.copy(result, 8);
  return result;
}

function fakeMp4(): Buffer {
  const ftyp = box('ftyp', Buffer.from('mp42\0\0\0\0isommp42', 'latin1'));
  const moov = box('moov', Buffer.alloc(32));
  const mdat = box('mdat', Buffer.alloc(8192, 0x41));
  return Buffer.concat([ftyp, moov, mdat]);
}

test('embedded motion probing uses extension names without a leading dot', () => {
  assert.equal(EMBEDDED_MOTION_EXTENSIONS.has('jpg'), true);
  assert.equal(EMBEDDED_MOTION_EXTENSIONS.has('heic'), true);
  assert.equal(EMBEDDED_MOTION_EXTENSIONS.has('.jpg'), false);
});

test('detectEmbeddedMotion locates a complete appended MP4 and ignores vendor trailer', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frameo-motion-'));
  try {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(4096, 0x22), Buffer.from([0xff, 0xd9])]);
    const ctrace = box('ctrace', Buffer.from('HUAWEI', 'latin1'));
    const mp4 = fakeMp4();
    const trailer = Buffer.from('LIVE_9226168          ', 'latin1');
    const data = Buffer.concat([jpeg, ctrace, mp4, trailer]);
    const path = join(dir, 'motion.jpg');
    await writeFile(path, data);
    const found = await detectEmbeddedMotion(path, data.length);
    assert.ok(found);
    assert.equal(found.start, jpeg.length + ctrace.length);
    assert.equal(found.length, mp4.length);
    assert.deepEqual(data.subarray(found.start, found.start + found.length), mp4);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('detectEmbeddedMotion returns null for a plain JPEG or a fake ftyp string', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frameo-motion-'));
  try {
    const plain = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(8192, 0x33), Buffer.from([0xff, 0xd9])]);
    const plainPath = join(dir, 'plain.jpg');
    await writeFile(plainPath, plain);
    assert.equal(await detectEmbeddedMotion(plainPath, plain.length), null);

    const fake = Buffer.concat([plain, Buffer.from('ftypmp42isommp42'), Buffer.alloc(4096, 0x44)]);
    const fakePath = join(dir, 'fake.jpg');
    await writeFile(fakePath, fake);
    assert.equal(await detectEmbeddedMotion(fakePath, fake.length), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
