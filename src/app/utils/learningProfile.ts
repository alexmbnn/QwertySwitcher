// Learning Profile — real adaptive learning system
// Tracks user behavior per word: how often typed, corrected, undone
// Uses data to influence engine confidence and auto-exclude repeated undo words
// Persists to localStorage

const EXCLUSIONS_KEY = 'qwerty-switcher-exclusions';
const LEARNING_KEY = 'qwerty-switcher-learning';
const STATS_HISTORY_KEY = 'qwerty-switcher-stats-history';

// === Types ===

export interface WordProfile {
  word: string;
  typedCount: number;       // times typed without engine correcting it
  correctedCount: number;   // times engine auto-corrected this word
  undoneCount: number;      // times user undid correction (2x Ctrl)
  lastSeen: number;         // timestamp
}

export interface LastCorrection {
  original: string;
  corrected: string;
  timestamp: number;
  fromLang: string;
  toLang: string;
}

export interface DailyStats {
  date: string;          // YYYY-MM-DD
  corrections: number;
  undos: number;
  wordsTyped: number;
}

export interface CorrectedWordEntry {
  word: string;
  count: number;
  lastCorrected: number;
}

export interface UserBigram {
  pair: string;
  lang: 'ru' | 'en';
  count: number;
  lastSeen: number;
}

// === State ===

let exclusionSet = new Set<string>();
let lastCorrection: LastCorrection | null = null;
let isPaused = false;
let pauseTimeout: ReturnType<typeof setTimeout> | null = null;
const PAUSE_DURATION = 30000;

// Learning data
let wordProfiles = new Map<string, WordProfile>();
let dailyStatsMap = new Map<string, DailyStats>();
let correctedWordsMap = new Map<string, CorrectedWordEntry>();
let userBigrams = new Map<string, UserBigram>();

// Threshold: сколько наблюдений нужно, чтобы биграмма начала влиять
const USER_BIGRAM_THRESHOLD = 2;
const MAX_USER_BIGRAMS = 1000;

// Auto-exclusion threshold: if user undoes correction N times for the same word
const AUTO_EXCLUDE_UNDO_THRESHOLD = 3;

// ═══ PERFORMANCE FIX v2.1: Eviction ═══
// Ограничение размера wordProfiles — без него Map растёт бесконечно.
// При 10,000 слов × ~100 байт = ~1 МБ в RAM + localStorage.
// Eviction по LRU (lastSeen): удаляем самые старые, оставляя значимые (corrected/undone).
const MAX_WORD_PROFILES = 5000;
const MAX_CORRECTED_WORDS = 2000;

function evictOldProfiles(): void {
  if (wordProfiles.size <= MAX_WORD_PROFILES) return;

  // Сортируем по значимости: corrected/undone слова важнее typed-only
  const entries = Array.from(wordProfiles.entries());
  entries.sort((a, b) => {
    // Слова с коррекциями/отменами никогда не удаляем первыми
    const aImportant = a[1].correctedCount > 0 || a[1].undoneCount > 0;
    const bImportant = b[1].correctedCount > 0 || b[1].undoneCount > 0;
    if (aImportant !== bImportant) return aImportant ? 1 : -1; // important last
    return a[1].lastSeen - b[1].lastSeen; // oldest first
  });

  // Удаляем самые старые/неважные
  const toRemove = entries.length - MAX_WORD_PROFILES;
  for (let i = 0; i < toRemove; i++) {
    wordProfiles.delete(entries[i][0]);
  }
}

function evictOldCorrectedWords(): void {
  if (correctedWordsMap.size <= MAX_CORRECTED_WORDS) return;
  const entries = Array.from(correctedWordsMap.entries());
  entries.sort((a, b) => a[1].lastCorrected - b[1].lastCorrected);
  const toRemove = entries.length - MAX_CORRECTED_WORDS;
  for (let i = 0; i < toRemove; i++) {
    correctedWordsMap.delete(entries[i][0]);
  }
}

