#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Placeholder Icon Generator
// ═══════════════════════════════════════════════════════════════════════
// Generates a 1024x1024 PNG icon programmatically using only Node.js
// built-in modules (no canvas, no sharp, no ImageMagick required).
//
// Design: dark rounded-rect background (#1a1a2e) with green "QS" circle
//         accent color #4ADE80, subtle gradient feel.
//
// Usage:
//   node scripts/generate-placeholder-icon.cjs [output-path]
//   Default output: build/icon-1024.png
//
// Also generates tray icons:
//   build/trayTemplate.png     (22x22, monochrome black on transparent)
//   build/trayTemplate@2x.png  (44x44, monochrome black on transparent)
// ═══════════════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUTPUT_DIR = path.join(__dirname, '..', 'build');
const OUTPUT_ICON = process.argv[2] || path.join(OUTPUT_DIR, 'icon-1024.png');
const SIZE = 1024;

// ─── PNG Writer ──────────────────────────────────────────────────────

function crc32(buf) {
  let table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c;
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function writePNG(pixels, width, height, outputPath) {
  // PNG signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const ihdrChunk = pngChunk('IHDR', ihdr);

  // Raw pixel data with filter bytes
  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (1 + width * 4);
    rawData[rowOffset] = 0; // no filter
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = rowOffset + 1 + x * 4;
      rawData[dstIdx]     = pixels[srcIdx];     // R
      rawData[dstIdx + 1] = pixels[srcIdx + 1]; // G
      rawData[dstIdx + 2] = pixels[srcIdx + 2]; // B
      rawData[dstIdx + 3] = pixels[srcIdx + 3]; // A
    }
  }

  // IDAT (compressed)
  const compressed = zlib.deflateSync(rawData, { level: 6 });
  const idatChunk = pngChunk('IDAT', compressed);

  // IEND
  const iendChunk = pngChunk('IEND', Buffer.alloc(0));

  const png = Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, png);
  return png.length;
}

// ─── Drawing Helpers ─────────────────────────────────────────────────

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpColor(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
    Math.round(lerp(c1[3], c2[3], t)),
  ];
}

// Signed distance for rounded rectangle
function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const outside = Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2) - r;
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside;
}

// Simple 5x7 bitmap font for "QS" (monochrome)
const FONT_Q = [
  '01110',
  '10001',
  '10001',
  '10101',
  '10010',
  '01101',
  '00000',
];
const FONT_S = [
  '01110',
  '10001',
  '01100',
  '00010',
  '10001',
  '01110',
  '00000',
];

function getGlyph(glyph, gx, gy) {
  if (gy < 0 || gy >= glyph.length || gx < 0 || gx >= glyph[0].length) return 0;
  return glyph[gy][gx] === '1' ? 1 : 0;
}

// ─── Generate App Icon (1024x1024) ───────────────────────────────────

function generateAppIcon(size) {
  console.log('  Generating ' + size + 'x' + size + ' app icon...');
  const pixels = new Uint8Array(size * size * 4);

  const bgDark  = [26, 26, 46, 255];    // #1a1a2e
  const bgLight = [35, 35, 60, 255];    // #23233c
  const accent  = [74, 222, 128, 255];  // #4ADE80
  const accentD = [60, 201, 114, 255];  // #3CC972
  const white   = [255, 255, 255, 255];
  const transp  = [0, 0, 0, 0];

  const cx = size / 2;
  const cy = size / 2;
  const halfSize = size / 2;
  const cornerR = size * 0.22; // macOS-style rounded corners (~22%)

  // Circle center & radius for the accent circle
  const circR = size * 0.32;

  // Font params: "QS" centered inside the circle
  const glyphW = 5;
  const glyphH = 7; // 6 rows + 1 spacing
  const totalGlyphW = glyphW * 2 + 1; // Q + 1px gap + S
  const pixelSize = Math.floor(circR * 1.2 / Math.max(totalGlyphW, glyphH));
  const textW = totalGlyphW * pixelSize;
  const textH = (glyphH - 1) * pixelSize; // -1 for bottom spacing row
  const textX0 = Math.floor(cx - textW / 2);
  const textY0 = Math.floor(cy - textH / 2);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // 1. Background: rounded rect with anti-aliased edge
      const d = sdRoundedRect(x, y, cx, cy, halfSize, halfSize, cornerR);
      if (d > 1.5) {
        // Outside — transparent
        pixels[idx] = 0; pixels[idx+1] = 0; pixels[idx+2] = 0; pixels[idx+3] = 0;
        continue;
      }

      const bgAlpha = 1 - smoothstep(-1.5, 1.5, d);

      // Subtle gradient (top-left lighter)
      const gradT = clamp((x + y) / (size * 2), 0, 1);
      const bg = lerpColor(bgLight, bgDark, gradT);

      // 2. Accent circle (anti-aliased)
      const distToCenter = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const circAlpha = 1 - smoothstep(circR - 2, circR + 2, distToCenter);

      // Inner glow for circle
      const glowAlpha = smoothstep(circR * 0.85, circR * 0.3, distToCenter) * 0.15;

      // 3. Text "QS" (white on accent circle)
      let textAlpha = 0;
      const relX = x - textX0;
      const relY = y - textY0;
      if (relX >= 0 && relX < textW && relY >= 0 && relY < textH) {
        const gpx = Math.floor(relX / pixelSize);
        const gpy = Math.floor(relY / pixelSize);
        // Q glyph
        if (gpx < glyphW) {
          textAlpha = getGlyph(FONT_Q, gpx, gpy);
        }
        // S glyph (offset by glyphW + 1)
        else if (gpx >= glyphW + 1 && gpx < glyphW + 1 + glyphW) {
          textAlpha = getGlyph(FONT_S, gpx - glyphW - 1, gpy);
        }
      }

      // 4. Compositing
      let r, g, b, a;

      // Start with background
      r = bg[0]; g = bg[1]; b = bg[2]; a = bg[3];

      // Apply inner glow
      if (glowAlpha > 0) {
        r = Math.round(lerp(r, accent[0], glowAlpha));
        g = Math.round(lerp(g, accent[1], glowAlpha));
        b = Math.round(lerp(b, accent[2], glowAlpha));
      }

      // Apply circle
      if (circAlpha > 0) {
        const circColor = lerpColor(accent, accentD,
          smoothstep(0, circR, distToCenter));
        r = Math.round(lerp(r, circColor[0], circAlpha));
        g = Math.round(lerp(g, circColor[1], circAlpha));
        b = Math.round(lerp(b, circColor[2], circAlpha));
      }

      // Apply text
      if (textAlpha > 0 && circAlpha > 0.5) {
        r = Math.round(lerp(r, white[0], textAlpha * 0.95));
        g = Math.round(lerp(g, white[1], textAlpha * 0.95));
        b = Math.round(lerp(b, white[2], textAlpha * 0.95));
      }

      // Final alpha (rounded rect edge)
      pixels[idx]     = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = Math.round(a * bgAlpha);
    }
  }

  return pixels;
}

