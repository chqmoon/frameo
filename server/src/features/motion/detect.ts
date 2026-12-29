import { open, type FileHandle } from 'node:fs/promises';

export interface EmbeddedMotion {
  start: number;
  length: number;
}

const CHUNK_SIZE = 1024 * 1024;
const MAX_TAIL_BYTES = 32 * 1024 * 1024;
const VALID_BRANDS = new Set([
  'isom', 'iso2', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'qt  ',
  'M4V ', 'M4A ', '3gp4', '3gp5', 'msnv', 'dash',
]);

async function readExact(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await file.read(buffer, offset, length - offset, position + offset);
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  return buffer.subarray(0, offset);
}

async function isValidFtyp(file: FileHandle, boxStart: number, fileSize: number): Promise<boolean> {
  const header = await readExact(file, boxStart, 16);
  if (header.length < 16) return false;
  const size = header.readUInt32BE(0);
  if (size < 16 || size > 4096 || boxStart + size > fileSize) return false;
  if (header.toString('latin1', 4, 8) !== 'ftyp') return false;
  const major = header.toString('latin1', 8, 12);
  if (VALID_BRANDS.has(major)) return true;
  const compatible = await readExact(file, boxStart + 16, Math.min(size - 16, 64));
  for (let offset = 0; offset + 4 <= compatible.length; offset += 4) {
    if (VALID_BRANDS.has(compatible.toString('latin1', offset, offset + 4))) return true;
  }
  return false;
}

async function boxChainEnd(file: FileHandle, start: number, fileSize: number): Promise<number | null> {
  let position = start;
  let sawFtyp = false;
  let sawMoov = false;
  let sawMdat = false;
  while (position + 8 <= fileSize) {
    const header = await readExact(file, position, 8);
    if (header.length < 8) break;
    let size = header.readUInt32BE(0);
    let headerSize = 8;
    const type = header.toString('latin1', 4, 8);
    if (size === 1) {
      const extended = await readExact(file, position + 8, 8);
      if (extended.length < 8) break;
      size = Number(extended.readBigUInt64BE(0));
      headerSize = 16;
    } else if (size === 0) {
      size = fileSize - position;
    }
    if (size < headerSize || position + size > fileSize) break;
    if (type === 'ftyp') sawFtyp = true;
    if (type === 'moov') sawMoov = true;
    if (type === 'mdat') sawMdat = true;
    position += size;
  }
  return sawFtyp && sawMoov && sawMdat ? position : null;
}

/**
 * Locates a complete ISO-BMFF video appended after a JPEG/HEIF still.
 * Searches backwards from EOF so embedded EXIF thumbnails cannot be mistaken for a trailer.
 */
export async function detectEmbeddedMotion(filePath: string, fileSize: number): Promise<EmbeddedMotion | null> {
  if (fileSize < 4096) return null;
  const file = await open(filePath, 'r');
  try {
    const maxTail = Math.min(fileSize, MAX_TAIL_BYTES);
    let scanned = 0;
    let previous: Buffer = Buffer.alloc(0);
    while (scanned < maxTail) {
      const length = Math.min(CHUNK_SIZE, maxTail - scanned);
      const chunk = await readExact(file, fileSize - scanned - length, length);
      if (chunk.length < length) break;
      const combined = Buffer.concat([chunk, previous]);
      const base = fileSize - scanned - length;
      for (let index = combined.length - 4; index >= 3; index -= 1) {
        if (combined[index] !== 0x66 || combined[index + 1] !== 0x74
          || combined[index + 2] !== 0x79 || combined[index + 3] !== 0x70) continue;
        const boxStart = base + index - 4;
        if (boxStart < 0) continue;
        if (!await isValidFtyp(file, boxStart, fileSize)) continue;
        const end = await boxChainEnd(file, boxStart, fileSize);
        if (end !== null && end - boxStart >= 4096) {
          return { start: boxStart, length: end - boxStart };
        }
      }
      previous = chunk;
      scanned += length;
    }
    return null;
  } finally {
    await file.close();
  }
}
