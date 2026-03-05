// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Electron Main Process
// Frameless 600x600 window, system tray с меню, uiohook-napi
// Файл .cjs — работает с require() даже при "type": "module" в package.json
// WATERMARK: QS2026-AUTHENTIC-BUILD-f8e3a4c2d1b9
// ═══════════════════════════════════════════════════════════════════════

const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell, safeStorage, systemPreferences, dialog } = require('electron');
const { clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

// ─── Code Integrity Check ────────────────────────────────────────────
const integrityCheck = require('./integrity-check.cjs');

// ─── Глобальные переменные ───────────────────────────────────────────

let mainWindow = null;
let tray = null;
let hookRunning = false;
let isEngineEnabled = false;
let isEnginePaused = false;
let accessibilityGranted = false;
let isCorrecting = false; // Флаг: идёт коррекция, игноировать собственные нажатия
let convertHotkeyParsed = null; // { keycode, ctrl, shift, alt, meta } — заполняется через parseConvertHotkey()

// ─── PERFORMANCE FIX v2.0.4: подавление избыточных process spawn ────
// Кэш последнего результата im-select — не спавним если ничего не менялось
let lastImSelectResult = null;
let lastImSelectTime = 0;
const IM_SELECT_CACHE_TTL = 800; // 800ms — не спавнить im-select чаще
// Счётчик живых child_process — глобальный throttle
let activeChildProcesses = 0;
const MAX_CONCURRENT_CHILD_PROCESSES = 3;

// ─── Карты символов для конвертации выделенного текста ──────────────
// Дублирование из switcherEngine.ts, т.к. main process не может импортировать TS.
const enToRuMap = {
  'q': 'й', 'w': 'ц', 'e': 'у', 'r': 'к', 't': 'е', 'y': 'н', 'u': 'г',
  'i': 'ш', 'o': 'щ', 'p': 'з', '[': 'х', ']': 'ъ', 'a': 'ф', 's': 'ы',
  'd': 'в', 'f': 'а', 'g': 'п', 'h': 'р', 'j': 'о', 'k': 'л', 'l': 'д',
  ';': 'ж', "'": 'э', 'z': 'я', 'x': 'ч', 'c': 'с', 'v': 'м', 'b': 'и',
  'n': 'т', 'm': 'ь', ',': 'б', '.': 'ю', '/': '.',
  'Q': 'Й', 'W': 'Ц', 'E': 'У', 'R': 'К', 'T': 'Е', 'Y': 'Н', 'U': 'Г',
  'I': 'Ш', 'O': 'Щ', 'P': 'З', '{': 'Х', '}': 'Ъ', 'A': 'Ф', 'S': 'Ы',
  'D': 'В', 'F': 'А', 'G': 'П', 'H': 'Р', 'J': 'О', 'K': 'Л', 'L': 'Д',
  ':': 'Ж', '"': 'Э', 'Z': 'Я', 'X': 'Ч', 'C': 'С', 'V': 'М', 'B': 'И',
  'N': 'Т', 'M': 'Ь', '<': 'Б', '>': 'Ю', '?': ',',
  '`': 'ё', '~': 'Ё',
};
const ruToEnMap = {};
for (const [en, ru] of Object.entries(enToRuMap)) {
  ruToEnMap[ru] = en;
}

function convertTextEnToRu(text) {
  return text.split('').map(ch => enToRuMap[ch] || ch).join('');
}
function convertTextRuToEn(text) {
  return text.split('').map(ch => ruToEnMap[ch] || ch).join('');
}
function isRussianChar(ch) { return /[а-яА-ЯёЁ]/.test(ch); }
function isEnglishChar(ch) { return /[a-zA-Z]/.test(ch); }

/**
 * Конвертировать выделенный текст между раскладками.
 * Вызывается по пользовательскому хоткею (настраивается в UI, по умолчанию F6).
 * Поток: Cmd+C → чтение clipboard → определение языка → конвертация → Cmd+V → восстановление clipboard.
 */
function convertSelectedText() {
  const platform = process.platform;
  const { execFileSync } = require('child_process');

  isCorrecting = true;

  try {
    // 1. Сохранить текущий clipboard
    let savedClipboard = '';
    try { savedClipboard = clipboard.readText() || ''; } catch (e) {}

    // 2. Симулировать Cmd+C / Ctrl+C для копирования выделенного текста
    if (platform === 'darwin') {
      if (uIOhookRef && typeof uIOhookRef.keyTap === 'function') {
        uIOhookRef.keyTap(46, [KC_META_L]); // C key = keycode 46, Meta
      } else {
        execFileSync('osascript', [
          '-e', 'tell application "System Events"\n  keystroke "c" using command down\nend tell',
        ], { timeout: 2000 });
      }
    } else if (platform === 'win32') {
      const { execSync } = require('child_process');
      execSync(
        'powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(\'^c\')"',
        { timeout: 2000 }
      );
    } else {
      execFileSync('xdotool', ['key', 'ctrl+c'], { timeout: 2000 });
    }

    // 3. Ждём чтобы clipboard обновился
    syncDelay(100);

    // 4. Прочитать скопированный текст
    let selectedText = '';
    try { selectedText = clipboard.readText() || ''; } catch (e) {}

    if (!selectedText || selectedText.trim().length === 0) {
      // Ничего не выделено — восстановить clipboard и выйти
      try { clipboard.writeText(savedClipboard); } catch (e) {}
      return;
    }

    // 5. Определить язык и сконвертировать
    const allChars = selectedText.replace(/\s/g, '');
    const ruCount = allChars.split('').filter(isRussianChar).length;
    const enCount = allChars.split('').filter(isEnglishChar).length;

    let converted;
    let fromLang, toLang;
    if (enCount > ruCount) {
      converted = convertTextEnToRu(selectedText);
      fromLang = 'en';
      toLang = 'ru';
    } else {
      converted = convertTextRuToEn(selectedText);
      fromLang = 'ru';
      toLang = 'en';
    }

    if (converted === selectedText) {
      // Конвертация не изменила текст — восстановить clipboard
      try { clipboard.writeText(savedClipboard); } catch (e) {}
      return;
    }

    // 6. Записать сконвертированный текст в clipboard
    clipboard.writeText(converted);

    // 7. Переключить раскладку на целевую
    switchSystemLayout(toLang);

    // 8. Симулировать Cmd+V / Ctrl+V для вставки (заменяет выделение)
    syncDelay(30);
    if (platform === 'darwin') {
      if (uIOhookRef && typeof uIOhookRef.keyTap === 'function') {
        uIOhookRef.keyTap(KC_V, [KC_META_L]);
      } else {
        execFileSync('osascript', [
          '-e', 'tell application "System Events"\n  keystroke "v" using command down\nend tell',
        ], { timeout: 2000 });
      }
    } else if (platform === 'win32') {
      const { execSync } = require('child_process');
      execSync(
        'powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait(\'^v\')"',
        { timeout: 2000 }
      );
    } else {
      execFileSync('xdotool', ['key', 'ctrl+v'], { timeout: 2000 });
    }

    console.log('[QwertySwitcher] Selected text converted: ' + fromLang + ' → ' + toLang + ' (' + selectedText.length + ' chars)');

    // 9. Уведомить renderer (с текстами для обучения)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('convert:selection-done', {
        fromLang: fromLang,
        toLang: toLang,
        originalText: selectedText,
        convertedText: converted,
      });
    }

    // 10. Восстановить clipboard через 500ms
    setTimeout(() => {
      try { clipboard.writeText(savedClipboard); } catch (e) {}
    }, 500);

  } catch (e) {
    console.error('[QwertySwitcher] convertSelectedText error:', e.message);
  } finally {
    setTimeout(() => { isCorrecting = false; }, 10);
  }
}

// ─── Маппинг KeyboardEvent.code → uiohook keycode ────────────────────
// Используется для парсинга пользовательского хоткея
const CODE_TO_UIOHOOK = {
  'F1': 59, 'F2': 60, 'F3': 61, 'F4': 62, 'F5': 63, 'F6': 64,
  'F7': 65, 'F8': 66, 'F9': 67, 'F10': 68, 'F11': 87, 'F12': 88,
  'F13': 61010, 'F14': 61011, 'F15': 61012, 'F16': 61013,
  'F17': 61014, 'F18': 61015, 'F19': 61016,
  'Pause': 3653, 'ScrollLock': 70, 'PrintScreen': 3639,
  'Insert': 3666, 'Delete': 3667, 'Home': 3655, 'End': 3663,
  'PageUp': 3657, 'PageDown': 3665,
  'KeyA': 30, 'KeyB': 48, 'KeyC': 46, 'KeyD': 32, 'KeyE': 18,
  'KeyF': 33, 'KeyG': 34, 'KeyH': 35, 'KeyI': 23, 'KeyJ': 36,
  'KeyK': 37, 'KeyL': 38, 'KeyM': 50, 'KeyN': 49, 'KeyO': 24,
  'KeyP': 25, 'KeyQ': 16, 'KeyR': 19, 'KeyS': 31, 'KeyT': 20,
  'KeyU': 22, 'KeyV': 47, 'KeyW': 17, 'KeyX': 45, 'KeyY': 21,
  'KeyZ': 44,
  'Digit0': 11, 'Digit1': 2, 'Digit2': 3, 'Digit3': 4, 'Digit4': 5,
  'Digit5': 6, 'Digit6': 7, 'Digit7': 8, 'Digit8': 9, 'Digit9': 10,
  'Backquote': 41, 'Minus': 12, 'Equal': 13,
  'BracketLeft': 26, 'BracketRight': 27, 'Backslash': 43,
  'Semicolon': 39, 'Quote': 40, 'Comma': 51, 'Period': 52, 'Slash': 53,
  'Space': 57, 'Tab': 15,
  'NumpadMultiply': 55, 'NumpadSubtract': 74, 'NumpadAdd': 78,
  'NumpadDecimal': 83, 'NumpadDivide': 3637, 'NumpadEnter': 3612,
  'Numpad0': 82, 'Numpad1': 79, 'Numpad2': 80, 'Numpad3': 81,
  'Numpad4': 75, 'Numpad5': 76, 'Numpad6': 77, 'Numpad7': 71,
  'Numpad8': 72, 'Numpad9': 73,
};

/**
 * Парсинг строки хоткея в объект для быстрого сравнения с uiohook событиями.
 * Формат: 'off' | '[ctrl+][shift+][alt+][meta+]<KeyboardEvent.code>'
 * Примеры: 'F6', 'ctrl+shift+KeyX', 'meta+alt+F9', 'off'
 * @returns {{ keycode: number, ctrl: boolean, shift: boolean, alt: boolean, meta: boolean }} | null
 */
// Миграция старых значений (v2.0 → v2.1)
const LEGACY_HOTKEY_MAP = {
  'f6': 'F6', 'f7': 'F7', 'f8': 'F8',
  'pause': 'Pause', 'scrolllock': 'ScrollLock',
};

