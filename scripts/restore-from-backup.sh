#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher — Restore Original Code from Backups
# Восстанавливает оригинальный код после обфускации
# ═══════════════════════════════════════════════════════════════════════

set -e

echo "🔄 QwertySwitcher — Восстановление оригинального кода"
echo "═══════════════════════════════════════════════════════════════════════"

# ─── Восстановить dist/ ──────────────────────────────────────────────
if [ -d "dist-backup" ]; then
  echo "📦 Восстанавливаю dist/ из dist-backup/"
  rm -rf dist
  cp -r dist-backup dist
  echo "✅ dist/ восстановлен"
else
  echo "⚠️  Бэкап dist-backup/ не найден"
fi

# ─── Восстановить electron/main.cjs ──────────────────────────────────
if [ -f "electron/main.cjs.backup" ]; then
  echo "📦 Восстанавливаю electron/main.cjs"
  cp electron/main.cjs.backup electron/main.cjs
  echo "✅ electron/main.cjs восстановлен"
else
  echo "⚠️  Бэкап electron/main.cjs.backup не найден"
fi

# ─── Восстановить electron/preload.cjs ───────────────────────────────
if [ -f "electron/preload.cjs.backup" ]; then
  echo "📦 Восстанавливаю electron/preload.cjs"
  cp electron/preload.cjs.backup electron/preload.cjs
  echo "✅ electron/preload.cjs восстановлен"
else
  echo "⚠️  Бэкап electron/preload.cjs.backup не найден"
fi

echo ""
echo "═══════════════════════════════════════════════════════════════════════"
echo "✅ Восстановление завершено!"
echo ""
echo "Теперь можно:"
echo "  • Внести изменения в код"
echo "  • Запустить: pnpm run electron:dev"
echo "  • Пересобрать: pnpm run electron:build:mac:universal:secure"
echo "═══════════════════════════════════════════════════════════════════════"
