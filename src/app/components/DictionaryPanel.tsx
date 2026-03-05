import { useState, useRef, useEffect } from 'react';
import { Send, X, BookOpen, ShieldOff } from 'lucide-react';
import { motion } from 'motion/react';
import { addCustomWord, removeCustomWord } from '../utils/switcherEngine';
import { addExclusion, removeExclusion } from '../utils/learningProfile';

export interface DictionaryWord {
  id: string;
  word: string;
  lang: 'ru' | 'en' | 'unknown';
  addedAt: number;
  source?: 'manual' | 'auto'; // auto = добавлено автоматически при коррекции
}

export interface ExclusionWord {
  id: string;
  word: string;
  lang: 'ru' | 'en' | 'unknown';
  addedAt: number;
  source: 'manual' | 'auto'; // manual = user added, auto = from undo/retype
}

interface DictionaryPanelProps {
  isDark: boolean;
  dictionary: DictionaryWord[];
  exclusions: ExclusionWord[];
  onDictionaryChange: (words: DictionaryWord[]) => void;
  onExclusionsChange: (words: ExclusionWord[]) => void;
}

type TabId = 'add' | 'exclude';

function detectLang(word: string): 'ru' | 'en' | 'unknown' {
  const rusChars = word.split('').filter(ch => /[а-яёА-ЯЁ]/.test(ch)).length;
  const enChars = word.split('').filter(ch => /[a-zA-Z]/.test(ch)).length;
  if (rusChars > enChars) return 'ru';
  if (enChars > 0) return 'en';
  return 'unknown';
}

