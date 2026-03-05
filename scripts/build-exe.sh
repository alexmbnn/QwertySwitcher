#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher v2.0.0 — Build Windows EXE (NSIS Installer)
#
# All-in-one: installs deps, generates icon.ico, rebuilds native modules,
# builds Vite frontend, packages into NSIS Setup.exe via electron-builder.
#
# Usage (from Mac — cross-compile):
#   cd /path/to/project
#   bash scripts/build-exe.sh
#
# Usage (from Windows — Git Bash / WSL):
#   cd /path/to/project
#   bash scripts/build-exe.sh
#
# Prerequisites (place in build/ BEFORE running):
#   icon-1024.png   (1024x1024 PNG — app icon)
#
# Cross-compilation from macOS:
#   electron-builder downloads Wine automatically on first run.
#   Native modules (uiohook-napi) use prebuilt binaries — no MSVC needed.
#
# Output:
#   release/QwertySwitcher Setup 2.0.0.exe
# ═══════════════════════════════════════════════════════════════════════

set -e

BOLD='\033[1m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo -e "${BOLD}${BLUE}╔═══════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${BLUE}║  QwertySwitcher v2.0.0 — Build EXE       ║${NC}"
echo -e "${BOLD}${BLUE}╚═══════════════════════════════════════════╝${NC}"
echo ""

# ─── Detect host OS ──────────────────────────────────────────────────

HOST_OS="unknown"
if [[ "$OSTYPE" == "darwin"* ]]; then
    HOST_OS="mac"
    echo -e "Host: ${GREEN}macOS (cross-compiling for Windows)${NC}"
    echo -e "${YELLOW}  Wine will be downloaded automatically if needed${NC}"
elif [[ "$OSTYPE" == "msys" || "$OSTYPE" == "cygwin" || "$OSTYPE" == "win32" ]]; then
    HOST_OS="win"
    echo -e "Host: ${GREEN}Windows (native build)${NC}"
else
    HOST_OS="linux"
    echo -e "Host: ${GREEN}Linux (cross-compiling for Windows)${NC}"
    echo -e "${YELLOW}  Wine must be installed: sudo apt install wine64${NC}"
fi
echo ""

# ─── System checks ───────────────────────────────────────────────────

echo -e "${BOLD}[0/6] System checks${NC}"

command -v node >/dev/null 2>&1 || { echo -e "${RED}  Node.js not found${NC}"; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo -e "${RED}  npm not found${NC}"; exit 1; }

NODE_MAJOR=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_MAJOR" -lt 18 ]; then
    echo -e "${RED}  Node.js 18+ required (found $(node -v))${NC}"
    exit 1
fi
echo -e "  ${GREEN}OK${NC} Node $(node -v) | npm $(npm -v)"

# Check required files
ERRORS=0

if [ ! -f "electron/main.cjs" ]; then
    echo -e "${RED}  Missing: electron/main.cjs${NC}"
    ERRORS=$((ERRORS + 1))
fi

if [ ! -f "electron/preload.cjs" ]; then
    echo -e "${RED}  Missing: electron/preload.cjs${NC}"
    ERRORS=$((ERRORS + 1))
fi

if [ ! -f "electron-builder.yml" ]; then
    echo -e "${RED}  Missing: electron-builder.yml${NC}"
    ERRORS=$((ERRORS + 1))
fi

if [ $ERRORS -gt 0 ]; then
    echo ""
    echo -e "${RED}${BOLD}$ERRORS required file(s) missing. Fix and re-run.${NC}"
    exit 1
fi

echo -e "  ${GREEN}OK${NC} All required files present"
echo ""

# ─── Step 1: Generate icon.ico ───────────────────────────────────────

echo -e "${BOLD}[1/6] Generating icon.ico...${NC}"

if [ -f "build/icon.ico" ]; then
    echo "  icon.ico already exists — skipping"
