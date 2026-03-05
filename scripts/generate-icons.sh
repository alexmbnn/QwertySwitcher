#!/bin/bash

# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher — Icon Generator
# ═══════════════════════════════════════════════════════════════════════
#
# Генерирует все необходимые иконки из исходного PNG 1024×1024
#
# Требования:
#   - macOS с iconutil (встроен)
#   - sips (встроен в macOS)
#   - Исходный файл: icon-source.png (1024×1024)
#
# Usage:
#   ./scripts/generate-icons.sh [path/to/icon-source.png]
#

set -e

BOLD='\033[1m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

SOURCE_ICON="${1:-icon-source.png}"

echo ""
echo -e "${BOLD}${BLUE}QwertySwitcher — Icon Generator${NC}"
echo "══════════════════════════════════════════"
echo ""

# ─── Проверка исходного файла ─────────────────────────────────────────
if [ ! -f "$SOURCE_ICON" ]; then
  echo -e "${RED}Error: Source icon not found: $SOURCE_ICON${NC}"
  echo ""
  echo "Usage: $0 [path/to/icon-source.png]"
  echo ""
  echo "Please provide a PNG file (1024×1024 recommended)"
  exit 1
fi

# Проверка размера
SIZE=$(sips -g pixelWidth "$SOURCE_ICON" 2>/dev/null | grep "pixelWidth:" | awk '{print $2}')
if [ "$SIZE" != "1024" ]; then
  echo -e "${YELLOW}Warning: Source icon is ${SIZE}×${SIZE}px (recommended: 1024×1024)${NC}"
  echo ""
fi

echo -e "Source: ${GREEN}$SOURCE_ICON${NC}"
echo ""

# ─── Создание .icns (macOS App Icon) ──────────────────────────────────
echo -e "${BOLD}Creating macOS icon (.icns)...${NC}"

ICONSET_DIR="icon.iconset"
rm -rf "$ICONSET_DIR"
mkdir "$ICONSET_DIR"

# Генерация всех размеров
declare -a SIZES=(16 32 128 256 512)

for size in "${SIZES[@]}"; do
  printf "  - Generating ${size}×${size}... "
  sips -z "$size" "$size" "$SOURCE_ICON" --out "$ICONSET_DIR/icon_${size}x${size}.png" >/dev/null 2>&1
  echo -e "${GREEN}✓${NC}"
  
  # Retina (@2x)
  size_2x=$((size * 2))
  printf "  - Generating ${size}×${size}@2x... "
  sips -z "$size_2x" "$size_2x" "$SOURCE_ICON" --out "$ICONSET_DIR/icon_${size}x${size}@2x.png" >/dev/null 2>&1
  echo -e "${GREEN}✓${NC}"
done

# Конвертация в .icns
echo -n "  - Converting to .icns... "
iconutil -c icns "$ICONSET_DIR" -o build/icon.icns
echo -e "${GREEN}✓${NC}"

# Очистка
rm -rf "$ICONSET_DIR"

ICNS_SIZE=$(stat -f%z "build/icon.icns" 2>/dev/null || stat -c%s "build/icon.icns" 2>/dev/null)
echo -e "  ${GREEN}✓ build/icon.icns${NC} ($(numfmt --to=iec-i --suffix=B $ICNS_SIZE 2>/dev/null || echo "${ICNS_SIZE} bytes"))"
echo ""

# ─── Создание иконок трея (Tray Template) ─────────────────────────────
echo -e "${BOLD}Creating tray icons...${NC}"

# Обычная версия (22×22)
echo -n "  - Generating trayTemplate.png (22×22)... "
sips -z 22 22 "$SOURCE_ICON" --out build/trayTemplate.png >/dev/null 2>&1
echo -e "${GREEN}✓${NC}"

# Retina версия (44×44)
echo -n "  - Generating trayTemplate@2x.png (44×44)... "
sips -z 44 44 "$SOURCE_ICON" --out build/trayTemplate@2x.png >/dev/null 2>&1
echo -e "${GREEN}✓${NC}"

echo -e "  ${GREEN}✓ build/trayTemplate.png${NC}"
echo -e "  ${GREEN}✓ build/trayTemplate@2x.png${NC}"
echo ""

echo -e "${YELLOW}Note: Tray icons should be monochrome (black on transparent).${NC}"
echo -e "${YELLOW}Consider editing these files to make them monochrome.${NC}"
echo ""

# ─── Windows .ico (опционально) ───────────────────────────────────────
if command -v convert &> /dev/null; then
  echo -e "${BOLD}Creating Windows icon (.ico)...${NC}"
  
  echo -n "  - Generating icon.ico (256×256)... "
  convert "$SOURCE_ICON" -resize 256x256 build/icon.ico 2>/dev/null
  echo -e "${GREEN}✓${NC}"
  
  ICO_SIZE=$(stat -f%z "build/icon.ico" 2>/dev/null || stat -c%s "build/icon.ico" 2>/dev/null)
  echo -e "  ${GREEN}✓ build/icon.ico${NC} ($(numfmt --to=iec-i --suffix=B $ICO_SIZE 2>/dev/null || echo "${ICO_SIZE} bytes"))"
  echo ""
else
  echo -e "${YELLOW}Skipping Windows .ico (ImageMagick 'convert' not found)${NC}"
  echo -e "Install: ${BLUE}brew install imagemagick${NC}"
  echo ""
fi

# ─── Итоги ────────────────────────────────────────────────────────────
echo "══════════════════════════════════════════"
echo -e "${GREEN}${BOLD}✓ Icons generated successfully!${NC}"
echo ""
echo "Generated files:"
echo "  - build/icon.icns                  (macOS app icon)"
echo "  - build/trayTemplate.png           (macOS tray icon 1x)"
echo "  - build/trayTemplate@2x.png        (macOS tray icon 2x Retina)"
if [ -f "build/icon.ico" ]; then
  echo "  - build/icon.ico                   (Windows app icon)"
fi
echo ""
echo -e "${YELLOW}Important for tray icons:${NC}"
echo "  Tray icons should be monochrome (black) on transparent background."
echo "  macOS will automatically apply the correct color based on the system theme."
echo ""
echo "  Edit build/trayTemplate*.png to make them monochrome if needed."
echo ""
echo "Next steps:"
echo "  1. Review generated icons"
echo "  2. Edit tray icons to be monochrome (optional)"
echo "  3. Run build: pnpm run electron:build:mac:universal"
echo ""
