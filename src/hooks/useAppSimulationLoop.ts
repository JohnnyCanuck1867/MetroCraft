import { MutableRefObject, useEffect, useMemo } from 'react';
import {
  ActiveTool,
  ElevationKey,
  GameState,
  LondonRingPreview,
  OverlayMode,
  ZurichZonePreview,
} from '../types/game';
import { stepSimulationTick } from '../engine/simulation';
import { renderMapCanvas } from '../engine/renderer';
import {
  clampZurichZoneCount,
  getZurichCoreWardId,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
} from '../engine/fares/zurichZones';
import { getLondonZoneCenter, normalizeLondonRadii } from '../engine/fareModels';
import { CameraState } from '../engine/render/renderUtils';
import type { ProtoRouteSuggestion } from '../engine/routeRecommender';

interface UseAppSimulationLoopParams {
  gameState: GameState | null;
  gameStateRef: MutableRefObject<GameState | null>;
  simSpeedRef: MutableRefObject<number>;
  activeToolRef: MutableRefObject<ActiveTool>;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  camRef: MutableRefObject<CameraState>;
  hoveredStopClusterIdRef: MutableRefObject<string | null>;
  lastAnnouncedRedevIdRef: MutableRefObject<string | null>;
  activeElevationView: ElevationKey;
  overlayMode: OverlayMode;
  showNeighbourhoods: boolean;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  focusedDivisionId: string | null;
  rampDirIdx: number;
  showAllStops: boolean;
  selectedStopRef: { routeId: string; stopId: string } | null;
  londonRingPreview: LondonRingPreview | null;
  zurichZonePreview: ZurichZonePreview | null;
  showLondonRingOverlay: boolean;
  showZurichZoneOverlay: boolean;
  protoRoutePreview?: ProtoRouteSuggestion | null;
  protoRoutePinned?: boolean;
  blockingModalOpen?: boolean;
  setShowRedevelopmentModal: (open: boolean) => void;
  syncHud: () => void;
  showToast: (msg: string) => void;
}

export function useAppSimulationLoop({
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
  protoRoutePreview = null,
  protoRoutePinned = false,
  blockingModalOpen = false,
  setShowRedevelopmentModal,
  syncHud,
  showToast,
}: UseAppSimulationLoopParams) {
  const effectiveLondonPreview = useMemo<LondonRingPreview | null>(() => {
    if (londonRingPreview) return londonRingPreview;
    if (!showLondonRingOverlay || !gameState) return null;
    const lon = gameState.fareModelPricing?.london;
    const zc = lon?.londonZoneCount ?? 4;
    const center = getLondonZoneCenter(gameState);
    const radii = normalizeLondonRadii(lon?.londonZoneRadii, zc);
    return {
      centerX: center.x,
      centerY: center.y,
      zoneCount: zc,
      liveRadii: radii,
      draftRadii: radii,
    };
  }, [londonRingPreview, showLondonRingOverlay, gameState]);

  const effectiveZurichPreview = useMemo<ZurichZonePreview | null>(() => {
    if (zurichZonePreview) return zurichZonePreview;
    if (!showZurichZoneOverlay || !gameState) return null;
    const zh = gameState.fareModelPricing?.zurich;
    const zc = clampZurichZoneCount(zh?.zurichZoneCount ?? 4);
    const assign = normalizeZurichAssignments(zh?.zurichZoneAssignments, gameState, zc, false);
    const prem = normalizeZurichPremiumZones(zh?.zurichPremiumZones, zh?.zurichDoubleCore, zc);
    return {
      zoneCount: zc,
      coreWardId: zh?.zurichCoreWardId || getZurichCoreWardId(gameState),
      doubleCore: prem.length > 0,
      premiumZones: prem,
      liveAssignments: assign,
      draftAssignments: assign,
    };
  }, [zurichZonePreview, showZurichZoneOverlay, gameState]);

  // Main simulation & render RAF loop
  useEffect(() => {
    if (!gameState) return;
    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let drewWhileBlocked = false;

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
        if (canvas && (!blockingModalOpen || !drewWhileBlocked)) {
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
            londonRingPreview: effectiveLondonPreview,
            zurichZonePreview: effectiveZurichPreview,
            protoRoutePreview,
            protoRoutePinned,
          });
          if (blockingModalOpen) drewWhileBlocked = true;
        }

        // Only push periodic HUD React re-renders when sim is actively running and visible
        if (spd > 0 && !blockingModalOpen) {
          hudTimer += dtSec;
          if (hudTimer >= 0.25) {
            hudTimer = 0;
            syncHud();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [
    gameState,
    gameStateRef,
    simSpeedRef,
    activeToolRef,
    lastAnnouncedRedevIdRef,
    setShowRedevelopmentModal,
    activeElevationView,
    overlayMode,
    showNeighbourhoods,
    selectedRouteId,
    highlightRouteStopsId,
    focusedDivisionId,
    rampDirIdx,
    showAllStops,
    selectedStopRef,
    effectiveLondonPreview,
    effectiveZurichPreview,
    protoRoutePreview,
    protoRoutePinned,
    blockingModalOpen,
    syncHud,
    showToast,
    canvasRef,
    camRef,
    hoveredStopClusterIdRef,
  ]);

  return { effectiveLondonPreview, effectiveZurichPreview };
}
