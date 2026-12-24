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
