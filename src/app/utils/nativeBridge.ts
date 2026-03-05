// Native Bridge — абстракция над нативными API
// В Electron: реальный перехват клавиатуры через preload bridge (window.electronAPI)
// В браузере: заглушки с логированием для веб-превью
//
// Архитектура:
//   Renderer (этот файл) ↔ Preload (contextBridge) ↔ Main Process (uiohook, exec)
//   contextIsolation: true, nodeIntegration: false
//
// Окно: frameless 600×600, без ресайза. Крестик сворачивает в трей.
//
// БЕЗОПАСНОСТЬ v2:
// - В Electron: isSecurityPaused от main process при обнаружении чувствительных окон
//   (мониторинг заголовка каждые 2 сек через osascript/powershell/xdotool)
// - В веб-превью: isWindowFocused — при потере фокуса вкладки демо-обработка блокируется
// - Усиленная looksLikePassword: ловит camelCase и mid-word uppercase пароли
// - Автоочистка lastCorrection из localStorage через 2 секунды
// БЕЗОПАСНОСТЬ v3:
// - MAX_BUFFER_LENGTH (32 символа) — буфер не растёт бесконечно
// - Таймер бездействия (5 сек) — буфер не залипает в RAM при переключении приложения
// - looksLikeUrlOrToken: детекция URL, API-ключей, UUID, hex/base64-строк
// - Инкрементальная проверка URL/токенов на каждом символе
// - LastCorrection: RAM-only (не сохраняется в localStorage)
// - Device salt: Electron → safeStorage (OS keychain), web → localStorage fallback
// БЕЗОПАСНОСТЬ v4:
// - Paste protection: Ctrl+V / Cmd+V → буфер очищается, движок замораживается на 1 сек
// - Все console.log очищены от plaintext (только факт срабатывания)
// - Title окна НЕ отправляется в renderer через IPC (только boolean detected)
import { analyzeText, type SwitchSuggestion, convertEnToRu, convertRuToEn, refineCorrectedOutput, detectCapsLockIssue, fixCapsLock, shouldFixCapsLock, analyzeWithWordNgrams } from './switcherEngine';
import {
  recordWordTyped,
  recordCorrectionAccepted,
  recordCorrectionUndone,
  setLastCorrection,
  getLastCorrection,
  clearLastCorrection,
  canUndoCorrection,
  getIsPaused,
  togglePause,
  recordBackspace,
  looksLikeCaptcha,
  isAppExcluded,
  getHotkeyConfig,
  startRetypeTracking,
  checkRetypeMatch,
  clearRetypeTracking,
  recordUserBigram,
} from './learningProfile';

// ─── Определение среды ───────────────────────────────────────────────

const electronAPI = typeof window !== 'undefined' && (window as any).electronAPI;
const isElectron = !!electronAPI;

// ─── Типы ────────────────────────────────────────────────────────────

export interface KeyEvent {
  keychar: number;   // Unicode символ (только в 'input' событии)
  keycode: number;   // Физический код клавиши
  type: 'keydown' | 'keyup' | 'keypress' | 'input';
}

export interface HookCallbacks {
  onWordCorrected?: (original: string, corrected: string, lang: 'ru' | 'en') => void;
  onLayoutSwitched?: (lang: 'ru' | 'en') => void;
  onStatsUpdate?: (type: 'auto' | 'manual', fromLang: string, toLang: string) => void;
  onPauseToggled?: (paused: boolean) => void;
  onCorrectionUndone?: (original: string, corrected: string) => void;
  onExclusionCreated?: (word: string) => void;
  onInlineSensitiveToggled?: (active: boolean) => void;
  onCapsLockFixed?: (original: string, fixed: string) => void;
  onSelectionConverted?: (fromLang: string, toLang: string, originalText?: string, convertedText?: string) => void;
}

// ─── Буфер слов ─────────────────────────────────────────────────────

let wordBuffer = '';
let isHookActive = false;
let callbacks: HookCallbacks = {};
let confidenceThreshold = 0.6;
let hookAutoSwitch = true;
let hookSwitchOnSpace = true;
let hookCapsLockFix = true;    // Исправление инвертированного регистра (CapsLock)
let isSecurityPaused = false; // Автопауза при паролях (от main process)
let isWindowFocused = true;   // БЕЗОПАСНОСТЬ v2: false = полный игнор всех keyEvent

// ─── Phrase context: rolling buffer of recent words ─────────────────
// Хранит последние 5 слов для фразового контекста.
// Используется для улучшения распознавания коротких слов:
// «на» само по себе может быть RU или EN, но «на столе» — однозначно RU.
// LEARNING v3: персистируется в localStorage — контекст восстанавливается
// после перезапуска, движок сразу знает «язык сессии».
const MAX_PHRASE_BUFFER = 5;
const recentWords: string[] = [];
const RECENT_WORDS_KEY = 'qwerty-switcher-recent-words';

let recentWordsSaveTimer: ReturnType<typeof setTimeout> | null = null;

function saveRecentWords(): void {
  if (recentWordsSaveTimer) clearTimeout(recentWordsSaveTimer);
  recentWordsSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(RECENT_WORDS_KEY, JSON.stringify(recentWords));
    } catch (e) { /* ignore */ }
    recentWordsSaveTimer = null;
  }, 3000); // debounce 3s — не пишем на каждое слово
}

function loadRecentWords(): void {
  try {
    const stored = localStorage.getItem(RECENT_WORDS_KEY);
    if (stored) {
      const words = JSON.parse(stored) as string[];
      recentWords.length = 0;
      // Берём только последние MAX_PHRASE_BUFFER слов, фильтруем мусор
      words
        .filter(w => typeof w === 'string' && w.length >= 2 && w.length <= 50)
        .slice(-MAX_PHRASE_BUFFER)
        .forEach(w => recentWords.push(w));
      if (recentWords.length > 0) {
        console.log('[QwertySwitcher] Phrase context restored: ' + recentWords.length + ' words');
      }
    }
  } catch (e) { /* ignore */ }
}

function addToRecentWords(word: string): void {
  if (!word || word.length < 2) return;
  recentWords.push(word);
  while (recentWords.length > MAX_PHRASE_BUFFER) {
    recentWords.shift();
  }
  saveRecentWords();
}

function getRecentWordsContext(): string {
  return recentWords.join(' ');
}

// ─── Per-app exclusion: skip analysis in excluded apps ──────────────
let currentActiveApp = '';

