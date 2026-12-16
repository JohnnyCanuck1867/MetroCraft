import React from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  DIRS_4,
  GameState,
  INFRA_SPECS,
  RouteServiceType,
  TransitMode,
} from '../types/game';
import { canPlaceDepotAt } from '../engine/simulation';
import { inBounds } from '../engine/cityGenerator';
import { isRouteClosedLoop } from '../engine/pathfinding';
import {
  areTiles8Contiguous,
  computeBusTerminalDraftDeltaCost,
  getSlotsPerBayTile,
  getTerminalAbuttingEdges,
} from '../engine/terminals';
import { getModeBuildColor, hexToRgba } from '../utils/format';
import { ArrowLeftRight, Check, CornerDownLeft, RotateCw, Route, Undo2, X, Hand } from 'lucide-react';
import { StationBoxEditor } from './StationBoxEditor';
import { NumericInput } from './NumericInput';
import {
  findTrackWideningSpan,
  isFreeformCurvedSpec,
  planCurvedCorridor,
} from '../engine/trackCurves';

interface PlacementControlsProps {
  gameState: GameState;
  activeTool: ActiveTool;
  inlineToast?: string | null;
  topOffsetPx?: number;
  rampDirIdx: number;
  dragBuildEnabled: boolean;
  onRotateRampDir: () => void;
  onToggleDragBuild: () => void;
  onChangeDrawServiceType: (serviceType: RouteServiceType) => void;
  onFinishRoute: () => void;
  onAutoFinishRoute: () => void;
  onMirrorReturnRoute: () => void;
  onConfirmClosingLeg: () => void;
  onDiscardClosingLeg: () => void;
  onUndoRouteWaypoint: () => void;
  onCancelTool: () => void;
  onRotateDepotGhost: () => void;
  onConfirmDepotGhost: () => void;
  onConfirmPortalGhost?: () => void;
  onUpdateStationBox: (next: Extract<ActiveTool, { kind: 'edit_station_box' }>) => void;
  onConfirmStationBox: () => void;
  onUpdateBusTerminal: (next: Extract<ActiveTool, { kind: 'build_bus_terminal' }>) => void;
  onUndoBusTerminalTile: () => void;
  onConfirmBusTerminal: () => void;
  onUndoCorridorWaypoint: () => void;
  onUndoTrackTile: () => void;
  onUpdateTrackTool: (next: Extract<ActiveTool, { kind: 'build_track' }>) => void;
  onUpdateIslandTool: (next: Extract<ActiveTool, { kind: 'build_island' }>) => void;
  onUpdateLoopTool: (next: Extract<ActiveTool, { kind: 'build_loop' }>) => void;
  onUpdateStationTool: (next: Extract<ActiveTool, { kind: 'build_station' }>) => void;
  onUpdateSuggestRowStops: (next: Extract<ActiveTool, { kind: 'suggest_row_stops' }>) => void;
  onRecomputeSuggestRowStops: (minM: number, maxM: number) => void;
  onConfirmSuggestRowStops: () => void;
  onConfirmCorridorTrack: () => void;
  onConfirmTrackWidening: () => void;
}

function resolveToolBuildMode(
  gameState: GameState,
  tool: ActiveTool
): TransitMode | null {
  if (!tool) return null;
  if (tool.kind === 'build_bus_terminal') {
    return tool.terminalMode === 'streetcar' ? 'streetcar' : 'bus';
  }
  if (tool.kind === 'build_island') return (tool.tier ?? 0) === 1 ? 'lrt' : 'streetcar';
  if (tool.kind === 'suggest_row_stops') return tool.mode;
  if (tool.kind === 'build_track') {
    return INFRA_SPECS[tool.specId]?.mode || null;
  }
  if (tool.kind === 'build_depot') {
    return DEPOT_SPECS[tool.specId]?.category || null;
  }
  if (tool.kind === 'draw_route' || tool.kind === 'branch_draw' || tool.kind === 'branch_pick_end' || tool.kind === 'branch_pick_diverge') {
    return tool.mode;
  }
  if (tool.kind === 'place_stops') {
    return gameState.routes.find((r) => r.id === tool.routeId)?.mode || 'bus';
  }
  const activeProjMode = gameState.activeDraftProjectId
    ? (gameState.projects || []).find((p) => p.id === gameState.activeDraftProjectId)?.mode || null
    : null;
  if (activeProjMode) return activeProjMode;
  if (tool.kind === 'build_parkride' || tool.kind === 'build_kiss_ride' || tool.kind === 'build_bike_hub') return 'bus';
  if (tool.kind === 'build_loop') return (tool.tier ?? 0) === 1 ? 'lrt' : 'streetcar';
  if (tool.kind === 'build_station_shell') return 'subway';
  if (tool.kind === 'build_station' || tool.kind === 'build_underground_station' || tool.kind === 'edit_station_box') {
    return tool.railSystem === 'subway' ? 'subway' : 'lrt';
  }
  if (tool.kind === 'build_portal' || tool.kind === 'build_ramp') {
    return tool.specId === 'portal_m2_m3' ? 'subway' : 'lrt';
  }
  return null;
}

