import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Settings, Info, HelpCircle, Heart, Mail, ExternalLink, BookOpen, Zap, Shield, Brain, Volume2, VolumeX } from 'lucide-react';
import svgPaths from '../../imports/svg-uavyj6e8mc';
import { getDictionarySize } from '../utils/switcherEngine';

interface SettingsPanelProps {
  isDark: boolean;
  settings: SwitcherSettings;
  onSettingsChange: (settings: SwitcherSettings) => void;
  totalCorrections?: number;
}

export interface SwitcherSettings {
  autoSwitch: boolean;
  switchOnSpace: boolean;
  autoStart: boolean;
  confidenceThreshold: number;
  soundEnabled: boolean;
  undoKey: 'ctrl' | 'capslock';
  capsLockFix: boolean;
}

export const defaultSettings: SwitcherSettings = {
  autoSwitch: true,
  switchOnSpace: true,
  autoStart: true,
  confidenceThreshold: 70,
  soundEnabled: true,
  undoKey: 'ctrl',
  capsLockFix: true,
};

type TabId = 'general' | 'about';

function ToggleSwitch({ checked, onChange, isDark }: { checked: boolean; onChange: (v: boolean) => void; isDark: boolean }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={'relative w-[44px] h-[24px] rounded-full transition-colors duration-200 cursor-pointer focus:outline-none ' +
        (checked ? 'bg-[#4ADE80]' : isDark ? 'bg-[#555]' : 'bg-[#ccc]')
      }
    >
      <div
        className={'absolute top-[2px] w-[20px] h-[20px] rounded-full bg-white shadow transition-transform duration-200 ' +
          (checked ? 'translate-x-[22px]' : 'translate-x-[2px]')
        }
      />
    </button>
  );
}

function Tooltip({ text, isDark }: { text: string; isDark: boolean }) {
  const [show, setShow] = useState(false);
  const iconRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const updatePos = useCallback(() => {
    if (iconRef.current) {
      const rect = iconRef.current.getBoundingClientRect();
      setPos({
        top: rect.bottom + 8,
        left: rect.left + rect.width / 2,
      });
    }
  }, []);

  useEffect(() => {
    if (show) updatePos();
  }, [show, updatePos]);

  return (
    <span
      ref={iconRef}
      className="inline-flex items-center ml-1.5 cursor-help"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      <HelpCircle size={14} className={isDark ? 'text-[#666]' : 'text-[#bbb]'} />
      {show && createPortal(
        <span
          style={{ position: 'fixed', top: pos.top, left: pos.left, transform: 'translateX(-50%)', zIndex: 9999 }}
          className={'px-3 py-2.5 rounded-lg text-[11px] w-[220px] text-center shadow-lg pointer-events-none ' +
            (isDark ? 'bg-[#333] text-[#ddd]' : 'bg-[#323232] text-white')
          }
        >
          {text}
          <span
            style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)' }}
            className={'w-0 h-0 border-x-[5px] border-x-transparent border-b-[5px] ' +
              (isDark ? 'border-b-[#333]' : 'border-b-[#323232]')
            }
          />
        </span>,
        document.body
      )}
    </span>
  );
}

function SettingRow({ label, description, isDark, labelExtra, children }: {
  label: string;
  description?: string;
  isDark: boolean;
  labelExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const borderClass = isDark ? 'border-[#3a3b3d]' : 'border-[#eee]';
  const textClass = isDark ? 'text-[#e0e0e0]' : 'text-[#323232]';
  const descClass = isDark ? 'text-[#888]' : 'text-[#999]';
  
  return (
    <div className={'flex items-center justify-between py-3 px-1 border-b last:border-b-0 ' + borderClass}>
      <div className="flex-1 pr-4">
        <div className={'flex items-center ' + textClass}>
          {label}
          {labelExtra}
        </div>
        {description && (
          <div className={'text-[12px] mt-0.5 ' + descClass}>{description}</div>
        )}
      </div>
      {children}
    </div>
  );
}

function pluralizeCorrections(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 19) return 'исправлений';
  if (mod10 === 1) return 'исправление';
  if (mod10 >= 2 && mod10 <= 4) return 'исправления';
  return 'исправлений';
}







// ─── Sound preview utility ──────────────────────────────────────────
// Воспроизводит тот же звук, что и при реальной коррекции (Web Audio API).
// Используется кнопкой «Preview» в настройках.
let _previewAudioCtx: AudioContext | null = null;

