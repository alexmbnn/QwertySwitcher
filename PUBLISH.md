# QwertySwitcher — Публикация защищённой сборки

Пошаговая инструкция по сборке и публикации защищённой версии QwertySwitcher.

---

## ✅ Pre-flight чек-лист

Перед публикацией убедитесь:

- [ ] Версия обновлена в `package.json` → `"version": "2.0.0"`
- [ ] Код протестирован (`pnpm run electron:dev`)
- [ ] Все изменения закоммичены в Git
- [ ] Обновлён `CHANGELOG.md`
- [ ] Проверена работа на целевых платформах

---

## 🔐 Шаг 1: Безопасная сборка

### macOS Universal Binary

```bash
# Установить зависимости (если ещё не установлены)
pnpm install

# Сборка с обфускацией
pnpm run electron:build:mac:universal:secure

# Это выполнит:
# 1. vite build → dist/
# 2. obfuscate-build.sh → обфускация кода
# 3. electron-builder → .dmg
```

**Время:** ~5-7 минут

**Результат:**
```
release/
├── QwertySwitcher-2.0.0-universal.dmg     ← Основной файл
├── QwertySwitcher-2.0.0-universal-mac.zip ← Portable версия
└── latest-mac.yml                          ← Для auto-updater (будущее)
```

### Windows

```bash
pnpm run electron:build:win:secure
```

**Результат:**
```
release/
└── QwertySwitcher Setup 2.0.0.exe
```

### Все платформы

```bash
pnpm run electron:build:all:secure
```

---

## 🧪 Шаг 2: Проверка сборки

### macOS

```bash
# Смонтировать .dmg
open release/QwertySwitcher-2.0.0-universal.dmg

# Установить в /Applications
# Перетащить QwertySwitcher.app → Applications

# Запустить
open /Applications/QwertySwitcher.app

# Проверки:
# ✅ Приложение запускается без ошибок
# ✅ Integrity check пройден (нет диалога ошибки)
# ✅ Переключение раскладки работает
# ✅ Защита паролей активируется на "Добро пожаловать"
```

### Windows

```bash
# Запустить инсталлер
start release/QwertySwitcher\ Setup\ 2.0.0.exe

# Проверки:
# ✅ Windows SmartScreen (будет предупреждение — это нормально без подписи)
# ✅ Установка завершена
# ✅ Приложение запускается
# ✅ uiohook-napi работает (переключение раскладки)
```

---

## 📋 Шаг 3: Генерация контрольных сумм

```bash
# Генерация SHA256 хешей
./scripts/generate-checksums.sh

# Результат: release/checksums.txt
cat release/checksums.txt
```

**Пример вывода:**
```
a3f5e8d2c1b4567890abcdef1234567890abcdef1234567890abcdef12345678  QwertySwitcher-2.0.0-universal.dmg
b2e4f7a8c3d5678901bcdef2345678901bcdef2345678901bcdef234567890  QwertySwitcher Setup 2.0.0.exe
```

**Эти хеши нужно опубликовать на сайте** для проверки подлинности.

---

## 🌐 Шаг 4: Загрузка на сайт

### Структура на qwertyswitcher.ru

```
https://qwertyswitcher.ru/
├── downloads/
│   ├── QwertySwitcher-2.0.0-universal.dmg
│   ├── QwertySwitcher-Setup-2.0.0.exe
│   └── checksums.txt
└── verify/
    └── index.html   ← Инструкция по проверке подлинности
```

### Пример страницы проверки подлинности

```html
<!-- /verify/index.html -->
<h2>Проверка подлинности QwertySwitcher</h2>

<h3>macOS</h3>
<pre><code>shasum -a 256 ~/Downloads/QwertySwitcher-2.0.0-universal.dmg</code></pre>
<p>Должен совпадать с: <code>a3f5e8d2c1b4567890abcdef1234567890abcdef1234567890abcdef12345678</code></p>

<h3>Windows</h3>
<pre><code>certutil -hashfile "C:\Users\%USERNAME%\Downloads\QwertySwitcher Setup 2.0.0.exe" SHA256</code></pre>
<p>Должен совпадать с: <code>b2e4f7a8c3d5678901bcdef2345678901bcdef2345678901bcdef234567890</code></p>

<h3>Что делать если хеш НЕ совпадает?</h3>
<p>❌ <strong>НЕ ЗАПУСКАЙТЕ файл!</strong> Возможно это модифицированная копия с вирусом.</p>
<p>✅ Скачайте заново с <a href="https://qwertyswitcher.ru">официального сайта</a>.</p>
```

---

## 📝 Шаг 5: Описание релиза

### Создать GitHub Release (опционально)

```bash
# Создать tag
git tag v2.0.0
git push origin v2.0.0

# Создать релиз на GitHub
# https://github.com/qwertyswitcher/qwertyswitcher/releases/new
```

**Заголовок:** QwertySwitcher v2.0.0 — Защищённая сборка

