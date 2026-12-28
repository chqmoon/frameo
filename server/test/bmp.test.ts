import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeBmp } from '../src/features/photos/bmp.js';

function makeBmp24(width: number, height: number, rowsBottomUp: Array<Array<[number, number, number]>>): Buffer {
  const rowBytes = Math.ceil((width * 3) / 4) * 4;
  const pixelOffset = 54;
  const buffer = Buffer.alloc(pixelOffset + rowBytes * height);
  buffer.writeUInt16LE(0x4d42, 0);
  buffer.writeUInt32LE(buffer.length, 2);
  buffer.writeUInt32LE(pixelOffset, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(width, 18);
  buffer.writeInt32LE(height, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(0, 30);
  buffer.writeUInt32LE(rowBytes * height, 34);
  for (let y = 0; y < height; y += 1) {
    const row = rowsBottomUp[y]!;
    const base = pixelOffset + y * rowBytes;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = row[x]!;
      buffer[base + x * 3] = b;
      buffer[base + x * 3 + 1] = g;
      buffer[base + x * 3 + 2] = r;
    }
  }
  return buffer;
}

test('decodeBmp converts bottom-up BGR rows to top-down RGBA', () => {
  const bmp = makeBmp24(2, 2, [
    [[255, 0, 0], [0, 255, 0]], // bottom row
    [[0, 0, 255], [255, 255, 255]], // top row
  ]);
  const bitmap = decodeBmp(bmp);
  assert.equal(bitmap.width, 2);
  assert.equal(bitmap.height, 2);
  assert.deepEqual([...bitmap.data], [
    0, 0, 255, 255, 255, 255, 255, 255,
    255, 0, 0, 255, 0, 255, 0, 255,
  ]);
});

test('decodeBmp rejects invalid headers and compressed data', () => {
  assert.throws(() => decodeBmp(Buffer.alloc(60)));
  const compressed = makeBmp24(2, 2, [[[0, 0, 0], [0, 0, 0]], [[0, 0, 0], [0, 0, 0]]]);
  compressed.writeUInt32LE(1, 30);
  assert.throws(() => decodeBmp(compressed), /压缩/);
});