else
    # Generate placeholder if icon-1024.png is missing
    if [ ! -f "build/icon-1024.png" ]; then
        echo -e "${YELLOW}  Missing: build/icon-1024.png — generating placeholder...${NC}"
        node scripts/generate-placeholder-icon.cjs
    fi

    # Create ICO from PNG using pure Node.js
    # ICO format = header + directory entry + embedded PNG
    node -e "
const fs = require('fs');
const { execSync } = require('child_process');
const zlib = require('zlib');

// ─── Minimal PNG writer (same as placeholder generator) ──────────
function crc32(buf) {
  let t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  let r = -1;
  for (let i = 0; i < buf.length; i++) r = t[(r ^ buf[i]) & 0xFF] ^ (r >>> 8);
  return (r ^ -1) >>> 0;
}

function chunk(ty, d) {
  const t = Buffer.from(ty, 'ascii');
  const l = Buffer.alloc(4); l.writeUInt32BE(d.length, 0);
  const ci = Buffer.concat([t, d]);
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(ci), 0);
  return Buffer.concat([l, t, d, cb]);
}

function resizePNG(srcPixels, srcW, dstW) {
  // Nearest-neighbor downscale
  const dst = new Uint8Array(dstW * dstW * 4);
  const ratio = srcW / dstW;
  for (let y = 0; y < dstW; y++) {
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(Math.floor(x * ratio), srcW - 1);
      const sy = Math.min(Math.floor(y * ratio), srcW - 1);
      const si = (sy * srcW + sx) * 4;
      const di = (y * dstW + x) * 4;
      dst[di] = srcPixels[si];
      dst[di+1] = srcPixels[si+1];
      dst[di+2] = srcPixels[si+2];
      dst[di+3] = srcPixels[si+3];
    }
  }
  return dst;
}

function pixelsToPNG(pixels, w) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(w, 0); ih.writeUInt32BE(w, 4);
  ih[8] = 8; ih[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(w * (1 + w * 4));
  for (let y = 0; y < w; y++) {
    const ro = y * (1 + w * 4);
    raw[ro] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * 4;
      const di = ro + 1 + x * 4;
      raw[di] = pixels[si]; raw[di+1] = pixels[si+1];
      raw[di+2] = pixels[si+2]; raw[di+3] = pixels[si+3];
    }
  }
  const comp = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, chunk('IHDR', ih), chunk('IDAT', comp), chunk('IEND', Buffer.alloc(0))]);
}

// ─── Decode source PNG ───────────────────────────────────────────
// Minimal PNG decoder for RGBA PNGs
function decodePNG(buf) {
  // Skip signature (8 bytes)
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idatChunks = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); pos += 4;
    const type = buf.slice(pos, pos + 4).toString('ascii'); pos += 4;
    const data = buf.slice(pos, pos + len); pos += len;
    pos += 4; // CRC

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const compressed = Buffer.concat(idatChunks);
  const raw = zlib.inflateSync(compressed);

  const bpp = colorType === 6 ? 4 : (colorType === 2 ? 3 : 1);
  const pixels = new Uint8Array(width * height * 4);
  const stride = 1 + width * bpp;

  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride];
    for (let x = 0; x < width; x++) {
      const ri = y * stride + 1 + x * bpp;
      const pi = (y * width + x) * 4;

      let r, g, b, a;
      if (bpp >= 3) { r = raw[ri]; g = raw[ri+1]; b = raw[ri+2]; a = bpp === 4 ? raw[ri+3] : 255; }
      else { r = g = b = raw[ri]; a = 255; }

      // Apply PNG filter (basic: None and Sub only for simplicity)
      if (filter === 1 && x > 0) { // Sub
        const prev = (y * width + x - 1) * 4;
        r = (r + pixels[prev]) & 0xFF;
        g = (g + pixels[prev+1]) & 0xFF;
        b = (b + pixels[prev+2]) & 0xFF;
        a = (a + pixels[prev+3]) & 0xFF;
      } else if (filter === 2 && y > 0) { // Up
        const prev = ((y-1) * width + x) * 4;
        r = (r + pixels[prev]) & 0xFF;
        g = (g + pixels[prev+1]) & 0xFF;
        b = (b + pixels[prev+2]) & 0xFF;
        a = (a + pixels[prev+3]) & 0xFF;
      }

      pixels[pi] = r; pixels[pi+1] = g; pixels[pi+2] = b; pixels[pi+3] = a;
    }
  }

  return { width, height, pixels };
}

