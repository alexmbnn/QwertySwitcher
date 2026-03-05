import { useState } from 'react';
import { Shield, ChevronDown, Lock, Eye, Heart } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PrivacyPolicyProps {
  isDark: boolean;
}

interface SectionProps {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  isDark: boolean;
  defaultOpen?: boolean;
}

function Section({ title, icon, children, isDark, defaultOpen = false }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className="rounded-xl overflow-hidden mb-[10px] transition-colors"
      style={{
        backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
        border: '1px solid ' + (isDark ? '#3a3b3d' : '#eee'),
      }}
    >
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2.5 px-4 py-3 cursor-pointer transition-colors"
        style={{
          color: isDark ? '#e0e0e0' : '#323232',
          backgroundColor: 'transparent',
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLElement).style.backgroundColor = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)';
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
        }}
      >
        <span className="text-[#4ADE80] shrink-0">{icon}</span>
        <span className="flex-1 text-left text-[13px]">{title}</span>
        <ChevronDown
          size={14}
          className="transition-transform duration-200 shrink-0"
          style={{
            color: isDark ? '#666' : '#bbb',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div
              className="px-4 pb-4 pt-1 text-[12px]"
              style={{ color: isDark ? '#aaa' : '#666', lineHeight: 1.7 }}
            >
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function PrivacyPolicy({ isDark }: PrivacyPolicyProps) {
  return (
    <div
      className="flex flex-col pb-4"
      style={{ minHeight: 'calc(600px - 56px)' }}
    >
      {/* Header */}
      <div className="text-center pt-2 pb-4">
        <div
          className="inline-flex items-center justify-center w-[48px] h-[48px] rounded-2xl mb-3"
          style={{
            backgroundColor: isDark ? 'rgba(74,222,128,0.1)' : 'rgba(74,222,128,0.1)',
          }}
        >
          <Shield size={24} className="text-[#4ADE80]" />
        </div>
        <div className="text-[18px] mb-1" style={{ color: isDark ? '#e0e0e0' : '#1a1a1a' }}>
          Политика конфиденциальности
        </div>
        <div className="text-[12px]" style={{ color: isDark ? '#666' : '#bbb' }}>
          Последнее обновление: 3 марта 2026
        </div>
      </div>

      {/* Intro */}
      <div
        className="rounded-xl px-4 py-3 mb-[10px] transition-colors flex items-start gap-2.5"
        style={{
          backgroundColor: isDark ? 'rgba(74,222,128,0.06)' : 'rgba(74,222,128,0.06)',
          border: '1px solid ' + (isDark ? 'rgba(74,222,128,0.12)' : 'rgba(74,222,128,0.15)'),
        }}
      >
        <Lock size={14} className="text-[#4ADE80] shrink-0 mt-0.5" />
        <div className="text-[12px]" style={{ color: isDark ? '#bbb' : '#555', lineHeight: 1.6 }}>
          QwertySwitcher разработан с приоритетом вашей приватности. Приложение работает <strong style={{ color: isDark ? '#e0e0e0' : '#323232' }}>полностью локально</strong> на вашем компьютере и не собирает персональные данные, тексты, пароли или любую информацию, позволяющую идентифицировать пользователя. Никакие данные не передаются на внешние серверы.
        </div>
      </div>

      {/* Sections */}
      <div className="flex-1">
        <Section
          title="Какие данные обрабатываются"
          icon={<Eye size={15} />}
          isDark={isDark}
          defaultOpen={true}
        >
          <p className="mb-2">
            <strong style={{ color: isDark ? '#ddd' : '#444' }}>Перехват клавиатуры.</strong>{' '}
            Для работы автопереключения раскладки приложение использует системный хук клавиатуры. Это необходимо для анализа набираемого текста в реальном времени. При этом:
          </p>
          <ul className="list-none pl-0 mb-3 space-y-1.5">
            {[
              'Текст анализируется только в оперативной паяти и не сохраняется',
              'Никакие ажатия клавиш не записываются в файлы или базы данных',
              'Пароли и данные форм не перехватываются и не хранятся',
              'При обнаружении паролеподобного ввода (CAPTCHA-эвристика) анализ автоматически приостанавливается',
            ].map((text, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[#4ADE80] shrink-0 mt-0.5">•</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>

          <p className="mb-2">
            <strong style={{ color: isDark ? '#ddd' : '#444' }}>Локальное хранение.</strong>{' '}
            На вашем компьютере (в localStorage) сохраняются только:
          </p>
          <ul className="list-none pl-0 space-y-1.5">
            {[
              'Настройки приложения (вкл/выкл, порог уверенности, тема, звук)',
              'Пользовательский словарь и список исключений',
              'Профиль обучения: частотность слов, персональные биграммы (пары слов без текста) и фразовый контекст (5 последних слов сессии)',
              'Статистика исправлений (счётчик, без содержимого текстов)',
            ].map((text, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[#4ADE80] shrink-0 mt-0.5">•</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Безопасность"
          icon={<Lock size={15} />}
          isDark={isDark}
        >
          <ul className="list-none pl-0 space-y-1.5">
            {[
              'Все данные обрабатываются локально на вашем устройстве',
              'Приложение не требует подключения к интернету для работы',
              'Не используются внешние серверы, базы данных или облачные сервисы',
              'Приложение не использует cookie, трекеры или аналитику',
              'Автоматическая пауза при обнаружении чувствитльных окон (менеджеры паролей, онлайн-банки, системные диалоги)',
              'Встроенная детекция слов-триггеров (пароль, password, токен и др.) — ввод после них не анализируется в течение 30 секунд',
              'Защита от вставки (Ctrl+V / Cmd+V) — буфер очищается, движок замораживается на 1 секунду',
              'Исходный код открыт и доступен для проверки',
            ].map((text, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[#4ADE80] shrink-0 mt-0.5">•</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Ваши права"
          icon={<Heart size={15} />}
          isDark={isDark}
        >
          <ul className="list-none pl-0 space-y-1.5 mb-3">
            {[
              'Вы полностью контролируете свои данные, так как они хранятся только на вашем устройстве',
              'Вы можете очистить все локальные данные, удалив содержимое localStorage вашего браузера или папку данных приложения',
              'Вы можете удалить приложение вместе со всеми данными без каких-либо последствий',
              'Приложение не требует регистрации, аккаунтов или передачи личной информации',
            ].map((text, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-[#4ADE80] shrink-0 mt-0.5">•</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <p>
            Поскольку приложение работает полностью локально и не собирает персональные данные, большинство положений ФЗ-152 «О персональных данных» и GDPR к нему неприменимы. Тем не мене, мы следуем принципам минимизации данных и прозрачности.
          </p>
        </Section>
      </div>

      {/* Contact */}
      <div
        className="px-4 py-3 mt-2 text-center"
      >
        <a
          href="mailto:privacy@qwertyswitcher.ru"
          className="inline-flex items-center gap-1.5 no-underline text-[12px]"
          style={{ color: '#4ADE80' }}
          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = '#3CC972'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = '#4ADE80'; }}
        >
          privacy@qwertyswitcher.ru
        </a>
        <div className="text-[11px] mt-2" style={{ color: isDark ? '#555' : '#ccc' }}>
          &copy; 2026 QwertySwitcher &middot; v1.0.0
        </div>
      </div>
    </div>
  );
}