# QwertySwitcher — Резюме подготовки к сборке

## ✅ Что сделано

### 1. Исправлены синтаксические ошибки

**Проблема:** Babel parser не мог обработать template strings с символом `#`

**Решение:** Заменены все template strings на конкатенацию строк

**Файлы:**
- ✅ `/src/app/App.tsx`
- ✅ `/src/app/components/SettingsPanel.tsx`
- ✅ `/src/app/components/TraySimulation.tsx`
- ✅ `/src/app/components/DictionaryPanel.tsx`
- ✅ `/src/app/components/PrivacyPolicy.tsx`

**Пример изменения:**
```javascript
// До
className={`border ${isDark ? 'border-[#3a3b3d]' : 'border-[#eee]'}`}

// После
className={'border ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')}
```

### 2. Упрощён интерфейс настроек

**Удалены из UI:**
- ❌ "Переключать по пробелу" — работает всегда по умолчанию
- ❌ "Автопереключение" — основная функция программы

**Осталось в настройках:**
- ✅ Автозапуск при включении компьютера
- ✅ Коррекция опечаток (биграммы + морфология)
- ✅ Порог уверенности (20-95%)

**Примечание:** Настройки `autoSwitch` и `switchOnSpace` остались в коде (всегда `true`), но не показываются пользователю.

### 3. Настроена сборка для macOS

#### package.json — Добавлены скрипты сборки

```json
{
  "scripts": {
    "electron:build:mac:universal": "...",  // M-чипы + Intel
    "electron:build:mac:arm64": "...",      // Только M1/M2/M3
    "electron:build:mac:x64": "...",        // Только Intel
    "electron:build:all": "..."             // macOS + Windows
  }
}
```

#### electron-builder.yml — Настроен Universal Binary

```yaml
mac:
  target:
    - target: dmg
      arch:
        - universal  # Включает arm64 + x64
    - target: zip
      arch:
        - universal
```

**Особенности:**
- ✅ Hardened Runtime для нотаризации
- ✅ Gatekeeper Assessment отключён (для локальной сборки)
- ✅ Entitlements настроены для native modules
- ✅ DMG формат: UDZO (сжатие)

### 4. Создана документация

#### Основные файлы

| Файл | Назначение |
|------|------------|
| `README.md` | Главная страница проекта, обзор |
| `QUICK_START.md` | Быстрый старт сборки (3 команды) |
| `BUILD.md` | Полная инструкция по сборке |
| `COMMANDS.md` | Справочник всех команд |
| `RELEASE_CHECKLIST.md` | Чек-лист для релиза |
| `CHANGELOG.md` | История версий |
| `LICENSE` | MIT лицензия |

#### Вспомогательные файлы

| Файл | Назначение |
|------|------------|
| `build/README.md` | Инструкции по ресурсам сборки |
| `build/ICONS_GUIDE.md` | Гайд по дизайну иконок |
| `.build-instructions.txt` | Краткая памятка (текстовый формат) |

### 5. Созданы скрипты автоматизации

#### scripts/build-dmg.sh

Универсальный скрипт сборки с выбором архитектуры:

```bash
./scripts/build-dmg.sh universal    # Universal Binary
./scripts/build-dmg.sh arm64        # Apple Silicon
./scripts/build-dmg.sh x64          # Intel
./scripts/build-dmg.sh all          # macOS + Windows
```

#### scripts/pre-build-check.sh

Проверяет готовность к сборке:
- ✅ Node.js версия (18+)
- ✅ pnpm установлен
- ✅ Наличие icon.icns
- ✅ Наличие trayTemplate иконок
- ✅ Конфигурационные файлы

#### scripts/generate-icons.sh

Генерирует все иконки из PNG 1024×1024:

```bash
./scripts/generate-icons.sh icon-source.png
```

**Создаёт:**
- `build/icon.icns` — macOS app icon
- `build/trayTemplate.png` — tray icon 1x
- `build/trayTemplate@2x.png` — tray icon 2x Retina
- `build/icon.ico` — Windows icon (если установлен ImageMagick)

### 6. Обновлены метаданные

#### package.json

```json
{
  "name": "@figma/my-make-file",
  "productName": "QwertySwitcher",
  "version": "2.0.0",
  "description": "Интеллектуальный переключатель раскладки...",
  "author": {
    "name": "QwertySwitcher",
    "email": "support@qwertyswitcher.ru",
    "url": "https://qwertyswitcher.ru"
  },
  "license": "MIT"
}
```

## 📦 Структура артефактов после сборки

```
release/
├── QwertySwitcher-2.0.0-universal.dmg          # Universal installer
├── QwertySwitcher-2.0.0-universal-mac.zip      # Universal portable
├── QwertySwitcher-2.0.0.dmg.blockmap           # Auto-update metadata
├── latest-mac.yml                              # Update channel info
├── builder-debug.yml                           # Build log
└── mac-universal/
    └── QwertySwitcher.app/                     # Unpacked app
        ├── Contents/
        │   ├── MacOS/QwertySwitcher            # Universal binary (arm64 + x64)
        │   ├── Resources/                      # Icons, assets
        │   ├── Frameworks/                     # Electron framework
        │   └── Info.plist                      # App metadata
        └── ...
```

