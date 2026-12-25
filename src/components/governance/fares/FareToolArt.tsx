import React from 'react';

/**
 * 3/4 perspective classic beveled pink rubber eraser (no wrapper text).
 */
export const Eraser3DSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-9' }) => (
  <svg viewBox="0 0 64 46" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="erTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fde2eb" />
        <stop offset="55%" stopColor="#f9a8d4" />
        <stop offset="100%" stopColor="#f472b6" />
      </linearGradient>
      <linearGradient id="erFront" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f472b6" />
        <stop offset="100%" stopColor="#db2777" />
      </linearGradient>
      <linearGradient id="erSide" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#ec4899" />
        <stop offset="100%" stopColor="#9d174d" />
      </linearGradient>
      <linearGradient id="erSleeve" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#e0f2fe" />
        <stop offset="100%" stopColor="#bae6fd" />
      </linearGradient>
    </defs>
    {/* Contact shadow */}
    <polygon points="8,36 46,43 60,31 24,25" fill="rgba(0,0,0,0.42)" />
    {/* Right shaded thickness face */}
    <polygon points="44,21 58,10 58,24 44,36" fill="url(#erSide)" stroke="#831843" strokeWidth="0.9" strokeLinejoin="round" />
    {/* Front beveled rubber face */}
    <polygon points="6,19 44,21 44,36 6,33" fill="url(#erFront)" stroke="#9d174d" strokeWidth="0.9" strokeLinejoin="round" />
    {/* Top beveled face */}
    <polygon points="22,6 58,10 44,21 6,19" fill="url(#erTop)" stroke="#be185d" strokeWidth="0.8" strokeLinejoin="round" />
    {/* Crisp subtle blue paper sleeve band on back half (blank, no text) */}
    <polygon points="15,12 36,14 23,20 6,19" fill="url(#erSleeve)" stroke="#0369a1" strokeWidth="0.6" opacity="0.92" />
    <polygon points="6,19 23,20 23,34.5 6,33" fill="#bae6fd" stroke="#0369a1" strokeWidth="0.6" opacity="0.92" />
    {/* Top specular bevel highlight */}
    <line x1="23" y1="7.5" x2="55" y2="11" stroke="rgba(255,255,255,0.65)" strokeWidth="1.2" strokeLinecap="round" />
    <line x1="23" y1="20.2" x2="43.5" y2="21.2" stroke="rgba(255,255,255,0.5)" strokeWidth="1" strokeLinecap="round" />
  </svg>
);

/**
 * 3/4 perspective rectangular rubber stamp with turned wooden handle and green rubber pad.
 */
export const WoodStamp3DSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-11' }) => (
  <svg viewBox="0 0 68 58" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="stWoodKnob" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0%" stopColor="#d69e6c" />
        <stop offset="40%" stopColor="#a66838" />
        <stop offset="80%" stopColor="#7c4722" />
        <stop offset="100%" stopColor="#4f2b14" />
      </linearGradient>
      <linearGradient id="stWoodTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#c88d59" />
        <stop offset="100%" stopColor="#8d542b" />
      </linearGradient>
      <linearGradient id="stWoodSide" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#8d542b" />
        <stop offset="100%" stopColor="#4a2710" />
      </linearGradient>
      <linearGradient id="stRubber" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#22c55e" />
        <stop offset="100%" stopColor="#14532d" />
      </linearGradient>
      <linearGradient id="stFerrule" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#92400e" />
        <stop offset="35%" stopColor="#fcd34d" />
        <stop offset="70%" stopColor="#d97706" />
        <stop offset="100%" stopColor="#78350f" />
      </linearGradient>
    </defs>

    {/* Contact shadow matching rectangular face */}
    <polygon points="8,49 48,55 62,43 22,38" fill="rgba(0,0,0,0.48)" />

    {/* Bottom green rubber stamping pad (rectangular!) */}
    <polygon points="7,42 47,47 47,51 7,46" fill="url(#stRubber)" stroke="#052e16" strokeWidth="0.9" strokeLinejoin="round" />
    <polygon points="47,47 60,36 60,40 47,51" fill="#14532d" stroke="#052e16" strokeWidth="0.9" strokeLinejoin="round" />

    {/* Rectangular hardwood base block */}
    <polygon points="7,36 47,41 47,47 7,42" fill="#8b522a" stroke="#3b1d0b" strokeWidth="0.9" strokeLinejoin="round" />
    <polygon points="47,41 60,30 60,36 47,47" fill="url(#stWoodSide)" stroke="#3b1d0b" strokeWidth="0.9" strokeLinejoin="round" />
    <polygon points="20,27 60,30 47,41 7,36" fill="url(#stWoodTop)" stroke="#4a2710" strokeWidth="0.8" strokeLinejoin="round" />
    {/* Subtle green MC face hint on front edge */}
    <line x1="9" y1="44.2" x2="45" y2="48.8" stroke="#86efac" strokeWidth="0.9" opacity="0.65" strokeDasharray="3 2" />

    {/* Brass ferrule collar */}
    <path d="M27,26.5 L40,28 L39.5,33.5 C35.5,35.5 31,35 27.5,32 Z" fill="url(#stFerrule)" stroke="#451a03" strokeWidth="0.8" />

    {/* Turned wooden handle neck + knob */}
    <path
      d="M28.5,26.5 C28,22 26.5,19.5 23.5,15 C20.8,11 22.8,5 30.8,4 C39,3 44.5,6.8 44,12 C43.6,16.5 40.5,19.5 39.2,27.2 Z"
      fill="url(#stWoodKnob)"
      stroke="#3b1d0b"
      strokeWidth="0.95"
      strokeLinejoin="round"
    />
    {/* Handle highlight sheen */}
    <path
      d="M26.5,9.5 C28,6.5 32.5,5.6 35.5,6.6"
      fill="none"
      stroke="rgba(255,237,213,0.6)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    {/* Tiny subtle wood grain arc */}
    <path
      d="M28,15 C31.5,16.8 36,16.5 39.5,14.5"
      fill="none"
      stroke="rgba(59,29,11,0.38)"
      strokeWidth="0.9"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Classic BIC Cristal-style ballpoint pen designed to tuck vertically INSIDE the spiral coils:
 * translucent clear hexagonal barrel, visible dark-blue inner ink tube, brass tip cone,
 * tiny chrome ballpoint nib, and royal blue vented cap with pocket clip.
 */
