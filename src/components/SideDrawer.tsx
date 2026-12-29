import React, { useRef, useState } from 'react';
import {
  ActiveTool,
  DrawerKey,
  GameState,
  SysMapFilter,
  TransitMode,
  TransitRoute,
} from '../types/game';
import { GripHorizontal, X } from 'lucide-react';
import { RoutesPanel } from './panels/RoutesPanel';
import { BuildNetworkPanel } from './panels/BuildNetworkPanel';
import { DepotsPanel } from './panels/DepotsPanel';
import { SystemMapPanel } from './panels/SystemMapPanel';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { getModeBuildColor, hexToRgba } from '../utils/format';
import { FleetPeriod } from '../engine/fleetMix';
import { ProjectPhaseItemKind } from '../engine/projects';
import { HardSwitchKey } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';

interface SideDrawerProps {
  activeDrawer: DrawerKey;
  onClose: () => void;
  gameState: GameState;
  hudPulse?: number;
  activeTool: ActiveTool;
  onSelectTool: (tool: ActiveTool) => void;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  focusedDivisionId: string | null;
  sysMapFilter: SysMapFilter;
  onSelectRoute: (id: string | null) => void;
  onStartDrawRoute: (mode: TransitMode) => void;
  onStartBranchRoute: (trunkId: string, keepStart: boolean) => void;
  onCopyAsExpress: (routeId: string) => void;
  onCopyAsOvernight: (routeId: string) => void;
  onToggleShowStops: (routeId: string) => void;
  onStartPlaceStops: (routeId: string) => void;
  onUpdateRoute: (
    routeId: string,
    patch: Partial<TransitRoute>,
    opts?: { notifySave?: boolean }
  ) => void;
  onRegenerateStops: (routeId: string) => void;
  onSetRouteAllocation: (
    routeId: string,
    depotId: string,
    specId: string,
    period: FleetPeriod,
    nextQty: number
  ) => void;
  onDispatchFleet: (routeId: string, qty?: number, specId?: string) => void;
  onReturnFleet: (routeId: string, specId?: string, qty?: number) => void;
  onDeleteRoute: (routeId: string) => void;
  onLocateTile: (x: number, y: number) => void;
  onFocusDivision: (id: string | null) => void;
  onSpawnDepotGhost: (specId: string) => void;
  onRenameDepot: (depotId: string, name: string) => void;
  onBuyVehicles: (depotId: string, specId: string, qty: number) => void;
  onSellVehicle: (depotId: string, specId: string) => void;
  onSetSysMapFilter: (f: SysMapFilter) => void;
  onOpenScheduleOverview: () => void;
  onReopenMandatedRoute: (routeId: string) => void;
  activeDraftPhaseIdx: number;
  onStartDraftProject: (mode: TransitMode) => void;
  onExitDraftMode: () => void;
  onSelectDraftPhaseIdx: (idx: number) => void;
  onAddPhaseToProject: (projectId: string) => void;
  onSplitProjectIntoPhases: (projectId: string) => void;
  onMoveProjectItemToPhase: (
    projectId: string,
    kind: ProjectPhaseItemKind,
    itemId: string,
    targetPhaseIdx: number,
    stationId?: string
  ) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onFinalizeProject: (projectId: string) => void;
  onDiscardProject: (projectId: string) => void;
  onLocateProject: (projectId: string) => void;
  onStartSuggestRowStops: (mode: 'streetcar' | 'lrt', tier: 0 | 1) => void;
}

const DRAWER_TITLES: Record<Exclude<DrawerKey, null>, string> = {
  routes: 'Routes & Corridors',
  infra: 'Transit Infrastructure',
  depots: 'Depot Overview',
  sysmap: 'System Map',
};