## 🚀 Как собрать прямо сейчас

### Метод 1: Быстрый (через скрипт)

```bash
# 1. Установить зависимости (если ещё не сделано)
pnpm install

# 2. Проверить готовность
./scripts/pre-build-check.sh

# 3. Собрать Universal .dmg
./scripts/build-dmg.sh universal
```

### Метод 2: Через pnpm

```bash
# 1. Установить зависимости
pnpm install

# 2. Собрать
pnpm run electron:build:mac:universal
```

**Время сборки:**
- Первая: ~5-10 минут (компиляция native modules)
- Повторные: ~2-3 минуты

**Результат:**
- ✅ `release/QwertySwitcher-2.0.0-universal.dmg` (~140 MB)

## ⚠️ Что нужно перед сборкой

### Обязательно

- [x] **Node.js 18+**
- [x] **pnpm** (или npm)
- [ ] **build/icon.icns** — иконка приложения (1024×1024)

### Рекомендуется

- [ ] **build/trayTemplate.png** — иконка трея (22×22, монохромная)
- [ ] **build/trayTemplate@2x.png** — Retina версия (44×44)

### Как создать иконки

Если у вас есть PNG 1024×1024:

```bash
./scripts/generate-icons.sh path/to/icon-source.png
```

Или онлайн: https://cloudconvert.com/png-to-icns

## 🔐 Для публичного распространения

### Требуется нотаризация Apple

**Без нотаризации:** .dmg будет работать локально, но при скачивании из интернета пользователи увидят предупреждение "повреждён".

**С нотаризацией:** Приложение открывается без предупреждений.

### Шаги для нотаризации

1. **Получить Apple Developer ID** ($99/год)
2. **Экспортировать сертификат** в .p12 файл
3. **Настроить переменные окружения:**
   ```bash
   export CSC_LINK="/path/to/cert.p12"
   export CSC_KEY_PASSWORD="password"
   export APPLE_ID="your@email.com"
   export APPLE_APP_SPECIFIC_PASSWORD="app-password"
   ```
4. **Удалить** `identity: null` из `electron-builder.yml`
5. **Пересобрать:** `pnpm run electron:build:mac:universal`

electron-builder автоматически подпишет и нотаризирует.

## 📊 Сравнение размеров

| Вариант | Размер | Платформы | Команда |
|---------|--------|-----------|---------|
| **Universal** | ~140 MB | M-чипы + Intel | `electron:build:mac:universal` |
| **arm64** | ~70 MB | Только M1/M2/M3 | `electron:build:mac:arm64` |
| **x64** | ~70 MB | Только Intel | `electron:build:mac:x64` |

**Рекомендация:** Используйте Universal для публичного релиза — один .dmg работает на всех Mac.

## ✅ Что проверить после сборки

### Установка

- [ ] .dmg монтируется без ошибок
- [ ] Перетаскивание в /Applications работает
- [ ] Приложение запускается

### Архитектура

```bash
# Проверить, что binary universal
lipo -info /Applications/QwertySwitcher.app/Contents/MacOS/QwertySwitcher

# Ожидается:
# Architectures in the fat file: ... are: x86_64 arm64
```

### Функциональность

- [ ] Переключение раскладки RU ↔ EN работает
- [ ] Настройки сохраняются
- [ ] Словарь добавляет/удаляет слова
- [ ] Тёмная/светлая тема переключается

### На разных Mac

- [ ] **M1/M2/M3 Mac:** Запускается нативно (без Rosetta)
- [ ] **Intel Mac:** Запускается без ошибок

## 🎯 Следующие шаги

1. **Создать иконки** (если ещё нет):
   ```bash
   ./scripts/generate-icons.sh icon-source.png
   ```

2. **Собрать .dmg:**
   ```bash
   pnpm run electron:build:mac:universal
   ```

3. **Протестировать** на M1 и Intel Mac

4. **(Опционально) Подписать и нотаризировать** для публичного релиза

5. **Создать GitHub Release** с `.dmg` файлом

## 📚 Дополнительная информация

- **Быстрый старт:** [`QUICK_START.md`](./QUICK_START.md)
- **Полная инструкция:** [`BUILD.md`](./BUILD.md)
- **Все команды:** [`COMMANDS.md`](./COMMANDS.md)
- **Чек-лист релиза:** [`RELEASE_CHECKLIST.md`](./RELEASE_CHECKLIST.md)

## 🆘 Помощь

**Email:** support@qwertyswitcher.ru  
**Website:** https://qwertyswitcher.ru  
**GitHub Issues:** https://github.com/qwertyswitcher/qwertyswitcher/issues

---

**© 2026 QwertySwitcher** • v2.0.0 • MIT License