/** Called from Electron IPC when active window changes */
export function setActiveApp(appName: string): void {
  currentActiveApp = appName;
}

function isCurrentAppExcluded(): boolean {
  return isAppExcluded(currentActiveApp);
}

// ─── БЕЗОПАСНОСТЬ v3: буфер-ограничения ─────────────────────────────
// Ни одно реальное слово не длиннее 32 символов. Если буфер растёт дальше —
// это пароль, API-ключ, URL или мусор. Очистить немедленно.
const MAX_BUFFER_LENGTH = 32;

// Таймер бездействия: если пользователь не печатает 5 секунд — буфер обнуляется.
// П��едотвращает «залипание» чувствительных данных в RAM при переключении
// на другое иложение без пробела/Enter.
let bufferInactivityTimer: ReturnType<typeof setTimeout> | null = null;
const BUFFER_INACTIVITY_MS = 5_000; // 5 секунд
// PERFORMANCE FIX v2.1.2: timestamp вместо clearTimeout+setTimeout на каждый символ
let lastKeystrokeTime = 0;

function resetBufferInactivityTimer(): void {
  lastKeystrokeTime = Date.now();
  // Таймер ставим только если его нет — не пересоздаём на каждый символ
  if (!bufferInactivityTimer) {
    bufferInactivityTimer = setInterval(() => {
      if (wordBuffer.length > 0 && Date.now() - lastKeystrokeTime >= BUFFER_INACTIVITY_MS) {
        wordBuffer = '';
        if (bufferInactivityTimer) {
          clearInterval(bufferInactivityTimer);
          bufferInactivityTimer = null;
        }
      }
      // Если буфер пуст — остановить поллинг
      if (wordBuffer.length === 0 && bufferInactivityTimer) {
        clearInterval(bufferInactivityTimer);
        bufferInactivityTimer = null;
      }
    }, 2000); // проверка каждые 2 сек — дёшево и точно
  }
}

// ─── БЕЗОПАСНОСТЬ v4: Paste protection (Ctrl+V / Cmd+V) ────────────
// Вставка из буфера обмена может содержать пароли, токены, API-ключи.
// При детекции Ctrl+V / Cmd+V буфер мгновенно очищается и движок
// замораживается на 1 секунду (время вставки + возможные phantom events).
let lastCtrlDownTime = 0;      // Timestamp последнего Ctrl/Cmd keydown
let isPasteProtected = false;  // Временная заморозка после paste
let pasteProtectionTimer: ReturnType<typeof setTimeout> | null = null;
const PASTE_PROTECTION_MS = 1_000; // 1 секунда заморозки после вставки
const V_KEYCODE = 47;          // uiohook-napi keycode для V

function enterPasteProtection(): void {
  isPasteProtected = true;
  wordBuffer = '';
  if (pasteProtectionTimer) clearTimeout(pasteProtectionTimer);
  pasteProtectionTimer = setTimeout(() => {
    isPasteProtected = false;
    pasteProtectionTimer = null;
    console.log('[QwertySwitcher] Paste protection expired (1s)');
  }, PASTE_PROTECTION_MS);
  console.log('[QwertySwitcher] Paste detected (Ctrl/Cmd+V) — buffer cleared, engine frozen for 1s');
}

// ─── Inline Sensitive Trigger ───────────────────────────────────────
// Когда пользователь набирает слово-триггер (например «пароль» или «password»),
// движок входит в «чувствительный режим»: последующий ввод НЕ анализируется,
// НЕ корректируется и НЕ записывается в профиль обучения.
// Это защищает пароли, которые отправляют в мессенджерах:
//   «вот тебе пароль: MyS3cret» — слово «MyS3cret» не будет тронуто.
// Режим снимается по Enter (отправка сообщения) или через 30 секунд.

let inlineSensitiveMode = false;
let inlineSensitiveTimer: ReturnType<typeof setTimeout> | null = null;
const INLINE_SENSITIVE_TIMEOUT = 30_000; // 30 секунд

// Слова-триггеры (lowercase). При обнаружении — немедленная заморозка.
// Включены все словоформы, жаргон и типичные сокращения.
const INLINE_SENSITIVE_TRIGGERS: string[] = [
  // ── Пароли (RU) ──
  'пароль', 'пароли', 'паролем', 'паролей', 'паролю', 'паролях',
  'пасс', 'пассворд', 'пассворды',
  // ── Логин (RU) ──
  'логин', 'логины', 'логином', 'логинов', 'логина',
  'залогинься', 'залогиниться', 'залогинись', 'залогинилась', 'залогинился',
  // ── Код / СМС (RU) ──
  'код', 'коды', 'кода', 'кодом', 'кодов',
  'смс', 'смска', 'смски',
  // ── Контакты (RU) ──
  'почта', 'почту', 'почты', 'почтой', 'почте',
  'номер', 'номера', 'номеров', 'номерок', 'номерком',
  'тл', 'тел', 'телефон', 'телефона', 'телефоном', 'телефоны',
  // ── Финансы (RU) ──
  'банк', 'банка', 'банку', 'банком',
  'карта', 'карту', 'карты', 'картой', 'карте',
  'кошелек', 'кошелёк', 'кошелька', 'кошельку',
  'киви', 'qiwi',
  'цвц', 'свс',
  // ── Разное (RU) ──
  'кредс',
  'секрет', 'секреты', 'секрета', 'секретом', 'секретный', 'секретных',
  'токен', 'токены', 'токена', 'токеном', 'токенов',
  // ── Passwords (EN) ──
  'password', 'passwords', 'passwd', 'passw', 'passphrase',
  // ── Login (EN) ──
  'login', 'logins', 'signin',
  // ── Credentials (EN) ──
  'credentials', 'creds', 'credential',
  // ── Code / SMS (EN) ──
  'code', 'codes', 'sms', 'otp',
  // ── Finance (EN) ──
  'cvc', 'cvv', 'pin', 'pincode',
  'card', 'cardnumber',
  'wallet', 'bank',
  // ── Other (EN) ──
  'secret', 'secrets', 'token', 'tokens',
];

// Предвычисленные конвертированные формы триггеров (lazy).
// «gfhjkm» (набрано в EN вместо RU «пароль») → тоже триггер.
// «зфыыцщкв» (набрано в RU вместо EN «password») → тоже триггер.
// Lazy-инициализация: Set строится при первом вызове isSensitiveTriggerWord(),
// чтобы избежать TDZ-ошибки (enToRu/ruToEn из switcherEngine ещё не готовы
// в момент загрузки модуля nativeBridge).
let _convertedTriggers: Set<string> | null = null;

