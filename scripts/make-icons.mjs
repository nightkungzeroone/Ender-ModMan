// Generates crisp anti-aliased Obsidian + Ember "Ender ModMan" (Forged E + diamond spark) PNG & ICO icons.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT = path.resolve(import.meta.dirname, "../src-tauri/icons");
fs.mkdirSync(OUT, { recursive: true });

// CRC32 table for PNG
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp(v, a = 0, b = 1) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Exact signed distance to a simple polygon (negative inside, positive outside). */
function sdPoly(px, py, pts) {
  let d = Infinity;
  let s = 1;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const ex = xj - xi;
    const ey = yj - yi;
    const wx = px - xi;
    const wy = py - yi;
    const h = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    const bx = wx - ex * h;
    const by = wy - ey * h;
    const distSq = bx * bx + by * by;
    if (distSq < d) d = distSq;
    const c1 = py >= yi;
    const c2 = py < yj;
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

// Map 32x32 SVG coordinates (matching src/components/BrandMark.tsx) into [-1, 1] scaled inside badge
const SCALE = 0.84;
const pt = (x, y) => [((x - 16) / 16) * SCALE, ((y - 16) / 16) * SCALE];

const POLY_SPINE = [pt(7.5, 6.5), pt(12.3, 6.5), pt(12.3, 25.5), pt(7.5, 25.5)];
const POLY_TOP = [pt(7.5, 6.5), pt(24.5, 6.5), pt(21.8, 11.1), pt(7.5, 11.1)];
const POLY_BOT = [pt(7.5, 20.9), pt(21.8, 20.9), pt(24.5, 25.5), pt(7.5, 25.5)];
const POLY_MID = [pt(7.5, 13.8), pt(15.6, 13.8), pt(17.5, 16.0), pt(15.6, 18.2), pt(7.5, 18.2)];
const POLY_SPARK = [pt(22.6, 12.6), pt(25.6, 16.0), pt(22.6, 19.4), pt(19.6, 16.0)];
const [SPARK_X, SPARK_Y] = pt(22.6, 16.0);

function sdForgedE(u, v) {
  return Math.min(
    sdPoly(u, v, POLY_SPINE),
    sdPoly(u, v, POLY_TOP),
    sdPoly(u, v, POLY_BOT),
    sdPoly(u, v, POLY_MID)
  ) - 0.012; // subtle micro-chamfer for crisp metallic edges
}

function sdSpark(u, v) {
  return sdPoly(u, v, POLY_SPARK) - 0.008;
}

function sample(u, v) {
  // u, v in [-1, 1]
  const dBox = sdRoundedBox(u, v, 0.88, 0.88, 0.24);
  const alpha = 1 - smoothstep(-0.008, 0.008, dBox);
  if (alpha <= 0) return [0, 0, 0, 0];

  // Obsidian vertical gradient background
  const grad = clamp((v + 1) * 0.5);
  let r = lerp(24, 9, grad);
  let g = lerp(28, 11, grad);
  let b = lerp(39, 16, grad);

  // Subtle ember radial glow from upper-left & warm spark bloom on right
  const topGlow = Math.pow(clamp(1 - Math.hypot(u + 0.15, v + 0.42) * 0.85), 2.3) * 0.34;
  r = lerp(r, 240, topGlow);
  g = lerp(g, 146, topGlow);
  b = lerp(b, 46, topGlow);

  const sparkGlow = Math.pow(clamp(1 - Math.hypot(u - SPARK_X, v - SPARK_Y) * 1.45), 2.2) * 0.42;
  r = lerp(r, 255, sparkGlow);
  g = lerp(g, 178, sparkGlow);
  b = lerp(b, 64, sparkGlow);

  // Crisp ember rim bevel
  const rim = 1 - smoothstep(0.0, 0.052, Math.abs(dBox + 0.032));
  const rimTint = clamp(1 - (v + 0.55) * 0.68);
  r = lerp(r, lerp(92, 247, rimTint), rim * 0.88);
  g = lerp(g, lerp(60, 190, rimTint), rim * 0.88);
  b = lerp(b, lerp(28, 101, rimTint), rim * 0.88);

  // Soft drop shadow behind glyph + spark
  const dSh = Math.min(sdForgedE(u, v - 0.055), sdSpark(u, v - 0.055));
  const shadow = (1 - smoothstep(-0.02, 0.14, dSh)) * 0.62;
  r *= 1 - shadow;
  g *= 1 - shadow;
  b *= 1 - shadow;

  // Forged E body: warm gold-to-ember metallic gradient + crisp top sheen
  const dE = sdForgedE(u, v);
  const eMask = 1 - smoothstep(-0.008, 0.008, dE);
  if (eMask > 0) {
    const gt = clamp((v + 0.52) / 1.04);
    let gr = lerp(255, 217, gt);
    let gg = lerp(218, 126, gt);
    let gb = lerp(132, 28, gt);
    // Subtle bevel highlight near top-left edge
    const innerHi = clamp(1 - Math.abs(dE + 0.022) / 0.035) * clamp(0.65 - v * 0.7) * 0.22;
    gr = lerp(gr, 255, innerHi);
    gg = lerp(gg, 244, innerHi);
    gb = lerp(gb, 214, innerHi);
    r = lerp(r, gr, eMask);
    g = lerp(g, gg, eMask);
    b = lerp(b, gb, eMask);
  }

  // Ember diamond spark: bright glowing pale-gold core
  const dS = sdSpark(u, v);
  const sMask = 1 - smoothstep(-0.008, 0.008, dS);
  if (sMask > 0) {
    const st = clamp((v - (SPARK_Y - 0.18)) / 0.36);
    const sr = lerp(255, 245, st);
    const sg = lerp(244, 174, st);
    const sb = lerp(204, 62, st);
    r = lerp(r, sr, sMask);
    g = lerp(g, sg, sMask);
    b = lerp(b, sb, sMask);
  }

  return [
    Math.round(clamp(r, 0, 255)),
    Math.round(clamp(g, 0, 255)),
    Math.round(clamp(b, 0, 255)),
    Math.round(alpha * 255),
  ];
}

function render(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = size <= 64 ? 4 : 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const v = ((y + (sy + 0.5) / ss) / size) * 2 - 1;
          const [r, g, b, a] = sample(u, v);
          sr += r; sg += g; sb += b; sa += a;
        }
      }
      const n = ss * ss;
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(sr / n);
      rgba[idx + 1] = Math.round(sg / n);
      rgba[idx + 2] = Math.round(sb / n);
      rgba[idx + 3] = Math.round(sa / n);
    }
  }
  return encodePng(size, size, rgba);
}

