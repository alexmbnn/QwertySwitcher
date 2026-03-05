#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher v2.0.0 — Full Build Script (macOS DMG)
#
# All-in-one: installs deps, generates icons, builds Vite frontend,
# packages into DMG via electron-builder + ad-hoc code signing.
#
# Usage:
#   cd /path/to/QwertySwitcher
#   bash scripts/setup-electron.sh            # auto-detect arch
#   bash scripts/setup-electron.sh --arm64    # Apple Silicon (M1/M2/M3/M4)
#   bash scripts/setup-electron.sh --x64     # Intel
#
# Prerequisites (place in build/ BEFORE running):
#   icon-1024.png  — 1024x1024 PNG (app icon)
#   tray-icon.png  — 22x22 monochrome black PNG (tray) — ОПЦИОНАЛЬНО
#                    (если нет — генерируется автоматически)
# ═══════════════════════════════════════════════════════════════════════

set -e

BOLD='\033[1m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo -e "${BOLD}${BLUE}╔════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${BLUE}║  QwertySwitcher v2.0.0 — Build DMG        ║${NC}"
echo -e "${BOLD}${BLUE}╚════════════════════════════════════════════╝${NC}"
echo ""

# ─── Architecture ─────────────────────────────────────────────────────

ARCH_FLAG=""
ARCH_LABEL=""

case "$1" in
    --arm64)
        ARCH_FLAG="--arm64"
        ARCH_LABEL="Apple Silicon (arm64 / M1·M2·M3·M4)"
        ;;
    --x64)
        ARCH_FLAG="--x64"
        ARCH_LABEL="Intel (x64)"
        ;;
    *)
        # Auto-detect
        if [[ "$(uname -m)" == "arm64" ]]; then
            ARCH_FLAG="--arm64"
            ARCH_LABEL="Apple Silicon (arm64, auto-detected)"
        else
            ARCH_FLAG="--x64"
            ARCH_LABEL="Intel (x64, auto-detected)"
        fi
        ;;
esac

echo -e "  Target: ${GREEN}${ARCH_LABEL}${NC}"
echo ""

# ─── [0/6] System checks ─────────────────────────────────────────────

echo -e "${BOLD}[0/6] System checks...${NC}"

# macOS only
if [[ "$OSTYPE" != "darwin"* ]]; then
    echo -e "${RED}  This script is for macOS only. Exiting.${NC}"
    exit 1
fi

# Node.js
command -v node >/dev/null 2>&1 || {
    echo -e "${RED}  Node.js not found. Install from https://nodejs.org${NC}"
    exit 1
}
NODE_MAJOR=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_MAJOR" -lt 18 ]; then
    echo -e "${RED}  Node.js 18+ required (found $(node -v)). Update Node.js.${NC}"
    exit 1
fi

# Xcode CLT (нужен для codesign и нативных модулей)
if ! xcode-select -p &>/dev/null; then
    echo -e "${RED}  Xcode Command Line Tools not found.${NC}"
    echo -e "  Run: ${BLUE}xcode-select --install${NC}"
    exit 1
fi

# Менеджер пакетов: предпочитаем pnpm
if command -v pnpm &>/dev/null; then
    PKG="pnpm"
    PKG_ADD="pnpm add"
    PKG_ADD_DEV="pnpm add -D"
    PKG_EXEC="pnpm exec"
else
    PKG="npm"
    PKG_ADD="npm install --save"
    PKG_ADD_DEV="npm install --save-dev"
    PKG_EXEC="npx"
fi

echo -e "  ${GREEN}OK${NC} Node $(node -v) | Package manager: ${PKG}"

# im-select (runtime, не build-time)
if ! command -v im-select &>/dev/null; then
    echo -e "${YELLOW}  Note: im-select not found (нужен в runtime для переключения раскладки)${NC}"
    echo -e "  Install: ${BLUE}brew tap daipeihust/tap && brew install im-select${NC}"
fi

echo ""

# ─── [1/6] Check & generate icons ───────────────────────────────────

echo -e "${BOLD}[1/6] Icons...${NC}"

# icon-1024.png → icon.icns
if [ -f "build/icon.icns" ]; then
    echo -e "  ${GREEN}OK${NC} build/icon.icns already exists — skipping"
