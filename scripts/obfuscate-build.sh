#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher — Code Obfuscation Script
# Обфусцирует все JS-файлы после Vite build для защиты от реверс-инжиниринга
# ═══════════════════════════════════════════════════════════════════════

set -e

echo "🔐 QwertySwitcher — Code Obfuscation"
echo "═══════════════════════════════════════════════════════════════════════"

# ─── Проверка что dist/ существует ──────────────────────────────────
if [ ! -d "dist" ]; then
  echo "❌ Папка dist/ не найдена. Сначала запустите: pnpm run build"
  exit 1
fi

# ─── Проверка что node_modules/javascript-obfuscator установлен ─���───
if [ ! -d "node_modules/javascript-obfuscator" ]; then
  echo "❌ javascript-obfuscator не установлен. Запустите: pnpm install"
  exit 1
fi

# ─── Создать резервную копию ────────────────────────────────────────
echo ""
echo "📦 Создаю резервную копию dist/ → dist-backup/"
rm -rf dist-backup
cp -r dist dist-backup

# ─── Обфускация Vite bundle (dist/assets/*.js) ─────────────────────
echo ""
echo "🔧 Обфускация Vite bundle (dist/assets/*.js)..."

JS_FILES=$(find dist/assets -name "*.js" -type f 2>/dev/null || true)

if [ -z "$JS_FILES" ]; then
  echo "⚠️  JS-файлы не найдены в dist/assets/"
else
  for file in $JS_FILES; do
    echo "   → $(basename $file)"
    npx javascript-obfuscator "$file" \
      --output "$file" \
      --compact true \
      --control-flow-flattening true \
      --control-flow-flattening-threshold 0.75 \
      --dead-code-injection true \
      --dead-code-injection-threshold 0.4 \
      --string-array true \
      --string-array-encoding 'base64' \
      --string-array-threshold 0.75 \
      --unicode-escape-sequence true \
      --disable-console-output false \
      --self-defending true \
      --identifier-names-generator 'hexadecimal' \
      --rename-globals false \
      --split-strings true \
      --split-strings-chunk-length 5
  done
  echo "✅ Vite bundle обфусцирован"
fi

# ─── Обфускация electron/main.cjs (главный процесс) ────────────────
echo ""
echo "🔧 Обфускация electron/main.cjs..."

if [ -f "electron/main.cjs" ]; then
  # Создать временную копию
  cp electron/main.cjs electron/main.cjs.backup
  
  npx javascript-obfuscator electron/main.cjs \
    --output electron/main.cjs \
    --compact true \
    --control-flow-flattening true \
    --control-flow-flattening-threshold 0.5 \
    --dead-code-injection false \
    --string-array true \
    --string-array-encoding 'base64' \
    --identifier-names-generator 'hexadecimal' \
    --rename-globals false \
    --self-defending false \
    --disable-console-output false
  
  echo "✅ electron/main.cjs обфусцирован"
  echo "   📁 Бэкап сохранён: electron/main.cjs.backup"
else
  echo "⚠️  electron/main.cjs не найден"
fi

# ─── Обфускация electron/preload.cjs ────────────────────────────────
echo ""
echo "🔧 Обфускация electron/preload.cjs..."

if [ -f "electron/preload.cjs" ]; then
  # Создать временную копию
  cp electron/preload.cjs electron/preload.cjs.backup
  
  npx javascript-obfuscator electron/preload.cjs \
    --output electron/preload.cjs \
    --compact true \
    --control-flow-flattening true \
    --control-flow-flattening-threshold 0.5 \
    --string-array true \
    --string-array-encoding 'base64' \
    --identifier-names-generator 'hexadecimal' \
    --rename-globals false \
    --self-defending false
  
  echo "✅ electron/preload.cjs обфусцирован"
  echo "   📁 Бэкап сохранён: electron/preload.cjs.backup"
else
  echo "⚠️  electron/preload.cjs не найден"
fi

# ─── Итоги ───────────────────────────────────────────────────────────
echo ""
echo "═══════════════════════════════════════════════════════════════════════"
echo "✅ Обфускация завершена!"
echo ""
echo "📁 Бэкапы:"
echo "   - dist-backup/           (оригинальный Vite bundle)"
echo "   - electron/main.cjs.backup"
echo "   - electron/preload.cjs.backup"
echo ""
echo "🚀 Теперь можно собирать: pnpm run electron:build:mac:universal"
echo ""
echo "⚠️  ВАЖНО: Для восстановления оригинального кода:"
echo "   rm -rf dist && cp -r dist-backup dist"
echo "   cp electron/main.cjs.backup electron/main.cjs"
echo "   cp electron/preload.cjs.backup electron/preload.cjs"
echo "═══════════════════════════════════════════════════════════════════════"

# ─── АВТО-ВОССТАНОВЛЕНИЕ (если передан флаг --restore-after) ─────────
# При использовании из secure-скриптов electron-builder вызывается ПОСЛЕ нас,
# поэтому восстановление делаем через trap на EXIT.
# ВАЖНО: этот блок НЕ запускается при прямом вызове обфускации без сборки.
if [[ "$*" == *"--restore-after"* ]]; then
  echo ""
  echo "🔄 Флаг --restore-after: восстановление оригинальных файлов после сборки..."
  trap '
    echo "🔄 Восстановление оригинальных electron/*.cjs из бэкапов..."
    if [ -f "electron/main.cjs.backup" ]; then
      cp electron/main.cjs.backup electron/main.cjs
      rm -f electron/main.cjs.backup
      echo "   ✅ electron/main.cjs восстановлен"
    fi
    if [ -f "electron/preload.cjs.backup" ]; then
      cp electron/preload.cjs.backup electron/preload.cjs
      rm -f electron/preload.cjs.backup
      echo "   ✅ electron/preload.cjs восстановлен"
    fi
  ' EXIT
fi