import fs from "fs";
import path from "path";
import zlib from "zlib";

/**
 * Pure zero-dependency PNG + Windows ICO generator for Kasvyn branding icons.
 * Generates crisp anti-aliased violet rounded-square icons with white geometric "K" and mint dot.
 */

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  const t =
    abLenSq > 0 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq)) : 0;
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function renderKasvynPng(size: number): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);

  const cornerR = size * 0.22;
  const violet: [number, number, number] = [0x65, 0x58, 0xd3];
  const white: [number, number, number] = [0xff, 0xff, 0xff];
  const mint: [number, number, number] = [0x86, 0xef, 0xac];

  const strokeHalf = 0.062;
  const aa = 1.2 / size;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter byte
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;

      // Signed distance to rounded square [0, size] x [0, size]
      const dx = Math.max(cornerR - px, 0, px - (size - cornerR));
      const dy = Math.max(cornerR - py, 0, py - (size - cornerR));
      const dist = Math.hypot(dx, dy) - cornerR;

      const alpha = Math.max(0, Math.min(1, 0.5 - dist));
      const off = rowStart + 1 + x * 4;

      if (alpha <= 0) {
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = 0;
        continue;
      }

      const nx = px / size;
      const ny = py / size;

      let r = violet[0];
      let g = violet[1];
      let b = violet[2];

      // Geometric "K" letter mark (vertical stem + upper & lower diagonals)
      const dStem = distToSegment(nx, ny, 0.34, 0.27, 0.34, 0.73) - strokeHalf;
      const dUpper = distToSegment(nx, ny, 0.37, 0.52, 0.67, 0.27) - strokeHalf * 0.92;
      const dLower = distToSegment(nx, ny, 0.44, 0.47, 0.69, 0.73) - strokeHalf * 0.95;
      const dK = Math.min(dStem, dUpper, dLower);

      if (dK < aa) {
        const t = Math.max(0, Math.min(1, (aa - dK) / (2 * aa)));
        r = Math.round(r * (1 - t) + white[0] * t);
        g = Math.round(g * (1 - t) + white[1] * t);
        b = Math.round(b * (1 - t) + white[2] * t);
      }

      // Crisp mint accent dot at upper right tip
      const dotDist = Math.hypot(nx - 0.71, ny - 0.27) - 0.052;
      if (dotDist < aa) {
        const t = Math.max(0, Math.min(1, (aa - dotDist) / (2 * aa)));
        r = Math.round(r * (1 - t) + mint[0] * t);
        g = Math.round(g * (1 - t) + mint[1] * t);
        b = Math.round(b * (1 - t) + mint[2] * t);
      }

      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = Math.round(alpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function packIcoFromPngs(entries: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries: Buffer[] = [];
  let offset = 6 + entries.length * 16;

  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = entry.size >= 256 ? 0 : entry.size;
    dir[1] = entry.size >= 256 ? 0 : entry.size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(entry.png.length, 8);
    dir.writeUInt32LE(offset, 12);
    offset += entry.png.length;
    dirEntries.push(dir);
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

function writeBin(relPath: string, data: Buffer) {
  const full = path.join(process.cwd(), relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  console.log(`Generated ${relPath} (${data.length} bytes)`);
}

function main() {
  const png16 = renderKasvynPng(16);
  const png32 = renderKasvynPng(32);
  const png48 = renderKasvynPng(48);
  const png192 = renderKasvynPng(192);
  const png256 = renderKasvynPng(256);
  const png512 = renderKasvynPng(512);

  writeBin("public/icons/icon-192.png", png192);
  writeBin("public/icons/icon-512.png", png512);
  writeBin("mobile/assets/icon.png", png512);

  const ico = packIcoFromPngs([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
    { size: 48, png: png48 },
    { size: 256, png: png256 },
  ]);
  writeBin("desktop/assets/icon.ico", ico);
  writeBin("public/favicon.ico", ico);
}

main();
