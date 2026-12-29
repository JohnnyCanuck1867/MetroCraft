import { useCallback, useRef } from 'react';
import { idxOf, inBounds } from '../engine/cityGenerator';
import { UseMapTileActionsDeps } from './tileActions/tileActionTypes';
import { handleTileInspect } from './tileActions/tileInspectAction';
import { handleTrackAndStationTool } from './tileActions/tileTrackAndStationActions';
import { handleFacilityAndRouteTool } from './tileActions/tileFacilityAndRouteActions';

export function useMapTileActions({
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
  onOpenStationBoxEditor,
}: UseMapTileActionsDeps) {
  const lastTapInfoRef = useRef<{ time: number; wpIdx: number }>({
    time: 0,
    wpIdx: -1,
  });
  const lastTrackTapRef = useRef<{ time: number; key: string }>({
    time: 0,
    key: '',
  });

  const applyTileAction = useCallback(
    (tx: number, ty: number, wx?: number, wy?: number, isSweep = false) => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !inBounds(tx, ty)) return;
      const ti = idxOf(tx, ty);

      if (!tool) {
        handleTileInspect({
          st,
          tx,
          ty,
          ti,
          wx,
          wy,
          activeElevationView,
          setSelectedStopRef,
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
          showToast,
          onOpenStationBoxEditor,
        });
        return;
      }

      setTrackPopover(null);
      setDepotPopover(null);
      setLoopOrIslandPopover(null);

      const draftProj = st.activeDraftProjectId
        ? (st.projects || []).find(
            (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
          ) || null
        : null;
      const isDraft = Boolean(draftProj);
      const draftFields = draftProj
        ? {
            projectId: draftProj.id,
            phaseIdx: activeDraftPhaseIdx,
            constructionState: 'draft' as const,
            isBlueprint: false,
          }
        : {
            constructionState: 'complete' as const,
            isBlueprint: false,
          };

      const ctx = {
        st,
        tool,
        tx,
        ty,
        ti,
        wx,
        wy,
        isSweep,
        draftProj,
        isDraft,
        draftFields,
        activeElevationView,
        activeDraftPhaseIdx,
        rampDirIdx,
        selectedStopRef,
        activeToolRef,
        camRef,
        lastTapInfoRef,
        lastTrackTapRef,
        setActiveTool,
        setSelectedStopRef,
        setHighlightRouteStopsId,
        chargeCapital,
        showToast,
        syncHud,
      };

      if (handleTrackAndStationTool(ctx)) return;
      handleFacilityAndRouteTool(ctx);
    },
    [
      activeDraftPhaseIdx,
      activeElevationView,
      activeToolRef,
      camRef,
      chargeCapital,
      findCurbClusterAtWorld,
      gameStateRef,
      rampDirIdx,
      selectedStopRef,
      setActiveTool,
      setHighlightRouteStopsId,
      setHoveredStopCluster,
      setHoveredTerminal,
      setSelectedStopRef,
      setStationPopover,
      setDepotPopover,
      setStopPopover,
      setTerminalPopover,
      setTrackPopover,
      setLoopOrIslandPopover,
      showToast,
      syncHud,
      worldToScreen,
      onOpenStationBoxEditor,
    ]
  );

  return { applyTileAction };
}
