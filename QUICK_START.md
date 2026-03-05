# QwertySwitcher — Быстрый старт сборки

## 🚀 Сборка .dmg за 3 шага

### 1. Установите зависимости

```bash
pnpm install
```

### 2. Проверьте готовность

```bash
./scripts/pre-build-check.sh
```

### 3. Соберите .dmg

**Универсальная версия (рекомендуется):**
```bash
pnpm run electron:build:mac:universal
```

**Или используйте хелпер-скрипт:**
```bash
./scripts/build-dmg.sh universal
```

## 📦 Что получится?

После сборки в папке `release/`:

```
QwertySwitcher-2.0.0-universal.dmg      ← Установщик (двойной клик для установки)
QwertySwitcher-2.0.0-universal-mac.zip  ← Portable версия (распаковать и запустить)
```

**Размер:** ~120-150 MB (universal), ~60-75 MB (только arm64 или x64)

## 🎯 Варианты сборки

| Команда | Платформа | Размер | Для кого |
|---------|-----------|--------|----------|
| `pnpm run electron:build:mac:universal` | M-чипы + Intel | ~140 MB | **Рекомендуется для публикации** |
| `pnpm run electron:build:mac:arm64` | Только M1/M2/M3 | ~70 MB | Для новых Mac |
| `pnpm run electron:build:mac:x64` | Только Intel | ~70 MB | Для старых Mac |
| `pnpm run electron:build:all` | macOS + Windows | ~300 MB | Полный набор |

## ⚙️ Требуемые ресурсы

Перед сборкой убедитесь, что в папке `build/` есть:

- ✅ **icon.icns** — иконка приложения (обязательно)
- ✅ **entitlements.mac.plist** — права доступа (уже есть)
- ⚠️ **trayTemplate.png** + **trayTemplate@2x.png** — иконки трея (рекомендуется)

### Быстрое создание icon.icns

Если у вас есть PNG 1024×1024:

```bash
# macOS (встроенный iconutil)
mkdir icon.iconset
sips -z 16 16 icon-1024.png --out icon.iconset/icon_16x16.png
sips -z 32 32 icon-1024.png --out icon.iconset/icon_32x32.png
sips -z 128 128 icon-1024.png --out icon.iconset/icon_128x128.png
sips -z 256 256 icon-1024.png --out icon.iconset/icon_256x256.png
sips -z 512 512 icon-1024.png --out icon.iconset/icon_512x512.png
iconutil -c icns icon.iconset
mv icon.icns build/
rm -rf icon.iconset
```

Или онлайн: https://cloudconvert.com/png-to-icns

## 🧪 Тестирование

После сборки:

1. **Установите** .dmg на Mac
2. **Запустите** приложение
3. **Разрешите** Accessibility доступ в Системных настройках
4. **Проверьте** работу переключения раскладки

### На разных Mac

- **M1/M2/M3 Mac:** Откройте "Об этом Mac" → убедитесь, что используется Apple Silicon (не Rosetta)
- **Intel Mac:** Проверьте, что приложение запускается без Rosetta

## 📝 Распространение

### Для друзей/тестеров

1. Отправьте `.dmg` файл
2. При первом запуске пользователь увидит предупреждение "из неизвестного источника"
3. Обход: **Системные настройки → Безопасность → "Открыть в любом случае"**

### Для публичного релиза

⚠️ **Требуется подпись и нотаризация Apple:**

1. Получите Apple Developer ID сертификат ($99/год)
2. Настройте переменные:
   ```bash
   export CSC_LINK="/path/to/cert.p12"
   export CSC_KEY_PASSWORD="password"
   export APPLE_ID="your@email.com"
   export APPLE_APP_SPECIFIC_PASSWORD="app-password"
   ```
3. Уберите `identity: null` из `electron-builder.yml`
4. Пересоберите — electron-builder автоматически подпишет и нотаризирует

Без нотаризации пользователи увидят предупреждение при скачивании из интернета.

## ❓ Проблемы?

### "Cannot find module 'electron'"

```bash
pnpm add -D electron electron-builder
```

### Долгая сборка

- Первая сборка: ~5-10 минут (компиляция нативных модулей)
- Повторные: ~2-3 минуты

### .dmg "повреждён" на другом Mac

- Для публичного распространения **обязательна** нотаризация Apple
- Локально: Системные настройки → Безопасность → Разрешить

### Большой размер файла

- Universal binary в 2 раза больше отдельных arm64/x64
- Сжатие UDZO уже включено в конфиг
- Для минимального размера собирайте отдельно для каждой архитектуры

## 📚 Дополнительно

- **Полная инструкция:** [`BUILD.md`](./BUILD.md)
- **Ресурсы сборки:** [`build/README.md`](./build/README.md)
- **Конфигурация:** [`electron-builder.yml`](./electron-builder.yml)

## 🔗 Полезные ссылки

- [electron-builder документация](https://www.electron.build/)
- [Code Signing для macOS](https://www.electron.build/code-signing)
- [Apple Developer](https://developer.apple.com/)

---

**© 2026 QwertySwitcher** • v2.0.0

Вопросы: support@qwertyswitcher.ru