function evictOldUserBigrams(): void {
  if (userBigrams.size <= MAX_USER_BIGRAMS) return;
  const entries = Array.from(userBigrams.entries());
  // Удаляем редко встречающиеся и давно не использованные
  entries.sort((a, b) => {
    if (a[1].count !== b[1].count) return a[1].count - b[1].count;
    return a[1].lastSeen - b[1].lastSeen;
  });
  const toRemove = entries.length - MAX_USER_BIGRAMS;
  for (let i = 0; i < toRemove; i++) {
    userBigrams.delete(entries[i][0]);
  }
}

// Очистка старой статистики (>90 дней) — экономия localStorage
function evictOldDailyStats(): void {
  if (dailyStatsMap.size <= 90) return;
  const entries = Array.from(dailyStatsMap.entries());
  entries.sort((a, b) => a[0].localeCompare(b[0])); // sort by date string
  const toRemove = entries.length - 90;
  for (let i = 0; i < toRemove; i++) {
    dailyStatsMap.delete(entries[i][0]);
  }
}

// === Persistence ===

export async function initDeviceSalt(): Promise<void> {
  return Promise.resolve();
}

function saveLearningData(): void {
  try {
    // PERFORMANCE FIX v2.1: eviction перед сохранением
    evictOldProfiles();
    evictOldCorrectedWords();
    evictOldDailyStats();
    evictOldUserBigrams();

    const data = {
      profiles: Object.fromEntries(wordProfiles),
      dailyStats: Object.fromEntries(dailyStatsMap),
      correctedWords: Object.fromEntries(correctedWordsMap),
      userBigrams: Object.fromEntries(userBigrams),
    };
    localStorage.setItem(LEARNING_KEY, JSON.stringify(data));
  } catch (e) { /* ignore */ }
}

function loadLearningData(): void {
  try {
    const stored = localStorage.getItem(LEARNING_KEY);
    if (stored) {
      const data = JSON.parse(stored);
      if (data.profiles) {
        wordProfiles = new Map(Object.entries(data.profiles));
      }
      if (data.dailyStats) {
        dailyStatsMap = new Map(Object.entries(data.dailyStats));
      }
      if (data.correctedWords) {
        correctedWordsMap = new Map(Object.entries(data.correctedWords));
      }
      if (data.userBigrams) {
        userBigrams = new Map(Object.entries(data.userBigrams) as [string, UserBigram][]);
      }
    }
  } catch (e) { /* ignore */ }
}

// Debounced save — don't write to localStorage on every keystroke
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function debouncedSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveLearningData, 2000);
}

export function loadProfile() {
  loadLearningData();
  return {
    words: Object.fromEntries(wordProfiles),
    learnedWords: Array.from(wordProfiles.values())
      .filter(p => p.typedCount >= 5)
      .map(p => p.word),
    totalCorrections: Array.from(wordProfiles.values())
      .reduce((sum, p) => sum + p.correctedCount, 0),
    totalUndos: Array.from(wordProfiles.values())
      .reduce((sum, p) => sum + p.undoneCount, 0),
  };
}

export function loadExclusions(): string[] {
  try {
    const stored = localStorage.getItem(EXCLUSIONS_KEY);
    if (stored) {
      const arr = JSON.parse(stored) as string[];
      exclusionSet = new Set(arr.map(w => w.toLowerCase()));
      return arr;
    }
  } catch (e) { /* ignore */ }
  return [];
}

function saveExclusions(): void {
  try {
    localStorage.setItem(EXCLUSIONS_KEY, JSON.stringify([...exclusionSet]));
  } catch (e) { /* ignore */ }
}

// === Exclusion List ===

export function addExclusion(word: string): void {
  const lower = word.toLowerCase().trim();
  if (!lower) return;
  exclusionSet.add(lower);
  saveExclusions();
}

export function removeExclusion(word: string): void {
  const lower = word.toLowerCase().trim();
  exclusionSet.delete(lower);
  saveExclusions();
}

export function isExcluded(word: string): boolean {
  return exclusionSet.has(word.toLowerCase().trim());
}

export function getExclusions(): string[] {
  return [...exclusionSet];
}

export function setExclusions(words: string[]): void {
  exclusionSet = new Set(words.map(w => w.toLowerCase().trim()));
  saveExclusions();
}

// === Real Learning Functions ===