// ─── Build ICO ───────────────────────────────────────────────────
// ICO contains multiple PNG images at different sizes
// Windows requires at least 256x256, 48x48, 32x32, 16x16

const sizes = [256, 48, 32, 16];
const srcBuf = fs.readFileSync('build/icon-1024.png');

let srcPixels, srcW;
try {
  const decoded = decodePNG(srcBuf);
  srcPixels = decoded.pixels;
  srcW = decoded.width;
} catch (e) {
  // If PNG decode fails, try using sips (macOS) or fall back
  console.log('  PNG decode complex, using simpler approach...');
  // Create ICO with just the original PNG embedded (most tools accept this)
  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0);    // reserved
  icoHeader.writeUInt16LE(1, 2);    // ICO type
  icoHeader.writeUInt16LE(1, 4);    // 1 image

  const entry = Buffer.alloc(16);
  entry[0] = 0;  // width 256 (0 = 256)
  entry[1] = 0;  // height 256 (0 = 256)
  entry[2] = 0;  // palette
  entry[3] = 0;  // reserved
  entry.writeUInt16LE(1, 4);  // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(srcBuf.length, 8); // size
  entry.writeUInt32LE(22, 12); // offset (6 + 16)

  fs.writeFileSync('build/icon.ico', Buffer.concat([icoHeader, entry, srcBuf]));
  console.log('  -> build/icon.ico (single-size fallback, ' + Buffer.concat([icoHeader, entry, srcBuf]).length + ' bytes)');
  process.exit(0);
}

// Generate PNGs for each size
const pngBuffers = sizes.map(sz => {
  const resized = sz === srcW ? srcPixels : resizePNG(srcPixels, srcW, sz);
  return pixelsToPNG(resized, sz);
});

// ICO header
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);          // reserved
icoHeader.writeUInt16LE(1, 2);          // type: ICO
icoHeader.writeUInt16LE(sizes.length, 4); // image count

// Directory entries (16 bytes each)
let dataOffset = 6 + sizes.length * 16;
const entries = [];
for (let i = 0; i < sizes.length; i++) {
  const entry = Buffer.alloc(16);
  entry[0] = sizes[i] >= 256 ? 0 : sizes[i]; // width (0 = 256)
  entry[1] = sizes[i] >= 256 ? 0 : sizes[i]; // height
  entry[2] = 0;   // palette
  entry[3] = 0;   // reserved
  entry.writeUInt16LE(1, 4);   // color planes
  entry.writeUInt16LE(32, 6);  // bits per pixel
  entry.writeUInt32LE(pngBuffers[i].length, 8);  // data size
  entry.writeUInt32LE(dataOffset, 12);            // data offset
  entries.push(entry);
  dataOffset += pngBuffers[i].length;
}

const ico = Buffer.concat([icoHeader, ...entries, ...pngBuffers]);
fs.writeFileSync('build/icon.ico', ico);
console.log('  -> build/icon.ico (' + sizes.join(', ') + 'px, ' + ico.length + ' bytes)');
"

    if [ ! -f "build/icon.ico" ]; then
        echo -e "${RED}  Failed to create icon.ico${NC}"
        exit 1
    fi
    echo -e "  ${GREEN}OK${NC} build/icon.ico created"
fi

# ─── Step 2: Prepare package.json ─────────────────────────────────────

echo ""
echo -e "${BOLD}[2/6] Preparing package.json for Electron...${NC}"

node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

pkg.name = 'qwerty-switcher';
pkg.version = '2.0.0';
pkg.description = 'Intelligent keyboard layout switcher RU/EN';
pkg.author = 'QwertySwitcher';
pkg.main = 'electron/main.cjs';

