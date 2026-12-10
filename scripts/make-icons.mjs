// Generates PNG app icons (no image libraries needed). Run: node scripts/make-icons.mjs
import zlib from "zlib";
import fs from "fs";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };

// lightning bolt polygon in 0..1 coordinates
const bolt = [[0.56, 0.12], [0.26, 0.55], [0.46, 0.55], [0.40, 0.88], [0.74, 0.43], [0.54, 0.43], [0.62, 0.12]];
const inside = (x, y) => { let r = false; for (let i = 0, j = bolt.length - 1; i < bolt.length; j = i++) { const [xi, yi] = bolt[i], [xj, yj] = bolt[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r; } return r; };

function png(size, maskable) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const scale = maskable ? 0.7 : 1; // keep the glyph inside the safe zone for maskable icons
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const u = (x / size - 0.5) / scale + 0.5, v = (y / size - 0.5) / scale + 0.5;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const [r, g, b] = inside(u, v) ? [250, 204, 21] : [15, 23, 42];
      raw.set([r, g, b, 255], o);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

fs.writeFileSync("public/icon-192.png", png(192, false));
fs.writeFileSync("public/icon-512.png", png(512, false));
fs.writeFileSync("public/icon-maskable-512.png", png(512, true));
fs.writeFileSync("public/apple-touch-icon.png", png(180, true));
console.log("icons written");