function getConvertedTriggers(): Set<string> {
  if (_convertedTriggers) return _convertedTriggers;
  _convertedTriggers = new Set<string>();
  for (const trigger of INLINE_SENSITIVE_TRIGGERS) {
    // Оригинал
    _convertedTriggers.add(trigger);
    // EN→RU конвертация (для русских триггеров, набранных в EN раскладке)
    const asRu = convertEnToRu(trigger).toLowerCase();
    if (asRu !== trigger) _convertedTriggers.add(asRu);
    // RU→EN конвертация (для английских триггеров, набранных в RU раскладке)
    const asEn = convertRuToEn(trigger).toLowerCase();
    if (asEn !== trigger) _convertedTriggers.add(asEn);
  }
  return _convertedTriggers;
}

/**
 * Проверить, является ли слово триггером «чувствительного режима».
 * Удаляет начальную и завершающую пунктуацию (двоеточие, запятая и т.д.)
 * перед проверкой. Также проверяет конвертированные формы (неправильная раскладка).
 */
function isSensitiveTriggerWord(word: string): boolean {
  const cleaned = word
    .replace(/^[^a-zA-Zа-яА-ЯёЁ]+/, '')
    .replace(/[^a-zA-Zа-яА-ЯёЁ]+$/, '')
    .toLowerCase();
  if (cleaned.length < 2) return false;
  return getConvertedTriggers().has(cleaned);
}

function enterInlineSensitiveMode(): void {
  inlineSensitiveMode = true;
  wordBuffer = '';
  if (inlineSensitiveTimer) clearTimeout(inlineSensitiveTimer);
  inlineSensitiveTimer = setTimeout(() => {
    exitInlineSensitiveMode();
    console.log('[QwertySwitcher] Inline sensitive mode auto-expired (30s)');
  }, INLINE_SENSITIVE_TIMEOUT);
  console.log('[QwertySwitcher] ⚠ Inline sensitive mode ON — subsequent input will not be analyzed');
  callbacks.onInlineSensitiveToggled?.(true);
}

function exitInlineSensitiveMode(): void {
  if (!inlineSensitiveMode) return;
  inlineSensitiveMode = false;
  wordBuffer = '';
  if (inlineSensitiveTimer) {
    clearTimeout(inlineSensitiveTimer);
    inlineSensitiveTimer = null;
  }
  console.log('[QwertySwitcher] Inline sensitive mode OFF');
  callbacks.onInlineSensitiveToggled?.(false);
}

/** Публичный геттер — для UI-индикатора (если понадобится) */
export function isInlineSensitive(): boolean {
  return inlineSensitiveMode;
}

// Функция отписки от событий клавиш
let keyEventCleanup: (() => void) | null = null;

// ─── Безопасность: блокировка при потере фокуса ─────────────────────
// ВАЖНО: Эта логика применяет��я ТОЛЬКО в браузерном веб-превью.
// В Electron окно QwertySwitcher почти всегда без фокуса (пользователь
// печатает в других приложениях), и глобальный хук работает из main process
// независимо от состояния BrowserWindow. Безопасность в Electron обеспечивается
// через isSecurityPaused (IPC от main process при обнаружении чувствительного окна).
//
// В веб-превью: при blur очищаем буфер и блокируем демо-обработку,
// чтобы имитировать безопасное поведение.

if (typeof window !== 'undefined') {
  if (!isElectron) {
    // Веб-превью: blur/focus управляют демо-режимом
    window.addEventListener('blur', () => {
      isWindowFocused = false;
      if (wordBuffer.length > 0) {
        console.log('[QwertySwitcher] Window lost focus — buffer cleared, processing suspended');
        wordBuffer = '';
      }
    });
    window.addEventListener('focus', () => {
      isWindowFocused = true;
      wordBuffer = '';
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        isWindowFocused = false;
        wordBuffer = '';
      } else {
        isWindowFocused = true;
        wordBuffer = '';
      }
    });
  }
  // В Electron: isWindowFocused всегда true.
  // Защита обеспечивается через isSecurityPaused от main process.
}

// ─── Layout-mapped character detection ──────────────────────────────
// Символы . , ; ' [ ] ` ~ { } : " < > ? / НЕ являются буквами в EN раскладке,
// но маппятся на русские буквы (ю, б, ж, э, х, ъ, ё и т.д.).
// Эта функция проверяет: ВСЕ ли «специальные» симвлы в строке на самом деле
// являются layout-mapped буквами. Если да — строка НЕ является паролем,
// а просто словом в неправильной раскладке (напр. «hf,jnf» = «работа»).

function hasOnlyLayoutMappedSpecials(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    // Letters and digits — skip
    if (/[a-zA-Zа-яА-ЯёЁ0-9]/.test(ch)) continue;
    // Check if it maps to a Russian letter
    const asRu = convertEnToRu(ch);
    if (asRu !== ch && /[а-яА-ЯёЁ]/.test(asRu)) continue;
    // Check if it maps to an English letter
    const asEn = convertRuToEn(ch);
    if (asEn !== ch && /[a-zA-Z]/.test(asEn)) continue;
    // Real special character — NOT a layout-mapped letter
    return false;
  }
  return true;
}

// ─── Детекция паролеподобного ввода ──────────────────────────────────

function looksLikePassword(text: string): boolean {
  if (text.length < 4) return false;

  const hasUpper = /[A-ZА-ЯЁ]/.test(text);
  const hasLower = /[a-zа-яё]/.test(text);
  const hasDigit = /\d/.test(text);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(text);

  // 3 из 4 категорий → скорее всего пароль
  const categories = [hasUpper, hasLower, hasDigit, hasSpecial].filter(Boolean).length;
  if (categories >= 3) return true;

  // Длинная строка с цифрами и спецсимволами (номера карт, токены)
  if (text.length >= 8 && hasDigit && hasSpecial) return true;

  // Последовательность из цифр (номер карты, код)
  if (/\d{4,}/.test(text)) return true;

  // БЕЗОПАСНОСТЬ v2: высокая энтропия без словарных паттернов
  // Строка ≥8 символов с буквами обоих регистров = подозрительно
  // (ловит пароли типа "MySecret", "PassWord", которые раньше пропускались)
  if (text.length >= 8 && hasUpper && hasLower) {
    // Проверяем: это НЕ обычное предложение (нет пробелов) и первая буква не единственная заглавная
    if (!text.includes(' ')) {
      const upperCount = (text.match(/[A-ZА-ЯЁ]/g) || []).length;
      // Если >1 заглавной буквы в слове без пробелов — подозрительно (camelCase / пароль)
      if (upperCount >= 2) return true;
      // Если заглавная НЕ первая буква — тоже подозритльно
      if (upperCount === 1 && !/^[A-ZА-ЯЁ]/.test(text)) return true;
    }
  }

  return false;
}

