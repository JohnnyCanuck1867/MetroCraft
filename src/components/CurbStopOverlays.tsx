import React from 'react';
import { DrawerKey, RouteServiceType } from '../types/game';
import { CurbStopCluster } from '../engine/pathfinding';

export interface StopClusterOverlayData {
  cluster: CurbStopCluster;
  stopName: string;
  dirLabel: string;
  clientX: number;
  clientY: number;
}

interface CurbStopOverlaysProps {
  hoveredStopCluster: StopClusterOverlayData | null;
  stopPopover: StopClusterOverlayData | null;
  onClosePopover: () => void;
  onSelectRouteFromPopover: (routeId: string) => void;
  setActiveDrawer?: (drawer: DrawerKey) => void;
}

export const renderCategoryShapeSvg = (category: RouteServiceType, color: string) => (
  <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
    {category === 'Express' ? (
      <polygon points="7,1.5 12.5,7 7,12.5 1.5,7" fill={color} stroke="#ffffff" strokeWidth="1.2" />
    ) : category === 'Night' ? (
      <polygon points="7,1.5 12.5,12 1.5,12" fill={color} stroke="#ffffff" strokeWidth="1.2" />
    ) : (
      <circle cx="7" cy="7" r="5" fill={color} stroke="#ffffff" strokeWidth="1.2" />
    )}
  </svg>
);

export const CurbStopOverlays: React.FC<CurbStopOverlaysProps> = ({
  hoveredStopCluster,
  stopPopover,
  onClosePopover,
  onSelectRouteFromPopover,
}) => {
  return (
    <>
      {/* Curb Stop Desktop Hover Preview */}
      {hoveredStopCluster && !stopPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 235, Math.max(12, hoveredStopCluster.clientX + 14)),
            top: Math.min(window.innerHeight - 160, Math.max(76, hoveredStopCluster.clientY - 14)),
          }}
          className="fixed z-30 pointer-events-none w-[220px] rounded-xl bg-slate-900/95 border border-sky-500/45 shadow-2xl px-3 py-2 backdrop-blur-md"
        >
          <div className="text-[11px] font-extrabold text-white truncate">
            {hoveredStopCluster.stopName}
          </div>
          <div className="text-[10px] text-slate-400">
            {hoveredStopCluster.dirLabel} Curb ·{' '}
            {hoveredStopCluster.cluster.category === 'Express'
              ? 'Express'
              : hoveredStopCluster.cluster.category === 'Night'
              ? 'Overnight'
              : 'Local'}{' '}
            ({hoveredStopCluster.cluster.entries.length}{' '}
            {hoveredStopCluster.cluster.entries.length === 1 ? 'route' : 'routes'})
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {hoveredStopCluster.cluster.entries.slice(0, 6).map((ent) => (
              <span
                key={`${ent.route.id}_${ent.stop.id}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] font-bold text-white"
              >
                {renderCategoryShapeSvg(ent.category, ent.route.color)}
                <span>
                  #{ent.route.num}
                  {ent.route.branchLetter}
                </span>
              </span>
            ))}
            {hoveredStopCluster.cluster.entries.length > 6 && (
              <span className="text-[10px] font-bold text-amber-300 px-1">
                +{hoveredStopCluster.cluster.entries.length - 6} more
              </span>
            )}
          </div>
        </div>
      )}

      {/* Interactive Soft-Tap / Click Curb Stop Popover */}
      {stopPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 275, Math.max(12, stopPopover.clientX + 12)),
            top: Math.min(window.innerHeight - 250, Math.max(76, stopPopover.clientY - 18)),
          }}
          className="fixed z-40 w-[262px] rounded-xl bg-slate-900/98 border border-sky-500/60 shadow-2xl overflow-hidden backdrop-blur-md"
        >
          <div className="px-3 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">
                {stopPopover.stopName}
              </div>
              <div className="text-[10px] text-slate-400">
                {stopPopover.dirLabel} Curb ·{' '}
                {stopPopover.cluster.category === 'Express'
                  ? 'Express Tier'
                  : stopPopover.cluster.category === 'Night'
                  ? 'Overnight Tier'
                  : 'Local Tier'}
              </div>
            </div>
            <button
              type="button"
              onClick={onClosePopover}
              className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center shrink-0"
              aria-label="Close Curb Stop Popover"
            >
              ×
            </button>
          </div>
          <div className="p-2 max-h-[190px] overflow-y-auto space-y-1">
            {stopPopover.cluster.entries.map((ent) => (
              <button
                key={`${ent.route.id}_${ent.stop.id}`}
                type="button"
                onClick={() => onSelectRouteFromPopover(ent.route.id)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-800/90 border border-slate-800 flex items-center gap-2 text-left transition"
              >
                {renderCategoryShapeSvg(ent.category, ent.route.color)}
                <span className="text-[11px] font-extrabold text-white shrink-0">
                  #{ent.route.num}
                  {ent.route.branchLetter}
                </span>
                <span className="text-[10.5px] text-slate-300 truncate flex-1">
                  {ent.route.name}
                </span>
                <span className="text-[9.5px] font-mono text-slate-400 shrink-0">
                  {ent.stop.manual ? 'Manual' : 'Auto'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