function parseConvertHotkey(hotkeyStr) {
  if (!hotkeyStr || hotkeyStr === 'off') return null;
  // Миграция старого формата
  if (LEGACY_HOTKEY_MAP[hotkeyStr]) hotkeyStr = LEGACY_HOTKEY_MAP[hotkeyStr];
  var parts = hotkeyStr.split('+');
  var ctrl = false, shift = false, alt = false, meta = false;
  var code = '';
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    if (p === 'ctrl') ctrl = true;
    else if (p === 'shift') shift = true;
    else if (p === 'alt') alt = true;
    else if (p === 'meta') meta = true;
    else code = p;
  }
  var keycode = CODE_TO_UIOHOOK[code];
  if (!keycode) {
    console.log('[QwertySwitcher] Unknown hotkey code: ' + code);
    return null;
  }
  return { keycode: keycode, ctrl: ctrl, shift: shift, alt: alt, meta: meta };
}

// Инициализация дефолтного хоткея (F6)
convertHotkeyParsed = parseConvertHotkey('F6');

// ─── Детекция паролей: мониторинг заголовка активного окна ──────────

let sensitiveWindowDetected = false;
let windowTitlePollInterval = null;

// Ключевые слова в заголовках окон, при которых движок автоматически паузится.
// Регулярное выражение — case-insensitive.
const SENSITIVE_TITLE_PATTERNS = [
  // ── Авторизация (EN) ──
  /\blog\s*in\b/i,
  /\bsign\s*in\b/i,
  /\bsign\s*up\b/i,
  /\bpassword\b/i,
  /\bcreate\s*account\b/i,
  /\breset\s*password\b/i,
  /\bforgot\s*password\b/i,
  /\btwo.?factor\b/i,
  /\b2fa\b/i,
  /\bverification\b/i,
  /\bauthenticat/i,
  /\bregister\b/i,
  /\bwelcome\b/i,  // Добро пожаловать (EN) — страницы входа Google, Gmail, etc.
  // ── Авторизация (RU) ──
  /\bвход\b/i,
  /\bвойти\b/i,
  /\bпароль\b/i,
  /\bавториза/i,
  /\bрегистрац/i,
  /\bсоздать\s*аккаунт/i,
  /\bвосстановл/i,
  /\bподтвержд/i,
  /\bдобро\s*пожаловать/i,  // Добро пожаловать — страницы входа Яндекс, Mail.ru, etc.
  // ── Аккаунт / Профиль / Настройки (EN) ──
  /\baccount\s*(settings|security|password|credentials)/i,
  /\bmy\s*account\b/i,
  /\bprofile\s*(settings|security|password)/i,
  /\bsecurity\s*(settings|check|alert|warning|verification)/i,
  /\bcredentials\b/i,
  /\bchange\s*password\b/i,
  /\bupdate\s*password\b/i,
  /\benter\s*password\b/i,
  // ── Аккаунт / Профиль / Настройки (RU) ──
  /\bнастройк\w*\s*(безопасност|аккаунт|парол)/i,
  /\bбезопасност\w*\s*(аккаунт|настройк|парол)/i,
  /\bучётн\w*\s*запис/i,
  /\bучетн\w*\s*запис/i,
  /\bличн\w*\s*кабинет/i,
  /\bкод\s*(подтвержд|верификац|доступ|безопасност)/i,
  /\bсменить\s*пароль/i,
  /\bизменить\s*пароль/i,
  // ── Банки и платежи ──
  /\bbank\b/i,
  /\bбанк\b/i,
  /\bpayment\b/i,
  /\bоплат/i,
  /\bcheckout\b/i,
  /\bкасса\b/i,
  /\btransaction/i,
  /\btransfer\b/i,
  /\bперевод/i,
  /\bплатёж/i,
  /\bплатеж/i,
  /\bсумм/i,
  // ── Менеджеры паролей ──
  /\b1password\b/i,
  /\bbitwarden\b/i,
  /\bkeepass\b/i,
  /\blastpass\b/i,
  /\bdashlan/i,
  /\bnordpass/i,
  /\broboform/i,
  // ── Крипто ──
  /\bwallet\b/i,
  /\bкошелёк\b/i,
  /\bкошелек\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i,
  /\bmetamask\b/i,
  /\bphantom\b/i,
  /\bledger\b/i,
  // ── Терминалы и SSH ──
  /\bssh\b/i,
  /\bsudo\b/i,
  /\bsu\s*-/i,
  /\bтерминал/i,
];

/**
 * Получить заголовок текущего активного окна (кроссплатформенно)
 * @returns {Promise<string>} заголовок окна или пустая строка
 */
function getActiveWindowTitle() {
  return new Promise((resolve) => {
    const { exec } = require('child_process');
    const platform = process.platform;

    let cmd;
    if (platform === 'darwin') {
      // macOS: AppleScript — получить заголовок фронтального окна
      cmd = `osascript -e 'tell application "System Events" to get name of front window of (first process whose frontmost is true)' 2>/dev/null || echo ""`;
    } else if (platform === 'win32') {
      // Windows: PowerShell — заголовок активного окна
      cmd = `powershell -NoProfile -Command "(Get-Process | Where-Object {$_.MainWindowHandle -eq (Add-Type -MemberDefinition '[DllImport(\\\\"user32.dll\\\\")] public static extern IntPtr GetForegroundWindow();' -Name Win32 -Namespace Temp -PassThru)::GetForegroundWindow()}).MainWindowTitle" 2>$null`;
    } else {
      // Linux: xdotool
      cmd = `xdotool getactivewindow getwindowname 2>/dev/null || echo ""`;
    }

    activeChildProcesses++;
    exec(cmd, { timeout: 2000 }, (err, stdout) => {
      activeChildProcesses--;
      if (err) {
        resolve('');
        return;
      }
      resolve((stdout || '').trim());
    });
  });
}

/**
 * Проверить, является ли заголовок окна «чувствительным» (логин, пароль, банк и т.д.)
 */
function isSensitiveTitle(title) {
  if (!title || title.length === 0) return false;
  return SENSITIVE_TITLE_PATTERNS.some(pattern => pattern.test(title));
}

/**
 * Запустить поллинг заголовка окна.
 * PERFORMANCE FIX v2.0.4: интервал увеличен 500ms → 3000ms.
 * PERFORMANCE FIX v2.1: адаптивный — 3с при активности, 10с при простое.
 * Заголовок окна меняется РЕДКО (при переключении приложений),
 * а каждый poll = child_process spawn (osascript / powershell / xdotool).
 */
const WINDOW_POLL_ACTIVE = 3000;
const WINDOW_POLL_IDLE = 10000;
let currentWindowPollRate = WINDOW_POLL_ACTIVE;

function startWindowTitleMonitor() {
  if (windowTitlePollInterval) return;

  async function windowTitleTick() {
    if (!isEngineEnabled || !mainWindow || mainWindow.isDestroyed()) return;
    if (activeChildProcesses >= MAX_CONCURRENT_CHILD_PROCESSES) return;

    try {
      const title = await getActiveWindowTitle();
      const isSensitive = isSensitiveTitle(title);

      if (isSensitive && !sensitiveWindowDetected) {
        sensitiveWindowDetected = true;
        mainWindow.webContents.send('security:sensitive-window', { detected: true });
      } else if (!isSensitive && sensitiveWindowDetected) {
        sensitiveWindowDetected = false;
        mainWindow.webContents.send('security:sensitive-window', { detected: false });
      }
    } catch (e) {}

    // Адаптивный rate: при простое (нет нажатий >10с) — 10с между проверками
    var idle = Date.now() - lastKeypressTime > IDLE_THRESHOLD;
    var targetRate = idle ? WINDOW_POLL_IDLE : WINDOW_POLL_ACTIVE;
    if (targetRate !== currentWindowPollRate && windowTitlePollInterval) {
      clearInterval(windowTitlePollInterval);
      currentWindowPollRate = targetRate;
      windowTitlePollInterval = setInterval(windowTitleTick, targetRate);
    }
  }

  currentWindowPollRate = WINDOW_POLL_ACTIVE;
  windowTitlePollInterval = setInterval(windowTitleTick, WINDOW_POLL_ACTIVE);
}

function stopWindowTitleMonitor() {
  if (windowTitlePollInterval) {
    clearInterval(windowTitlePollInterval);
    windowTitlePollInterval = null;
  }
}

// Определение dev/prod
const isDev = !app.isPackaged;

// ─── macOS: Проверка Accessibility permissions ──────────────────────

/**
 * Проверить и запросить Accessibility-разрешение.
 * Без него uiohook-napi не может перехватывать клавиатуру на macOS.
 * @param {boolean} prompt — показать системный диалог запроса
 * @returns {boolean}
 */
function checkAccessibility(prompt = false) {
  if (process.platform !== 'darwin') {
    accessibilityGranted = true;
    return true;
  }
  // systemPreferences.isTrustedAccessibilityClient(prompt)
  // prompt=true → macOS покажет диалог "Разрешить QwertySwitcher управлят копьютером?"
  const trusted = systemPreferences.isTrustedAccessibilityClient(prompt);
  accessibilityGranted = trusted;
  console.log(`[Accessibility] Trusted: ${trusted}`);
  return trusted;
}

/**
 * Показать диалог с инструкцией, если Accessibility не дано
 */
function showAccessibilityDialog() {
  dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title: 'QwertySwitcher — Accessibility',
    message: 'Требуется разрешение Accessibility',
    detail:
      'QwertySwitcher нужен доступ к «Универсальному доступу» (Accessibility) для перехвата клавиатуры.\n\n' +
      '1. Откройте Системные настройки → Конфиденциальность и безопасность → Универсальный доступ\n' +
      '2. Нажмите 🔒 и введите пароль\n' +
      '3. Добавьте QwertySwitcher в список и включите галочку\n' +
      '4. Перезапустите приложение\n\n' +
      'Без этого разрешения переключение раскладки работать НЕ будет.',
    buttons: ['Открыть Системные настройки', 'Позже'],
    defaultId: 0,
  }).then((result) => {
    if (result.response === 0) {
      // Открыть раздел Accessibility в System Preferences
      const { exec } = require('child_process');
      exec('open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"');
    }
  });
}

// Периодическая проверка Accessibility (на случай если дали пока приложение открыто)
let accessibilityCheckInterval = null;

function startAccessibilityPolling() {
  if (process.platform !== 'darwin') return;
  if (accessibilityGranted) return;

  accessibilityCheckInterval = setInterval(() => {
    const now = checkAccessibility(false);
    if (now && !accessibilityGranted) {
      accessibilityGranted = true;
      console.log('[Accessibility] Permission granted! Notifying renderer.');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('accessibility:status', { granted: true });
      }
      clearInterval(accessibilityCheckInterval);
      accessibilityCheckInterval = null;
    }
  }, 3000);
}

