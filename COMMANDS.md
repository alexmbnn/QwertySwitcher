# QwertySwitcher v2.0.0 — Команды сборки

## ⚡ Одной командой (рекомендуется)

```bash
cd /Users/mbnn/Desktop/Dev/QwertySwitcher/QwertySwitcher
```

**DMG для Apple Silicon (M1 / M2 / M3 / M4):**
```bash
bash scripts/setup-electron.sh --arm64
```

**DMG для Intel:**
```bash
bash scripts/setup-electron.sh --x64
```

Скрипт сам:
- Генерирует `icon.icns` из `build/icon-1024.png`
- Генерирует tray-иконки
- Устанавливает все зависимости (electron, electron-builder, uiohook-napi)
- Собирает Vite frontend
- Пакует DMG через electron-builder
- Применяет ad-hoc подпись (inside-out: .node → .dylib → Framework → helpers → .app)

**Результат:**
```
release/QwertySwitcher-2.0.0-arm64.dmg   ← для M-чипа
release/QwertySwitcher-2.0.0.dmg         ← для Intel (или -x64.dmg)
```

---

## 🔧 Пошагово (если нужен контроль)

### Шаг 0 — Перейти в папку проекта
```bash
cd /Users/mbnn/Desktop/Dev/QwertySwitcher/QwertySwitcher
```

### Шаг 1 — Сгенерировать icon.icns
```bash
mkdir -p build/icon.iconset

sips -z 16   16   build/icon-1024.png --out build/icon.iconset/icon_16x16.png
sips -z 32   32   build/icon-1024.png --out build/icon.iconset/icon_16x16@2x.png
sips -z 32   32   build/icon-1024.png --out build/icon.iconset/icon_32x32.png
sips -z 64   64   build/icon-1024.png --out build/icon.iconset/icon_32x32@2x.png
sips -z 128  128  build/icon-1024.png --out build/icon.iconset/icon_128x128.png
sips -z 256  256  build/icon-1024.png --out build/icon.iconset/icon_128x128@2x.png
sips -z 256  256  build/icon-1024.png --out build/icon.iconset/icon_256x256.png
sips -z 512  512  build/icon-1024.png --out build/icon.iconset/icon_256x256@2x.png
sips -z 512  512  build/icon-1024.png --out build/icon.iconset/icon_512x512.png
cp build/icon-1024.png build/icon.iconset/icon_512x512@2x.png

iconutil -c icns build/icon.iconset -o build/icon.icns
rm -rf build/icon.iconset

ls -lh build/icon.icns   # проверить
```

### Шаг 2 — Установить зависимости
```bash
pnpm install
pnpm add -D electron electron-builder
pnpm add uiohook-napi
```

### Шаг 3 — Собрать frontend (Vite)
```bash
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm exec vite build --base ./
```

### Шаг 4 — Собрать DMG

**Apple Silicon (M-чип):**
```bash
rm -rf release/
CSC_IDENTITY_AUTO_DISCOVERY=false CSC_LINK="" \
  pnpm exec electron-builder --mac --arm64 \
  --config electron-builder.yml --publish never
```

**Intel:**
```bash
rm -rf release/
CSC_IDENTITY_AUTO_DISCOVERY=false CSC_LINK="" \
  pnpm exec electron-builder --mac --x64 \
  --config electron-builder.yml --publish never
```

---

## 🔍 Проверить подпись после сборки

```bash
# Заменить путь на реальный (arm64 или mac)
APP="release/mac-arm64/QwertySwitcher.app"

# Проверить подпись
codesign --verify --deep --strict "$APP" && echo "✓ OK" || echo "✗ FAIL"

# Детали
codesign -dvv "$APP" 2>&1 | grep -E "Signature|Authority|TeamIdentifier"

# Должно быть:
# Signature=adhoc
# TeamIdentifier=not set
```

---

## 🔍 Проверить архитектуру бинаря

```bash
# arm64
lipo -info "release/mac-arm64/QwertySwitcher.app/Contents/MacOS/QwertySwitcher"
# → Non-fat file: ... is architecture: arm64

# x64
lipo -info "release/mac/QwertySwitcher.app/Contents/MacOS/QwertySwitcher"
# → Non-fat file: ... is architecture: x86_64
```

---

## 🚀 После сборки — что делать пользователю

1. Открыть DMG → перетащить в Applications
2. **Первый запуск**: ПКМ на иконке → «Открыть» → «Открыть»
   - Или в терминале: `sudo xattr -cr "/Applications/QwertySwitcher.app"`
3. Дать разрешение **Accessibility**:
   Системные настройки → Конфиденциальность и безопасность → Универсальный доступ → добавить QwertySwitcher
4. Установить **im-select** (нужен для переключения раскладки):
   ```bash
   brew tap daipeihust/tap && brew install im-select
   ```

---

## 🧹 Очистка

```bash
# Удалить артефакты сборки (оставить исходники)
rm -rf release/ dist/

# Полная очистка (включая node_modules)
rm -rf release/ dist/ node_modules/

# Очистить кэш electron-builder
rm -rf ~/Library/Caches/electron-builder
```

---

## ❌ Что НЕ делать

- **Не запускать** `electron:build:mac:universal` — ломает ad-hoc подпись и падает на `uiohook-napi prebuilds`
- **Не обфусцировать** — обфускация применялась после подписи и ломала её
- **Не использовать** `--deep` в codesign ручным образом — скрипт `ad-hoc-sign.cjs` делает правильный inside-out порядок сам

---

**© 2026 QwertySwitcher** • v2.0.0
