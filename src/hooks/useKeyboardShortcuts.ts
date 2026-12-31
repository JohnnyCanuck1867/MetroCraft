import React, { useCallback, useEffect, useRef } from 'react';
import {
  ActiveTool,
  DrawerKey,
  ElevationKey,
  GameState,
  GRID_H,
  GRID_W,
} from '../types/game';
import {
  buildPlatformTiles,
  tryNudgePlatform,
  tryRotatePlatform,
} from '../engine/stations';
import { getDefaultSaveSlotKey, saveCityToLocalStorage } from '../utils/storage';
import {
  eventMatchesBinding,
  isTextEditingTarget,
  markKeyboardDetected,
  useKeybindings,
} from '../utils/keybindings';
import { formatSpeedFactor, stepSpeedTick } from '../components/console/SpeedDrum';

const ELEVATION_LEVELS: ElevationKey[] = ['1', '0', '-1', '-2', '-3'];
const ELEVATION_LABELS: Record<ElevationKey, string> = {
  all: 'All Levels',
  '1': 'Elevated (+1)',
  '0': 'Surface (0)',
  '-1': 'Shallow (-1)',
  '-2': 'Medium (-2)',
  '-3': 'Deep (-3)',
};

export type GovernanceTabKey = 'operations' | 'fares' | 'schedule' | 'settings' | 'guide' | 'save';

interface UseKeyboardShortcutsDeps {
  gameState: GameState | null;
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  simSpeed: number;
  setSimSpeed: React.Dispatch<React.SetStateAction<number>>;
  activeElevationView: ElevationKey;
  setActiveElevationView: React.Dispatch<React.SetStateAction<ElevationKey>>;
  activeDrawer: DrawerKey;
  onSelectDrawer: (d: Exclude<DrawerKey, null>) => void;
  onCloseDrawer: () => void;
  governanceTab: GovernanceTabKey | null;
  setGovernanceTab: React.Dispatch<React.SetStateAction<GovernanceTabKey | null>>;
  showLedgerModal: boolean;
  setShowLedgerModal: React.Dispatch<React.SetStateAction<boolean>>;
  showRedevelopmentModal: boolean;
  setShowRedevelopmentModal: React.Dispatch<React.SetStateAction<boolean>>;
  hasOpenPopover: boolean;
  onCloseAllPopovers: () => void;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setRampDirIdx: React.Dispatch<React.SetStateAction<number>>;
  onRotateDepotGhost: () => void;
  onConfirmDepotGhost: () => void;
  onConfirmPortalGhost: () => void;
  onConfirmBusTerminal: () => void;
  onConfirmStationBox: () => void;
  onConfirmSuggestRowStops: () => void;
  onConfirmCorridorTrack: () => void;
  onConfirmTrackWidening: () => void;
  onConfirmClosingLeg: () => void;
  onUndoRouteWaypoint: () => void;
  onUndoCorridorWaypoint: () => void;
  onUndoTrackTile: () => void;
  onUndoBusTerminalTile: () => void;
  showToast: (msg: string) => void;
  launchTunnelActive: boolean;
}