// ─── Создание окна ───────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 600,
    height: 600,
    frame: false,             // Без системных кнопок (полностью frameless)
    resizable: false,         // Без ресайза
    transparent: false,       // НЕ прозрачный — прозрачность ломает рендеринг на некоторых macOS
    // НЕ используем titleBarStyle — он показывает кнопки светофора на macOS
    skipTaskbar: true,        // Не показывать в Dock/панели задач
    show: false,              // Не показывать сразу
    hasShadow: true,
    backgroundColor: '#f6f6f6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,         // Нужно для uiohook callback'ов
    },
  });

  // Загрузка UI
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(distIndex);
  }

  // Перехват target="_blank" ссылок → открыть в системном браузее
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Белый список доменов для внешних ссылок
    const allowedPrefixes = [
      'https://qwertyswitcher.ru',
      'mailto:',
    ];
    if (allowedPrefixes.some(prefix => url.startsWith(prefix))) {
      shell.openExternal(url);
    } else {
      console.warn('[QwertySwitcher] Blocked window.open URL:', url);
    }
    return { action: 'deny' }; // Никогда не открывать новое Electron-окно
  });

  // Перехват навигации в текущем окне (если кликнули ссылку без target)
  mainWindow.webContents.on('will-navigate', (event, url) => {
    // Разрешить только dev-сервер (hot reload) и file:// (prod)
    if (url.startsWith('http://localhost:') || url.startsWith('file://')) return;
    event.preventDefault();
    const allowedPrefixes = [
      'https://qwertyswitcher.ru',
      'mailto:',
    ];
    if (allowedPrefixes.some(prefix => url.startsWith(prefix))) {
      shell.openExternal(url);
    }
  });

  // DevTools в dev-режиме
  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });

  // Показать окно когд готово
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();

    // macOS: проверить Accessibility при первом показе
    if (process.platform === 'darwin') {
      // ОПТИМИЗАЦИЯ v2.0.2: сначала ТИХО проверяем (prompt=false).
      // Если уже разрешено — НЕ показываем никаких диалогов.
      // Рань��е checkAccessibility(true) на каждом запуске мог показывать
      // системный промпт даже при уже выданном разрешении (зависит от macOS версии).
      let trusted = checkAccessibility(false);
      if (!trusted) {
        // Только если НЕ разрешено — показать системный диалог
        trusted = checkAccessibility(true);
        if (!trusted) {
          // Дать системному диалогу секунду, потом показать наш
          setTimeout(() => {
            if (!checkAccessibility(false)) {
              showAccessibilityDialog();
              startAccessibilityPolling();
            }
          }, 2000);
        }
      }
      // Сообщить renderer статус
      mainWindow.webContents.send('accessibility:status', { granted: trusted });
    }
  });

  // Перехватить закрытие → свернуть в трей
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  // macOS: скрыть иконку в Dock когда окно скрыто
  mainWindow.on('hide', () => {
    if (process.platform === 'darwin') {
      app.dock?.hide();
    }
  });

  mainWindow.on('show', () => {
    if (process.platform === 'darwin') {
      app.dock?.show();
    }
  });
}

// ─── Создание системного трея ────────────────────────────────────────

