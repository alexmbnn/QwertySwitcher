# QwertySwitcher

**Интеллектуальный переключатель раскладки клавиатуры RU ↔ EN для macOS, Windows и Linux**

<div align="center">

![Version](https://img.shields.io/badge/version-2.0.0-blue)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)
![License](https://img.shields.io/badge/license-MIT-green)

Аналог Punto Switcher с полностью локальной работой

</div>

---

## 🎯 Возможности

- ⚡ **Мгновенное переключение раскладки** — автоматическое определение и исправление текста в неправильной раскладке
- 📚 **Словарь 80 000+ слов** — морфологический анализ, биграммы, покрытие до 100 000 словоформ
- 🧠 **Интеллектуальный движок** — стемминг, learning profile, CAPTCHA-эвристика
- 🔒 **Полностью локально** — без облаков, баз данных, телеметрии
- 🎨 **Современный UI** — светлая/тёмная тема, frameless окно 600×600
- 🚀 **Нативная производительность** — глобальный хук через `uiohook-napi`

## 📦 Установка

### macOS

**Системные требования:** macOS 10.13+

1. Скачайте [**QwertySwitcher-2.0.0-universal.dmg**](https://github.com/qwertyswitcher/qwertyswitcher/releases/latest)
2. Откройте `.dmg` и перетащите приложение в `/Applications`
3. Запустите приложение
4. Разрешите **Accessibility доступ** в Системных настройках

**Универсальная сборка** работает на:
- ✅ Apple Silicon (M1, M2, M3, M4)
- ✅ Intel (x64)

### Windows

_Coming soon..._

### Linux

_Coming soon..._

## 🚀 Быстрый старт (разработка)

```bash
# Установка зависимостей
pnpm install

# Запуск в режиме разработки
pnpm run electron:dev

# Сборка Universal .dmg (macOS)
pnpm run electron:build:mac:universal
```

📖 **Подробнее:** [`QUICK_START.md`](./QUICK_START.md) • [`BUILD.md`](./BUILD.md) • [`COMMANDS.md`](./COMMANDS.md)

## ⚙️ Функции

### Автопереключение раскладки

```
Печатаете: "ghbdtn"    →  Исправляется: "привет"
Печатаете: "руддщ"     →  Исправляется: "hello"
```

### Управление

- **Отмена коррекции:** `Ctrl` + `Ctrl` (двойное нажатие)
- **Пауза движка:** `Ctrl` + `Ctrl` + `Ctrl` (тройное нажатие, 30 сек)
- **Автоисключение:** Повторно ввести слово → добавится в исключения

### Защита конфиденциальности

- 🔐 **Inline Sensitive Mode** — автоматическая заморозка при вводе паролей (~60 триггерных слов)
- 🛡️ **CAPTCHA-эвристика** — приостановка анализа при обнаружении паролеподобного ввода
- 📋 **Paste Protection** — очистка буфера + заморозка на 1 сек при `Ctrl+V`

### Пользовательский словарь

- ➕ **Добавление слов** — расширяйте словарь под свои нужды
- 🚫 **Исключения** — слова, которые движок не должен исправлять
- 🤖 **Автообучение** — система запоминает частоту использования слов

## 🏗️ Технологии

- **Frontend:** React 18 + TypeScript + Tailwind CSS v4
- **Desktop:** Electron (frameless window)
- **Keyboard Hook:** `uiohook-napi` (нативный модуль)
- **Build:** electron-builder (Universal Binary для macOS)
- **Словари:** ~15K+ лемм + морфологические формы

## 🎨 Дизайн

- **Акцентный цвет:** `#4ADE80` (зелёный)
- **Hover:** `#3CC972` (тёмный зелёный)
- **Темы:** Light + Dark mode (системная тема)
- **Окно:** 600×600 px, frameless, draggable titlebar
- **Шрифт:** Inter, system-ui fallback

## 📂 Структура проекта

```
qwerty-switcher/
├── electron/                    # Electron main/preload процессы
│   ├── main.cjs                # Main process
│   └── preload.cjs             # Preload script
├── src/
│   ├── app/
│   │   ├── App.tsx             # Главный компонент
│   │   ├── components/         # React компоненты
│   │   │   ├── SettingsPanel.tsx
│   │   │   ├── DictionaryPanel.tsx
│   │   │   ├── PrivacyPolicy.tsx
│   │   │   └── ...
│   │   └── utils/              # Логика приложения
│   │       ├── switcherEngine.ts     # Движок переключения
│   │       ├── nativeBridge.ts       # uiohook интеграция
│   │       ├── learningProfile.ts    # Профиль обучения
│   │       └── dictionaries/         # Словари RU/EN
│   └── styles/                 # CSS стили
├── build/                      # Ресурсы сборки
│   ├── icon.icns              # macOS иконка
│   ├── trayTemplate.png       # Иконка трея
│   └── entitlements.mac.plist # macOS permissions
├── scripts/                    # Вспомогательные скрипты
│   ├── build-dmg.sh           # Сборка .dmg
│   ├── generate-icons.sh      # Генерация иконок
│   └── pre-build-check.sh     # Pre-build проверки
├── electron-builder.yml        # Конфигурация electron-builder
└── package.json
```

## 🔧 Сборка

### macOS Universal Binary

Один `.dmg` для M-чипов и Intel:

```bash
pnpm run electron:build:mac:universal
```

**Результат:**
- `release/QwertySwitcher-2.0.0-universal.dmg` (~140 MB)
- `release/QwertySwitcher-2.0.0-universal-mac.zip` (portable)

### Отдельные архитектуры

```bash
# Только Apple Silicon (M1/M2/M3)
pnpm run electron:build:mac:arm64

# Только Intel
pnpm run electron:build:mac:x64
```

### Все платформы

```bash
# macOS + Windows
pnpm run electron:build:all
```

📖 **Подробнее:** [`BUILD.md`](./BUILD.md)

## 📋 Документация

| Файл | Описание |
|------|----------|
| [`QUICK_START.md`](./QUICK_START.md) | Быстрый старт сборки |
| [`BUILD.md`](./BUILD.md) | Полная инструкция по сборке |
| [`COMMANDS.md`](./COMMANDS.md) | Все команды (разработка, сборка, публикация) |
| [`RELEASE_CHECKLIST.md`](./RELEASE_CHECKLIST.md) | Чек-лист релиза |
| [`build/README.md`](./build/README.md) | Ресурсы сборки (иконки) |
| [`build/ICONS_GUIDE.md`](./build/ICONS_GUIDE.md) | Дизайн иконок |

## 🧪 Тестирование

```bash
# Запуск в режиме разработки
pnpm run electron:dev

# Pre-build проверки
./scripts/pre-build-check.sh

# Сборка и тест .dmg
pnpm run electron:build:mac:universal
open release/QwertySwitcher-2.0.0-universal.dmg
```

## 🛡️ Безопасность и приватность

### Для пользователей:
- ✅ **100% локальная работа** — нет интернет-запросов, облачных серверов
- ✅ **Не сохраняет тексты** — анализ только в памяти
- ✅ **Не собирает пароли** — автоматическая пауза при обнаружении («Добро пожаловать», «Welcome», «Password», и др.)
- ✅ **Без телеметрии** — никакой аналитики, трекеров, cookie
- ✅ **Code Integrity Check** — детектит модификации и пиратские копии

### Защита от подделок:
- 🔐 **Обфускация кода** — защита от реверс-инжиниринга
- 🔒 **Watermark** — скрытая метка для детекта пиратов
- 📝 **SHA256 checksums** — проверка подлинности на [qwertyswitcher.ru](https://qwertyswitcher.ru)

📖 **Подробнее:** Политика конфиденциальности в приложении

## 💰 Лицензия и донаты

**Лицензия:** Proprietary — бесплатно для личного использования

**Поддержать разработчика:**
- ❤️ Донаты: [qwertyswitcher.ru/donate](https://qwertyswitcher.ru/donate)
- ⭐ Поставить звезду на GitHub
- 📣 Рассказать друзьям

Приложение бесплатное и таким останется. Монетизация только через добровольные донаты.

## 🤝 Вклад в проект

Приветствуются:
- 🐛 Баг-репорты
- 💡 Предложения функций
- 🌍 Переводы (i18n)
- 📝 Улучшение документации
- 🎨 Дизайн иконок / UI

**Как помочь:**
1. Fork репозиторий
2. Создайте feature branch (`git checkout -b feature/amazing-feature`)
3. Commit изменения (`git commit -m 'Add amazing feature'`)
4. Push в branch (`git push origin feature/amazing-feature`)
5. Откройте Pull Request

## 📞 Поддержка

- **Email:** support@qwertyswitcher.ru
- **Конфиденциальность:** privacy@qwertyswitcher.ru
- **Website:** [qwertyswitcher.ru](https://qwertyswitcher.ru)
- **Issues:** [GitHub Issues](https://github.com/qwertyswitcher/qwertyswitcher/issues)

## 🗺️ Roadmap

### v2.1.0 (планируется)

- [ ] Windows сборка (.exe installer)
- [ ] Linux сборка (.deb, .rpm, AppImage)
- [ ] Автообновления (electron-updater)
- [ ] Статистика в реальном времени (графики)
- [ ] Экспорт/импорт настроек

### v2.2.0

- [ ] Плагины / расширения API
- [ ] i18n (English, Ukrainian, Belarusian)
- [ ] Кастомизация горячих клавиш
- [ ] Синхронизация словаря через облако (опционально)

## 📜 История версий

### v2.0.0 (текущая)

- ✨ Полностью локальная работа без Supabase
- ✨ Universal Binary для macOS (M-чипы + Intel)
- ✨ Словарь 80 000+ слов
- ✨ Inline Sensitive Mode + CAPTCHA-эвристика
- ✨ Paste Protection
- 🐛 Исправлены все Babel parser ошибки (template strings с `#`)
- 🎨 Новый дизайн UI (светлая/тёмная тема)

## 🙏 Благодарности

- **Inspiration:** Punto Switcher, Punto (macOS)
- **Libraries:** Electron, React, Tailwind CSS, uiohook-napi
- **Icons:** Lucide React
- **Fonts:** Inter

## 📄 Лицензия

MIT License — см. [`LICENSE`](./LICENSE)

---

<div align="center">

**Сделано с ❤️ в России**

[Сайт](https://qwertyswitcher.ru) • [GitHub](https://github.com/qwertyswitcher/qwertyswitcher) • [Поддержать](https://qwertyswitcher.ru/donate)

© 2026 QwertySwitcher • v2.0.0

</div>