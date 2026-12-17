import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { GUNMETAL_PLATE_BG, SILVER_PLATE_BG } from './consoleTokens';
import { InboxMessage } from './inboxMessages';
import {
  CabFootwellBay,
  CabOverheadCanopy,
  LeftConsoleGauges,
} from './InboxCabDetails';

interface InboxConsoleProps {
  messages: InboxMessage[];
  selectedMessageId: string | null;
  onSelectMessage: (id: string) => void;
  onBackToInbox: () => void;
  onBackToMain: () => void;
  isOpen: boolean;
}

interface CupAppearance {
  cupBg: string;
  logoBg: string;
  logoRing: string;
  logoCx: number;
}

function rollRandomCupAppearance(): CupAppearance {
  const cupHue = Math.floor(Math.random() * 360);
  const cupSat = 8 + Math.round(Math.random() * 24);
  const cupLight = 82 + Math.round(Math.random() * 11);

  const logoHue = (cupHue + 60 + Math.floor(Math.random() * 240)) % 360;
  const logoSat = 40 + Math.round(Math.random() * 35);
  const logoLight = 22 + Math.round(Math.random() * 20);

  // Place circular logo across the lower front wall so cup-holder front rim clips bottom portion
  const logoCx = 36 + Math.round(Math.random() * 24);

  return {
    cupBg: `hsl(${cupHue} ${cupSat}% ${cupLight}%)`,
    logoBg: `hsl(${logoHue} ${logoSat}% ${logoLight}%)`,
    logoRing: `hsl(${logoHue} ${Math.max(25, logoSat - 10)}% ${Math.min(55, logoLight + 14)}%)`,
    logoCx,
  };
}

const MiniSlotScrew: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    className={`w-[7px] h-[7px] rounded-full border border-black/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] flex items-center justify-center ${className}`}
    style={{ background: 'linear-gradient(145deg, #9ca3af 0%, #525965 65%, #373c46 100%)' }}
  >
    <span className="w-[4.5px] h-[1px] bg-zinc-950/85 rotate-[-28deg] block" />
  </span>
);

interface FresnelLampProps {
  dome: string;
  collar: string;
  glow: string;
  blink?: boolean;
}

const FresnelLamp: React.FC<FresnelLampProps> = ({ dome, collar, glow, blink = false }) => (
  <div className="w-4 h-4 rounded-full p-[2px] bg-[#0b0e13] border border-zinc-600/60 shadow-[inset_0_2px_3px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.12)] flex items-center justify-center">
    <div
      className={`relative w-full h-full rounded-full border overflow-hidden ${
        blink ? 'animate-slow-blink' : ''
      }`}
      style={{
        borderColor: collar,
        background: dome,
        boxShadow: `inset 0 -2px 3px rgba(0,0,0,0.55), 0 0 4px ${glow}`,
      }}
    >
      {/* Cross-hatched Fresnel lens ribs & crisp glass pinpoint specular */}
      <span
        aria-hidden="true"
        className="absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.45) 0px, rgba(0,0,0,0.45) 1px, transparent 1px, transparent 2.5px)',
        }}
      />
      <span
        aria-hidden="true"
        className="absolute top-[1.5px] left-[2px] w-[3.5px] h-[2px] rounded-full bg-white/75 rotate-[-25deg]"
      />
    </div>
  </div>
);

interface IndustrialKeyCapProps {
  capBg: string;
  borderTop: string;
  borderBottom: string;
  sheenOpacity?: string;
}