function createTray() {
  let trayIconName;
  if (process.platform === 'darwin') {
    trayIconName = 'trayTemplate.png';
  } else {
    trayIconName = 'tray-icon.png';
  }

  let trayIconPath;
  if (app.isPackaged) {
    trayIconPath = path.join(process.resourcesPath, trayIconName);
  } else {
    trayIconPath = path.join(__dirname, '..', 'build', trayIconName);
  }

  console.log('[Tray] Платформа:', process.platform);
  console.log('[Tray] Путь к иконке:', trayIconPath);
  console.log('[Tray] Файл существует:', fs.existsSync(trayIconPath));

  let trayIcon;
  try {
    trayIcon = nativeImage.createFromPath(trayIconPath);
    if (process.platform === 'darwin') {
      trayIcon.setTemplateImage(true);
    }
    if (trayIcon.isEmpty()) {
      console.warn('[Tray] Иконка пустая! Создаю программную заглушку...');
      trayIcon = createFallbackTrayIcon();
    }
  } catch (e) {
    console.warn('[Tray] Ошибка загрузки иконки:', e.message);
    trayIcon = createFallbackTrayIcon();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('QwertySwitcher');

  // Клик по иконке трея: НЕ открывать окно автоматически.
  // Пользователь может открыть окно через пункт меню «Открыть».
  // На macOS клик по tray-иконке открывает контекстное меню автоматически.

  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;

  const menuTemplate = [
    // Заголовок
    { label: 'QwertySwitcher', enabled: false },
    { type: 'separator' },

    // Включить / Выключить
    {
      label: isEngineEnabled ? 'Выключить' : 'Включить',
      click: () => {
        mainWindow?.webContents.send('tray:toggle-engine');
      },
    },

    // Пауза (только когда движок активен)
    ...(isEngineEnabled ? [{
      label: isEnginePaused ? 'Возобновить' : 'Пауза (30 сек)',
      click: () => {
        mainWindow?.webContents.send('tray:pause-toggle');
      },
    }] : []),

    { type: 'separator' },

    // Открыть приложение
    {
      label: 'Открыть приложение',
      click: () => {
        mainWindow?.show();
        mainWindow?.webContents.send('tray:navigate', 'main');
      },
    },

    // Настройки
    {
      label: 'Настройки',
      click: () => {
        mainWindow?.show();
        mainWindow?.webContents.send('tray:navigate', 'settings');
      },
    },

    { type: 'separator' },

    // Выйти
    {
      label: 'Выйти',
      click: () => {
        app.isQuitting = true;
        stopKeyboardHook();
        mainWindow?.webContents.send('tray:quit');
        setTimeout(() => {
          mainWindow?.destroy();
          app.quit();
        }, 300);
      },
    },
  ];

  const contextMenu = Menu.buildFromTemplate(menuTemplate);
  tray.setContextMenu(contextMenu);
}

// ─── Глобальный хук клавиатуры (uiohook-napi) ──────────────────────

// ═══════════════════════════════════════════════════════════════════════
// KEYCODE → CHARACTER MAPPING (физические keycodes → символы)
// ═══════════════════════════════════════════════════════════════════════
// uiohook-napi на macOS часто НЕ отправляет 'input'/'keypress' events,
// и keydown events имеют keychar=0xFFFF (CHAR_UNDEFINED).
// Единственный 100% надёжны способ: маппить физический keycode через
// таблицу раскладки + текущую системную раскадку (через im-select).
//
// keydown events ВСЕГДА стреляют. keycode ВСЕГДА присутствует.
// Это гарантирует работу на любой macOS/Windows/Linux.
// ═══════════════════════════════════════════════════════════════════════

const EN_NORMAL = {
  41: '`',
  2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8', 10: '9', 11: '0', 12: '-', 13: '=',
  16: 'q', 17: 'w', 18: 'e', 19: 'r', 20: 't', 21: 'y', 22: 'u', 23: 'i', 24: 'o', 25: 'p', 26: '[', 27: ']',
  30: 'a', 31: 's', 32: 'd', 33: 'f', 34: 'g', 35: 'h', 36: 'j', 37: 'k', 38: 'l', 39: ';', 40: "'",
  44: 'z', 45: 'x', 46: 'c', 47: 'v', 48: 'b', 49: 'n', 50: 'm', 51: ',', 52: '.', 53: '/',
  57: ' ',
};
const EN_SHIFT = {
  41: '~',
  2: '!', 3: '@', 4: '#', 5: '$', 6: '%', 7: '^', 8: '&', 9: '*', 10: '(', 11: ')', 12: '_', 13: '+',
  16: 'Q', 17: 'W', 18: 'E', 19: 'R', 20: 'T', 21: 'Y', 22: 'U', 23: 'I', 24: 'O', 25: 'P', 26: '{', 27: '}',
  30: 'A', 31: 'S', 32: 'D', 33: 'F', 34: 'G', 35: 'H', 36: 'J', 37: 'K', 38: 'L', 39: ':', 40: '"',
  44: 'Z', 45: 'X', 46: 'C', 47: 'V', 48: 'B', 49: 'N', 50: 'M', 51: '<', 52: '>', 53: '?',
  57: ' ',
};
const RU_NORMAL = {
  41: 'ё',
  2: '1', 3: '2', 4: '3', 5: '4', 6: '5', 7: '6', 8: '7', 9: '8', 10: '9', 11: '0', 12: '-', 13: '=',
  16: 'й', 17: 'ц', 18: 'у', 19: 'к', 20: 'е', 21: 'н', 22: 'г', 23: 'ш', 24: 'щ', 25: 'з', 26: 'х', 27: 'ъ',
  30: 'ф', 31: 'ы', 32: 'в', 33: 'а', 34: 'п', 35: 'р', 36: 'о', 37: 'л', 38: 'д', 39: 'ж', 40: 'э',
  44: 'я', 45: 'ч', 46: 'с', 47: 'м', 48: 'и', 49: 'т', 50: 'ь', 51: 'б', 52: 'ю', 53: '.',
  57: ' ',
};
const RU_SHIFT = {
  41: 'Ё',
  2: '!', 3: '"', 4: '№', 5: ';', 6: '%', 7: ':', 8: '?', 9: '*', 10: '(', 11: ')', 12: '_', 13: '+',
  16: 'Й', 17: 'Ц', 18: 'У', 19: 'К', 20: 'Е', 21: 'Н', 22: 'Г', 23: 'Ш', 24: 'Щ', 25: 'З', 26: 'Х', 27: 'Ъ',
  30: 'Ф', 31: 'Ы', 32: 'В', 33: 'А', 34: 'П', 35: 'Р', 36: 'О', 37: 'Л', 38: 'Д', 39: 'Ж', 40: 'Э',
  44: 'Я', 45: 'Ч', 46: 'С', 47: 'М', 48: 'И', 49: 'Т', 50: 'Ь', 51: 'Б', 52: 'Ю', 53: ',',
  57: ' ',
};

// ─── Детекция текущей системной раскладки ──────────────���─────────────
let currentLayout = 'en';
let layoutPollInterval = null;
let lastLayoutSwitchTime = 0; // Timestamp последнего программного переключения — поллинг молчит 500ms
// Кэш реальных layout ID (заполняется из поллинга, используется для переключения)
let knownLayoutIds = { en: null, ru: null };
// Кэшированный путь к im-select (чтобы не искать каждый раз)
let imSelectPath = null;
// Ссылка на uIOhook (заполняется в startKeyboardHook)
let uIOhookRef = null;
// Может ли im-select переключать раскладки (null = не проверяли)
let imSelectCanSwitch = null;
// Timestamp последнего Ctrl/Cmd keydown (для детекции ручного Ctrl+Space)
let lastManualCtrlTime = 0;

// ─── Синхронная задержка (без spawn процесса) ────────────────────────
// Используем Atomics.wait вместо spawnSync('sleep') — в ~1000 раз быстрее
function syncDelay(ms) {
  if (ms <= 0) return;
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}

function findImSelect() {
  if (imSelectPath) return imSelectPath;
  const { spawnSync } = require('child_process');
  // Полные пути ПЕРВЫМИ — в .app бандле Homebrew не в PATH
  const candidates = ['/opt/homebrew/bin/im-select', '/usr/local/bin/im-select', 'im-select'];
  for (const bin of candidates) {
    try {
      const r = spawnSync(bin, [], { timeout: 500, encoding: 'utf8' });
      if (r.status === 0) {
        imSelectPath = bin;
        console.log(`[QwertySwitcher] im-select found at: ${bin}`);
        return bin;
      }
    } catch (e) {}
  }
  return null;
}

/**
 * PERFORMANCE FIX v2.0.4: detectLayoutMac — АСИНХРОННАЯ версия.
 * 
 * БЫЛО: spawnSync каждые 300ms → блокирует main thread на 10-80ms КАЖДЫЙ раз.
 * На M3 за час: 12000 блокирующих spawn × 10-80ms = 2-16 минут main thread заблокирован.
 * uiohook events, IPC, рендеринг — всё ждёт. macOS убивает хук → буквы пропадают.
 *
 * СТАЛО: execFile (async) + кэш 800ms. Main thread НИКОГДА не блокируется поллингом.
 * Результат обновляется асинхронно, без влияния на обработку нажатий.
 */
function detectLayoutMac() {
  // PERFORMANCE FIX: кэш — не спавнить чаще чем раз в 800ms
  const now = Date.now();
  if (now - lastImSelectTime < IM_SELECT_CACHE_TTL) return;
  lastImSelectTime = now;

  // PERFORMANCE FIX: throttle — не запускать если слишком много активных процессов
  if (activeChildProcesses >= MAX_CONCURRENT_CHILD_PROCESSES) return;

  const bin = findImSelect();
  if (bin) {
    const { execFile } = require('child_process');
    activeChildProcesses++;
    execFile(bin, [], { timeout: 500, encoding: 'utf8' }, (err, stdout) => {
      activeChildProcesses--;
      if (!err && stdout) {
        const id = stdout.trim();
        const idLower = id.toLowerCase();
        if (idLower.includes('russian') || idLower.includes('cyrillic')) {
          currentLayout = 'ru';
          knownLayoutIds.ru = id;
        } else {
          currentLayout = 'en';
          knownLayoutIds.en = id;
        }
        lastImSelectResult = id;
      }
    });
    return;
  }

  // Fallback: defaults read (async)
  const { execFile: execFileFb } = require('child_process');
  const home = process.env.HOME || '/tmp';
  activeChildProcesses++;
  execFileFb('defaults', [
    'read', home + '/Library/Preferences/com.apple.HIToolbox',
    'AppleSelectedInputSources'
  ], { timeout: 500, encoding: 'utf8' }, (err, stdout) => {
    activeChildProcesses--;
    if (!err && stdout) {
      const out = stdout.toLowerCase();
      currentLayout = out.includes('russian') ? 'ru' : 'en';
    }
  });
}

function detectLayoutWindows() {
  // PERFORMANCE FIX v2.1: async вместо execSync.
  // execSync('powershell ...') блокировал main thread на 50-200ms каждый вызов.
  // При поллинге 1/сек → uiohook лагал. Теперь async + кэш 800ms.
  var now = Date.now();
  if (now - lastImSelectTime < IM_SELECT_CACHE_TTL) return;
  lastImSelectTime = now;
  if (activeChildProcesses >= MAX_CONCURRENT_CHILD_PROCESSES) return;

  var { execFile } = require('child_process');
  activeChildProcesses++;
  execFile('powershell', [
    '-NoProfile', '-Command',
    '[System.Windows.Forms.InputLanguage]::CurrentInputLanguage.Culture.TwoLetterISOLanguageName'
  ], { timeout: 1000, encoding: 'utf8' }, function(err, stdout) {
    activeChildProcesses--;
    if (!err && stdout) {
      currentLayout = (stdout || '').trim().toLowerCase() === 'ru' ? 'ru' : 'en';
    }
  });
}

function detectLayoutLinux() {
  // PERFORMANCE FIX v2.1: async вместо spawnSync для Linux
  var now = Date.now();
  if (now - lastImSelectTime < IM_SELECT_CACHE_TTL) return;
  lastImSelectTime = now;
  if (activeChildProcesses >= MAX_CONCURRENT_CHILD_PROCESSES) return;

  var { execFile } = require('child_process');
  activeChildProcesses++;
  execFile('xkblayout-state', ['print', '%s'], { timeout: 300, encoding: 'utf8' }, function(err, stdout) {
    activeChildProcesses--;
    if (!err && stdout) {
      currentLayout = (stdout || '').trim().toLowerCase() === 'ru' ? 'ru' : 'en';
      return;
    }
    // Fallback: setxkbmap
    activeChildProcesses++;
    execFile('setxkbmap', ['-query'], { timeout: 300, encoding: 'utf8' }, function(err2, stdout2) {
      activeChildProcesses--;
      if (!err2 && stdout2) {
        var match = (stdout2 || '').match(/layout:\s*(\S+)/);
        if (match) {
          var layouts = match[1].split(',');
          currentLayout = layouts[0] === 'ru' ? 'ru' : 'en';
        }
      }
    });
  });
}

function detectLayout() {
  // Подавить поллинг 500ms после программного переключения раскладки,
  // иначе поллинг видит «старую» раскладку и сбрасывает currentLayout назад.
  // Раньше было 2500ms — слишком долго: если пользователь вручную переключал
  // раскладку в течение 2.5с после коррекции, currentLayout десинхронизировался
  // с реальной системной раскладкой → keycode mapping использовал неправильную
  // таблицу → буфер получал мусор → движок или не видел ошибку, или делал
  // ложную коррекцию без переключения. 500ms достаточно для macOS im-select.
  if (Date.now() - lastLayoutSwitchTime < 500) return;

  const p = process.platform;
  if (p === 'darwin') detectLayoutMac();
  else if (p === 'win32') detectLayoutWindows();
  else detectLayoutLinux();
}

// ═══ PERFORMANCE FIX v2.1: АДАПТИВНЫЙ ПОЛЛИНГ РАСКЛАДКИ ═══
// При активном наборе: 1000ms (нужна быстрая реакция на Ctrl+Space).
// При простое (>10с без нажатий): 5000ms.
// Экономия: ~80% child_process spawn при простое.
const LAYOUT_POLL_ACTIVE = 1000;
const LAYOUT_POLL_IDLE = 5000;
const IDLE_THRESHOLD = 10000;
let lastKeypressTime = 0;
let currentLayoutPollRate = LAYOUT_POLL_ACTIVE;

// FIX: вынесен на уровень модуля чтобы keydown-хендлер мог вызвать при пробуждении из idle.
// Раньше adaptiveTick был локальной функцией внутри startLayoutPolling() — недоступен снаружи.
function adaptivePollTick() {
  detectLayout();
  var idle = Date.now() - lastKeypressTime > IDLE_THRESHOLD;
  var targetRate = idle ? LAYOUT_POLL_IDLE : LAYOUT_POLL_ACTIVE;
  if (targetRate !== currentLayoutPollRate && layoutPollInterval) {
    clearInterval(layoutPollInterval);
    currentLayoutPollRate = targetRate;
    layoutPollInterval = setInterval(adaptivePollTick, targetRate);
  }
}

function startLayoutPolling() {
  detectLayout(); // немедленная первая проверка
  currentLayoutPollRate = LAYOUT_POLL_ACTIVE;
  layoutPollInterval = setInterval(adaptivePollTick, LAYOUT_POLL_ACTIVE);
}

function stopLayoutPolling() {
  if (layoutPollInterval) {
    clearInterval(layoutPollInterval);
    layoutPollInterval = null;
  }
}

// ─── Хук клавиатуры ─────────────────────────────────────────────────

function startKeyboardHook() {
  if (hookRunning) return;

  // macOS: проверка Accessibility перед запуском хука
  if (process.platform === 'darwin' && !checkAccessibility(false)) {
    console.error('[QwertySwitcher] Accessibility не разрешён — хук не запущен');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hook:error', {
        code: 'NO_ACCESSIBILITY',
        message: 'Требуется разрешение Accessibility. Откройте Системные настройки → Конфиденциальность → Универсальный доступ.',
      });
      showAccessibilityDialog();
      startAccessibilityPolling();
    }
    return;
  }

  try {
    const { uIOhook } = require('uiohook-napi');
    
    // ═══ PERFORMANCE FIX v2.0.4: LISTENER LEAK FIX ═══
    // uIOhook — синглтон (require кэширует модуль). При start→stop→start
    // старые .on('keydown') НИКОГДА не удалялись → каждый цикл добавлял
    // новый слушатель → N слушателей × каждое нажатие = N×IPC сообщений.
    // За несколько часов работы: десятки дублирующих обработчиков.
    uIOhook.removeAllListeners('keydown');
    
    uIOhookRef = uIOhook;

    // macOS: обнаружить реальные layout ID из системных настроек
    if (process.platform === 'darwin') {
      discoverMacLayoutIds();
    }

    // ═══ ТОЛЬКО keydown — единственный надёжный источник на всех ОС ═══
    // 'input'/'keypress' events ненадёжны: на macOS могут не стрелять,
    // а keychar в keydown = 0xFFFF. Поэтому маппим физический keycode
    // через таблицу + текущую раскладку (im-select).
    // ═══ PERFORMANCE FIX v2.0.4: ASYNC HOOK CALLBACK ═══
    // uiohook-napi вызывает callback СИНХРОННО в OS-level хуке.
    // На macOS хуку даётся ~50ms на обработку. Если callback медленный —
    // macOS убивает хук → буквы пропадают → система лагает.
    //
    // Решение: минимальная работа в callback (захват kc/shift),
    // вся логика — через setImmediate (следующий tick event loop).
    // Это гарантирует что хук отвечает за <1ms.
    uIOhook.on('keydown', (e) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (isCorrecting) return;

      // PERFORMANCE FIX v2.1: обновить timestamp для адаптивного поллинга
      lastKeypressTime = Date.now();

      // FIX: если поллинг в idle-режиме (5 сек), пробудить немедленно.
      // Иначе после простоя 10+ сек currentLayout протухает до следующего
      // idle-тика (до 5 сек задержки) — keycode mapping использует неправильную
      // таблицу → в буфер попадают неверные символы → "половина слова" / мусор.
      if (currentLayoutPollRate === LAYOUT_POLL_IDLE && layoutPollInterval) {
        clearInterval(layoutPollInterval);
        currentLayoutPollRate = LAYOUT_POLL_ACTIVE;
        layoutPollInterval = setInterval(adaptivePollTick, LAYOUT_POLL_ACTIVE);
        detectLayout(); // немедленная проверка реальной раскладки
      }

      // Захватить значения СЕЙЧАС (в callback), обработать ПОТОМ
      const kc = e.keycode;
      const shift = !!e.shiftKey;
      const eCtrl = !!e.ctrlKey;
      const eAlt = !!e.altKey;
      const eMeta = !!e.metaKey;

      setImmediate(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;

        // Ctrl/Cmd keydown → запомнить время и снять polling suppression
        if (kc === 29 || kc === 3613 || kc === 3675 || kc === 3676) {
          lastManualCtrlTime = Date.now();
          lastLayoutSwitchTime = 0;
          // Сбросить кэш im-select чтобы следующий poll сработал
          lastImSelectTime = 0;
        }

        // Space keydown сразу после Ctrl/Cmd → ручное Ctrl+Space
        if (kc === 57 && Date.now() - lastManualCtrlTime < 500) {
          lastManualCtrlTime = 0;
          setTimeout(() => { detectLayout(); }, 100);
        }

        // ═══ ХОТКЕЙ КОНВЕРТАЦИИ ВЫДЕЛЕННОГО ТЕКСТА ═══
        // Сравниваем keycode + модификаторы с распарсенным хоткеем
        if (convertHotkeyParsed &&
            kc === convertHotkeyParsed.keycode &&
            eCtrl === convertHotkeyParsed.ctrl &&
            shift === convertHotkeyParsed.shift &&
            eAlt === convertHotkeyParsed.alt &&
            eMeta === convertHotkeyParsed.meta) {
          setImmediate(() => { convertSelectedText(); });
          return;
        }

        // Выбрать таблицу маппинга по текущей раскладке + Shift
        let charMap;
        if (currentLayout === 'ru') {
          charMap = shift ? RU_SHIFT : RU_NORMAL;
        } else {
          charMap = shift ? EN_SHIFT : EN_NORMAL;
        }

        const mappedChar = charMap[kc];

        if (mappedChar) {
          mainWindow.webContents.send('hook:key-event', {
            keychar: mappedChar.charCodeAt(0),
            keycode: kc,
            type: 'input',
          });
        } else {
          mainWindow.webContents.send('hook:key-event', {
            keychar: 0,
            keycode: kc,
            type: 'keydown',
          });
        }
      });
    });

    uIOhook.start();
    hookRunning = true;

    // Запуск поллинга раскладки
    startLayoutPolling();

    console.log('[QwertySwitcher] Глобальный хук запущен (keycode mapping mode)');
    console.log('[QwertySwitcher] Текущая раскладка:', currentLayout);

    // Уведомить renderer об успешном запуске
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hook:status', { running: true });
    }

    // Запуск мониторинга заголовков окон (детекция паролей)
    startWindowTitleMonitor();
  } catch (e) {
    console.error('[QwertySwitcher] Не удалось запустить хук:', e.message);
    console.error('[QwertySwitcher] Stack:', e.stack);

    // Уведомить renderer об ошибке
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hook:error', {
        code: 'HOOK_START_FAILED',
        message: e.message,
      });
    }
  }
}

