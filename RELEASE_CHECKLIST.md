# Release Checklist — QwertySwitcher v2.0.0

Чек-лист для подготовки и публикации релиза.

## ✅ Перед сборкой

### Код и версии

- [ ] Обновлена версия в `package.json` → `"version": "2.0.0"`
- [ ] Обновлена версия в `electron-builder.yml` → `CFBundleVersion: "2.0.0"`
- [ ] Обновлена версия в `App.tsx` / `SettingsPanel.tsx` (если отображается)
- [ ] Все template strings с `#` заменены на конкатенацию (Babel fix)
- [ ] `pnpm install` выполнен без ошибок
- [ ] `pnpm run build` (Vite) проходит успешно
- [ ] `pnpm run electron:dev` запускается локально

### Ресурсы

- [ ] `build/icon.icns` — присутствует и валиден (проверить размер >1KB)
- [ ] `build/icon.ico` — присутствует (для Windows)
- [ ] `build/trayTemplate.png` — монохромная иконка трея (16-22px)
- [ ] `build/trayTemplate@2x.png` — Retina версия (32-44px)
- [ ] `build/entitlements.mac.plist` — присутствует и корректен
- [ ] Все иконки — правильный формат и размер

### Функциональность

- [ ] Движок переключения работает (RU ↔ EN)
- [ ] Словари загружаются (russianCore, englishCore, etc.)
- [ ] Отмена коррекции работает (двойной Ctrl/Cmd)
- [ ] Пауза работает (тройной Ctrl/Cmd)
- [ ] Inline Sensitive Mode активируется
- [ ] Paste Protection работает
- [ ] Настройки сохраняются в localStorage
- [ ] Словарь и исключения работают
- [ ] Тёмная/светлая тема переключается
- [ ] Статистика исправлений подсчитывается

### Документация

- [ ] `BUILD.md` актуален
- [ ] `QUICK_START.md` актуален
- [ ] `build/README.md` содержит инструкции по иконкам
- [ ] `ATTRIBUTIONS.md` содержит все лицензии используемых библиотек

## 🔨 Сборка

### Pre-build проверка

```bash
./scripts/pre-build-check.sh
```

- [ ] Все проверки пройдены (0 errors, 0 warnings)

### Universal Build (для публикации)

```bash
pnpm run electron:build:mac:universal
```

- [ ] Сборка завершена без ошибок
- [ ] `release/QwertySwitcher-2.0.0-universal.dmg` создан
- [ ] `release/QwertySwitcher-2.0.0-universal-mac.zip` создан
- [ ] Размер .dmg: ~120-150 MB (разумный для universal binary)

### Дополнительные сборки (опционально)

```bash
pnpm run electron:build:mac:arm64   # Apple Silicon
pnpm run electron:build:mac:x64     # Intel
pnpm run electron:build:all         # + Windows
```

## 🧪 Тестирование

### Базовые тесты

- [ ] .dmg монтируется без ошибок
- [ ] Установка в /Applications работает
- [ ] Приложение запускается (первый запуск)
- [ ] Запрос Accessibility доступа появляется
- [ ] После разрешения — переключение работает

### Функциональные тесты

- [ ] Переключение RU → EN (печатаем `ghbdtn` → `привет`)
- [ ] Переключение EN → RU (печатаем `руддщ` → `hello`)
- [ ] Отмена коррекции (двойной Ctrl) работает
- [ ] Пауза (тройной Ctrl) останавливает движок на 30 сек
- [ ] Добавление слов в словарь работает
- [ ] Добавление исключений работает
- [ ] Настройки сохраняются после перезапуска
- [ ] Тёмная тема применяется корректно

### Тесты на разных Mac

- [ ] **M1/M2/M3 Mac:** Запускается нативно (не через Rosetta)
  - Проверка: Finder → Программы → QwertySwitcher → Cmd+I → "Открывать в Rosetta" должен быть **неактивен**
- [ ] **Intel Mac:** Запускается без ошибок
- [ ] **macOS 10.13+**: Проверить на минимальной поддерживаемой версии

### Performance

- [ ] Загрузка приложения <2 секунд
- [ ] Переключение раскладки мгновенное (<50ms)
- [ ] Использование RAM: <100 MB (idle), <150 MB (active)
- [ ] CPU: <1% (idle), <5% (typing)

## 🔐 Подпись и нотаризация (для публичного релиза)

### ⚠️ Требуется Apple Developer ID ($99/год)

- [ ] Apple Developer account активен
- [ ] Developer ID Application сертификат получен
- [ ] Сертификат экспортирован в .p12

### Настройка переменных окружения

```bash
export CSC_LINK="/path/to/DeveloperID.p12"
export CSC_KEY_PASSWORD="certificate-password"
export APPLE_ID="your-apple-id@email.com"
export APPLE_APP_SPECIFIC_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="XXXXXXXXXX"
```

