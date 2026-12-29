import React from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  GameState,
  INFRA_SPECS,
  RouteServiceType,
  TransitMode,
} from '../types/game';
import { getModeBuildColor, hexToRgba } from '../utils/format';
import { StationBoxEditor } from './StationBoxEditor';
import { CutawayStationEditor } from './station/cutaway/CutawayStationEditor';
import { CutawayCommitPayload, isCutawayEditTool } from './station/cutaway/cutawayUiHelpers';
import { isFreeformCurvedSpec } from '../engine/trackCurves';
import { TrackAndProjectPlacementCards } from './placement/TrackAndProjectPlacementCards';
import { ActiveToolBannerCard } from './placement/ActiveToolBannerCard';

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
  onCommitCutawayStation?: (payload: CutawayCommitPayload) => void;
  onSwitchProjectStation?: (stationId: string) => void;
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
  onSelectUpgradeTrack?: (specId: 'upgrade_crossover' | 'upgrade_tail_track') => void;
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
  onCommitCutawayStation,
  onSwitchProjectStation,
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
  onSelectUpgradeTrack,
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

  // 0. 3D Station Box / Sandbox Isometric Cutaway Builder
  if (activeTool?.kind === 'edit_station_box') {
    if (isCutawayEditTool(gameState, activeTool) && onCommitCutawayStation) {
      return (
        <CutawayStationEditor
          gameState={gameState}
          tool={activeTool}
          isDrafting={Boolean(gameState.activeDraftProjectId)}
          inlineToast={inlineToast}
          onCommit={onCommitCutawayStation}
          onSwitchProjectStation={onSwitchProjectStation}
          onCancel={onCancelTool}
        />
      );
    }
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

  if (
    activeTool?.kind === 'build_bus_terminal' ||
    activeTool?.kind === 'build_depot' ||
    (activeTool?.kind === 'build_track' && isFreeformCurvedSpec(activeTool.specId)) ||
    (activeTool?.kind === 'upgrade_track' &&
      (activeTool.specId === 'upgrade_3track' || activeTool.specId === 'upgrade_4track')) ||
    activeTool?.kind === 'suggest_row_stops'
  ) {
    return (
      <TrackAndProjectPlacementCards
        gameState={gameState}
        activeTool={activeTool}
        isSandbox={isSandbox}
        modeColor={modeColor}
        cardModeStyle={cardModeStyle}
        inlineToastBanner={inlineToastBanner}
        onCancelTool={onCancelTool}
        onRotateDepotGhost={onRotateDepotGhost}
        onConfirmDepotGhost={onConfirmDepotGhost}
        onUpdateBusTerminal={onUpdateBusTerminal}
        onUndoBusTerminalTile={onUndoBusTerminalTile}
        onConfirmBusTerminal={onConfirmBusTerminal}
        onUndoCorridorWaypoint={onUndoCorridorWaypoint}
        onUpdateTrackTool={onUpdateTrackTool}
        onUpdateSuggestRowStops={onUpdateSuggestRowStops}
        onRecomputeSuggestRowStops={onRecomputeSuggestRowStops}
        onConfirmSuggestRowStops={onConfirmSuggestRowStops}
        onConfirmCorridorTrack={onConfirmCorridorTrack}
        onConfirmTrackWidening={onConfirmTrackWidening}
        onSelectUpgradeTrack={onSelectUpgradeTrack}
      />
    );
  }

  // 2. Active Track / Route / Demolish / Portal Banner
  if (activeTool) {
    return (
      <ActiveToolBannerCard
        gameState={gameState}
        activeTool={activeTool}
        isSandbox={isSandbox}
        modeColor={modeColor}
        cardModeStyle={cardModeStyle}
        inlineToastBanner={inlineToastBanner}
        rampDirIdx={rampDirIdx}
        dragBuildEnabled={dragBuildEnabled}
        onRotateRampDir={onRotateRampDir}
        onToggleDragBuild={onToggleDragBuild}
        onChangeDrawServiceType={onChangeDrawServiceType}
        onFinishRoute={onFinishRoute}
        onAutoFinishRoute={onAutoFinishRoute}
        onMirrorReturnRoute={onMirrorReturnRoute}
        onConfirmClosingLeg={onConfirmClosingLeg}
        onDiscardClosingLeg={onDiscardClosingLeg}
        onUndoRouteWaypoint={onUndoRouteWaypoint}
        onCancelTool={onCancelTool}
        onConfirmPortalGhost={onConfirmPortalGhost}
        onUndoTrackTile={onUndoTrackTile}
        onUpdateTrackTool={onUpdateTrackTool}
        onUpdateIslandTool={onUpdateIslandTool}
        onUpdateLoopTool={onUpdateLoopTool}
        onUpdateStationTool={onUpdateStationTool}
      />
    );
  }

  return null;
};