// ─── БЕЗОПАСНОСТЬ v3: детекция URL, токенов и hex-строк ──────────────
// Эти паттерны невозможно поймать через looksLikePassword (нет mixed case/digits),
// но они однозначно НЕ являются обычны��и словами.

function looksLikeUrlOrToken(text: string): boolean {
  if (text.length < 4) return false;

  // URL-паттерны: http://, ftp://, .com, .ru, .org, .net, .io, .dev и т.д.
  if (/(:\/\/|www\.)/.test(text)) return true;
  if (/\.(com|ru|org|net|io|dev|co|me|info|biz|app|xyz|su)$/i.test(text)) return true;

  // API-ключи и UUID: содержат дефисы/подчёркивания внутри буквенно-цифровой строки
  // «sk-proj-abc123», «550e8400-e29b-41d4-a716», «AKIAIOSFODNN7EXAMPLE»
  if (text.length >= 10) {
    // Количество дефисов/подчёркиваний — если ≥2 в длинной строке без пробелов → токен
    const separatorCount = (text.match(/[-_]/g) || []).length;
    if (separatorCount >= 2) return true;
  }

  // Hex-строка (≥16 символов, только [0-9a-fA-F]) — хэши, ключи
  if (text.length >= 16 && /^[0-9a-fA-F]+$/.test(text)) return true;

  // Base64-подобная строка (≥20 символов, [A-Za-z0-9+/=] без пробелов)
  if (text.length >= 20 && /^[A-Za-z0-9+/=]+$/.test(text)) {
    // Дополнительная проверка: не обычное длинное слово (есть цифры или +/=)
    if (/[0-9+/=]/.test(text)) return true;
  }

  return false;
}

// ─── Двойной/тройной Ctrl детекция ───────────────────────────────────

const ctrlPresses: number[] = [];
const MULTI_PRESS_WINDOW = 600; // ms between presses for multi-press detection

// FIX: флаг, что тройное нажатие уже обработано внутри 250ms окна двойного.
// Без него: тройной Cmd обнуляет ctrlPresses.length=0, потом 250ms timeout
// от double проверяет 0 >= 3 → false → undo срабатывает вдобавок к паузе.
let ctrlTripleFired = false;

// Cooldown после коррекции: игнорировать Ctrl нажатия после correctWord.
// Предотвращает phantom double-Ctrl от keyTap Ctrl+Space в main process.
// Снижено 800ms → 400ms: phantom Ctrl от keyTap приходит за 1-5ms, 400ms = запас.
let lastCorrectionTime = 0;
const CORRECTION_CTRL_COOLDOWN_MS = 400;

function handleCtrlPress(): void {
  const now = Date.now();

  // Игнорировать Ctrl нажатия сразу после коррекции —
  // это phantom events от keyTap Ctrl+Space в switchLayoutMac.
  if (now - lastCorrectionTime < CORRECTION_CTRL_COOLDOWN_MS) {
    return;
  }

  ctrlPresses.push(now);

  // Очистить старые нажатия (> MULTI_PRESS_WINDOW)
  while (ctrlPresses.length > 0 && now - ctrlPresses[0] > MULTI_PRESS_WINDOW) {
    ctrlPresses.shift();
  }

  if (ctrlPresses.length >= 3) {
    // Тройное нажатие → переключить паузу
    ctrlPresses.length = 0;
    ctrlTripleFired = true; // FIX: сигнализировать pending double-timeout — не делать undo
    const paused = togglePause();
    callbacks.onPauseToggled?.(paused);
    console.log(`[QwertySwitcher] ${paused ? 'Пауза (30 сек)' : 'Возобновлён'}`);
  } else if (ctrlPresses.length === 2) {
    // Двойное нажатие → отмена последней коррекции
    // Задержка чтобы отличить от тройного
    ctrlTripleFired = false; // FIX: сбросить флаг при начале нового двойного окна
    setTimeout(() => {
      // FIX: если за 250ms случилось тройное нажатие — не делать undo
      if (ctrlTripleFired) return;

      if (canUndoCorrection()) {
        const lc = getLastCorrection();
        if (lc) {
          // ─── FIX: установить cooldown ДО операций ────────────────────────
          // Без этого phantom Cmd от Cmd+V в undo-paste проходит через uiohook
          // обратно в handleCtrlPress() и триггерит повторный undo.
          // 400ms cooldown = CORRECTION_CTRL_COOLDOWN_MS — достаточно для
          // всей цепочки backspace→paste→phantom round-trip (~50-150ms).
          lastCorrectionTime = Date.now();

          const fromLang = lc.fromLang as string;
          const isLayoutSwitch = fromLang === 'ru' || fromLang === 'en';

          if (isElectron && electronAPI.correctWord && isLayoutSwitch) {
            // ─── АТОМАРНЫЙ UNDO: select + switch layout + paste ──────────
            // Используем тот же correctWord что и forward-correction.
            // Преимущества vs отдельных simulateBackspace + simulateTyping:
            //   1. isCorrecting = true в main — phantom keys блокируются на уровне OS
            //   2. Shift+Left × N (select) надёжнее чем Backspace × N (delete)
            //   3. Один atomic IPC вместо двух раздельных
            //   4. Layout переключается назад через switchSystemLayout
            //
            // originalLen = corrected.length + 1:
            //   corrected = "привет" (6) → +1 за пробел/триггер → выделяем "привет "
            //   paste: original + ' ' = "ghbdtn " (возвращаем оригинальное слово + пробел)
            electronAPI.correctWord(
              lc.corrected.length + 1,
              lc.original + ' ',
              fromLang as 'ru' | 'en'
            );
          } else {
            // ─── FALLBACK: для CapsLock-fix undo или не-Electron среды ───
            // CapsLock fix: fromLang = 'capslock' — раскладку не меняем,
            // просто удаляем и заново вставляем оригинальный регистр.
            simulateBackspace(lc.corrected.length + 1);
            simulateTyping(lc.original);
          }

          recordCorrectionUndone(lc.original);
          clearLastCorrection();
          callbacks.onCorrectionUndone?.(lc.original, lc.corrected);
          console.log('[QwertySwitcher] Correction undone — word added to exclusions');
        }
      }
      ctrlPresses.length = 0;
    }, 250);
  }
}

