export interface RawBitmap {
  width: number;
  height: number;
  data: Buffer; // RGBA, top-down
}

/**
 * Minimal decoder for uncompressed BMP (8/24/32 bpp) used by sharp/libvips builds
 * without BMP input support. Original files are always read-only.
 */
export function decodeBmp(buffer: Buffer): RawBitmap {
  if (buffer.length < 54 || buffer.readUInt16LE(0) !== 0x4d42) {
    throw new Error('不是有效的 BMP 文件');
  }
  const pixelOffset = buffer.readUInt32LE(10);
  const headerSize = buffer.readUInt32LE(14);
  if (headerSize < 40) throw new Error('不支持的 BMP 头版本');
  const width = buffer.readInt32LE(18);
  const rawHeight = buffer.readInt32LE(22);
  const topDown = rawHeight < 0;
  const height = Math.abs(rawHeight);
  const bpp = buffer.readUInt16LE(28);
  const compression = buffer.readUInt32LE(30);

  if (width <= 0 || height <= 0 || width > 20000 || height > 20000) {
    throw new Error('BMP 尺寸超出支持范围');
  }
  if (compression !== 0) throw new Error('不支持压缩的 BMP 编码');
  if (bpp !== 8 && bpp !== 24 && bpp !== 32) throw new Error('不支持的 BMP 位深');

  const rowStride = Math.ceil((width * bpp) / 32) * 4;
  if (pixelOffset + rowStride * height > buffer.length) throw new Error('BMP 像素数据不完整');

  let palette: Buffer | undefined;
  if (bpp === 8) {
    const paletteOffset = 14 + headerSize;
    const paletteEntries = buffer.readUInt32LE(46) || 256;
    if (paletteOffset + paletteEntries * 4 > buffer.length) throw new Error('BMP 调色板不完整');
    palette = buffer.subarray(paletteOffset, paletteOffset + paletteEntries * 4);
  }

  const data = Buffer.allocUnsafe(width * height * 4);
  let hasAlpha = false;
  for (let row = 0; row < height; row += 1) {
    const sourceRow = topDown ? row : height - 1 - row;
    const sourceBase = pixelOffset + sourceRow * rowStride;
    const targetBase = row * width * 4;
    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;
      if (bpp === 24) {
        const p = sourceBase + x * 3;
        b = buffer[p]!;
        g = buffer[p + 1]!;
        r = buffer[p + 2]!;
      } else if (bpp === 32) {
        const p = sourceBase + x * 4;
        b = buffer[p]!;
        g = buffer[p + 1]!;
        r = buffer[p + 2]!;
        a = buffer[p + 3]!;
        if (a !== 0) hasAlpha = true;
      } else {
        const index = buffer[sourceBase + x]! * 4;
        if (palette && index + 2 < palette.length) {
          b = palette[index]!;
          g = palette[index + 1]!;
          r = palette[index + 2]!;
        }
      }
      const target = targetBase + x * 4;
      data[target] = r;
      data[target + 1] = g;
      data[target + 2] = b;
      data[target + 3] = a;
    }
  }

  // 32-bit BMP frequently stores unused zero bytes in the alpha channel.
  if (bpp === 32 && !hasAlpha) {
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
  }

  return { width, height, data };
}
