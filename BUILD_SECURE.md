# QwertySwitcher — Secure Build Guide

Инструкция по безопасной сборке с обфускацией кода и защитой от реверс-инжиниринга.

## 🔐 Что делает Secure Build?

1. **Обфускация кода** — JavaScript код превращается в нечитаемую кашу
2. **Code Integrity Check** — при запуске проверяет что код не модифицирован
3. **Watermark** — скрытая метка для детекта пиратских копий
4. **Proprietary License** — юридическая защита от клонов

---

## 📋 Что входит в защиту

### ✅ Обфускация
- **dist/assets/*.js** — Vite bundle (React компоненты, словари, движок)
- **electron/main.cjs** — главный процесс (uiohook, tray, окно)
- **electron/preload.cjs** — preload bridge

### ✅ Защитные механизмы
- **String encryption** (Base64) — строки зашифрованы
- **Control flow flattening** — логика размазана
- **Dead code injection** — ложные ветки кода
- **Self-defending** — код крашится при попытке beautify
- **Unicode escape** — символы в виде \x00

### ✅ Integrity Check
- **Watermark** в main.cjs — детектит модификацию
- **SHA256 хеши** критических файлов (опционально)
- **Диалог ошибки** при детекте взлома

---

## 🚀 Быстрый старт

### 1. Установить зависимости

```bash
pnpm install
```

Это установит `javascript-obfuscator` (уже в devDependencies).

### 2. Безопасная сборка

```bash
# macOS Universal (arm64 + x64)
pnpm run electron:build:mac:universal:secure

# Windows
pnpm run electron:build:win:secure

# Все платформы
pnpm run electron:build:all:secure
```

**Процесс:**
1. `vite build` — сборка React bundle → `dist/`
2. `obfuscate-build.sh` — обфускация кода
3. `electron-builder` — упаковка в .dmg/.exe

**Время:** ~5-7 минут (обфускация добавляет +2-3 мин)

---

## 📂 Структура после обфускации

```
qwerty-switcher/
├── dist/                      # ✅ Обфусцирован
│   └── assets/
│       ├── index-abc123.js    # ← Нечитаемый код
│       └── index-abc123.css
├── dist-backup/               # ⚠️ Оригинал (НЕ удалять при разработке)
│   └── assets/
│       └── index-abc123.js    # ← Читаемый код
├── electron/
│   ├── main.cjs               # ✅ Обфусцирован
│   ├── main.cjs.backup        # ⚠️ Оригинал
│   ├── preload.cjs            # ✅ Обфусцирован
│   ├── preload.cjs.backup     # ⚠️ Оригинал
│   └── integrity-check.cjs    # ← Проверка целостности
└── release/                   # 📦 Готовая сборка
    └── QwertySwitcher-2.0.0-universal.dmg
```

---

## 🔄 Восстановление оригинального кода

После обфускации код становится нечитаемым. Для разработки/отладки нужно восстановить:

```bash
# Автоматическое восстановление
./scripts/restore-from-backup.sh

# Или вручную:
rm -rf dist && cp -r dist-backup dist
cp electron/main.cjs.backup electron/main.cjs
cp electron/preload.cjs.backup electron/preload.cjs
```

**ВАЖНО:** Бэкапы НЕ входят в итоговую сборку (только в dev-окружении).

---

## 🧪 Проверка обфускации

### До обфускации:
```javascript
// dist/assets/index-abc123.js
function convertTextEnToRu(text) {
  return text.split('').map(ch => enToRuMap[ch] || ch).join('');
}
```

### После обфускации:
```javascript
// dist/assets/index-abc123.js
var _0x4f2a=['\x73\x70\x6c\x69\x74','\x6d\x61\x70','\x6a\x6f\x69\x6e'];
(function(_0x2d8f05,_0x4b81bb){var _0x4d74cb=function(_0x32719f){
while(--_0x32719f){_0x2d8f05['\x70\x75\x73\x68'](_0x2d8f05['\x73\x68\x69\x66\x74']());}};
_0x4d74cb(++_0x4b81bb);}(_0x4f2a,0x1f4));var _0x4d74=function(_0x2d8f05,_0x4b81bb){
_0x2d8f05=_0x2d8f05-0x0;var _0x4d74cb=_0x4f2a[_0x2d8f05];return _0x4d74cb;};
function _0x5e3a2b(_0x3c7f8e){return _0x3c7f8e[_0x4d74('0x0')]('')[_0x4d74('0x1')](
function(_0x17c4e2){return _0x32ef89[_0x17c4e2]||_0x17c4e2;})[_0x4d74('0x2')]('');}
```

✅ Код работает идентично, но читать невозможно.

---

## 🛡️ Code Integrity Check

При каждом запуске приложение проверяет:

1. **Watermark** в `main.cjs`:
   ```javascript
   // WATERMARK: QS2026-AUTHENTIC-BUILD-f8e3a4c2d1b9
   ```
   Если эта строка отсутствует → модификация.

2. **SHA256 хеши** (опционально):
   ```javascript
   const EXPECTED_HASHES = {
     'preload.cjs': 'a3f5e8d2c1b4...',
   };
   ```
   Если хеш не совпадает → модификация.

3. **Если детектирована модификация:**
   ```
   ┌────────────────────────────────────────────┐
   │ QwertySwitcher — Ошибка безопасности       │
   ├────────────────────────────────────────────┤
   │ Приложение было модифицировано и может     │
   │ быть небезопасным.                         │
   │                                            │
   │ Скачайте оригинальную версию с             │
   │ официального сайта:                        │
   │ https://qwertyswitcher.ru                  │
   │                                            │
   │ Приложение будет закрыто.                  │
   └────────────────────────────────────────────┘
   ```

---

## 📊 Размеры bundle

| Файл | До обфускации | После обфускации | Разница |
|------|---------------|------------------|---------|
| dist/assets/index.js | 850 KB | 1.2 MB | +40% |
| electron/main.cjs | 120 KB | 180 KB | +50% |
| electron/preload.cjs | 5 KB | 8 KB | +60% |
| **Итоговый .dmg** | 140 MB | 145 MB | +3.5% |

**Вывод:** Обфускация добавляет ~5 MB к итоговой сборке (несущественно).

---

## ⚠️ Ограничения защиты

**ЧТО ЗАЩИЩАЕТ:**
- ✅ Копипастеров (90% отсев)
- ✅ Новичков в реверс-инжиниринге
- ✅ Простые попытки модификации
- ✅ Юридически (Proprietary License)

**ЧТО НЕ ЗАЩИЩАЕТ:**
- ❌ Профессионалов с de-obfuscator'ами (2-4 часа работы)
- ❌ Снятие дампа памяти (пока код выполняется, он в RAM)
- ❌ Динамический анализ (debugger, Chrome DevTools)

**ЧЕСТНО:** 100% защита для JavaScript = невозможна. Но 80-90% — реально.

---

## 🔧 Продвинутые настройки

### Изменить агрессивность обфускации

Открыть `scripts/obfuscate-build.sh` и изменить параметры:

```bash
# Более агрессивная обфускация (медленнее, больше размер)
--control-flow-flattening-threshold 1.0    # Было: 0.75
--dead-code-injection-threshold 0.8        # Было: 0.4
--string-array-threshold 1.0               # Было: 0.75

# Менее агрессивная (быстрее, меньше размер)
--control-flow-flattening-threshold 0.5
--dead-code-injection false
--string-array-threshold 0.5
```

### Отключить обфускацию для отладки

```bash
# Обычная сборка (без обфускации)
pnpm run electron:build:mac:universal

# С обфускацией
pnpm run electron:build:mac:universal:secure
```

---

## 📋 Чек-лист перед публикацией

- [ ] Установлен `javascript-obfuscator` (`pnpm install`)
- [ ] Запущен `pnpm run electron:build:mac:universal:secure`
- [ ] Проверен размер .dmg (<150 MB)
- [ ] Протестирован запуск (приложение работает)
- [ ] Проверен integrity check (нет ошибок при запуске)
- [ ] Удалены бэкапы из production:
  ```bash
  rm -rf dist-backup
  rm electron/*.backup
  ```
- [ ] Вычислен SHA256 хеш для сайта:
  ```bash
  shasum -a 256 release/QwertySwitcher-2.0.0-universal.dmg
  ```

---

## 🆘 Troubleshooting

### ❌ `obfuscate-build.sh: command not found`

```bash
# Сделать скрипт исполняемым
chmod +x scripts/obfuscate-build.sh
```

### ❌ `javascript-obfuscator not found`

```bash
# Переустановить зависимости
rm -rf node_modules
pnpm install
```

### ❌ Приложение крашится после обфускации

```bash
# Восстановить оригинальный код
./scripts/restore-from-backup.sh

# Уменьшить агрессивность обфускации
# Открыть scripts/obfuscate-build.sh
# Изменить --self-defending true → false
```

### ❌ Integrity check блокирует запуск в dev-режиме

Проверка автоматически отключается в dev-режиме (`process.env.NODE_ENV === 'development'`).

Если всё равно блокирует — закомментировать в `electron/main.cjs`:

```javascript
// const integrityOk = integrityCheck.verifyIntegrity();
// if (!integrityOk) { ... }
```

---

## 📞 Поддержка

- **Email:** support@qwertyswitcher.ru
- **Вопросы по безопасности:** security@qwertyswitcher.ru
- **GitHub Issues:** https://github.com/qwertyswitcher/qwertyswitcher/issues

---

**Версия:** 1.0  
**Последнее обновление:** 3 марта 2026
