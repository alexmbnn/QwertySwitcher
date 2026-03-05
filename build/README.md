# Build Resources

Эта папка содержит ресурсы, необходимые для сборки QwertySwitcher.

## Требуемые файлы

### ✅ Обязательные

- **icon.icns** — Иконка приложения для macOS (1024×1024)
- **entitlements.mac.plist** — Права доступа для macOS sandbox

### ⚠️ Рекомендуемые

- **trayTemplate.png** — Иконка трея macOS (16×16 или 22×22, монохромная)
- **trayTemplate@2x.png** — Retina версия (32×32 или 44×44)

### 📝 Опциональные

- **icon.ico** — Иконка для Windows (256×256)
- **background.png** — Фон DMG установщика (540×380)

## Создание иконок

### macOS Icon (.icns)

Из PNG 1024×1024:

```bash
# Автоматическая генерация через iconutil
mkdir icon.iconset
for size in 16 32 128 256 512; do
  sips -z $size $size icon-1024.png --out icon.iconset/icon_${size}x${size}.png
done
iconutil -c icns icon.iconset -o icon.icns
mv icon.icns build/
rm -rf icon.iconset
```

Или используйте онлайн: https://cloudconvert.com/png-to-icns

### Tray Icon (Template Image)

**Требования для macOS:**
- Монохромная чёрная иконка на прозрачном фоне
- Без сглаживания (antialiasing) на краях
- PNG с альфа-каналом
- Простой дизайн (иконка будет 16-22px в системном трее)

**Размеры:**
- `trayTemplate.png` — 22×22 px (или 16×16)
- `trayTemplate@2x.png` — 44×44 px (или 32×32)

macOS автоматически применит правильный цвет в зависимости от темы.

**Пример создания:**

```bash
# Из SVG (используя ImageMagick)
convert -background none -density 300 tray-icon.svg -resize 22x22 trayTemplate.png
convert -background none -density 300 tray-icon.svg -resize 44x44 trayTemplate@2x.png

# Или из PNG
sips -z 22 22 source.png --out trayTemplate.png
sips -z 44 44 source.png --out trayTemplate@2x.png
```

## Формат файлов

```
build/
├── icon.icns                    # macOS app icon (ICNS format)
├── icon.ico                     # Windows app icon (ICO format)
├── entitlements.mac.plist       # macOS sandbox entitlements (XML)
├── trayTemplate.png             # macOS tray icon 1x (PNG, monochrome)
├── trayTemplate@2x.png          # macOS tray icon 2x Retina (PNG, monochrome)
└── background.png               # Optional DMG background (PNG)
```

## Проверка перед сборкой

Запустите чек-лист:

```bash
./scripts/pre-build-check.sh
```

## Дизайн Guidelines

### App Icon
- **Стиль**: Современный, плоский или с лёгким градиентом
- **Форма**: Скруглённый квадрат (macOS применит скругление автоматически)
- **Цвета**: Акцентный `#4ADE80`, фон тёмный или градиент
- **Текст**: Крупная буква "Q" в стиле Gotham Pro Black

### Tray Icon
- **Стиль**: Минималистичный, узнаваемый силуэт
- **Детали**: Минимум деталей (будет 16-22px)
- **Символ**: Упрощённая буква "Q" или символ переключения (⇄)
- **Состояния**: Один дизайн (цвет меняется автоматически)

## Ссылки

- [Apple HIG — App Icons](https://developer.apple.com/design/human-interface-guidelines/app-icons)
- [macOS Tray Icons](https://developer.apple.com/design/human-interface-guidelines/windows-and-views#Menu-bar-extras)
- [iconutil man page](https://ss64.com/osx/iconutil.html)

---

**Примечание:** Текущая конфигурация не требует подписи кода (для локальной сборки). Для публичного распространения через интернет потребуется Apple Developer ID сертификат и нотаризация.