elif [ -f "build/icon-1024.png" ]; then
    echo "  Generating build/icon.icns from icon-1024.png..."
    ICONSET="build/icon.iconset"
    mkdir -p "$ICONSET"

    sips -z 16   16   "build/icon-1024.png" --out "$ICONSET/icon_16x16.png"      >/dev/null
    sips -z 32   32   "build/icon-1024.png" --out "$ICONSET/icon_16x16@2x.png"   >/dev/null
    sips -z 32   32   "build/icon-1024.png" --out "$ICONSET/icon_32x32.png"      >/dev/null
    sips -z 64   64   "build/icon-1024.png" --out "$ICONSET/icon_32x32@2x.png"   >/dev/null
    sips -z 128  128  "build/icon-1024.png" --out "$ICONSET/icon_128x128.png"    >/dev/null
    sips -z 256  256  "build/icon-1024.png" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
    sips -z 256  256  "build/icon-1024.png" --out "$ICONSET/icon_256x256.png"    >/dev/null
    sips -z 512  512  "build/icon-1024.png" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
    sips -z 512  512  "build/icon-1024.png" --out "$ICONSET/icon_512x512.png"    >/dev/null
    cp "build/icon-1024.png" "$ICONSET/icon_512x512@2x.png"

    iconutil -c icns "$ICONSET" -o "build/icon.icns"
    rm -rf "$ICONSET"

    [ -f "build/icon.icns" ] \
        && echo -e "  ${GREEN}OK${NC} build/icon.icns created" \
        || { echo -e "${RED}  Failed to create icon.icns${NC}"; exit 1; }
else
    echo -e "${YELLOW}  build/icon-1024.png not found — generating placeholder...${NC}"
    node scripts/generate-placeholder-icon.cjs
    if [ ! -f "build/icon-1024.png" ]; then
        echo -e "${RED}  Cannot generate placeholder. Place build/icon-1024.png and retry.${NC}"
        exit 1
    fi
    # Рекурсивно запустить генерацию .icns теперь, когда png есть
    ICONSET="build/icon.iconset"
    mkdir -p "$ICONSET"
    sips -z 16  16  "build/icon-1024.png" --out "$ICONSET/icon_16x16.png"      >/dev/null
    sips -z 32  32  "build/icon-1024.png" --out "$ICONSET/icon_16x16@2x.png"   >/dev/null
    sips -z 32  32  "build/icon-1024.png" --out "$ICONSET/icon_32x32.png"      >/dev/null
    sips -z 64  64  "build/icon-1024.png" --out "$ICONSET/icon_32x32@2x.png"   >/dev/null
    sips -z 128 128 "build/icon-1024.png" --out "$ICONSET/icon_128x128.png"    >/dev/null
    sips -z 256 256 "build/icon-1024.png" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
    sips -z 256 256 "build/icon-1024.png" --out "$ICONSET/icon_256x256.png"    >/dev/null
    sips -z 512 512 "build/icon-1024.png" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
    sips -z 512 512 "build/icon-1024.png" --out "$ICONSET/icon_512x512.png"    >/dev/null
    cp "build/icon-1024.png" "$ICONSET/icon_512x512@2x.png"
    iconutil -c icns "$ICONSET" -o "build/icon.icns"
    rm -rf "$ICONSET"
    echo -e "  ${GREEN}OK${NC} Placeholder icon.icns created"
fi

# Tray icons
if [ -f "build/trayTemplate.png" ] && [ -f "build/trayTemplate@2x.png" ]; then
    echo -e "  ${GREEN}OK${NC} Tray icons already exist"
elif [ -f "build/tray-icon.png" ]; then
    sips -z 22 22 "build/tray-icon.png" --out "build/trayTemplate.png"    >/dev/null
    sips -z 44 44 "build/tray-icon.png" --out "build/trayTemplate@2x.png" >/dev/null
    echo -e "  ${GREEN}OK${NC} Tray icons generated from tray-icon.png"
else
    echo "  Generating monochrome tray icons (Q shape)..."
    node -e "
