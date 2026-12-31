import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveTool,
  DrawerKey,
  ElevationKey,
  GameState,
  GRID_H,
  GRID_W,
  INFRA_SPECS,
  LondonRingPreview,
  OverlayMode,
  Station,
  SysMapFilter,
  TILE_SIZE,
  ZurichZonePreview,
} from './types/game';
import { mergeAgencySettings } from './utils/format';
import { generateNewCity } from './engine/cityGenerator';
import { recordLedgerEntry } from './engine/simulation';
import { TitleScreen } from './components/TitleScreen';
import { TunnelPreviewOverlay } from './components/transitions/TunnelPreviewOverlay';
import { TopHeader } from './components/TopHeader';
import { UtilityDrawer } from './components/UtilityDrawer';
import { BottomNav } from './components/BottomNav';
import { SideDrawer } from './components/SideDrawer';
import { PlacementControls } from './components/PlacementControls';
import { ProjectCornerHud } from './components/ProjectCornerHud';
import { DepotOverlayData } from './components/DepotOverlay';
import { LoopOrIslandOverlayData } from './components/InlineFacilityRename';
import { StationOverlayData, TrackTechOverlayData } from './components/TerminalOverlays';
import { GovernanceTab } from './components/GovernanceModal';
import { RouteSuggestionsModal } from './components/RouteSuggestionsModal';
import { AppMapOverlays, applyToggleStopTerminus } from './components/AppMapOverlays';
import { AppLaunchTunnel, AppModals } from './components/AppModals';
import {
  ProtoRouteBatch,
  ProtoRouteSuggestion,
  generateProtoRouteBatch,
  replaceCoveredProtoRoutes,
} from './engine/routeRecommender';
import { useAppSimulationLoop } from './hooks/useAppSimulationLoop';
import { useCanvasInteraction } from './hooks/useCanvasInteraction';
import { useFacilityAndProjectHandlers } from './hooks/useFacilityAndProjectHandlers';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { NewCityLaunchOpts, useLaunchTransition } from './hooks/useLaunchTransition';
import { useMapTileActions } from './hooks/useMapTileActions';
import { useRouteBuilder } from './hooks/useRouteBuilder';
import { useTutorialController } from './hooks/useTutorialController';

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const gameStateRef = useRef<GameState | null>(null);

  const {
    tunnelPreviewMode,
    setTunnelPreviewMode,
    previewCovered,
    previewReady,
    launchTunnelActive,
    launchGameReady,
    startIsolatedTunnelPreview,
    handleLaunchNewCityWithTransition,
    consumePendingNewCityOpts,
    finishLaunchTunnel,
    handlePreviewCovered,
    finishPreviewTunnel,
  } = useLaunchTransition(gameState);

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
  const [zurichZonePreview, setZurichZonePreview] = useState<ZurichZonePreview | null>(null);
  const [showLondonRingOverlay, setShowLondonRingOverlay] = useState<boolean>(false);
  const [showZurichZoneOverlay, setShowZurichZoneOverlay] = useState<boolean>(false);
  const [trackPopover, setTrackPopover] = useState<TrackTechOverlayData | null>(null);
  const [stationPopover, setStationPopover] = useState<StationOverlayData | null>(null);
  const [depotPopover, setDepotPopover] = useState<DepotOverlayData | null>(null);
  const [loopOrIslandPopover, setLoopOrIslandPopover] = useState<LoopOrIslandOverlayData | null>(
    null
  );
  const [showRouteIdeasModal, setShowRouteIdeasModal] = useState<boolean>(false);
  const [protoRouteBatch, setProtoRouteBatch] = useState<ProtoRouteBatch | null>(null);
  const [selectedProtoRouteId, setSelectedProtoRouteId] = useState<string | null>(null);
  const [pinnedProtoRouteId, setPinnedProtoRouteId] = useState<string | null>(null);
  const [protoReplacedNotice, setProtoReplacedNotice] = useState<string | null>(null);
  const protoSeedRef = useRef<number>(101);
  const protoSettingsKeyRef = useRef<string>('');
  const protoCamAnimRef = useRef<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [topHeaderBottom, setTopHeaderBottom] = useState<number>(76);
  const [isMobileTyping, setIsMobileTyping] = useState<boolean>(false);
  const [projectHudExpanded, setProjectHudExpanded] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth >= 640
  );
  const [utilityBarCollapsed, setUtilityBarCollapsed] = useState<boolean>(false);
  const toastTimeoutRef = useRef<number | null>(null);
  const lastAnnouncedRedevIdRef = useRef<string | null>(null);

  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'range', 'button', 'submit', 'color', 'file'].includes(type);
      }
      return el.isContentEditable;
    };
    const updateTyping = (target: EventTarget | null, focused: boolean) => {
      const narrow = window.innerWidth < 768;
      if (focused && narrow && isEditable(target)) {
        setIsMobileTyping(true);
      } else if (!focused) {
        window.setTimeout(() => {
          const ae = document.activeElement;
          setIsMobileTyping(window.innerWidth < 768 && isEditable(ae));
        }, 60);
      }
    };
    const onFocusIn = (e: FocusEvent) => updateTyping(e.target, true);
    const onFocusOut = (e: FocusEvent) => updateTyping(e.target, false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Keep refs synced
  useEffect(() => {
    simSpeedRef.current = simSpeed;
  }, [simSpeed]);

  useEffect(() => {
    activeToolRef.current = activeTool;
    const narrow = window.innerWidth < 640;
    if (activeTool) {
      setProjectHudExpanded(false);
      if (narrow) setUtilityBarCollapsed(true);
    } else if (!narrow) {
      setProjectHudExpanded(true);
      setUtilityBarCollapsed(false);
    } else {
      setUtilityBarCollapsed(false);
    }
  }, [activeTool]);

  const handleProjectHudExpandedChange = useCallback((next: boolean) => {
    setProjectHudExpanded(next);
    if (next && window.innerWidth < 640) {
      setUtilityBarCollapsed(true);
    }
  }, []);

  const handleUtilityBarCollapsedChange = useCallback((next: boolean) => {
    setUtilityBarCollapsed(next);
    if (!next && window.innerWidth < 640) {
      setProjectHudExpanded(false);
    }
  }, []);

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
    canvasCursor,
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
      setDepotPopover(null);
      setTrackPopover(null);
      setFocusedDivisionId(null);
      setActiveDraftPhaseIdx(0);
      setShowRouteIdeasModal(false);
      setProtoRouteBatch(null);
      setSelectedProtoRouteId(null);
      setPinnedProtoRouteId(null);
      setProtoReplacedNotice(null);
      protoSettingsKeyRef.current = '';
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
    (opts: NewCityLaunchOpts) => {
      setTutorialSession(null);
      const state = generateNewCity(opts.cityName, opts.agencyName, opts.mode, opts.seed, {
        enableRedevelopments: opts.enableRedevelopments,
        districtScale: opts.districtScale,
      });
      initCitySession(state);
    },
    [initCitySession, setTutorialSession]
  );

  const handleLoadCityState = useCallback(
    (state: GameState) => {
      setTutorialSession(null);
      initCitySession(state);
    },
    [initCitySession, setTutorialSession]
  );

  const animateCameraToSuggestion = useCallback(
    (s: ProtoRouteSuggestion) => {
      if (!s.path.length) return;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of s.path) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const targetX = ((minX + maxX) / 2 + 0.5) * TILE_SIZE;
      const targetY = ((minY + maxY) / 2 + 0.5) * TILE_SIZE;
      const spanWorldX = Math.max(12, maxX - minX + 12) * TILE_SIZE;
      const spanWorldY = Math.max(10, maxY - minY + 12) * TILE_SIZE;
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      const targetZoom = Math.max(
        0.32,
        Math.min(1.25, Math.min((vw * 0.62) / spanWorldX, (vh * 0.62) / spanWorldY))
      );

      if (protoCamAnimRef.current) cancelAnimationFrame(protoCamAnimRef.current);
      const startX = camRef.current.x;
      const startY = camRef.current.y;
      const startZ = camRef.current.zoom;
      const t0 = performance.now();
      const durMs = 340;
      const tick = (now: number) => {
        const u = Math.min(1, (now - t0) / durMs);
        const ease = 1 - Math.pow(1 - u, 3);
        camRef.current.x = startX + (targetX - startX) * ease;
        camRef.current.y = startY + (targetY - startY) * ease;
        camRef.current.zoom = startZ + (targetZoom - startZ) * ease;
        if (u < 1) protoCamAnimRef.current = requestAnimationFrame(tick);
        else protoCamAnimRef.current = null;
      };
      protoCamAnimRef.current = requestAnimationFrame(tick);
    },
    [camRef]
  );

  const advisorSettingsKey = gameState
    ? JSON.stringify(gameState.settings?.routeAdvisorSettings || {})
    : '';

  const buildProtoBatch = useCallback(
    (forceNewSeed: boolean) => {
      const st = gameStateRef.current;
      if (!st) return null;
      if (forceNewSeed) {
        protoSeedRef.current += 97 + Math.floor(Math.random() * 53);
      } else if (protoSeedRef.current === 101) {
        protoSeedRef.current = (st.seed || 1000) + 17 + (st.day || 1) * 7;
      }
      const next = generateProtoRouteBatch(st, protoSeedRef.current);
      protoSettingsKeyRef.current = JSON.stringify(st.settings?.routeAdvisorSettings || {});
      setProtoRouteBatch(next);
      setProtoReplacedNotice(null);
      setSelectedProtoRouteId((prev) =>
        next.suggestions.some((s) => s.id === prev) ? prev : next.suggestions[0]?.id ?? null
      );
      if (pinnedProtoRouteId && !next.suggestions.some((s) => s.id === pinnedProtoRouteId)) {
        setPinnedProtoRouteId(null);
      }
      return next;
    },
    [pinnedProtoRouteId]
  );

  const handleToggleRouteIdeas = useCallback(() => {
    if (showRouteIdeasModal) {
      setShowRouteIdeasModal(false);
      return;
    }
    const needsGen = !protoRouteBatch || protoSettingsKeyRef.current !== advisorSettingsKey;
    const activeBatch = needsGen ? buildProtoBatch(false) : protoRouteBatch;
    const pick =
      activeBatch?.suggestions.find((s) => s.id === selectedProtoRouteId) ||
      activeBatch?.suggestions[0];
    if (pick) {
      setSelectedProtoRouteId(pick.id);
      animateCameraToSuggestion(pick);
    }
    setShowRouteIdeasModal(true);
  }, [
    advisorSettingsKey,
    animateCameraToSuggestion,
    buildProtoBatch,
    protoRouteBatch,
    selectedProtoRouteId,
    showRouteIdeasModal,
  ]);

  const handleRefreshRouteIdeas = useCallback(() => {
    const next = buildProtoBatch(true);
    if (next?.suggestions[0]) {
      setSelectedProtoRouteId(next.suggestions[0].id);
      animateCameraToSuggestion(next.suggestions[0]);
    }
  }, [animateCameraToSuggestion, buildProtoBatch]);

  // Regenerate cached proto routes when advisor settings change while modal is open
  useEffect(() => {
    if (!showRouteIdeasModal || !gameState) return;
    if (protoSettingsKeyRef.current && protoSettingsKeyRef.current !== advisorSettingsKey) {
      buildProtoBatch(false);
    }
  }, [advisorSettingsKey, buildProtoBatch, gameState, showRouteIdeasModal]);

  // Auto-remove & replace cached proto routes once player builds >= 60% of their corridor
  const routeCoverageSig = gameState
    ? gameState.routes
        .filter((r) => !r.isBlueprint)
        .map((r) => `${r.id}:${r.mode}:${r.path.length}`)
        .join('|')
    : '';
  useEffect(() => {
    if (!gameState || !protoRouteBatch || !protoRouteBatch.suggestions.length) return;
    const { nextBatch, replacedIds } = replaceCoveredProtoRoutes(gameState, protoRouteBatch);
    if (replacedIds.length === 0) return;
    setProtoRouteBatch(nextBatch);
    if (pinnedProtoRouteId && replacedIds.includes(pinnedProtoRouteId)) {
      setPinnedProtoRouteId(null);
    }
    if (selectedProtoRouteId && replacedIds.includes(selectedProtoRouteId)) {
      setSelectedProtoRouteId(nextBatch.suggestions[0]?.id ?? null);
    }
    const msg =
      replacedIds.length === 1
        ? 'Built — replaced with a new suggestion.'
        : `${replacedIds.length} ideas built — replaced with new suggestions.`;
    setProtoReplacedNotice(msg);
    showToast(msg);
  }, [gameState, pinnedProtoRouteId, protoRouteBatch, routeCoverageSig, selectedProtoRouteId, showToast]);

  const activeProtoRoutePreview: ProtoRouteSuggestion | null = (() => {
    if (!protoRouteBatch) return null;
    if (showRouteIdeasModal) {
      return (
        protoRouteBatch.suggestions.find((s) => s.id === selectedProtoRouteId) ||
        protoRouteBatch.suggestions[0] ||
        null
      );
    }
    if (pinnedProtoRouteId) {
      return protoRouteBatch.suggestions.find((s) => s.id === pinnedProtoRouteId) || null;
    }
    return null;
  })();

  useAppSimulationLoop({
    gameState,
    gameStateRef,
    simSpeedRef,
    activeToolRef,
    canvasRef,
    camRef,
    hoveredStopClusterIdRef,
    lastAnnouncedRedevIdRef,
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
    zurichZonePreview,
    showLondonRingOverlay,
    showZurichZoneOverlay,
    protoRoutePreview: activeProtoRoutePreview,
    protoRoutePinned: Boolean(!showRouteIdeasModal && pinnedProtoRouteId),
    blockingModalOpen,
    setShowRedevelopmentModal,
    syncHud,
    showToast,
  });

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

  const openStationBoxEditorRef = useRef<((stn: Station) => void) | null>(null);
  const handleTileInspectOpenStation = useCallback((stn: Station) => {
    openStationBoxEditorRef.current?.(stn);
  }, []);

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
    setDepotPopover,
    setTrackPopover,
    setLoopOrIslandPopover,
    findCurbClusterAtWorld,
    worldToScreen,
    chargeCapital,
    showToast,
    syncHud,
    onOpenStationBoxEditor: handleTileInspectOpenStation,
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
    handleCommitCutawayStation,
    handleRenameDepot,
    handleBuyVehicles,
    handleSellVehicle,
    handleStartDraftProject,
    handleExitDraftMode,
    handleAddPhaseToProject,
    handleSplitProjectIntoPhases,
    handleMoveProjectItemToPhase,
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
    handleOpenProjectStationIn3D,
    handleRemoveDraftProjectStation,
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
  openStationBoxEditorRef.current = handleOpenStationBoxEditor;

  const handleToggleStopTerminus = useCallback(
    (routeId: string, stopId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      applyToggleStopTerminus(st, stopPopover, setStopPopover, syncHud, showToast, routeId, stopId);
    },
    [setStopPopover, showToast, stopPopover, syncHud]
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
      stopPopover ||
        terminalPopover ||
        stationPopover ||
        depotPopover ||
        trackPopover ||
        loopOrIslandPopover
    ),
    onCloseAllPopovers: () => {
      setStopPopover(null);
      setTerminalPopover(null);
      setStationPopover(null);
      setDepotPopover(null);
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
            className="block w-full h-full touch-none"
            style={{ cursor: canvasCursor }}
          />

          {/* Top Header with Agency, Treasury, 3-Icon Governance Pill & Byline */}
          <TopHeader
            gameState={gameState}
            onOpenGovernanceModal={(tab) => setGovernanceTab(tab)}
            onOpenLedgerModal={() => setShowLedgerModal(true)}
            onOpenRedevelopmentModal={() => setShowRedevelopmentModal(true)}
            onHeaderBottomChange={setTopHeaderBottom}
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
            onMoveProjectItemToPhase={handleMoveProjectItemToPhase}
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
            onCommitCutawayStation={handleCommitCutawayStation}
            onSwitchProjectStation={(id) => handleOpenProjectStationIn3D(id)}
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
            onSelectUpgradeTrack={(specId) =>
              setActiveTool({ kind: 'upgrade_track', specId })
            }
          />

          {/* Shared Top Row: Draft/Active Project HUD (left) & Collapsible 5-Button Map Tools (right) */}
          <div
            style={{ top: `${Math.max(54, topHeaderBottom + 6)}px` }}
            className="fixed inset-x-2 sm:inset-x-4 z-25 flex items-start justify-between gap-2 transition-[top] duration-150 pointer-events-none"
          >
            <ProjectCornerHud
              inline
              gameState={gameState}
              activeDraftPhaseIdx={activeDraftPhaseIdx}
              hasActiveTool={Boolean(activeTool)}
              expanded={projectHudExpanded}
              onExpandedChange={handleProjectHudExpandedChange}
              onFinalizeProject={handleFinalizeProject}
              onDiscardProject={handleDiscardProject}
              onOpenProjectsDrawer={() => {
                setActiveTool(null);
                setActiveDrawer('infra');
              }}
              onOpenProjectStationIn3D={handleOpenProjectStationIn3D}
              onRemoveDraftProjectStation={handleRemoveDraftProjectStation}
              topOffsetPx={topHeaderBottom + 6}
            />

            <UtilityDrawer
              inline
              collapsed={utilityBarCollapsed}
              onCollapsedChange={handleUtilityBarCollapsedChange}
              gameState={gameState}
              simSpeed={simSpeed}
              onSetSimSpeed={setSimSpeed}
              activeElevationView={activeElevationView}
              onSetElevationView={setActiveElevationView}
              overlayMode={overlayMode}
              onSetOverlayMode={setOverlayMode}
              showNeighbourhoods={showNeighbourhoods}
              onToggleNeighbourhoods={() => setShowNeighbourhoods((v) => !v)}
              showFareZones={
                gameState.activeFareModel === 'london'
                  ? showLondonRingOverlay
                  : showZurichZoneOverlay
              }
              onToggleFareZones={() => {
                if (gameState.activeFareModel === 'london') {
                  setShowLondonRingOverlay((v) => {
                    const next = !v;
                    showToast(next ? 'London fare rings shown.' : 'London fare rings hidden.');
                    return next;
                  });
                } else {
                  setShowZurichZoneOverlay((v) => {
                    const next = !v;
                    showToast(next ? 'Zurich fare zones shown.' : 'Zurich fare zones hidden.');
                    return next;
                  });
                }
              }}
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
              showRouteIdeas={showRouteIdeasModal}
              hasPinnedRouteIdea={Boolean(pinnedProtoRouteId)}
              onToggleRouteIdeas={handleToggleRouteIdeas}
            />
          </div>

          {/* On-demand Advisory Route Suggestions Modal */}
          {showRouteIdeasModal && protoRouteBatch && (
            <RouteSuggestionsModal
              gameState={gameState}
              batch={protoRouteBatch}
              selectedId={selectedProtoRouteId}
              pinnedId={pinnedProtoRouteId}
              replacedNotice={protoReplacedNotice}
              topOffsetPx={topHeaderBottom + 6}
              onSelectSuggestion={(s) => {
                setSelectedProtoRouteId(s.id);
                animateCameraToSuggestion(s);
              }}
              onTogglePin={(id) =>
                setPinnedProtoRouteId((prev) => {
                  const next = prev === id ? null : id;
                  showToast(next ? 'Pinned route idea on map.' : 'Unpinned route idea.');
                  return next;
                })
              }
              onRefresh={handleRefreshRouteIdeas}
              onClose={() => setShowRouteIdeasModal(false)}
            />
          )}

          {/* Compact chip when a route idea stays pinned after closing modal */}
          {!showRouteIdeasModal && pinnedProtoRouteId && activeProtoRoutePreview && (
            <div
              style={{ top: `${Math.max(100, topHeaderBottom + 52)}px` }}
              className="fixed right-2 sm:right-4 z-25 flex items-center gap-1.5 rounded-lg bg-slate-950/90 border border-slate-600/80 px-2.5 py-1 text-[10.5px] text-slate-100 shadow-lg pointer-events-auto"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeProtoRoutePreview.color }}
              />
              <button
                type="button"
                onClick={() => {
                  setSelectedProtoRouteId(activeProtoRoutePreview.id);
                  setShowRouteIdeasModal(true);
                  animateCameraToSuggestion(activeProtoRoutePreview);
                }}
                className="font-semibold hover:text-sky-300 cursor-pointer truncate max-w-[160px]"
              >
                Pinned: {activeProtoRoutePreview.title}
              </button>
              <button
                type="button"
                onClick={() => setPinnedProtoRouteId(null)}
                aria-label="Dismiss pinned route idea"
                className="ml-0.5 text-slate-400 hover:text-white cursor-pointer font-bold px-1"
              >
                ×
              </button>
            </div>
          )}

          {/* Bottom Navigation Bar (hidden while placing/editing tools are active or mobile keyboard is open) */}
          {!activeTool && !isMobileTyping && (
            <BottomNav activeDrawer={activeDrawer} onSelectDrawer={handleSelectDrawer} />
          )}

          <AppMapOverlays
            gameState={gameState}
            activeTool={activeTool}
            toastMsg={toastMsg}
            tutorialSession={tutorialSession}
            hoveredStopCluster={hoveredStopCluster}
            stopPopover={stopPopover}
            hoveredTerminal={hoveredTerminal}
            terminalPopover={terminalPopover}
            stationPopover={stationPopover}
            depotPopover={depotPopover}
            loopOrIslandPopover={loopOrIslandPopover}
            trackPopover={trackPopover}
            onLocateTile={handleLocateTile}
            onSwitchTutorialModule={handleSwitchTutorialModule}
            onSkipTutorialStep={handleSkipTutorialStep}
            onExitTutorial={handleExitTutorial}
            setStopPopover={setStopPopover}
            setTerminalPopover={setTerminalPopover}
            setStationPopover={setStationPopover}
            setDepotPopover={setDepotPopover}
            setLoopOrIslandPopover={setLoopOrIslandPopover}
            setTrackPopover={setTrackPopover}
            setSelectedRouteId={setSelectedRouteId}
            setHighlightRouteStopsId={setHighlightRouteStopsId}
            setFocusedDivisionId={setFocusedDivisionId}
            setActiveDrawer={setActiveDrawer}
            onRenameStopCluster={handleRenameStopCluster}
            onToggleStopTerminus={handleToggleStopTerminus}
            onExpandTerminal={handleStartExpandTerminal}
            onRenameTerminal={handleRenameTerminal}
            onUpdateTerminalSpeedLimit={handleUpdateTerminalSpeedLimit}
            onBuyTerminalWashroom={handleBuyTerminalWashroom}
            onBuyTerminalRetail={handleBuyTerminalRetail}
            onRenameStation={handleRenameStation}
            onBuyStationWashroom={handleBuyStationWashroom}
            onBuyStationRetail={handleBuyStationRetail}
            onBuyStationBikeRacks={handleBuyStationBikeRacks}
            onStartBuildBikeHub={handleStartBuildBikeHub}
            onToggleStationBusker={handleToggleStationBusker}
            onToggleAboveGroundPlatformLayout={handleToggleAboveGroundPlatformLayout}
            onOpenStationBoxEditor={handleOpenStationBoxEditor}
            onRenameLoopOrIsland={handleRenameLoopOrIsland}
            onRenameDepot={handleRenameDepot}
            onBuyVehicles={handleBuyVehicles}
            onSellVehicle={handleSellVehicle}
          />

          <AppModals
            gameState={gameState}
            showLedgerModal={showLedgerModal}
            setShowLedgerModal={setShowLedgerModal}
            showRedevelopmentModal={showRedevelopmentModal}
            setShowRedevelopmentModal={setShowRedevelopmentModal}
            governanceTab={governanceTab}
            setGovernanceTab={setGovernanceTab}
            showAllStops={showAllStops}
            setShowAllStops={setShowAllStops}
            londonRingPreview={londonRingPreview}
            setLondonRingPreview={setLondonRingPreview}
            zurichZonePreview={zurichZonePreview}
            setZurichZonePreview={setZurichZonePreview}
            showLondonRingOverlay={showLondonRingOverlay}
            setShowLondonRingOverlay={setShowLondonRingOverlay}
            showZurichZoneOverlay={showZurichZoneOverlay}
            setShowZurichZoneOverlay={setShowZurichZoneOverlay}
            onLocateTile={handleLocateTile}
            onStartTutorial={handleStartTutorial}
            onExitToTitle={() => {
              setGovernanceTab(null);
              setTutorialSession(null);
              gameStateRef.current = null;
              setGameState(null);
            }}
            syncHud={syncHud}
            showToast={showToast}
          />
        </div>
      )}

      <AppLaunchTunnel
        launchTunnelActive={launchTunnelActive}
        launchGameReady={launchGameReady}
        tunnelPreviewMode={tunnelPreviewMode}
        hasGameState={Boolean(gameState)}
        previewReady={previewReady}
        onLaunchCovered={() => {
          const opts = consumePendingNewCityOpts();
          if (opts) handleStartNewCity(opts);
        }}
        onLaunchDone={finishLaunchTunnel}
        onPreviewCovered={handlePreviewCovered}
        onPreviewDone={finishPreviewTunnel}
      />
    </>
  );
}
