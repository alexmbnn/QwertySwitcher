import svgPaths from "./svg-uavyj6e8mc";

function Group1() {
  return (
    <div className="absolute inset-[0.08%_81.5%_0_0]" data-name="Group">
      <svg className="absolute block inset-0" fill="none" preserveAspectRatio="none" viewBox="0 0 1805.46 1209.01">
        <g id="Group">
          <path d={svgPaths.p2accb480} fill="var(--fill-0, white)" id="Vector" />
        </g>
      </svg>
    </div>
  );
}

function Group() {
  return (
    <div className="absolute contents inset-[0.08%_81.5%_0_0]" data-name="Group">
      <Group1 />
    </div>
  );
}

export default function QwertySwitcherLogoWhite() {
  return (
    <div className="relative size-full" data-name="QwertySwitcher — Logo (White)">
      <Group />
      <p className="absolute font-['Inter:Regular',sans-serif] font-normal inset-[0_0_0_22.32%] leading-[0] not-italic text-[0px] text-[1000px] text-center text-white tracking-[-30px] whitespace-pre-wrap">
        <span className="leading-[normal] tracking-[-40px]">Qwert</span>
        <span className="leading-[normal]">y</span>
        <span className="font-['Inter:Black',sans-serif] font-black leading-[normal]">Switcher</span>
      </p>
    </div>
  );
}