const IndustrialKeyCap: React.FC<IndustrialKeyCapProps> = ({
  capBg,
  borderTop,
  borderBottom,
  sheenOpacity = 'opacity-25',
}) => (
  <div className="p-[2px] rounded-[5px] bg-[#080b0f] border border-zinc-700/45 shadow-[inset_0_2px_3px_rgba(0,0,0,0.95)]">
    <div
      className="relative w-[22px] h-[16px] sm:w-[25px] sm:h-[18px] rounded-[3px] border border-b-[2.5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] overflow-hidden"
      style={{
        background: capBg,
        borderColor: borderTop,
        borderBottomColor: borderBottom,
      }}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0.5 top-0.5 h-[3px] rounded-t-sm bg-gradient-to-b from-white to-transparent ${sheenOpacity}`}
      />
    </div>
  </div>
);

export const InboxConsole: React.FC<InboxConsoleProps> = ({
  messages,
  selectedMessageId,
  onSelectMessage,
  onBackToInbox,
  onBackToMain,
  isOpen,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);
  const [cupLook, setCupLook] = useState<CupAppearance>(() => rollRandomCupAppearance());
  const [scrollThumb, setScrollThumb] = useState<{ topPct: number; heightPct: number; visible: boolean }>({
    topPct: 0,
    heightPct: 100,
    visible: false,
  });

  const unreadCount = messages.filter((m) => !m.read).length;
  const selectedMessage = selectedMessageId
    ? messages.find((m) => m.id === selectedMessageId) ?? null
    : null;

  useEffect(() => {
    const el = rootRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (el) {
      el.inert = !isOpen;
    }
    if (isOpen && !wasOpenRef.current) {
      setCupLook(rollRandomCupAppearance());
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  const updateScrollIndicator = useCallback(() => {
    const el = scrollBodyRef.current;
    if (!el) {
      setScrollThumb({ topPct: 0, heightPct: 100, visible: false });
      return;
    }
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 2) {
      setScrollThumb({ topPct: 0, heightPct: 100, visible: false });
      return;
    }
    const heightPct = Math.max(14, (clientHeight / scrollHeight) * 100);
    const maxTopPct = 100 - heightPct;
    const progress = scrollTop / Math.max(1, scrollHeight - clientHeight);
    setScrollThumb({
      topPct: Math.min(maxTopPct, Math.max(0, progress * maxTopPct)),
      heightPct,
      visible: true,
    });
  }, []);

  useEffect(() => {
    if (!selectedMessage) return;
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    const raf = requestAnimationFrame(updateScrollIndicator);
    const el = scrollBodyRef.current;
    const ro = el ? new ResizeObserver(updateScrollIndicator) : null;
    if (el && ro) ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [selectedMessage, updateScrollIndicator]);

  return (
    <div
      ref={rootRef}
      aria-hidden={!isOpen}
      className={`fixed inset-0 z-20 overflow-hidden select-none transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:duration-200 ${
        isOpen
          ? 'translate-x-0 translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-x-full -translate-y-[5%] opacity-100 motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:opacity-0 pointer-events-none'
      }`}
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        background: '#0a0e15',
      }}
    >
      {/* ==================== LAYER 1: UNOBSTRUCTED CAB WINDOWS & LIT TUNNEL EXTERIOR ==================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[33%] sm:h-[36%] md:h-[38%] flex flex-col bg-[#10161f]"
      >
        {/* Upper Cab Steel Header Lintel (Mobile) / Sculpted Roof Canopy & Sun Visor (Tablet/PC) */}
        <div className="h-3 sm:h-4 md:hidden w-full bg-[#131922] border-b border-zinc-700/75 shadow-[0_2px_8px_rgba(0,0,0,0.85)] shrink-0" />
        <CabOverheadCanopy />

        {/* Single Continuous Tunnel Exterior Behind Foreground Cab Corner A-Pillar & Window Gaskets */}
        <div className="relative flex-1 min-h-0 overflow-hidden bg-[#131b26]">
          <svg
            viewBox="0 0 1040 260"
            preserveAspectRatio="xMidYMax slice"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id="mcTunnelVault" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#324154" />
                <stop offset="58%" stopColor="#526782" />
                <stop offset="100%" stopColor="#2b384a" />
              </linearGradient>
              <linearGradient id="mcTunnelSideConcrete" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3d4e63" />
                <stop offset="65%" stopColor="#516680" />
                <stop offset="100%" stopColor="#354457" />
              </linearGradient>
              <linearGradient id="mcTunnelBrickLeft" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#82574c" />
                <stop offset="75%" stopColor="#6b463d" />
                <stop offset="100%" stopColor="#422b25" />
              </linearGradient>
              <linearGradient id="mcTunnelBrickRight" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#422b25" />
                <stop offset="25%" stopColor="#6b463d" />
                <stop offset="75%" stopColor="#82574c" />
                <stop offset="100%" stopColor="#5c3c34" />
              </linearGradient>
              <linearGradient id="mcTunnelBallast" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1e2733" />
                <stop offset="50%" stopColor="#2c3747" />
                <stop offset="100%" stopColor="#364253" />
              </linearGradient>
              <linearGradient id="mcTunnelSteelRib" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#253954" />
                <stop offset="50%" stopColor="#486a96" />
                <stop offset="100%" stopColor="#203147" />
              </linearGradient>
              <radialGradient id="mcCeilingWorkLamp1" cx="50%" cy="22%" r="48%">
                <stop offset="0%" stopColor="#fff7dc" stopOpacity="0.95" />
                <stop offset="18%" stopColor="#fde68a" stopOpacity="0.46" />
                <stop offset="58%" stopColor="#93c5fd" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#1e293b" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="mcCeilingWorkLamp2" cx="50%" cy="38%" r="36%">
                <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.82" />
                <stop offset="25%" stopColor="#fcd34d" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="mcBulkheadGlowRight" cx="62%" cy="32%" r="24%">
                <stop offset="0%" stopColor="#fffbeb" stopOpacity="0.9" />
                <stop offset="28%" stopColor="#fde68a" stopOpacity="0.4" />
                <stop offset="70%" stopColor="#94a3b8" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="mcWindowGlassGlint" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0.07" />
                <stop offset="45%" stopColor="#cbd5e1" stopOpacity="0.02" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.05" />
              </linearGradient>
            </defs>

            {/* Distant Tunnel Bore Vanishing Darkness */}
            <rect x="0" y="0" width="1040" height="260" fill="#131b26" />

            {/* Overhead Poured Concrete Tunnel Vault Arch */}
            <polygon points="0,0 1040,0 1040,181 485,118 415,118 0,181" fill="url(#mcTunnelVault)" />
            <path d="M180,0 Q450,115 720,0" fill="none" stroke="#24303f" strokeWidth="3.5" opacity="0.75" />
            <path d="M295,0 Q450,104 605,0" fill="none" stroke="#222d3b" strokeWidth="3" opacity="0.7" />

            {/* Continuous Left Concrete Side Wall + Conduit */}
            <polygon points="0,0 269,0 415,92 415,118 0,181" fill="url(#mcTunnelSideConcrete)" />
            <line x1="269" y1="0" x2="415" y2="92" stroke="#233040" strokeWidth="2.5" />
            <line x1="118" y1="0" x2="415" y2="102" stroke="#253344" strokeWidth="2" opacity="0.8" />
            <line x1="0" y1="63" x2="415" y2="111" stroke="#7d90a8" strokeWidth="3.2" opacity="0.7" />
            <line x1="0" y1="66" x2="415" y2="113" stroke="#1b2430" strokeWidth="1.5" />

            {/* Continuous Left Soot-Brick Wainscot Wall */}
            <polygon points="0,181 415,118 415,136 0,260" fill="url(#mcTunnelBrickLeft)" />
            <line x1="0" y1="181" x2="415" y2="118" stroke="#231613" strokeWidth="3.5" />
            <line x1="40" y1="260" x2="415" y2="124" stroke="#2d1c18" strokeWidth="2.2" />
            <line x1="175" y1="260" x2="415" y2="130" stroke="#2d1c18" strokeWidth="2.2" />
            {/* Left Brick Vertical Mortar Joints */}
            <line x1="348" y1="128" x2="348" y2="148" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="382" y1="123" x2="382" y2="136" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="364" y1="142" x2="364" y2="162" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="322" y1="132" x2="322" y2="157" stroke="#2d1c18" strokeWidth="1.8" />

            {/* Continuous Right Concrete Side Wall + Conduit (Unbroken Behind A-Pillar Across Side Window) */}
            <polygon points="485,92 631,0 1040,0 1040,181 485,118" fill="url(#mcTunnelSideConcrete)" />
            <line x1="485" y1="92" x2="631" y2="0" stroke="#233040" strokeWidth="2.5" />
            <line x1="485" y1="102" x2="782" y2="0" stroke="#253344" strokeWidth="2" opacity="0.8" />
            <line x1="485" y1="111" x2="1040" y2="63" stroke="#7d90a8" strokeWidth="3.2" opacity="0.7" />
            <line x1="485" y1="113" x2="1040" y2="66" stroke="#1b2430" strokeWidth="1.5" />

            {/* Continuous Right Soot-Brick Wainscot Wall (Unbroken Behind A-Pillar Across Side Window) */}
            <polygon points="485,118 1040,181 1040,260 684,260 485,136" fill="url(#mcTunnelBrickRight)" />
            <line x1="485" y1="118" x2="1040" y2="181" stroke="#231613" strokeWidth="3.5" />
            <line x1="485" y1="124" x2="960" y2="260" stroke="#2d1c18" strokeWidth="2.2" />
            <line x1="485" y1="130" x2="800" y2="260" stroke="#2d1c18" strokeWidth="2.2" />
            {/* Right Brick Vertical Mortar Joints (Front & Side Window Courses) */}
            <line x1="514" y1="121" x2="514" y2="132" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="546" y1="125" x2="546" y2="142" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="530" y1="137" x2="530" y2="157" stroke="#2d1c18" strokeWidth="1.8" />
            <line x1="596" y1="131" x2="596" y2="156" stroke="#2d1c18" strokeWidth="2" />
            <line x1="658" y1="138" x2="658" y2="173" stroke="#2d1c18" strokeWidth="2" />
            <line x1="728" y1="146" x2="728" y2="194" stroke="#2d1c18" strokeWidth="2" />
            <line x1="624" y1="164" x2="624" y2="196" stroke="#2d1c18" strokeWidth="2" />
            <line x1="686" y1="181" x2="686" y2="222" stroke="#2d1c18" strokeWidth="2" />
            <line x1="652" y1="205" x2="652" y2="242" stroke="#2d1c18" strokeWidth="2" />

            {/* Slim Vertical Blue-Steel Tunnel Ribs Along Both Walls */}
            <rect x="364" y="0" width="11" height="145" fill="url(#mcTunnelSteelRib)" opacity="0.88" />
            <rect x="525" y="0" width="11" height="162" fill="url(#mcTunnelSteelRib)" opacity="0.88" />
            <rect x="614" y="0" width="16" height="260" fill="url(#mcTunnelSteelRib)" opacity="0.9" />
            <line x1="630" y1="0" x2="630" y2="260" stroke="#769fd1" strokeWidth="1.5" opacity="0.6" />
            <rect x="810" y="0" width="18" height="260" fill="url(#mcTunnelSteelRib)" opacity="0.9" />

            {/* Bright Overhead Tunnel Work-Light Fixtures & Light Cones */}
            <ellipse cx="450" cy="64" rx="145" ry="74" fill="url(#mcCeilingWorkLamp1)" />
            <ellipse cx="450" cy="96" rx="95" ry="52" fill="url(#mcCeilingWorkLamp2)" />
            <rect x="428" y="16" width="44" height="10" rx="4" fill="#334155" stroke="#1e293b" strokeWidth="1.5" />
            <rect x="433" y="19" width="34" height="5" rx="2" fill="#fef9c3" />
            <rect x="438" y="64" width="24" height="6" rx="2.5" fill="#475569" />
            <rect x="441" y="66" width="18" height="3" rx="1" fill="#fef3c7" />

            {/* Caged Side-Wall Bulkhead Tunnel Work Light & Bright Illumination */}
            <rect x="480" y="0" width="560" height="260" fill="url(#mcBulkheadGlowRight)" />
            <ellipse cx="654" cy="78" rx="15" ry="9" fill="#334155" stroke="#0f172a" strokeWidth="2" />
            <ellipse cx="654" cy="78" rx="10" ry="5.2" fill="#fef9c3" />
            <line x1="644" y1="78" x2="664" y2="78" stroke="#475569" strokeWidth="1.1" />
            <line x1="654" y1="72.5" x2="654" y2="83.5" stroke="#475569" strokeWidth="1.1" />

            {/* Unobstructed Ballasted Trackbed + Timber Crossties + Steel Running Rails + 3rd Rail */}
            <polygon points="215,260 415,136 485,136 684,260" fill="url(#mcTunnelBallast)" />

            {/* Timber Crossties receding to tunnel mouth */}
            <polygon points="392,149 508,149 514,154 386,154" fill="#4d3d34" />
            <polygon points="370,162 530,162 538,169 362,169" fill="#57453b" />
            <polygon points="342,180 558,180 570,189 330,189" fill="#5e4b40" />
            <polygon points="306,204 594,204 610,216 290,216" fill="#634f43" />
            <polygon points="262,236 638,236 658,252 242,252" fill="#685347" />

            {/* Left Steel Running Rail + Bright Work-Light Specular Crown */}
            <polygon points="292,260 421,137 427,137 318,260" fill="#5b6f87" />
            <polygon points="301,260 423,137 426,137 310,260" fill="#d3e1f0" />

            {/* Right Steel Running Rail + Bright Work-Light Specular Crown */}
            <polygon points="582,260 473,137 479,137 608,260" fill="#5b6f87" />
            <polygon points="591,260 475,137 478,137 599,260" fill="#d3e1f0" />

            {/* Dusty-Ochre 3rd-Rail Safety Protection Board on Track Right */}
            <polygon points="642,260 490,137 497,137 664,260" fill="#a88c3e" />
            <polygon points="645,260 491,137 494,137 652,260" fill="#d6b85c" opacity="0.75" />

            {/* Subtle Glass Sheen */}
            <rect x="0" y="0" width="1040" height="260" fill="url(#mcWindowGlassGlint)" />
          </svg>

          {/* Foreground Cab Window Gaskets & Corner A-Pillar ("CAB FRAME") Overlaid Over Continuous Scene */}
          <div className="pointer-events-none absolute inset-0 flex items-stretch md:p-1 md:gap-0.5">
            {/* Front Windshield Gasket */}
            <div className="w-[62%] shrink-0 border-2 border-[#0b0f16]/90 md:rounded-[10px] shadow-[inset_0_0_12px_rgba(0,0,0,0.65)]" />

            {/* Corner Cab Frame A-Pillar ("CAB FRAME") */}
            <div
              className="relative z-10 w-[20px] sm:w-[28px] md:w-[34px] shrink-0 bg-[#151c26] border-x-[2px] border-[#070a0f] md:rounded-sm shadow-[0_0_18px_rgba(0,0,0,0.85),inset_2px_0_4px_rgba(255,255,255,0.1),inset_-2px_0_5px_rgba(0,0,0,0.8)] flex flex-col items-center justify-around py-4"
              style={{
                background: 'linear-gradient(90deg, #10151d 0%, #242e3d 32%, #19202b 75%, #0c1016 100%)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-700/75 border border-black/80" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-700/75 border border-black/80" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-700/75 border border-black/80" />
            </div>

            {/* Side Cab Window Gasket */}
            <div className="flex-1 min-w-0 border-2 border-[#0b0f16]/90 md:rounded-[10px] shadow-[inset_0_0_12px_rgba(0,0,0,0.65)]" />
          </div>
        </div>

        {/* Continuous Molded Steel/Rubber Window Sill / Cowl Lip */}
        <div
          className="h-3.5 sm:h-4 md:h-5 w-full shrink-0 border-t border-slate-500/35 border-b border-black/90 shadow-[0_6px_14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.16)]"
          style={{
            background: 'linear-gradient(180deg, #27313f 0%, #171d27 65%, #0f131a 100%)',
          }}
        />
      </div>

      {/* ==================== LAYER 2: MULTI-PLANE CAB COUNTER & SLOPED MAIN CONSOLE FLANK ==================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[67%] sm:h-[64%] md:h-[62%] overflow-hidden"
        style={{
          backgroundImage:
            'repeating-linear-gradient(180deg, rgba(255,255,255,0.012) 0px, rgba(255,255,255,0.012) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 4px), linear-gradient(172deg, #1b222d 0%, #121720 46%, #090c11 100%)',
          boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.08)',
        }}
      >
        {/* Subtle Corner Counter Step Shelf Below Window Sill (No Stray Converging Lines) */}
        <div
          className="absolute inset-x-0 top-0 h-[56%] sm:h-[62%] md:h-[58%] border-b border-black/80 shadow-[0_12px_28px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.06)]"
          style={{
            background: 'linear-gradient(180deg, #1c2430 0%, #141a24 72%, #0e131b 100%)',
          }}
        />

        {/* Recessed Under-Dash Footwell Bay, Floorboard Mat & Pedals (Tablet/PC) */}
        <CabFootwellBay />

        {/* Sloped Front Operator Desk & Angled Right Flank of the Main Console (Left Wing) */}
        <div
          className="absolute left-[-14px] sm:left-[-8px] md:left-[-26px] lg:left-[-18px] top-[4%] bottom-[16%] md:top-[3%] md:bottom-[10%] w-[56px] sm:w-[92px] md:w-[172px] lg:w-[218px] xl:w-[248px]"
          style={{
            transform: 'perspective(620px) rotateX(19deg) rotateY(30deg) rotateZ(-4deg)',
            transformOrigin: 'left center',
          }}
        >
          {/* Sloped Desk Counter Slab Beneath Main Console */}
          <div
            className="absolute -inset-x-2 -bottom-4 top-2 rounded-r-2xl border-r border-t border-slate-600/35 shadow-[12px_18px_32px_rgba(0,0,0,0.92)]"
            style={{
              background: 'linear-gradient(160deg, #252e3c 0%, #141a23 68%, #0b0e14 100%)',
            }}
          />
          {/* Angled Right Edge of Main Console Resting on the Sloped Desk */}
          <div className="relative h-full w-full rounded-r-2xl p-[4px] bg-[#12161d] border border-zinc-700/60 shadow-[10px_14px_26px_rgba(0,0,0,0.92)]">
            <div
              className="relative h-full w-full rounded-r-[11px] border-y border-r border-zinc-300/65 flex flex-col justify-between p-2 md:p-2.5"
              style={{ backgroundImage: SILVER_PLATE_BG }}
            >
              {/* Tiny Corner Slotted Screw */}
              <div className="flex justify-end">
                <MiniSlotScrew />
              </div>
              {/* Gunmetal Instrument Recess (Empty Edge on Mobile / PSI & Voltmeter Dials on PC/Tablet) */}
              <div
                className="h-[46%] md:h-[82%] w-full rounded-r-md border border-black/80 shadow-inner overflow-hidden"
                style={{ backgroundImage: GUNMETAL_PLATE_BG }}
              >
                <LeftConsoleGauges />
              </div>
              <div className="flex justify-end">
                <MiniSlotScrew />
              </div>
            </div>
          </div>
        </div>

        {/* Right Side-Sill Shelf Surface Backing the Cup Holder & Angled Switch Panel */}
        <div
          className="absolute right-0 bottom-0 h-[126px] sm:h-[136px] md:h-[52%] lg:h-[50%] w-[78%] sm:w-[68%] md:w-[44%] lg:w-[42%] rounded-tl-2xl md:rounded-tl-[28px] border-t border-l border-slate-600/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),-10px_-4px_24px_rgba(0,0,0,0.55)]"
          style={{
            background: 'linear-gradient(162deg, #1d2531 0%, #131822 58%, #0b0e14 100%)',
          }}
        />
      </div>

      {/* ==================== LAYER 3: INTERACTIVE WORKSTATION & RIGHT SIDE-SILL LEDGE ==================== */}
      <div className="relative z-10 h-full w-full flex flex-col justify-between pl-10 pr-2.5 pt-[31%] pb-2 sm:pl-16 sm:pr-6 sm:pt-[32%] sm:pb-4 max-w-6xl mx-auto md:max-w-none md:mx-0 md:absolute md:inset-x-0 md:top-[38%] md:bottom-0 md:h-auto md:pt-4 lg:pt-5 md:pb-2 lg:pb-3 md:pl-0 md:pr-4 lg:pr-7 md:grid md:grid-cols-[minmax(124px,16%)_minmax(310px,1fr)_auto] lg:grid-cols-[minmax(190px,20%)_minmax(420px,1fr)_auto] xl:grid-cols-[minmax(235px,21%)_minmax(480px,1fr)_auto] md:items-end md:gap-4 lg:gap-6">
        {/* Column 1 Spacer (Tablet/PC): Keeps Center Console Clear of Left-Wing Dashboard Gauges */}
        <div aria-hidden="true" className="hidden md:block" />

        {/* ---------- SECONDARY CONSOLE (TILTED TOWARD OPERATOR ON CORNER PEDESTAL) ---------- */}
        <div className="w-full max-w-[330px] sm:max-w-[380px] md:max-w-[490px] lg:max-w-[540px] mx-auto md:mx-0 md:justify-self-center flex-1 min-h-0 md:h-full flex flex-col items-center justify-center md:justify-end">
          {/* Slight Tilt Toward Operator: Gentle Forward Pitch & Inward Corner Yaw */}
          <div
            className="relative w-full h-full max-h-[372px] sm:max-h-[430px] md:max-h-[440px] lg:max-h-[490px] rounded-2xl p-[5px] sm:p-[6px] bg-[#12161c] shadow-[0_24px_54px_rgba(0,0,0,0.95),0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.14)]"
            style={{
              transform: 'perspective(950px) rotateX(5.5deg) rotateY(-4deg)',
              transformOrigin: 'center bottom',
            }}
          >
            <div
              className="relative w-full h-full rounded-[12px] border border-zinc-300/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.68),inset_0_-2px_0_rgba(0,0,0,0.45)] flex flex-col items-center justify-between pt-3 pb-2.5 px-3.5 sm:pt-4 sm:pb-3.5 sm:px-5"
              style={{ backgroundImage: SILVER_PLATE_BG }}
            >
              {/* Warm Off-White LCD (~80% of frame) with Slight Bezel Bevel */}
              <div
                className="relative w-[92%] sm:w-[88%] flex-1 min-h-0 rounded-xl p-[3px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.65),0_1px_0_rgba(255,255,255,0.55)]"
                style={{
                  background: 'linear-gradient(145deg, #5c6573 0%, #8f98a6 50%, #4b535f 100%)',
                }}
              >
                <div className="relative w-full h-full rounded-[9px] border-2 border-zinc-900 bg-[#f4f1ea] text-zinc-950 p-3 sm:p-4.5 shadow-[inset_0_3px_10px_rgba(0,0,0,0.28)] flex flex-col overflow-hidden">
                  {!selectedMessage ? (
                    /* ---------- INBOX LIST VIEW ---------- */
                    <div className="flex flex-col h-full">
                      <div className="pb-2 border-b-2 border-zinc-900 mb-2.5">
                        <h2 className="font-mono text-xs sm:text-sm font-extrabold tracking-wider uppercase text-zinc-950">
                          INBOX ({unreadCount} UNREAD)
                        </h2>
                      </div>

                      <div className="space-y-1.5 overflow-y-auto flex-1">
                        {messages.map((msg) => (
                          <button
                            key={msg.id}
                            type="button"
                            onClick={() => onSelectMessage(msg.id)}
                            className="w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-md bg-zinc-900 text-[#f4f1ea] hover:bg-zinc-800 active:translate-y-[0.5px] cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 font-mono text-xs sm:text-sm"
                          >
                            <span
                              aria-hidden="true"
                              className="w-2.5 text-center font-bold leading-none"
                            >
                              {!msg.read ? '•' : ''}
                            </span>
                            <span className="font-bold tracking-wide truncate">{msg.subject}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    /* ---------- LETTER DETAIL VIEW ---------- */
                    <div className="relative flex flex-col h-full min-h-0">
                      {/* Header Row: Top-left black back arrow + Official Communication */}
                      <div className="pb-2 border-b border-zinc-300 mb-2 flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={onBackToInbox}
                          aria-label="Back to inbox"
                          title="Back to inbox"
                          className="w-7 h-7 rounded-md bg-zinc-900 hover:bg-black text-zinc-100 border border-zinc-950 shadow-sm flex items-center justify-center transition cursor-pointer shrink-0 active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <span className="font-sans font-bold text-[11px] sm:text-xs uppercase tracking-wider text-zinc-800 truncate">
                          Official Communication
                        </span>
                      </div>

                      {/* Scrollable Serif Letter Body + Thin Custom Scroll Indicator */}
                      <div className="relative flex-1 min-h-0 flex">
                        <div
                          ref={scrollBodyRef}
                          onScroll={updateScrollIndicator}
                          className="flex-1 overflow-y-auto pr-3 space-y-3.5 text-zinc-950 select-text"
                          style={{
                            fontFamily: 'Georgia, Cambria, "Times New Roman", Times, serif',
                            fontSize: '16.5px',
                            lineHeight: '1.55',
                          }}
                        >
                          <div className="font-sans font-extrabold text-[17px] text-zinc-950">
                            {selectedMessage.subject}
                          </div>

                          <div className="font-sans font-bold text-sm text-zinc-900">
                            {selectedMessage.salutation}
                          </div>

                          {selectedMessage.paragraphs.map((para, idx) => (
                            <p key={idx}>{para}</p>
                          ))}

                          <div className="pt-1 pb-2 font-sans font-bold text-sm space-y-0.5 text-zinc-950">
                            {selectedMessage.signOffLines.map((line, idx) => (
                              <div key={idx}>{line}</div>
                            ))}
                          </div>
                        </div>

                        {/* Thin Scroll Indicator Track */}
                        {scrollThumb.visible && (
                          <div
                            aria-hidden="true"
                            className="w-[3px] shrink-0 rounded-full bg-zinc-300/80 relative my-0.5 overflow-hidden"
                          >
                            <div
                              className="absolute inset-x-0 rounded-full bg-zinc-700/80"
                              style={{
                                top: `${scrollThumb.topPct}%`,
                                height: `${scrollThumb.heightPct}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Silver Frame Bottom Area: Icon-only Teal Rubber Left Arrow + Centered Plain Navy MC Monogram */}
              <div className="relative w-full pt-2 sm:pt-2.5 min-h-[38px] flex items-center justify-center shrink-0">
                <button
                  type="button"
                  onClick={onBackToMain}
                  aria-label="Back to main console"
                  title="Back to main console"
                  className="absolute left-3 sm:left-5 min-h-[34px] min-w-[46px] px-3 rounded-lg border border-[#3d8b91]/50 border-b-[3px] border-b-[#12373b] flex items-center justify-center shadow-[0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] active:translate-y-[1.5px] active:border-b-[1.5px] cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                  style={{
                    background:
                      'linear-gradient(180deg, var(--mc-teal-key-top) 0%, var(--mc-teal-key-bottom) 100%)',
                    color: 'var(--mc-teal-legend-dim)',
                  }}
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={2.6} />
                </button>

                {/* Plain Navy MC Monogram Directly on the Silver Frame — No Stroke */}
                <span
                  className="font-display font-black tracking-tight text-sm sm:text-base leading-none select-none"
                  style={{ color: 'var(--mc-title-navy)' }}
                >
                  MC
                </span>
              </div>
            </div>
          </div>

          {/* Molded Dash Pedestal Neck & Base Flange Anchoring Console Solidly Onto Counter/Footwell */}
          <div
            aria-hidden="true"
            className="w-[56%] md:w-[44%] h-2.5 sm:h-3 md:h-7 lg:h-9 shrink-0 rounded-b-lg md:rounded-b-none bg-[#0d1118] border-x border-b md:border-b-0 border-zinc-700/45 shadow-[0_8px_16px_rgba(0,0,0,0.9)]"
          />
          <div
            aria-hidden="true"
            className="hidden md:block w-[60%] h-2.5 shrink-0 rounded-b-lg bg-[#090c11] border-x border-b border-zinc-700/45 shadow-[0_8px_18px_rgba(0,0,0,0.95)]"
          />
        </div>

        {/* ---------- RIGHT SIDE-SILL LEDGE: SUNK-IN COFFEE CUP NEXT TO ANGLED DARK METAL PANEL ---------- */}
        <div
          aria-hidden="true"
          className="shrink-0 self-end mt-1 md:mt-0 flex items-end justify-end gap-3 sm:gap-4 lg:gap-5 md:pb-3 lg:pb-4 pr-0.5 sm:pr-1 md:pr-1 lg:pr-2 md:scale-95 lg:scale-100 md:origin-bottom-right"
        >
          {/* Sunk-In Cup Holder Next to the Side-Sill Button Array */}
          <div className="relative w-[76px] h-[66px] sm:w-[86px] sm:h-[74px] md:w-[94px] md:h-[80px] lg:w-[108px] lg:h-[92px] flex items-center justify-center">
            <svg viewBox="0 0 96 86" className="w-full h-full overflow-visible">
              <defs>
                {/* Cylindrical cup lighting overlay */}
                <linearGradient id="mcCupShade" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#000000" stopOpacity="0.24" />
                  <stop offset="30%" stopColor="#ffffff" stopOpacity="0.28" />
                  <stop offset="68%" stopColor="#000000" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.34" />
                </linearGradient>
                {/* Vertical ambient occlusion sinking into cup-holder well */}
                <linearGradient id="mcCupWellAO" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#000000" stopOpacity="0.08" />
                  <stop offset="55%" stopColor="#000000" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.52" />
                </linearGradient>
                {/* Convex stepped plastic sip-lid shading */}
                <linearGradient id="mcLidPlateau" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#faf9f6" />
                  <stop offset="55%" stopColor="#e5e1d8" />
                  <stop offset="100%" stopColor="#c4bfb4" />
                </linearGradient>
                {/* Clip mask matching the cup-holder opening so cup bottom + lower logo sink inside the well */}
                <clipPath id="mcCupHolderMask">
                  <path d="M11,0 H85 V59 A37,16 0 0,1 11,59 Z" />
                </clipPath>
              </defs>

              {/* Outer dark metallic bezel ring of cup holder */}
              <ellipse cx="48" cy="59" rx="40" ry="18" fill="#1b222c" stroke="#364152" strokeWidth="1.5" />
              {/* Deep dark recessed cylinder interior */}
              <ellipse cx="48" cy="59" rx="37" ry="16" fill="#05070b" />

              {/* Cup Body + Circular Logo clipped behind front edge of cup-holder well */}
              <g clipPath="url(#mcCupHolderMask)">
                {/* Tapered paper cup wall */}
                <polygon points="21,23 75,23 68,78 28,78" fill={cupLook.cupBg} />
                {/* Partially hidden circular cafe emblem on lower cup front */}
                <ellipse
                  cx={cupLook.logoCx}
                  cy="54"
                  rx="11"
                  ry="10.5"
                  fill={cupLook.logoBg}
                  stroke={cupLook.logoRing}
                  strokeWidth="1.5"
                  opacity="0.92"
                />
                {/* Inner minimal concentric mark inside logo */}
                <ellipse
                  cx={cupLook.logoCx}
                  cy="54"
                  rx="5.5"
                  ry="5"
                  fill="none"
                  stroke={cupLook.cupBg}
                  strokeWidth="1.2"
                  opacity="0.7"
                />
                {/* Cylindrical light & shadow shading + well occlusion */}
                <polygon points="21,23 75,23 68,78 28,78" fill="url(#mcCupShade)" />
                <polygon points="21,23 75,23 68,78 28,78" fill="url(#mcCupWellAO)" />
              </g>

              {/* Front bevel lip highlight of the cup holder rim */}
              <path
                d="M11,59 A37,16 0 0,0 85,59"
                fill="none"
                stroke="#2c3645"
                strokeWidth="2.2"
              />

              {/* Stepped Convex Disposable Plastic Sip Lid */}
              {/* Outer snap-on skirt & rim collar */}
              <ellipse cx="48" cy="24" rx="29" ry="11.5" fill="#cbc6ba" stroke="#181c22" strokeWidth="1.2" />
              <ellipse cx="48" cy="22" rx="29" ry="11" fill="#ece8df" stroke="#a6a094" strokeWidth="0.9" />
              {/* Raised lid ridge wall */}
              <ellipse cx="48" cy="18.5" rx="24.5" ry="9" fill="#d8d3c8" stroke="#b5afa3" strokeWidth="0.8" />
              {/* Elevated top deck (convex plateau, NOT concave) */}
              <ellipse cx="48" cy="16.8" rx="23.5" ry="8.3" fill="url(#mcLidPlateau)" stroke="#f8f7f3" strokeWidth="0.7" />
              {/* Subtle raised sip mouthpiece bump near front edge */}
              <path
                d="M41,23.2 Q48,25.6 55,23.2 L53.5,20.2 Q48,21.4 42.5,20.2 Z"
                fill="#f5f3ed"
                stroke="#bfb9ad"
                strokeWidth="0.7"
              />
              {/* Small sip opening right at the front rim */}
              <ellipse cx="48" cy="22.4" rx="3.4" ry="1.1" fill="#23201d" />
              {/* Tiny pinhole steam vent near rear-center */}
              <circle cx="48" cy="13.2" r="0.9" fill="#4b4742" opacity="0.8" />
            </svg>
          </div>

          {/* Angled Dark Metal Side-Sill Panel (Recessed Fresnel Lamps & Shrouded Industrial Switches) */}
          <div
            className="relative rounded-lg p-[3px] bg-[#0a0d12] border border-zinc-700/60 shadow-[0_12px_24px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.12)]"
            style={{
              transform: 'perspective(540px) rotateX(14deg) rotateY(-18deg) rotateZ(-2deg)',
              transformOrigin: 'right bottom',
            }}
          >
            <div
              className="relative rounded-[6px] border border-zinc-500/35 px-3 py-2.5 sm:px-3.5 sm:py-3 flex flex-col gap-2"
              style={{ backgroundImage: GUNMETAL_PLATE_BG }}
            >
              {/* 4 Slotted Corner Mounting Screws */}
              <MiniSlotScrew className="absolute top-1 left-1" />
              <MiniSlotScrew className="absolute top-1 right-1" />
              <MiniSlotScrew className="absolute bottom-1 left-1" />
              <MiniSlotScrew className="absolute bottom-1 right-1" />

              {/* Row 1: Recessed Dark-Chrome Pilot Bezels with Cross-Hatched Fresnel Lenses */}
              <div className="flex items-center justify-between gap-2.5 px-1">
                <FresnelLamp
                  dome="radial-gradient(circle at 38% 34%, #86efac 0%, #15803d 58%, #052e16 100%)"
                  collar="#064e3b"
                  glow="rgba(34,197,94,0.38)"
                />
                <FresnelLamp
                  dome="radial-gradient(circle at 38% 34%, #fde68a 0%, #b45309 58%, #451a03 100%)"
                  collar="#78350f"
                  glow="rgba(245,158,11,0.35)"
                />
                <FresnelLamp
                  dome="radial-gradient(circle at 38% 34%, #bae6fd 0%, #1d4ed8 58%, #172554 100%)"
                  collar="#1e3a8a"
                  glow="rgba(59,130,246,0.32)"
                />
                <FresnelLamp
                  dome="radial-gradient(circle at 38% 34%, #fca5a5 0%, #991b1b 58%, #450a0a 100%)"
                  collar="#7f1d1d"
                  glow="rgba(220,38,38,0.42)"
                  blink
                />
              </div>

              {/* Subtle Machined Plate Divider Groove */}
              <div className="h-[1px] w-full bg-black/75 border-b border-white/10" />

              {/* Row 2: Shrouded Rectangular Industrial Cab Push-Buttons */}
              <div className="grid grid-cols-4 gap-1.5">
                <IndustrialKeyCap
                  capBg="linear-gradient(180deg, #4b5563 0%, #272d37 100%)"
                  borderTop="rgba(148,163,184,0.45)"
                  borderBottom="#0f1217"
                />
                <IndustrialKeyCap
                  capBg="linear-gradient(180deg, #286b70 0%, #194549 100%)"
                  borderTop="rgba(94,179,186,0.45)"
                  borderBottom="#0c2426"
                />
                <IndustrialKeyCap
                  capBg="linear-gradient(180deg, #d99b1e 0%, #8f6007 100%)"
                  borderTop="rgba(252,211,77,0.45)"
                  borderBottom="#472d03"
                />
                <IndustrialKeyCap
                  capBg="linear-gradient(180deg, #e5e0d4 0%, #bab3a1 100%)"
                  borderTop="rgba(255,255,255,0.65)"
                  borderBottom="#6b6457"
                  sheenOpacity="opacity-50"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
