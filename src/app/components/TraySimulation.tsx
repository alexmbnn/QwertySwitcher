import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Power, Pause, Play, Settings, LogOut, MonitorUp } from 'lucide-react';

interface TraySimulationProps {
  isEnabled: boolean;
  isDark: boolean;
  isPaused?: boolean;
  onToggleEnabled: () => void;
  onOpenSettings: () => void;
  onOpenWindow: () => void;
  onPauseToggle: () => void;
  onExit: () => void;
}

export function TraySimulation({
  isEnabled,
  isDark,
  isPaused,
  onToggleEnabled,
  onOpenSettings,
  onOpenWindow,
  onPauseToggle,
  onExit,
}: TraySimulationProps) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40">
      {/* Tray menu popup */}
      <AnimatePresence>
        {showMenu && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0"
              onClick={() => setShowMenu(false)}
            />

            {/* Menu */}
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              className={'absolute bottom-[52px] right-4 w-[220px] rounded-xl shadow-2xl overflow-hidden ' +
                (isDark ? 'bg-[#2a2b2d] border border-[#3a3b3d]' : 'bg-white border border-[#e5e5e5]')
              }
            >
              {/* Title */}
              <div className={'px-3 py-2.5 border-b ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')}>
                <div className="flex items-center gap-2">
                  <div className={'w-[6px] h-[6px] rounded-full ' + (
                    isPaused ? 'bg-[#E8A36B]' : isEnabled ? 'bg-[#4ADE80]' : isDark ? 'bg-[#555]' : 'bg-[#ccc]'
                  )} />
                  <span className={'text-[13px] ' + (isDark ? 'text-[#e0e0e0]' : 'text-[#323232]')} style={{ fontWeight: 700 }}>
                    QwertySwitcher
                  </span>
                  <span className={'text-[11px] ml-auto ' + (isDark ? 'text-[#555]' : 'text-[#ccc]')}>
                    {isPaused ? 'Пауза' : isEnabled ? 'Активен' : 'Выкл'}
                  </span>
                </div>
              </div>

              {/* Engine controls */}
              <div className="py-1">
                <TrayMenuItem
                  icon={<MonitorUp size={14} />}
                  label="Открыть окно"
                  isDark={isDark}
                  onClick={() => { onOpenWindow(); setShowMenu(false); }}
                />
                <TrayMenuItem
                  icon={<Settings size={14} />}
                  label="Настройки"
                  isDark={isDark}
                  onClick={() => { onOpenSettings(); setShowMenu(false); }}
                />
              </div>

              <div className={'border-t ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')} />

              <div className="py-1">
                <TrayMenuItem
                  icon={<Power size={14} />}
                  label={isEnabled ? 'Выключить' : 'Включить'}
                  isDark={isDark}
                  accent={!isEnabled}
                  onClick={() => { onToggleEnabled(); setShowMenu(false); }}
                />
                {isEnabled && (
                  <TrayMenuItem
                    icon={isPaused ? <Play size={14} /> : <Pause size={14} />}
                    label={isPaused ? 'Возобновить' : 'Пауза (30 сек)'}
                    isDark={isDark}
                    onClick={() => { onPauseToggle(); setShowMenu(false); }}
                  />
                )}
              </div>

              <div className={'border-t ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')} />

              {/* Exit */}
              <div className="py-1">
                <TrayMenuItem
                  icon={<LogOut size={14} />}
                  label="Выйти"
                  isDark={isDark}
                  danger
                  onClick={() => { onExit(); setShowMenu(false); }}
                />
              </div>

              {/* Version */}
              <div className={'border-t ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')}>
                <div className={'px-3 py-1.5 text-[10px] text-center ' + (isDark ? 'text-[#555]' : 'text-[#ccc]')}>
                  v1.0.0
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Taskbar */}
      <div className={'h-[44px] flex items-center justify-end px-4 gap-3 ' + (
        isDark ? 'bg-[#1a1b1d]/95 border-t border-[#333]' : 'bg-[#f0f0f0]/95 border-t border-[#ddd]'
      ) + ' backdrop-blur-md'}>
        <div className={'text-[12px] mr-auto ' + (isDark ? 'text-[#888]' : 'text-[#999]')}>
          Панель задач (симуляция)
        </div>

        {/* Clock */}
        <div className={'text-[12px] ' + (isDark ? 'text-[#888]' : 'text-[#666]')}>
          {new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
        </div>

        {/* Tray icon — "Q" in Gotham Pro Black style */}
        <button
          onClick={() => setShowMenu(!showMenu)}
          className={'relative flex items-center justify-center w-[32px] h-[32px] rounded-lg cursor-pointer transition-colors ' +
            (isDark ? 'hover:bg-[#333]' : 'hover:bg-[#e0e0e0]')
          }
          title="QwertySwitcher"
        >
          <span
            className="select-none"
            style={{
              fontFamily: "'Inter', system-ui, sans-serif",
              fontWeight: 900,
              fontSize: 18,
              lineHeight: 1,
              color: isPaused ? '#E8A36B' : isEnabled ? '#4ADE80' : isDark ? '#555' : '#999',
              letterSpacing: '-0.02em',
            }}
          >
            Q
          </span>
          {isEnabled && !isPaused && (
            <div className="absolute -top-0.5 -right-0.5 w-[6px] h-[6px] rounded-full bg-[#4ADE80]" />
          )}
          {isPaused && (
            <div className="absolute -top-0.5 -right-0.5 w-[6px] h-[6px] rounded-full bg-[#E8A36B]" />
          )}
        </button>
      </div>
    </div>
  );
}

function TrayMenuItem({ icon, label, isDark, onClick, accent, danger }: {
  icon: React.ReactNode;
  label: string;
  isDark: boolean;
  onClick: () => void;
  accent?: boolean;
  danger?: boolean;
}) {
  const baseClass = 'w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] cursor-pointer transition-colors';
  const colorClass = isDark
    ? 'text-[#ccc] hover:bg-[#333]'
    : 'text-[#555] hover:bg-[#f5f5f5]';
  const accentClass = accent ? ' text-[#4ADE80]' : '';
  const dangerClass = danger ? ' text-red-400' : '';

  return (
    <button
      onClick={onClick}
      className={baseClass + ' ' + colorClass + accentClass + dangerClass}
    >
      <span className={accent ? 'text-[#4ADE80]' : danger ? 'text-red-400' : ''}>{icon}</span>
      {label}
    </button>
  );
}