import React from 'react';
import {
  ActiveTool,
  CapitalProject,
  ElevationKey,
  GameState,
  Station,
} from '../../types/game';
import { CurbStopCluster, CurbStopEntry } from '../../engine/pathfinding';
import { CameraState } from '../../engine/renderer';
import { StopClusterOverlayData } from '../../components/CurbStopOverlays';
import { DepotOverlayData } from '../../components/DepotOverlay';
import { LoopOrIslandOverlayData } from '../../components/InlineFacilityRename';
import {
  StationOverlayData,
  TerminalOverlayData,
  TrackTechOverlayData,
} from '../../components/TerminalOverlays';

export interface UseMapTileActionsDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  camRef: React.MutableRefObject<CameraState>;
  activeElevationView: ElevationKey;
  activeDraftPhaseIdx: number;
  rampDirIdx: number;
  selectedStopRef: { routeId: string; stopId: string } | null;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setSelectedStopRef: React.Dispatch<
    React.SetStateAction<{ routeId: string; stopId: string } | null>
  >;
  setHighlightRouteStopsId: React.Dispatch<React.SetStateAction<string | null>>;
  setHoveredStopCluster: React.Dispatch<React.SetStateAction<StopClusterOverlayData | null>>;
  setStopPopover: React.Dispatch<React.SetStateAction<StopClusterOverlayData | null>>;
  setHoveredTerminal: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  setTerminalPopover: React.Dispatch<React.SetStateAction<TerminalOverlayData | null>>;
  setStationPopover: React.Dispatch<React.SetStateAction<StationOverlayData | null>>;
  setDepotPopover: React.Dispatch<React.SetStateAction<DepotOverlayData | null>>;
  setTrackPopover: React.Dispatch<React.SetStateAction<TrackTechOverlayData | null>>;
  setLoopOrIslandPopover: React.Dispatch<React.SetStateAction<LoopOrIslandOverlayData | null>>;
  findCurbClusterAtWorld: (
    st: GameState,
    wx: number,
    wy: number
  ) => { cluster: CurbStopCluster; bestEntry: CurbStopEntry } | null;
  worldToScreen: (wx: number, wy: number) => { clientX: number; clientY: number };
  chargeCapital: (
    st: GameState,
    costM: number,
    category: 'infra' | 'vehicles',
    label: string
  ) => boolean;
  showToast: (msg: string) => void;
  syncHud: () => void;
  onOpenStationBoxEditor?: (stn: Station) => void;
}

export interface TileDraftFields {
  projectId?: string;
  phaseIdx?: number;
  constructionState: 'draft' | 'complete';
  isBlueprint: boolean;
}

export interface TileInspectContext {
  st: GameState;
  tx: number;
  ty: number;
  ti: number;
  wx?: number;
  wy?: number;
  activeElevationView: ElevationKey;
  setSelectedStopRef: UseMapTileActionsDeps['setSelectedStopRef'];
  setHoveredStopCluster: UseMapTileActionsDeps['setHoveredStopCluster'];
  setStopPopover: UseMapTileActionsDeps['setStopPopover'];
  setHoveredTerminal: UseMapTileActionsDeps['setHoveredTerminal'];
  setTerminalPopover: UseMapTileActionsDeps['setTerminalPopover'];
  setStationPopover: UseMapTileActionsDeps['setStationPopover'];
  setDepotPopover: UseMapTileActionsDeps['setDepotPopover'];
  setTrackPopover: UseMapTileActionsDeps['setTrackPopover'];
  setLoopOrIslandPopover: UseMapTileActionsDeps['setLoopOrIslandPopover'];
  findCurbClusterAtWorld: UseMapTileActionsDeps['findCurbClusterAtWorld'];
  worldToScreen: UseMapTileActionsDeps['worldToScreen'];
  showToast: UseMapTileActionsDeps['showToast'];
  onOpenStationBoxEditor?: UseMapTileActionsDeps['onOpenStationBoxEditor'];
}

export interface TileToolContext {
  st: GameState;
  tool: NonNullable<ActiveTool>;
  tx: number;
  ty: number;
  ti: number;
  wx?: number;
  wy?: number;
  isSweep: boolean;
  draftProj: CapitalProject | null;
  isDraft: boolean;
  draftFields: TileDraftFields;
  activeElevationView: ElevationKey;
  activeDraftPhaseIdx: number;
  rampDirIdx: number;
  selectedStopRef: { routeId: string; stopId: string } | null;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  camRef: React.MutableRefObject<CameraState>;
  lastTapInfoRef: React.MutableRefObject<{ time: number; wpIdx: number }>;
  lastTrackTapRef: React.MutableRefObject<{ time: number; key: string }>;
  setActiveTool: UseMapTileActionsDeps['setActiveTool'];
  setSelectedStopRef: UseMapTileActionsDeps['setSelectedStopRef'];
  setHighlightRouteStopsId: UseMapTileActionsDeps['setHighlightRouteStopsId'];
  chargeCapital: UseMapTileActionsDeps['chargeCapital'];
  showToast: UseMapTileActionsDeps['showToast'];
  syncHud: UseMapTileActionsDeps['syncHud'];
}
