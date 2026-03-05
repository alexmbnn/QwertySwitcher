function Group() {
  return (
    <div className="absolute h-[160px] left-[139px] top-[219px] w-[320px]">
      <svg className="block size-full" fill="none" preserveAspectRatio="none" viewBox="0 0 320 160">
        <g id="Group 1">
          <g id="Rectangle 1">
            <rect fill="var(--fill-0, #4ADE80)" height="160" rx="80" width="320" />
            <rect height="159" rx="79.5" stroke="var(--stroke-0, black)" strokeOpacity="0.05" width="319" x="0.5" y="0.5" />
          </g>
          <g id="Ellipse 1">
            <circle cx="240" cy="80" fill="var(--fill-0, white)" r="77" />
            <circle cx="240" cy="80" r="76.5" stroke="var(--stroke-0, black)" strokeOpacity="0.2" />
          </g>
        </g>
      </svg>
    </div>
  );
}

export default function SwitcherOnDark() {
  return (
    <div className="bg-[#28292b] border border-[rgba(85,85,85,0.2)] border-solid overflow-clip relative rounded-[30px] size-full" data-name="Switcher On (Dark)">
      <div className="absolute flex inset-[calc(4.17%-0.92px)_calc(92.53%+0.85px)_calc(92.53%+0.85px)_calc(4.17%-0.92px)] items-center justify-center">
        <div className="-rotate-45 flex-none size-[14px]">
          <div className="relative size-full" data-name="Vector">
            <div className="absolute inset-[-7.14%]">
              <svg className="block size-full" fill="none" preserveAspectRatio="none" viewBox="0 0 16 16">
                <path d="M1 8H8M8 8H15M8 8V15M8 8V1" id="Vector" stroke="var(--stroke-0, #B7B7B7)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
              </svg>
            </div>
          </div>
        </div>
      </div>
      <p className="-translate-x-1/2 absolute font-['Gotu:Regular',sans-serif] leading-[0] left-[523px] not-italic text-[#b7b7b7] text-[0px] text-[13px] text-center top-[28px]">
        <span className="font-['Gotham_Pro:Regular',sans-serif] leading-[normal]">qwerty</span>
        <span className="font-['Gotham_Pro:Black',sans-serif] leading-[normal]">switcher</span>
      </p>
      <Group />
    </div>
  );
}