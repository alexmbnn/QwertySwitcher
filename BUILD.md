# QwertySwitcher — Инструкция по сборке

## Требования

- **Node.js** 18+ и **pnpm** (или npm/yarn)
- **macOS** для сборки .dmg (или используйте CI/CD)
- **Electron** и **electron-builder** (установятся автоматически через dependencies)

## Структура проекта

```
qwerty-switcher/
├── build/                      # Ресурсы сборки
│   ├── icon.icns              # Иконка macOS (требуется)
│   ├── icon.ico               # Иконка Windows
│   ├── entitlements.mac.plist # Entitlements для macOS
│   ├── trayTemplate.png       # Иконка трея macOS (монохромная)
│   └── trayTemplate@2x.png    # Retina версия
├── electron/                   # Electron main/preload
├── src/                        # React приложение
├── release/                    # Собранные .dmg/.zip (создаётся автоматически)
├── electron-builder.yml        # Конфигурация сборки
└── package.json
```

## Сборка для macOS

### 1. Установка зависимостей

```bash
pnpm install
```

### 2. Универсальная сборка (Universal Binary: M-чипы + Intel)

**Рекомендуется** для дистрибуции — один .dmg работает на всех Mac:

```bash
pnpm run electron:build:mac:universal
```

Результат:
- `release/QwertySwitcher-0.0.1-universal.dmg` — установщик
- `release/QwertySwitcher-0.0.1-universal-mac.zip` — portable версия
- `release/mac-universal/QwertySwitcher.app` — нераспакованное приложение

### 3. Сборка только для Apple Silicon (M1/M2/M3)

Меньший размер, но работает только на M-чипах:

```bash
pnpm run electron:build:mac:arm64
```

Результат:
- `release/QwertySwitcher-0.0.1-arm64.dmg`
- `release/QwertySwitcher-0.0.1-arm64-mac.zip`

### 4. Сборка только для Intel (x64)

Только для старых Mac на процессорах Intel:

```bash
pnpm run electron:build:mac:x64
```

Результат:
- `release/QwertySwitcher-0.0.1-x64.dmg`
- `release/QwertySwitcher-0.0.1-mac.zip`

### 5. Сборка для всех платформ (macOS + Windows)

```bash
pnpm run electron:build:all
```

## Локальная разработка

Запуск в режиме разработки:

```bash
pnpm run electron:dev
```

## Размеры сборок

- **Universal**: ~120-150 MB (содержит обе архитектуры)
- **arm64**: ~60-75 MB (только M-чипы)
- **x64**: ~60-75 MB (только Intel)

## Требуемые ресурсы

### Иконка macOS (`build/icon.icns`)

Создайте .icns из PNG 1024×1024:

```bash
# Используйте iconutil (встроен в macOS)
mkdir icon.iconset
sips -z 16 16     icon-1024.png --out icon.iconset/icon_16x16.png
sips -z 32 32     icon-1024.png --out icon.iconset/icon_16x16@2x.png
sips -z 32 32     icon-1024.png --out icon.iconset/icon_32x32.png
sips -z 64 64     icon-1024.png --out icon.iconset/icon_32x32@2x.png
sips -z 128 128   icon-1024.png --out icon.iconset/icon_128x128.png
sips -z 256 256   icon-1024.png --out icon.iconset/icon_128x128@2x.png
sips -z 256 256   icon-1024.png --out icon.iconset/icon_256x256.png
sips -z 512 512   icon-1024.png --out icon.iconset/icon_256x256@2x.png
sips -z 512 512   icon-1024.png --out icon.iconset/icon_512x512.png
sips -z 1024 1024 icon-1024.png --out icon.iconset/icon_512x512@2x.png
iconutil -c icns icon.iconset
mv icon.icns build/
```

Или используйте онлайн-конвертер: https://cloudconvert.com/png-to-icns

### Иконка трея (`build/trayTemplate.png`)

- **Формат**: PNG с прозрачностью
- **Цвет**: Монохромная чёрная иконка на прозрачном фоне
- **Размер**: 
  - `trayTemplate.png` — 16×16 или 22×22 px
  - `trayTemplate@2x.png` — 32×32 или 44×44 px (Retina)
- macOS автоматически инвертирует цвет под тему (светлую/тёмную)

## Подпись и нотаризация (для публикации)

Для распространения через интернет Apple требует подпись и нотаризацию.

### 1. Получите Developer ID сертификат

- Войдите в https://developer.apple.com
- Certificates → Create → Developer ID Application

### 2. Настройте переменные окружения

```bash
export CSC_LINK="/path/to/certificate.p12"
export CSC_KEY_PASSWORD="your-certificate-password"
export APPLE_ID="your-apple-id@email.com"
export APPLE_APP_SPECIFIC_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="your-team-id"
```

### 3. Включите подпись в electron-builder.yml

Удалите строку `identity: null` из `mac:` секции.

### 4. Соберите с подписью

```bash
pnpm run electron:build:mac:universal
```

electron-builder автоматически подпишет и отправит на нотаризацию.

## Переменные окружения

В текущей конфигурации используется:

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false  # Отключает автопоиск сертификатов
```

Для подписи замените на:

```bash
CSC_IDENTITY_AUTO_DISCOVERY=true
CSC_LINK="/path/to/cert.p12"
CSC_KEY_PASSWORD="password"
```

## Troubleshooting

### Ошибка: "Cannot find module 'electron'"

```bash
pnpm add -D electron electron-builder
```

### Ошибка: "No native module for arm64"

Убедитесь, что `uiohook-napi` поддерживает обе архитектуры. Возможно потребуется:

```bash
pnpm rebuild
```

### Большой размер .dmg

- Используйте `format: UDZO` (сжатие) в `dmg:` секции ✅ (уже включено)
- Отдельные сборки arm64/x64 вместо universal

### .dmg открывается с ошибкой "повреждён"

- Для публичного распространения **обязательна** нотаризация Apple
- Локально можно обойти: Системные настройки → Безопасность → Разрешить

## Структура release/

После сборки:

```
release/
├── QwertySwitcher-0.0.1-universal.dmg          # Universal installer
├── QwertySwitcher-0.0.1-universal-mac.zip      # Universal portable
├── QwertySwitcher-0.0.1.dmg.blockmap           # Для автообновлений
├── latest-mac.yml                              # Метаданные для автообновлений
├── mac-universal/
│   └── QwertySwitcher.app                      # Распакованное приложение
└── builder-debug.yml                           # Лог сборки
```

## Автоматизация через GitHub Actions

Пример workflow (`.github/workflows/build.yml`):

```yaml
name: Build
on:
  push:
    tags:
      - 'v*'

jobs:
  build-mac:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'pnpm'
      
      - name: Install dependencies
        run: pnpm install
      
      - name: Build Universal DMG
        run: pnpm run electron:build:mac:universal
        env:
          CSC_IDENTITY_AUTO_DISCOVERY: false
      
      - name: Upload artifacts
        uses: actions/upload-artifact@v4
        with:
          name: macos-universal
          path: release/*.dmg
```

## Ссылки

- [electron-builder документация](https://www.electron.build/)
- [Code Signing macOS](https://www.electron.build/code-signing)
- [Notarizing macOS builds](https://kilianvalkhof.com/2019/electron/notarizing-your-electron-application/)
- [uiohook-napi](https://github.com/SnosMe/uiohook-napi)

---

**© 2026 QwertySwitcher** • v2.0.0
