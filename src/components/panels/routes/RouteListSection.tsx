import React from 'react';
import { Plus } from 'lucide-react';
import { GameState, TransitMode, TransitRoute } from '../../../types/game';
import { isRouteClosedLoop } from '../../../engine/pathfinding';
import { getRouteAllocations } from '../../../engine/fleetMix';
import { compareRoutesByNumber } from '../../../utils/format';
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
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Draw New Corridor
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {MODE_LABELS.map(({ mode, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => onStartDrawRoute(mode)}
              className="min-h-[40px] px-2.5 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-xs font-extrabold text-sky-200 flex items-center justify-center gap-1 transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{label.replace('+ ', '')}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Trunk & Branch List (Auto-Sorted Numerically by Route #) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>Active Routes ({gameState.routes.length})</span>
        </div>

        {gameState.routes.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-xs text-slate-400 text-center">
            No transit routes built yet. Tap a mode above to trace your first corridor on the map.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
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
                        className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          isBranch ? 'ml-3 w-[calc(100%-0.75rem)]' : ''
                        } ${
                          isSelected
                            ? 'bg-slate-800 border-sky-500 text-white'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="px-2 py-0.5 rounded text-[11px] font-mono font-black text-white shrink-0"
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
                                <span className="px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/50 text-[9px] font-black uppercase text-amber-300 shrink-0">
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
                              <span className="text-emerald-400">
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
