import { getInitialStats, type SwitcherStats } from './utils/switcherEngine';
import { loadCustomWords } from './utils/switcherEngine';
import { startGlobalHook, stopGlobalHook, minimizeToTray, updateEngineState, setSecurityPaused as setNativeBridgeSecurityPaused } from './utils/nativeBridge';
import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, Keyboard, Settings, BookOpen, Moon, Sun, Heart, X, Pause, Shield, Lock, Play } from 'lucide-react';
import { SwitcherToggle } from './components/SwitcherToggle';
import { SettingsPanel, defaultSettings, type SwitcherSettings } from './components/SettingsPanel';
import { DictionaryPanel, type DictionaryWord, type ExclusionWord } from './components/DictionaryPanel';
import { PrivacyPolicy } from './components/PrivacyPolicy';
import { TraySimulation } from './components/TraySimulation';
import { loadProfile, loadExclusions, setExclusions, togglePause, initDeviceSalt } from './utils/learningProfile';
import logoSvgPaths from '../imports/svg-0ehsgkddf8';

type View = 'main' | 'settings' | 'dictionary' | 'privacy';

const SETTINGS_KEY = 'qwerty-switcher-settings';
const DICTIONARY_KEY = 'qwerty-switcher-dictionary';
const EXCLUSIONS_KEY = 'qwerty-switcher-exclusions-ui';
const STATS_KEY = 'qwerty-switcher-stats';
const DONATE_REMINDER_KEY = 'qwerty-switcher-donate-reminder';
const WINDOW_OPEN_COUNT_KEY = 'qwerty-switcher-window-opens';

function loadSettings(): SwitcherSettings {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      const merged = { ...defaultSettings, ...parsed };
      // Миграция: удаляем устаревшее поле convertKey если осталось от старых версий
      delete (merged as any).convertKey;
      return merged;
    }
  } catch (e) { /* ignore */ }
  return defaultSettings;
}

function saveSettings(settings: SwitcherSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) { /* ignore */ }
}

function loadDictionary(): DictionaryWord[] {
  try {
    const stored = localStorage.getItem(DICTIONARY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed;
    }
  } catch (e) { /* ignore */ }
  return [];
}

function saveDictionary(dictionary: DictionaryWord[]) {
  try {
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify(dictionary));
  } catch (e) { /* ignore */ }
}

function loadExclusionsUI(): ExclusionWord[] {
  try {
    const stored = localStorage.getItem(EXCLUSIONS_KEY);
    if (stored) return JSON.parse(stored);
  } catch (e) { /* ignore */ }
  return [];
}

function saveExclusionsUI(exclusionsData: ExclusionWord[]) {
  try {
    localStorage.setItem(EXCLUSIONS_KEY, JSON.stringify(exclusionsData));
    setExclusions(exclusionsData.map(function(e) { return e.word; }));
  } catch (e) { /* ignore */ }
}

function loadStats(): SwitcherStats {
  try {
    const stored = localStorage.getItem(STATS_KEY);
    if (stored) {
      return { ...getInitialStats(), ...JSON.parse(stored) };
    }
  } catch (e) { /* ignore */ }
  return getInitialStats();
}

function saveStats(stats: SwitcherStats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch (e) { /* ignore */ }
}

function shouldShowDonateReminder(): boolean {
  try {
    const openCount = parseInt(localStorage.getItem(WINDOW_OPEN_COUNT_KEY) || '0', 10);
    if (openCount < 2) return false;

    const lastShown = localStorage.getItem(DONATE_REMINDER_KEY);
    if (!lastShown) return true;
    const daysSince = (Date.now() - parseInt(lastShown, 10)) / (1000 * 60 * 60 * 24);
    return daysSince >= 30;
  } catch (e) {
    return false;
  }
}

function markDonateReminderShown() {
  try {
    localStorage.setItem(DONATE_REMINDER_KEY, Date.now().toString());
  } catch (e) { /* ignore */ }
}

function incrementWindowOpenCount() {
  try {
    const current = parseInt(localStorage.getItem(WINDOW_OPEN_COUNT_KEY) || '0', 10);
    localStorage.setItem(WINDOW_OPEN_COUNT_KEY, (current + 1).toString());
  } catch (e) { /* ignore */ }
}

const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI;