function resetBuffer(): void {
  wordBuffer = '';
  // Не сбрасываем retypeTracking здесь — он отслеживает межсловные бэкспейсы.
  // clearRetypeTracking() вызывается только по таймауту внутри самого трекера (10s).
}

function processWord(triggerChar: string = ' '): void {
  if (wordBuffer.length < 2) {
    resetBuffer();
    return;
  }

  // Безопасность v4: не логируем содержимое буфера (может быть чувствительным)
  // PERFORMANCE FIX v2.0.4: убран hot-path console.log — вызывался на КАЖДОЕ слово
  // console.log('[QwertySwitcher] processWord: len=' + wordBuffer.length);

  // Inline sensitive mode: пропустить любой анализ
  if (inlineSensitiveMode) {
    resetBuffer();
    return;
  }

  // Inline sensitive trigger: если текущее слово — триггер, активировать режим
  if (isSensitiveTriggerWord(wordBuffer)) {
    enterInlineSensitiveMode();
    return; // enterInlineSensitiveMode() уже очищает буфер
  }

  // Безопасность: любое слово с цифрой — немедленный пропуск.
  // Цифры в словах = пароли, токены, коды — не трогаем.
  if (/\d/.test(wordBuffer)) {
    resetBuffer();
    return;
  }

  // Безопасность: пропустить паролеподобный ввод
  // НО: если все «специальные» символы в буфере — layout-mapped буквы
  // (напр. "." → "ю", "," → "б"), это слово в неправильной раскладке, не пароль.
  const isRealPassword = looksLikePassword(wordBuffer) && !hasOnlyLayoutMappedSpecials(wordBuffer);
  if (isRealPassword || looksLikeCaptcha(wordBuffer) || looksLikeUrlOrToken(wordBuffer)) {
    console.log('[QwertySwitcher] Password/CAPTCHA-like input detected — skipping analysis');
    resetBuffer();
    return;
  }

  // Per-app exclusion: skip analysis in excluded apps
  if (isCurrentAppExcluded()) {
    recordWordTyped(wordBuffer);
    addToRecentWords(wordBuffer);
    resetBuffer();
    return;
  }

  // Если движок на паузе — е анализируем
  if (getIsPaused()) {
    recordWordTyped(wordBuffer);
    addToRecentWords(wordBuffer);
    resetBuffer();
    return;
  }

  // If autoSwitch is disabled, don't auto-correct
  if (!hookAutoSwitch) {
    recordWordTyped(wordBuffer);
    addToRecentWords(wordBuffer);
    resetBuffer();
    return;
  }

  // ─── CapsLock Fix: детекция инвертированного регистра ─────────────
  // Проверяем ПЕРЕД анализом раскладки, т.к. CapsLock — ошибка регистра,
  // а не раскладки. «пРИВЕТ» должно стать «Привет» (тот же язык),
  // а не конвертироваться в «gHBDTN» (смена раскладки).
  if (hookCapsLockFix && wordBuffer.length >= 3) {
    const capsIssue = detectCapsLockIssue(wordBuffer);
    if (capsIssue !== 'none') {
      if (shouldFixCapsLock(wordBuffer, capsIssue)) {
        // Чистый CapsLock: слово в правильной раскладке, но инвертированный регистр
        // «пРИВЕТ» → «Привет» (тот же язык, только регистр)
        const original = wordBuffer;
        const fixed = fixCapsLock(wordBuffer, capsIssue);

        console.log('[QwertySwitcher] CapsLock fix: ' + capsIssue + ' (' + original.length + ' chars)');

        if (isElectron && electronAPI.correctWord) {
          const hasRu = /[а-яА-ЯёЁ]/.test(original);
          const currentLang = hasRu ? 'ru' : 'en';
          electronAPI.correctWord(original.length + 1, fixed + triggerChar, currentLang);
          lastCorrectionTime = Date.now();
        } else {
          simulateBackspace(original.length);
          simulateTyping(fixed);
        }

        setLastCorrection({
          original: original,
          corrected: fixed,
          timestamp: Date.now(),
          fromLang: 'capslock',
          toLang: 'capslock',
        });
        recordCorrectionAccepted(original, fixed);
        addToRecentWords(fixed);
        callbacks.onCapsLockFixed?.(original, fixed);
        callbacks.onStatsUpdate?.('auto', 'capslock', 'capslock');
        resetBuffer();
        return;
      } else {
        // ─── FIX v2.1.1: CapsLock ON + неправильная раскладка ───────────
        // shouldFixCapsLock вернул false → convertEnToRu/RuToEn дало словарное слово
        // → это проблема РАСКЛАДКИ, а не CapsLock.
        //
        // Пример: CapsLock ON, набирают «привет» → uiohook → "gHBDTN" (inverted)
        // shouldFixCapsLock("gHBDTN") → false (convertEnToRu("ghbdtn") = "привет" ∈ словарь)
        //
        // Нормализуем регистр в буфере ПЕРЕД analyzeText:
        //   "gHBDTN" → fixCapsLock → "Ghbdtn"
        //   analyzeText("Ghbdtn") → convertEnToRu → "Привет" ✓ (правильный регистр!)
        //
        // Без нормализации: analyzeText("gHBDTN") → "пРИВЕТ" (инвертированный регистр)
        wordBuffer = fixCapsLock(wordBuffer, capsIssue);
        console.log('[QwertySwitcher] CapsLock+layout detected — case normalized before layout analysis');
      }
    }
  }

  const suggestion: SwitchSuggestion = analyzeText(wordBuffer);

  // ─── Phrase context: если одно слово не уверено, попробовать анализ с контекстом ───
  // Для коротких слов (2-3 буквы) с низкой уверенностью,
  // объединяем с предыдущими словами для более точного анализа.
  let finalSuggestion = suggestion;

  // ─── Word n-gram analysis: проверить словесные биграммы ─────────────
  // Если одиночный анализ не уверен, проверяем пару «предыдущее слово + текущее»
  // по базе известных словосочетаний (russianWordBigrams / englishWordBigrams).
  // Это ГОРАЗДО точнее чем анализ символьных биграмм для коротких слов.
  if (suggestion.confidence < confidenceThreshold && recentWords.length > 0) {
    const ngramResult = analyzeWithWordNgrams(wordBuffer, recentWords, confidenceThreshold);
    if (ngramResult && ngramResult.shouldSwitch && ngramResult.confidence >= confidenceThreshold) {
      finalSuggestion = ngramResult;
    }
  }

  // ─── Phrase context fallback: старый метод (конкатенация слов) ──────
  if (wordBuffer.length <= 4 && finalSuggestion.confidence < confidenceThreshold && finalSuggestion.confidence > 0.2 && recentWords.length > 0) {
    const contextPhrase = recentWords.slice(-2).join(' ') + ' ' + wordBuffer;
    const contextSuggestion = analyzeText(contextPhrase);
    if (contextSuggestion.shouldSwitch && contextSuggestion.confidence >= confidenceThreshold) {
      finalSuggestion = {
        ...suggestion,
        shouldSwitch: true,
        confidence: contextSuggestion.confidence * 0.95,
        converted: suggestion.converted,
        fromLang: contextSuggestion.fromLang,
        toLang: contextSuggestion.toLang,
      };
    }
  }

  // Безопасность v4: логируем только факт анализа, не содержимое
  // PERFORMANCE FIX v2.0.4: логируем только при коррекции, не на каждое слово
  if (finalSuggestion.shouldSwitch && finalSuggestion.confidence >= confidenceThreshold) {
    const original = wordBuffer;

    const corrected = refineCorrectedOutput(
        original,
        finalSuggestion.converted,
        finalSuggestion.fromLang as 'en' | 'ru'
      );
    const targetLang = finalSuggestion.toLang as 'ru' | 'en';

    // Безопасность v4: логируем факт коррекции без plaintext
    console.log('[QwertySwitcher] CORRECTING (LAYOUT): ' + original.length + ' chars -> ' + targetLang + ', electron=' + isElectron);

    // ═══ LAYOUT SWITCH: backspace + switch + paste ═══
    if (isElectron && electronAPI.correctWord) {
      electronAPI.correctWord(original.length + 1, corrected + triggerChar, targetLang);
      lastCorrectionTime = Date.now();
    } else {
      simulateBackspace(original.length);
      switchSystemLayout(targetLang);
      simulateTyping(corrected);
    }

    // 4. Запомнить коррекцию для возможной отмены
    setLastCorrection({
      original,
      corrected,
      timestamp: Date.now(),
      fromLang: finalSuggestion.fromLang,
      toLang: finalSuggestion.toLang,
    });

    // 5. Записать в профиль обучения
    recordCorrectionAccepted(original, corrected);

    // 5b. Добавить в фразовый контекст
    // LEARNING v3: перед добавлением запоминаем предыдущее слово для биграммы
    const prevWordForBigram = recentWords.length > 0 ? recentWords[recentWords.length - 1] : '';
    addToRecentWords(corrected);

    // LEARNING v3a: записать персональную биграмму (prevWord + correctedWord → lang)
    // После USER_BIGRAM_THRESHOLD наблюдений пара начинает влиять на analyzeText
    if (prevWordForBigram) {
      recordUserBigram(prevWordForBigram, corrected, targetLang);
    }

    // LEARNING v3b: запустить отслеживание отмены через бэкспейс + перепечатку.
    // Если пользователь стёр исправленное слово и напечатал оригинал заново —
    // это сигнал добавить слово в исключения (аналог double-Cmd, но через клавиатуру).
    startRetypeTracking(original, corrected);

    // 6. Уведомить UI
    callbacks.onWordCorrected?.(original, corrected, targetLang);
    callbacks.onLayoutSwitched?.(targetLang);
    callbacks.onStatsUpdate?.('auto', finalSuggestion.fromLang, finalSuggestion.toLang);
  } else {
    // Слово не было скорректировано — записать как успешно набранно.
    // LEARNING v3b: проверить, не перепечатал ли пользователь оригинал
    // после предыдущей коррекции (backspace + retype detection).
    checkRetypeMatch(wordBuffer);

    recordWordTyped(wordBuffer);
    addToRecentWords(wordBuffer);
  }

  resetBuffer();
}