function playPreviewSound() {
  try {
    if (!_previewAudioCtx) {
      _previewAudioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = _previewAudioCtx;
    // Если контекст suspended (autoplay policy) — возобновить
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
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
  } catch (e) { /* ignore */ }
}

export function SettingsPanel({ isDark, settings, onSettingsChange, totalCorrections = 0 }: SettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('general');

  const update = (key: keyof SwitcherSettings, value: any) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: 'Основные', icon: <Settings size={16} /> },
    { id: 'about', label: 'О программе', icon: <Info size={16} /> },
  ];

  const activeIndex = tabs.findIndex(t => t.id === activeTab);
  const direction = activeTab === 'about' ? 1 : -1;
  
  const tabBorderClass = isDark ? 'border-[#3a3b3d]' : 'border-[#eee]';

  return (
    <div className="flex flex-col h-full">
      {/* Tab bar */}
      <div className={'relative flex border-b -mx-[16px] ' + tabBorderClass}>
        {/* Animated indicator */}
        <motion.div
          className="absolute bottom-0 h-[2px] bg-[#4ADE80]"
          style={{ width: `${100 / tabs.length}%` }}
          animate={{ left: `${(activeIndex * 100) / tabs.length}%` }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={'flex-1 flex items-center justify-center gap-1.5 py-3 text-[13px] cursor-pointer transition-colors ' +
              (activeTab === tab.id
                ? 'text-[#4ADE80]'
                : isDark
                  ? 'text-[#888] hover:text-[#ccc]'
                  : 'text-[#999] hover:text-[#666]')
            }
          >
            {tab.icon}
            <span className="hidden sm:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="p-4 flex-1 overflow-y-auto flex flex-col relative min-h-0">
        <AnimatePresence mode="wait" custom={direction}>
          {activeTab === 'general' && (
            <motion.div
              key="general"
              custom={direction}
              initial={{ opacity: 0, x: direction * -40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * 40 }}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            >
              <div>
                <SettingRow label="Автозапуск" description="Запускать при включении компьютера" isDark={isDark}>
                  <ToggleSwitch checked={settings.autoStart} onChange={v => {
                    update('autoStart', v);
                    // Wire to Electron auto-launch API
                    const api = typeof window !== 'undefined' && (window as any).electronAPI;
                    if (api && api.setAutoStart) {
                      api.setAutoStart(v);
                    }
                  }} isDark={isDark} />
                </SettingRow>
                <SettingRow
                  label="Звуковой сигнал"
                  description="Короткий звук при каждом автоматическом исправлении"
                  isDark={isDark}
                  labelExtra={
                    <Tooltip
                      text="Тихий звуковой сигнал при каждой коррекции раскладки. Помогает понять, что исправление произошло, не отрывая взгляд от текста."
                      isDark={isDark}
                    />
                  }
                >
                  <div className="flex items-center gap-2">
                    {/* Preview button */}
                    <button
                      onClick={() => {
                        if (settings.soundEnabled) playPreviewSound();
                      }}
                      disabled={!settings.soundEnabled}
                      title={settings.soundEnabled ? 'Прослушать' : 'Звук выключен'}
                      className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg transition-all cursor-pointer"
                      style={{
                        backgroundColor: settings.soundEnabled
                          ? (isDark ? '#2a3a2e' : '#e8fce8')
                          : (isDark ? '#2a2b2d' : '#f0f0f0'),
                        color: settings.soundEnabled ? '#4ADE80' : (isDark ? '#555' : '#ccc'),
                        border: '1px solid ' + (settings.soundEnabled
                          ? 'rgba(74,222,128,0.3)'
                          : (isDark ? '#3a3b3d' : '#e5e5e5')),
                        cursor: settings.soundEnabled ? 'pointer' : 'default',
                        opacity: settings.soundEnabled ? 1 : 0.5,
                      }}
                    >
                      {settings.soundEnabled
                        ? <Volume2 size={12} />
                        : <VolumeX size={12} />
                      }
                      <span>тест</span>
                    </button>
                    <ToggleSwitch
                      checked={settings.soundEnabled}
                      onChange={v => update('soundEnabled', v)}
                      isDark={isDark}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  label="Клавиша отмены/паузы"
                  description={settings.undoKey === 'ctrl' ? '2x Ctrl = отмена, 3x Ctrl = пауза' : '2x CapsLock = отмена, 3x CapsLock = пауза'}
                  isDark={isDark}
                  labelExtra={
                    <Tooltip
                      text="Выберите клавишу для отмены последней коррекции (2 нажатия) и паузы движка (3 нажатия)."
                      isDark={isDark}
                    />
                  }
                >
                  <select
                    value={settings.undoKey}
                    onChange={e => update('undoKey', e.target.value)}
                    className="text-[12px] px-2 py-1.5 rounded-lg cursor-pointer outline-none"
                    style={{
                      backgroundColor: isDark ? '#333' : '#eee',
                      color: isDark ? '#e0e0e0' : '#323232',
                      border: '1px solid ' + (isDark ? '#444' : '#ddd'),
                    }}
                  >
                    <option value="ctrl">Ctrl / Cmd</option>
                    <option value="capslock">CapsLock</option>
                  </select>
                </SettingRow>
                <SettingRow
                  label="Исправление CapsLock"
                  description="Автоисправление инвертированного регистра: пРИВЕТ → Привет"
                  isDark={isDark}
                  labelExtra={
                    <Tooltip
                      text="Когда CapsLock включён и пользователь нажимает Shift на первой букве, получается инвертированный регистр (пРИВЕТ). Эта функция автоматически исправляет регистр."
                      isDark={isDark}
                    />
                  }
                >
                  <ToggleSwitch checked={settings.capsLockFix} onChange={v => update('capsLockFix', v)} isDark={isDark} />
                </SettingRow>
                <SettingRow
                  label="Порог уверенности"
                  description={'Минимальная уверенность: ' + settings.confidenceThreshold + '%'}
                  isDark={isDark}
                  labelExtra={
                    <Tooltip
                      text="Чем выше порог — тем реже программа переключает раскладку, но точнее. Чем ниже — тем чаще переключает, но может ошибаться. Рекомендуемое значение: 70%."
                      isDark={isDark}
                    />
                  }
                >
                  <input
                    type="range"
                    min={20}
                    max={95}
                    value={settings.confidenceThreshold}
                    onChange={e => update('confidenceThreshold', Number(e.target.value))}
                    className="w-[100px] slider-green"
                    style={{
                      background: 'linear-gradient(to right, ' + '#4ADE80' + ' 0%, ' + '#4ADE80' + ' ' + (((settings.confidenceThreshold - 20) / 75) * 100) + '%, ' + (isDark ? '#666' : '#ccc') + ' ' + (((settings.confidenceThreshold - 20) / 75) * 100) + '%, ' + (isDark ? '#666' : '#ccc') + ' 100%)'
                    }}
                  />
                </SettingRow>
              </div>
            </motion.div>
          )}

          {activeTab === 'about' && (
            <motion.div
              key="about"
              custom={direction}
              initial={{ opacity: 0, x: direction * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -40 }}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              className="flex flex-col flex-1 min-h-full"
            >
              {/* Logo */}
              <div className="flex items-center justify-center mt-[16px] mb-[8px] gap-[6px]">
                <svg width="28" height="19" viewBox="0 0 1805.46 1209.01" fill="none">
                  <path d={svgPaths.p2accb480} fill={isDark ? '#e0e0e0' : '#1a1a1a'} />
                </svg>
                <div>
                  <span className={'text-[20px] tracking-[-1px] ' + (isDark ? 'text-[#e0e0e0]' : 'text-[#1a1a1a]')}>
                    Qwert
                  </span>
                  <span className={'text-[20px] ' + (isDark ? 'text-[#e0e0e0]' : 'text-[#1a1a1a]')}>
                    y
                  </span>
                  <span className={'text-[20px] ' + (isDark ? 'text-[#e0e0e0]' : 'text-[#1a1a1a]')} style={{ fontWeight: 900 }}>
                    Switcher
                  </span>
                </div>
              </div>

              {/* Description */}
              <div className="text-[12px] text-center px-6 mb-3" style={{ lineHeight: 1.6, color: isDark ? '#aaa' : '#777' }}>
                Интеллектуальный переключатель раскладки клавиатуры RU&nbsp;↔&nbsp;EN. Приложение работает в фоне и автоматически определяет, что вы набираете текст не в той раскладке&nbsp;&mdash; и мгновенно исправляет его.
              </div>

              {/* Feature highlights */}
              <div
                className="mx-auto rounded-xl px-4 py-3 mb-4"
                style={{
                  backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                  maxWidth: 400,
                  width: '100%',
                }}
              >
                {[
                  { icon: <BookOpen size={13} className="text-[#4ADE80]" />, text: 'Словарь ' + Math.floor(getDictionarySize() / 1000) + '+ тысяч словоформ (базовые записи + морфологический экспандер)' },
                  { icon: <Brain size={13} className="text-[#4ADE80]" />, text: 'Интеллектуальный движок с биграммным анализом, морфологическим стеммингом и системой самообучения на основе ваших коррекций' },
                  { icon: <Zap size={13} className="text-[#4ADE80]" />, text: 'Мгновенное исправление раскладки и регистра (CapsLock) с автоматическим определением ошибки' },
                  { icon: <Shield size={13} className="text-[#4ADE80]" />, text: 'Работает полностью локально. Не собирает пароли, тексты и личные данные. Автопауза при чувствительных окнах.' },
                ].map((item, i) => {
                  const borderColor = isDark ? '#333' : '#eee';
                  const borderStyle = i > 0 ? '1px solid ' + borderColor : 'none';
                  const textColor = isDark ? '#999' : '#777';
                  return (
                    <div 
                      key={i} 
                      className="flex items-start gap-2.5 py-2"
                      style={{
                        borderTop: borderStyle,
                      }}
                    >
                      <span className="mt-0.5 shrink-0">{item.icon}</span>
                      <span className="text-[11px]" style={{ lineHeight: 1.5, color: textColor }}>{item.text}</span>
                    </div>
                  );
                })}
              </div>

              {/* Correction counter */}
              <div
                className="mx-auto rounded-2xl px-6 py-4 mb-4 text-center"
                style={{
                  backgroundColor: isDark ? 'rgba(74,222,128,0.06)' : 'rgba(74,222,128,0.06)',
                  border: '1px solid ' + (isDark ? 'rgba(74,222,128,0.12)' : 'rgba(74,222,128,0.15)'),
                  maxWidth: 400,
                  width: '100%',
                }}
              >
                <div className="text-[32px] text-[#4ADE80]" style={{ fontWeight: 700, lineHeight: 1.1 }}>
                  {totalCorrections.toLocaleString('ru-RU')}
                </div>
                <div className={'text-[12px] mt-1 ' + (isDark ? 'text-[#888]' : 'text-[#999]')}>
                  {pluralizeCorrections(totalCorrections)} сделано для вас
                </div>
              </div>

              {/* Donate button */}
              <a
                href="https://qwertyswitcher.ru/donate"
                target="_blank"
                rel="noopener noreferrer"
                className="mx-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl cursor-pointer transition-all no-underline mb-3"
                style={{
                  backgroundColor: '#4ADE80',
                  color: '#ffffff',
                  maxWidth: 400,
                  width: '100%',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = '#3CC972';
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1.02)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = '#4ADE80';
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
                }}
              >
                <Heart size={16} />
                <span className="text-[14px]" style={{ fontWeight: 600 }}>Поддержать разработчика</span>
              </a>

              <div className={'text-[11px] text-center mb-4 ' + (isDark ? 'text-[#666]' : 'text-[#bbb]')}>
                Приложение бесплатное и таким останется.
                <br />
                Поддержка помогает развивать проект.
              </div>

              {/* Support email */}
              <a
                href="mailto:support@qwertyswitcher.ru"
                className="mx-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl cursor-pointer transition-colors no-underline mb-2 mt-[25px]"
                style={{
                  backgroundColor: 'transparent',
                  color: isDark ? '#aaa' : '#666',
                  border: '1px solid #4ADE80',
                  maxWidth: 320,
                  width: '100%',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = isDark ? 'rgba(74,222,128,0.1)' : 'rgba(74,222,128,0.1)';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                }}
              >
                <Mail size={14} />
                <span className="text-[12px]">Поддержка: support@qwertyswitcher.ru</span>
              </a>

              {/* Version + Website */}
              <div className="text-center mt-[25px] pb-[25px]" style={{ color: isDark ? '#666' : '#bbb' }}>
                <div className="text-[12px]">
                  &copy; 2026 QwertySwitcher &middot; Версия 1.0.0
                </div>
                <a
                  href="https://qwertyswitcher.ru"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 cursor-pointer no-underline mt-1"
                  style={{ color: 'inherit' }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = '#4ADE80'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'inherit'; }}
                >
                  <ExternalLink size={12} />
                  <span className="text-[11px]">qwertyswitcher.ru</span>
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}