function getTodayKey(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function ensureDailyStats(): DailyStats {
  const key = getTodayKey();
  let stats = dailyStatsMap.get(key);
  if (!stats) {
    stats = { date: key, corrections: 0, undos: 0, wordsTyped: 0 };
    dailyStatsMap.set(key, stats);
  }
  return stats;
}

function getOrCreateProfile(word: string): WordProfile {
  const lower = word.toLowerCase().trim();
  let profile = wordProfiles.get(lower);
  if (!profile) {
    profile = {
      word: lower,
      typedCount: 0,
      correctedCount: 0,
      undoneCount: 0,
      lastSeen: Date.now(),
    };
    wordProfiles.set(lower, profile);
  }
  return profile;
}

/** Record that a word was typed without correction (user got it right) */
export function recordWordTyped(word: string): void {
  if (!word || word.length < 2) return;
  const profile = getOrCreateProfile(word);
  profile.typedCount++;
  profile.lastSeen = Date.now();

  const daily = ensureDailyStats();
  daily.wordsTyped++;

  debouncedSave();
}

/** Record that the engine corrected a word (user accepted it) */
export function recordCorrectionAccepted(original: string, corrected: string): void {
  if (!original) return;
  const profile = getOrCreateProfile(original);
  profile.correctedCount++;
  profile.lastSeen = Date.now();

  // Track most corrected words
  const lower = original.toLowerCase().trim();
  const entry = correctedWordsMap.get(lower) || { word: lower, count: 0, lastCorrected: 0 };
  entry.count++;
  entry.lastCorrected = Date.now();
  correctedWordsMap.set(lower, entry);

  const daily = ensureDailyStats();
  daily.corrections++;

  debouncedSave();
}

/** Record that the user undid a correction (2x Ctrl) */
export function recordCorrectionUndone(original: string): void {
  const profile = getOrCreateProfile(original);
  profile.undoneCount++;
  profile.lastSeen = Date.now();

  const daily = ensureDailyStats();
  daily.undos++;

  // Добавить в исключения немедленно (с первого undo).
  // Confidence-adjustment через wordProfiles тоже учитывается движком,
  // но exclusion — самый надёжный способ предотвратить повторную коррекцию.
  addExclusion(original.toLowerCase().trim());
  if (profile.undoneCount >= AUTO_EXCLUDE_UNDO_THRESHOLD) {
    console.log('[Learning] Auto-excluded after ' + profile.undoneCount + ' undos');
  }

  debouncedSave();
}

/**
 * Get a confidence adjustment for a word based on learning history.
 * Returns a multiplier: >1 = boost correction, <1 = suppress correction
 * This is used by the engine to adjust confidence scores.
 */
export function getWordConfidenceAdjustment(word: string): number {
  const lower = word.toLowerCase().trim();
  const profile = wordProfiles.get(lower);
  if (!profile) return 1.0; // No history, no adjustment

  // If user frequently undoes corrections for this word → suppress
  if (profile.undoneCount > 0) {
    // Each undo reduces confidence by 20%
    return Math.max(0.2, 1.0 - profile.undoneCount * 0.2);
  }

  // If user types this word frequently without correction → suppress
  // (they know what they're typing)
  if (profile.typedCount >= 10 && profile.correctedCount === 0) {
    return 0.7;
  }

  // If corrections are frequently accepted → slight boost
  if (profile.correctedCount >= 3 && profile.undoneCount === 0) {
    return Math.min(1.3, 1.0 + profile.correctedCount * 0.05);
  }

  return 1.0;
}

// === Daily Stats ===

export function getDailyStats(): DailyStats[] {
  return Array.from(dailyStatsMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30); // Last 30 days
}

export function getMostCorrectedWords(limit: number = 10): CorrectedWordEntry[] {
  return Array.from(correctedWordsMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function getLearningStats() {
  const profiles = Array.from(wordProfiles.values());
  const totalTyped = profiles.reduce((s, p) => s + p.typedCount, 0);
  const totalCorrected = profiles.reduce((s, p) => s + p.correctedCount, 0);
  const totalUndone = profiles.reduce((s, p) => s + p.undoneCount, 0);
  const accuracy = totalCorrected > 0
    ? ((totalCorrected - totalUndone) / totalCorrected * 100)
    : 100;

  return {
    totalWordsTracked: profiles.length,
    totalTyped,
    totalCorrected,
    totalUndone,
    accuracy: Math.max(0, Math.round(accuracy)),
    learnedWords: profiles.filter(p => p.typedCount >= 5).length,
  };
}

// === Last Correction (for undo) ===

export function setLastCorrection(correction: LastCorrection): void {
  lastCorrection = correction;
}

export function getLastCorrection(): LastCorrection | null {
  return lastCorrection;
}

export function clearLastCorrection(): void {
  lastCorrection = null;
}

export function canUndoCorrection(): boolean {
  const lc = getLastCorrection();
  if (!lc) return false;
  // FIX: увеличено 1500ms → 3000ms.
  // Ранее: cooldown 800ms (игнор Cmd) + окно 1500ms = реальные 700ms для двойного нажатия.
  // Теперь: cooldown 400ms + окно 3000ms = 2600ms комфортного времени для undo.
  return Date.now() - lc.timestamp < 3000;
}

// === Pause Mode ===

export function togglePause(): boolean {
  if (isPaused) {
    isPaused = false;
    if (pauseTimeout) {
      clearTimeout(pauseTimeout);
      pauseTimeout = null;
    }
    console.log('[QwertySwitcher] Engine resumed');
  } else {
    isPaused = true;
    pauseTimeout = setTimeout(() => {
      isPaused = false;
      pauseTimeout = null;
      console.log('[QwertySwitcher] Pause expired, engine resumed');
    }, PAUSE_DURATION);
    console.log('[QwertySwitcher] Engine paused (30 sec)');
  }
  return isPaused;
}

export function getIsPaused(): boolean {
  return isPaused;
}

// === CAPTCHA Heuristic ===

export function looksLikeCaptcha(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 3) return false;

  const hasDigits = /\d/.test(trimmed);
  const hasUpper = /[A-ZА-ЯЁ]/.test(trimmed);
  const hasLower = /[a-zа-яё]/.test(trimmed);
  const digitCount = (trimmed.match(/\d/g) || []).length;
  const letterCount = (trimmed.match(/[a-zA-Zа-яА-ЯёЁ]/g) || []).length;

  if (hasDigits && letterCount > 0 && digitCount >= 1) {
    const digitRatio = digitCount / trimmed.length;
    if (digitRatio >= 0.15 && digitRatio <= 0.7) return true;
  }

  if (!trimmed.includes(' ') && hasUpper && hasLower && trimmed.length <= 10) {
    const upperCount = (trimmed.match(/[A-ZА-ЯЁ]/g) || []).length;
    const lowerCount = (trimmed.match(/[a-zа-яё]/g) || []).length;
    if (upperCount >= 2 && lowerCount >= 2) {
      const ratio = Math.min(upperCount, lowerCount) / Math.max(upperCount, lowerCount);
      if (ratio > 0.3) return true;
    }
  }

  return false;
}

// === Backspace + Retype Detection ===

let retypeTracking: {
  original: string;
  corrected: string;
  timestamp: number;
  backspaceCount: number;
} | null = null;

export function startRetypeTracking(original: string, corrected: string): void {
  retypeTracking = {
    original,
    corrected,
    timestamp: Date.now(),
    backspaceCount: 0,
  };
}

export function recordBackspace(): boolean {
  if (!retypeTracking) return false;
  if (Date.now() - retypeTracking.timestamp > 10000) {
    retypeTracking = null;
    return false;
  }
  retypeTracking.backspaceCount++;
  return true;
}

export function checkRetypeMatch(currentBuffer: string): boolean {
  if (!retypeTracking) return false;
  if (Date.now() - retypeTracking.timestamp > 10000) {
    retypeTracking = null;
    return false;
  }

  const lower = currentBuffer.toLowerCase().trim();
  const originalLower = retypeTracking.original.toLowerCase().trim();

  if (lower === originalLower && retypeTracking.backspaceCount >= retypeTracking.corrected.length * 0.7) {
    addExclusion(originalLower);
    console.log('[QwertySwitcher] Auto-exclusion via backspace + retype');
    retypeTracking = null;
    return true;
  }

  return false;
}

export function clearRetypeTracking(): void {
  retypeTracking = null;
}

// === Per-App Exclusion ===

const EXCLUDED_APPS_KEY = 'qwerty-switcher-excluded-apps';

let excludedApps: string[] = [];

export function loadExcludedApps(): string[] {
  try {
    const stored = localStorage.getItem(EXCLUDED_APPS_KEY);
    if (stored) {
      excludedApps = JSON.parse(stored);
      return excludedApps;
    }
  } catch (e) { /* ignore */ }
  return [];
}

export function setExcludedApps(apps: string[]): void {
  excludedApps = apps.map(a => a.trim()).filter(Boolean);
  try {
    localStorage.setItem(EXCLUDED_APPS_KEY, JSON.stringify(excludedApps));
  } catch (e) { /* ignore */ }
}

export function getExcludedApps(): string[] {
  return excludedApps;
}

export function isAppExcluded(appName: string): boolean {
  if (!appName || excludedApps.length === 0) return false;
  const lower = appName.toLowerCase();
  return excludedApps.some(excluded => lower.includes(excluded.toLowerCase()));
}

// === User Word Bigrams (персональный контекст) ===
// Когда движок принимает коррекцию (prevWord + corrected), пара запоминается.
// После USER_BIGRAM_THRESHOLD наблюдений биграмма начинает влиять на analyzeText
// через checkWordBigram → высокий приоритет над статическими биграммами.

/**
 * Записать персональную биграмму (вызывается после принятой коррекции).
 * @param prevWord - последнее слово из контекста (уже скорректированное)
 * @param currentWord - только что скорректированное слово
 * @param lang - язык результата ('ru' | 'en')
 */
export function recordUserBigram(prevWord: string, currentWord: string, lang: 'ru' | 'en'): void {
  if (!prevWord || !currentWord || prevWord.length < 2 || currentWord.length < 2) return;
  const pair = (prevWord + ' ' + currentWord).toLowerCase();
  const existing = userBigrams.get(pair);
  if (existing) {
    existing.count++;
    existing.lastSeen = Date.now();
  } else {
    userBigrams.set(pair, { pair, lang, count: 1, lastSeen: Date.now() });
  }
  debouncedSave();
}

/**
 * Получить язык персональной биграммы, если она набрала достаточно наблюдений.
 * Вызывается из switcherEngine.checkWordBigram().
 */
export function getUserBigramLang(word1: string, word2: string): 'ru' | 'en' | null {
  const pair = (word1 + ' ' + word2).toLowerCase();
  const bigram = userBigrams.get(pair);
  if (bigram && bigram.count >= USER_BIGRAM_THRESHOLD) return bigram.lang;
  return null;
}

/** Получить все персональные биграммы (для отладки / UI статистики) */
export function getUserBigrams(): UserBigram[] {
  return Array.from(userBigrams.values())
    .filter(b => b.count >= USER_BIGRAM_THRESHOLD)
    .sort((a, b) => b.count - a.count);
}

// === Hotkey Configuration ===

const HOTKEY_CONFIG_KEY = 'qwerty-switcher-hotkeys';

export interface HotkeyConfig {
  undoKey: 'ctrl' | 'capslock';
  undoPresses: number;    // 2 = double-tap
  pauseKey: 'ctrl' | 'capslock';
  pausePresses: number;   // 3 = triple-tap
}

const defaultHotkeyConfig: HotkeyConfig = {
  undoKey: 'ctrl',
  undoPresses: 2,
  pauseKey: 'ctrl',
  pausePresses: 3,
};

let hotkeyConfig: HotkeyConfig = { ...defaultHotkeyConfig };

export function loadHotkeyConfig(): HotkeyConfig {
  try {
    const stored = localStorage.getItem(HOTKEY_CONFIG_KEY);
    if (stored) {
      hotkeyConfig = { ...defaultHotkeyConfig, ...JSON.parse(stored) };
    }
  } catch (e) { /* ignore */ }
  return hotkeyConfig;
}

export function setHotkeyConfig(config: Partial<HotkeyConfig>): void {
  hotkeyConfig = { ...hotkeyConfig, ...config };
  try {
    localStorage.setItem(HOTKEY_CONFIG_KEY, JSON.stringify(hotkeyConfig));
  } catch (e) { /* ignore */ }
}

export function getHotkeyConfig(): HotkeyConfig {
  return hotkeyConfig;
}