import React from 'react';

interface IconProps {
  className?: string;
}

/** Custom inline SVG: tracks entering a tunnel portal */
export const BuildNetworkIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {/* Tunnel arch */}
    <path d="M4 17V10a8 8 0 0 1 16 0v7" />
    <path d="M7.5 17v-6.5a4.5 4.5 0 0 1 9 0V17" fill="currentColor" fillOpacity={0.22} />
    {/* Converging railway tracks entering the tunnel */}
    <path d="M5 22L10 13.5" />
    <path d="M19 22L14 13.5" />
    {/* Cross ties */}
    <path d="M6.5 20.5h11" />
    <path d="M8 18h8" />
    <path d="M9.5 15.5h5" />
  </svg>
);

/** Custom inline SVG: transit depot / carhouse bay */
export const DepotsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {/* Gabled / sawtooth carhouse roof & bay walls */}
    <path d="M3 10L12 4l9 6v10H3V10z" />
    {/* Overhead door bays */}
    <rect x="6" y="12" width="5" height="8" rx="0.6" />
    <rect x="13" y="12" width="5" height="8" rx="0.6" />
    {/* Bay door slats */}
    <path d="M6 14.5h5M13 14.5h5" />
    {/* Floor apron */}
    <path d="M2 20h20" />
  </svg>
);

/** Routes line diagram icon */
export const RoutesIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="18" cy="18" r="2.5" />
    <path d="M8.5 6H15a3 3 0 0 1 3 3v1a3 3 0 0 1-3 3H9a3 3 0 0 0-3 3v0a2 2 0 0 0 2 2h7.5" />
  </svg>
);

/** Schematic system map icon */
export const SystemMapIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
    <line x1="9" y1="3" x2="9" y2="18" />
    <line x1="15" y1="6" x2="15" y2="21" />
  </svg>
);

/** Analytics bars icon */
export const AnalyticsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3v18h18" />
    <rect x="7" y="13" width="3" height="5" rx="0.5" />
    <rect x="12" y="9" width="3" height="9" rx="0.5" />
    <rect x="17" y="5" width="3" height="13" rx="0.5" />
  </svg>
);
