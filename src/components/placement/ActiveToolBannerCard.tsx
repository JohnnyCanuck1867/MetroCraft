import React from 'react';
import {
  ActiveTool,
  DIRS_4,
  GameState,
  INFRA_SPECS,
  RouteServiceType,
} from '../../types/game';
import { inBounds } from '../../engine/cityGenerator';
import { isRouteClosedLoop } from '../../engine/pathfinding';
import { getDepotReachableRailCoordSet } from '../../engine/railConnectivity';
import { getDivisionStats } from '../../engine/simulation';
import { ArrowLeftRight, Check, CornerDownLeft, RotateCw, Route, Undo2, X, Hand } from 'lucide-react';
import { isFreeformCurvedSpec } from '../../engine/trackCurves';

interface ActiveToolBannerCardProps {
  gameState: GameState;
  activeTool: NonNullable<ActiveTool>;
  isSandbox: boolean;
  modeColor: string;
  cardModeStyle: React.CSSProperties;
  inlineToastBanner: React.ReactNode;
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
  onConfirmPortalGhost?: () => void;
  onUndoTrackTile: () => void;
  onUpdateTrackTool: (next: Extract<ActiveTool, { kind: 'build_track' }>) => void;
  onUpdateIslandTool: (next: Extract<ActiveTool, { kind: 'build_island' }>) => void;
  onUpdateLoopTool: (next: Extract<ActiveTool, { kind: 'build_loop' }>) => void;
  onUpdateStationTool: (next: Extract<ActiveTool, { kind: 'build_station' }>) => void;
}

export const ActiveToolBannerCard: React.FC<ActiveToolBannerCardProps> = ({
  gameState,
  activeTool,
  isSandbox,
  modeColor,
  cardModeStyle,
  inlineToastBanner,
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
  onConfirmPortalGhost,
  onUndoTrackTile,
  onUpdateTrackTool,
  onUpdateIslandTool,
  onUpdateLoopTool,
  onUpdateStationTool,
}) => {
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
            isRouteDrawing || activeTool.kind === 'build_portal' || activeTool.kind === 'build_ramp'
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
          {(activeTool.kind === 'draw_route' || activeTool.kind === 'branch_draw') &&
            (activeTool.mode === 'streetcar' ||
              activeTool.mode === 'lrt' ||
              activeTool.mode === 'subway') &&
            (() => {
              const mode = activeTool.mode;
              const prefix = mode === 'streetcar' ? 'sc' : mode === 'lrt' ? 'lrt' : 'sub';
              const modeDepots = gameState.depots.filter((d) =>
                d.specId.startsWith(prefix)
              );
              const wps = activeTool.waypoints;
              let linkedDepotName: string | null = null;
              let linkedFreeSp = 0;
              if (modeDepots.length > 0 && wps.length > 0) {
                for (const d of modeDepots) {
                  const reach = getDepotReachableRailCoordSet(gameState, d, mode);
                  const touches = wps.some((wp) => reach.has(`${wp.x},${wp.y}`));
                  if (touches) {
                    const ds = getDivisionStats(d);
                    linkedDepotName = d.name;
                    linkedFreeSp = Math.max(0, +(ds.maxSlots - ds.usedSlots).toFixed(1));
                    break;
                  }
                }
              }
              const yardLabel = mode === 'streetcar' ? 'carhouse' : 'yard';
              const isLinked = Boolean(linkedDepotName);
              const text =
                modeDepots.length === 0
                  ? `No ${mode} ${yardLabel} built yet`
                  : wps.length === 0
                    ? `${modeDepots.length} ${yardLabel}${modeDepots.length === 1 ? '' : 's'} ready · tap track to check link`
                    : isLinked
                      ? `Linked: ${linkedDepotName} (${linkedFreeSp} sp. free)`
                      : `No reachable ${mode} ${yardLabel} from this route`;
              return (
                <div
                  className={`mt-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                    isLinked
                      ? 'border-emerald-500/45 bg-emerald-950/70 text-emerald-300'
                      : wps.length === 0 && modeDepots.length > 0
                        ? 'border-slate-600/60 bg-slate-900/80 text-slate-300'
                        : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isLinked
                        ? 'bg-emerald-400'
                        : wps.length === 0 && modeDepots.length > 0
                          ? 'bg-slate-400'
                          : 'bg-amber-400'
                    }`}
                  />
                  <span className="truncate">{text}</span>
                </div>
              );
            })()}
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
            isRouteDrawing || activeTool.kind === 'build_portal' || activeTool.kind === 'build_ramp'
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
};
