import React from 'react';
import { GUNMETAL_PLATE_BG } from './consoleTokens';

const CabFastenerScrew: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    className={`w-[7px] h-[7px] rounded-full border border-black/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.32)] flex items-center justify-center shrink-0 ${className}`}
    style={{ background: 'linear-gradient(145deg, #9ca3af 0%, #525965 65%, #373c46 100%)' }}
  >
    <span className="w-[4.5px] h-[1px] bg-zinc-950/85 rotate-[-26deg] block" />
  </span>
);

/**
 * Desktop/tablet overhead cab steel ceiling canopy, recessed dome light wash,
 * structural bulkhead ribs, and smoked acrylic sun visor over the front windshield.
 */
export const CabOverheadCanopy: React.FC = () => (
  <div
    aria-hidden="true"
    className="hidden md:flex relative w-full h-[38px] lg:h-[44px] shrink-0 flex-col justify-between bg-[#111721] border-b border-black/90 shadow-[0_6px_18px_rgba(0,0,0,0.88)] z-20"
    style={{
      background:
        'linear-gradient(180deg, #1b2330 0%, #141a24 62%, #0e131b 100%)',
    }}
  >
    {/* Ceiling Panel Rivet Seam & Pressed Steel Structural Ribs */}
    <div className="relative h-full w-full flex items-center justify-between px-4 lg:px-7">
      {/* Left Roof Rib Cluster */}
      <div className="flex items-center gap-3">
        <CabFastenerScrew />
        <div className="h-2.5 w-16 lg:w-24 rounded-sm bg-[#0c1017] border border-zinc-700/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)] flex items-center justify-evenly px-1.5">
          <span className="w-2.5 h-[2px] rounded-full bg-zinc-600/60" />
          <span className="w-2.5 h-[2px] rounded-full bg-zinc-600/60" />
          <span className="w-2.5 h-[2px] rounded-full bg-zinc-600/60" />
        </div>
      </div>

      {/* Center Recessed Cab Dome Light Bezel (Warm Tungsten Wash) */}
      <div className="relative flex items-center gap-3">
        <CabFastenerScrew />
        <div className="relative px-2 py-0.5 rounded-[5px] bg-[#0a0e14] border border-zinc-600/55 shadow-[inset_0_2px_4px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.1)]">
          <div
            className="w-16 lg:w-20 h-2.5 rounded-[3px] border border-amber-200/35"
            style={{
              background:
                'linear-gradient(180deg, #fffbeb 0%, #fde68a 58%, #d97706 100%)',
              boxShadow: '0 4px 16px rgba(253, 230, 138, 0.22)',
            }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 w-36 h-8 rounded-full opacity-25 blur-md"
            style={{ background: 'radial-gradient(ellipse, #fef3c7 0%, transparent 72%)' }}
          />
        </div>
        <CabFastenerScrew />
      </div>

      {/* Right Roof Seam & Corner Trim Bracket */}
      <div className="flex items-center gap-3">
        <div className="h-2.5 w-12 lg:w-20 rounded-sm bg-[#0c1017] border border-zinc-700/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]" />
        <CabFastenerScrew />
      </div>
    </div>

    {/* Hinged Smoked Acrylic Sun Visor Hanging Over Front Windshield Zone */}
    <div className="pointer-events-none absolute top-full left-[2.5%] w-[56%] h-[22px] lg:h-[26px] z-20 flex flex-col">
      {/* Two Top Hinge Mounting Brackets */}
      <div className="flex items-start justify-between px-[16%] -mt-[2px]">
        <span className="w-6 h-1.5 rounded-b bg-[#27303e] border-x border-b border-black/85 shadow-sm" />
        <span className="w-6 h-1.5 rounded-b bg-[#27303e] border-x border-b border-black/85 shadow-sm" />
      </div>
      {/* Translucent Dark-Smoked Visor Blade */}
      <div
        className="flex-1 w-full rounded-b-lg border-x border-b border-slate-500/35 shadow-[0_6px_14px_rgba(0,0,0,0.55),inset_0_-1px_0_rgba(255,255,255,0.16)]"
        style={{
          background:
            'linear-gradient(180deg, rgba(10, 15, 24, 0.72) 0%, rgba(18, 28, 42, 0.44) 72%, rgba(148, 163, 184, 0.14) 100%)',
        }}
      />
    </div>
  </div>
);

/**
 * Analog transit driver instruments mounted inside the sloped left main-console flank
 * on tablet and desktop viewports (`md:`+).
 */
export const LeftConsoleGauges: React.FC = () => (
  <div
    aria-hidden="true"
    className="hidden md:flex flex-col items-center justify-between h-full w-full py-2.5 px-2 lg:py-3 lg:px-2.5 gap-2"
  >
    {/* Top Instrument: Dual-Needle Air Brake Pressure Gauge (Main Res / Brake Pipe PSI) */}
    <div className="w-full flex flex-col items-center gap-1">
      <div className="relative w-[78px] h-[78px] lg:w-[94px] lg:h-[94px] rounded-full p-[3px] bg-[#0a0d12] border border-zinc-600/55 shadow-[inset_0_3px_6px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.14)]">
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="mcPsiDialBg" cx="46%" cy="40%" r="58%">
              <stop offset="0%" stopColor="#f7f4ec" />
              <stop offset="78%" stopColor="#e3decb" />
              <stop offset="100%" stopColor="#c7c0ad" />
            </radialGradient>
            <linearGradient id="mcGaugeGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
              <stop offset="45%" stopColor="#ffffff" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
            </linearGradient>
          </defs>
          {/* Stepped Chrome-Dark Outer Bezel */}
          <circle cx="50" cy="50" r="47" fill="#1b222c" stroke="#3f4a5a" strokeWidth="1.6" />
          <circle cx="50" cy="50" r="42" fill="url(#mcPsiDialBg)" stroke="#181c24" strokeWidth="1.5" />

          {/* Crimson Low-Air Hazard Arc (0 - 50 PSI zone) */}
          <path
            d="M 22 72 A 34 34 0 0 1 19 36"
            fill="none"
            stroke="#b91c1c"
            strokeWidth="4.2"
            strokeLinecap="round"
            opacity="0.88"
          />

          {/* Major Radial Scale Ticks */}
          {[-130, -98, -66, -34, -2, 30, 62, 94, 126].map((deg, idx) => (
            <g key={deg} transform={`rotate(${deg} 50 50)`}>
              <line
                x1="50"
                y1="11"
                x2="50"
                y2={idx % 2 === 0 ? '18.5' : '15.5'}
                stroke="#181c24"
                strokeWidth={idx % 2 === 0 ? '2' : '1.2'}
              />
            </g>
          ))}

          {/* Scale Legend */}
          <text
            x="50"
            y="36"
            textAnchor="middle"
            fontSize="7.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="#1f2937"
          >
            AIR PSI
          </text>
          <text
            x="50"
            y="76"
            textAnchor="middle"
            fontSize="6.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="#4b5563"
          >
            MR · BP
          </text>

          {/* Main Reservoir Needle (~110 PSI) */}
          <g transform="rotate(64 50 50)">
            <polygon points="48.6,55 50,15 51.4,55" fill="#1e293b" />
          </g>
          {/* Brake Pipe Needle (~88 PSI) */}
          <g transform="rotate(28 50 50)">
            <polygon points="48.9,56 50,18 51.1,56" fill="#dc2626" />
          </g>

          {/* Brass / Steel Pivot Cap & Glass Sheen */}
          <circle cx="50" cy="50" r="5" fill="#27303f" stroke="#090c10" strokeWidth="1.2" />
          <circle cx="50" cy="50" r="2.2" fill="#9ca3af" />
          <circle cx="50" cy="50" r="42" fill="url(#mcGaugeGlass)" />
        </svg>
      </div>
    </div>

    {/* Middle Instrument: 600V DC Third-Rail Line Voltmeter */}
    <div className="w-full flex flex-col items-center">
      <div className="relative w-[68px] h-[68px] lg:w-[82px] lg:h-[82px] rounded-full p-[2.5px] bg-[#0a0d12] border border-zinc-600/55 shadow-[inset_0_3px_6px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.14)]">
        <svg viewBox="0 0 100 100" className="w-full h-full block">
          <defs>
            <radialGradient id="mcVoltDialBg" cx="45%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#1c2430" />
              <stop offset="75%" stopColor="#10151d" />
              <stop offset="100%" stopColor="#080b10" />
            </radialGradient>
            <linearGradient id="mcVoltGaugeGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
              <stop offset="45%" stopColor="#ffffff" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="47" fill="#1b222c" stroke="#3f4a5a" strokeWidth="1.6" />
          <circle cx="50" cy="50" r="42" fill="url(#mcVoltDialBg)" stroke="#07090d" strokeWidth="1.5" />

          {/* Nominal 600V Operating Band */}
          <path
            d="M 52 16 A 34 34 0 0 1 82 40"
            fill="none"
            stroke="#16a34a"
            strokeWidth="3.6"
            strokeLinecap="round"
            opacity="0.82"
          />

          {/* Cream Luminous Ticks */}
          {[-120, -84, -48, -12, 24, 60, 96].map((deg, idx) => (
            <g key={deg} transform={`rotate(${deg} 50 50)`}>
              <line
                x1="50"
                y1="11.5"
                x2="50"
                y2={idx % 2 === 0 ? '18.5' : '15.5'}
                stroke="#e2e8f0"
                strokeWidth={idx % 2 === 0 ? '1.8' : '1.1'}
                opacity="0.85"
              />
            </g>
          ))}

          <text
            x="50"
            y="37"
            textAnchor="middle"
            fontSize="7.2"
            fontWeight="700"
            fontFamily="monospace"
            fill="#cbd5e1"
          >
            600V DC
          </text>
          <text
            x="50"
            y="76"
            textAnchor="middle"
            fontSize="6.5"
            fontWeight="700"
            fontFamily="monospace"
            fill="#94a3b8"
          >
            LINE
          </text>

          {/* Amber Voltmeter Needle (~615V) */}
          <g transform="rotate(36 50 50)">
            <polygon points="48.8,56 50,16.5 51.2,56" fill="#f59e0b" />
          </g>
          <circle cx="50" cy="50" r="4.8" fill="#334155" stroke="#090c10" strokeWidth="1.2" />
          <circle cx="50" cy="50" r="2" fill="#e2e8f0" />
          <circle cx="50" cy="50" r="42" fill="url(#mcVoltGaugeGlass)" />
        </svg>
      </div>
    </div>

    {/* Bottom Auxiliary Shrouded Toggle & Collar Strip */}
    <div
      className="w-full rounded-[6px] border border-zinc-600/45 px-2 py-1.5 shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)] flex items-center justify-around"
      style={{ backgroundImage: GUNMETAL_PLATE_BG }}
    >
      {/* Brushed Chrome Bat Toggle 1 */}
      <div className="flex flex-col items-center gap-0.5">
        <span className="w-3.5 h-3.5 rounded-full bg-[#0c1016] border border-zinc-500/60 flex items-center justify-center shadow-inner">
          <span className="w-1.5 h-3 -mt-1.5 rounded-full bg-gradient-to-b from-zinc-200 to-zinc-500 border border-black/70 shadow" />
        </span>
      </div>

      {/* Amber Pilot Jewel */}
      <span className="w-2.5 h-2.5 rounded-full bg-amber-500/85 border border-amber-900 shadow-[0_0_5px_rgba(245,158,11,0.45)]" />

      {/* Brushed Chrome Bat Toggle 2 */}
      <div className="flex flex-col items-center gap-0.5">
        <span className="w-3.5 h-3.5 rounded-full bg-[#0c1016] border border-zinc-500/60 flex items-center justify-center shadow-inner">
          <span className="w-1.5 h-3 mt-1 rounded-full bg-gradient-to-b from-zinc-200 to-zinc-500 border border-black/70 shadow" />
        </span>
      </div>
    </div>
  </div>
);

/**
 * Recessed under-dash footwell bay along the bottom desk apron on desktop/tablet (`md:`+).
 * Shows ribbed rubber traction matting, subtle warm under-dash courtesy wash,
 * cast-steel Dead-Man's traction pedal, and floor sanding plunger.
 */
export const CabFootwellBay: React.FC = () => (
  <div
    aria-hidden="true"
    className="hidden md:block absolute inset-x-0 bottom-0 h-[84px] lg:h-[98px] overflow-hidden border-t border-black/95"
    style={{
      background:
        'linear-gradient(180deg, #05070b 0%, #090d13 42%, #0e141d 100%)',
      boxShadow: 'inset 0 18px 30px rgba(0, 0, 0, 0.96)',
    }}
  >
    {/* Subtle Warm Under-Dash Courtesy Illumination */}
    <div
      className="pointer-events-none absolute top-0 left-[22%] w-[46%] h-[78px] opacity-35"
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, rgba(251, 191, 36, 0.24) 0%, rgba(148, 163, 184, 0.08) 48%, transparent 78%)',
      }}
    />

    {/* Ribbed Non-Slip Rubber Floorboard Mat */}
    <div
      className="absolute inset-x-[10%] bottom-0 h-[54px] lg:h-[64px] rounded-t-xl border-t border-x border-zinc-800/75"
      style={{
        backgroundImage:
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 2px, rgba(0,0,0,0.45) 2px, rgba(0,0,0,0.45) 7px), linear-gradient(180deg, #0f141c 0%, #080b10 100%)',
        transform: 'perspective(560px) rotateX(28deg)',
        transformOrigin: 'center bottom',
      }}
    />

    {/* Brushed Steel Floor Kick-Plate Trim Strip */}
    <div
      className="absolute inset-x-[12%] bottom-0 h-[10px] border-t border-slate-500/35 flex items-center justify-between px-8"
      style={{
        background: 'linear-gradient(180deg, #3b4554 0%, #1d232d 100%)',
      }}
    >
      <CabFastenerScrew />
      <CabFastenerScrew />
      <CabFastenerScrew />
      <CabFastenerScrew />
    </div>

    {/* Left-Center Operator Footwell Controls: Slanted Dead-Man Pedal + Floor Sanding Plunger */}
    <div className="absolute left-[24%] lg:left-[22%] bottom-[8px] lg:bottom-[10px] flex items-end gap-5 lg:gap-7">
      {/* Cast-Steel Dead-Man / Master Traction Foot Pedal */}
      <div
        className="relative w-[56px] h-[44px] lg:w-[68px] lg:h-[52px] rounded-md p-[2px] bg-[#090c11] border border-zinc-600/55 shadow-[0_6px_14px_rgba(0,0,0,0.95)]"
        style={{
          transform: 'perspective(380px) rotateX(34deg) rotateZ(-4deg)',
          transformOrigin: 'center bottom',
        }}
      >
        <div
          className="w-full h-full rounded-[4px] border border-zinc-500/40 flex flex-col justify-evenly px-1.5 py-1"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 2px, #12171f 2px, #12171f 6px), linear-gradient(180deg, #2b3442 0%, #171d26 100%)',
          }}
        >
          <span className="w-full h-[1.5px] bg-zinc-400/20 rounded-full" />
          <span className="w-full h-[1.5px] bg-zinc-400/20 rounded-full" />
        </div>
      </div>

      {/* Heavy Circular Sanding / Gong Floor Plunger */}
      <div className="relative flex flex-col items-center">
        {/* Mushroom Steel Cap */}
        <div
          className="w-[26px] h-[11px] lg:w-[30px] lg:h-[12px] rounded-t-full border border-zinc-400/50 shadow-[0_2px_6px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.35)]"
          style={{
            background: 'linear-gradient(180deg, #647082 0%, #2b3340 100%)',
          }}
        />
        {/* Rubber Boot Collar */}
        <div className="w-[20px] h-[10px] bg-[#12161d] border-x border-zinc-700/60" />
        {/* Floor Flange */}
        <div className="w-[34px] h-[6px] rounded-full bg-[#1d2430] border border-zinc-700/50 shadow-md" />
      </div>
    </div>

    {/* Subtle Lower Floor Conduit Pipe Sweeping Under Right Shelf */}
    <div
      className="absolute right-0 bottom-[12px] w-[26%] h-[7px] border-y border-slate-500/25 shadow-[0_4px_10px_rgba(0,0,0,0.85)]"
      style={{
        background: 'linear-gradient(180deg, #3c4657 0%, #1d232d 58%, #0f131a 100%)',
      }}
    />
  </div>
);