export const BluePenSvg: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-full' }) => (
  <div
    className={`flex flex-col items-center isolate transform-gpu [backface-visibility:hidden] ${className}`}
    aria-hidden="true"
  >
    {/* TOP: Exact-aspect royal blue vented cap + pocket clip (barrel tucks cleanly underneath) */}
    <svg viewBox="0 0 28 66" className="relative z-10 w-full aspect-[28/66] shrink-0 block overflow-visible -mb-[4px]">
      <defs>
        <linearGradient id="penCapG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#172554" />
          <stop offset="32%" stopColor="#3b82f6" />
          <stop offset="68%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      {/* Rounded end plug */}
      <rect x="6" y="2" width="12" height="5" rx="2.5" fill="#172554" stroke="#0b1220" strokeWidth="0.6" />
      {/* Cap cylinder */}
      <path
        d="M5.5,7 L18.5,7 L19,66 L5,66 Z"
        fill="url(#penCapG)"
        stroke="#0b1220"
        strokeWidth="0.75"
        strokeLinejoin="round"
      />
      {/* Specular highlight ridge */}
      <line x1="9.2" y1="10" x2="9.2" y2="62" stroke="rgba(191,219,254,0.62)" strokeWidth="1.2" strokeLinecap="round" />
      {/* Pocket clip */}
      <path
        d="M18.5,12 L23.4,14 L23.1,62 C23,64.8 20.6,65.2 20.4,62.4 L20.2,19 L18.5,18 Z"
        fill="url(#penCapG)"
        stroke="#0b1220"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
      <line x1="21.5" y1="16" x2="21.5" y2="59" stroke="rgba(219,234,254,0.55)" strokeWidth="0.85" />
    </svg>

    {/* MIDDLE: Stretchable clear hexagonal barrel + visible inner ink cartridge */}
    <svg
      viewBox="0 0 28 200"
      preserveAspectRatio="none"
      className="relative z-0 w-full flex-1 min-h-0 block"
    >
      <defs>
        <linearGradient id="penClearG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(148,163,184,0.86)" />
          <stop offset="22%" stopColor="rgba(255,255,255,0.94)" />
          <stop offset="48%" stopColor="rgba(226,232,240,0.72)" />
          <stop offset="76%" stopColor="rgba(241,245,249,0.90)" />
          <stop offset="100%" stopColor="rgba(100,116,139,0.92)" />
        </linearGradient>
        <linearGradient id="penInkG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="45%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <rect x="5.4" y="0" width="13.2" height="200" fill="url(#penClearG)" stroke="#475569" strokeWidth="0.8" />
      <line x1="9.4" y1="0" x2="9.4" y2="200" stroke="rgba(100,116,139,0.42)" strokeWidth="0.5" />
      <line x1="14.6" y1="0" x2="14.6" y2="200" stroke="rgba(100,116,139,0.42)" strokeWidth="0.5" />
      {/* Short upper air gap above ink level */}
      <rect x="9.8" y="0" width="4.4" height="16" fill="rgba(226,232,240,0.58)" />
      {/* Dark blue ink column */}
      <rect x="9.8" y="16" width="4.4" height="184" fill="url(#penInkG)" />
      <ellipse cx="12" cy="16" rx="2.2" ry="1.0" fill="#1e3a8a" />
      {/* Subtle contact shadow where barrel tucks inside blue cap */}
      <rect x="5.4" y="0" width="13.2" height="4.5" fill="rgba(15,23,42,0.34)" />
      {/* Glass specular line */}
      <line x1="7.4" y1="2" x2="7.4" y2="198" stroke="rgba(255,255,255,0.88)" strokeWidth="1.15" />
    </svg>

    {/* GRIP: Exact-aspect slim matte blue rubber grip with horizontal ribs */}
    <svg viewBox="0 0 28 72" className="relative z-10 w-full aspect-[28/72] shrink-0 block -mt-[2px] -mb-[2px]">
      <defs>
        <linearGradient id="penGripG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="28%" stopColor="#2563eb" />
          <stop offset="56%" stopColor="#1d4ed8" />
          <stop offset="85%" stopColor="#1e3a8a" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
      </defs>
      {/* Subtle contoured matte rubber sleeve barely wider than clear barrel */}
      <path
        d="M5.4,0 L18.6,0 C19.3,3 19.4,8 19.3,18 L19.1,56 C19,65 18.8,69.5 18.5,72 L5.5,72 C5.2,69.5 5,65 4.9,56 L4.7,18 C4.6,8 4.7,3 5.4,0 Z"
        fill="url(#penGripG)"
        stroke="#0b1220"
        strokeWidth="0.65"
        strokeLinejoin="round"
      />
      {/* Top molded seam ring */}
      <line x1="5.2" y1="3.5" x2="18.8" y2="3.5" stroke="rgba(147,197,253,0.34)" strokeWidth="0.8" />
      {/* Tactile horizontal rubber ribs */}
      {[14, 21, 28, 35, 42, 49, 56].map((y) => (
        <g key={y}>
          <line x1="6" y1={y} x2="18" y2={y} stroke="rgba(15,23,42,0.72)" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="6.4" y1={y + 1.3} x2="16.8" y2={y + 1.3} stroke="rgba(147,197,253,0.28)" strokeWidth="0.85" strokeLinecap="round" />
        </g>
      ))}
      {/* Soft matte left-side sheen */}
      <line x1="8.4" y1="6" x2="8.4" y2="67" stroke="rgba(191,219,254,0.28)" strokeWidth="1.15" strokeLinecap="round" />
      {/* Lower molded seam ring meeting ferrule collar */}
      <line x1="5.6" y1="68.5" x2="18.4" y2="68.5" stroke="rgba(15,23,42,0.65)" strokeWidth="0.9" />
    </svg>

    {/* BOTTOM: Exact-aspect slim blue seat, compact brass taper & fine ballpoint tip */}
    <svg viewBox="0 0 28 32" className="relative z-10 w-full aspect-[28/32] shrink-0 block">
      <defs>
        <linearGradient id="penBrassG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#78350f" />
          <stop offset="32%" stopColor="#fde68a" />
          <stop offset="68%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#451a03" />
        </linearGradient>
      </defs>
      {/* Slim blue ferrule collar flush with barrel */}
      <path d="M5.4,0 L18.6,0 L18.1,5.5 L5.9,5.5 Z" fill="#1d4ed8" stroke="#0f172a" strokeWidth="0.55" />
      {/* Short sleek BIC-style brass cone */}
      <path
        d="M6.3,5.5 L17.7,5.5 C16.6,12.5 14.2,17 13.1,21.5 L10.9,21.5 C9.8,17 7.4,12.5 6.3,5.5 Z"
        fill="url(#penBrassG)"
        stroke="#451a03"
        strokeWidth="0.55"
        strokeLinejoin="round"
      />
      {/* Highlight glint on brass cone */}
      <line x1="10.2" y1="7" x2="11.3" y2="19.5" stroke="rgba(254,249,195,0.75)" strokeWidth="0.85" strokeLinecap="round" />
      {/* Fine steel nib + tiny blue ballpoint */}
      <path d="M11.1,21.5 L12.9,21.5 L12.45,27.5 L11.55,27.5 Z" fill="#cbd5e1" stroke="#334155" strokeWidth="0.4" />
      <circle cx="12" cy="28.1" r="0.95" fill="#1d4ed8" />
    </svg>
  </div>
);
