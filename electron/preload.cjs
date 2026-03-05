// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Electron Preload Script
// Мост между main process и renderer (contextIsolation: true)
// Файл .cjs — работает с require() даже при "type": "module" в package.json
// ═══════════════════════════════════════════════════════════════════════

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // ─── Управление окном ────────────────────────────────────────────
  minimizeToTray: () => ipcRenderer.send('window:minimize-to-tray'),
  showWindow: () => ipcRenderer.send('window:show'),
  quit: () => ipcRenderer.send('window:quit'),

  // ─── Глобальный хук клавиатуры ───────────────────────────────────
  startHook: () => ipcRenderer.send('hook:start'),
  stopHook: () => ipcRenderer.send('hook:stop'),

  /** Подписка на события клавиш из main process */
  onKeyEvent: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('hook:key-event', handler);
    // Вернуть функцию отписки
    return () => ipcRenderer.removeListener('hook:key-event', handler);
  },

  /** Отписаться от всех событий клавиш */
  removeAllKeyEventListeners: () => {
    ipcRenderer.removeAllListeners('hook:key-event');
  },

  // ─── Симуляция нажатий клавиш ────────────────────────────────────
  simulateBackspace: (count) => ipcRenderer.send('keys:backspace', count),
  simulateTyping: (text) => ipcRenderer.send('keys:type', text),
  switchLayout: (lang) => ipcRenderer.send('keys:switch-layout', lang),

  /** Атомарная коррекция слова: backspace + paste + switch layout — всё синхронно в main process */
  correctWord: (originalLen, corrected, targetLang) =>
    ipcRenderer.send('keys:correct-word', { originalLen, corrected, targetLang }),

  // ─── Настройки ────────────────────────────────────────────────────
  /** Установить автозапуск при входе в систему */
  setAutoStart: (enabled) => ipcRenderer.invoke('settings:set-auto-start', enabled),

  /** Синхронизировать список исключённых приложений с main process */
  syncExcludedApps: (apps) => ipcRenderer.send('settings:sync-excluded-apps', apps),

  /** Синхронизировать конфигурацию горячих клавиш с main process */
  syncHotkeyConfig: (config) => ipcRenderer.send('settings:sync-hotkey-config', config),

  // ─── Конвертация выделенного текста ─────────────────────────────────
  /** Подписка на результат конвертации выделенного текста */
  onSelectionConverted: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('convert:selection-done', handler);
    return () => ipcRenderer.removeListener('convert:selection-done', handler);
  },

  // ─── Состояние движка (renderer → main, для трей-меню) ───────────
  updateEngineState: (state) => ipcRenderer.send('engine:state', state),

  // ─── Команды из трея (main → renderer) ───────────────────────────
  onTrayToggleEngine: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:toggle-engine', handler);
    return () => ipcRenderer.removeListener('tray:toggle-engine', handler);
  },

  onTrayPauseToggle: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:pause-toggle', handler);
    return () => ipcRenderer.removeListener('tray:pause-toggle', handler);
  },

  onTrayNavigate: (callback) => {
    const handler = (_event, view) => callback(view);
    ipcRenderer.on('tray:navigate', handler);
    return () => ipcRenderer.removeListener('tray:navigate', handler);
  },

  onTrayQuit: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:quit', handler);
    return () => ipcRenderer.removeListener('tray:quit', handler);
  },

  // ─── Безопасность: детекция чувствительных окон ────────────────────
  onSensitiveWindow: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('security:sensitive-window', handler);
    return () => ipcRenderer.removeListener('security:sensitive-window', handler);
  },

  // ─── Accessibility (macOS) ────────────────────────────────────────
  /** Проверить статус Accessibility-разрешения */
  checkAccessibility: () => ipcRenderer.invoke('accessibility:check'),

  /** Запросить Accessibility-разрешение (покажет системный диалог) */
  requestAccessibility: () => ipcRenderer.send('accessibility:request'),

  /** Подписка на изменение статуса Accessibility */
  onAccessibilityStatus: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('accessibility:status', handler);
    return () => ipcRenderer.removeListener('accessibility:status', handler);
  },

  // ─── Hook status/error ────────────────────────────────────────────
  /** Подписка на ошибки хука */
  onHookError: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('hook:error', handler);
    return () => ipcRenderer.removeListener('hook:error', handler);
  },

  /** Подписка на статус хука */
  onHookStatus: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('hook:status', handler);
    return () => ipcRenderer.removeListener('hook:status', handler);
  },

  // ─── Утилиты ─────────────────────────────────────────────────────
  // Безопасность: разрешаем только известные URL (защита от прои��вольного открытия)
  openExternal: (url) => {
    const allowed = [
      'https://qwertyswitcher.ru',
      'mailto:privacy@qwertyswitcher.ru',
    ];
    const isAllowed = allowed.some(prefix => url.startsWith(prefix));
    if (isAllowed) {
      ipcRenderer.send('shell:open-external', url);
    } else {
      console.warn('[QwertySwitcher] Blocked external URL:', url);
    }
  },

  /** Платформа (darwin, win32, linux) */
  platform: process.platform,

  // ─── SafeStorage (OS keychain) ────────────────────────────────────
  // Синхронные обёртки для ipcRenderer.invoke (возвращают Promise)
  // Используется в learningProfile.ts для хранения device salt

  /** Проверить, доступно ли шифрование OS keychain */
  safeStorageAvailable: () => ipcRenderer.invoke('safe-storage:available'),

  /** Получит значение из OS keychain по ключу */
  safeStorageGet: (key) => ipcRenderer.invoke('safe-storage:get', key),

  /** Сохранить значение в OS keychain */
  safeStorageSet: (key, value) => ipcRenderer.invoke('safe-storage:set', key, value),
});