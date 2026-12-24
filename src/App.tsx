import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveTool,
  DEFAULT_ROUTE_COLORS,
  DefaultRouteColors,
  DistrictScaleMode,
  DrawerKey,
  ElevationKey,
  GameMode,
  GameState,
  GRID_H,
  GRID_W,
  INFRA_SPECS,
  LondonRingPreview,
  OverlayMode,
  RouteScheduleByDay,
  SysMapFilter,
  TILE_SIZE,
  TransitRoute,
} from './types/game';
import {
  getDefaultColorForRoute,
  mergeAgencySettings,
} from './utils/format';
import { generateNewCity } from './engine/cityGenerator';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
  stepSimulationTick,
} from './engine/simulation';
import { clearRemainingMixedTracksDuringNotice } from './engine/redevelopment';
import { completeActiveProjectsNow } from './engine/projects';
import { ensureRouteSchedule } from './engine/schedule';
import { renderMapCanvas } from './engine/renderer';
import { TitleScreen } from './components/TitleScreen';
import { LaunchTunnel } from './components/transitions/LaunchTunnel';
import { TunnelPreviewOverlay } from './components/transitions/TunnelPreviewOverlay';
import { TopHeader } from './components/TopHeader';
import { UtilityDrawer } from './components/UtilityDrawer';
import { BottomNav } from './components/BottomNav';
import { SideDrawer } from './components/SideDrawer';
import { PlacementControls } from './components/PlacementControls';
import { ProjectCornerHud } from './components/ProjectCornerHud';
import { TutorialTracker } from './components/TutorialTracker';
import { CurbStopOverlays } from './components/CurbStopOverlays';
import {
  LoopOrIslandOverlay,
  LoopOrIslandOverlayData,
} from './components/InlineFacilityRename';
import {
  StationOverlayData,
  StationOverlays,
  TerminalOverlays,
  TrackTechOverlayData,
  TrackTechOverlays,
} from './components/TerminalOverlays';
import { LedgerModal } from './components/Modals';
import { RedevelopmentModal } from './components/RedevelopmentModal';
import { GovernanceModal, GovernanceTab } from './components/GovernanceModal';
import { useCanvasInteraction } from './hooks/useCanvasInteraction';
import { useFacilityAndProjectHandlers } from './hooks/useFacilityAndProjectHandlers';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useMapTileActions } from './hooks/useMapTileActions';
import { useRouteBuilder } from './hooks/useRouteBuilder';
import { useTutorialController } from './hooks/useTutorialController';

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const gameStateRef = useRef<GameState | null>(null);
  const [tunnelPreviewMode, setTunnelPreviewMode] = useState<'none' | 'sequence' | 'scrub'>(() => {
    if (typeof window === 'undefined') return 'none';
    const q = new URLSearchParams(window.location.search).get('previewTunnel');
    if (q === 'scrub') return 'scrub';
    if (q === '1') return 'sequence';
    return 'none';
  });
  const [previewCovered, setPreviewCovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const previewHoldTimerRef = useRef<number | null>(null);

  // HUD / UI state
  const [hudPulse, setHudPulse] = useState(0);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const simSpeedRef = useRef<number>(1);

  const [activeDrawer, setActiveDrawer] = useState<DrawerKey>(null);
  const [activeTool, setActiveTool] = useState<ActiveTool>(null);
  const activeToolRef = useRef<ActiveTool>(null);

  const [activeElevationView, setActiveElevationView] = useState<ElevationKey>('all');
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('none');
  const [showNeighbourhoods, setShowNeighbourhoods] = useState<boolean>(false);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [highlightRouteStopsId, setHighlightRouteStopsId] = useState<string | null>(null);
  const [showAllStops, setShowAllStops] = useState<boolean>(false);
  const [selectedStopRef, setSelectedStopRef] = useState<{ routeId: string; stopId: string } | null>(null);
  const [focusedDivisionId, setFocusedDivisionId] = useState<string | null>(null);
  const [sysMapFilter, setSysMapFilter] = useState<SysMapFilter>('all');

  const [activeDraftPhaseIdx, setActiveDraftPhaseIdx] = useState<number>(0);
  const [rampDirIdx, setRampDirIdx] = useState<number>(0);
  const [dragBuildEnabled, setDragBuildEnabled] = useState<boolean>(false);

  const [showLedgerModal, setShowLedgerModal] = useState<boolean>(false);
  const [showRedevelopmentModal, setShowRedevelopmentModal] = useState<boolean>(false);
  const [governanceTab, setGovernanceTab] = useState<GovernanceTab | null>(null);
  const [londonRingPreview, setLondonRingPreview] = useState<LondonRingPreview | null>(null);
  const [trackPopover, setTrackPopover] = useState<TrackTechOverlayData | null>(null);
  const [stationPopover, setStationPopover] = useState<StationOverlayData | null>(null);
  const [loopOrIslandPopover, setLoopOrIslandPopover] = useState<LoopOrIslandOverlayData | null>(
    null
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [topHeaderBottom, setTopHeaderBottom] = useState<number>(76);
  const [launchTunnelActive, setLaunchTunnelActive] = useState<boolean>(false);
  const [launchGameReady, setLaunchGameReady] = useState<boolean>(false);
  const pendingNewCityOptsRef = useRef<{
    cityName: string;
    agencyName: string;
    mode: GameMode;
    seed: number;
    enableRedevelopments: boolean;
    districtScale: DistrictScaleMode;
  } | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const lastAnnouncedRedevIdRef = useRef<string | null>(null);

  // Keep refs synced
  useEffect(() => {
    simSpeedRef.current = simSpeed;
  }, [simSpeed]);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimeoutRef.current) window.clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 3200);
  }, []);

  const syncHud = useCallback(() => {
    setHudPulse((n) => (n + 1) % 1000000);
  }, []);

  const rotateActiveToolRef = useRef<(ccw: boolean) => boolean>(() => false);
  const confirmActivePlacementRef = useRef<() => boolean>(() => false);
  const blockingModalOpen = Boolean(
    launchTunnelActive || governanceTab || showLedgerModal || showRedevelopmentModal
  );

  const {
    canvasRef,
    camRef,
    hoveredStopCluster,
    setHoveredStopCluster,
    hoveredStopClusterIdRef,
    stopPopover,
    setStopPopover,
    hoveredTerminal,
    setHoveredTerminal,
    terminalPopover,
    setTerminalPopover,
    applyTileActionRef,
    handleLocateTile,
    worldToScreen,
    findCurbClusterAtWorld,
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleWheelZoom,
    handleCanvasDoubleClick,
    handleCanvasContextMenu,
  } = useCanvasInteraction({
    gameState,
    gameStateRef,
    activeToolRef,
    dragBuildEnabled,
    selectedRouteId,
    highlightRouteStopsId,
    showAllStops,
    rampDirIdx,
    setActiveTool,
    modalOpen: blockingModalOpen,
    onRotateActiveTool: (ccw) => rotateActiveToolRef.current(ccw),
    onConfirmActivePlacement: () => {
      confirmActivePlacementRef.current();
    },
  });

  // Launch or load city
  const initCitySession = useCallback(
    (state: GameState) => {
      gameStateRef.current = state;
      setGameState(state);
      setActiveDrawer(null);
      setActiveTool(null);
      setSelectedRouteId(null);
      setHighlightRouteStopsId(null);
      setSelectedStopRef(null);
      setHoveredStopCluster(null);
      setStopPopover(null);
      setHoveredTerminal(null);
      setTerminalPopover(null);
      setStationPopover(null);
      setTrackPopover(null);
      setFocusedDivisionId(null);
      setActiveDraftPhaseIdx(0);
      camRef.current = {
        x: Math.floor(GRID_W * 0.48) * TILE_SIZE,
        y: Math.floor(GRID_H * 0.62) * TILE_SIZE,
        zoom: window.innerWidth < 640 ? 0.56 : 0.75,
        hoverTile: null,
      };
      showToast(`Operations initialized in ${state.cityName}`);
    },
    [camRef, setHoveredStopCluster, setHoveredTerminal, setStopPopover, setTerminalPopover, showToast]
  );

  const {
    tutorialSession,
    setTutorialSession,
    handleStartTutorial,
    handleSwitchTutorialModule,
    handleSkipTutorialStep,
    handleExitTutorial,
  } = useTutorialController({
    gameStateRef,
    camRef,
    initCitySession,
    setGovernanceTab,
    setShowAllStops,
    syncHud,
    showToast,
  });

  const handleStartNewCity = useCallback(
    (opts: {
      cityName: string;
      agencyName: string;
      mode: GameMode;
      seed: number;
      enableRedevelopments: boolean;
      districtScale: DistrictScaleMode;
    }) => {
      setTutorialSession(null);
      const state = generateNewCity(opts.cityName, opts.agencyName, opts.mode, opts.seed, {
        enableRedevelopments: opts.enableRedevelopments,
        districtScale: opts.districtScale,
      });
      initCitySession(state);
    },
    [initCitySession, setTutorialSession]
  );

  useEffect(() => {
    return () => {
      if (previewHoldTimerRef.current !== null) window.clearTimeout(previewHoldTimerRef.current);
    };
  }, []);

  // Signal Phase D reveal only after React & canvas paint the first frame of the newly started city
  useEffect(() => {
    if (!launchTunnelActive || !gameState || launchGameReady) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setLaunchGameReady(true);
      });
    });
    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [launchTunnelActive, gameState, launchGameReady]);

  const startIsolatedTunnelPreview = useCallback(() => {
    if (previewHoldTimerRef.current !== null) {
      window.clearTimeout(previewHoldTimerRef.current);
      previewHoldTimerRef.current = null;
    }
    setPreviewCovered(false);
    setPreviewReady(false);
    setTunnelPreviewMode('sequence');
  }, []);

  const handleLaunchNewCityWithTransition = useCallback(
    (opts: {
      cityName: string;
      agencyName: string;
      mode: GameMode;
      seed: number;
      enableRedevelopments: boolean;
      districtScale: DistrictScaleMode;
    }) => {
      if (launchTunnelActive || tunnelPreviewMode !== 'none') return;
      pendingNewCityOptsRef.current = opts;
      setLaunchGameReady(false);
      setLaunchTunnelActive(true);
    },
    [launchTunnelActive, tunnelPreviewMode]
  );

  const handleLoadCityState = useCallback(
    (state: GameState) => {
      setTutorialSession(null);
      initCitySession(state);
    },
    [initCitySession, setTutorialSession]
  );

  // Main simulation & render RAF loop
  useEffect(() => {
    if (!gameState) return;
    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const frame = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const st = gameStateRef.current;
      if (st) {
        const spd = simSpeedRef.current;
        if (spd > 0) {
          // 1x = 1 game hour every ~20 real seconds
          const dtHours = (dtSec * spd) / 20;
          const completedMsgs = stepSimulationTick(st, dtHours);
          if (
            st.activeRedevelopment &&
            st.activeRedevelopment.status === 'notice' &&
            lastAnnouncedRedevIdRef.current !== st.activeRedevelopment.id
          ) {
            lastAnnouncedRedevIdRef.current = st.activeRedevelopment.id;
            setShowRedevelopmentModal(true);
          }
          if (completedMsgs.length > 0) {
            showToast(completedMsgs[completedMsgs.length - 1]);
            syncHud();
          }
        }

        const canvas = canvasRef.current;
        if (canvas) {
          renderMapCanvas(canvas, st, camRef.current, {
            activeElevationView,
            overlayMode,
            selectedRouteId,
            highlightRouteStopsId,
            focusedDivisionId,
            activeTool: activeToolRef.current,
            rampDirIdx,
            showAllStops,
            showRouteShields: st.settings?.showRouteShields ?? true,
            showStreetLabels: st.settings?.showStreetLabels ?? true,
            showNeighbourhoods,
            selectedStopRef,
            hoveredStopClusterId: hoveredStopClusterIdRef.current,
            londonRingPreview,
          });
        }

        hudTimer += dtSec;
        if (hudTimer >= 0.18) {
          hudTimer = 0;
          syncHud();
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [
    gameState,
    activeElevationView,
    overlayMode,
    showNeighbourhoods,
    selectedRouteId,
    highlightRouteStopsId,
    focusedDivisionId,
    rampDirIdx,
    showAllStops,
    selectedStopRef,
    londonRingPreview,
    syncHud,
    showToast,
    canvasRef,
    camRef,
    hoveredStopClusterIdRef,
  ]);

  // Sticky-mode fix: always clear activeTool when closing drawer, switching tabs, or canceling
  const handleSelectDrawer = useCallback((drawer: Exclude<DrawerKey, null>) => {
    setActiveTool(null);
    setDragBuildEnabled(false);
    setTrackPopover(null);
    setActiveDrawer((prev) => (prev === drawer ? null : drawer));
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setActiveTool(null);
    setDragBuildEnabled(false);
    setTrackPopover(null);
    setActiveDrawer(null);
  }, []);

  const handleCancelTool = useCallback(() => {
    setActiveTool(null);
    setDragBuildEnabled(false);
    setTrackPopover(null);
  }, []);

  // Budget helper
  const chargeCapital = useCallback(
    (
      st: GameState,
      costM: number,
      category: 'infra' | 'vehicles',
      label: string
    ): boolean => {
      if (st.gameMode === 'budget' && st.treasury < costM) {
        showToast(`Insufficient funds: requires $${costM.toFixed(2)}M`);
        return false;
      }
      if (st.gameMode === 'budget') {
        st.treasury -= costM;
      }
      recordLedgerEntry(st, category, label, -costM);
      return true;
    },
    [showToast]
  );

  const { applyTileAction } = useMapTileActions({
    gameStateRef,
    activeToolRef,
    camRef,
    activeElevationView,
    activeDraftPhaseIdx,
    rampDirIdx,
    selectedStopRef,
    setActiveTool,
    setSelectedStopRef,
    setHighlightRouteStopsId,
    setHoveredStopCluster,
    setStopPopover,
    setHoveredTerminal,
    setTerminalPopover,
    setStationPopover,
    setTrackPopover,
    setLoopOrIslandPopover,
    findCurbClusterAtWorld,
    worldToScreen,
    chargeCapital,
    showToast,
    syncHud,
  });

  useEffect(() => {
    applyTileActionRef.current = applyTileAction;
  }, [applyTileAction, applyTileActionRef]);

  const {
    handleStartDrawRoute,
    handleChangeDrawServiceType,
    handleStartBranchRoute,
    handleUndoRouteWaypoint,
    handleFinishRoute,
    handleAutoFinishRoute,
    handleMirrorReturnRoute,
    handleConfirmClosingLeg,
    handleDiscardClosingLeg,
    handleUpdateRoute,
    handleRegenerateStops,
    handleCopyRouteAsExpress,
    handleCopyRouteAsOvernight,
    handleSetRouteAllocation,
    handleDispatchFleet,
    handleReturnFleet,
    handleDeleteRoute,
    handleReopenMandatedRoute,
  } = useRouteBuilder({
    gameStateRef,
    activeToolRef,
    selectedRouteId,
    highlightRouteStopsId,
    setActiveDrawer,
    setActiveTool,
    setDragBuildEnabled,
    setSelectedRouteId,
    setHighlightRouteStopsId,
    showToast,
    syncHud,
  });

  const {
    handleSpawnDepotGhost,
    handleRotateDepotGhost,
    handleConfirmDepotGhost,
    handleConfirmPortalGhost,
    handleUndoBusTerminalTile,
    handleConfirmBusTerminal,
    handleStartExpandTerminal,
    handleConfirmStationBox,
    handleRenameDepot,
    handleBuyVehicles,
    handleSellVehicle,
    handleStartDraftProject,
    handleExitDraftMode,
    handleAddPhaseToProject,
    handleSplitProjectIntoPhases,
    handleRenameProject,
    handleFinalizeProject,
    handleDiscardProject,
    handleLocateProject,
    handleUndoCorridorWaypoint,
    handleUndoTrackTile,
    handleConfirmCorridorTrack,
    handleConfirmTrackWidening,
    handleUpdateTerminalSpeedLimit,
    handleBuyTerminalWashroom,
    handleBuyTerminalRetail,
    handleBuyStationWashroom,
    handleBuyStationRetail,
    handleOpenStationBoxEditor,
    handleBuyStationBikeRacks,
    handleStartBuildBikeHub,
    handleToggleStationBusker,
    handleToggleAboveGroundPlatformLayout,
    handleStartSuggestRowStops,
    handleRecomputeSuggestRowStops,
    handleConfirmSuggestRowStops,
    handleRenameTerminal,
    handleRenameStation,
    handleRenameStopCluster,
    handleRenameLoopOrIsland,
  } = useFacilityAndProjectHandlers({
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
  });

  const handleToggleStopTerminus = useCallback(
    (routeId: string, stopId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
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
    },
    [gameStateRef, setStopPopover, showToast, stopPopover?.dirLabel, syncHud]
  );

  const { rotateActiveTool, confirmActivePlacement } = useKeyboardShortcuts({
    gameState,
    gameStateRef,
    activeToolRef,
    simSpeed,
    setSimSpeed,
    activeElevationView,
    setActiveElevationView,
    activeDrawer,
    onSelectDrawer: handleSelectDrawer,
    onCloseDrawer: handleCloseDrawer,
    governanceTab,
    setGovernanceTab,
    showLedgerModal,
    setShowLedgerModal,
    showRedevelopmentModal,
    setShowRedevelopmentModal,
    hasOpenPopover: Boolean(
      stopPopover || terminalPopover || stationPopover || trackPopover || loopOrIslandPopover
    ),
    onCloseAllPopovers: () => {
      setStopPopover(null);
      setTerminalPopover(null);
      setStationPopover(null);
      setTrackPopover(null);
      setLoopOrIslandPopover(null);
    },
    setActiveTool,
    setRampDirIdx,
    onRotateDepotGhost: handleRotateDepotGhost,
    onConfirmDepotGhost: handleConfirmDepotGhost,
    onConfirmPortalGhost: handleConfirmPortalGhost,
    onConfirmBusTerminal: handleConfirmBusTerminal,
    onConfirmStationBox: handleConfirmStationBox,
    onConfirmSuggestRowStops: handleConfirmSuggestRowStops,
    onConfirmCorridorTrack: handleConfirmCorridorTrack,
    onConfirmTrackWidening: handleConfirmTrackWidening,
    onConfirmClosingLeg: handleConfirmClosingLeg,
    onUndoRouteWaypoint: handleUndoRouteWaypoint,
    onUndoCorridorWaypoint: handleUndoCorridorWaypoint,
    onUndoTrackTile: handleUndoTrackTile,
    onUndoBusTerminalTile: handleUndoBusTerminalTile,
    showToast,
    launchTunnelActive,
  });
  rotateActiveToolRef.current = rotateActiveTool;
  confirmActivePlacementRef.current = confirmActivePlacement;

  return (
    <>
      {!gameState ? (
        <>
          <TitleScreen
            onStartNewCity={handleLaunchNewCityWithTransition}
            onLoadCityState={handleLoadCityState}
            onStartTutorial={handleStartTutorial}
            onTriggerTunnelPreview={startIsolatedTunnelPreview}
            isLaunching={launchTunnelActive || (tunnelPreviewMode === 'sequence' && !previewCovered)}
          />
          {tunnelPreviewMode === 'scrub' && (
            <TunnelPreviewOverlay onClose={() => setTunnelPreviewMode('none')} />
          )}
        </>
      ) : (
        <div className="relative w-screen h-screen overflow-hidden bg-slate-950 select-none">
      {/* Main Interactive City Grid Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onPointerLeave={() => {
          setHoveredStopCluster(null);
          setHoveredTerminal(null);
        }}
        onWheel={handleWheelZoom}
        onDoubleClick={handleCanvasDoubleClick}
        onContextMenu={handleCanvasContextMenu}
        className="block w-full h-full touch-none cursor-crosshair"
      />

      {/* Top Header with Agency, Treasury, 3-Icon Governance Pill & Byline */}
      <TopHeader
        gameState={gameState}
        onOpenGovernanceModal={(tab) => setGovernanceTab(tab)}
        onOpenLedgerModal={() => setShowLedgerModal(true)}
        onOpenRedevelopmentModal={() => setShowRedevelopmentModal(true)}
        onHeaderBottomChange={setTopHeaderBottom}
      />

      {/* Corner Project Cost/Time & Active Construction HUD */}
      <ProjectCornerHud
        gameState={gameState}
        activeDraftPhaseIdx={activeDraftPhaseIdx}
        hasActiveTool={Boolean(activeTool)}
        onFinalizeProject={handleFinalizeProject}
        onDiscardProject={handleDiscardProject}
        onOpenProjectsDrawer={() => {
          setActiveTool(null);
          setActiveDrawer('infra');
        }}
        topOffsetPx={topHeaderBottom + 6}
      />

      {/* Left/Bottom Responsive Management Drawer */}
      <SideDrawer
        activeDrawer={activeDrawer}
        onClose={handleCloseDrawer}
        gameState={gameState}
        hudPulse={hudPulse}
        activeTool={activeTool}
        onSelectTool={(t) => {
          let nextTool = t;
          if (t && (t.kind === 'build_portal' || t.kind === 'build_ramp')) {
            const gx =
              t.ghostX ??
              Math.max(1, Math.min(GRID_W - 2, Math.floor(camRef.current.x / TILE_SIZE)));
            const gy =
              t.ghostY ??
              Math.max(1, Math.min(GRID_H - 2, Math.floor(camRef.current.y / TILE_SIZE)));
            nextTool = { ...t, ghostX: gx, ghostY: gy };
            const spec = INFRA_SPECS[t.specId];
            if (
              spec?.fromTier !== undefined &&
              spec?.toTier !== undefined &&
              activeElevationView !== 'all' &&
              Number(activeElevationView) !== spec.fromTier &&
              Number(activeElevationView) !== spec.toTier
            ) {
              setActiveElevationView(String(spec.fromTier) as ElevationKey);
            }
            showToast(
              `Drag or tap ghost to aim ${spec?.name || 'Portal'}, Rotate Dir to turn, then Confirm.`
            );
          }
          setActiveTool(nextTool);
          if (nextTool && ((gameState.settings?.autoCloseDrawerOnTool ?? true) || window.innerWidth < 640)) {
            setActiveDrawer(null);
          }
        }}
        selectedRouteId={selectedRouteId}
        highlightRouteStopsId={highlightRouteStopsId}
        focusedDivisionId={focusedDivisionId}
        sysMapFilter={sysMapFilter}
        onSelectRoute={setSelectedRouteId}
        onStartDrawRoute={handleStartDrawRoute}
        onStartBranchRoute={handleStartBranchRoute}
        onCopyAsExpress={handleCopyRouteAsExpress}
        onCopyAsOvernight={handleCopyRouteAsOvernight}
        onToggleShowStops={(id) =>
          setHighlightRouteStopsId((prev) => (prev === id ? null : id))
        }
        onStartPlaceStops={(routeId) => {
          setActiveDrawer(null);
          setActiveTool({ kind: 'place_stops', routeId, lastDragTile: null });
          showToast('Tap or Sweep along route corridor to place stops.');
        }}
        onUpdateRoute={handleUpdateRoute}
        onRegenerateStops={handleRegenerateStops}
        onSetRouteAllocation={handleSetRouteAllocation}
        onDispatchFleet={handleDispatchFleet}
        onReturnFleet={handleReturnFleet}
        onDeleteRoute={handleDeleteRoute}
        onLocateTile={handleLocateTile}
        onFocusDivision={setFocusedDivisionId}
        onSpawnDepotGhost={handleSpawnDepotGhost}
        onRenameDepot={handleRenameDepot}
        onBuyVehicles={handleBuyVehicles}
        onSellVehicle={handleSellVehicle}
        onSetSysMapFilter={setSysMapFilter}
        onOpenScheduleOverview={() => setGovernanceTab('schedule')}
        onReopenMandatedRoute={handleReopenMandatedRoute}
        activeDraftPhaseIdx={activeDraftPhaseIdx}
        onStartDraftProject={handleStartDraftProject}
        onExitDraftMode={handleExitDraftMode}
        onSelectDraftPhaseIdx={setActiveDraftPhaseIdx}
        onAddPhaseToProject={handleAddPhaseToProject}
        onSplitProjectIntoPhases={handleSplitProjectIntoPhases}
        onRenameProject={handleRenameProject}
        onFinalizeProject={handleFinalizeProject}
        onDiscardProject={handleDiscardProject}
        onLocateProject={handleLocateProject}
        onStartSuggestRowStops={handleStartSuggestRowStops}
      />

      {/* Active Build / Direct Drag Depot Bar */}
      <PlacementControls
        gameState={gameState}
        activeTool={activeTool}
        inlineToast={toastMsg}
        topOffsetPx={topHeaderBottom + 6}
        rampDirIdx={rampDirIdx}
        dragBuildEnabled={dragBuildEnabled}
        onRotateRampDir={() => setRampDirIdx((i) => (i + 1) % 4)}
        onToggleDragBuild={() => setDragBuildEnabled((d) => !d)}
        onChangeDrawServiceType={handleChangeDrawServiceType}
        onFinishRoute={handleFinishRoute}
        onAutoFinishRoute={handleAutoFinishRoute}
        onMirrorReturnRoute={handleMirrorReturnRoute}
        onConfirmClosingLeg={handleConfirmClosingLeg}
        onDiscardClosingLeg={handleDiscardClosingLeg}
        onUndoRouteWaypoint={handleUndoRouteWaypoint}
        onCancelTool={handleCancelTool}
        onRotateDepotGhost={handleRotateDepotGhost}
        onConfirmDepotGhost={handleConfirmDepotGhost}
        onConfirmPortalGhost={handleConfirmPortalGhost}
        onUpdateStationBox={(nextTool) => setActiveTool(nextTool)}
        onConfirmStationBox={handleConfirmStationBox}
        onUpdateBusTerminal={(nextTool) => setActiveTool(nextTool)}
        onUndoBusTerminalTile={handleUndoBusTerminalTile}
        onConfirmBusTerminal={handleConfirmBusTerminal}
        onUndoCorridorWaypoint={handleUndoCorridorWaypoint}
        onUndoTrackTile={handleUndoTrackTile}
        onUpdateTrackTool={(nextTool) => setActiveTool(nextTool)}
        onUpdateIslandTool={(nextTool) => setActiveTool(nextTool)}
        onUpdateLoopTool={(nextTool) => setActiveTool(nextTool)}
        onUpdateStationTool={(nextTool) => setActiveTool(nextTool)}
        onUpdateSuggestRowStops={(nextTool) => setActiveTool(nextTool)}
        onRecomputeSuggestRowStops={handleRecomputeSuggestRowStops}
        onConfirmSuggestRowStops={handleConfirmSuggestRowStops}
        onConfirmCorridorTrack={handleConfirmCorridorTrack}
        onConfirmTrackWidening={handleConfirmTrackWidening}
      />

      {/* Compact Top-Right Utility Pill Bar (Zoom, Speed, Map Layers, Analytics, Map Key) */}
      <UtilityDrawer
        gameState={gameState}
        simSpeed={simSpeed}
        onSetSimSpeed={setSimSpeed}
        activeElevationView={activeElevationView}
        onSetElevationView={setActiveElevationView}
        overlayMode={overlayMode}
        onSetOverlayMode={setOverlayMode}
        showNeighbourhoods={showNeighbourhoods}
        onToggleNeighbourhoods={() => setShowNeighbourhoods((v) => !v)}
        onZoomIn={() =>
          (camRef.current.zoom = Math.min(2.6, camRef.current.zoom * 1.2))
        }
        onZoomOut={() =>
          (camRef.current.zoom = Math.max(0.1, camRef.current.zoom * 0.82))
        }
        onResetZoom={() => (camRef.current.zoom = 0.78)}
        topOffsetPx={topHeaderBottom + 6}
        showAllStops={showAllStops}
        onToggleShowAllStops={() => setShowAllStops((v) => !v)}
        showStreetLabels={gameState.settings?.showStreetLabels ?? true}
        onToggleStreetLabels={() => {
          const cur = gameState.settings?.showStreetLabels ?? true;
          gameState.settings = mergeAgencySettings({
            ...gameState.settings,
            showStreetLabels: !cur,
          });
          syncHud();
        }}
      />

      {/* Bottom Navigation Bar (hidden while placing/editing tools are active) */}
      {!activeTool && (
        <BottomNav activeDrawer={activeDrawer} onSelectDrawer={handleSelectDrawer} />
      )}

      {/* Interactive Tutorial Tracker Overlay */}
      {tutorialSession && (
        <TutorialTracker
          gameState={gameState}
          session={tutorialSession}
          onLocateTile={handleLocateTile}
          onSwitchModule={handleSwitchTutorialModule}
          onSkipStep={handleSkipTutorialStep}
          onExitTutorial={handleExitTutorial}
        />
      )}

      {/* Curb Stop Desktop Hover Preview & Soft-Tap Popover */}
      <CurbStopOverlays
        hoveredStopCluster={hoveredStopCluster}
        stopPopover={stopPopover}
        onClosePopover={() => setStopPopover(null)}
        onRenameStopCluster={handleRenameStopCluster}
        onToggleStopTerminus={handleToggleStopTerminus}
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
        onExpandTerminal={handleStartExpandTerminal}
        onRenameTerminal={handleRenameTerminal}
        onUpdateTerminalSpeedLimit={handleUpdateTerminalSpeedLimit}
        onBuyTerminalWashroom={handleBuyTerminalWashroom}
        onBuyTerminalRetail={handleBuyTerminalRetail}
      />

      {/* Station Amenities & 3D Box Popover */}
      <StationOverlays
        stationPopover={stationPopover}
        washroomFee={gameState.washroomFee ?? 0}
        buskerPermitFee={gameState.buskerPermitFee ?? 75}
        isSandbox={gameState.gameMode === 'sandbox'}
        onClose={() => setStationPopover(null)}
        onRenameStation={handleRenameStation}
        onBuyStationWashroom={handleBuyStationWashroom}
        onBuyStationRetail={handleBuyStationRetail}
        onBuyStationBikeRacks={handleBuyStationBikeRacks}
        onStartBuildBikeHub={handleStartBuildBikeHub}
        onToggleStationBusker={handleToggleStationBusker}
        onToggleAboveGroundPlatformLayout={handleToggleAboveGroundPlatformLayout}
        onOpenStationBoxEditor={handleOpenStationBoxEditor}
      />

      {/* Turnaround Loop & ROW/Safety Island Inspect & Rename Popover */}
      <LoopOrIslandOverlay
        popover={loopOrIslandPopover}
        onClose={() => setLoopOrIslandPopover(null)}
        onRename={handleRenameLoopOrIsland}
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

      {/* Modals */}
      {showLedgerModal && (
        <LedgerModal gameState={gameState} onClose={() => setShowLedgerModal(false)} />
      )}

      {showRedevelopmentModal && gameState.activeRedevelopment && (
        <RedevelopmentModal
          gameState={gameState}
          onLocateZone={() => {
            const z = gameState.activeRedevelopment;
            if (z) {
              handleLocateTile(Math.floor(z.x + z.w / 2), Math.floor(z.y + z.h / 2));
            }
          }}
          onClearMixedTracks={() => {
            const res = clearRemainingMixedTracksDuringNotice(gameState);
            if (res.removedCount > 0) {
              recomputeAccessibilityAndDemand(gameState);
              syncHud();
              const repStr =
                res.repDelta !== null
                  ? ` · Rep modifier ${res.repDelta >= 0 ? '+' : ''}${res.repDelta.toFixed(1)}%`
                  : '';
              showToast(
                `Cleared ${res.removedCount} mixed track tile(s) (+$${res.refundTotal.toFixed(2)}M${
                  res.discountPct > 0 ? ` · ${res.discountPct}% zone rebuild discount` : ''
                }${repStr}).`
              );
            }
          }}
          onClose={() => setShowRedevelopmentModal(false)}
        />
      )}

      {governanceTab && (
        <GovernanceModal
          gameState={gameState}
          initialTab={governanceTab}
          showAllStops={showAllStops}
          hiddenForMapPreview={Boolean(londonRingPreview)}
          onPreviewLondonMap={(preview) => setLondonRingPreview(preview)}
          onToggleShowAllStops={() => setShowAllStops((v) => !v)}
          onUpdatePolicies={(patch) => {
            Object.assign(gameState, patch);
            recomputeAccessibilityAndDemand(gameState);
            rebuildLiveVehicles(gameState);
            syncHud();
          }}
          onUpdateRouteSchedule={(routeId: string, nextSchedule: RouteScheduleByDay, syncFields) => {
            const rt = gameState.routes.find((r) => r.id === routeId);
            if (!rt) return;
            rt.schedule = nextSchedule;
            if (syncFields) {
              Object.assign(rt, syncFields);
            } else {
              const norm = ensureRouteSchedule(rt, gameState);
              rt.peakHeadway = norm.weekday.peakHeadway;
              rt.offPeakHeadway = norm.weekday.offPeakHeadway;
              if (rt.serviceType === 'Night') {
                rt.nightHeadway = norm.weekday.offPeakHeadway;
              }
            }
            rebuildLiveVehicles(gameState);
            recomputeAccessibilityAndDemand(gameState);
            syncHud();
          }}
          onUpdateSettings={(patch) => {
            gameState.settings = mergeAgencySettings({
              ...gameState.settings,
              ...patch,
            });
            if (patch.sandboxInstantBuild && gameState.gameMode === 'sandbox') {
              const completedMsgs = completeActiveProjectsNow(gameState);
              if (completedMsgs.length > 0) {
                recomputeAccessibilityAndDemand(gameState);
                rebuildLiveVehicles(gameState);
                showToast(completedMsgs[0]);
              }
            }
            syncHud();
          }}
          onUpdateDefaultRouteColor={(key: keyof DefaultRouteColors, newColor: string) => {
            const currentSettings = mergeAgencySettings(gameState.settings);
            const prevColor = currentSettings.defaultRouteColors[key];
            currentSettings.defaultRouteColors[key] = newColor;
            gameState.settings = currentSettings;

            const routeMatchesKey = (r: TransitRoute) => {
              const svc = r.serviceType || 'Local';
              if (key === 'busLocal') return r.mode === 'bus' && svc === 'Local';
              if (key === 'busExpress') return r.mode === 'bus' && svc === 'Express';
              if (key === 'busNight') return r.mode === 'bus' && svc === 'Night';
              if (key === 'streetcar') return r.mode === 'streetcar' && svc !== 'Night';
              if (key === 'streetcarNight') return r.mode === 'streetcar' && svc === 'Night';
              if (key === 'lrt') return r.mode === 'lrt';
              if (key === 'subwayExpress') return r.mode === 'subway' && svc === 'Express';
              if (key === 'subway') return r.mode === 'subway' && svc !== 'Express';
              return false;
            };

            for (const rt of gameState.routes) {
              if (routeMatchesKey(rt) && rt.color.toLowerCase() === prevColor.toLowerCase()) {
                rt.color = newColor;
              }
            }
            rebuildLiveVehicles(gameState);
            syncHud();
          }}
          onResetDefaultRouteColors={() => {
            const currentSettings = mergeAgencySettings(gameState.settings);
            const prevColors = { ...currentSettings.defaultRouteColors };
            currentSettings.defaultRouteColors = { ...DEFAULT_ROUTE_COLORS };
            gameState.settings = currentSettings;

            for (const rt of gameState.routes) {
              const svc = rt.serviceType || 'Local';
              const nextDefault = getDefaultColorForRoute(currentSettings, rt.mode, svc);
              const prevDefault = getDefaultColorForRoute(
                { ...currentSettings, defaultRouteColors: prevColors },
                rt.mode,
                svc
              );
              if (rt.color.toLowerCase() === prevDefault.toLowerCase()) {
                rt.color = nextDefault;
              }
            }
            rebuildLiveVehicles(gameState);
            syncHud();
            showToast('Reset default modality route colours.');
          }}
          onRenameAgency={(name) => {
            gameState.agencyName = name;
            syncHud();
          }}
          onStartTutorial={handleStartTutorial}
          onExitToTitle={() => {
            setGovernanceTab(null);
            setTutorialSession(null);
            gameStateRef.current = null;
            setGameState(null);
          }}
          onClose={() => {
            setLondonRingPreview(null);
            setGovernanceTab(null);
          }}
          onToast={showToast}
        />
      )}
      {londonRingPreview && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-950/90 border border-slate-300/60 shadow-[0_8px_24px_rgba(0,0,0,0.55)] backdrop-blur-sm text-[11px] font-semibold text-slate-100 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0 border-t-2 border-dashed border-[#ef4444]" />
            <span>Live</span>
          </span>
          {londonRingPreview.draftRadii.some(
            (r, i) => Math.abs(r - (londonRingPreview.liveRadii[i] ?? r)) > 0
          ) || londonRingPreview.draftRadii.length !== londonRingPreview.liveRadii.length ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3.5 h-0 border-t-2 border-[#3b82f6]" />
              <span>Draft</span>
            </span>
          ) : null}
          <span className="w-px h-3.5 bg-slate-600" />
          <button
            type="button"
            onClick={() => setLondonRingPreview(null)}
            className="px-2.5 py-0.5 rounded-full bg-[#faf6ed] hover:bg-white text-stone-950 font-extrabold text-[11px] cursor-pointer shadow-sm"
          >
            ← Back to Fare Policy
          </button>
        </div>
      )}
        </div>
      )}

      {launchTunnelActive ? (
        <LaunchTunnel
          key="mc-launch-tunnel"
          active
          isGameReady={launchGameReady}
          onCovered={() => {
            const opts = pendingNewCityOptsRef.current;
            pendingNewCityOptsRef.current = null;
            if (opts) {
              handleStartNewCity(opts);
            }
          }}
          onDone={() => {
            pendingNewCityOptsRef.current = null;
            setLaunchTunnelActive(false);
            setLaunchGameReady(false);
          }}
        />
      ) : (
        tunnelPreviewMode === 'sequence' &&
        !gameState && (
          <LaunchTunnel
            key="mc-preview-tunnel"
            active
            isGameReady={previewReady}
            onCovered={() => {
              setPreviewCovered(true);
              previewHoldTimerRef.current = window.setTimeout(() => {
                previewHoldTimerRef.current = null;
                setPreviewReady(true);
              }, 140);
            }}
            onDone={() => {
              if (previewHoldTimerRef.current !== null) {
                window.clearTimeout(previewHoldTimerRef.current);
                previewHoldTimerRef.current = null;
              }
              setTunnelPreviewMode('none');
              setPreviewCovered(false);
              setPreviewReady(false);
            }}
          />
        )
      )}
    </>
  );
}