pkg.scripts = pkg.scripts || {};
pkg.scripts.dev = 'vite';
pkg.scripts.build = 'vite build';
pkg.scripts['electron:dev'] = 'vite build && electron .';

if (pkg.peerDependencies) {
  pkg.dependencies = pkg.dependencies || {};
  if (pkg.peerDependencies.react)        pkg.dependencies.react = pkg.peerDependencies.react;
  if (pkg.peerDependencies['react-dom']) pkg.dependencies['react-dom'] = pkg.peerDependencies['react-dom'];
  delete pkg.peerDependencies;
}
delete pkg.peerDependenciesMeta;
delete pkg.pnpm;
delete pkg.private;

fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log('  OK package.json updated');
"

# ─── Step 3: Install dependencies ────────────────────────────────────

echo ""
echo -e "${BOLD}[3/6] Installing dependencies...${NC}"
npm install

echo ""
echo "  Installing electron, electron-builder, @electron/rebuild..."
npm install --save-dev electron electron-builder @electron/rebuild

echo ""
echo "  Installing uiohook-napi (native keyboard hook)..."
npm install uiohook-napi

echo -e "  ${GREEN}OK${NC} All dependencies installed"

# ─── Step 4: Rebuild native modules ──────────────────────────────────

echo ""
echo -e "${BOLD}[4/6] Rebuilding native modules for Electron...${NC}"

ELECTRON_VERSION=$(node -e "console.log(require('electron/package.json').version)")
echo "  Electron v${ELECTRON_VERSION}"

npx @electron/rebuild -f -w uiohook-napi
echo -e "  ${GREEN}OK${NC} Native modules rebuilt"

# ─── Step 5: Vite build ─────────────────────────────────────────────

echo ""
echo -e "${BOLD}[5/6] Building frontend (Vite)...${NC}"
npx vite build --base ./

if [ ! -f "dist/index.html" ]; then
    echo -e "${RED}  dist/index.html not created. Check Vite errors above.${NC}"
    exit 1
fi
echo -e "  ${GREEN}OK${NC} dist/ built"

# ─── Step 6: electron-builder -> EXE ─────────────────────────────────

echo ""
echo -e "${BOLD}[6/6] Packaging EXE (Windows x64, NSIS)...${NC}"
echo ""

# Удалить предыдущую сборку
rm -rf release/

START_TIME=$(date +%s)

# --win --x64: Windows 64-bit NSIS installer
# CSC_IDENTITY_AUTO_DISCOVERY=false: не искать macOS-сертификаты
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --win --x64 --config electron-builder.yml --publish never

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

# ─── Result ───────────────────────────────────────────────────────────

echo ""
echo "═══════════════════════════════════════════════════"

EXE=$(find release -name "*.exe" -type f 2>/dev/null | head -1)
if [ -z "$EXE" ]; then
    echo -e "${RED}${BOLD}  EXE NOT FOUND in release/${NC}"
    echo ""
    echo "  Files in release/:"
    ls -la release/ 2>/dev/null || echo "    (directory empty or missing)"
    echo ""
    echo "  Check electron-builder output above for errors."
    if [ "$HOST_OS" = "mac" ] || [ "$HOST_OS" = "linux" ]; then
        echo ""
        echo -e "  ${YELLOW}Cross-compilation note:${NC}"
        echo "    If Wine errors occurred, install Wine first:"
        if [ "$HOST_OS" = "mac" ]; then
            echo "      brew install --cask wine-stable"
        else
            echo "      sudo apt install wine64"
        fi
    fi
else
    SIZE=$(du -h "$EXE" | awk '{print $1}')
    echo -e "${GREEN}${BOLD}  BUILD SUCCESSFUL${NC} (${DURATION}s)"
    echo ""
    echo -e "  EXE: ${GREEN}${EXE}${NC} (${SIZE})"
    echo ""
    echo "  To install on Windows:"
    echo "    Double-click the .exe file"
    echo ""
    echo "  The app will be installed to:"
    echo "    C:\\Users\\<User>\\AppData\\Local\\QwertySwitcher"
fi

echo "═══════════════════════════════════════════════════"
echo ""