// ─── Управление окном (frameless) ────────────────────────────────────

export function minimizeToTray(): void {
  if (!isElectron) {
    console.log('[QwertySwitcher] minimizeToTray (заглушка: окно скрыто)');
    return;
  }
  electronAPI.minimizeToTray();
}

export function showWindow(): void {
  if (!isElectron) {
    console.log('[QwertySwitcher] showWindow (заглушка: окно показано)');
    return;
  }
  electronAPI.showWindow();
}

export function quitApp(): void {
  if (!isElectron) {
    console.log('[QwertySwitcher] quitApp (заглушка: приложение завершено)');
    return;
  }
  electronAPI.quit();
}

// ─── Переключение раскладки ОС ──────────────────────────────────────

export function switchSystemLayout(targetLang: 'ru' | 'en'): void {
  if (!isElectron) {
    console.log(`[QwertySwitcher] switchSystemLayout → ${targetLang.toUpperCase()}`);
    return;
  }
  electronAPI.switchLayout(targetLang);
}

// ─── Симуляция нажатий клавиш ────────────────────────────────────────

function simulateBackspace(count: number): void {
  if (!isElectron) {
    console.log(`[QwertySwitcher] simulateBackspace × ${count}`);
    return;
  }
  electronAPI.simulateBackspace(count);
}

function simulateTyping(text: string): void {
  if (!isElectron) {
    console.log('[QwertySwitcher] simulateTyping (web stub)');
    return;
  }
  electronAPI.simulateTyping(text);
}

// ─── Обновление состояния движка (для трей-меню) ─────────────────────

export function updateEngineState(enabled: boolean, paused: boolean): void {
  if (!isElectron) return;
  electronAPI.updateEngineState({ enabled, paused });
}

// ─── Безопасность: установить флаг security pause ────────────────────

export function setSecurityPaused(paused: boolean): void {
  isSecurityPaused = paused;
  if (paused) {
    wordBuffer = ''; // Немедленно очистить буфер
  }
}

// ─── Глобальный хук клавиатуры ──────────────────────────────────────

