import React from 'react';
import { Plus } from 'lucide-react';
import { GameState, TransitMode, TransitRoute } from '../../../types/game';
import { isRouteClosedLoop } from '../../../engine/pathfinding';
import { getRouteAllocations } from '../../../engine/fleetMix';
import { compareRoutesByNumber } from '../../../utils/format';
import { HardSwitchKey } from '../../console/ConsolePrimitives';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
} from '../../governance/governanceShared';
import { MODE_LABELS } from './routeDraft';

interface RouteListSectionProps {
  gameState: GameState;
  previewGameState: GameState;
  selectedRouteId: string | null;
  draftRoute: TransitRoute | null;
  trunks: TransitRoute[];
  branchesByParent: Map<string, TransitRoute[]>;
  onStartDrawRoute: (mode: TransitMode) => void;
  onRequestSelectRoute: (routeId: string) => void;
}

export const RouteListSection: React.FC<RouteListSectionProps> = ({
  gameState,
  previewGameState,
  selectedRouteId,
  draftRoute,
  trunks,
  branchesByParent,
  onStartDrawRoute,
  onRequestSelectRoute,
}) => {
  return (
    <>
      {/* Create New Corridor Row */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Draw New Corridor
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {MODE_LABELS.map(({ mode, label }) => (
            <HardSwitchKey
              key={mode}
              compact
              tone="frost"
              onClick={() => onStartDrawRoute(mode)}
              className="min-h-[38px] !px-2 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{label.replace('+ ', '')}</span>
            </HardSwitchKey>
          ))}
        </div>
      </div>

      {/* Trunk & Branch List (Auto-Sorted Numerically by Route #) */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          <span>Active Routes ({gameState.routes.length})</span>
        </div>

        {gameState.routes.length === 0 ? (
          <div
            className={`${CONSOLE_SUBWELL_CLASS} p-4 border-dashed border-slate-700/75 text-xs text-slate-400 text-center`}
          >
            No transit routes built yet. Tap a mode above to trace your first corridor on the map.
          </div>
        ) : (
          <div className="p-1.5 rounded-xl bg-[#0d1218] border border-zinc-950/90 shadow-[inset_0_2px_6px_rgba(0,0,0,0.8)] space-y-1.5 max-h-[220px] overflow-y-auto">
            {trunks.map((trunk) => {
              const branches = [...(branchesByParent.get(trunk.id) || [])].sort(
                compareRoutesByNumber
              );
              return (
                <div key={trunk.id} className="space-y-1">
                  {[trunk, ...branches].map((route) => {
                    const isBranch = Boolean(route.parentId);
                    const isSelected = route.id === selectedRouteId;
                    const displayRoute =
                      isSelected && draftRoute ? draftRoute : route;
                    const allocs = getRouteAllocations(
                      isSelected ? previewGameState : gameState,
                      displayRoute
                    );
                    const peakN = allocs.reduce((s, a) => s + a.peak, 0);
                    const offPeakN = allocs.reduce((s, a) => s + a.offPeak, 0);
                    const nightN = allocs.reduce((s, a) => s + a.night, 0);
                    const distinctModels = new Set(
                      allocs
                        .filter((a) => a.peak + a.offPeak + a.night > 0)
                        .map((a) => a.specId)
                    ).size;
                    const fleetLabel =
                      displayRoute.serviceType === 'Night'
                        ? `${nightN}N`
                        : peakN === offPeakN
                        ? `${peakN} veh`
                        : `${peakN}P|${offPeakN}OP`;
                    const routeLoop = isRouteClosedLoop(
                      gameState,
                      route.path,
                      route.mode
                    );
                    const rowDailyRev =
                      route.lastDailyRev ??
                      ((route.dailyRevToday ?? 0) > 0
                        ? route.dailyRevToday!
                        : (route.lastHourlyRev || 0) * 16);
                    return (
                      <button
                        key={route.id}
                        type="button"
                        onClick={() => onRequestSelectRoute(route.id)}
                        className={`w-full min-h-[44px] px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                          isBranch ? 'ml-3 w-[calc(100%-0.75rem)]' : ''
                        } ${
                          isSelected
                            ? 'bg-[#1c2633] border-sky-400/80 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_10px_rgba(56,189,248,0.18)]'
                            : 'bg-[#131922] border-zinc-950/90 hover:border-slate-600/80 text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="px-2 py-0.5 rounded text-[11px] font-mono font-black text-white shrink-0 border border-black/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                            style={{ backgroundColor: displayRoute.color }}
                          >
                            {displayRoute.num}
                            {route.branchLetter}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold truncate">
                                {displayRoute.name}
                                {!routeLoop.closed ? ' · Open' : ''}
                              </span>
                              {(route.paused || route.cityMandatePaused) && (
                                <span className="px-1.5 py-0.5 rounded bg-[#221506] border border-amber-500/55 text-[9px] font-black uppercase text-[#ffbe5c] shrink-0">
                                  Suspended
                                </span>
                              )}
                            </div>
                            {(route.paused || route.cityMandatePaused) && (
                              <div className="text-[9.5px] font-medium text-amber-300/90 truncate">
                                {route.cityMandateReason ||
                                  `Service suspended by City of ${gameState.cityName} mandate during construction.`}
                              </div>
                            )}
                            <div className="text-[10px] text-slate-400 uppercase font-semibold truncate">
                              {route.mode}
                              {displayRoute.serviceType === 'Express'
                                ? ' · Express'
                                : displayRoute.serviceType === 'Night'
                                ? ' · Overnight'
                                : ''}{' '}
                              · {fleetLabel}
                              {distinctModels > 1 ? ' (Mixed)' : ''} ·{' '}
                              {(route.lastHourlyRiders || 0).toLocaleString()} pax/hr ·{' '}
                              <span className="font-lcd text-[#7dff9b]">
                                ${Math.round(rowDailyRev).toLocaleString()}/d
                              </span>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};
