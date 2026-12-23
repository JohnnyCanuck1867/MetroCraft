import React from 'react';
import { DrawerKey, RouteServiceType } from '../types/game';
import { CurbStopCluster } from '../engine/pathfinding';
import { ConsolePlate, HardSwitchKey } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { InlineFacilityRename } from './InlineFacilityRename';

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
  onRenameStopCluster: (cluster: CurbStopCluster, nextName: string) => void;
  onSelectRouteFromPopover: (routeId: string) => void;
  onToggleStopTerminus: (routeId: string, stopId: string) => void;
  setActiveDrawer?: (drawer: DrawerKey) => void;
}

export const renderCategoryShapeSvg = (
  category: RouteServiceType,
  color: string,
  isTerminus = false,
  isManual = false
) => {
  const stroke = isTerminus ? '#e879f9' : isManual ? '#fde047' : '#ffffff';
  const strokeWidth = isTerminus ? '2' : '1.2';
  return (
    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
      {category === 'Express' ? (
        <polygon points="7,1.5 12.5,7 7,12.5 1.5,7" fill={color} stroke={stroke} strokeWidth={strokeWidth} />
      ) : category === 'Night' ? (
        <polygon points="7,1.5 12.5,12 1.5,12" fill={color} stroke={stroke} strokeWidth={strokeWidth} />
      ) : (
        <circle cx="7" cy="7" r="5" fill={color} stroke={stroke} strokeWidth={strokeWidth} />
      )}
    </svg>
  );
};

