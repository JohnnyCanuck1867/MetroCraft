import React, { useCallback } from 'react';
import {
  ActiveTool,
  ElevationKey,
  GameState,
  INFRA_SPECS,
  TransitMode,
} from '../../types/game';
import { getActiveRedevelopmentDiscount } from '../../engine/redevelopment';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
} from '../../engine/simulation';
import { getStationsCoveringTile } from '../../engine/stations';
import {
  addPhaseToProject,
  computeProjectStats,
  createOrResumeDraftProject,
  discardDraftProject,
  isSandboxInstantBuild,
  moveProjectItemToPhase,
  ProjectPhaseItemKind,
  splitProjectIntoTwoPhases,
  transitionProjectToActiveConstruction,
} from '../../engine/projects';
import {
  commitCurvedCorridor,
  findTrackWideningSpan,
  planCurvedCorridor,
} from '../../engine/trackCurves';

export interface ProjectAndCorridorHandlerDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  activeElevationView: ElevationKey;
  activeDraftPhaseIdx: number;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveDraftPhaseIdx: React.Dispatch<React.SetStateAction<number>>;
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

export function useProjectAndCorridorHandlers({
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
}: ProjectAndCorridorHandlerDeps) {
  const handleStartDraftProject = useCallback(
    (mode: TransitMode) => {
      const st = gameStateRef.current;
      if (!st) return;
      const proj = createOrResumeDraftProject(st, mode);
      setActiveDraftPhaseIdx(0);
      setActiveTool(null);
      setDragBuildEnabled(false);
      syncHud();
      showToast(`Drafting ${proj.name} — tools narrowed to ${mode.toUpperCase()}.`);
    },
    [gameStateRef, setActiveDraftPhaseIdx, setActiveTool, setDragBuildEnabled, showToast, syncHud]
  );

  const handleExitDraftMode = useCallback(() => {
    const st = gameStateRef.current;
    if (!st) return;
    st.activeDraftProjectId = null;
    setActiveTool(null);
    setDragBuildEnabled(false);
    syncHud();
  }, [gameStateRef, setActiveTool, setDragBuildEnabled, syncHud]);

  const handleAddPhaseToProject = useCallback(
    (projectId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const nextIdx = addPhaseToProject(st, projectId);
      setActiveDraftPhaseIdx(nextIdx);
      syncHud();
      showToast(`Added Phase ${nextIdx + 1}.`);
    },
    [gameStateRef, setActiveDraftPhaseIdx, showToast, syncHud]
  );

  const handleSplitProjectIntoPhases = useCallback(
    (projectId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      if (splitProjectIntoTwoPhases(st, projectId)) {
        syncHud();
        showToast('Split project into 2 sequential construction phases.');
      } else {
        showToast('Place at least 2 items before splitting into phases.');
      }
    },
    [gameStateRef, showToast, syncHud]
  );

  const handleMoveProjectItemToPhase = useCallback(
    (
      projectId: string,
      kind: ProjectPhaseItemKind,
      itemId: string,
      targetPhaseIdx: number,
      stationId?: string
    ) => {
      const st = gameStateRef.current;
      if (!st) return;
      if (moveProjectItemToPhase(st, projectId, kind, itemId, targetPhaseIdx, stationId)) {
        syncHud();
      }
    },
    [gameStateRef, syncHud]
  );

  const handleRenameProject = useCallback(
    (projectId: string, name: string) => {
      const st = gameStateRef.current;
      const proj = st?.projects?.find((p) => p.id === projectId);
      if (proj) {
        proj.name = name;
        syncHud();
      }
    },
    [gameStateRef, syncHud]
  );

  const handleFinalizeProject = useCallback(
    (projectId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const proj = (st.projects || []).find(
        (p) => p.id === projectId && p.status === 'drafting'
      );
      if (!proj) return;
      const stats = computeProjectStats(st, projectId);
      if (stats.itemCount === 0) {
        showToast('Draft at least 1 infrastructure item before starting construction.');
        return;
      }
      if (
        !chargeCapital(
          st,
          stats.totalCost,
          'infra',
          `Construct ${proj.name} (${stats.itemCount} items)`
        )
      ) {
        return;
      }
      const instant = isSandboxInstantBuild(st);
      transitionProjectToActiveConstruction(st, projectId);
      setActiveDraftPhaseIdx(0);
      setActiveTool(null);
      setDragBuildEnabled(false);
      recomputeAccessibilityAndDemand(st);
      rebuildLiveVehicles(st);
      syncHud();
      showToast(
        instant
          ? `${proj.name} built instantaneously and opened for service!`
          : st.gameMode === 'sandbox'
          ? `${proj.name} entered Active Construction (1h/phase · Realistic Timelines).`
          : `${proj.name} entered Active Construction ($${stats.totalCost.toFixed(2)}M · 1h/phase).`
      );
    },
    [chargeCapital, gameStateRef, setActiveDraftPhaseIdx, setActiveTool, setDragBuildEnabled, showToast, syncHud]
  );

  const handleDiscardProject = useCallback(
    (projectId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      discardDraftProject(st, projectId);
      setActiveDraftPhaseIdx(0);
      setActiveTool(null);
      setDragBuildEnabled(false);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast('Discarded draft project.');
    },
    [gameStateRef, setActiveDraftPhaseIdx, setActiveTool, setDragBuildEnabled, showToast, syncHud]
  );

  const handleLocateProject = useCallback(
    (projectId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stats = computeProjectStats(st, projectId);
      if (stats.anchorTile) {
        handleLocateTile(stats.anchorTile.x, stats.anchorTile.y);
      }
    },
    [gameStateRef, handleLocateTile]
  );

  const handleUndoCorridorWaypoint = useCallback(() => {
    const tool = activeToolRef.current;
    if (!tool) return;
    if (tool.kind === 'build_track' && tool.waypoints && tool.waypoints.length > 0) {
      setActiveTool({ ...tool, waypoints: tool.waypoints.slice(0, -1) });
    } else if (tool.kind === 'upgrade_track') {
      if (tool.spanEnd) {
        setActiveTool({ ...tool, spanEnd: undefined });
      } else if (tool.spanStart) {
        setActiveTool({ ...tool, spanStart: undefined });
      }
    }
  }, [activeToolRef, setActiveTool]);

  const handleUndoTrackTile = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_track' || !tool.undoStack || tool.undoStack.length === 0) {
      return;
    }
    const lastBatch = tool.undoStack[tool.undoStack.length - 1];
    const removeKeys = new Set(lastBatch.tiles.map((t) => `${t.x},${t.y}:${t.tier}:${t.mode}`));
    st.tracks = st.tracks.filter(
      (tr) => !removeKeys.has(`${tr.x},${tr.y}:${tr.tier}:${tr.mode}`)
    );
    if (lastBatch.costPaid > 0) {
      if (st.gameMode === 'budget') {
        st.treasury += lastBatch.costPaid;
      }
      recordLedgerEntry(st, 'infra', 'Undo Track Build (100% Refund)', lastBatch.costPaid);
    }
    const nextTool = {
      ...tool,
      undoStack: tool.undoStack.slice(0, -1),
    };
    activeToolRef.current = nextTool;
    setActiveTool(nextTool);
    if (lastBatch.costPaid > 0) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(
      `Undid ${lastBatch.tiles.length} track tile(s)${
        lastBatch.costPaid > 0 ? ` (+$${lastBatch.costPaid.toFixed(2)}M refund)` : ''
      }.`
    );
  }, [activeToolRef, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleConfirmCorridorTrack = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_track' || !tool.waypoints || tool.waypoints.length < 2) {
      showToast('Select at least Start and End waypoints before confirming.');
      return;
    }

    const plan = planCurvedCorridor(
      st,
      tool.specId,
      tool.waypoints,
      tool.rrCrossingMode ?? 'overpass'
    );
    if (!plan.valid) {
      showToast(plan.reason || 'Alignment conflict — adjust waypoints.');
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const corridorTiles = plan.subLegs.flatMap((leg) => leg.tiles || []);
    let discSum = 0;
    for (const pt of corridorTiles) {
      discSum += getActiveRedevelopmentDiscount(st, pt.x, pt.y);
    }
    const avgDisc = corridorTiles.length > 0 ? discSum / corridorTiles.length : 0;
    const finalTotalCost =
      avgDisc > 0
        ? +(plan.costBreakdown.total * (1 - avgDisc)).toFixed(2)
        : plan.costBreakdown.total;

    if (!draftProj) {
      const specName = INFRA_SPECS[tool.specId]?.name || 'Curved Corridor';
      if (!chargeCapital(st, finalTotalCost, 'infra', `${specName} (${(plan.totalLengthM / 1000).toFixed(2)}km)`)) {
        return;
      }
    }

    const { addedTiles } = commitCurvedCorridor(st, plan, {
      isDraft: Boolean(draftProj),
      projectId: draftProj?.id,
      phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
    });

    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool({
      kind: 'build_track',
      specId: tool.specId,
      waypoints: [],
      rrCrossingMode: tool.rrCrossingMode ?? 'overpass',
    });
    syncHud();
    let turnbackTip = '';
    if ((plan.mode === 'subway' || plan.mode === 'lrt') && plan.tiles.length >= 2) {
      const ends = [plan.tiles[0], plan.tiles[plan.tiles.length - 1]];
      const missingTurnback = ends.some((ep) => {
        const adj = st.tracks.filter(
          (tr) => tr.tier === plan.tier && Math.abs(tr.x - ep.x) + Math.abs(tr.y - ep.y) === 1
        ).length;
        if (adj >= 2) return false;
        const hasLoop = st.loops.some((l) => {
          if ((l.tier ?? 0) !== plan.tier) return false;
          const lt = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
          return lt.some((p) => Math.abs(p.x - ep.x) + Math.abs(p.y - ep.y) <= 1);
        });
        if (hasLoop) return false;
        const hasTurn = st.tracks.some(
          (tr) =>
            tr.tier === plan.tier &&
            tr.mode === plan.mode &&
            (tr.hasCrossover || tr.crossoverBlueprint || tr.isTailTrack || tr.tailBlueprint) &&
            Math.hypot(tr.x - ep.x, tr.y - ep.y) <= 4.2
        );
        return !hasTurn;
      });
      if (missingTurnback) {
        turnbackTip = ' · Tip: add a Crossover or Tail Track at open end';
      }
    }
    showToast(
      `${draftProj ? 'Drafted' : 'Built'} ${(plan.totalLengthM / 1000).toFixed(2)}km corridor (${addedTiles} new tiles · $${finalTotalCost.toFixed(
        2
      )}M${plan.minRadiusM ? ` · min R ${plan.minRadiusM}m` : ''})${turnbackTip}.`
    );
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleConfirmTrackWidening = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'upgrade_track' || !tool.spanStart || !tool.spanEnd) {
      showToast('Select both Start and End points along an existing rail track.');
      return;
    }

    const targetCount: 3 | 4 = tool.specId === 'upgrade_3track' ? 3 : 4;
    const viewTier = activeElevationView === 'all' ? null : Number(activeElevationView);
    const startTr =
      st.tracks.find(
        (t) => t.x === tool.spanStart!.x && t.y === tool.spanStart!.y && (viewTier === null || t.tier === viewTier)
      ) || st.tracks.find((t) => t.x === tool.spanStart!.x && t.y === tool.spanStart!.y);

    if (!startTr) {
      showToast('Start track tile no longer found at this tier.');
      return;
    }

    const span = findTrackWideningSpan(st, tool.spanStart, tool.spanEnd, targetCount, startTr.tier);
    if (!span.valid || span.upgradeableTiles.length === 0) {
      showToast(span.reason || 'No upgradeable tracks in selected span.');
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    if (!draftProj) {
      if (
        !chargeCapital(
          st,
          span.costBreakdown.total,
          'infra',
          `${targetCount}-Track Widening (${span.upgradeableTiles.length} tiles)`
        )
      ) {
        return;
      }
    }

    const upgSet = new Set(span.upgradeableTiles.map((t) => `${t.x},${t.y}`));
    for (const tr of st.tracks) {
      if (tr.tier !== startTr.tier || !upgSet.has(`${tr.x},${tr.y}`)) continue;
      const currCount = Math.max(tr.trackCount ?? 2, tr.upgradedTrackCountBlueprint ?? 2);
      if (currCount >= targetCount) continue;

      if (draftProj) {
        const onStation =
          getStationsCoveringTile(st, tr.x, tr.y).some((s) => s.tiers.includes(tr.tier)) ||
          st.stations.some((s) => s.x === tr.x && s.y === tr.y && s.tiers.includes(tr.tier));
        const tileEst =
          (targetCount === 3 ? 1.8 : currCount === 3 ? 1.6 : 3.4) +
          (onStation ? (targetCount === 3 ? 1.4 : currCount === 3 ? 1.2 : 2.6) : 0);
        tr.upgradedTrackCountBlueprint = targetCount;
        tr.upgradeBlueprintCost = +((tr.upgradeBlueprintCost || 0) + tileEst).toFixed(2);
        tr.upgradeProjectId = draftProj.id;
        tr.upgradePhaseIdx = activeDraftPhaseIdx;
        tr.upgradeConstructionState = 'draft';
      } else {
        tr.trackCount = targetCount;
      }
    }

    if (!draftProj && (span.upgradeableTiles.length >= 4 || span.costBreakdown.total >= 5)) {
      if (!st.archivedProjects) st.archivedProjects = [];
      st.archivedProjects.unshift({
        id: `arch-wide-${Date.now()}`,
        name: `${targetCount}-Track Corridor Widening (${span.upgradeableTiles.length} tiles)`,
        mode: startTr.mode,
        completedDay: st.day,
        description: `Widened ${span.upgradeableTiles.length} track tiles on tier ${startTr.tier} to ${targetCount}-track operation.`,
        costBreakdown: {
          trackBoring: span.costBreakdown.trackUpgrade,
          demolition: 0,
          structures: span.costBreakdown.bridges,
          stationsAndTerminals: span.costBreakdown.stationPlatforms,
          total: span.costBreakdown.total,
        },
        miniPathPoints: span.tiles.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 })).slice(0, 64),
        trackCount: targetCount,
      });
    }

    setActiveTool({ kind: 'upgrade_track', specId: tool.specId });
    syncHud();
    showToast(
      `${draftProj ? 'Drafted' : 'Completed'} ${targetCount}-Track widening across ${span.upgradeableTiles.length} tiles ($${span.costBreakdown.total.toFixed(
        2
      )}M).`
    );
  }, [activeDraftPhaseIdx, activeElevationView, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  return {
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
  };
}