export function startGlobalHook(opts: {
  callbacks: HookCallbacks;
  threshold?: number;
  autoSwitch?: boolean;
  switchOnSpace?: boolean;
  capsLockFix?: boolean;
}): void {
  callbacks = opts.callbacks;
  confidenceThreshold = opts.threshold ?? 0.6;
  isHookActive = true;
  resetBuffer();
  loadRecentWords(); // LEARNING v3: восстановить фразовый контекст из прошлой сессии

  hookAutoSwitch = opts.autoSwitch ?? true;
  hookSwitchOnSpace = opts.switchOnSpace ?? true;
  hookCapsLockFix = opts.capsLockFix ?? true;

  if (!isElectron) {
    console.log('[QwertySwitcher] Глобальный хук: брузерный режим (только демо-зона)');
    return;
  }

  // Запросить main process запустить хук
  electronAPI.startHook();

  // Подписаться на события клавиш
  keyEventCleanup = electronAPI.onKeyEvent((keyEvent: KeyEvent) => {
    if (!isHookActive) return;
    handleKeyEvent(keyEvent);
  });

  // Уведомить main process о состоянии (для трей-мею)
  electronAPI.updateEngineState({ enabled: true, paused: false });

  console.log('[QwertySwitcher] Глобальный хук запущен через preload bridge');
}

export function stopGlobalHook(): void {
  isHookActive = false;
  resetBuffer();
  exitInlineSensitiveMode();

  if (!isElectron) {
    console.log('[QwertySwitcher] Глобальный хук остановлен');
    return;
  }

  electronAPI.stopHook();

  // Отписаться от событий
  if (keyEventCleanup) {
    keyEventCleanup();
    keyEventCleanup = null;
  }

  // Уведомить main process
  electronAPI.updateEngineState({ enabled: false, paused: false });
}

// ─── Обработка событий клави ────────────────────────────────────────

function handleKeyEvent(event: KeyEvent): void {
  if (!isHookActive) return;

  // БЕЗОПАСНОСТЬ v2: в веб-превью — блокировка при потере фокуса вкладки.
  // В Electron isWindowFocused всегда true (см. комментарий выше),
  // т.к. QwertySwitcher работает в фоне и его окно НЕ должно иметь фокус.
  if (!isWindowFocused) {
    return;
  }

  // Безопасность: чувствительное окно (логин, пароль, банк) — полный игнор
  if (isSecurityPaused) {
    wordBuffer = '';
    return;
  }

  // БЕЗОПАСНОСТЬ v4: paste protection — заморозка после Ctrl+V / Cmd+V
  if (isPasteProtected) {
    wordBuffer = '';
    return;
  }

  // ===================================================================
  // ФАЗА 1: СПЕЦИАЛЬНЫЕ КЛАВИШИ (обработка по keycode из keydown-событий)
  // Эти клавиши не добавляют символы в буфер.
  // ===================================================================

  const kc = event.keycode;

  // Enter → обработать слово + сбросить буфер + выйти из sensitive mode
  if (kc === 28) {
    if (inlineSensitiveMode) {
      exitInlineSensitiveMode();
    } else {
      processWord('\n'); // Enter: перенос строки, не нужен +1 (обработается в processWord)
    }
    resetBuffer();
    return;
  }

  // Backspace → удалить последний символ из буфера
  if (kc === 14) {
    wordBuffer = wordBuffer.slice(0, -1);
    recordBackspace();
    return;
  }

  // Escape, Tab, стрелки и т.д. → сброс буфера
  if (kc === 1 || kc === 15 || (kc >= 57416 && kc <= 57424)) {
    resetBuffer();
    return;
  }

  // Ctrl/Cmd → обработка двойного/тройного нажатия + запись времени для paste detection
  // uiohook: 29=LCtrl, 3613=RCtrl, 3675=LCmd, 3676=RCmd; browser: 17=Ctrl
  if (kc === 29 || kc === 3613 || kc === 3675 || kc === 3676 || kc === 17) {
    lastCtrlDownTime = Date.now();
    handleCtrlPress();
    return;
  }

  // БЕЗОПАСНОСТЬ v4: детекция Ctrl+V / Cmd+V (вставка из буфера обмен)
  if (kc === V_KEYCODE && Date.now() - lastCtrlDownTime < 500) {
    // Игнорировать phantom Cmd+V от нашей собственной коррекции (paste step).
    // isCorrecting в main.cjs сбрасывается через 5ms, но phantom events
    // от keyTap(KC_V, [KC_META_L]) приходят через 5-30ms — уже после сброса.
    // Без этого: каждая коррекция вызывала 1-секундную заморозку движка.
    if (Date.now() - lastCorrectionTime < CORRECTION_CTRL_COOLDOWN_MS) {
      return;
    }
    enterPasteProtection();
    return;
  }

  // ==================================================================
  // ФАЗА 2: ФИЛЬТР НЕПЕЧАТНЫХ СИМВОЛОВ
  // ==================================================================
  // КРИТИЧНО: uiohook-napi отправляет ДВА события на каждую клавишу:
  //   1. keydown (keychar=0, keycode=XX)
  //   2. input  (keychar=<unicode>, keycode=XX)
  //
  // String.fromCharCode(0) даёт '\u0000' (NULL), который:
  //   - НЕ удаляется .trim()  (NULL != whitespace)
  //   - truthy в JS           (непустая строка)
  //   - проходил старую проверку char.trim().length > 0
  //
  // В результате буфер для "ghbdtn" выглядел как '\0g\0h\0b\0d\0t\0n'
  // → все словарные/биграммные проверки возвращали 0 → коррекция НИКОГДА
  //   не срабатывала.
  //
  // ИСПРАВЛЕНИЕ: пропускаем ВСЕ события с keychar <= 31 (управляющие коды:
  // NULL, BS, TAB, LF, CR и т.д.). Специальые клавиши уже обработаны выше
  // по keycode. Только печатные символы (keychar >= 32) попадают в буфер.
  // ==================================================================

  if (!event.keychar || event.keychar <= 31) {
    return;
  }

  // ==================================================================
  // ФАЗА 3: ОБРАБОТКА ПЕЧАТНЫХ СИМВОЛОВ (только из input-событий)
  // ==================================================================

  const char = String.fromCharCode(event.keychar);

  // Inline sensitive mode: игнорировать все символы (Enter уже обработан выше)
  if (inlineSensitiveMode) {
    wordBuffer = '';
    return;
  }

  // ==================================================================
  // ГРАНИЦА СЛОВА — С УЧЁТОМ LAYOUT-MAPPED СИМВОЛОВ
  // ==================================================================
  // Символы [ ] ; ' , . ` { } : " < > ~ НЕ являются буквами в EN раскладке,
  // но маппятся на русские буквы (х, ъ, ж, э, б, ю, ё, Х, Ъ, Ж, Э, Б, Ю, Ё).
  //
  // БЕЗ УЧЁТА: "работа" → "hf,jnf" → запятая рвёт на "hf" + "jnf" → НЕ распознано.
  // "Хорошо" → "{jhjij" → фигурная скобка отброшена → "jhjij" → "орошо" → НЕ найдено.
  // "можно" → "vj;yj" → точка с запятой рвёт → "vj" + "yj" → пропущено.
  //
  // С УЧЁТОМ: все эти символы включаются в буфер. convertEnToRu корректно
  // маппит их в русские буквы. refineCorrectedOutput отделяет настоящую
  // пунктуацию ("привет." → "привет" + ".") от букв ("работа" = "hf,jnf" → OK).
  //
  // Не затрагивает: @, #, $, %, ^, &, *, (, ), -, _, +, =, \, |, /, !
  // — эти остаются границами слов (не маппятся на буквы).
  const isLetterChar = /[a-zA-Zа-яА-ЯёЁ]/.test(char);

  // Check if non-letter char maps to a letter in the other layout
  let isLayoutMappedLetter = false;
  if (!isLetterChar) {
    const asRu = convertEnToRu(char);
    if (asRu !== char && /[а-яА-ЯёЁ]/.test(asRu)) {
      isLayoutMappedLetter = true;
    } else {
      const asEn = convertRuToEn(char);
      if (asEn !== char && /[a-zA-Z]/.test(asEn)) {
        isLayoutMappedLetter = true;
      }
    }
  }

  const isBufferChar = isLetterChar || isLayoutMappedLetter;

  if (char === ' ' || !isBufferChar) {
    if (hookSwitchOnSpace && wordBuffer.length >= 2) {
      processWord(char);
    } else if (wordBuffer.length > 0) {
      // Слишком короткое слово (1 символ) — не анализируем, просто сбрасываем
      resetBuffer();
    }
    return;
  }

  // Обычный символ → добавить в буфер
  wordBuffer += char;

  // Безопасность: любая цифра в слове → мгновенный сброс буфера.
  if (/\d/.test(char)) {
    wordBuffer = '';
    return;
  }

  // ═══ PERFORMANCE FIX v2.1.2: снижение нагрузки на каждый символ ═══════
  // Раньше: looksLikePassword (5 regex) + hasOnlyLayoutMappedSpecials (loop по буферу)
  //         + looksLikeUrlOrToken (5 regex) + isSensitiveTriggerWord (2 regex + Set lookup)
  //         = ~15 regex + full buffer scan НА КАЖДЫЙ СИМВОЛ
  // Теперь: тяжёлые проверки только с порогом 8 символов (пароли короче 8 не бывают)
  //         + sensitive triggers только при наличии буквы (не на каждый символ)
  //         Все проверки есть в processWord — безопасность не страдает.

  // Безопасность: инкрементальная проверка паролей — только при ≥8 символах.
  // Пароли короче 8 символов — крайне редки, а processWord проверяет при ≥4.
  if (wordBuffer.length >= 8) {
    if (looksLikePassword(wordBuffer) && !hasOnlyLayoutMappedSpecials(wordBuffer)) {
      wordBuffer = '';
      return;
    }
    if (looksLikeUrlOrToken(wordBuffer)) {
      wordBuffer = '';
      return;
    }
  }

  // БЕЗОПАСНОСТЬ v3: ограничение длины буфера
  if (wordBuffer.length > MAX_BUFFER_LENGTH) {
    wordBuffer = '';
    return;
  }

  // БЕЗОПАСНОСТЬ v3: таймер бездействия
  resetBufferInactivityTimer();
}