function stopKeyboardHook() {
  if (!hookRunning) return;

  try {
    if (uIOhookRef) {
      // PERFORMANCE FIX v2.0.4: удалить все слушатели перед остановкой
      uIOhookRef.removeAllListeners('keydown');
      uIOhookRef.stop();
      uIOhookRef = null;
    }
    hookRunning = false;
    stopWindowTitleMonitor();
    stopLayoutPolling();
    console.log('[QwertySwitcher] Глобальный хук остановлен');
  } catch (e) {
    console.error('[QwertySwitcher] Ошибка остановки хука:', e);
  }
}

// ─── Симуляция клавиш (вызывается из renderer через IPC) ─────────────

function simulateBackspace(count) {
  try {
    const { execSync, execFileSync } = require('child_process');
    const platform = process.platform;

    if (platform === 'win32') {
      const backspaces = '{BS}'.repeat(count);
      execSync(
        `powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${backspaces}')"`,
        { timeout: 3000 }
      );
    } else if (platform === 'darwin') {
      // macOS: key code 51 = Backspace
      // ВАЖНО: использовать полный tell-block, НЕ однострочный `tell app to X; Y`
      // Од��острочный `;` в AppleScript разделяет STATEMENTS, но после `to` только
      // первый statement внутри tell — остальные вне блока → ошибка компиляции!
      const lines = Array(count).fill('  key code 51').join('\n');
      const script = `tell application "System Events"\n${lines}\nend tell`;
      execFileSync('osascript', ['-e', script], { timeout: 5000 });
      if (isDev) console.log('[QwertySwitcher] simulateBackspace: ' + count);
    } else {
      execFileSync('xdotool', ['key', ...Array(count).fill('BackSpace')], { timeout: 3000 });
    }
  } catch (e) {
    console.error('[QwertySwitcher] simulateBackspace error:', e.message);
  }
}