export function DictionaryPanel({ isDark, dictionary, exclusions, onDictionaryChange, onExclusionsChange }: DictionaryPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>('add');
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeIndex = activeTab === 'add' ? 0 : 1;

  // Auto-scroll to bottom when new words are added
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [dictionary.length, exclusions.length]);

  const handleSubmitDictionary = () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    const newWords = trimmed.split(/[\s,;]+/).filter(w => w.length > 0);
    const addedWords: DictionaryWord[] = [];

    for (const w of newWords) {
      const exists = dictionary.some(existing => existing.word.toLowerCase() === w.toLowerCase());
      if (exists) continue;

      const lang = addCustomWord(w);
      addedWords.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        word: w.toLowerCase(),
        lang,
        addedAt: Date.now(),
      });
    }

    if (addedWords.length > 0) {
      onDictionaryChange([...dictionary, ...addedWords]);
    }

    setInput('');
    inputRef.current?.focus();
  };

  const handleSubmitExclusion = () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    const newWords = trimmed.split(/[\s,;]+/).filter(w => w.length > 0);
    const addedExclusions: ExclusionWord[] = [];

    for (const w of newWords) {
      const lower = w.toLowerCase();
      const exists = exclusions.some(existing => existing.word === lower);
      if (exists) continue;

      addExclusion(lower);
      addedExclusions.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        word: lower,
        lang: detectLang(lower),
        addedAt: Date.now(),
        source: 'manual',
      });
    }

    if (addedExclusions.length > 0) {
      onExclusionsChange([...exclusions, ...addedExclusions]);
    }

    setInput('');
    inputRef.current?.focus();
  };

  const handleSubmit = () => {
    if (activeTab === 'add') {
      handleSubmitDictionary();
    } else {
      handleSubmitExclusion();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleRemoveWord = (wordToRemove: DictionaryWord) => {
    removeCustomWord(wordToRemove.word);
    onDictionaryChange(dictionary.filter(w => w.id !== wordToRemove.id));
  };

  const handleRemoveExclusion = (excToRemove: ExclusionWord) => {
    removeExclusion(excToRemove.word);
    onExclusionsChange(exclusions.filter(w => w.id !== excToRemove.id));
  };

  const langLabel = (lang: 'ru' | 'en' | 'unknown') => {
    if (lang === 'ru') return 'RU';
    if (lang === 'en') return 'EN';
    return '?';
  };

  const langColor = (lang: 'ru' | 'en' | 'unknown') => {
    if (lang === 'ru') return '#4ADE80';
    if (lang === 'en') return '#6BA3E8';
    return isDark ? '#666' : '#bbb';
  };

  const pluralize = (n: number, one: string, few: string, many: string) => {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 19) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  };

  const currentList = activeTab === 'add' ? dictionary : exclusions;

  return (
    <div className="flex flex-col h-full">
      {/* Tab bar */}
      <div className={'relative flex border-b -mx-[16px] ' + (isDark ? 'border-[#3a3b3d]' : 'border-[#eee]')}>
        {/* Animated indicator */}
        <motion.div
          className="absolute bottom-0 h-[2px]"
          style={{ width: '50%', backgroundColor: activeTab === 'add' ? '#4ADE80' : '#E8A36B' }}
          animate={{ left: `${activeIndex * 50}%` }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        />
        <button
          onClick={() => setActiveTab('add')}
          className={'flex-1 flex items-center justify-center gap-1.5 py-3 text-[13px] cursor-pointer transition-colors ' +
            (activeTab === 'add'
              ? 'text-[#4ADE80]'
              : isDark
                ? 'text-[#888] hover:text-[#ccc]'
                : 'text-[#999] hover:text-[#666]')
          }
        >
          <BookOpen size={14} />
          <span>Добавленные</span>
          {dictionary.length > 0 && (
            <span className="text-[10px] opacity-60">({dictionary.length})</span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('exclude')}
          className={'flex-1 flex items-center justify-center gap-1.5 py-3 text-[13px] cursor-pointer transition-colors ' +
            (activeTab === 'exclude'
              ? 'text-[#E8A36B]'
              : isDark
                ? 'text-[#888] hover:text-[#ccc]'
                : 'text-[#999] hover:text-[#666]')
          }
        >
          <ShieldOff size={14} />
          <span>Исключения</span>
          {exclusions.length > 0 && (
            <span className="text-[10px] opacity-60">({exclusions.length})</span>
          )}
        </button>
      </div>

      {/* Word list */}
      <div ref={listRef} className="flex-1 overflow-y-auto py-2">
        {currentList.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 opacity-50">
            {activeTab === 'add' ? (
              <BookOpen size={32} style={{ color: isDark ? '#555' : '#ccc' }} />
            ) : (
              <ShieldOff size={32} style={{ color: isDark ? '#555' : '#ccc' }} />
            )}
            <div className="text-center">
              <div className="text-[13px] mb-1" style={{ color: isDark ? '#666' : '#bbb' }}>
                {activeTab === 'add' ? 'Словарь пуст' : 'Исключений нет'}
              </div>
              <div className="text-[11px]" style={{ color: isDark ? '#555' : '#ccc' }}>
                {activeTab === 'add'
                  ? <>Введите слова, которые приложение<br />должно распознавать</>
                  : <>Введите слова, которые движок<br />НЕ должен исправлять</>
                }
              </div>
              {activeTab === 'exclude' && (
                <div className="text-[10px] mt-2" style={{ color: isDark ? '#444' : '#ddd' }}>
                  Также создаются автоматически при<br />
                  отмене коррекции (2× Ctrl/Cmd)
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {activeTab === 'add' ? (
              dictionary.map((entry) => (
                <WordRow
                  key={entry.id}
                  word={entry.word}
                  lang={entry.lang}
                  langLabel={langLabel(entry.lang)}
                  langColor={langColor(entry.lang)}
                  isDark={isDark}
                  badge={entry.source === 'auto' ? 'auto' : undefined}
                  onRemove={() => handleRemoveWord(entry)}
                />
              ))
            ) : (
              exclusions.map((entry) => (
                <WordRow
                  key={entry.id}
                  word={entry.word}
                  lang={entry.lang}
                  langLabel={langLabel(entry.lang)}
                  langColor={langColor(entry.lang)}
                  isDark={isDark}
                  badge={entry.source === 'auto' ? 'auto' : undefined}
                  onRemove={() => handleRemoveExclusion(entry)}
                />
              ))
            )}
          </div>
        )}
      </div>

      {/* Input area */}
      <div
        className="flex items-center gap-2 p-2 rounded-xl mt-2"
        style={{
          backgroundColor: isDark ? '#1f2022' : '#eaeaea',
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={activeTab === 'add' ? 'Добавить слово...' : 'Исключить слово...'}
          className="flex-1 bg-transparent outline-none text-[13px] px-2"
          style={{
            color: isDark ? '#e0e0e0' : '#323232',
          }}
        />
        <button
          onClick={handleSubmit}
          disabled={!input.trim()}
          className="p-2 rounded-lg cursor-pointer transition-all"
          style={{
            backgroundColor: input.trim()
              ? (activeTab === 'add' ? '#4ADE80' : '#E8A36B')
              : 'transparent',
            color: input.trim() ? '#1a1a1a' : (isDark ? '#555' : '#ccc'),
            opacity: input.trim() ? 1 : 0.5,
          }}
        >
          <Send size={14} />
        </button>
      </div>

      {/* Word count */}
      {currentList.length > 0 && (
        <div
          className="text-center text-[11px] mt-2 pb-1"
          style={{ color: isDark ? '#555' : '#ccc' }}
        >
          {activeTab === 'add'
            ? `${dictionary.length} ${pluralize(dictionary.length, 'слово', 'слова', 'слов')} в пользовательском словаре`
            : `${exclusions.length} ${pluralize(exclusions.length, 'слово', 'слова', 'слов')} в исключениях`
          }
        </div>
      )}
    </div>
  );
}

function WordRow({ word, lang, langLabel, langColor, isDark, badge, onRemove }: {
  word: string;
  lang: 'ru' | 'en' | 'unknown';
  langLabel: string;
  langColor: string;
  isDark: boolean;
  badge?: string;
  onRemove: () => void;
}) {
  return (
    <div
      className="group flex items-center gap-2.5 px-1 py-2 rounded-lg transition-colors"
      style={{ backgroundColor: 'transparent' }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLElement).style.backgroundColor = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)';
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
      }}
    >
      {/* Language badge */}
      <span
        className="inline-flex items-center justify-center rounded text-[10px] shrink-0"
        style={{
          width: 28,
          height: 20,
          backgroundColor: `${langColor}18`,
          color: langColor,
          fontWeight: 600,
        }}
      >
        {langLabel}
      </span>

      {/* Word */}
      <span
        className="flex-1 text-[13px]"
        style={{ color: isDark ? '#e0e0e0' : '#323232' }}
      >
        {word}
      </span>

      {/* Auto badge */}
      {badge === 'auto' && (
        <span
          className="text-[9px] px-1.5 py-0.5 rounded"
          style={{
            backgroundColor: isDark ? 'rgba(232,163,107,0.1)' : 'rgba(232,163,107,0.1)',
            color: '#E8A36B',
          }}
        >
          auto
        </span>
      )}

      {/* Delete button */}
      <button
        onClick={onRemove}
        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded cursor-pointer"
        style={{ color: isDark ? '#666' : '#bbb' }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLElement).style.color = '#e55';
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLElement).style.color = isDark ? '#666' : '#bbb';
        }}
      >
        <X size={12} />
      </button>
    </div>
  );
}