function detectWordLang(word: string): 'ru' | 'en' | 'unknown' {
  const enChars = word.split('').filter(function(ch) { return /[a-zA-Z]/.test(ch); }).length;
  const ruChars = word.split('').filter(function(ch) { return /[\u0430-\u044f\u0451\u0410-\u042f\u0401]/.test(ch); }).length;
  if (ruChars > enChars) return 'ru';
  if (enChars > 0) return 'en';
  return 'unknown';
}

export default function App() {
  const [isEnabled, setIsEnabled] = useState(false);
  const [isDark, setIsDark] = useState(function() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });
  const [isWindowOpen, setIsWindowOpen] = useState(true);
  const [isExited, setIsExited] = useState(false);
  const [currentView, setCurrentView] = useState<View>('main');
  const [settings, setSettings] = useState<SwitcherSettings>(loadSettings);
  const [stats, setStats] = useState<SwitcherStats>(loadStats);
  const [dictionary, setDictionary] = useState<DictionaryWord[]>(loadDictionary());
  const [exclusionsState, setExclusionsState] = useState<ExclusionWord[]>(loadExclusionsUI());
  const [isPaused, setIsPaused] = useState(false);
  const [pauseSecondsLeft, setPauseSecondsLeft] = useState(0);
  const [showDonateReminder, setShowDonateReminder] = useState(false);
  const [securityPaused, setSecurityPaused] = useState(false);
  const [inlineSensitive, setInlineSensitive] = useState(false);
  const [toast, setToast] = useState<{ message: string; icon: 'pause' | 'play' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);

  // Ref для актуального значения soundEnabled — избегаем stale closure
  // в колбэках startGlobalHook (которые захватывают замыкание при вызове useEffect)
  const soundEnabledRef = useRef(settings.soundEnabled);
  soundEnabledRef.current = settings.soundEnabled;

  // Sound feedback for corrections (Web Audio API)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playCorrectionSound = useCallback(function() {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.05);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.12);
    } catch (e) { /* ignore audio errors */ }
  }, []);

  const showToast = useCallback(function(message: string, icon: 'pause' | 'play') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message: message, icon: icon });
    toastTimerRef.current = setTimeout(function() {
      setToast(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  const hasCheckedReminder = useRef(false);
  useEffect(function() {
    if (!hasCheckedReminder.current) {
      hasCheckedReminder.current = true;
      incrementWindowOpenCount();
      if (shouldShowDonateReminder()) {
        setShowDonateReminder(true);
      }
    }
  }, []);

  useEffect(function() {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = function(e: MediaQueryListEvent) { setIsDark(e.matches); };
    mq.addEventListener('change', handler);
    return function() { mq.removeEventListener('change', handler); };
  }, []);

  useEffect(function() {
    saveSettings(settings);
  }, [settings]);

  useEffect(function() {
    saveDictionary(dictionary);
  }, [dictionary]);

  useEffect(function() {
    saveExclusionsUI(exclusionsState);
  }, [exclusionsState]);

  useEffect(function() {
    saveStats(stats);
  }, [stats]);

  useEffect(function() {
    const words = loadDictionary();
    if (words.length > 0) {
      loadCustomWords(words.map(function(w) { return w.word; }));
    }
    const excls = loadExclusionsUI();
    if (excls.length > 0) {
      setExclusions(excls.map(function(e) { return e.word; }));
    }

    async function init() {
      await initDeviceSalt();
      loadProfile();
      loadExclusions();
    }
    init();
  }, []);

  useEffect(function() {
    if (!isPaused) {
      setPauseSecondsLeft(0);
      return;
    }
    setPauseSecondsLeft(30);
    const interval = setInterval(function() {
      setPauseSecondsLeft(function(prev) {
        if (prev <= 1) {
          setIsPaused(false);
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return function() { clearInterval(interval); };
  }, [isPaused]);

  const [showLogoMenu, setShowLogoMenu] = useState(false);
  const [isLogoHovered, setIsLogoHovered] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const logoButtonRef = useRef<HTMLDivElement>(null);

  const toggleEnabled = useCallback(function() {
    setIsEnabled(function(prev) { return !prev; });
  }, []);

  useEffect(function() {
    if (isEnabled) {
      startGlobalHook({
        callbacks: {
          onWordCorrected: function(original, corrected, lang) {
            console.log('[QwertySwitcher] Correction applied (' + lang.toUpperCase() + ')');
            if (soundEnabledRef.current) {
              playCorrectionSound();
            }
            showToast(lang === 'ru' ? 'RU: ' + corrected : 'EN: ' + corrected, 'play');
          },
          onLayoutSwitched: function(lang) {
            console.log('[QwertySwitcher] Layout -> ' + lang.toUpperCase());
          },
          onStatsUpdate: function(type, fromLang, toLang) {
            setStats(function(prev) {
              var updated = {
                ...prev,
                totalSwitches: prev.totalSwitches + 1,
                autoSwitches: type === 'auto' ? prev.autoSwitches + 1 : prev.autoSwitches,
                manualSwitches: type === 'manual' ? prev.manualSwitches + 1 : prev.manualSwitches,
                ruToEnSwitches: fromLang === 'ru' ? prev.ruToEnSwitches + 1 : prev.ruToEnSwitches,
                enToRuSwitches: fromLang === 'en' ? prev.enToRuSwitches + 1 : prev.enToRuSwitches,
              };
              return updated;
            });
          },
          onPauseToggled: function(paused) {
            console.log('[QwertySwitcher] ' + (paused ? 'Paused (30s)' : 'Resumed'));
            setIsPaused(paused);
            showToast(paused ? 'Остановлено' : 'Продолжено', paused ? 'pause' : 'play');
          },
          onCorrectionUndone: function(original, corrected) {
            console.log('[QwertySwitcher] Correction undone');
            setExclusionsState(function(prev) {
              if (prev.some(function(e) { return e.word.toLowerCase() === original.toLowerCase(); })) return prev;
              return [...prev, {
                id: 'undo-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                word: original.toLowerCase(),
                lang: detectWordLang(original),
                addedAt: Date.now(),
                source: 'auto' as const,
              }];
            });
          },
          onExclusionCreated: function(word) {
            console.log('[QwertySwitcher] Auto-exclusion added');
            setExclusionsState(function(prev) {
              if (prev.some(function(e) { return e.word.toLowerCase() === word.toLowerCase(); })) return prev;
              return [...prev, {
                id: 'auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                word: word.toLowerCase(),
                lang: detectWordLang(word),
                addedAt: Date.now(),
                source: 'auto' as const,
              }];
            });
          },
          onInlineSensitiveToggled: function(active) {
            setInlineSensitive(active);
          },
          onCapsLockFixed: function(original, fixed) {
            console.log('[QwertySwitcher] CapsLock fixed');
            if (soundEnabledRef.current) {
              playCorrectionSound();
            }
            showToast('CapsLock: ' + fixed, 'play');
          },
        },
        threshold: settings.confidenceThreshold / 100,
        autoSwitch: settings.autoSwitch,
        switchOnSpace: settings.switchOnSpace,
        capsLockFix: settings.capsLockFix,
      });
    } else {
      stopGlobalHook();
    }
    return function() { stopGlobalHook(); };
  }, [isEnabled, settings.confidenceThreshold, settings.autoSwitch, settings.switchOnSpace, settings.capsLockFix]);

  const toggleTheme = useCallback(function() {
    setIsDark(function(prev) { return !prev; });
  }, []);

  const handleExit = useCallback(function() {
    setIsEnabled(false);
    stopGlobalHook();
    setIsWindowOpen(false);
    setIsExited(true);
  }, []);

  const handlePauseToggle = useCallback(function() {
    if (isEnabled) {
      const paused = togglePause();
      setIsPaused(paused);
      showToast(paused ? 'Остановлено' : 'Продолжено', paused ? 'pause' : 'play');
    }
  }, [isEnabled, showToast]);

  const handleDismissReminder = useCallback(function() {
    setShowDonateReminder(false);
    markDonateReminderShown();
  }, []);

  useEffect(function() {
    const handler = function(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowLogoMenu(false);
      }
    };
    if (showLogoMenu) {
      document.addEventListener('mousedown', handler);
    }
    return function() { document.removeEventListener('mousedown', handler); };
  }, [showLogoMenu]);

  useEffect(function() {
    if (!isElectron) return;
    const api = (window as any).electronAPI;

    const cleanupToggle = api.onTrayToggleEngine(function() {
      setIsEnabled(function(prev) { return !prev; });
    });

    const cleanupPause = api.onTrayPauseToggle(function() {
      const paused = togglePause();
      setIsPaused(paused);
    });

    const cleanupNav = api.onTrayNavigate(function(view: string) {
      if (view === 'main' || view === 'settings' || view === 'dictionary' || view === 'privacy') {
        setCurrentView(view as View);
        setIsWindowOpen(true);
      }
    });

    const cleanupQuit = api.onTrayQuit(function() {
      setIsEnabled(false);
      stopGlobalHook();
    });

    const cleanupSensitive = api.onSensitiveWindow && api.onSensitiveWindow(function(data: { detected: boolean }) {
      setSecurityPaused(data.detected);
      setNativeBridgeSecurityPaused(data.detected);
      if (data.detected) {
        console.log('[Security] Auto-paused: sensitive window detected');
        setInlineSensitive(true);
        showToast('Пауза из-за чувствительного окна', 'pause');
      } else {
        console.log('[Security] Resumed: left sensitive window');
        setInlineSensitive(false);
        showToast('Работа возобновлена', 'play');
      }
    });

    const cleanupHookError = api.onHookError && api.onHookError(function(data: { code: string; message: string }) {
      console.error('[Hook Error] ' + data.code + ': ' + data.message);
      setHookError(data.message);
      setTimeout(function() { setHookError(null); }, 15000);
    });

    const cleanupAccessibility = api.onAccessibilityStatus && api.onAccessibilityStatus(function(data: { granted: boolean }) {
      if (data.granted) {
        setHookError(null);
        console.log('[Accessibility] Permission granted');
      }
    });

    const cleanupHookStatus = api.onHookStatus && api.onHookStatus(function(data: { running: boolean }) {
      if (data.running) {
        setHookError(null);
      }
    });

    return function() {
      if (cleanupToggle) cleanupToggle();
      if (cleanupPause) cleanupPause();
      if (cleanupNav) cleanupNav();
      if (cleanupQuit) cleanupQuit();
      if (cleanupSensitive) cleanupSensitive();
      if (cleanupHookError) cleanupHookError();
      if (cleanupAccessibility) cleanupAccessibility();
      if (cleanupHookStatus) cleanupHookStatus();
    };
  }, []);

  useEffect(function() {
    if (isElectron) {
      updateEngineState(isEnabled, isPaused);
    }
  }, [isEnabled, isPaused]);

  // ─── Синхронизация undoKey с main process ───
  useEffect(function() {
    if (!isElectron) return;
    const api = (window as any).electronAPI;
    if (api && api.syncHotkeyConfig) {
      api.syncHotkeyConfig({ undoKey: settings.undoKey });
    }
  }, [settings.undoKey]);

  const bgColor = isDark ? '#1a1b1d' : '#e8e8e8';
  const windowBg = isDark ? '#28292b' : '#f6f6f6';
  const textColor = isDark ? '#b7b7b7' : '#323232';
  const textBold = isDark ? '#e0e0e0' : '#1a1a1a';
  const mutedColor = isDark ? '#555' : '#bbb';

  if (isExited) {
    return (
      <div
        className="size-full flex flex-col items-center justify-center transition-colors duration-500"
        style={{ backgroundColor: bgColor }}
      >
        <div className="text-center">
          <div className="text-[14px] mb-2" style={{ color: mutedColor }}>
            Qwerty Switcher completed
          </div>
          <div className="text-[12px]" style={{ color: isDark ? '#444' : '#ccc' }}>
            Application was closed via system tray
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="size-full flex flex-col items-center justify-center transition-colors duration-500 overflow-hidden"
      style={{ backgroundColor: isElectron ? windowBg : bgColor }}
    >
      {/* Main window */}
      <AnimatePresence>
        {isWindowOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 30 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={'relative ' + (isElectron ? '' : 'mb-[60px]')}
            style={{ width: 600, height: 600 }}
          >
            {/* Window card */}
            <div
              className="rounded-[15px] overflow-hidden border border-solid shadow-2xl transition-colors duration-500 flex flex-col relative"
              style={{
                backgroundColor: windowBg,
                borderColor: 'rgba(85,85,85,0.2)',
                width: 600,
                height: 600,
              }}
            >
              {/* Drag region */}
              {isElectron && (
                <div
                  className="absolute top-0 left-0 right-0 z-[1]"
                  style={{ height: 64, WebkitAppRegion: 'drag' } as React.CSSProperties}
                />
              )}

              {/* Header */}
              <div className="relative z-10">
                {/* Close button */}
                <button
                  onClick={function() {
                    if (isElectron) {
                      minimizeToTray();
                    } else {
                      setIsWindowOpen(false);
                      minimizeToTray();
                    }
                  }}
                  className="absolute p-0 border-0 bg-transparent cursor-pointer transition-opacity opacity-50 hover:opacity-90 z-10"
                  style={{ top: 25, left: 25, width: 14, height: 14, lineHeight: 0, WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                  title="Minimize to tray"
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <line x1="1" y1="1" x2="13" y2="13" stroke={mutedColor} strokeWidth="1.8" strokeLinecap="round" />
                    <line x1="13" y1="1" x2="1" y2="13" stroke={mutedColor} strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>

                {/* Logo with dropdown */}
                <div ref={menuRef}>
                  <div className="absolute z-10" style={{ right: 16, top: 32, transform: 'translateY(-50%)', WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
                    <div ref={logoButtonRef}>
                    <button
                      onClick={function() { setShowLogoMenu(function(prev) { return !prev; }); }}
                      onMouseEnter={function() { setIsLogoHovered(true); }}
                      onMouseLeave={function() { setIsLogoHovered(false); }}
                      className="flex items-center px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isDark ? '#333' : '#eee',
                      }}
                    >
                      {/* Logo SVG */}
                      <svg
                        viewBox="0 0 3480.96 2332.67"
                        fill="none"
                        style={{ width: 27, height: 18, flexShrink: 0 }}
                      >
                        <path d={logoSvgPaths.p2334c2b0} fill={isDark ? '#e0e0e0' : '#1a1a1a'} />
                      </svg>

                      {/* Animated text container */}
                      <div
                        style={{
                          overflow: 'hidden',
                          maxWidth: (isLogoHovered || showLogoMenu) ? 160 : 0,
                          opacity: (isLogoHovered || showLogoMenu) ? 1 : 0,
                          transition: 'max-width 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease',
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <span
                          className="text-[13px]"
                          style={{
                            color: textBold,
                            fontFamily: 'Inter, sans-serif',
                            paddingLeft: 10,
                            letterSpacing: '-0.3px',
                          }}
                        >
                          Qwerty<span style={{ fontWeight: 900 }}>Switcher</span>
                        </span>
                      </div>

                      <ChevronDown
                        size={12}
                        className="transition-transform duration-200"
                        style={{
                          color: mutedColor,
                          transform: showLogoMenu ? 'rotate(180deg)' : 'rotate(0deg)',
                          marginLeft: (isLogoHovered || showLogoMenu) ? 8 : 6,
                          flexShrink: 0,
                          transition: 'transform 0.2s, margin-left 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
                        }}
                      />
                    </button>
                    </div>
                  </div>

                  {/* Dropdown menu */}
                  <AnimatePresence>
                    {showLogoMenu && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute w-[220px] rounded-xl overflow-hidden z-50"
                        style={{
                          right: 16,
                          top: 56,
                          backgroundColor: isDark ? '#2a2b2d' : '#fff',
                          boxShadow: '0 0 0 1px ' + (isDark ? '#3a3b3d' : '#e5e5e5') + ', 0 25px 50px -12px rgba(0,0,0,0.25)',
                        }}
                      >
                        {/* Navigation */}
                        <div className="py-1">
                          <LogoMenuItem
                            icon={<Keyboard size={14} />}
                            label="Главная"
                            isDark={isDark}
                            active={currentView === 'main'}
                            onClick={function() { setCurrentView('main'); setShowLogoMenu(false); }}
                          />
                          <LogoMenuItem
                            icon={<Settings size={14} />}
                            label="Настройки"
                            isDark={isDark}
                            active={currentView === 'settings'}
                            onClick={function() { setCurrentView('settings'); setShowLogoMenu(false); }}
                          />
                          <LogoMenuItem
                            icon={<BookOpen size={14} />}
                            label="Словарь"
                            isDark={isDark}
                            active={currentView === 'dictionary'}
                            onClick={function() { setCurrentView('dictionary'); setShowLogoMenu(false); }}
                          />
                          <LogoMenuItem
                            icon={<Shield size={14} />}
                            label="Конфиденциальность"
                            isDark={isDark}
                            active={currentView === 'privacy'}
                            onClick={function() { setCurrentView('privacy'); setShowLogoMenu(false); }}
                          />
                        </div>

                        {/* Separator */}
                        <div style={{ borderTop: '1px solid ' + (isDark ? '#3a3b3d' : '#eee') }} />

                        {/* Theme toggle */}
                        <div className="py-1">
                          <LogoMenuItem
                            icon={isDark ? <Sun size={14} /> : <Moon size={14} />}
                            label={isDark ? 'Светлая тема' : 'Тёмная тема'}
                            isDark={isDark}
                            onClick={function() { toggleTheme(); setShowLogoMenu(false); }}
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Content */}
              <div className="absolute inset-0 overflow-hidden">
                {/* Donate reminder banner */}
                <AnimatePresence>
                  {showDonateReminder && (
                    <motion.div
                      initial={{ opacity: 0, y: -40 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -40 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      className="absolute top-[60px] left-4 right-4 z-20 rounded-xl overflow-hidden"
                      style={{
                        backgroundColor: isDark ? '#2a3530' : '#edf7f1',
                        border: '1px solid ' + (isDark ? 'rgba(74,222,128,0.2)' : 'rgba(74,222,128,0.3)'),
                      }}
                    >
                      <div className="flex items-center gap-3 px-4 py-3">
                        <Heart size={16} style={{ color: '#4ADE80', flexShrink: 0 }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px]" style={{ color: isDark ? '#b7d4c5' : '#2d6a4f' }}>
                            Нравится QwertySwitcher? Поддержите проект донатом!
                          </div>
                        </div>
                        <button
                          onClick={handleDismissReminder}
                          className="p-1 rounded-lg cursor-pointer transition-colors"
                          style={{ backgroundColor: 'transparent' }}
                        >
                          <X size={14} style={{ color: isDark ? '#555' : '#aaa' }} />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Hook error banner */}
                <AnimatePresence>
                  {hookError && (
                    <motion.div
                      initial={{ opacity: 0, y: -40 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -40 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      className="absolute top-[60px] left-4 right-4 z-20 rounded-xl overflow-hidden"
                      style={{
                        backgroundColor: isDark ? '#3a2a2a' : '#fef2f2',
                        border: '1px solid ' + (isDark ? 'rgba(239,68,68,0.2)' : 'rgba(239,68,68,0.3)'),
                      }}
                    >
                      <div className="flex items-center gap-3 px-4 py-3">
                        <Lock size={16} style={{ color: '#ef4444', flexShrink: 0 }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px]" style={{ color: isDark ? '#d4b7b7' : '#991b1b' }}>
                            {hookError}
                          </div>
                        </div>
                        <button
                          onClick={function() { setHookError(null); }}
                          className="p-1 rounded-lg cursor-pointer transition-colors"
                          style={{ backgroundColor: 'transparent' }}
                        >
                          <X size={14} style={{ color: isDark ? '#555' : '#aaa' }} />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* View content */}
                <AnimatePresence mode="wait">
                  {currentView === 'main' && (
                    <motion.div
                      key="main"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute inset-0 flex flex-col items-center justify-center"
                    >
                      {/* Security paused indicator */}
                      {(securityPaused || inlineSensitive) && (
                        <div className="absolute top-[70px] flex items-center gap-2 px-3 py-1.5 rounded-full" style={{
                          backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : 'rgba(239,68,68,0.08)',
                        }}>
                          <Lock size={12} style={{ color: '#ef4444' }} />
                          <span className="text-[11px]" style={{ color: '#ef4444' }}>Пауза: чувствительное окно</span>
                        </div>
                      )}

                      {/* Pause indicator */}
                      {isPaused && !securityPaused && !inlineSensitive && (
                        <div className="absolute top-[70px] flex items-center gap-2 px-3 py-1.5 rounded-full" style={{
                          backgroundColor: isDark ? 'rgba(232,163,107,0.1)' : 'rgba(232,163,107,0.08)',
                        }}>
                          <Pause size={12} style={{ color: '#E8A36B' }} />
                          <span className="text-[11px]" style={{ color: '#E8A36B' }}>Пауза: {pauseSecondsLeft} сек</span>
                        </div>
                      )}

                      {/* Toggle */}
                      <SwitcherToggle
                        isOn={isEnabled}
                        onToggle={toggleEnabled}
                        isDark={isDark}
                      />

                      {/* Status text */}
                      <div className="absolute left-0 right-0 text-center" style={{ top: 'calc(50% + 104px)', opacity: 0.3 }}>
                        <div className="text-[11px]" style={{ color: textColor }}>
                          {isEnabled ? (isPaused ? 'На паузе' : 'Движок активен') : 'Движок выключен'}
                        </div>
                        {isEnabled && stats.totalSwitches > 0 && (
                          <div className="text-[10px] mt-1" style={{ color: mutedColor }}>
                            Переключений: {stats.totalSwitches}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {currentView === 'settings' && (
                    <motion.div
                      key="settings"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute inset-0 overflow-y-auto pt-[56px] px-4"
                      style={{
                        maskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                        WebkitMaskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                      }}
                    >
                      <SettingsPanel
                        isDark={isDark}
                        settings={settings}
                        onSettingsChange={setSettings}
                        totalCorrections={stats.totalSwitches}
                      />
                    </motion.div>
                  )}

                  {currentView === 'dictionary' && (
                    <motion.div
                      key="dictionary"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute inset-0 overflow-y-auto pt-[56px] px-4 pb-4"
                      style={{
                        maskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                        WebkitMaskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                      }}
                    >
                      <DictionaryPanel
                        isDark={isDark}
                        dictionary={dictionary}
                        exclusions={exclusionsState}
                        onDictionaryChange={setDictionary}
                        onExclusionsChange={setExclusionsState}
                      />
                    </motion.div>
                  )}

                  {currentView === 'privacy' && (
                    <motion.div
                      key="privacy"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute inset-0 overflow-y-auto pt-[56px] px-4"
                      style={{
                        maskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                        WebkitMaskImage: 'linear-gradient(to bottom, transparent 50px, black 68px)',
                      }}
                    >
                      <PrivacyPolicy isDark={isDark} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Toast notification */}
              <AnimatePresence>
                {toast && (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 20 }}
                    transition={{ duration: 0.2 }}
                    className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-full"
                    style={{
                      backgroundColor: isDark ? '#333' : '#fff',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
                    }}
                  >
                    {toast.icon === 'pause' ? (
                      <Pause size={12} style={{ color: '#E8A36B' }} />
                    ) : (
                      <Play size={12} style={{ color: '#4ADE80' }} />
                    )}
                    <span className="text-[12px]" style={{ color: textColor }}>{toast.message}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tray simulation (non-Electron only) */}
      {!isElectron && (
        <TraySimulation
          isEnabled={isEnabled}
          isDark={isDark}
          isPaused={isPaused}
          onToggleEnabled={toggleEnabled}
          onOpenSettings={function() { setCurrentView('settings'); setIsWindowOpen(true); }}
          onOpenWindow={function() { setIsWindowOpen(true); }}
          onPauseToggle={handlePauseToggle}
          onExit={handleExit}
        />
      )}
    </div>
  );
}

function LogoMenuItem({ icon, label, isDark, onClick, active }: {
  icon: React.ReactNode;
  label: string;
  isDark: boolean;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] cursor-pointer transition-colors"
      style={{
        backgroundColor: active ? (isDark ? 'rgba(74,222,128,0.1)' : 'rgba(74,222,128,0.08)') : 'transparent',
        color: active ? '#4ADE80' : (isDark ? '#ccc' : '#555'),
      }}
      onMouseEnter={function(e) { if (!active) e.currentTarget.style.backgroundColor = isDark ? '#333' : '#f5f5f5'; }}
      onMouseLeave={function(e) { if (!active) e.currentTarget.style.backgroundColor = 'transparent'; else e.currentTarget.style.backgroundColor = isDark ? 'rgba(74,222,128,0.1)' : 'rgba(74,222,128,0.08)'; }}
    >
      <span style={{ color: active ? '#4ADE80' : (isDark ? '#888' : '#aaa') }}>{icon}</span>
      {label}
    </button>
  );
}