export function useKeyboardShortcuts(deps: UseKeyboardShortcutsDeps) {
  const {
    gameState,
    gameStateRef,
    activeToolRef,
    simSpeed,
    setSimSpeed,
    activeElevationView,
    setActiveElevationView,
    activeDrawer,
    onSelectDrawer,
    onCloseDrawer,
    governanceTab,
    setGovernanceTab,
    showLedgerModal,
    setShowLedgerModal,
    showRedevelopmentModal,
    setShowRedevelopmentModal,
    hasOpenPopover,
    onCloseAllPopovers,
    setActiveTool,
    setRampDirIdx,
    onRotateDepotGhost,
    onConfirmDepotGhost,
    onConfirmPortalGhost,
    onConfirmBusTerminal,
    onConfirmStationBox,
    onConfirmSuggestRowStops,
    onConfirmCorridorTrack,
    onConfirmTrackWidening,
    onConfirmClosingLeg,
    onUndoRouteWaypoint,
    onUndoCorridorWaypoint,
    onUndoTrackTile,
    onUndoBusTerminalTile,
    showToast,
    launchTunnelActive,
  } = deps;

  const { bindings } = useKeybindings();
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  const lastNonZeroSpeedRef = useRef<number>(1);
  if (simSpeed > 0) {
    lastNonZeroSpeedRef.current = simSpeed;
  }
  const simSpeedRef = useRef(simSpeed);
  simSpeedRef.current = simSpeed;

  const elevRef = useRef(activeElevationView);
  elevRef.current = activeElevationView;

  const lastSpecificElevRef = useRef<Exclude<ElevationKey, 'all'>>('0');
  if (activeElevationView !== 'all') {
    lastSpecificElevRef.current = activeElevationView;
  }

  const rotateActiveTool = useCallback(
    (ccw: boolean): boolean => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !tool) return false;

      if (tool.kind === 'build_depot') {
        onRotateDepotGhost();
        return true;
      }
      if (tool.kind === 'build_portal' || tool.kind === 'build_ramp') {
        setRampDirIdx((i) => (i + (ccw ? 3 : 1)) % 4);
        return true;
      }
      if (tool.kind === 'build_loop' && tool.shape === '1x2') {
        setActiveTool((prev) =>
          prev && prev.kind === 'build_loop'
            ? { ...prev, orientation: prev.orientation === 'V' ? 'H' : 'V' }
            : prev
        );
        return true;
      }
      if (tool.kind === 'edit_station_box') {
        const existing = tool.stationId
          ? st.stations.find((s) => s.id === tool.stationId) || null
          : null;
        const savedPlatIds = new Set((existing?.platforms || []).map((p) => p.id));
        const selectedDraftPlat =
          tool.selectedPlatId && !savedPlatIds.has(tool.selectedPlatId)
            ? tool.draftPlatforms.find((p) => p.id === tool.selectedPlatId) || null
            : null;
        const targetId = selectedDraftPlat ? selectedDraftPlat.id : null;
        const targetOri = selectedDraftPlat ? selectedDraftPlat.orientation : tool.orientation;
        const targetAnchorX = selectedDraftPlat ? selectedDraftPlat.anchorX : tool.anchorX;
        const targetAnchorY = selectedDraftPlat ? selectedDraftPlat.anchorY : tool.anchorY;
        const targetSlide = selectedDraftPlat ? selectedDraftPlat.slide : tool.slide;
        const targetTiles = selectedDraftPlat
          ? selectedDraftPlat.tiles
          : buildPlatformTiles(tool.anchorX, tool.anchorY, tool.orientation, tool.slide);
        const res = tryRotatePlatform(
          st,
          tool.stationId,
          tool.sx,
          tool.sy,
          tool.draftPlatforms,
          tool.draftShafts,
          tool.activeTier,
          targetAnchorX,
          targetAnchorY,
          targetOri,
          targetSlide,
          targetTiles,
          targetId
        );
        if (!res.valid || !res.tiles) {
          showToast(res.reason || 'Cannot rotate platform at this location.');
          return true;
        }
        const nextTiles = res.tiles;
        const nextAnchorX = res.anchorX ?? targetAnchorX;
        const nextAnchorY = res.anchorY ?? targetAnchorY;
        const nextSlide = res.slide ?? targetSlide;
        setActiveTool((prev) => {
          if (!prev || prev.kind !== 'edit_station_box') return prev;
          if (selectedDraftPlat) {
            return {
              ...prev,
              draftPlatforms: prev.draftPlatforms.map((p) =>
                p.id === selectedDraftPlat.id
                  ? {
                      ...p,
                      anchorX: nextAnchorX,
                      anchorY: nextAnchorY,
                      orientation: res.orientation,
                      slide: nextSlide,
                      tiles: nextTiles,
                    }
                  : p
              ),
              anchorX: nextAnchorX,
              anchorY: nextAnchorY,
              orientation: res.orientation,
              slide: nextSlide,
            };
          }
          return {
            ...prev,
            anchorX: nextAnchorX,
            anchorY: nextAnchorY,
            orientation: res.orientation,
            slide: nextSlide,
          };
        });
        return true;
      }
      return false;
    },
    [activeToolRef, gameStateRef, onRotateDepotGhost, setActiveTool, setRampDirIdx, showToast]
  );

  const nudgeActiveTool = useCallback(
    (dx: number, dy: number): boolean => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !tool) return false;

      if (tool.kind === 'build_depot') {
        setActiveTool((prev) => {
          if (!prev || prev.kind !== 'build_depot') return prev;
          return {
            ...prev,
            ghostX: Math.max(0, Math.min(GRID_W - prev.w, prev.ghostX + dx)),
            ghostY: Math.max(0, Math.min(GRID_H - prev.h, prev.ghostY + dy)),
          };
        });
        return true;
      }

      if (tool.kind === 'build_portal' || tool.kind === 'build_ramp') {
        setActiveTool((prev) => {
          if (!prev || (prev.kind !== 'build_portal' && prev.kind !== 'build_ramp')) return prev;
          const baseX = prev.ghostX ?? Math.floor(GRID_W / 2);
          const baseY = prev.ghostY ?? Math.floor(GRID_H / 2);
          return {
            ...prev,
            ghostX: Math.max(0, Math.min(GRID_W - 1, baseX + dx)),
            ghostY: Math.max(0, Math.min(GRID_H - 1, baseY + dy)),
          };
        });
        return true;
      }

      if (tool.kind === 'edit_station_box') {
        const existing = tool.stationId
          ? st.stations.find((s) => s.id === tool.stationId) || null
          : null;
        const savedPlatIds = new Set((existing?.platforms || []).map((p) => p.id));
        const selectedDraftPlat =
          tool.selectedPlatId && !savedPlatIds.has(tool.selectedPlatId)
            ? tool.draftPlatforms.find((p) => p.id === tool.selectedPlatId) || null
            : null;
        const targetId = selectedDraftPlat ? selectedDraftPlat.id : null;
        const targetOri = selectedDraftPlat ? selectedDraftPlat.orientation : tool.orientation;
        const targetAnchorX = selectedDraftPlat ? selectedDraftPlat.anchorX : tool.anchorX;
        const targetAnchorY = selectedDraftPlat ? selectedDraftPlat.anchorY : tool.anchorY;
        const targetSlide = selectedDraftPlat ? selectedDraftPlat.slide : tool.slide;
        const targetTiles = selectedDraftPlat
          ? selectedDraftPlat.tiles
          : buildPlatformTiles(tool.anchorX, tool.anchorY, tool.orientation, tool.slide);
        const res = tryNudgePlatform(
          st,
          tool.stationId,
          tool.sx,
          tool.sy,
          tool.draftPlatforms,
          tool.draftShafts,
          tool.activeTier,
          targetTiles,
          targetOri,
          dx,
          dy,
          targetId
        );
        if (!res.valid) {
          showToast(res.reason || 'Cannot move platform further in that direction.');
          return true;
        }
        const nextAnchorX = res.anchorX ?? targetAnchorX;
        const nextAnchorY = res.anchorY ?? targetAnchorY;
        const nextSlide = res.slide ?? targetSlide;
        setActiveTool((prev) => {
          if (!prev || prev.kind !== 'edit_station_box') return prev;
          if (selectedDraftPlat) {
            return {
              ...prev,
              draftPlatforms: prev.draftPlatforms.map((p) =>
                p.id === selectedDraftPlat.id
                  ? {
                      ...p,
                      anchorX: nextAnchorX,
                      anchorY: nextAnchorY,
                      slide: nextSlide,
                      tiles: res.tiles,
                    }
                  : p
              ),
              anchorX: nextAnchorX,
              anchorY: nextAnchorY,
              slide: nextSlide,
            };
          }
          return {
            ...prev,
            anchorX: nextAnchorX,
            anchorY: nextAnchorY,
            slide: nextSlide,
          };
        });
        return true;
      }

      return false;
    },
    [activeToolRef, gameStateRef, setActiveTool, showToast]
  );

  const confirmActivePlacement = useCallback((): boolean => {
    const tool = activeToolRef.current;
    if (!tool) return false;
    if (tool.kind === 'build_depot') {
      onConfirmDepotGhost();
      return true;
    }
    if (tool.kind === 'build_portal' || tool.kind === 'build_ramp') {
      onConfirmPortalGhost();
      return true;
    }
    if (tool.kind === 'build_bus_terminal') {
      onConfirmBusTerminal();
      return true;
    }
    if (tool.kind === 'edit_station_box') {
      onConfirmStationBox();
      return true;
    }
    if (tool.kind === 'suggest_row_stops') {
      onConfirmSuggestRowStops();
      return true;
    }
    if (tool.kind === 'build_track' && tool.waypoints && tool.waypoints.length >= 2) {
      onConfirmCorridorTrack();
      return true;
    }
    if (tool.kind === 'upgrade_track' && tool.spanStart && tool.spanEnd) {
      onConfirmTrackWidening();
      return true;
    }
    if (
      (tool.kind === 'draw_route' || tool.kind === 'branch_draw') &&
      tool.closingPreviewLeg &&
      tool.closingPreviewLeg.length > 0
    ) {
      onConfirmClosingLeg();
      return true;
    }
    return false;
  }, [
    activeToolRef,
    onConfirmBusTerminal,
    onConfirmClosingLeg,
    onConfirmCorridorTrack,
    onConfirmDepotGhost,
    onConfirmPortalGhost,
    onConfirmStationBox,
    onConfirmSuggestRowStops,
    onConfirmTrackWidening,
  ]);

  const undoActiveAction = useCallback((): boolean => {
    const tool = activeToolRef.current;
    if (!tool) return false;
    if (tool.kind === 'draw_route' || tool.kind === 'branch_draw') {
      onUndoRouteWaypoint();
      return true;
    }
    if (tool.kind === 'build_track') {
      if (tool.waypoints && tool.waypoints.length > 0) onUndoCorridorWaypoint();
      else onUndoTrackTile();
      return true;
    }
    if (tool.kind === 'build_bus_terminal') {
      onUndoBusTerminalTile();
      return true;
    }
    return false;
  }, [
    activeToolRef,
    onUndoBusTerminalTile,
    onUndoCorridorWaypoint,
    onUndoRouteWaypoint,
    onUndoTrackTile,
  ]);

  useEffect(() => {
    if (!gameState || launchTunnelActive) return;

    const onKeyDown = (e: KeyboardEvent) => {
      markKeyboardDetected();
      if (document.body.dataset.rebindCapture === '1') return;
      if (document.body.dataset.cutawayEditorOpen === '1') return;
      if (isTextEditingTarget(e.target)) return;

      const b = bindingsRef.current;

      // Cancel / Close modal priority
      if (eventMatchesBinding(e, b.cancelAction)) {
        if (governanceTab) {
          const evt = new CustomEvent('mc:governance-escape', { cancelable: true });
          const allowed = window.dispatchEvent(evt);
          if (allowed) setGovernanceTab(null);
          e.preventDefault();
          return;
        }
        if (showLedgerModal) {
          setShowLedgerModal(false);
          e.preventDefault();
          return;
        }
        if (showRedevelopmentModal) {
          setShowRedevelopmentModal(false);
          e.preventDefault();
          return;
        }
        if (hasOpenPopover) {
          onCloseAllPopovers();
          e.preventDefault();
          return;
        }
        if (activeToolRef.current) {
          setActiveTool(null);
          e.preventDefault();
          return;
        }
        if (activeDrawer) {
          onCloseDrawer();
          e.preventDefault();
          return;
        }
        return;
      }

      // Quick Save (Ctrl+S / Cmd+S) works anywhere in-city
      if (eventMatchesBinding(e, b.quickSave)) {
        e.preventDefault();
        const st = gameStateRef.current;
        if (!st) return;
        const slotKey = getDefaultSaveSlotKey(st);
        const res = saveCityToLocalStorage(st, { slotKey });
        showToast(
          res.ok
            ? `Quick-saved ${st.cityName} (${res.sizeKb} KB).`
            : res.error || 'Quick save failed.'
        );
        return;
      }

      const blockingModal = Boolean(governanceTab || showLedgerModal || showRedevelopmentModal);

      // Allow Governance toggle key to close Governance modal if open
      if (eventMatchesBinding(e, b.drawerGovernance)) {
        e.preventDefault();
        if (governanceTab) setGovernanceTab(null);
        else if (!showLedgerModal && !showRedevelopmentModal) setGovernanceTab('operations');
        return;
      }

      if (blockingModal) return;

      // Ctrl + Arrows / Numpad nudge active station box, depot, or portal ghost
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        let ndx = 0;
        let ndy = 0;
        if (e.code === 'ArrowUp' || e.code === 'Numpad8') ndy = -1;
        else if (e.code === 'ArrowDown' || e.code === 'Numpad2') ndy = 1;
        else if (e.code === 'ArrowLeft' || e.code === 'Numpad4') ndx = -1;
        else if (e.code === 'ArrowRight' || e.code === 'Numpad6') ndx = 1;
        if ((ndx !== 0 || ndy !== 0) && nudgeActiveTool(ndx, ndy)) {
          e.preventDefault();
          return;
        }
        if (e.code === 'KeyZ' && undoActiveAction()) {
          e.preventDefault();
          return;
        }
      }

      // Simulation speed
      if (eventMatchesBinding(e, b.togglePause) && !e.repeat) {
        e.preventDefault();
        const cur = simSpeedRef.current;
        if (cur > 0) {
          lastNonZeroSpeedRef.current = cur;
          setSimSpeed(0);
          showToast('Simulation paused.');
        } else {
          const next = lastNonZeroSpeedRef.current > 0 ? lastNonZeroSpeedRef.current : 1;
          setSimSpeed(next);
          showToast(`Speed: ${next}×`);
        }
        return;
      }

      if (eventMatchesBinding(e, b.speedUp)) {
        e.preventDefault();
        const next = stepSpeedTick(simSpeedRef.current, 1);
        if (next > 0) lastNonZeroSpeedRef.current = next;
        setSimSpeed(next);
        showToast(next === 0 ? 'Simulation paused.' : `Speed: ${formatSpeedFactor(next)}×`);
        return;
      }

      if (eventMatchesBinding(e, b.speedDown)) {
        e.preventDefault();
        const next = stepSpeedTick(simSpeedRef.current, -1);
        if (next > 0) lastNonZeroSpeedRef.current = next;
        setSimSpeed(next);
        showToast(next === 0 ? 'Simulation paused.' : `Speed: ${formatSpeedFactor(next)}×`);
        return;
      }

      // Elevation layers
      if (eventMatchesBinding(e, b.elevUp)) {
        e.preventDefault();
        const cur = elevRef.current;
        const next: ElevationKey =
          cur === 'all'
            ? lastSpecificElevRef.current
            : ELEVATION_LEVELS[Math.max(0, ELEVATION_LEVELS.indexOf(cur) - 1)];
        setActiveElevationView(next);
        showToast(`Elevation: ${ELEVATION_LABELS[next]}`);
        return;
      }

      if (eventMatchesBinding(e, b.elevDown)) {
        e.preventDefault();
        const cur = elevRef.current;
        const next: ElevationKey =
          cur === 'all'
            ? lastSpecificElevRef.current
            : ELEVATION_LEVELS[
                Math.min(ELEVATION_LEVELS.length - 1, ELEVATION_LEVELS.indexOf(cur) + 1)
              ];
        setActiveElevationView(next);
        showToast(`Elevation: ${ELEVATION_LABELS[next]}`);
        return;
      }

      if (eventMatchesBinding(e, b.elevAll) && !e.repeat) {
        e.preventDefault();
        const next: ElevationKey = elevRef.current === 'all' ? lastSpecificElevRef.current : 'all';
        setActiveElevationView(next);
        showToast(`Elevation: ${ELEVATION_LABELS[next]}`);
        return;
      }

      // Drawers
      if (eventMatchesBinding(e, b.drawerBuild) && !e.repeat) {
        e.preventDefault();
        onSelectDrawer('infra');
        return;
      }
      if (eventMatchesBinding(e, b.drawerRoutes) && !e.repeat) {
        e.preventDefault();
        onSelectDrawer('routes');
        return;
      }
      if (eventMatchesBinding(e, b.drawerDepots) && !e.repeat) {
        e.preventDefault();
        onSelectDrawer('depots');
        return;
      }
      if (eventMatchesBinding(e, b.drawerMap) && !e.repeat) {
        e.preventDefault();
        onSelectDrawer('sysmap');
        return;
      }

      // Contextual Building Controls
      if (eventMatchesBinding(e, b.rotateCCW) && !e.repeat && rotateActiveTool(true)) {
        e.preventDefault();
        return;
      }
      if (eventMatchesBinding(e, b.rotateCW) && !e.repeat && rotateActiveTool(false)) {
        e.preventDefault();
        return;
      }
      if (eventMatchesBinding(e, b.undoAction) && undoActiveAction()) {
        e.preventDefault();
        return;
      }
      if (
        (eventMatchesBinding(e, b.confirmAction) ||
          (b.confirmAction === 'Enter' &&
            e.code === 'NumpadEnter' &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey &&
            !e.shiftKey)) &&
        !e.repeat &&
        confirmActivePlacement()
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDrawer,
    activeToolRef,
    confirmActivePlacement,
    gameState,
    gameStateRef,
    governanceTab,
    hasOpenPopover,
    launchTunnelActive,
    nudgeActiveTool,
    onCloseAllPopovers,
    onCloseDrawer,
    onSelectDrawer,
    rotateActiveTool,
    setActiveElevationView,
    setActiveTool,
    setGovernanceTab,
    setShowLedgerModal,
    setShowRedevelopmentModal,
    setSimSpeed,
    showLedgerModal,
    showRedevelopmentModal,
    showToast,
    undoActiveAction,
  ]);

  return {
    rotateActiveTool,
    confirmActivePlacement,
  };
}