function simulateTyping(text) {
  try {
    const platform = process.platform;

    if (platform === 'win32') {
      const { execSync } = require('child_process');
      const psEscaped = text
        .replace(/[+^%~(){}[\]]/g, '{$&}')
        .replace(/'/g, "''");
      execSync(
        `powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${psEscaped}')"`,
        { timeout: 3000 }
      );
    } else if (platform === 'darwin') {
      // macOS: CLIPBOARD-BASED PASTE (layout-independent!)
      // AppleScript `keystroke` зависит от текущей раскладки и не работает
      // для русских символов при активной EN раскладке (и наоборот).
      // Вместо этого: pbcopy → Cmd+V → restore clipboard.
      simulateTypingMacClipboard(text);
    } else {
      const { execFileSync } = require('child_process');
      execFileSync('xdotool', ['type', '--delay', '10', text], { timeout: 3000 });
    }
  } catch (e) {
    console.error('[QwertySwitcher] simulateTyping error:', e.message);
  }
}

/**
 * macOS: вставить текст через clipboard (layout-independent).
 * Используем Electron clipboard API (не pbcopy!) — гарантирует UTF-8.
 * 1. Сохранить текущий clipboard
 * 2. Записать corrected text через Electron clipboard API
 * 3. Cmd+V (paste)
 * 4. Восстановить clipboard через 300ms
 */
function simulateTypingMacClipboard(text) {
  const { execFileSync } = require('child_process');

  // 1. Сох��анить текущий clipboard
  let savedClipboard = '';
  try {
    savedClipboard = clipboard.readText() || '';
  } catch (e) {
    // Clipboard пуст или недоступен
  }

  // 2. Записать corrected text через Electron clipboard API (UTF-8 гарантирован!)
  clipboard.writeText(text);
  if (isDev) console.log('[QwertySwitcher] Clipboard set: ' + text.length + ' chars');

  // 3. Cmd+V (paste) — работает с ЛЮБОЙ раскладкой
  // ВАЖНО: полный tell-block, не однострочный
  execFileSync('osascript', [
    '-e', 'tell application "System Events"\n  keystroke "v" using command down\nend tell',
  ], { timeout: 3000 });

  // 4. Восстановить clipboard через 500ms (даём paste завершиться)
  setTimeout(() => {
    try {
      clipboard.writeText(savedClipboard);
    } catch (e) {
      // Не критично
    }
  }, 500);
}

/**
 * Переключить системную раскладку — СИНХРОННАЯ версия.
 * macOS: Ctrl+Space (стандартный системный шорткат переключения Input Source).
 * Если у пользователя другой шорткат — см. fallback через key code 63 (Globe/Fn).
 */
function switchSystemLayout(targetLang) {
  try {
    // ═══ GUARD: если уже на нужной раскладке — не переключать ═══
    // Критично для CapsLock fix: targetLang совпадает с текущей,
    // и без этой проверки Windows (Alt+Shift toggle) переключит ОБРАТНО.
    if (currentLayout === targetLang) {
      if (isDev) console.log('[QwertySwitcher] switchSystemLayout: already on ' + targetLang + ', skip');
      return;
    }

    const { execSync, execFileSync } = require('child_process');
    const platform = process.platform;

    if (platform === 'win32') {
      // Windows: сначала ставим кэш, потом toggle
      currentLayout = targetLang;
      lastLayoutSwitchTime = Date.now();
      try {
        execSync(
          `powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('%+')"`,
          { timeout: 3000 }
        );
      } catch (e) {
        console.error('[QwertySwitcher] Win layout switch error:', e.message);
      }
    } else if (platform === 'darwin') {
      // macOS: switchLayoutMac возвращает boolean.
      // НЕ ставим currentLayout до проверки — иначе keycode mapping будет неправильным!
      const success = switchLayoutMac(targetLang);
      if (success) {
        currentLayout = targetLang;
        lastLayoutSwitchTime = Date.now();
        if (isDev) console.log('[QwertySwitcher] Layout switch confirmed: ' + targetLang);
      } else {
        // Провал: НЕ трогаем currentLayout — пусть polling определит реальную раскладку.
        // lastLayoutSwitchTime НЕ ставим — polling должен работать.
        console.error(`[QwertySwitcher] Layout switch FAILED — currentLayout stays "${currentLayout}"`);
      }
    } else {
      // Linux: setxkbmap (прямое указание раскладки)
      currentLayout = targetLang;
      lastLayoutSwitchTime = Date.now();
      try {
        const layout = targetLang === 'ru' ? 'ru' : 'us';
        execFileSync('setxkbmap', [layout], { timeout: 3000 });
      } catch (e) {
        try {
          execSync(`ibus engine ${targetLang === 'ru' ? 'xkb:ru::rus' : 'xkb:us::eng'}`, { timeout: 3000 });
        } catch (e2) {
          console.error('[QwertySwitcher] Linux layout switch error:', e2.message);
        }
      }
    }
  } catch (e) {
    console.error('[QwertySwitcher] switchSystemLayout error:', e.message);
  }
}

// ─── HELPER: быстрая проверка текущей раскладки через im-select ─────
function imSelectGetCurrentLang() {
  const bin = findImSelect();
  if (!bin) return null;
  const { spawnSync } = require('child_process');
  try {
    const r = spawnSync(bin, [], { timeout: 500, encoding: 'utf8' });
    if (r.status !== 0) return null;
    const id = (r.stdout || '').trim();
    const lower = id.toLowerCase();
    return {
      lang: (lower.includes('russian') || lower.includes('cyrillic')) ? 'ru' : 'en',
      id: id,
    };
  } catch (e) { return null; }
}

/**
 * РОБАСТНАЯ проверка текущей раскладки — работает БЕЗ im-select.
 * Цепочка: im-select → defaults read (plist, всегда работает на macOS).
 * КРИТИЧНО: используется для верификации после каждого метода переключения.
 * Без этого toggle-методы (Ctrl+Space) отменяют друг друга, потому что
 * imSelectGetCurrentLang() возвращает null → каждый метод считает что провалился
 * → следующий метод тоглит обратно → раскладка не меняется.
 * @returns {'ru'|'en'|null}
 */
function getCurrentLayoutRobust() {
  // 1. im-select (быстрый, точный, возвращает ID)
  const imResult = imSelectGetCurrentLang();
  if (imResult) return imResult.lang;

  // 2. defaults read — читает AppleSelectedInputSources из HIToolbox plist.
  //    Работает на ЛЮБОМ macOS без дополнительных утилит.
  //    Обновляется системой при каждом переключении раскладки.
  try {
    const { spawnSync } = require('child_process');
    const home = process.env.HOME || '/tmp';
    const result = spawnSync('defaults', [
      'read', home + '/Library/Preferences/com.apple.HIToolbox',
      'AppleSelectedInputSources'
    ], { timeout: 500, encoding: 'utf8' });
    if (result.status === 0) {
      const out = (result.stdout || '').toLowerCase();
      if (out.includes('russian') || out.includes('cyrillic')) return 'ru';
      return 'en';
    }
  } catch (e) {}

  return null;
}

/**
 * macOS: переключить раскладку.
 * КРИТИЧНОЕ ИЗМЕНЕНИЕ v2.0.1: верификация через getCurrentLayoutRobust()
 * (im-select → defaults read), а НЕ только через imSelectGetCurrentLang().
 * Без im-select старая верификация ВСЕГДА возвращала null →
 * toggle-методы (3,4,5) каскадно отменяли друг друга → раскладка не менялась.
 *
 * Методы:
 *   1) im-select с ИЗВЕСТНЫМ ID (из discovery/polling)
 *   2) im-select с перебором распространённых ID
 *   3) keyTap Ctrl+Space (CGEventPost, мгновенный toggle)
 *   4) osascript Ctrl+Space (fallback)
 *   5) osascript Globe/Fn key (macOS Ventura+)
 *
 * ВАЖНО: после каждого toggle-метода (3,4,5) проверяем результат и ОСТАНАВЛИВАЕМСЯ.
 * Нельзя пробовать следующий toggle если предыдущий УЖЕ переключил — иначе переключим обратно.
 */
function switchLayoutMac(targetLang) {
  const { execFileSync, spawnSync } = require('child_process');

  // ═══ ОПТИМИЗАЦИЯ v2.0.2: CACHE-FIRST ═══
  // Если мы только что (< 3 сек назад) подтвердили переключение на эту раскладку,
  // доверяем кэшу и пропускаем ВСЕ spawnSync вызовы (~20-80ms экономии).
  // Безопасность: пост-коррекционная верификация (100ms) поймает рассинхрон.
  if (currentLayout === targetLang && Date.now() - lastLayoutSwitchTime < 3000) {
    if (isDev) console.log('[QwertySwitcher] switchLayoutMac: CACHE HIT — already on ' + targetLang);
    return true;
  }

  if (isDev) console.log('[QwertySwitcher] switchLayoutMac: target=' + targetLang + ', imSelectCanSwitch=' + imSelectCanSwitch);

  // ─── БЫСТРЫЙ ПУТЬ: im-select с известным ID ───
  // ОПТИМИЗАЦИЯ v2.0.2: убрана верификация через imSelectGetCurrentLang()
  // после spawnSync — это ещё один spawnSync (~15ms). Вместо этого доверяем
  // im-select (если он уже работал раньше) + пост-коррекционная проверка
  // через 100ms поймает любой сбой.
  if (imSelectCanSwitch && knownLayoutIds[targetLang]) {
    const bin = findImSelect();
    if (bin) {
      const r = spawnSync(bin, [knownLayoutIds[targetLang]], { timeout: 1000 });
      if (r.status === 0) {
        if (isDev) console.log('[QwertySwitcher] [1-FAST] im-select KNOWN → ' + knownLayoutIds[targetLang]);
        return true;
      }
      console.log('[QwertySwitcher] [1-FAST] im-select known FAILED (exit ' + r.status + ')');
    }
  }

  // ─── Проверить: может, уже на нужной раскладке? ───
  // Используем РОБАСТНУЮ проверку (работает без im-select через defaults read)
  const beforeLang = getCurrentLayoutRobust();
  if (beforeLang) {
    if (isDev) console.log('[QwertySwitcher] Current system layout (robust): ' + beforeLang);
    if (beforeLang === targetLang) {
      if (isDev) console.log('[QwertySwitcher] Already on target layout, no switch needed');
      return true;
    }
  }

  // ─── МЕТОД 2: im-select с перебором кандидатов ───
  if (imSelectCanSwitch !== false) {
    const bin = findImSelect();
    if (bin) {
      const candidates = targetLang === 'ru'
        ? ['com.apple.keylayout.Russian', 'com.apple.keylayout.RussianWin',
           'com.apple.keylayout.Russian-Phonetic', 'com.apple.keylayout.Russian-PC',
           'com.apple.keylayout.RussianWin-Phonetic']
        : ['com.apple.keylayout.ABC', 'com.apple.keylayout.US',
           'com.apple.keylayout.USInternational-PC', 'com.apple.keylayout.ABC-QWERTY',
           'com.apple.keylayout.British', 'com.apple.keylayout.USExtended'];

      for (const candidate of candidates) {
        spawnSync(bin, [candidate], { timeout: 500 });
        syncDelay(10);
        const after = imSelectGetCurrentLang();
        if (after && after.lang === targetLang) {
          knownLayoutIds[targetLang] = after.id;
          imSelectCanSwitch = true;
          console.log('[QwertySwitcher] [2] im-select CANDIDATE OK → ' + after.id);
          return true;
        }
      }
      console.log('[QwertySwitcher] [2] im-select candidates all FAILED');
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // TOGGLE-МЕТОДЫ (3, 4, 5)
  // ═══════════════════════════════════════════════════════════════════
  // ОПТИМИЗАЦИЯ v2.0.2: убраны syncDelay(80) и inline-верификация
  // через getCurrentLayoutRobust()/imSelectGetCurrentLang().
  //
  // Почему это безопасно:
  //   - keyTap использует CGEventPost — событие обрабатывается WindowServer
  //     синхронно, раскладка переключается за 1-3ms.
  //   - syncDelay(80) нужен был ТОЛЬКО чтобы defaults read / im-select
  //     увидели обновлённое значени�� для ВЕРИФИКАЦИИ, а не для самого
  //     переключения. Верификация теперь в пост-коррекционной проверке (50ms).
  //   - Каждый toggle-метод: fire → trust → return. Если промахнулся —
  //     пост-коррекция поймает и сделает retry.
  //
  // Результат: ~1ms вместо ~90-300ms на переключение.
  // ═══════════════════════════════════════════════════════════════════

  // ─── МЕТОД 3: keyTap Ctrl+Space (CGEventPost, мгновенный toggle) ───
  if (uIOhookRef && typeof uIOhookRef.keyTap === 'function') {
    const KC_SPACE = 57;
    const KC_CTRL_L = 29;
    uIOhookRef.keyTap(KC_SPACE, [KC_CTRL_L]);
    // CGEventPost обрабатывается синхронно WindowServer — раскладка
    // уже переключена к моменту возврата keyTap. Не ждём, не верифицируем.
    if (isDev) console.log('[QwertySwitcher] [3] keyTap Ctrl+Space fired');
    // Обновить knownLayoutIds асинхронно (для будущих cache-hit)
    setTimeout(() => {
      const imAfter = imSelectGetCurrentLang();
      if (imAfter) {
        knownLayoutIds[imAfter.lang] = imAfter.id;
        currentLayout = imAfter.lang;
        lastLayoutSwitchTime = Date.now();
      }
    }, 50);
    return true;
  }

  // ─── МЕТОД 4: osascript Ctrl+Space ───
  try {
    execFileSync('osascript', [
      '-e', 'tell application "System Events"\n  key code 49 using control down\nend tell',
    ], { timeout: 2000 });
    if (isDev) console.log('[QwertySwitcher] [4] osascript Ctrl+Space fired');
    setTimeout(() => {
      const imAfter = imSelectGetCurrentLang();
      if (imAfter) {
        knownLayoutIds[imAfter.lang] = imAfter.id;
        currentLayout = imAfter.lang;
        lastLayoutSwitchTime = Date.now();
      }
    }, 50);
    return true;
  } catch (e) {
    console.log('[QwertySwitcher] [4] osascript Ctrl+Space ERROR: ' + e.message);
  }

  // ─── МЕТОД 5: osascript Globe/Fn key (Ventura+) ───
  try {
    execFileSync('osascript', [
      '-e', 'tell application "System Events"\n  key code 63\nend tell',
    ], { timeout: 2000 });
    if (isDev) console.log('[QwertySwitcher] [5] osascript Globe key fired');
    setTimeout(() => {
      const imAfter = imSelectGetCurrentLang();
      if (imAfter) {
        knownLayoutIds[imAfter.lang] = imAfter.id;
        currentLayout = imAfter.lang;
        lastLayoutSwitchTime = Date.now();
      }
    }, 50);
    return true;
  } catch (e) {
    console.log('[QwertySwitcher] [5] osascript Globe key ERROR: ' + e.message);
  }

  console.error('[QwertySwitcher] ALL 5 SWITCH METHODS FAILED for target: ' + targetLang);
  console.error('[QwertySwitcher] Install im-select: brew tap daipeihust/tap && brew install im-select');
  console.error('[QwertySwitcher] Or enable Ctrl+Space: System Settings → Keyboard → Shortcuts → Input Sources');
  return false;
}

/**
 * macOS: обнаружить реальные layout ID при старте.
 * 1. Определяет текущую раскладку через im-select
 * 2. Пытается переключиться на другую через кандидатов чтобы узнать её ID
 * 3. Переключается обратно
 * Результат: knownLayoutIds заполнен, imSelectCanSwitch определён
 */
function discoverMacLayoutIds() {
  const { spawnSync } = require('child_process');
  const bin = findImSelect();

  if (!bin) {
    console.warn('[QwertySwitcher] im-select not found — discovery skipped');
    return;
  }

  // Шаг 1: Узнать текущую раскладку
  const current = imSelectGetCurrentLang();
  if (!current) {
    console.warn('[QwertySwitcher] Cannot detect current layout — discovery skipped');
    return;
  }

  knownLayoutIds[current.lang] = current.id;
  console.log(`[QwertySwitcher] Discovery: current = ${current.lang} (${current.id})`);

  // Шаг 2: Попробовать переключиться на ДРУГУЮ раскладку
  const otherLang = current.lang === 'ru' ? 'en' : 'ru';
  const candidates = otherLang === 'ru'
    ? ['com.apple.keylayout.Russian', 'com.apple.keylayout.RussianWin',
       'com.apple.keylayout.Russian-Phonetic', 'com.apple.keylayout.Russian-PC',
       'com.apple.keylayout.RussianWin-Phonetic']
    : ['com.apple.keylayout.ABC', 'com.apple.keylayout.US',
       'com.apple.keylayout.USInternational-PC', 'com.apple.keylayout.ABC-QWERTY',
       'com.apple.keylayout.British', 'com.apple.keylayout.USExtended'];

  for (const candidate of candidates) {
    spawnSync(bin, [candidate], { timeout: 500 });
    syncDelay(10); // Дать macOS пропагировать (оптимизировано)
    const after = imSelectGetCurrentLang();
    if (after && after.lang === otherLang) {
      knownLayoutIds[otherLang] = after.id;
      imSelectCanSwitch = true;
      // Вернуть исходную раскладку
      spawnSync(bin, [current.id], { timeout: 500 });
      console.log(`[QwertySwitcher] Discovery: ${otherLang} = ${after.id} (im-select CAN switch)`);
      console.log(`[QwertySwitcher] Known layouts: EN=${knownLayoutIds.en}, RU=${knownLayoutIds.ru}`);
      return;
    }
  }

  imSelectCanSwitch = false;
  console.warn('[QwertySwitcher] Discovery: im-select CANNOT switch (will use Ctrl+Space)');
  console.log(`[QwertySwitcher] Known layouts: EN=${knownLayoutIds.en}, RU=${knownLayoutIds.ru}`);
}

// ──�� АТОМАРНАЯ КОРРЕКЦИЯ СЛОВА ─────────────────────────────────────
// Все 3 шага (select → paste → switch) выполняются
// СИНХРОННО в main process, без race conditions.
// Clipboard-based paste обеспечивает корректный ввод независимо от раскладки.
//
// СКОРОСТЬ: используем uIOhook.keyTap() (нативный CGEventPost, ~1ms на событие)
// вместо osascript (~100ms на каждый spawn). Общее время коррекции: 10-30ms.
// Fallback на одну osascript если keyTap недоступен.

// uiohook-napi scan codes для симуляции
const KC_ARROW_LEFT = 57419;  // 0xE04B — Left Arrow
const KC_SHIFT_L    = 42;     // 0x002A — Left Shift
const KC_META_L     = 3675;   // 0x0E5B — Left Meta (Cmd)
const KC_V          = 47;     // V key

function correctWordAtomic(originalLen, corrected, targetLang) {
  const platform = process.platform;
  const t0 = Date.now();
  if (isDev) console.log('[QwertySwitcher] Atomic correction: ' + originalLen + ' chars → ' + targetLang);

  // Поставить флаг: игнорировать собственные нажатия.
  // КРИТИЧНО: флаг должен быть true на ВСЮ длительность коррекции.
  // v2.0.2: switchSystemLayout теперь ~1-5ms (без syncDelay/верификации).
  // Иначе keyTap Ctrl+Space из switchLayoutMac утекает в renderer
  // и ошибочно считается двойным Ctrl → undo → раскладка откатывается.
  isCorrecting = true;

  try {
    if (platform === 'darwin') {
      // ═══ СПОСОБ 1: uIOhook.keyTap — МГНОВЕННЫЙ (CGEventPost, ~1ms/событие) ═══
      if (uIOhookRef && typeof uIOhookRef.keyTap === 'function') {
        // Шаг 1: clipboard (in-process, мгновенно)
        clipboard.writeText(corrected);

        // ═══ v2.0.2: SWITCH FIRST, THEN PASTE — ВСЁ МГНОВЕННО ═══
        // Раскладка переключается ПЕРВОЙ — иначе пользователь начнёт
        // печатать следующее слово в неправильной раскладке.
        // switchLayoutMac теперь ~1-5ms (keyTap без syncDelay/верификации),
        // поэтому задержка не ощутима.

        // Шаг 2: Переключить раскладку (мгновенно через keyTap, ~1-5ms)
        switchSystemLayout(targetLang);

        // Шаг 3: Shift+Left × N — выделить предыдущие символы
        for (let i = 0; i < originalLen; i++) {
          uIOhookRef.keyTap(KC_ARROW_LEFT, [KC_SHIFT_L]);
        }

        // Шаг 4: Cmd+V — вставить (заменяет выделение)
        uIOhookRef.keyTap(KC_V, [KC_META_L]);

        if (isDev) console.log('[QwertySwitcher] keyTap correction in ' + (Date.now() - t0) + 'ms');

        // Восстановить clipboard через 500ms
        setTimeout(() => { try { clipboard.writeText(''); } catch (e) {} }, 500);

      } else {
        // ═══ СПОСОБ 2: ОДНА osascript — fallback если keyTap недоступен ═══
        if (isDev) console.log('[QwertySwitcher] keyTap unavailable, osascript fallback');
        const { execFileSync } = require('child_process');

        clipboard.writeText(corrected);

        // Переключить раскладку ПЕРВЫМ (мгновенно, ~1-5ms)
        switchSystemLayout(targetLang);

        // Объединить select + paste в ОДИН osascript
        const script = `tell application "System Events"
  repeat ${originalLen} times
    key code 123 using shift down
  end repeat
  delay 0.02
  keystroke "v" using command down
end tell`;
        execFileSync('osascript', ['-e', script], { timeout: 5000 });

        if (isDev) console.log('[QwertySwitcher] osascript correction in ' + (Date.now() - t0) + 'ms');

        // Восстановить clipboard через 500ms
        setTimeout(() => { try { clipboard.writeText(''); } catch (e) {} }, 500);
      }
    } else {
      // Windows/Linux: layout-dependent typing → раскладку ПЕРВОЙ, потом backspace + type
      switchSystemLayout(targetLang);
      simulateBackspace(originalLen);
      simulateTyping(corrected);
    }

    if (isDev) console.log('[QwertySwitcher] Atomic correction in ' + (Date.now() - t0) + 'ms');
  } catch (e) {
    console.error('[QwertySwitcher] Atomic correction failed:', e.message);
  } finally {
    // Снять флаг через 15ms — даём CGEventPost round-trip завершиться.
    // CGEventPost → WindowServer → uiohook ≈ 1-5ms, 15ms = надёжный запас.
    // При 5ms под нагрузкой некоторые phantom Ctrl/V события успевали просочиться.
    // Renderer-side CORRECTION_CTRL_COOLDOWN_MS (400ms) добавляет ещё слой защиты.
    setTimeout(() => { isCorrecting = false; }, 15);
  }

  // ═══════════════════════════════════════════════════════════════════
  // ПОСТ-КОРРЕКЦИОННАЯ ВЕРИФИКАЦИЯ + RETRY (250ms после коррекции)
  // ═══════════════════════════════════════════════════════════════════
  // Главная гарантия: после исправления слова клавиатура ОБЯЗАНА быть
  // на правильной раскладке. Если switchSystemLayout провалился —
  // пользователь будет печатать следующее слово в неправильной раскладке
  // → движок опять исправит → бесконечный цикл коррекций.
  //
  // Правильное поведение: ОДНО исправление → переключение → всё.
  // Дальше пользователь ��ечатает нормально до следующей забытой смены.
  //
  // 50ms задержка (оптимизировано v2.0.2): isCorrecting уже false (5ms), macOS завершила
  // все пропагации, im-select точно видит реальную раскладку.
  // Уменьшено с 100ms → 50ms: keyTap переключает за 1-3ms (без syncDelay/верификации),
  // 50ms достаточно чтобы defaults read / im-select увидели реальную раскладку.
  if (platform === 'darwin') {
    const _targetLang = targetLang; // Замыкание
    setTimeout(() => {
      try {
        // РОБАСТНАЯ проверка — работает без im-select через defaults read
        const realLang = getCurrentLayoutRobust();
        if (!realLang) {
          console.warn('[QwertySwitcher] POST-CORRECTION CHECK: cannot detect layout (no im-select, defaults read failed)');
          return;
        }
        if (realLang !== _targetLang) {
          console.warn('[QwertySwitcher] POST-CORRECTION CHECK: layout is ' + realLang + ' but MUST be ' + _targetLang + ' — RETRYING switch!');
          // Сбросить кэш чтобы cache-first в switchLayoutMac не вернул true по устаревшим д��нным
          lastLayoutSwitchTime = 0;
          currentLayout = realLang;
          // Повторная попытка — через полный switchLayoutMac
          const retryOk = switchLayoutMac(_targetLang);
          if (retryOk) {
            currentLayout = _targetLang;
            lastLayoutSwitchTime = Date.now();
            if (isDev) console.log('[QwertySwitcher] POST-CORRECTION RETRY: SUCCESS → ' + _targetLang);
          } else {
            console.error('[QwertySwitcher] POST-CORRECTION RETRY: STILL FAILED → layout stuck on ' + realLang);
          }
        } else {
          // Всё хорошо: раскладка переключена, обновить currentLayout на всякий случай
          currentLayout = _targetLang;
          if (isDev) console.log('[QwertySwitcher] POST-CORRECTION CHECK: confirmed ' + _targetLang);
        }
      } catch (e) {
        console.error('[QwertySwitcher] POST-CORRECTION CHECK error:', e.message);
      }
    }, 50);
  }
}

// ─── IPC обработчики ─────────────────────────────────────────────────

function setupIPC() {
  // Управление окном
  ipcMain.on('window:minimize-to-tray', () => mainWindow?.hide());
  ipcMain.on('window:show', () => mainWindow?.show());
  ipcMain.on('window:quit', () => {
    app.isQuitting = true;
    stopKeyboardHook();
    mainWindow?.destroy();
    app.quit();
  });

  // Управление хуком
  ipcMain.on('hook:start', () => startKeyboardHook());
  ipcMain.on('hook:stop', () => stopKeyboardHook());

  // Симуляция клавиш (с валидацией входных данных)
  ipcMain.on('keys:backspace', (_, count) => {
    // Ограничение: максимум 100 backspace за раз (защита от злупотребления)
    const safeCount = Math.min(Math.max(0, parseInt(count, 10) || 0), 100);
    if (safeCount > 0) simulateBackspace(safeCount);
  });

  ipcMain.on('keys:type', (_, text) => {
    // Ограничение: максимум 200 символов за раз
    if (typeof text !== 'string' || text.length === 0) return;
    const safeText = text.slice(0, 200);
    simulateTyping(safeText);
  });

  ipcMain.on('keys:switch-layout', (_, lang) => {
    // Только 'ru' или 'en' — никаких других значений
    if (lang === 'ru' || lang === 'en') {
      switchSystemLayout(lang);
    }
  });

  // ─── Атомарная коррекция слова (backspace + paste + switch — всё синхронно) ──
  ipcMain.on('keys:correct-word', (_, data) => {
    if (isDev) console.log('[QwertySwitcher] IPC keys:correct-word received: len=' + (data && data.originalLen) + ', target=' + (data && data.targetLang));
    if (!data || typeof data !== 'object') return;
    const { originalLen, corrected, targetLang } = data;
    const safeLen = Math.min(Math.max(0, parseInt(originalLen, 10) || 0), 100);
    if (safeLen === 0) return;
    if (typeof corrected !== 'string' || corrected.length === 0 || corrected.length > 200) return;
    if (targetLang !== 'ru' && targetLang !== 'en') return;
    correctWordAtomic(safeLen, corrected, targetLang);
  });

  // Состояние движка (для обновления трей-меню)
  ipcMain.on('engine:state', (_, state) => {
    isEngineEnabled = !!state?.enabled;
    isEnginePaused = !!state?.paused;
    updateTrayMenu();
  });

  // Запрос статуса Accessibility из renderer
  ipcMain.handle('accessibility:check', () => {
    return checkAccessibility(false);
  });

  ipcMain.on('accessibility:request', () => {
    checkAccessibility(true);
    setTimeout(() => {
      if (!checkAccessibility(false)) {
        showAccessibilityDialog();
        startAccessibilityPolling();
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('accessibility:status', { granted: true });
      }
    }, 1000);
  });

  // ─── Автозапуск при входе в систему ──────────────────────────────────
  ipcMain.handle('settings:set-auto-start', (_, enabled) => {
    try {
      const shouldAutoStart = !!enabled;
      app.setLoginItemSettings({
        openAtLogin: shouldAutoStart,
        // macOS: запускать скрытым (в трей)
        openAsHidden: true,
      });
      console.log('[QwertySwitcher] Auto-start set: ' + shouldAutoStart);
      return true;
    } catch (e) {
      console.error('[QwertySwitcher] setAutoStart error:', e.message);
      return false;
    }
  });

  // ─── Синхронизация исключённых приложений из renderer ─────────────────
  let excludedApps = [];
  ipcMain.on('settings:sync-excluded-apps', (_, apps) => {
    if (!Array.isArray(apps)) return;
    // Валидация: только строки, макс 50 приложений, макс 100 символов каждое
    excludedApps = apps
      .filter(a => typeof a === 'string' && a.length > 0 && a.length <= 100)
      .slice(0, 50)
      .map(a => a.toLowerCase());
    console.log('[QwertySwitcher] Excluded apps synced: ' + excludedApps.length + ' apps');
  });

  // ─── Синхронизация hotkey config из renderer ──────────────────────────
  let hotkeyConfig = { undoKey: 'ctrl', convertKey: 'F6' };
  ipcMain.on('settings:sync-hotkey-config', (_, config) => {
    if (!config || typeof config !== 'object') return;
    if (config.undoKey === 'ctrl' || config.undoKey === 'capslock') {
      hotkeyConfig.undoKey = config.undoKey;
    }
    if (typeof config.convertKey === 'string' && config.convertKey.length <= 50) {
      hotkeyConfig.convertKey = config.convertKey;
      convertHotkeyParsed = parseConvertHotkey(config.convertKey);
      console.log('[QwertySwitcher] Convert hotkey set: ' + config.convertKey +
        (convertHotkeyParsed ? ' → keycode=' + convertHotkeyParsed.keycode : ' (off)'));
    }
    console.log('[QwertySwitcher] Hotkey config synced: undoKey=' + hotkeyConfig.undoKey + ', convertKey=' + hotkeyConfig.convertKey);
  });

  // Открыть внешнюю ссылку (с белым списком)
  ipcMain.on('shell:open-external', (_, url) => {
    if (typeof url !== 'string') return;
    const allowed = [
      'https://qwertyswitcher.ru',
      'mailto:privacy@qwertyswitcher.ru',
    ];
    if (allowed.some(prefix => url.startsWith(prefix))) {
      shell.openExternal(url);
    } else {
      console.warn('[QwertySwitcher] Blocked external URL in main process:', url);
    }
  });

  // ─── SafeStorage (OS keychain) ──────────────────────────────────────

  ipcMain.handle('safe-storage:available', () => {
    return safeStorage.isEncryptionAvailable();
  });

  ipcMain.handle('safe-storage:get', (_, key) => {
    if (typeof key !== 'string' || key.length === 0 || key.length > 100) return null;
    // БЕЗОПАСНОСТЬ: валидация ключа — только буквы, цифры и дефисы.
    // Предотвращает path traversal через ../../ в имени файла.
    if (!/^[a-zA-Z0-9-]+$/.test(key)) return null;
    try {
      if (!safeStorage.isEncryptionAvailable()) return null;
      const configPath = path.join(app.getPath('userData'), `safe-${key}.enc`);
      if (!fs.existsSync(configPath)) return null;
      const encrypted = fs.readFileSync(configPath);
      return safeStorage.decryptString(encrypted);
    } catch (e) {
      console.error('[SafeStorage] Get error:', e.message);
      return null;
    }
  });

  ipcMain.handle('safe-storage:set', (_, key, value) => {
    if (typeof key !== 'string' || key.length === 0 || key.length > 100) return false;
    if (typeof value !== 'string' || value.length > 1024) return false;
    // БЕЗОПАСНОСТЬ: валидация ключа — только буквы, цифры и дефисы.
    if (!/^[a-zA-Z0-9-]+$/.test(key)) return false;
    try {
      if (!safeStorage.isEncryptionAvailable()) return false;
      const encrypted = safeStorage.encryptString(value);
      const configPath = path.join(app.getPath('userData'), `safe-${key}.enc`);
      fs.writeFileSync(configPath, encrypted);
      return true;
    } catch (e) {
      console.error('[SafeStorage] Set error:', e.message);
      return false;
    }
  });
}

// ─── Инициализация приложения ────────────────────────────────────────

// macOS: одна инстанция
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(() => {
  // ─── ПРОВЕРКА ЦЕЛОСТНОСТИ КОДА ────────────────────────────────────
  // Детектит модификации и пиратские копии
  const integrityOk = integrityCheck.verifyIntegrity();
  if (!integrityOk) {
    dialog.showErrorBox(
      'QwertySwitcher — Ошибка безопасности',
      'Приложение было модифицировано и может быть небезопасным.\n\n' +
      'Скачайте оригинальную версию с официального сайта:\n' +
      'https://qwertyswitcher.ru\n\n' +
      'Приложение будет закрыто.'
    );
    app.quit();
    return;
  }

  setupIPC();
  createWindow();
  createTray();
  startMemoryWatchdog(); // PERFORMANCE FIX v2.0.4

  // macOS: при акивации приложения показать окно
  app.on('activate', () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });
});

// macOS: не завершать приложение при закрытии всех окон
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  stopKeyboardHook();
  // PERFORMANCE FIX v2.0.4: очистка ВСЕХ интервалов при выходе
  if (accessibilityCheckInterval) {
    clearInterval(accessibilityCheckInterval);
    accessibilityCheckInterval = null;
  }
  stopWindowTitleMonitor();
  stopLayoutPolling();
  if (memoryWatchdogInterval) {
    clearInterval(memoryWatchdogInterval);
    memoryWatchdogInterval = null;
  }
});

