import React from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  GameState,
  INFRA_SPECS,
} from '../../types/game';
import { canPlaceDepotAt } from '../../engine/simulation';
import {
  areTiles8Contiguous,
  computeBusTerminalDraftDeltaCost,
  getSlotsPerBayTile,
  getTerminalAbuttingEdges,
} from '../../engine/terminals';
import { Check, RotateCw, Undo2, X } from 'lucide-react';
import { NumericInput } from '../NumericInput';
import {
  findTrackWideningSpan,
  isFreeformCurvedSpec,
  planCurvedCorridor,
} from '../../engine/trackCurves';

interface TrackAndProjectPlacementCardsProps {
  gameState: GameState;
  activeTool: ActiveTool;
  isSandbox: boolean;
  modeColor: string;
  cardModeStyle: React.CSSProperties;
  inlineToastBanner: React.ReactNode;
  onCancelTool: () => void;
  onRotateDepotGhost: () => void;
  onConfirmDepotGhost: () => void;
  onUpdateBusTerminal: (next: Extract<ActiveTool, { kind: 'build_bus_terminal' }>) => void;
  onUndoBusTerminalTile: () => void;
  onConfirmBusTerminal: () => void;
  onUndoCorridorWaypoint: () => void;
  onUpdateTrackTool: (next: Extract<ActiveTool, { kind: 'build_track' }>) => void;
  onUpdateSuggestRowStops: (next: Extract<ActiveTool, { kind: 'suggest_row_stops' }>) => void;
  onRecomputeSuggestRowStops: (minM: number, maxM: number) => void;
  onConfirmSuggestRowStops: () => void;
  onConfirmCorridorTrack: () => void;
  onConfirmTrackWidening: () => void;
  onSelectUpgradeTrack?: (specId: 'upgrade_crossover' | 'upgrade_tail_track') => void;
}

const CrossoverChipIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 18 12" fill="none" className={className} aria-hidden="true">
    <path d="M1 3h16M1 9h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M5 3l8 6M13 3L5 9" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const TailTrackChipIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 18 12" fill="none" className={className} aria-hidden="true">
    <path d="M1 3h11M1 9h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M12 6h5M17 3.5v5" stroke="#34d399" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const TrackAndProjectPlacementCards: React.FC<TrackAndProjectPlacementCardsProps> = ({
  gameState,
  activeTool,
  isSandbox,
  modeColor,
  cardModeStyle,
  inlineToastBanner,
  onCancelTool,
  onRotateDepotGhost,
  onConfirmDepotGhost,
  onUpdateBusTerminal,
  onUndoBusTerminalTile,
  onConfirmBusTerminal,
  onUndoCorridorWaypoint,
  onUpdateTrackTool,
  onUpdateSuggestRowStops,
  onRecomputeSuggestRowStops,
  onConfirmSuggestRowStops,
  onConfirmCorridorTrack,
  onConfirmTrackWidening,
  onSelectUpgradeTrack,
}) => {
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
                  Tap stations, open stubs, or terrain waypoints for smooth curves (drag pins to adjust).{' '}
                  <span className="text-slate-400">
                    +XO = crossover switch · +TT = tail-track pocket stub.
                  </span>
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

          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            {onSelectUpgradeTrack && (s?.mode === 'subway' || s?.mode === 'lrt') ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectUpgradeTrack('upgrade_crossover')}
                  title="+XO: Place Crossover Switch (✕) so trains can reverse direction"
                  aria-label="Place Crossover Switch"
                  className="min-h-[30px] px-1.5 rounded-lg border border-amber-400/45 bg-[#231d10] hover:bg-[#332914] text-amber-200 inline-flex items-center gap-1 text-[10px] font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <CrossoverChipIcon className="w-3.5 h-2.5" />
                  <span>+XO</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectUpgradeTrack('upgrade_tail_track')}
                  title="+TT: Place Tail / Pocket Track Stub (auto-crossover) for terminus turnbacks"
                  aria-label="Place Tail Track Stub"
                  className="min-h-[30px] px-1.5 rounded-lg border border-emerald-400/45 bg-[#0f241c] hover:bg-[#16362a] text-emerald-200 inline-flex items-center gap-1 text-[10px] font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <TailTrackChipIcon className="w-3.5 h-2.5" />
                  <span>+TT</span>
                </button>
              </div>
            ) : (
              <span />
            )}

            <div className="flex items-center justify-end gap-1.5 flex-nowrap ml-auto">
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
                ariaLabel="Minimum ROW stop spacing metres"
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
                ariaLabel="Maximum ROW stop spacing metres"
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

  return null;
};