**Описание:**
```markdown
## 🎉 Новое в v2.0.0

- ✅ Защита от реверс-инжиниринга (обфускация кода)
- ✅ Code Integrity Check (детект модификаций)
- ✅ Улучшенная защита паролей ("Добро пожаловать", "Welcome")
- ✅ Proprietary License (защита IP)
- ✅ Universal Binary для macOS (M-чипы + Intel)

## 📦 Установка

### macOS (10.13+)

1. Скачайте [QwertySwitcher-2.0.0-universal.dmg](...)
2. Откройте .dmg и перетащите в /Applications
3. Запустите приложение
4. Разрешите Accessibility доступ в Системных настройках

### Windows (10/11)

1. Скачайте [QwertySwitcher Setup 2.0.0.exe](...)
2. Запустите установщик
3. Разрешите в Windows SmartScreen ("Подробнее" → "Выполнить в любом случае")
4. Следуйте инструкциям установщика

## 🔐 Проверка подлинности

### SHA256 Checksums

**macOS:**
```
a3f5e8d2c1b4567890abcdef1234567890abcdef1234567890abcdef12345678
```

**Windows:**
```
b2e4f7a8c3d5678901bcdef2345678901bcdef2345678901bcdef234567890
```

Инструкция по проверке: [qwertyswitcher.ru/verify](https://qwertyswitcher.ru/verify)

## 📊 Размеры

| Платформа | Размер |
|-----------|--------|
| macOS Universal | 145 MB |
| macOS arm64 | 72 MB |
| macOS x64 | 73 MB |
| Windows x64 | 85 MB |

## 🛡️ Безопасность

- ✅ Ad-hoc подпись (macOS)
- ⚠️ Без Windows Code Signing (SmartScreen будет предупреждать)
- ✅ Открытый исходный код (можно проверить)
- ✅ Полностью локальная работа (без интернета)

## 📞 Поддержка

- Email: support@qwertyswitcher.ru
- Сайт: https://qwertyswitcher.ru
- Донаты: https://qwertyswitcher.ru/donate
```

---

## 💰 Шаг 6: Настройка донатов

### Добавить на сайт

```html
<!-- qwertyswitcher.ru/donate -->
<h2>Поддержать разработку</h2>
<p>QwertySwitcher — бесплатное приложение, которое будет таким всегда.</p>
<p>Донаты помогают:</p>
<ul>
  <li>Оплатить Apple Developer ID ($99/год) для подписи macOS</li>
  <li>Оплатить Windows Code Signing ($300/год) для подписи .exe</li>
  <li>Покрыть расходы на хостинг и домен</li>
  <li>Мотивировать разработку новых функций</li>
</ul>

<h3>Способы поддержки</h3>
<ul>
  <li>��� Boosty: <a href="https://boosty.to/qwertyswitcher">boosty.to/qwertyswitcher</a></li>
  <li>💳 Patreon: <a href="https://patreon.com/qwertyswitcher">patreon.com/qwertyswitcher</a></li>
  <li>🪙 Криптовалюта: [адрес BTC/ETH]</li>
  <li>⭐ GitHub Stars (моральная поддержка)</li>
</ul>
```

---

## 📊 Шаг 7: Мониторинг

### Google Alerts для детекта пиратства

Настроить оповещения:
- "QwertySwitcher crack"
- "QwertySwitcher download"
- "QwertySwitcher торрент"
- "QwertySwitcher cracked"

### Проверка торрентов

Раз в месяц проверять:
- RuTracker.org
- Torrents.ru
- The Pirate Bay
- 4PDA

**Если нашли пиратскую копию:**
1. Проверить watermark (`QS2026-AUTHENTIC-BUILD-f8e3a4c2d1b9`)
2. Если watermark изменён → это модифицированная версия
3. Отправить DMCA takedown (если содержит вирусы)

---

## 🔄 Обновления

### Как выпустить патч (v2.0.1)

```bash
# 1. Внести изменения
# 2. Обновить версию в package.json
# 3. Восстановить оригинальный код (если обфусцирован)
./scripts/restore-from-backup.sh

# 4. Пересобрать
pnpm run electron:build:mac:universal:secure

# 5. Генерация checksums
./scripts/generate-checksums.sh

# 6. Публикация
```

---

## ⚠️ Частые ошибки

### ❌ Windows SmartScreen блокирует

**Это НОРМАЛЬНО** без Code Signing сертификата.

**Решение для пользователей:**
1. Кликнуть "Подробнее"
2. Кликнуть "Выполнить в любом случае"
3. Проверить SHA256 checksum

**Решение для разработчика:**
- Купить Authenticode сертификат ($100-300/год)
- Подписать .exe

### ❌ macOS: "Приложение повреждено"

**Решение:**
```bash
# Удалить карантин
xattr -cr /Applications/QwertySwitcher.app
```

### ❌ Обфускация сломала код

```bash
# Восстановить оригинал
./scripts/restore-from-backup.sh

# Уменьшить агрессивность обфускации
# Открыть scripts/obfuscate-build.sh
# Изменить параметры
```

---

## 📞 Контакты

- **Email:** support@qwertyswitcher.ru
- **Сайт:** https://qwertyswitcher.ru
- **GitHub:** https://github.com/qwertyswitcher/qwertyswitcher

---

**Удачной публикации! 🚀**
