import React from 'react';
import { ActiveTool, DrawerKey, GameState } from '../types/game';
import { TutorialModuleId, TutorialSession } from '../engine/tutorial';
import { TutorialTracker } from './TutorialTracker';
import { CurbStopOverlays } from './CurbStopOverlays';
import { DepotOverlay, DepotOverlayData } from './DepotOverlay';
import {
  LoopOrIslandOverlay,
  LoopOrIslandOverlayData,
} from './InlineFacilityRename';
import {
  StationOverlayData,
  StationOverlays,
  TerminalOverlays,
  TrackTechOverlayData,
  TrackTechOverlays,
} from './TerminalOverlays';

type CurbStopProps = React.ComponentProps<typeof CurbStopOverlays>;
type TerminalProps = React.ComponentProps<typeof TerminalOverlays>;
type StationProps = React.ComponentProps<typeof StationOverlays>;
type LoopProps = React.ComponentProps<typeof LoopOrIslandOverlay>;

export function applyToggleStopTerminus(
  st: GameState,
  stopPopover: CurbStopProps['stopPopover'],
  setStopPopover: React.Dispatch<React.SetStateAction<CurbStopProps['stopPopover']>>,
  syncHud: () => void,
  showToast: (msg: string) => void,
  routeId: string,
  stopId: string
) {
  const rt = (st.routes || []).find((r) => r.id === routeId);
  const stp = rt?.stops.find((s) => s.id === stopId);
  if (!rt || !stp) return;
  const nextVal = !Boolean(stp.isTerminus);
  if (nextVal) {
    stp.isTerminus = true;
  } else {
    delete stp.isTerminus;
  }
  const dirLbl = stopPopover?.dirLabel || '';
  setStopPopover((prev) => {
    if (!prev) return prev;
    const hasMatch = prev.cluster.entries.some(
      (e) => e.route.id === routeId && e.stop.id === stopId
    );
    if (!hasMatch) return prev;
    return {
      ...prev,
      cluster: {
        ...prev.cluster,
        entries: prev.cluster.entries.map((e) =>
          e.route.id === routeId && e.stop.id === stopId
            ? { ...e, stop: { ...e.stop, isTerminus: nextVal || undefined } }
            : e
        ),
      },
    };
  });
  syncHud();
  const rtTag = `#${rt.num}${rt.branchLetter || ''}`;
  showToast(
    nextVal
      ? `Marked ${dirLbl ? `${dirLbl} ` : ''}stop on ${rtTag} as Terminus.`
      : `Removed Terminus from ${dirLbl ? `${dirLbl} ` : ''}stop on ${rtTag}.`
  );
}

