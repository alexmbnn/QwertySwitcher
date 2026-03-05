#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher — Полная установка и сборка (macOS)
# Использование: bash scripts/setup-and-build.sh
#
# Ожидаемые файлы в build/:
#   icon-1024.png        — иконка приложения 1024×1024
#   trayTemplate.png     — иконка трея 1×
#   trayTemplate@2x.png  — иконка трея 2× (Retina)
# ═══════════════════════════════════════════════════════════════════════

set -e
cd "$(dirname "$0")/.."

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
ok()   { echo -e "${GREEN}✅ $1${NC}"; }
info() { echo -e "${CYAN}→  $1${NC}"; }
warn() { echo -e "${YELLOW}⚠️  $1${NC}"; }
fail() { echo -e "${RED}❌ $1${NC}"; exit 1; }

echo ""
echo "╔═══════════════════════════════════════════════════════════════╗"
echo "║         QwertySwitcher — Setup & Build (macOS)               ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo ""

# ─── Проверка платформы ──────────────────────────────────────────────
[[ "$(uname)" != "Darwin" ]] && fail "Этот скрипт только для macOS"

# ─── Homebrew PATH (Apple Silicon: /opt/homebrew, Intel: /usr/local) ─
if [ -f "/opt/homebrew/bin/brew" ]; then
  eval "$(/opt/homebrew/bin/brew shellenv)"
elif [ -f "/usr/local/bin/brew" ]; then
  eval "$(/usr/local/bin/brew shellenv)"
fi

# ─── Проверка файлов иконок ──────────────────────────────────────────
[ ! -f "build/icon-1024.png" ]       && fail "build/icon-1024.png не найден"
[ ! -f "build/trayTemplate.png" ]    && fail "build/trayTemplate.png не найден"
[ ! -f "build/trayTemplate@2x.png" ] && fail "build/trayTemplate@2x.png не найден"

ok "Иконки: icon-1024.png, trayTemplate.png, trayTemplate@2x.png"

echo ""
echo "─── Шаг 1: im-select ───────────────────────────────────────────"
if ! command -v brew &>/dev/null; then
  warn "Homebrew не найден. Устанавливаю..."
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  # Подхватить PATH сразу после установки
  if [ -f "/opt/homebrew/bin/brew" ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
  elif [ -f "/usr/local/bin/brew" ]; then
    eval "$(/usr/local/bin/brew shellenv)"
  fi
fi
if ! command -v im-select &>/dev/null; then
  info "Устанавливаю im-select..."
  curl -L https://github.com/daipeihust/im-select/raw/master/im-select-mac/out/apple/im-select -o /usr/local/bin/im-select
  chmod +x /usr/local/bin/im-select
  ok "im-select установлен: $(which im-select)"
else
  ok "im-select уже установлен"
fi

echo ""
echo "─── Шаг 2: pnpm ────────────────────────────────────────────────"
if ! command -v pnpm &>/dev/null; then
  warn "pnpm не найден. Устанавливаю..."
  npm install -g pnpm
fi
ok "pnpm: $(pnpm --version)"

echo ""
echo "─── Шаг 3: Зависимости проекта ─────────────────────────────────"
info "pnpm install..."
pnpm install
ok "Базовые зависимости установлены"

echo ""
echo "─── Шаг 4: Electron + electron-builder ─────────────────────────"
if ! pnpm list electron --depth=0 2>/dev/null | grep -q "electron "; then
  info "Устанавливаю electron и electron-builder..."
  pnpm add -D electron electron-builder
  ok "electron + electron-builder установлены"
else
  ok "electron уже установлен"
fi

echo ""
echo "─── Шаг 5: uiohook-napi (нативный хук) ─────────────────────────"
if ! pnpm list uiohook-napi --depth=0 2>/dev/null | grep -q "uiohook-napi"; then
  info "Устанавливаю uiohook-napi..."
  pnpm add uiohook-napi
  ok "uiohook-napi установлен"
else
  ok "uiohook-napi уже установлен"
fi

echo ""
echo "─── Шаг 6: Генерация icon.icns ──────���──────────────────────────"
if [ ! -f "build/icon.icns" ]; then
  info "Создаю icon.icns из build/icon-1024.png..."
  mkdir -p build/icon.iconset
  sips -z 16   16   build/icon-1024.png --out build/icon.iconset/icon_16x16.png     &>/dev/null
  sips -z 32   32   build/icon-1024.png --out build/icon.iconset/icon_16x16@2x.png  &>/dev/null
  sips -z 32   32   build/icon-1024.png --out build/icon.iconset/icon_32x32.png     &>/dev/null
  sips -z 64   64   build/icon-1024.png --out build/icon.iconset/icon_32x32@2x.png  &>/dev/null
  sips -z 128  128  build/icon-1024.png --out build/icon.iconset/icon_128x128.png   &>/dev/null
  sips -z 256  256  build/icon-1024.png --out build/icon.iconset/icon_128x128@2x.png &>/dev/null
  sips -z 256  256  build/icon-1024.png --out build/icon.iconset/icon_256x256.png   &>/dev/null
  sips -z 512  512  build/icon-1024.png --out build/icon.iconset/icon_256x256@2x.png &>/dev/null
  sips -z 512  512  build/icon-1024.png --out build/icon.iconset/icon_512x512.png   &>/dev/null
  cp build/icon-1024.png build/icon.iconset/icon_512x512@2x.png
  iconutil -c icns build/icon.iconset -o build/icon.icns
  rm -rf build/icon.iconset
  ok "build/icon.icns создан"
else
  ok "build/icon.icns уже существует"
fi

echo ""
echo "─── Шаг 7: Проверка ────────────────────────────────────────────"
[ ! -f "build/icon.icns" ]          && fail "build/icon.icns отсутствует"
[ ! -f "build/trayTemplate.png" ]   && fail "build/trayTemplate.png отсутствует"
[ ! -f "build/trayTemplate@2x.png" ] && fail "build/trayTemplate@2x.png отсутствует"
[ ! -f "electron/main.cjs" ]        && fail "electron/main.cjs отсутствует"
[ ! -f "electron/preload.cjs" ]     && fail "electron/preload.cjs отсутствует"
ok "Все необходимые файлы на месте"

echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║   Шаг 8: Сборка DMG (обфускация + universal + ad-hoc sign)  ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo ""

pnpm run electron:build:mac:universal:secure

echo ""
echo "╔═══════════════════════════════════════════════════════════════╗"
echo "║                     🎉 ГОТОВ!                               ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo ""
echo "  DMG: $(ls release/QwertySwitcher*.dmg 2>/dev/null | head -1)"
echo ""