# QwertySwitcher — Setup Instructions

## 🚀 Первоначальная настройка после клонирования

### 1. Установка зависимостей

```bash
pnpm install
```

### 2. Сделать скрипты исполняемыми

```bash
chmod +x scripts/obfuscate-build.sh
chmod +x scripts/restore-from-backup.sh
chmod +x scripts/generate-checksums.sh
chmod +x scripts/build-dmg.sh
chmod +x scripts/build-exe.sh
chmod +x scripts/pre-build-check.sh
```

### 3. Проверка работы в dev-режиме

```bash
pnpm run electron:dev
```

### 4. Тестовая сборка (без обфускации)

```bash
pnpm run electron:build:mac:universal
```

### 5. Безопасная сборка (с обфускацией)

```bash
pnpm run electron:build:mac:universal:secure
```

---

## ✅ Готово!

Теперь можно приступать к разработке или публикации.

📖 См. также:
- [`BUILD_SECURE.md`](./BUILD_SECURE.md) — детальная документация по безопасной сборке
- [`PUBLISH.md`](./PUBLISH.md) — инструкция по публикации
- [`COMMANDS.md`](./COMMANDS.md) — все доступные команды