export const PlacementControls: React.FC<PlacementControlsProps> = ({
  gameState,
  activeTool,
  inlineToast,
  topOffsetPx,
  rampDirIdx,
  dragBuildEnabled,
  onRotateRampDir,
  onToggleDragBuild,
  onChangeDrawServiceType,
  onFinishRoute,
  onAutoFinishRoute,
  onMirrorReturnRoute,
  onConfirmClosingLeg,
  onDiscardClosingLeg,
  onUndoRouteWaypoint,
  onCancelTool,
  onRotateDepotGhost,
  onConfirmDepotGhost,
  onConfirmPortalGhost,
  onUpdateStationBox,
  onConfirmStationBox,
  onUpdateBusTerminal,
  onUndoBusTerminalTile,
  onConfirmBusTerminal,
  onUndoCorridorWaypoint,
  onUndoTrackTile,
  onUpdateTrackTool,
  onUpdateIslandTool,
  onUpdateLoopTool,
  onUpdateStationTool,
  onUpdateSuggestRowStops,
  onRecomputeSuggestRowStops,
  onConfirmSuggestRowStops,
  onConfirmCorridorTrack,
  onConfirmTrackWidening,
}) => {
  const isSandbox = gameState.gameMode === 'sandbox';
  const buildMode = resolveToolBuildMode(gameState, activeTool);
  const modeColor = buildMode ? getModeBuildColor(gameState.settings, buildMode) : '#38bdf8';
  const cardModeStyle: React.CSSProperties = {
    background:
      'linear-gradient(160deg, var(--mc-gunmetal-top) 0%, var(--mc-gunmetal-bottom) 100%)',
    borderColor: hexToRgba(modeColor, 0.72),
    boxShadow: `0 18px 40px rgba(0,0,0,0.65), inset 0 1px 0 ${hexToRgba(modeColor, 0.35)}`,
  };
  const inlineToastBanner = inlineToast ? (
    <div className="px-2.5 py-1 rounded-lg bg-amber-950/80 border border-amber-500/45 text-[11px] font-bold text-[#fff1d0] leading-snug">
      {inlineToast}
    </div>
  ) : null;
  // 0. 3D Jenga Underground Station Box Editor (Corner Pods)
  if (activeTool?.kind === 'edit_station_box') {
    return (
      <StationBoxEditor
        gameState={gameState}
        tool={activeTool}
        isDrafting={Boolean(gameState.activeDraftProjectId)}
        inlineToast={inlineToast}
        topOffsetPx={topOffsetPx}
        onUpdateTool={onUpdateStationBox}
        onConfirm={onConfirmStationBox}
        onCancel={onCancelTool}
      />
    );
  }

  // 0b. Interactive Surface Bus / Streetcar Terminal Builder / Expander
  if (activeTool?.kind === 'build_bus_terminal') {
    const existingTerm = activeTool.expandTerminalId
      ? gameState.busTerminals.find((b) => b.id === activeTool.expandTerminalId) || null
      : null;
    const termMode: 'bus' | 'streetcar' =
      existingTerm?.mode || activeTool.terminalMode || 'bus';
    const isStreetcarTerm = termMode === 'streetcar';
    const stCount = activeTool.draftStationTiles.length;
    const krCount = activeTool.draftKissRideTiles.length;
    const bayCount = Math.max(0, activeTool.draftTiles.length - stCount - krCount);
    const maxSlots = bayCount * getSlotsPerBayTile(termMode);
    const abuttingPartners = (gameState.busTerminals || []).filter(
      (bt) =>
        bt.id !== activeTool.expandTerminalId &&
        !bt.incomplete &&
        activeTool.draftTiles.some((dt) =>
          bt.tiles.some((pt) => Math.max(Math.abs(dt.x - pt.x), Math.abs(dt.y - pt.y)) <= 1)
        )
    );
    const addedCost = computeBusTerminalDraftDeltaCost(
      existingTerm,
      activeTool.draftTiles,
      activeTool.draftStationTiles,
      activeTool.draftKissRideTiles,
      termMode
    );
    const hasStreetEdge = activeTool.draftTiles.some(
      (t) => getTerminalAbuttingEdges(gameState, t.x, t.y, termMode).length > 0
    );
    const isContiguous = areTiles8Contiguous(activeTool.draftTiles);
    const readyForThresholds = bayCount >= 1 && hasStreetEdge && isContiguous;
    const hasBothThresholds = Boolean(activeTool.draftEntrance && activeTool.draftExit);
    const canConfirm = readyForThresholds && hasBothThresholds;

    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-2xl pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3 py-2 flex flex-col gap-1.5"
        >
          {inlineToastBanner}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: modeColor }}
                />
                <span>
                  {existingTerm
                    ? `Expanding ${existingTerm.name}`
                    : isStreetcarTerm
                    ? 'New Off-Street Streetcar Terminal'
                    : 'New Surface Bus Terminal'}{' '}
                  ·{' '}
                  <span className="font-mono tabular-nums text-emerald-400">
                    {bayCount} bay{bayCount === 1 ? '' : 's'} ({maxSlots} slots)
                  </span>
                </span>
                {stCount > 0 && (
                  <span className="font-mono tabular-nums text-sky-300">
                    {' '}
                    · {stCount} stn (+0)
                  </span>
                )}
                {krCount > 0 && (
                  <span className="font-mono tabular-nums text-teal-300">
                    {' '}
                    · {krCount} K&amp;R (+0)
                  </span>
                )}
                {abuttingPartners.length > 0 && (
                  <span className="font-semibold text-amber-300">
                    {' '}
                    · Links w/ {abuttingPartners.map((p) => p.name).join(', ')}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-sky-300 leading-snug">
                {activeTool.step === 'draw_tiles'
                  ? isStreetcarTerm
                    ? 'Tap off-road parcels touching streets/tracks, or abut a Bus Terminal / Station to unify.'
                    : 'Tap contiguous off-road tiles (or abut Streetcar Terminal / Rail Station to link as one complex).'
                  : activeTool.step === 'pick_entrance'
                  ? isStreetcarTerm
                    ? 'Tap an abutting road or streetcar-track edge to lock Entrance (IN).'
                    : 'Tap a road-abutting terminal edge to lock Entrance (IN).'
                  : isStreetcarTerm
                  ? 'Tap an abutting road/track edge for Exit (OUT), or tap the IN edge to share.'
                  : 'Tap a road-abutting edge for Exit (OUT), or tap the IN edge for shared left-IN / right-OUT.'}
              </div>
            </div>

            {!isSandbox && (
              <div className="text-xs font-mono font-bold tabular-nums text-emerald-400 shrink-0">
                {addedCost > 0 ? `+$${addedCost.toFixed(2)}M` : '$0.00M'}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeTool.step === 'draw_tiles' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBusTerminal({ ...activeTool, drawPaintMode: 'bay' })
                  }
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold transition ${
                    activeTool.drawPaintMode === 'bay'
                      ? isStreetcarTerm
                        ? 'bg-amber-600/30 border-amber-400 text-white'
                        : 'bg-emerald-600/30 border-emerald-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300'
                  }`}
                >
                  {isStreetcarTerm
                    ? isSandbox
                      ? 'Streetcar Bay (+2 slots)'
                      : 'Streetcar Bay (+2 slots · $1.85M)'
                    : isSandbox
                    ? 'Bus Bay (+4 slots)'
                    : 'Bus Bay (+4 slots · $1.35M)'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBusTerminal({ ...activeTool, drawPaintMode: 'kiss_ride' })
                  }
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold transition ${
                    activeTool.drawPaintMode === 'kiss_ride'
                      ? 'bg-teal-600/30 border-teal-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300'
                  }`}
                  title="Kiss-and-Ride must touch a surface road (tiers 1–4)"
                >
                  {isSandbox ? 'K&R Drop-Off (Road adj)' : 'K&R Drop-Off (Road adj · $0.75M)'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onUpdateBusTerminal({ ...activeTool, step: 'draw_tiles' })
                }
                className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200"
              >
                ← Back to Footprint
              </button>
            )}

            <div className="flex items-center gap-1.5 ml-auto">
              {activeTool.step === 'draw_tiles' && (
                <button
                  type="button"
                  onClick={onUndoBusTerminalTile}
                  disabled={
                    activeTool.draftTiles.length <= (existingTerm?.tiles.length || 0)
                  }
                  className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo Tile</span>
                </button>
              )}

              {activeTool.step === 'draw_tiles' && !activeTool.draftEntrance && (
                <button
                  type="button"
                  disabled={!readyForThresholds}
                  onClick={() =>
                    onUpdateBusTerminal({ ...activeTool, step: 'pick_entrance' })
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-extrabold text-white"
                >
                  Next: Set Entrance →
                </button>
              )}

              {((activeTool.step === 'draw_tiles' &&
                activeTool.draftEntrance &&
                !activeTool.draftExit) ||
                (activeTool.step === 'pick_entrance' &&
                  activeTool.draftEntrance &&
                  !activeTool.draftExit)) && (
                <button
                  type="button"
                  disabled={!readyForThresholds}
                  onClick={() =>
                    onUpdateBusTerminal({ ...activeTool, step: 'pick_exit' })
                  }
                  className="min-h-[36px] px-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-extrabold text-white"
                >
                  Next: Set Exit →
                </button>
              )}

              {canConfirm && (
                <button
                  type="button"
                  onClick={onConfirmBusTerminal}
                  className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {existingTerm ? 'Confirm Expansion' : 'Build Terminal'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onCancelTool}
                className="min-h-[36px] px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 1. Direct Drag-to-Position Depot Ghost Confirmation Bar
  if (activeTool?.kind === 'build_depot') {
    const spec = DEPOT_SPECS[activeTool.specId];
    const check = canPlaceDepotAt(
      gameState,
      activeTool.ghostX,
      activeTool.ghostY,
      activeTool.w,
      activeTool.h
    );

    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-lg pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3.5 py-2.5 flex flex-col gap-2"
        >
          {inlineToastBanner}
          <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold text-white">
              {spec?.name}
            </div>
            <div
              className={`text-[11px] font-semibold ${
                check.valid ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {check.valid
                ? isSandbox
                  ? 'Drag footprint to move'
                  : `Drag footprint to move · $${spec?.cost}M`
                : 'Invalid placement. Please move.'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRotateDepotGhost}
              className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 flex items-center gap-1.5"
              title="Rotate Depot Footprint"
            >
              <RotateCw className="w-4 h-4" />
              <span>Rotate</span>
            </button>

            <button
              type="button"
              disabled={!check.valid}
              onClick={onConfirmDepotGhost}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center gap-1"
            >
              <Check className="w-4 h-4" />
              <span>Confirm</span>
            </button>

            <button
              type="button"
              onClick={onCancelTool}
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center justify-center"
              title="Cancel Depot Placement"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 1b. Curved Track Corridor Planner (Click Start -> Waypoints -> End + Confirm)
  if (activeTool?.kind === 'build_track' && isFreeformCurvedSpec(activeTool.specId)) {
    const s = INFRA_SPECS[activeTool.specId];
    const waypoints = activeTool.waypoints || [];
    const rrCrossingMode = activeTool.rrCrossingMode ?? 'overpass';
    const plan =
      waypoints.length >= 2
        ? planCurvedCorridor(gameState, activeTool.specId, waypoints, rrCrossingMode)
        : null;

    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-2xl pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3.5 py-2.5 flex flex-col gap-2"
        >
          {inlineToastBanner}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-white">
                {s?.name || 'Curved Track Corridor'} ·{' '}
                <span className="font-mono tabular-nums text-sky-300">
                  {waypoints.length === 0
                    ? 'Tap start point or station end'
                    : waypoints.length === 1
                    ? '1 anchor set · Tap next curve vertex or end point'
                    : `${waypoints.length} points · ${(plan?.totalLengthM || 0).toFixed(0)} m`}
                </span>
              </div>
              {plan ? (
                plan.valid ? (
                  <div className="text-[11px] text-emerald-300 font-medium leading-snug">
                    {plan.minRadiusM ? `Tightest R ${Math.round(plan.minRadiusM)} m` : 'Straight alignment'} ·{' '}
                    Civil Max {plan.civilMaxSpeed} km/h
                    {plan.rrCrossingCount > 0
                      ? ` · ${plan.rrCrossingCount} RR ${
                          plan.rrCrossingMode === 'underpass' ? 'underpass' : 'overpass'
                        }`
                      : ''}
                    {plan.bridgeCount > 0 && plan.rrCrossingCount === 0
                      ? ` · ${plan.bridgeCount} river viaduct`
                      : ''}
                    {plan.underwaterBoreCount > 0 ? ` · ${plan.underwaterBoreCount} deep bore` : ''}
                    {plan.demolishZoneCount + plan.demolishParkCount > 0
                      ? ` · Clears ${plan.demolishZoneCount} parcel(s), ${plan.demolishParkCount} park(s)`
                      : ''}
                  </div>
                ) : (
                  <div className="text-[11px] font-semibold text-rose-400 leading-snug">
                    Blocked: {plan.reason || 'Alignment violates track clearance or obstacle rules'}
                  </div>
                )
              ) : (
                <div className="text-[11px] text-slate-300 leading-snug">
                  Tap stations, open stubs, or terrain waypoints for tangential smooth curves (min 1-tile clearance). Drag any pin to adjust.
                </div>
              )}
            </div>

            {plan && !isSandbox && (
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-extrabold tabular-nums text-emerald-400">
                  ${plan.costBreakdown.total.toFixed(2)}M
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-400">
                  Track ${plan.costBreakdown.trackBoring.toFixed(2)}M
                  {plan.costBreakdown.demolition > 0
                    ? ` · Demo $${plan.costBreakdown.demolition.toFixed(2)}M`
                    : ''}
                  {plan.costBreakdown.structures > 0
                    ? ` · Struct $${plan.costBreakdown.structures.toFixed(2)}M`
                    : ''}
                </div>
              </div>
            )}
          </div>

          {plan && plan.rrCrossingCount > 0 && onUpdateTrackTool && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/75 border border-purple-500/35 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-purple-200">
                Off-Street RR Crossing ({plan.rrCrossingCount}×):
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTrackTool({
                      ...activeTool,
                      rrCrossingMode: 'overpass',
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    rrCrossingMode === 'overpass'
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {isSandbox ? 'Overpass' : 'Overpass ($5.2M/ea)'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTrackTool({
                      ...activeTool,
                      rrCrossingMode: 'underpass',
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    rrCrossingMode === 'underpass'
                      ? 'bg-purple-600 text-white border-purple-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {isSandbox ? 'Underpass' : 'Underpass ($9.6M/ea)'}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5 flex-nowrap">
            <button
              type="button"
              onClick={onUndoCorridorWaypoint}
              disabled={waypoints.length === 0}
              className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200 flex items-center gap-1 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={onConfirmCorridorTrack}
              disabled={!plan || !plan.valid}
              className="min-h-[36px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center gap-1 whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>Confirm</span>
            </button>

            <button
              type="button"
              onClick={onCancelTool}
              className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 flex items-center gap-1 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1c. Start -> End Track Widening Confirmation (3-Track / 4-Track)
  if (
    activeTool?.kind === 'upgrade_track' &&
    (activeTool.specId === 'upgrade_3track' || activeTool.specId === 'upgrade_4track')
  ) {
    const targetCount: 3 | 4 = activeTool.specId === 'upgrade_4track' ? 4 : 3;
    const span =
      activeTool.spanStart && activeTool.spanEnd
        ? findTrackWideningSpan(
            gameState,
            activeTool.spanStart,
            activeTool.spanEnd,
            targetCount,
            activeTool.spanStart.tier ?? 0
          )
        : null;

    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-xl pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3.5 py-2.5 flex flex-col gap-2"
        >
          {inlineToastBanner}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-white">
                {INFRA_SPECS[activeTool.specId]?.name || `${targetCount}-Track Widening`}
              </div>
              <div
                className={`text-[11px] leading-snug ${
                  span && !span.valid ? 'text-rose-400 font-semibold' : 'text-sky-300'
                }`}
              >
                {!activeTool.spanStart
                  ? 'Tap Start track tile on the corridor you want to widen.'
                  : !activeTool.spanEnd
                  ? `Start (${activeTool.spanStart.x},${activeTool.spanStart.y}) locked · Tap End tile on same tier.`
                  : span?.valid
                  ? `Highlighted ${span.upgradeableTiles.length} tile(s) to upgrade to ${targetCount}-Track`
                  : span?.reason || 'No valid corridor span between Start and End'}
              </div>
            </div>

            {span?.valid && !isSandbox && (
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-extrabold tabular-nums text-emerald-400">
                  ${span.costBreakdown.total.toFixed(2)}M
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-400">
                  Track ${span.costBreakdown.trackUpgrade.toFixed(2)}M
                  {span.costBreakdown.stationPlatforms > 0
                    ? ` · Plats $${span.costBreakdown.stationPlatforms.toFixed(2)}M`
                    : ''}
                  {span.costBreakdown.bridges > 0
                    ? ` · Struct $${span.costBreakdown.bridges.toFixed(2)}M`
                    : ''}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-1.5">
            {activeTool.spanStart && (
              <button
                type="button"
                onClick={onUndoCorridorWaypoint}
                className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Reset Span</span>
              </button>
            )}

            <button
              type="button"
              onClick={onConfirmTrackWidening}
              disabled={!span || !span.valid}
              className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center gap-1"
            >
              <Check className="w-4 h-4" />
              <span>Confirm Widening</span>
            </button>

            <button
              type="button"
              onClick={onCancelTool}
              className="min-h-[36px] px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1d. Surface (0) & Elevated (+1) ROW Stop Recommender
  if (activeTool?.kind === 'suggest_row_stops') {
    const unitCost = INFRA_SPECS.streetcar_island.cost || 0.35;
    const estCost = +(activeTool.candidates.length * unitCost).toFixed(2);
    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-2xl pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3.5 py-2.5 flex flex-col gap-2"
        >
          {inlineToastBanner}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: modeColor }} />
                <span>
                  ROW Stop Recommender · Tier {activeTool.tier === 1 ? '+1 Elevated' : '0 Surface'} ·{' '}
                  <span className="font-mono text-sky-300">
                    {activeTool.candidates.length} suggested
                  </span>
                </span>
              </div>
              <div className="text-[11px] text-sky-300 leading-snug">
                Tap any pin to swap Centre Island (I) / Side Curbs (S) · Double-tap pin to delete · Tap ROW track to add
              </div>
            </div>
            {!isSandbox && (
              <div className="text-xs font-mono font-extrabold tabular-nums text-emerald-400 shrink-0">
                ${estCost.toFixed(2)}M
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-slate-400 font-bold">Spacing (m):</span>
              <NumericInput
                min={170}
                max={1200}
                value={activeTool.spacingMinM}
                onChange={(v) =>
                  onUpdateSuggestRowStops({
                    ...activeTool,
                    spacingMinM: Math.max(170, Math.min(1200, Math.round(v))),
                  })
                }
                ariaLabel="Minimum ROW stop spacing meters"
                className="w-14 min-h-[30px] px-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-center"
              />
              <span className="text-slate-500">–</span>
              <NumericInput
                min={255}
                max={2000}
                value={activeTool.spacingMaxM}
                onChange={(v) =>
                  onUpdateSuggestRowStops({
                    ...activeTool,
                    spacingMaxM: Math.max(255, Math.min(2000, Math.round(v))),
                  })
                }
                ariaLabel="Maximum ROW stop spacing meters"
                className="w-14 min-h-[30px] px-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-center"
              />
              <button
                type="button"
                onClick={() =>
                  onRecomputeSuggestRowStops(activeTool.spacingMinM, activeTool.spacingMaxM)
                }
                className="min-h-[30px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-sky-300"
              >
                Recompute
              </button>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                disabled={activeTool.candidates.length === 0}
                onClick={onConfirmSuggestRowStops}
                className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center gap-1"
              >
                <Check className="w-4 h-4" />
                <span>Apply Stops ({activeTool.candidates.length})</span>
              </button>
              <button
                type="button"
                onClick={onCancelTool}
                className="min-h-[34px] px-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Active Track / Route / Demolish / Portal Banner
  if (activeTool) {
    let title = 'Active Tool';
    let subtitle = 'Tap on map to apply';

    const isRouteDrawing =
      activeTool.kind === 'draw_route' || activeTool.kind === 'branch_draw';

    const loopCheck = isRouteDrawing
      ? isRouteClosedLoop(gameState, activeTool.previewPath, activeTool.mode)
      : null;

    const firstPt = isRouteDrawing ? activeTool.previewPath[0] : undefined;
    const lastPt =
      isRouteDrawing && activeTool.previewPath.length > 0
        ? activeTool.previewPath[activeTool.previewPath.length - 1]
        : undefined;
    const isPhysicalCircuit = Boolean(
      isRouteDrawing &&
        firstPt &&
        lastPt &&
        activeTool.previewPath.length >= 4 &&
        (firstPt.tier ?? 0) === (lastPt.tier ?? 0) &&
        Math.abs(firstPt.x - lastPt.x) + Math.abs(firstPt.y - lastPt.y) <= 1
    );
    const isSingleEndedMode =
      isRouteDrawing && (activeTool.mode === 'bus' || activeTool.mode === 'streetcar');
    const showOnlyFinish = Boolean(loopCheck?.closed && (!isSingleEndedMode || isPhysicalCircuit));

    const hasClosingPreview = Boolean(
      isRouteDrawing &&
        activeTool.closingPreviewLeg &&
        activeTool.closingPreviewLeg.length > 1
    );

    if (activeTool.kind === 'build_track') {
      const s = INFRA_SPECS[activeTool.specId];
      title = s?.name || 'Build Track';
      if (activeTool.stretchMode) {
        subtitle = activeTool.stretchStart
          ? `Point (${activeTool.stretchStart.x},${activeTool.stretchStart.y}) locked · Tap next point to extend (or S to detach)`
          : 'Point-to-Point active: Tap start tile, then next point along street/corridor';
      } else {
        subtitle = dragBuildEnabled
          ? 'Drag to lay track · Double-tap existing tile to erase (100% refund)'
          : 'Tap tiles to lay · Double-tap same tile to erase (100% refund)';
      }
    } else if (activeTool.kind === 'build_portal' || activeTool.kind === 'build_ramp') {
      const s = INFRA_SPECS[activeTool.specId];
      const dirSpec = DIRS_4[rampDirIdx];
      const fmtT = (t: number | undefined) => (t === undefined ? '?' : t > 0 ? `+${t}` : `${t}`);
      const gx = activeTool.ghostX;
      const gy = activeTool.ghostY;
      const portalInBounds =
        gx !== undefined &&
        gy !== undefined &&
        inBounds(gx, gy) &&
        inBounds(gx + dirSpec.dx, gy + dirSpec.dy);
      title = s?.name || 'Portal / Ramp';
      subtitle = `${fmtT(s?.fromTier)} → ${fmtT(s?.toTier)} · Facing ${dirSpec.label}${
        gx !== undefined && gy !== undefined
          ? portalInBounds
            ? ' · Drag/tap ghost to move'
            : ' · Out of map bounds — move ghost inward'
          : ' · Tap map to position ghost'
      }`;
    } else if (activeTool.kind === 'build_station_shell') {
      title = isSandbox
        ? 'Mode-Neutral Station Entrance Shell'
        : 'Mode-Neutral Station Entrance Shell ($2.0M)';
      subtitle = 'Place 1×1 street-level entrance shell; attach LRT/SC or Subway platforms from Rail Build or Upgrade Station';
    } else if (activeTool.kind === 'build_bike_hub') {
      const parentStn = gameState.stations.find((s) => s.id === activeTool.stationId);
      title = `${isSandbox ? '1×1 Bike Locker Hub (+2t)' : '1×1 Bike Locker Hub ($0.45M · +2t)'}${
        parentStn ? ` — ${parentStn.name}` : ''
      }`;
      subtitle = 'Tap an empty land parcel directly North, South, East, or West of the station entrance';
    } else if (activeTool.kind === 'build_station') {
      const sysLabel =
        activeTool.railSystem === 'lrt_sc' ? 'LRT & Streetcar' : 'Heavy Rail';
      const layoutLabel = (activeTool.platformLayout || 'island') === 'side' ? 'Side Plats' : 'Centre Island';
      title = `${sysLabel} Platform (${
        activeTool.tier > 0 ? `+${activeTool.tier}` : activeTool.tier
      } · ${layoutLabel})`;
      subtitle = 'Place on non-road parcel or tap an existing Station Shell to attach platforms';
    } else if (activeTool.kind === 'build_underground_station') {
      const sysLabel =
        activeTool.railSystem === 'lrt_sc' ? 'LRT / Streetcar' : 'Heavy Rail';
      title = `Underground ${sysLabel} Station (3D Jenga Box)`;
      subtitle = 'Tap non-road parcel for street-level entrance, or tap existing station to expand';
    } else if (activeTool.kind === 'build_island') {
      const isCentre = activeTool.islandType === 'centre_island';
      const islTier = activeTool.tier ?? 0;
      title =
        islTier === 1
          ? `Elevated ROW Stop (+1 · ${isCentre ? 'Centre Island' : 'Side'})`
          : isCentre
          ? 'Centre Island Stop (ROW / LRT)'
          : 'Streetcar Safety Island (Curb Pills)';
      subtitle =
        islTier === 1
          ? 'Tap any Elevated (+1) guideway tile to attach station stop'
          : isCentre
          ? 'Place on 4/6-lane arterial or Surface ROW track · Requires dual-side doors'
          : 'Place on 4/6-lane arterial (required on 6-lane) or adjacent non-road tile';
    } else if (activeTool.kind === 'build_loop') {
      const loopTier = activeTool.tier ?? 0;
      const shape = activeTool.shape || '1x1';
      const ori = activeTool.orientation || 'H';
      title =
        loopTier === 1
          ? 'Elevated Turnaround Loop (+1)'
          : shape === '1x2'
          ? `Compact Loop (1×2 · ${ori === 'H' ? 'Horizontal' : 'Vertical'})`
          : 'Streetcar Loop (1×1)';
      subtitle =
        shape === '1x2'
          ? 'Tap off-street parcel (2 tiles) · Tap Rotate to orient loop'
          : 'Place on non-road parcel adjacent to street or track (Streetcars only)';
    } else if (activeTool.kind === 'upgrade_track') {
      const s = INFRA_SPECS[activeTool.specId];
      title = s?.name || 'Track Upgrade';
      if (activeTool.specId === 'upgrade_crossover') {
        subtitle = 'Tap rail track between last 2 stations (or terminal) to install Crossover (✕)';
      } else if (activeTool.specId === 'upgrade_tail_track') {
        subtitle = 'Tap track or empty end tile adjacent to track to build Tail Track stub (Auto-✕)';
      } else {
        subtitle = dragBuildEnabled
          ? 'Drag along rail corridor to upgrade track count (+platform surcharge at stations)'
          : 'Tap rail track tiles to upgrade track count (+platform surcharge at stations)';
      }
    } else if (activeTool.kind === 'build_parkride') {
      title = 'Suburban Park-and-Ride Lot';
      subtitle = 'Place on non-road parcel';
    } else if (activeTool.kind === 'build_kiss_ride') {
      title = 'Kiss-and-Ride Drop-Off Square';
      subtitle = 'Place on non-road parcel touching a surface road (tiers 1–4) · +0 bus slots';
    } else if (activeTool.kind === 'demolish') {
      title = isSandbox ? 'Demolish / Remove Item' : 'Demolish (50% Salvage)';
      subtitle = 'Tap transit tracks, stations, portals, or depots';
    } else if (activeTool.kind === 'place_stops') {
      title = 'Add / Remove Curb Stops';
      subtitle = 'Tap curb to add/remove directional stop, or drag sweep';
    } else if (activeTool.kind === 'draw_route') {
      const svcTag =
        activeTool.mode === 'bus' || activeTool.mode === 'streetcar'
          ? activeTool.serviceType === 'Express'
            ? ' (Express)'
            : activeTool.serviceType === 'Night'
            ? ' (Overnight)'
            : ' (Local Day)'
          : '';
      title = `Drawing ${activeTool.mode.toUpperCase()} Route${svcTag}`;
      if (hasClosingPreview) {
        subtitle = `Auto-closing leg ready (+${activeTool.closingPreviewLeg!.length - 1} tiles) · Confirm?`;
      } else if (loopCheck?.closed && isSingleEndedMode && !isPhysicalCircuit) {
        subtitle = `${activeTool.waypoints.length} waypoints · Termini reached · Tap Mirror Return for 2-way loop or Finish 1-Way`;
      } else if (loopCheck?.closed) {
        subtitle = `${activeTool.waypoints.length} waypoints · Closed circuit ready`;
      } else if (activeTool.waypoints.length > 0) {
        subtitle = `${activeTool.waypoints.length} waypoints · Tap to extend · Double-tap pin to remove`;
      } else {
        subtitle =
          activeTool.mode === 'bus'
            ? 'Tap starting point on road network'
            : 'Tap starting point on compatible built rail track at active depth tier';
      }
    } else if (activeTool.kind === 'branch_pick_end') {
      title = 'Select Existing Stop Along Trunk';
      subtitle = 'Tap trunk corridor tile to anchor branch start/end';
    } else if (activeTool.kind === 'branch_pick_diverge') {
      title = 'Select Diverge Point on Trunk';
      subtitle = 'Tap where the new branch splits off';
    } else if (activeTool.kind === 'branch_draw') {
      title = 'Drawing Route Branch';
      if (hasClosingPreview) {
        subtitle = `Auto-closing leg ready (+${activeTool.closingPreviewLeg!.length - 1} tiles) · Confirm?`;
      } else if (loopCheck?.closed && isSingleEndedMode && !isPhysicalCircuit) {
        subtitle = `${activeTool.waypoints.length} waypoints · Termini reached · Mirror Return for 2-way or Finish 1-Way`;
      } else if (loopCheck?.closed) {
        subtitle = `${activeTool.waypoints.length} waypoints · Termini certified & ready`;
      } else {
        subtitle = `${activeTool.waypoints.length} waypoints · Tap to extend · Double-tap pin to remove`;
      }
    }

    const isTrackSingleMode =
      activeTool.kind === 'build_track' && !isFreeformCurvedSpec(activeTool.specId);
    const isSweepingTool =
      (isTrackSingleMode && !activeTool.stretchMode) ||
      activeTool.kind === 'place_stops';
    const isDoneStyleTool =
      activeTool.kind === 'build_track' ||
      activeTool.kind === 'build_portal' ||
      activeTool.kind === 'build_ramp' ||
      activeTool.kind === 'build_station' ||
      activeTool.kind === 'build_station_shell' ||
      activeTool.kind === 'build_underground_station' ||
      activeTool.kind === 'build_island' ||
      activeTool.kind === 'build_loop' ||
      activeTool.kind === 'build_parkride' ||
      activeTool.kind === 'build_kiss_ride' ||
      activeTool.kind === 'build_bike_hub' ||
      activeTool.kind === 'upgrade_track' ||
      activeTool.kind === 'demolish' ||
      activeTool.kind === 'place_stops';

    const showSurfaceServiceSelector =
      activeTool.kind === 'draw_route' &&
      (activeTool.mode === 'bus' || activeTool.mode === 'streetcar');

    return (
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-xl pointer-events-auto">
        <div
          style={cardModeStyle}
          className="border rounded-2xl px-3 py-2 flex flex-col gap-1.5"
        >
          {inlineToastBanner}
          <div
            className={`flex gap-1.5 ${
              isRouteDrawing
                ? 'flex-col items-stretch'
                : 'flex-wrap items-center justify-between'
            }`}
          >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: modeColor }}
              />
              <span>{title}</span>
            </div>
            <div
              className={`text-[11px] leading-snug ${
                hasClosingPreview ? 'text-amber-300 font-semibold' : 'text-sky-300'
              }`}
            >
              {subtitle}
            </div>
            {activeTool.kind === 'build_station' && (
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateStationTool({ ...activeTool, platformLayout: 'island' })
                  }
                  className={`min-h-[28px] px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${
                    (activeTool.platformLayout || 'island') === 'island'
                      ? 'bg-sky-600/30 border-sky-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Centre Island Platform
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateStationTool({ ...activeTool, platformLayout: 'side' })
                  }
                  className={`min-h-[28px] px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${
                    activeTool.platformLayout === 'side'
                      ? 'bg-amber-600/30 border-amber-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Outer Side Platforms
                </button>
              </div>
            )}
            {activeTool.kind === 'build_island' && (
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateIslandTool({ ...activeTool, tier: 0 })
                  }
                  className={`min-h-[28px] px-2 py-1 rounded-md border text-[11px] font-bold transition ${
                    (activeTool.tier ?? 0) === 0
                      ? 'bg-sky-600/30 border-sky-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Surface (0)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateIslandTool({ ...activeTool, tier: 1 })
                  }
                  className={`min-h-[28px] px-2 py-1 rounded-md border text-[11px] font-bold transition ${
                    activeTool.tier === 1
                      ? 'bg-sky-600/30 border-sky-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Elevated (+1)
                </button>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateIslandTool({ ...activeTool, islandType: 'side_pills' })
                  }
                  className={`min-h-[28px] px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${
                    (activeTool.islandType || 'side_pills') === 'side_pills'
                      ? 'bg-amber-600/30 border-amber-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Side Platforms
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateIslandTool({ ...activeTool, islandType: 'centre_island' })
                  }
                  className={`min-h-[28px] px-2.5 py-1 rounded-md border text-[11px] font-bold transition ${
                    activeTool.islandType === 'centre_island'
                      ? 'bg-orange-600/30 border-orange-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Centre Island (LRT · Both Doors)
                </button>
              </div>
            )}
            {showSurfaceServiceSelector && activeTool.kind === 'draw_route' && (
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {(
                  [
                    { type: 'Local', label: 'Local Day', activeCls: 'bg-rose-600/25 border-rose-400 text-rose-100', boxCls: 'bg-rose-500 border-rose-300' },
                    { type: 'Express', label: 'Express', activeCls: 'bg-emerald-600/25 border-emerald-400 text-emerald-100', boxCls: 'bg-emerald-500 border-emerald-300' },
                    { type: 'Night', label: 'Overnight', activeCls: 'bg-indigo-600/25 border-indigo-400 text-indigo-100', boxCls: 'bg-indigo-500 border-indigo-300' },
                  ] as const
                ).map((opt) => {
                  const checked = activeTool.serviceType === opt.type;
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => onChangeDrawServiceType(opt.type)}
                      className={`min-h-[28px] px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1.5 transition ${
                        checked
                          ? opt.activeCls
                          : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center ${
                          checked ? opt.boxCls : 'bg-slate-900 border-slate-500'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className={`flex flex-wrap items-center gap-1.5 max-w-full ${
              isRouteDrawing
                ? 'w-full justify-end pt-1 border-t border-slate-800/80'
                : 'justify-end'
            }`}
          >
            {(activeTool.kind === 'build_portal' || activeTool.kind === 'build_ramp') && (() => {
              const dirSpec = DIRS_4[rampDirIdx];
              const portalReady =
                activeTool.ghostX !== undefined &&
                activeTool.ghostY !== undefined &&
                inBounds(activeTool.ghostX, activeTool.ghostY) &&
                inBounds(activeTool.ghostX + dirSpec.dx, activeTool.ghostY + dirSpec.dy);
              return (
                <>
                  <button
                    type="button"
                    onClick={onRotateRampDir}
                    className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Rotate Dir</span>
                  </button>
                  <button
                    type="button"
                    disabled={!portalReady || !onConfirmPortalGhost}
                    onClick={onConfirmPortalGhost}
                    className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>Confirm</span>
                  </button>
                </>
              );
            })()}

            {activeTool.kind === 'build_loop' && (activeTool.shape || '1x1') === '1x2' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateLoopTool({
                    ...activeTool,
                    orientation: (activeTool.orientation || 'H') === 'H' ? 'V' : 'H',
                  })
                }
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate ({activeTool.orientation || 'H'})</span>
              </button>
            )}

            {isTrackSingleMode && activeTool.kind === 'build_track' && (
              <>
                <button
                  type="button"
                  onClick={onUndoTrackTile}
                  disabled={!activeTool.undoStack || activeTool.undoStack.length === 0}
                  className="min-h-[34px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo Tile</span>
                </button>
                {activeTool.stretchMode && activeTool.stretchStart && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackTool({
                        ...activeTool,
                        stretchStart: null,
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-500/50 text-xs font-bold text-sky-300"
                    title="Clear current start anchor so you can begin a separate stretch"
                  >
                    Detach Anchor
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTrackTool({
                      ...activeTool,
                      stretchMode: !activeTool.stretchMode,
                      stretchStart: null,
                    })
                  }
                  className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 ${
                    activeTool.stretchMode
                      ? 'bg-amber-600 border-amber-400 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>Point-to-Point</span>
                </button>
              </>
            )}

            {isSweepingTool && (
              <button
                type="button"
                onClick={onToggleDragBuild}
                className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 ${
                  dragBuildEnabled
                    ? 'bg-sky-600 border-sky-400 text-white'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                <span>Drag Sweep</span>
              </button>
            )}

            {isRouteDrawing && hasClosingPreview && (
              <>
                <button
                  type="button"
                  onClick={onDiscardClosingLeg}
                  className="min-h-[34px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={onConfirmClosingLeg}
                  className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirm Loop</span>
                </button>
              </>
            )}

            {isRouteDrawing && !hasClosingPreview && (
              <>
                <button
                  type="button"
                  onClick={onUndoRouteWaypoint}
                  disabled={activeTool.waypoints.length === 0}
                  className="min-h-[34px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold text-slate-200 flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>

                {showOnlyFinish ? (
                  <button
                    type="button"
                    onClick={onFinishRoute}
                    disabled={activeTool.previewPath.length < 2}
                    className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Finish Route</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onMirrorReturnRoute}
                      disabled={activeTool.previewPath.length < 2}
                      className="min-h-[34px] px-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center gap-1"
                      title="Return along opposite direction of the drawn corridor back to Waypoint #1"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Mirror Return</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAutoFinishRoute}
                      disabled={activeTool.previewPath.length < 2}
                      className="min-h-[34px] px-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center gap-1"
                      title="Find shortest legal closing loop back to Waypoint #1"
                    >
                      <CornerDownLeft className="w-3.5 h-3.5" />
                      <span>Close Ring</span>
                    </button>
                    <button
                      type="button"
                      onClick={onFinishRoute}
                      disabled={activeTool.previewPath.length < 2}
                      className={`min-h-[34px] px-2.5 rounded-xl disabled:opacity-40 text-xs flex items-center gap-1 ${
                        loopCheck?.closed
                          ? 'bg-emerald-600 hover:bg-emerald-500 font-extrabold text-white'
                          : 'bg-slate-800 hover:bg-slate-700 border border-slate-600 font-bold text-slate-200'
                      }`}
                      title={
                        loopCheck?.closed
                          ? 'Save as 1-way service between certified termini'
                          : 'Save open-ended draft (fleet assignment locked until closed)'
                      }
                    >
                      {loopCheck?.closed && <Check className="w-3.5 h-3.5" />}
                      <span>{loopCheck?.closed ? 'Finish 1-Way' : 'Save Open'}</span>
                    </button>
                  </>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onCancelTool}
              className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap ${
                isDoneStyleTool
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                  : 'bg-rose-950/80 hover:bg-rose-900 border-rose-500/40 text-rose-200'
              }`}
            >
              {isDoneStyleTool ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <X className="w-3.5 h-3.5" />
              )}
              <span>{isDoneStyleTool ? 'Done' : 'Cancel'}</span>
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
