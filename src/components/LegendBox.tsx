import React from 'react';
import { AgencySettings, DEFAULT_ROUTE_COLORS, ZONE_PALETTE } from '../types/game';

interface SwatchItem {
  label: string;
  color: string;
  opacity?: number;
  isHospital?: boolean;
  isHighway?: boolean;
  isRail?: boolean;
  isLocalStop?: boolean;
  isExpressStop?: boolean;
  isNightStop?: boolean;
  isBusTerminal?: boolean;
  isKissRide?: boolean;
}

export const MapKeyGrid: React.FC<{ settings?: AgencySettings }> = ({ settings }) => {
  const colors = settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const regColor = colors.regionalRail || DEFAULT_ROUTE_COLORS.regionalRail;
  const localColor = colors.busLocal || DEFAULT_ROUTE_COLORS.busLocal;
  const expressColor = colors.busExpress || DEFAULT_ROUTE_COLORS.busExpress;
  const nightColor = colors.busNight || DEFAULT_ROUTE_COLORS.busNight;

  const swatches: SwatchItem[] = [
    { label: 'Residential', color: ZONE_PALETTE.residential, opacity: 0.72 },
    { label: 'Commercial', color: ZONE_PALETTE.commercial, opacity: 0.72 },
    { label: 'Industrial', color: ZONE_PALETTE.industrial, opacity: 0.72 },
    { label: 'Undeveloped', color: ZONE_PALETTE.undeveloped, opacity: 1 },
    { label: 'Parkland', color: ZONE_PALETTE.parkland, opacity: 0.85 },
    { label: 'Civic', color: ZONE_PALETTE.civic, opacity: 0.85 },
    { label: 'Water', color: ZONE_PALETTE.water, opacity: 1 },
    { label: 'Hospital', color: '#2563EB', isHospital: true },
    { label: 'Major Highway', color: '#0f172a', isHighway: true },
    { label: 'Regional Rail', color: regColor, isRail: true },
    { label: 'Bus Terminal', color: '#22c55e', isBusTerminal: true },
    { label: 'Kiss & Ride', color: '#0d9488', isKissRide: true },
    { label: 'Local Stop', color: localColor, isLocalStop: true },
    { label: 'Express Stop', color: expressColor, isExpressStop: true },
    { label: 'Overnight Stop', color: nightColor, isNightStop: true },
  ];

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
      {swatches.map((item) => (
        <div key={item.label} className="flex items-center gap-1.5 min-w-0">
          {item.isHospital ? (
            <span className="w-3.5 h-3.5 shrink-0 rounded-[2px] bg-[#2563EB] border border-white text-[9px] font-black text-white flex items-center justify-center leading-none">
              H
            </span>
          ) : item.isHighway ? (
            <span className="w-3.5 h-3.5 shrink-0 rounded-[2px] bg-[#0f172a] border-y-2 border-[#15803d]" />
          ) : item.isRail ? (
            <span className="w-3.5 h-3.5 shrink-0 rounded-[2px] bg-[#57534e] flex items-center justify-center">
              <span className="w-full h-[2px]" style={{ backgroundColor: item.color }} />
            </span>
          ) : item.isBusTerminal ? (
            <span
              className="w-3.5 h-3.5 shrink-0 rounded-[5px] border border-white/80"
              style={{
                background: 'linear-gradient(90deg, #22c55e, #f59e0b, #991b1b)',
              }}
            />
          ) : item.isKissRide ? (
            <span className="w-3.5 h-3.5 shrink-0 rounded-[2px] bg-[#0f766e] border border-white/80 text-[7px] font-black text-white flex items-center justify-center leading-none">
              K
            </span>
          ) : item.isLocalStop ? (
            <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">
              <span
                className="w-3 h-3 rounded-full border border-white"
                style={{ backgroundColor: item.color }}
              />
            </span>
          ) : item.isExpressStop ? (
            <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">
              <span
                className="w-2.5 h-2.5 rotate-45 border border-white"
                style={{ backgroundColor: item.color }}
              />
            </span>
          ) : item.isNightStop ? (
            <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 14 14" className="w-3.5 h-3.5">
                <polygon
                  points="7,1.5 12.8,12 1.2,12"
                  fill={item.color}
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </svg>
            </span>
          ) : (
            <span
              className="w-3.5 h-3.5 shrink-0 rounded-[2px] border border-white/25"
              style={{
                backgroundColor: item.color,
                opacity: item.opacity ?? 1,
              }}
            />
          )}
          <span className="text-[11px] font-medium text-slate-300 truncate">{item.label}</span>
        </div>
      ))}
    </div>
  );
};