// ═══ PERFORMANCE FIX v2.0.4: MEMORY WATCHDOG ═══
// Каждые 60 секунд проверяем RSS. Если > 300MB — принудительный GC + предупреждение.
// Нормальный RSS для QwertySwitcher: 80-150MB. Если растёт до 300+ — утечка.
let memoryWatchdogInterval = null;
const MEMORY_WATCHDOG_INTERVAL = 60000; // 60 сек
const MEMORY_WARNING_THRESHOLD = 300 * 1024 * 1024; // 300MB

function startMemoryWatchdog() {
  if (memoryWatchdogInterval) return;
  memoryWatchdogInterval = setInterval(() => {
    const mem = process.memoryUsage();
    if (mem.rss > MEMORY_WATCHDOG_THRESHOLD) {
      console.warn('[QwertySwitcher] MEMORY WARNING: RSS=' + (mem.rss / 1048576).toFixed(1) + 'MB, heap=' + (mem.heapUsed / 1048576).toFixed(1) + 'MB');
      // Попросить V8 сделать GC (если запущено с --expose-gc)
      if (typeof global.gc === 'function') {
        global.gc();
        console.log('[QwertySwitcher] Forced GC triggered');
      }
    }
  }, MEMORY_WATCHDOG_INTERVAL);
}

