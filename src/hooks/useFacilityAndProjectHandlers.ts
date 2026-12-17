import React from 'react';
import {
  ActiveTool,
  DrawerKey,
  ElevationKey,
  GameState,
} from '../types/game';
import { CameraState } from '../engine/renderer';
import { StationOverlayData, TerminalOverlayData } from '../components/TerminalOverlays';
import { StopClusterOverlayData } from '../components/CurbStopOverlays';
import { LoopOrIslandOverlayData } from '../components/InlineFacilityRename';
import { useDepotAndPortalHandlers } from './facility/useDepotAndPortalHandlers';
import { useTerminalHandlers } from './facility/useTerminalHandlers';
import { useStationAndRowHandlers } from './facility/useStationAndRowHandlers';
import { useProjectAndCorridorHandlers } from './facility/useProjectAndCorridorHandlers';

interface UseFacilityAndProjectHandlersDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  camRef: React.MutableRefObject<CameraState>;
  activeElevationView: ElevationKey;
  activeDraftPhaseIdx: number;
  rampDirIdx: number;
  setActiveDrawer: React.Dispatch<React.SetStateAction<DrawerKey>>;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setFocusedDivisionId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveDraftPhaseIdx: React.Dispatch<React.SetStateAction<number>>;
  setHoveredTerminal: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  setTerminalPopover: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  setStationPopover: React.Dispatch<React.SetStateAction<StationOverlayData | null>>;
  setStopPopover: React.Dispatch<React.SetStateAction<StopClusterOverlayData | null>>;
  setLoopOrIslandPopover: React.Dispatch<React.SetStateAction<LoopOrIslandOverlayData | null>>;
  handleLocateTile: (x: number, y: number) => void;
  chargeCapital: (
    st: GameState,
    costM: number,
    category: 'infra' | 'vehicles',
    label: string
  ) => boolean;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useFacilityAndProjectHandlers({
  gameStateRef,
  activeToolRef,
  camRef,
  activeElevationView,
  activeDraftPhaseIdx,
  rampDirIdx,
  setActiveDrawer,
  setActiveTool,
  setDragBuildEnabled,
  setFocusedDivisionId,
  setActiveDraftPhaseIdx,
  setHoveredTerminal,
  setTerminalPopover,
  setStationPopover,
  setStopPopover,
  setLoopOrIslandPopover,
  handleLocateTile,
  chargeCapital,
  showToast,
  syncHud,
}: UseFacilityAndProjectHandlersDeps) {
  const depotAndPortal = useDepotAndPortalHandlers({
    gameStateRef,
    activeToolRef,
    camRef,
    activeDraftPhaseIdx,
    rampDirIdx,
    setActiveDrawer,
    setActiveTool,
    setDragBuildEnabled,
    setFocusedDivisionId,
    chargeCapital,
    showToast,
    syncHud,
  });

  const terminalOps = useTerminalHandlers({
    gameStateRef,
    activeToolRef,
    activeDraftPhaseIdx,
    setActiveDrawer,
    setActiveTool,
    setDragBuildEnabled,
    setHoveredTerminal,
    setTerminalPopover,
    chargeCapital,
    showToast,
    syncHud,
  });

  const stationAndRow = useStationAndRowHandlers({
    gameStateRef,
    activeToolRef,
    activeDraftPhaseIdx,
    setActiveDrawer,
    setActiveTool,
    setDragBuildEnabled,
    setStationPopover,
    setStopPopover,
    setLoopOrIslandPopover,
    chargeCapital,
    showToast,
    syncHud,
  });

  const projectAndCorridor = useProjectAndCorridorHandlers({
    gameStateRef,
    activeToolRef,
    activeElevationView,
    activeDraftPhaseIdx,
    setActiveTool,
    setDragBuildEnabled,
    setActiveDraftPhaseIdx,
    handleLocateTile,
    chargeCapital,
    showToast,
    syncHud,
  });

  return {
    ...depotAndPortal,
    ...terminalOps,
    ...stationAndRow,
    ...projectAndCorridor,
  };
}