const fs = require('fs');
const zlib = require('zlib');
function crc32(b){let t=new Int32Array(256);for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[i]=c;}let r=-1;for(let i=0;i<b.length;i++)r=t[(r^b[i])&0xFF]^(r>>>8);return(r^-1)>>>0;}
function chunk(ty,d){const t=Buffer.from(ty,'ascii'),l=Buffer.alloc(4);l.writeUInt32BE(d.length,0);const ci=Buffer.concat([t,d]),cb=Buffer.alloc(4);cb.writeUInt32BE(crc32(ci),0);return Buffer.concat([l,t,d,cb]);}
function makeTray(sz,out){
  const buf=new Uint8Array(sz*sz*4);
  const cx=sz/2,cy=sz/2;
  const outerR=sz*0.38,innerR=sz*0.22,aaW=sz>30?1.5:0.8;
  const tx1=cx+sz*0.06,ty1=cy+sz*0.06,tx2=cx+sz*0.35,ty2=cy+sz*0.35;
  const tThick=sz*0.1;
  for(let py=0;py<sz;py++){for(let px=0;px<sz;px++){
    const dx=px-cx,dy=py-cy,dist=Math.sqrt(dx*dx+dy*dy);
    const tO=Math.max(0,Math.min(1,(dist-(outerR-aaW))/(2*aaW)));
    const oA=1-tO*tO*(3-2*tO);
    const tI=Math.max(0,Math.min(1,(dist-(innerR-aaW))/(2*aaW)));
    const iA=tI*tI*(3-2*tI);
    const ringA=oA*iA;
    const sdx=tx2-tx1,sdy=ty2-ty1,sls=sdx*sdx+sdy*sdy;
    const st=sls>0?Math.max(0,Math.min(1,((px-tx1)*sdx+(py-ty1)*sdy)/sls)):0;
    const pjx=tx1+st*sdx,pjy=ty1+st*sdy;
    const td=Math.sqrt((px-pjx)*(px-pjx)+(py-pjy)*(py-pjy));
    const hf=tThick/2;
    const tT=Math.max(0,Math.min(1,(td-(hf-aaW))/(2*aaW)));
    const tailA=1-tT*tT*(3-2*tT);
    const alpha=Math.max(ringA,tailA);
    if(alpha>0.003){const i=(py*sz+px)*4;buf[i]=0;buf[i+1]=0;buf[i+2]=0;buf[i+3]=Math.round(alpha*255);}
  }}
  const sig=Buffer.from([137,80,78,71,13,10,26,10]);
  const ih=Buffer.alloc(13);ih.writeUInt32BE(sz,0);ih.writeUInt32BE(sz,4);ih[8]=8;ih[9]=6;
  const raw=Buffer.alloc(sz*(1+sz*4));
  for(let y=0;y<sz;y++){const ro=y*(1+sz*4);raw[ro]=0;for(let x=0;x<sz;x++){const si=(y*sz+x)*4,di=ro+1+x*4;raw[di]=buf[si];raw[di+1]=buf[si+1];raw[di+2]=buf[si+2];raw[di+3]=buf[si+3];}}
  const comp=zlib.deflateSync(raw,{level:6});
  const png=Buffer.concat([sig,chunk('IHDR',ih),chunk('IDAT',comp),chunk('IEND',Buffer.alloc(0))]);
  fs.writeFileSync(out,png);
}
makeTray(22,'build/trayTemplate.png');
makeTray(44,'build/trayTemplate@2x.png');
"
    echo -e "  ${GREEN}OK${NC} Tray icons generated (Q shape, monochrome)"
fi

echo ""

# ─── [2/6] Install dependencies ──────────────────────────────────────

echo -e "${BOLD}[2/6] Installing dependencies...${NC}"

# Базовые зависимости
$PKG install

# electron + electron-builder (devDependencies)
if ! node -e "require('electron')" 2>/dev/null; then
    echo "  Installing electron & electron-builder..."
    $PKG_ADD_DEV electron electron-builder
else
    echo -e "  ${GREEN}OK${NC} electron already installed ($(node -e "console.log(require('electron/package.json').version)" 2>/dev/null || echo '?'))"
fi

# uiohook-napi (runtime native module)
if ! node -e "require('uiohook-napi')" 2>/dev/null; then
    echo "  Installing uiohook-napi..."
    $PKG_ADD uiohook-napi
else
    echo -e "  ${GREEN}OK${NC} uiohook-napi already installed"
fi

echo -e "  ${GREEN}OK${NC} All dependencies ready"
echo ""

# ─── [3/6] Vite build (frontend) ────────────────────────────────────