const MEMORY_WATCHDOG_THRESHOLD = MEMORY_WARNING_THRESHOLD;

// ─── Вспомогательные функции ────────────────────────────────────────

function createFallbackTrayIcon() {
  // ═══════════════════════════════════════════════════════════════════
  // Программная генерация иконки трея с АНТИАЛИАСИНГОМ.
  // Рендер на 128×128, затем resize → чёткая иконка на любом DPI.
  //
  // macOS: чёрный + alpha на прозрачном (Template Image → auto dark mode)
  // Windows/Linux: белый + alpha на прозрачном
  //
  // Дизайн: буква "Q" — кольцо + диагональный хвостик.
  // Smoothstep антиалиасинг на всех краях.
  // ═══════════════════════════════════════════════════════════════════
  try {
    var sz = 128;
    var buf = Buffer.alloc(sz * sz * 4, 0);

    var isMac = process.platform === 'darwin';
    var cr = isMac ? 0 : 255;
    var cg = isMac ? 0 : 255;
    var cb = isMac ? 0 : 255;

    // Q параметры (128×128 координаты)
    var qcx = 60, qcy = 58;
    var outerR = 42, innerR = 26, aaW = 1.5;
    var tx1 = 68, ty1 = 66, tx2 = 102, ty2 = 100, tThick = 9;

    for (var py = 0; py < sz; py++) {
      for (var px = 0; px < sz; px++) {
        var ddx = px - qcx, ddy = py - qcy;
        var dist = Math.sqrt(ddx * ddx + ddy * ddy);

        // Кольцо с антиалиасингом
        var tOuter = Math.max(0, Math.min(1, (dist - (outerR - aaW)) / (2 * aaW)));
        var outerA = 1 - tOuter * tOuter * (3 - 2 * tOuter);
        var tInner = Math.max(0, Math.min(1, (dist - (innerR - aaW)) / (2 * aaW)));
        var innerA = tInner * tInner * (3 - 2 * tInner);
        var ringA = outerA * innerA;

        // Хвостик — расстояние до отрезка
        var segDx = tx2 - tx1, segDy = ty2 - ty1;
        var segLenSq = segDx * segDx + segDy * segDy;
        var segT = segLenSq > 0 ? Math.max(0, Math.min(1, ((px - tx1) * segDx + (py - ty1) * segDy) / segLenSq)) : 0;
        var projX = tx1 + segT * segDx, projY = ty1 + segT * segDy;
        var tailDist = Math.sqrt((px - projX) * (px - projX) + (py - projY) * (py - projY));
        var halfT = tThick / 2;
        var tTail = Math.max(0, Math.min(1, (tailDist - (halfT - aaW)) / (2 * aaW)));
        var tailA = 1 - tTail * tTail * (3 - 2 * tTail);

        var alpha = Math.max(ringA, tailA);
        if (alpha < 1) alpha = Math.min(1, alpha);

        if (alpha > 0.003) {
          var idx = (py * sz + px) * 4;
          buf[idx] = cr;
          buf[idx + 1] = cg;
          buf[idx + 2] = cb;
          buf[idx + 3] = Math.round(alpha * 255);
        }
      }
    }

    var icon = nativeImage.createFromBuffer(buf, { width: sz, height: sz });

    if (isMac) {
      // 44×44 = @2x для 22pt tray slot на Retina
      icon = icon.resize({ width: 44, height: 44, quality: 'best' });
      icon.setTemplateImage(true);
    } else {
      icon = icon.resize({ width: 32, height: 32, quality: 'best' });
    }

    console.log('[Tray] Programmatic AA icon created (' + (isMac ? '44x44 template' : '32x32') + ')');
    return icon;
  } catch (e) {
    console.error('[Tray] Failed to create fallback icon:', e.message);
    return nativeImage.createEmpty();
  }
}