export const CurbStopOverlays: React.FC<CurbStopOverlaysProps> = ({
  hoveredStopCluster,
  stopPopover,
  onClosePopover,
  onRenameStopCluster,
  onSelectRouteFromPopover,
  onToggleStopTerminus,
}) => {
  const hoveredHasTerminus = Boolean(
    hoveredStopCluster?.cluster.entries.some((e) => Boolean(e.stop.isTerminus))
  );

  return (
    <>
      {/* Curb Stop Desktop Hover Preview */}
      {hoveredStopCluster && !stopPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 235, Math.max(12, hoveredStopCluster.clientX + 14)),
            top: Math.min(window.innerHeight - 160, Math.max(76, hoveredStopCluster.clientY - 14)),
          }}
          className="fixed z-30 pointer-events-none w-[220px]"
        >
          <ConsolePlate surface="gunmetal" className="px-3 py-2 border-sky-400/55">
            <div className="text-[11px] font-extrabold text-white truncate">
              {hoveredStopCluster.stopName}
            </div>
            <div className="text-[10px]" style={ENGRAVED_ON_GUNMETAL_STYLE}>
              {hoveredStopCluster.dirLabel} Curb ·{' '}
              {hoveredStopCluster.cluster.category === 'Express'
                ? 'Express'
                : hoveredStopCluster.cluster.category === 'Night'
                ? 'Overnight'
                : 'Local'}{' '}
              ({hoveredStopCluster.cluster.entries.length}{' '}
              {hoveredStopCluster.cluster.entries.length === 1 ? 'route' : 'routes'})
              {hoveredHasTerminus ? (
                <span className="text-fuchsia-300 font-bold"> · Terminus</span>
              ) : null}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {hoveredStopCluster.cluster.entries.slice(0, 6).map((ent) => (
                <span
                  key={`${ent.route.id}_${ent.stop.id}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0d1218] border border-zinc-950/90 text-[10px] font-bold text-white"
                >
                  {renderCategoryShapeSvg(
                    ent.category,
                    ent.route.color,
                    Boolean(ent.stop.isTerminus),
                    Boolean(ent.stop.manual)
                  )}
                  <span>
                    #{ent.route.num}
                    {ent.route.branchLetter}
                  </span>
                </span>
              ))}
              {hoveredStopCluster.cluster.entries.length > 6 && (
                <span className="text-[10px] font-lcd text-amber-300 px-1">
                  +{hoveredStopCluster.cluster.entries.length - 6} more
                </span>
              )}
            </div>
          </ConsolePlate>
        </div>
      )}

      {/* Interactive Soft-Tap / Click Curb Stop Popover */}
      {stopPopover && (
        <div
          style={{
            left: Math.min(window.innerWidth - 285, Math.max(12, stopPopover.clientX + 12)),
            top: Math.min(window.innerHeight - 250, Math.max(76, stopPopover.clientY - 18)),
          }}
          className="fixed z-40 w-[274px]"
        >
          <ConsolePlate surface="gunmetal" className="overflow-hidden border-sky-400/65">
            <div className="px-3 py-2 bg-[#12171e] border-b border-zinc-950/90 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <InlineFacilityRename
                  entityKey={stopPopover.cluster.id}
                  value={stopPopover.stopName}
                  ariaLabel="Rename Stop"
                  onSave={(nextName) => onRenameStopCluster(stopPopover.cluster, nextName)}
                />
                <div className="text-[10px]" style={ENGRAVED_ON_GUNMETAL_STYLE}>
                  {stopPopover.dirLabel} Curb ·{' '}
                  {stopPopover.cluster.category === 'Express'
                    ? 'Express Tier'
                    : stopPopover.cluster.category === 'Night'
                    ? 'Overnight Tier'
                    : 'Local Tier'}
                </div>
              </div>
              <HardSwitchKey
                compact
                tone="dark"
                onClick={onClosePopover}
                className="min-h-[28px] w-7 px-0 shrink-0"
                aria-label="Close Curb Stop Popover"
              >
                ×
              </HardSwitchKey>
            </div>
            <div className="p-2 max-h-[190px] overflow-y-auto space-y-1">
              {stopPopover.cluster.entries.map((ent) => {
                const isTerm = Boolean(ent.stop.isTerminus);
                return (
                  <div
                    key={`${ent.route.id}_${ent.stop.id}`}
                    className="flex items-center gap-1"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRouteFromPopover(ent.route.id)}
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-[#12171e] hover:bg-[#1a222d] border border-zinc-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] flex items-center gap-1.5 text-left transition cursor-pointer"
                    >
                      {renderCategoryShapeSvg(
                        ent.category,
                        ent.route.color,
                        isTerm,
                        Boolean(ent.stop.manual)
                      )}
                      <span className="text-[11px] font-extrabold text-white shrink-0">
                        #{ent.route.num}
                        {ent.route.branchLetter}
                      </span>
                      <span className="text-[10.5px] text-slate-300 truncate flex-1">
                        {ent.route.name}
                      </span>
                      <span className="text-[9px] font-lcd text-slate-400 shrink-0">
                        {ent.stop.manual ? 'Manual' : 'Auto'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={isTerm}
                      title={
                        isTerm
                          ? `Remove Terminus from ${stopPopover.dirLabel} #${ent.route.num}${ent.route.branchLetter}`
                          : `Mark ${stopPopover.dirLabel} #${ent.route.num}${ent.route.branchLetter} as Terminus`
                      }
                      onClick={() => onToggleStopTerminus(ent.route.id, ent.stop.id)}
                      className={`shrink-0 px-1.5 py-1.5 rounded-lg border text-[9px] font-extrabold uppercase tracking-wide transition cursor-pointer ${
                        isTerm
                          ? 'bg-fuchsia-500/20 border-fuchsia-400/90 text-fuchsia-200 hover:bg-fuchsia-500/30 shadow-[0_0_8px_rgba(232,121,249,0.22)]'
                          : 'bg-[#12171e] border-zinc-950/90 text-slate-400 hover:text-fuchsia-200 hover:border-fuchsia-400/50'
                      }`}
                    >
                      Term
                    </button>
                  </div>
                );
              })}
            </div>
          </ConsolePlate>
        </div>
      )}
    </>
  );
};
