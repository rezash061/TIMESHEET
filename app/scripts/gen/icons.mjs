// Generates PWA PNG icons (standard + maskable) without external dependencies.
import fs from "node:fs";
import zlib from "node:zlib";
function png(size, draw) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = draw(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const GREEN = [17, 86, 63, 255],
  LEAF = [210, 237, 183, 255],
  CLEAR = [0, 0, 0, 0];
function tree(scale) {
  return (x, y) => {
    // leaf: ellipse-like teardrop centred, scaled for safe zone
    const cx = 0.5,
      cy = 0.47;
    const dx = (x - cx) / (0.2 * scale),
      dy = (y - cy) / (0.3 * scale);
    const inLeaf = dx * dx + dy * dy < 1 && !(Math.abs(x - cx) < 0.012 * scale && y > cy - 0.18 * scale);
    const trunk = Math.abs(x - cx) < 0.018 * scale && y > cy + 0.24 * scale && y < cy + 0.36 * scale;
    return inLeaf || trunk ? LEAF : null;
  };
}
function rounded(size, radius, inner) {
  return (x, y) => {
    const r = radius,
      px = Math.min(x, 1 - x),
      py = Math.min(y, 1 - y);
    const outside = px < r && py < r && (r - px) ** 2 + (r - py) ** 2 > r * r;
    if (outside) return CLEAR;
    return inner(x, y) ?? GREEN;
  };
}
fs.mkdirSync("public/icons", { recursive: true });
for (const s of [192, 512]) {
  fs.writeFileSync(`public/icons/icon-${s}.png`, png(s, rounded(s, 0.22, tree(1))));
  fs.writeFileSync(
    `public/icons/maskable-${s}.png`,
    png(s, (x, y) => tree(0.7)(x, y) ?? GREEN),
  );
}
fs.writeFileSync(
  "public/icons/apple-touch-icon.png",
  png(180, (x, y) => tree(0.85)(x, y) ?? GREEN),
);
console.log("icons written");