// ─── Autostart ──────────────────────────────────────────────────────
// Вызывает Electron IPC для регистрации автозапуска.
// В main.cjs обработчик: app.setLoginItemSettings({ openAtLogin: enabled })
export function setAutoStart(enabled: boolean): void {
  if (!isElectron) {
    console.log('[QwertySwitcher] setAutoStart(' + enabled + ') — web stub');
    return;
  }
  if (electronAPI.setAutoStart) {
    electronAPI.setAutoStart(enabled);
  }
}

// ─── Передача excludedApps в main process ────────────────────────────
export function syncExcludedApps(apps: string[]): void {
  if (!isElectron) return;
  if (electronAPI.syncExcludedApps) {
    electronAPI.syncExcludedApps(apps);
  }
}

// ─── Передача hotkeyConfig в main process ────────────────────────────
export function syncHotkeyConfig(config: { undoKey: string; convertKey: string }): void {
  if (!isElectron) return;
  if (electronAPI.syncHotkeyConfig) {
    electronAPI.syncHotkeyConfig(config);
  }
}

// ─── Подписка на событие конвертации выделенного текста ───────────────
// Когда main process обнаруживает нажатие хоткея конвертации (пользовательский, по умолчанию F6),
// он сам выполняет Copy→Convert→Paste и посылает уведомление.
// v2.1: передаёт originalText/convertedText для обучения движка.
export function subscribeToConvertEvents(): (() => void) | null {
  if (!isElectron) return null;
  if (!electronAPI.onSelectionConverted) return null;
  return electronAPI.onSelectionConverted(function(data: {
    fromLang: string;
    toLang: string;
    originalText?: string;
    convertedText?: string;
  }) {
    callbacks.onSelectionConverted?.(data.fromLang, data.toLang, data.originalText, data.convertedText);
    callbacks.onStatsUpdate?.('manual', data.fromLang, data.toLang);

    // ═══ ОБУЧЕНИЕ: запоминаем слова из ручной конвертации ═══
    // Каждое слово из конвертированного текста записывается в профиль обучения
    // (recordCorrectionAccepted) — движок запомнит, что это валидное слово.
    if (data.originalText && data.convertedText) {
      const origWords = data.originalText.trim().split(/\s+/).filter(function(w) { return w.length >= 2; });
      const convWords = data.convertedText.trim().split(/\s+/).filter(function(w) { return w.length >= 2; });
      var len = Math.min(origWords.length, convWords.length);
      for (var i = 0; i < len; i++) {
        recordCorrectionAccepted(origWords[i], convWords[i]);
      }
    }
  });
}