export const SideDrawer: React.FC<SideDrawerProps> = (props) => {
  const { activeDrawer, onClose } = props;
  const asideRef = useRef<HTMLElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(asideRef, activeDrawer);
  const [hasUnsavedRouteEdits, setHasUnsavedRouteEdits] = useState(false);
  const [closePromptToken, setClosePromptToken] = useState(0);

  if (!activeDrawer) return null;

  const activeDraftMode: TransitMode | null =
    activeDrawer === 'infra' && props.gameState.activeDraftProjectId
      ? props.gameState.projects.find(
          (p) => p.id === props.gameState.activeDraftProjectId && p.status === 'drafting'
        )?.mode || null
      : null;
  const activeModeColor = activeDraftMode
    ? getModeBuildColor(props.gameState.settings, activeDraftMode)
    : null;

  return (
    <aside
      ref={asideRef}
      style={{
        ...dragStyle,
        background:
          'linear-gradient(160deg, var(--mc-gunmetal-top) 0%, var(--mc-gunmetal-bottom) 100%)',
        boxShadow: activeModeColor
          ? `0 22px 48px rgba(0,0,0,0.68), inset 0 1px 0 ${hexToRgba(activeModeColor, 0.42)}`
          : '0 22px 48px rgba(0,0,0,0.68), inset 0 1px 0 var(--mc-gunmetal-bevel)',
        ...(activeModeColor
          ? {
              borderColor: hexToRgba(activeModeColor, 0.72),
            }
          : {}),
      }}
      aria-label={DRAWER_TITLES[activeDrawer]}
      className="fixed z-30 left-2.5 right-2.5 bottom-[78px] sm:right-auto sm:left-4 sm:top-[72px] sm:bottom-[82px] sm:w-[396px] max-h-[56vh] sm:max-h-none border border-zinc-950/90 rounded-2xl flex flex-col overflow-hidden"
    >
      {/* Draggable Header */}
      <div
        {...dragHandleProps}
        style={
          activeModeColor
            ? {
                background: `linear-gradient(135deg, ${hexToRgba(activeModeColor, 0.24)}, rgba(16, 20, 26, 0.96))`,
                borderBottomColor: hexToRgba(activeModeColor, 0.42),
              }
            : {
                background:
                  'linear-gradient(180deg, rgba(16, 20, 26, 0.94) 0%, rgba(12, 16, 22, 0.98) 100%)',
              }
        }
        className="px-4 py-3 border-b border-zinc-950/85 flex items-center justify-between gap-2 shrink-0 cursor-move touch-none select-none"
        title="Drag header to move window"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-zinc-400 shrink-0" />
          {activeModeColor && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeModeColor }}
            />
          )}
          <h2
            className="text-sm font-extrabold tracking-tight text-white truncate"
            style={activeModeColor ? undefined : ENGRAVED_ON_GUNMETAL_STYLE}
          >
            {DRAWER_TITLES[activeDrawer]}
          </h2>
        </div>
        <HardSwitchKey
          tone="dark"
          compact
          onClick={() => {
            if (activeDrawer === 'routes' && hasUnsavedRouteEdits) {
              setClosePromptToken((n) => n + 1);
            } else {
              onClose();
            }
          }}
          className="min-w-[36px] min-h-[36px] !px-2 shrink-0"
          aria-label="Close Drawer"
        >
          <X className="w-4 h-4" />
        </HardSwitchKey>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
        {activeDrawer === 'routes' && (
          <RoutesPanel
            gameState={props.gameState}
            hudPulse={props.hudPulse}
            selectedRouteId={props.selectedRouteId}
            highlightRouteStopsId={props.highlightRouteStopsId}
            onSelectRoute={props.onSelectRoute}
            onStartDrawRoute={props.onStartDrawRoute}
            onStartBranchRoute={props.onStartBranchRoute}
            onCopyAsExpress={props.onCopyAsExpress}
            onCopyAsOvernight={props.onCopyAsOvernight}
            onToggleShowStops={props.onToggleShowStops}
            onStartPlaceStops={props.onStartPlaceStops}
            onUpdateRoute={props.onUpdateRoute}
            onRegenerateStops={props.onRegenerateStops}
            onSetRouteAllocation={props.onSetRouteAllocation}
            onDispatchFleet={props.onDispatchFleet}
            onReturnFleet={props.onReturnFleet}
            onDeleteRoute={props.onDeleteRoute}
            onLocateTile={props.onLocateTile}
            onOpenScheduleOverview={props.onOpenScheduleOverview}
            onReopenMandatedRoute={props.onReopenMandatedRoute}
            onDirtyChange={setHasUnsavedRouteEdits}
            closePromptToken={closePromptToken}
            onExitDrawer={() => {
              setHasUnsavedRouteEdits(false);
              onClose();
            }}
          />
        )}

        {activeDrawer === 'infra' && (
          <BuildNetworkPanel
            gameState={props.gameState}
            activeTool={props.activeTool}
            activeDraftPhaseIdx={props.activeDraftPhaseIdx}
            onSelectTool={props.onSelectTool}
            onStartDraftProject={props.onStartDraftProject}
            onExitDraftMode={props.onExitDraftMode}
            onSelectDraftPhaseIdx={props.onSelectDraftPhaseIdx}
            onAddPhaseToProject={props.onAddPhaseToProject}
            onSplitProjectIntoPhases={props.onSplitProjectIntoPhases}
            onMoveProjectItemToPhase={props.onMoveProjectItemToPhase}
            onRenameProject={props.onRenameProject}
            onFinalizeProject={props.onFinalizeProject}
            onDiscardProject={props.onDiscardProject}
            onLocateProject={props.onLocateProject}
            onLocateTile={props.onLocateTile}
            onStartSuggestRowStops={props.onStartSuggestRowStops}
          />
        )}

        {activeDrawer === 'depots' && (
          <DepotsPanel
            gameState={props.gameState}
            focusedDivisionId={props.focusedDivisionId}
            onFocusDivision={props.onFocusDivision}
            onSpawnDepotGhost={props.onSpawnDepotGhost}
            onRenameDepot={props.onRenameDepot}
            onLocateDepot={props.onLocateTile}
            onBuyVehicles={props.onBuyVehicles}
            onSellVehicle={props.onSellVehicle}
          />
        )}

        {activeDrawer === 'sysmap' && (
          <SystemMapPanel
            gameState={props.gameState}
            sysMapFilter={props.sysMapFilter}
            onSetFilter={props.onSetSysMapFilter}
          />
        )}
      </div>
    </aside>
  );
};