const p16 = render(16);
const p32 = render(32);
const p48 = render(48);
const p128 = render(128);
const p256 = render(256);

fs.writeFileSync(path.join(OUT, "32x32.png"), p32);
fs.writeFileSync(path.join(OUT, "128x128.png"), p128);
fs.writeFileSync(path.join(OUT, "128x128@2x.png"), p256);
fs.writeFileSync(path.join(OUT, "icon.png"), p256);

// Pack PNG-encoded ICO (16, 32, 48, 256)
const imgs = [
  { s: 16, b: p16 },
  { s: 32, b: p32 },
  { s: 48, b: p48 },
  { s: 256, b: p256 },
];
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(imgs.length, 4);
const entries = [];
let offset = 6 + imgs.length * 16;
for (const { s, b } of imgs) {
  const e = Buffer.alloc(16);
  e[0] = s === 256 ? 0 : s;
  e[1] = s === 256 ? 0 : s;
  e[2] = 0;
  e[3] = 0;
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(b.length, 8);
  e.writeUInt32LE(offset, 12);
  entries.push(e);
  offset += b.length;
}
fs.writeFileSync(path.join(OUT, "icon.ico"), Buffer.concat([header, ...entries, ...imgs.map((i) => i.b)]));
console.log("Generated Ender ModMan icons in", OUT);