echo -e "${BOLD}[3/6] Building frontend (Vite)...${NC}"

CSC_IDENTITY_AUTO_DISCOVERY=false $PKG_EXEC vite build --base ./

if [ ! -f "dist/index.html" ]; then
    echo -e "${RED}  dist/index.html not found — check Vite errors above${NC}"
    exit 1
fi
echo -e "  ${GREEN}OK${NC} dist/ built successfully"
echo ""

# ─── [4/6] Pre-flight checks ─────────────────────────────────────────

echo -e "${BOLD}[4/6] Pre-flight checks...${NC}"

ERRORS=0

[ -f "build/icon.icns" ]            || { echo -e "${RED}  MISSING: build/icon.icns${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "build/trayTemplate.png" ]     || { echo -e "${RED}  MISSING: build/trayTemplate.png${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "build/trayTemplate@2x.png" ]  || { echo -e "${RED}  MISSING: build/trayTemplate@2x.png${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "build/entitlements.mac.plist" ] || { echo -e "${YELLOW}  Note: build/entitlements.mac.plist missing (OK for ad-hoc)${NC}"; }
[ -f "electron/main.cjs" ]          || { echo -e "${RED}  MISSING: electron/main.cjs${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "electron/preload.cjs" ]       || { echo -e "${RED}  MISSING: electron/preload.cjs${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "electron-builder.yml" ]       || { echo -e "${RED}  MISSING: electron-builder.yml${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "scripts/ad-hoc-sign.cjs" ]    || { echo -e "${RED}  MISSING: scripts/ad-hoc-sign.cjs${NC}"; ERRORS=$((ERRORS+1)); }
[ -f "dist/index.html" ]            || { echo -e "${RED}  MISSING: dist/index.html${NC}"; ERRORS=$((ERRORS+1)); }

if [ $ERRORS -gt 0 ]; then
    echo -e "${RED}${BOLD}  $ERRORS file(s) missing. Fix and re-run.${NC}"
    exit 1
fi

echo -e "  ${GREEN}OK${NC} All required files present"
echo ""

# ─── [5/6] electron-builder → .app + ad-hoc sign ────────────────────

echo -e "${BOLD}[5/6] Packaging (${ARCH_LABEL})...${NC}"
echo ""

rm -rf release/

START_TIME=$(date +%s)

CSC_IDENTITY_AUTO_DISCOVERY=false CSC_LINK="" \
    $PKG_EXEC electron-builder --mac ${ARCH_FLAG} \
    --config electron-builder.yml \
    --publish never

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""

# ─── [6/6] Result ────────────────────────────────────────────────────

echo -e "${BOLD}[6/6] Result${NC}"
echo ""
echo "═══════════════════════════════════════════════════════"

DMG=$(find release -name "*.dmg" -type f 2>/dev/null | head -1)

if [ -z "$DMG" ]; then
    echo -e "${RED}${BOLD}  ✗ DMG NOT FOUND in release/${NC}"
    echo ""
    echo "  Files in release/:"
    ls -la release/ 2>/dev/null || echo "    (empty)"
    echo ""
    echo "  Check electron-builder output above for errors."
    exit 1
fi

SIZE=$(du -sh "$DMG" | awk '{print $1}')

echo -e "${GREEN}${BOLD}  ✓ BUILD SUCCESSFUL${NC} (${DURATION}s)"
echo ""
echo -e "  DMG: ${GREEN}${DMG}${NC} (${SIZE})"
echo ""
echo -e "${YELLOW}  Как установить / открыть:${NC}"
echo "    open \"$DMG\""
echo ""
echo -e "${YELLOW}  При первом запуске macOS может заблокировать:${NC}"
echo "    → ПКМ на иконке → «Открыть» → «Открыть»"
echo "    → или: sudo xattr -cr \"/Applications/QwertySwitcher.app\""
echo ""
echo -e "${YELLOW}  Для переключения раскладки нужен im-select:${NC}"
echo "    brew tap daipeihust/tap && brew install im-select"
echo ""
echo -e "${YELLOW}  Accessibility (обязательно):${NC}"
echo "    Системные настройки → Конфиденциальность → Универсальный доступ"
echo "    → добавить QwertySwitcher"
echo ""
echo "═══════════════════════════════════════════════════════"
echo ""
