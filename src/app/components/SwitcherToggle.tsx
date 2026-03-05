import { motion } from 'motion/react';

interface SwitcherToggleProps {
  isOn: boolean;
  onToggle: () => void;
  isDark: boolean;
}

export function SwitcherToggle({ isOn, onToggle, isDark }: SwitcherToggleProps) {
  return (
    <button
      onClick={onToggle}
      className="relative w-[320px] h-[160px] rounded-full cursor-pointer focus:outline-none"
      aria-label={isOn ? 'Выключить Qwerty Switcher' : 'Включить Qwerty Switcher'}
    >
      <svg className="block size-full" fill="none" viewBox="0 0 320 160">
        <defs>
          {/* Clip path matching the track pill shape */}
          <clipPath id="track-clip">
            <rect width="320" height="160" rx="80" />
          </clipPath>
        </defs>
        {/* Track background */}
        <motion.rect
          width="320"
          height="160"
          rx="80"
          animate={{
            fill: isOn ? '#4ADE80' : (isDark ? '#3a3b3d' : '#D9D9D9'),
          }}
          transition={{ duration: 0.3 }}
        />
        <rect
          width="319"
          height="159"
          x="0.5"
          y="0.5"
          rx="79.5"
          stroke="black"
          strokeOpacity="0.05"
          fill="none"
        />
        {/* Thumb circle — clipped to track so it can't escape */}
        <g clipPath="url(#track-clip)">
          <motion.circle
            cy="80"
            r="75"
            fill="white"
            initial={{ cx: isOn ? 240 : 80 }}
            animate={{
              cx: isOn ? 240 : 80,
            }}
            transition={{
              type: 'spring',
              stiffness: 500,
              damping: 20,
            }}
          />
          <motion.circle
            cy="80"
            r="74.5"
            fill="none"
            stroke={isOn ? '#4ADE80' : 'black'}
            strokeOpacity="0.2"
            initial={{ cx: isOn ? 240 : 80 }}
            animate={{
              cx: isOn ? 240 : 80,
            }}
            transition={{
              type: 'spring',
              stiffness: 500,
              damping: 20,
            }}
          />
        </g>
      </svg>
    </button>
  );
}