interface AppMapOverlaysProps {
  gameState: GameState;
  activeTool: ActiveTool;
  toastMsg: string | null;
  tutorialSession: TutorialSession | null;
  hoveredStopCluster: CurbStopProps['hoveredStopCluster'];
  stopPopover: CurbStopProps['stopPopover'];
  hoveredTerminal: TerminalProps['hoveredTerminal'];
  terminalPopover: TerminalProps['terminalPopover'];
  stationPopover: StationOverlayData | null;
  depotPopover: DepotOverlayData | null;
  loopOrIslandPopover: LoopOrIslandOverlayData | null;
  trackPopover: TrackTechOverlayData | null;
  onLocateTile: (tx: number, ty: number) => void;
  onSwitchTutorialModule: (moduleId: TutorialModuleId) => void;
  onSkipTutorialStep: () => void;
  onExitTutorial: () => void;
  setStopPopover: (v: CurbStopProps['stopPopover']) => void;
  setTerminalPopover: (v: TerminalProps['terminalPopover']) => void;
  setStationPopover: (v: StationOverlayData | null) => void;
  setDepotPopover: (v: DepotOverlayData | null) => void;
  setLoopOrIslandPopover: (v: LoopOrIslandOverlayData | null) => void;
  setTrackPopover: (v: TrackTechOverlayData | null) => void;
  setSelectedRouteId: (id: string | null) => void;
  setHighlightRouteStopsId: (id: string | null) => void;
  setFocusedDivisionId: (id: string | null) => void;
  setActiveDrawer: (d: DrawerKey) => void;
  onRenameStopCluster: CurbStopProps['onRenameStopCluster'];
  onToggleStopTerminus: CurbStopProps['onToggleStopTerminus'];
  onExpandTerminal: TerminalProps['onExpandTerminal'];
  onRenameTerminal: TerminalProps['onRenameTerminal'];
  onUpdateTerminalSpeedLimit: TerminalProps['onUpdateTerminalSpeedLimit'];
  onBuyTerminalWashroom: TerminalProps['onBuyTerminalWashroom'];
  onBuyTerminalRetail: TerminalProps['onBuyTerminalRetail'];
  onRenameStation: StationProps['onRenameStation'];
  onBuyStationWashroom: StationProps['onBuyStationWashroom'];
  onBuyStationRetail: StationProps['onBuyStationRetail'];
  onBuyStationBikeRacks: StationProps['onBuyStationBikeRacks'];
  onStartBuildBikeHub: StationProps['onStartBuildBikeHub'];
  onToggleStationBusker: StationProps['onToggleStationBusker'];
  onToggleAboveGroundPlatformLayout: StationProps['onToggleAboveGroundPlatformLayout'];
  onOpenStationBoxEditor: StationProps['onOpenStationBoxEditor'];
  onRenameLoopOrIsland: LoopProps['onRename'];
  onRenameDepot: (depotId: string, name: string) => void;
  onBuyVehicles: (depotId: string, specId: string, qty: number) => void;
  onSellVehicle: (depotId: string, specId: string) => void;
}