- [ ] Все переменные настроены
- [ ] App-specific password создан на appleid.apple.com

### Изменение конфигурации

В `electron-builder.yml`:

```diff
mac:
-  identity: null
+  # identity: автоматически найдётся через CSC_LINK
```

- [ ] `identity: null` удалён или закомментирован

### Повторная сборка с подписью

```bash
pnpm run electron:build:mac:universal
```

- [ ] Сборка выполнена без ошибок подписи
- [ ] В логе: "Notarizing app..." → "Notarization successful"
- [ ] .dmg файл подписан (проверить: `codesign -dv --verbose=4 /path/to/app`)

### Проверка нотаризации

```bash
spctl -a -vvv -t install /Applications/QwertySwitcher.app
```

Ожидаемый результат:
```
/Applications/QwertySwitcher.app: accepted
source=Notarized Developer ID
```

- [ ] Статус: `accepted`
- [ ] Source: `Notarized Developer ID`

### Тест на чистой системе

- [ ] Скачать .dmg через браузер (не через локальную сборку)
- [ ] Открыть .dmg — **без предупреждения "повреждён"**
- [ ] Установить приложение
- [ ] Первый запуск — **без предупреждения "из неизвестного источника"**
- [ ] Gatekeeper пропускает приложение

## 📦 Подготовка релиза

### GitHub Release (если используется)

- [ ] Создать git tag: `git tag v2.0.0`
- [ ] Push tag: `git push origin v2.0.0`
- [ ] Создать GitHub Release
- [ ] Загрузить файлы:
  - [ ] `QwertySwitcher-2.0.0-universal.dmg`
  - [ ] `QwertySwitcher-2.0.0-universal-mac.zip`
  - [ ] (опционально) arm64/x64 версии
  - [ ] `latest-mac.yml` (для auto-updater)
- [ ] Написать Release Notes (changelog)

### Release Notes шаблон

```markdown
# QwertySwitcher v2.0.0

## 🎉 Новое

- Полностью локальная работа без баз данных
- Мгновенное переключение раскладки RU ↔ EN
- Словарь 80 000+ слов с морфологическим анализом
- Универсальная сборка для M-чипов и Intel

## 🔧 Улучшения

- Оптимизация движка переключения
- Улучшенная CAPTCHA-эвристика
- Inline Sensitive Mode для защиты паролей

## 📦 Установка

**Системные требования:** macOS 10.13+

1. Скачайте `QwertySwitcher-2.0.0-universal.dmg`
2. Откройте .dmg и перетащите приложение в /Applications
3. Запустите приложение
4. Разрешите Accessibility доступ в Системных настройках

## 🔐 Безопасность

- ✅ Подписано Developer ID
- ✅ Нотаризировано Apple
- ✅ Работает локально, без передачи данных

---

**Размер:** 140 MB (Universal) | 70 MB (arm64/x64)
**SHA256:** [будет добавлен после сборки]
```

- [ ] Release Notes написаны
- [ ] Changelog актуален
- [ ] Ссылки рабочие

### Контрольные суммы

```bash
shasum -a 256 release/*.dmg > checksums.txt
```

- [ ] SHA256 хэши добавлены в Release Notes
- [ ] Файл `checksums.txt` приложен к релизу

## 🌐 Публикация

### Сайт (qwertyswitcher.ru)

- [ ] Обновить версию на главной
- [ ] Обновить ссылки на скачивание
- [ ] Обновить changelog
- [ ] Обновить скриншоты (если изменился UI)

### Социальные сети / форумы

- [ ] Анонс в Twitter/X
- [ ] Пост на Reddit (r/macapps, r/macsoftware)
- [ ] Тема на 4PDA (если распространяется в России)
- [ ] ProductHunt (опционально)

### Обновление статистики

- [ ] Установить Google Analytics / Plausible (privacy-friendly)
- [ ] Отслеживать количество скачиваний

## ✅ После релиза

- [ ] Мониторить GitHub Issues / email поддержки
- [ ] Собрать отзывы от первых пользователей
- [ ] Исправить критические баги → hotfix релиз
- [ ] Запланировать следующий релиз (v2.1.0)

---

## 🚨 Критические проверки

**НЕ ПУБЛИКОВАТЬ** если:

- ❌ Приложение крашится при запуске
- ❌ Переключение раскладки не работает
- ❌ На M1 Mac требуется Rosetta (universal binary не работает)
- ❌ .dmg повреждён или не открывается
- ❌ Нет нотаризации (для публичного релиза)
- ❌ Используются placeholder данные в коде

---

**Версия чек-листа:** 1.0  
**Последнее обновление:** 19 февраля 2026