// ─── Generate Tray Icon (monochrome black on transparent) ────────────

function generateTrayIcon(size) {
  console.log('  Generating ' + size + 'x' + size + ' tray icon...');
  const pixels = new Uint8Array(size * size * 4);

  const cx = size / 2;
  const cy = size / 2;

  // Keyboard-like icon: two overlapping rounded rects suggesting layout switch
  // Simple approach: "Q" glyph centered, monochrome
  const glyphW = 5;
  const glyphH = 6;
  const pixelSize = Math.max(1, Math.floor(size * 0.7 / Math.max(glyphW, glyphH)));
  const totalW = glyphW * pixelSize;
  const totalH = glyphH * pixelSize;
  const x0 = Math.floor(cx - totalW / 2);
  const y0 = Math.floor(cy - totalH / 2);

  // Use a simple keyboard icon: two rows suggesting keys
  const TRAY_GLYPH = [
    '11111',
    '10101',
    '11111',
    '01110',
    '01010',
    '01110',
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const relX = x - x0;
      const relY = y - y0;

      let alpha = 0;
      if (relX >= 0 && relX < totalW && relY >= 0 && relY < totalH) {
        const gpx = Math.floor(relX / pixelSize);
        const gpy = Math.floor(relY / pixelSize);
        if (gpx < glyphW && gpy < glyphH) {
          alpha = TRAY_GLYPH[gpy][gpx] === '1' ? 255 : 0;
        }
      }

      // macOS tray template: BLACK color, alpha controls visibility
      // (macOS automatically inverts for dark mode)
      pixels[idx]     = 0;   // R
      pixels[idx + 1] = 0;   // G
      pixels[idx + 2] = 0;   // B
      pixels[idx + 3] = alpha;
    }
  }

  return pixels;
}

// ─── Main ────────────────────────────────────────────────────────────

console.log('');
console.log('QwertySwitcher — Placeholder Icon Generator');
console.log('============================================');
console.log('');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// 1. App icon 1024x1024
const appPixels = generateAppIcon(SIZE);
const appSize = writePNG(appPixels, SIZE, SIZE, OUTPUT_ICON);
console.log('  -> ' + OUTPUT_ICON + ' (' + Math.round(appSize / 1024) + ' KB)');
console.log('');

// 2. Tray icon 22x22
const tray1xPath = path.join(OUTPUT_DIR, 'trayTemplate.png');
const tray1xPixels = generateTrayIcon(22);
const tray1xSize = writePNG(tray1xPixels, 22, 22, tray1xPath);
console.log('  -> ' + tray1xPath + ' (' + tray1xSize + ' bytes)');

// 3. Tray icon 44x44 (@2x Retina)
const tray2xPath = path.join(OUTPUT_DIR, 'trayTemplate@2x.png');
const tray2xPixels = generateTrayIcon(44);
const tray2xSize = writePNG(tray2xPixels, 44, 44, tray2xPath);
console.log('  -> ' + tray2xPath + ' (' + tray2xSize + ' bytes)');

console.log('');
console.log('Done! Generated:');
console.log('  - build/icon-1024.png       (app icon source)');
console.log('  - build/trayTemplate.png    (tray icon 1x)');
console.log('  - build/trayTemplate@2x.png (tray icon 2x Retina)');
console.log('');
console.log('NOTE: These are placeholder icons. Replace build/icon-1024.png');
console.log('      with your real app icon for production builds.');
console.log('');