export const AppMapOverlays: React.FC<AppMapOverlaysProps> = ({
  gameState,
  activeTool,
  toastMsg,
  tutorialSession,
  hoveredStopCluster,
  stopPopover,
  hoveredTerminal,
  terminalPopover,
  stationPopover,
  depotPopover,
  loopOrIslandPopover,
  trackPopover,
  onLocateTile,
  onSwitchTutorialModule,
  onSkipTutorialStep,
  onExitTutorial,
  setStopPopover,
  setTerminalPopover,
  setStationPopover,
  setDepotPopover,
  setLoopOrIslandPopover,
  setTrackPopover,
  setSelectedRouteId,
  setHighlightRouteStopsId,
  setFocusedDivisionId,
  setActiveDrawer,
  onRenameStopCluster,
  onToggleStopTerminus,
  onExpandTerminal,
  onRenameTerminal,
  onUpdateTerminalSpeedLimit,
  onBuyTerminalWashroom,
  onBuyTerminalRetail,
  onRenameStation,
  onBuyStationWashroom,
  onBuyStationRetail,
  onBuyStationBikeRacks,
  onStartBuildBikeHub,
  onToggleStationBusker,
  onToggleAboveGroundPlatformLayout,
  onOpenStationBoxEditor,
  onRenameLoopOrIsland,
  onRenameDepot,
  onBuyVehicles,
  onSellVehicle,
}) => (
  <>
    {/* Interactive Tutorial Tracker Overlay */}
    {tutorialSession && (
      <TutorialTracker
        gameState={gameState}
        session={tutorialSession}
        onLocateTile={onLocateTile}
        onSwitchModule={onSwitchTutorialModule}
        onSkipStep={onSkipTutorialStep}
        onExitTutorial={onExitTutorial}
      />
    )}

    {/* Curb Stop Desktop Hover Preview & Soft-Tap Popover */}
    <CurbStopOverlays
      hoveredStopCluster={hoveredStopCluster}
      stopPopover={stopPopover}
      onClosePopover={() => setStopPopover(null)}
      onRenameStopCluster={onRenameStopCluster}
      onToggleStopTerminus={onToggleStopTerminus}
      onSelectRouteFromPopover={(routeId) => {
        setSelectedRouteId(routeId);
        setHighlightRouteStopsId(routeId);
        setActiveDrawer('routes');
        setStopPopover(null);
      }}
    />

    {/* Surface Bus & Streetcar Terminal Hover Preview & Soft-Tap Popover */}
    <TerminalOverlays
      hoveredTerminal={hoveredTerminal}
      terminalPopover={terminalPopover}
      agencyBusTerminalSpeedLimit={gameState.busTerminalSpeedLimit ?? 15}
      washroomFee={gameState.washroomFee ?? 0}
      onClosePopover={() => setTerminalPopover(null)}
      onSelectRouteFromPopover={(routeId) => {
        setSelectedRouteId(routeId);
        setHighlightRouteStopsId(routeId);
        setActiveDrawer('routes');
        setTerminalPopover(null);
      }}
      onExpandTerminal={onExpandTerminal}
      onRenameTerminal={onRenameTerminal}
      onUpdateTerminalSpeedLimit={onUpdateTerminalSpeedLimit}
      onBuyTerminalWashroom={onBuyTerminalWashroom}
      onBuyTerminalRetail={onBuyTerminalRetail}
    />

    {/* Station Amenities & 3D Box Popover */}
    <StationOverlays
      stationPopover={stationPopover}
      washroomFee={gameState.washroomFee ?? 0}
      buskerPermitFee={gameState.buskerPermitFee ?? 75}
      isSandbox={gameState.gameMode === 'sandbox'}
      defaultRouteColors={gameState.settings?.defaultRouteColors}
      onClose={() => setStationPopover(null)}
      onRenameStation={onRenameStation}
      onBuyStationWashroom={onBuyStationWashroom}
      onBuyStationRetail={onBuyStationRetail}
      onBuyStationBikeRacks={onBuyStationBikeRacks}
      onStartBuildBikeHub={onStartBuildBikeHub}
      onToggleStationBusker={onToggleStationBusker}
      onToggleAboveGroundPlatformLayout={onToggleAboveGroundPlatformLayout}
      onOpenStationBoxEditor={onOpenStationBoxEditor}
    />

    {/* Clickable Depot / Carhouse / Yard Popover */}
    <DepotOverlay
      popover={depotPopover}
      gameState={gameState}
      onClose={() => setDepotPopover(null)}
      onRenameDepot={onRenameDepot}
      onBuyVehicles={onBuyVehicles}
      onSellVehicle={onSellVehicle}
      onSelectRoute={(routeId) => {
        setSelectedRouteId(routeId);
        setHighlightRouteStopsId(routeId);
        setActiveDrawer('routes');
        setDepotPopover(null);
      }}
      onOpenDepotsPanel={(depotId) => {
        setFocusedDivisionId(depotId);
        setActiveDrawer('depots');
        setDepotPopover(null);
      }}
    />

    {/* Turnaround Loop & ROW/Safety Island Inspect & Rename Popover */}
    <LoopOrIslandOverlay
      popover={loopOrIslandPopover}
      onClose={() => setLoopOrIslandPopover(null)}
      onRename={onRenameLoopOrIsland}
      onSelectRoute={(routeId) => {
        setSelectedRouteId(routeId);
        setHighlightRouteStopsId(routeId);
        setActiveDrawer('routes');
        setLoopOrIslandPopover(null);
      }}
    />

    {/* Clickable Track Leg Tech Specs Inspector */}
    <TrackTechOverlays
      trackPopover={trackPopover}
      onClose={() => setTrackPopover(null)}
    />

    {/* Toast Notification Pill (suppressed while build bar renders inline toast) */}
    {toastMsg && !activeTool && (
      <div
        className="fixed top-[78px] left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-xl border border-zinc-950/90 text-xs font-bold text-[#fff1d0] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_6px_16px_rgba(0,0,0,0.65)] pointer-events-none max-w-[92vw] truncate"
        style={{
          background:
            'linear-gradient(160deg, var(--mc-gunmetal-top) 0%, var(--mc-gunmetal-bottom) 100%)',
        }}
      >
        {toastMsg}
      </div>
    )}
  </>
);
