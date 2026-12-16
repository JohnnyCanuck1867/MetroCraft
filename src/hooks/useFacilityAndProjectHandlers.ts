import React, { useCallback } from 'react';
import {
  ActiveTool,
  BusTerminal,
  DEPOT_SPECS,
  DIRS_4,
  DrawerKey,
  ElevationKey,
  GameState,
  GRID_H,
  GRID_W,
  INFRA_SPECS,
  RetailSpace,
  Station,
  StationPlatform,
  StationWashroom,
  TILE_SIZE,
  TransitMode,
  VEHICLE_SPECS,
} from '../types/game';
import { inBounds } from '../engine/cityGenerator';
import { checkAirportClearway } from '../engine/city/airportGen';
import {
  computeRecommendedRowStops,
  getStreetIntersectionName,
} from '../engine/pathfinding';
import { getActiveRedevelopmentDiscount } from '../engine/redevelopment';
import { getDepotModelAvailability } from '../engine/fleetMix';
import {
  canPlaceDepotAt,
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
} from '../engine/simulation';
import {
  buildPlatformTiles,
  computeStationBoxDeltaCost,
  computeStationRetailSlotSpecs,
  findSuggestedPlatformPlacement,
  getStationsCoveringTile,
  getValidAnchorsForTier,
  StationRetailSlotSpec,
} from '../engine/stations';
import {
  areTiles8Contiguous,
  computeBusTerminalDraftDeltaCost,
  computeStationCrowding,
  getSlotsPerBayTile,
  getStationAnchorAt,
  tileKey,
} from '../engine/terminals';
import {
  addPhaseToProject,
  computeProjectStats,
  createOrResumeDraftProject,
  discardDraftProject,
  isSandboxInstantBuild,
  splitProjectIntoTwoPhases,
  transitionProjectToActiveConstruction,
} from '../engine/projects';
import {
  archiveCompletedBusTerminal,
  archiveCompletedStation,
  commitCurvedCorridor,
  findTrackWideningSpan,
  planCurvedCorridor,
} from '../engine/trackCurves';
import { CameraState } from '../engine/renderer';
import { StationOverlayData, TerminalOverlayData } from '../components/TerminalOverlays';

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
  handleLocateTile,
  chargeCapital,
  showToast,
  syncHud,
}: UseFacilityAndProjectHandlersDeps) {
  const handleSpawnDepotGhost = useCallback(
    (specId: string) => {
      const spec = DEPOT_SPECS[specId];
      if (!spec) return;
      const cx = Math.max(2, Math.min(GRID_W - spec.w - 2, Math.floor(camRef.current.x / TILE_SIZE - spec.w / 2)));
      const cy = Math.max(2, Math.min(GRID_H - spec.h - 2, Math.floor(camRef.current.y / TILE_SIZE - spec.h / 2)));
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({
        kind: 'build_depot',
        specId,
        ghostX: cx,
        ghostY: cy,
        w: spec.w,
        h: spec.h,
        rotated: false,
      });
      showToast(`Drag the ${spec.name} footprint to a non-road parcel, then Confirm.`);
    },
    [camRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, showToast]
  );

  const handleRotateDepotGhost = useCallback(() => {
    setActiveTool((prev) => {
      if (!prev || prev.kind !== 'build_depot') return prev;
      return {
        ...prev,
        w: prev.h,
        h: prev.w,
        rotated: !prev.rotated,
      };
    });
  }, [setActiveTool]);

  const handleConfirmDepotGhost = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_depot') return;

    const spec = DEPOT_SPECS[tool.specId];
    const check = canPlaceDepotAt(st, tool.ghostX, tool.ghostY, tool.w, tool.h);
    if (!check.valid) {
      showToast(check.reason || 'Cannot place depot here');
      return;
    }

    if (!chargeCapital(st, spec.cost, 'infra', `Construct ${spec.name}`)) return;

    const numIdx = st.depots.length + 1;
    const newId = `dep_${Date.now()}_${numIdx}`;
    st.depots.push({
      id: newId,
      specId: tool.specId,
      name: `${getStreetIntersectionName(st, tool.ghostX, tool.ghostY)} ${spec.name.split(' ').slice(-1)[0]}`,
      x: tool.ghostX,
      y: tool.ghostY,
      w: tool.w,
      h: tool.h,
      vehicles: [],
      isBlueprint: false,
    });

    setFocusedDivisionId(newId);
    setActiveTool(null);
    syncHud();
    showToast(`${spec.name} constructed.`);
  }, [activeToolRef, chargeCapital, gameStateRef, setActiveTool, setFocusedDivisionId, showToast, syncHud]);

  const handleConfirmPortalGhost = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || (tool.kind !== 'build_portal' && tool.kind !== 'build_ramp')) return;
    if (tool.ghostX === undefined || tool.ghostY === undefined) {
      showToast('Tap or drag the map to position the Portal/Ramp ghost first.');
      return;
    }
    const spec = INFRA_SPECS[tool.specId];
    if (!spec || spec.fromTier === undefined || spec.toTier === undefined || !spec.cost) return;
    const dir = DIRS_4[rampDirIdx];
    const tx = tool.ghostX;
    const ty = tool.ghostY;
    const x2 = tx + dir.dx;
    const y2 = ty + dir.dy;
    if (!inBounds(tx, ty) || !inBounds(x2, y2)) {
      showToast('Portal/Ramp extends outside map bounds.');
      return;
    }
    const maxStructureTier = Math.max(spec.fromTier, spec.toTier);
    for (const pt of [
      { x: tx, y: ty },
      { x: x2, y: y2 },
    ]) {
      const cw = checkAirportClearway(st, pt.x, pt.y, {
        tier: maxStructureTier,
        kind: 'portal',
      });
      if (cw.blocked) {
        showToast(cw.reason || 'Portal/Ramp blocked by Airport Runway Clearway.');
        return;
      }
    }
    const dup = st.portals.some(
      (p) =>
        p.fromTier === spec.fromTier &&
        p.toTier === spec.toTier &&
        p.x === tx &&
        p.y === ty &&
        p.x2 === x2 &&
        p.y2 === y2
    );
    if (dup) {
      showToast('A matching portal/ramp already exists at those exact tiles.');
      return;
    }
    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;
    const isDraft = Boolean(draftProj);
    if (!isDraft) {
      if (!chargeCapital(st, spec.cost, 'infra', spec.name)) return;
    }
    st.portals.push({
      x: tx,
      y: ty,
      x2,
      y2,
      dir: dir.key,
      fromTier: spec.fromTier,
      toTier: spec.toTier,
      kind: spec.kind === 'ramp' ? 'ramp' : 'portal',
      ...(draftProj
        ? {
            projectId: draftProj.id,
            phaseIdx: activeDraftPhaseIdx,
            constructionState: 'draft' as const,
            isBlueprint: false,
          }
        : {
            constructionState: 'complete' as const,
            isBlueprint: false,
          }),
    });
    syncHud();
    showToast(`${spec.name} ${isDraft ? 'drafted' : 'placed'} (${spec.fromTier}→${spec.toTier}).`);
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, rampDirIdx, showToast, syncHud]);

  const handleUndoBusTerminalTile = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_bus_terminal') return;
    const existingTerm = tool.expandTerminalId
      ? st.busTerminals.find((b) => b.id === tool.expandTerminalId) || null
      : null;
    if (tool.draftTiles.length <= (existingTerm?.tiles.length || 0)) return;
    const removed = tool.draftTiles[tool.draftTiles.length - 1];
    const rk = tileKey(removed.x, removed.y);
    setActiveTool({
      ...tool,
      draftTiles: tool.draftTiles.slice(0, -1),
      draftStationTiles: tool.draftStationTiles.filter((t) => tileKey(t.x, t.y) !== rk),
      draftKissRideTiles: tool.draftKissRideTiles.filter((t) => tileKey(t.x, t.y) !== rk),
      draftEntrance:
        tool.draftEntrance && tool.draftEntrance.x === removed.x && tool.draftEntrance.y === removed.y
          ? undefined
          : tool.draftEntrance,
      draftExit:
        tool.draftExit && tool.draftExit.x === removed.x && tool.draftExit.y === removed.y
          ? undefined
          : tool.draftExit,
    });
  }, [activeToolRef, gameStateRef, setActiveTool]);

  const handleConfirmBusTerminal = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'build_bus_terminal') return;

    const existing = tool.expandTerminalId
      ? st.busTerminals.find((b) => b.id === tool.expandTerminalId) || null
      : null;
    const stSet = new Set(tool.draftStationTiles.map((t) => tileKey(t.x, t.y)));
    const krSet = new Set(tool.draftKissRideTiles.map((t) => tileKey(t.x, t.y)));
    const bayCount = tool.draftTiles.filter(
      (t) => !stSet.has(tileKey(t.x, t.y)) && !krSet.has(tileKey(t.x, t.y))
    ).length;

    const termMode: 'bus' | 'streetcar' =
      existing?.mode || tool.terminalMode || 'bus';
    const isStreetcarTerm = termMode === 'streetcar';
    if (bayCount < 1) {
      showToast(
        `Include at least 1 ${isStreetcarTerm ? 'Streetcar' : 'Bus'} Bay tile before confirming.`
      );
      return;
    }
    if (!areTiles8Contiguous(tool.draftTiles)) {
      showToast('Terminal tiles must be contiguous (orthogonal or diagonal).');
      return;
    }
    if (!tool.draftEntrance || !tool.draftExit) {
      showToast(
        isStreetcarTerm
          ? 'Lock both Entrance (IN) and Exit (OUT) street/track edges first.'
          : 'Lock both Entrance (IN) and Exit (OUT) street edges first.'
      );
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const deltaCost = computeBusTerminalDraftDeltaCost(
      existing,
      tool.draftTiles,
      tool.draftStationTiles,
      tool.draftKissRideTiles,
      termMode
    );
    const existingIsDraft = Boolean(
      existing && (existing.constructionState === 'draft' || existing.isBlueprint)
    );
    const shouldChargeNow = existing ? !existingIsDraft : !draftProj;

    const slotCount = bayCount * getSlotsPerBayTile(termMode);
    if (shouldChargeNow && deltaCost > 0) {
      if (
        !chargeCapital(
          st,
          deltaCost,
          'infra',
          existing
            ? `Expand ${existing.name}`
            : `Build ${isStreetcarTerm ? 'Streetcar' : 'Bus'} Terminal (${slotCount} slots)`
        )
      ) {
        return;
      }
    }

    const abuttingPartners = (st.busTerminals || []).filter(
      (bt) =>
        bt.id !== existing?.id &&
        !bt.incomplete &&
        tool.draftTiles.some((dt) =>
          bt.tiles.some((pt) => Math.max(Math.abs(dt.x - pt.x), Math.abs(dt.y - pt.y)) <= 1)
        )
    );
    const linkMsg =
      abuttingPartners.length > 0
        ? ` · Linked hub w/ ${abuttingPartners.map((p) => p.name).join(', ')}`
        : '';

    if (existing) {
      existing.mode = termMode;
      existing.tiles = [...tool.draftTiles];
      existing.stationTiles = [...tool.draftStationTiles];
      existing.kissAndRideTiles = [...tool.draftKissRideTiles];
      existing.entrance = tool.draftEntrance;
      existing.exit = tool.draftExit;
      existing.incomplete = false;
      showToast(`Updated ${existing.name} (${slotCount} slots)${linkMsg}.`);
    } else {
      const firstLinkedName = tool.draftStationTiles
        .map((t) => getStationAnchorAt(st, t.x, t.y)?.name)
        .find(Boolean);
      const anchorPt = tool.draftTiles[0];
      const suffix = isStreetcarTerm ? 'Streetcar Terminal' : 'Terminal';
      const baseName = firstLinkedName
        ? `${firstLinkedName} ${suffix}`
        : `${getStreetIntersectionName(st, anchorPt.x, anchorPt.y)} ${suffix}`;
      const newTerm: BusTerminal = {
        id: `bt_${Date.now()}_${anchorPt.x}_${anchorPt.y}`,
        name: baseName,
        mode: termMode,
        tiles: [...tool.draftTiles],
        stationTiles: [...tool.draftStationTiles],
        kissAndRideTiles: [...tool.draftKissRideTiles],
        entrance: tool.draftEntrance,
        exit: tool.draftExit,
        incomplete: false,
        isBlueprint: false,
        constructionState: draftProj ? 'draft' : 'complete',
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
      };
      if (!st.busTerminals) st.busTerminals = [];
      st.busTerminals.push(newTerm);
      if (!draftProj) {
        archiveCompletedBusTerminal(st, newTerm);
      }
      showToast(
        `${baseName} ${draftProj ? 'drafted in project' : 'built'} (${slotCount} slots · $${deltaCost.toFixed(2)}M)${linkMsg}.`
      );
    }

    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleStartExpandTerminal = useCallback(
    (term: BusTerminal) => {
      setTerminalPopover(null);
      setHoveredTerminal(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      const nextStep = !term.entrance
        ? 'pick_entrance'
        : !term.exit
        ? 'pick_exit'
        : 'draw_tiles';
      setActiveTool({
        kind: 'build_bus_terminal',
        terminalMode: term.mode || 'bus',
        step: nextStep,
        expandTerminalId: term.id,
        draftTiles: [...term.tiles],
        draftStationTiles: [...(term.stationTiles || [])],
        draftKissRideTiles: [...(term.kissAndRideTiles || [])],
        draftEntrance: term.entrance,
        draftExit: term.exit,
        drawPaintMode: 'bay',
      });
      showToast(
        term.incomplete
          ? `Rebuilding thresholds for ${term.name}.`
          : `Expanding ${term.name} — tap contiguous parcels or adjacent stations.`
      );
    },
    [setActiveDrawer, setActiveTool, setDragBuildEnabled, setHoveredTerminal, setTerminalPopover, showToast]
  );

  const handleConfirmStationBox = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'edit_station_box') return;

    const existing = tool.stationId
      ? st.stations.find((s) => s.id === tool.stationId) || null
      : null;
    if (
      tool.draftPlatforms.length === 0 &&
      !(
        existing &&
        (existing.tiers.some((t) => t >= 0) ||
          (existing.aboveGroundPlatforms?.length ?? 0) > 0)
      )
    ) {
      showToast('Add at least one 3×1 platform before confirming.');
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const draftRetail = (tool.draftRetail || []).slice(0, 9);
    const draftWashrooms = tool.draftWashrooms || [];
    const deltaCost = computeStationBoxDeltaCost(
      existing,
      tool.draftPlatforms,
      tool.draftShafts,
      draftRetail,
      draftWashrooms
    );
    const existingIsDraft = Boolean(
      existing && (existing.constructionState === 'draft' || existing.isBlueprint)
    );
    const shouldChargeNow = existing ? !draftProj && !existingIsDraft : !draftProj;

    if (shouldChargeNow && deltaCost > 0) {
      if (
        !chargeCapital(
          st,
          deltaCost,
          'infra',
          existing
            ? `Expand ${existing.name} (3D Box)`
            : `Build ${tool.railSystem === 'lrt_sc' ? 'LRT/SC' : 'Subway'} Station (${getStreetIntersectionName(
                st,
                tool.sx,
                tool.sy
              )})`
        )
      ) {
        return;
      }
    }

    const legacySurfaceTiers = existing
      ? (existing.aboveGroundPlatforms || []).map((ag) => ag.tier)
      : [];
    const platTiers = Array.from(new Set(tool.draftPlatforms.map((p) => p.tier)));
    const nextTiers = Array.from(new Set([...legacySurfaceTiers, ...platTiers])).sort(
      (a, b) => b - a
    );
    const savedPlatIds = new Set((existing?.platforms || []).map((p) => p.id));
    const stampedPlatforms = tool.draftPlatforms.map((p) => {
      if (savedPlatIds.has(p.id)) return p;
      if (draftProj) {
        return {
          ...p,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...p,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const savedRetailIds = new Set((existing?.retailSpaces || []).map((r) => r.id));
    const stampedRetail: RetailSpace[] = draftRetail.map((r) => {
      if (savedRetailIds.has(r.id)) return r;
      if (draftProj) {
        return {
          ...r,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...r,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const savedWcIds = new Set((existing?.washrooms || []).map((w) => w.id));
    const stampedWashrooms: StationWashroom[] = draftWashrooms.map((w) => {
      if (savedWcIds.has(w.id)) return w;
      if (draftProj) {
        return {
          ...w,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...w,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const trimmedName = tool.stationName?.trim();
    if (existing) {
      if (trimmedName) {
        existing.name = trimmedName;
      }
      existing.tiers = nextTiers;
      existing.platforms = stampedPlatforms;
      existing.shaftTiers = [...tool.draftShafts];
      existing.retailSpaces = stampedRetail;
      existing.washrooms = stampedWashrooms;
      showToast(
        `${draftProj ? 'Drafted update to' : 'Updated'} ${existing.name} (${stampedPlatforms.length} platform${
          stampedPlatforms.length === 1 ? '' : 's'
        }).`
      );
    } else {
      const name = trimmedName || `${getStreetIntersectionName(st, tool.sx, tool.sy)} Station`;
      const newStn = {
        id: `stn_ug_${Date.now()}_${tool.sx}_${tool.sy}`,
        x: tool.sx,
        y: tool.sy,
        name,
        tiers: nextTiers,
        platforms: stampedPlatforms,
        shaftTiers: [...tool.draftShafts],
        retailSpaces: stampedRetail,
        washrooms: stampedWashrooms,
        isBlueprint: false,
        constructionState: (draftProj ? 'draft' : 'complete') as 'draft' | 'complete',
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
      };
      st.stations.push(newStn);
      if (!draftProj) {
        archiveCompletedStation(st, newStn, deltaCost);
      }
      const costStr = st.gameMode === 'sandbox' ? '' : ` ($${deltaCost.toFixed(2)}M)`;
      showToast(`${name} ${draftProj ? 'drafted in project' : 'constructed'}${costStr}.`);
    }

    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleRenameDepot = useCallback(
    (depotId: string, name: string) => {
      const st = gameStateRef.current;
      const dep = st?.depots.find((d) => d.id === depotId);
      if (dep) {
        dep.name = name;
        syncHud();
      }
    },
    [gameStateRef, syncHud]
  );

  const handleBuyVehicles = useCallback(
    (depotId: string, specId: string, qty: number) => {
      const st = gameStateRef.current;
      const dep = st?.depots.find((d) => d.id === depotId);
      const spec = DEPOT_SPECS[dep?.specId || ''];
      const vSpec = VEHICLE_SPECS[specId];
      if (!st || !dep || !spec || !vSpec) return;

      const currentSlots = dep.vehicles.reduce(
        (sum, v) => sum + (VEHICLE_SPECS[v.specId]?.slots || 1),
        0
      );
      const neededSlots = vSpec.slots * qty;
      if (currentSlots + neededSlots > spec.cap + 0.001) {
        showToast(
          `Not enough capacity in ${dep.name} (${(spec.cap - currentSlots).toFixed(1)} slots free).`
        );
        return;
      }

      const totalCostM = +(vSpec.cost * qty).toFixed(3);
      if (!chargeCapital(st, totalCostM, 'vehicles', `Buy ${qty}× ${vSpec.name}`)) return;

      for (let i = 0; i < qty; i++) {
        dep.vehicles.push({
          id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          specId,
          status: 'ready',
          servicingHoursLeft: 0,
          assignedRouteId: null,
        });
      }
      syncHud();
      showToast(`Purchased ${qty}× ${vSpec.name} for ${dep.name}.`);
    },
    [chargeCapital, gameStateRef, showToast, syncHud]
  );

  const handleSellVehicle = useCallback(
    (depotId: string, specId: string) => {
      const st = gameStateRef.current;
      const dep = st?.depots.find((d) => d.id === depotId);
      const vSpec = VEHICLE_SPECS[specId];
      if (!st || !dep || !vSpec) return;

      const avail = getDepotModelAvailability(st, depotId, specId);
      if (avail.sellable <= 0) {
        showToast(
          `Cannot sell ${vSpec.name}: all ${avail.owned} unit(s) are committed to Peak, Off-Peak, or Overnight route allocations.`
        );
        return;
      }

      let idx = dep.vehicles.findIndex((v) => v.specId === specId && v.status === 'ready');
      if (idx < 0) {
        idx = dep.vehicles.findIndex((v) => v.specId === specId && v.status !== 'servicing');
      }
      if (idx < 0) return;

      dep.vehicles.splice(idx, 1);
      const resaleM = +(vSpec.cost * 0.6).toFixed(3);
      if (st.gameMode === 'budget') st.treasury += resaleM;
      recordLedgerEntry(st, 'vehicles', `Resell ${vSpec.name} (60%)`, resaleM);
      syncHud();
      showToast(`Sold 1× ${vSpec.name} (+$${resaleM.toFixed(2)}M).`);
    },
    [gameStateRef, showToast, syncHud]
  );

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
    showToast(
      `${draftProj ? 'Drafted' : 'Built'} ${(plan.totalLengthM / 1000).toFixed(2)}km corridor (${addedTiles} new tiles · $${finalTotalCost.toFixed(
        2
      )}M${plan.minRadiusM ? ` · min R ${plan.minRadiusM}m` : ''}).`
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

  const handleUpdateTerminalSpeedLimit = useCallback(
    (terminalId: string, speedLimitKmh: number | undefined) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term) return;
      term.speedLimitKmh = speedLimitKmh;
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId
          ? { ...prev, terminal: { ...term } }
          : prev
      );
      syncHud();
    },
    [gameStateRef, setTerminalPopover, syncHud]
  );

  const handleBuyTerminalWashroom = useCallback(
    (terminalId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term || term.hasWashroom) return;
      const cost = INFRA_SPECS.public_washroom.cost ?? 0.45;
      if (!chargeCapital(st, cost, 'infra', `Public Washroom (${term.name})`)) return;
      term.hasWashroom = true;
      term.washroomTile = term.tiles[0] ? { ...term.tiles[0] } : undefined;
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId ? { ...prev, terminal: { ...term } } : prev
      );
      syncHud();
      showToast(`Opened public washroom (WC) at ${term.name}.`);
    },
    [chargeCapital, gameStateRef, setTerminalPopover, showToast, syncHud]
  );

  const handleBuyTerminalRetail = useCallback(
    (terminalId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const term = (st.busTerminals || []).find((b) => b.id === terminalId);
      if (!term || term.retailSpace) return;
      const cost = INFRA_SPECS.retail_bay.cost ?? 1.25;
      if (!chargeCapital(st, cost, 'infra', `Commercial Retail Bay (${term.name})`)) return;
      const tilePt = term.tiles[0] || { x: 0, y: 0 };
      term.retailSpace = {
        id: `ret_term_${Date.now()}`,
        tier: 0,
        slotKey: 'term_0',
        x: tilePt.x,
        y: tilePt.y,
        status: 'vacant',
        aboveStreakDays: 0,
        belowStreakDays: 0,
        isBlueprint: false,
        constructionState: 'complete',
      };
      setTerminalPopover((prev) =>
        prev && prev.terminal.id === terminalId ? { ...prev, terminal: { ...term } } : prev
      );
      syncHud();
      showToast(`Built leasable retail bay at ${term.name} (opens after 30d ≥2,000 pax/day).`);
    },
    [chargeCapital, gameStateRef, setTerminalPopover, showToast, syncHud]
  );

  const handleBuyStationWashroom = useCallback(
    (stationId: string, tier: number) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if ((stn.washrooms || []).some((w) => w.tier === tier)) {
        showToast(`Tier ${tier} already has a public washroom.`);
        return;
      }
      const cost = INFRA_SPECS.public_washroom.cost ?? 0.45;
      if (!chargeCapital(st, cost, 'infra', `Public Washroom (${stn.name} L${tier})`)) return;
      if (!stn.washrooms) stn.washrooms = [];
      const platOnTier = (stn.platforms || []).find((p) => p.tier === tier);
      const pt = platOnTier?.tiles[1] || { x: stn.x, y: stn.y };
      stn.washrooms.push({
        id: `wc_${Date.now()}_${tier}`,
        tier,
        x: pt.x,
        y: pt.y,
        isBlueprint: false,
        constructionState: 'complete',
      });
      setStationPopover((prev) =>
        prev && prev.station.id === stationId
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
      syncHud();
      showToast(`Added public washroom (WC) at ${stn.name} (Tier ${tier}).`);
    },
    [chargeCapital, gameStateRef, setStationPopover, showToast, syncHud]
  );

  const handleBuyStationRetail = useCallback(
    (stationId: string, slot: StationRetailSlotSpec) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if (!stn.retailSpaces) stn.retailSpaces = [];
      if (stn.retailSpaces.length >= 9) {
        showToast('Station already at maximum 9 commercial retail bays.');
        return;
      }
      if (stn.retailSpaces.some((r) => r.slotKey === slot.slotKey)) return;
      const cost = INFRA_SPECS.retail_bay.cost ?? 1.25;
      if (!chargeCapital(st, cost, 'infra', `Commercial Retail Bay (${stn.name})`)) return;
      stn.retailSpaces.push({
        id: `ret_${Date.now()}_${slot.slotKey}`,
        tier: slot.tier,
        slotKey: slot.slotKey,
        x: slot.x,
        y: slot.y,
        status: 'vacant',
        aboveStreakDays: 0,
        belowStreakDays: 0,
        isSameLevelTransfer: slot.isSameLevelTransfer,
        isBlueprint: false,
        constructionState: 'complete',
      });
      setStationPopover((prev) =>
        prev && prev.station.id === stationId
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
      syncHud();
      showToast(`Built retail bay at ${stn.name} (${slot.label}).`);
    },
    [chargeCapital, gameStateRef, setStationPopover, showToast, syncHud]
  );

  const handleOpenStationBoxEditor = useCallback(
    (stn: Station) => {
      const st = gameStateRef.current;
      if (!st) return;
      setStationPopover(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      const initPlatforms: StationPlatform[] = [...(stn.platforms || [])];
      const initShafts: (-1 | -2)[] = [...(stn.shaftTiers || [])];
      const initRetail: RetailSpace[] = [...(stn.retailSpaces || [])];
      const initWashrooms: StationWashroom[] = [...(stn.washrooms || [])];
      const initTier =
        initPlatforms.some((p) => p.tier === -1)
          ? (-1 as const)
          : initPlatforms.length > 0
          ? initPlatforms[0].tier
          : (-1 as const);
      const sug = findSuggestedPlatformPlacement(
        st,
        stn.id,
        stn.x,
        stn.y,
        initPlatforms,
        initShafts,
        initTier
      );
      const anchors = getValidAnchorsForTier(stn.x, stn.y, initPlatforms, initShafts, initTier);
      setActiveTool({
        kind: 'edit_station_box',
        stationId: stn.id,
        stationName: stn.name,
        railSystem: stn.tiers.some((t) => t <= -2) ? 'subway' : 'lrt_sc',
        selectedPlatId: null,
        sx: stn.x,
        sy: stn.y,
        activeTier: initTier,
        anchorX: sug?.anchorX ?? anchors[0]?.x ?? stn.x,
        anchorY: sug?.anchorY ?? anchors[0]?.y ?? stn.y,
        orientation: sug?.orientation ?? 'H',
        slide: sug?.slide ?? 0,
        draftPlatforms: initPlatforms,
        draftShafts: initShafts,
        draftRetail: initRetail,
        draftWashrooms: initWashrooms,
        addedCost: 0,
      });
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, setStationPopover]
  );

  const refreshStationPopover = useCallback(
    (st: GameState, stn: Station) => {
      setStationPopover((prev) =>
        prev && prev.station.id === stn.id
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
    },
    [setStationPopover]
  );

  const handleBuyStationBikeRacks = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn || stn.hasBikeRacks) return;
      const cost = INFRA_SPECS.bike_racks.cost ?? 0.08;
      if (!chargeCapital(st, cost, 'infra', `Entrance Bike Racks (${stn.name})`)) return;
      stn.hasBikeRacks = true;
      recomputeAccessibilityAndDemand(st);
      refreshStationPopover(st, stn);
      syncHud();
      showToast(`Installed Bike Racks at ${stn.name} (+1 tile catchment).`);
    },
    [chargeCapital, gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleStartBuildBikeHub = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      setStationPopover(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({ kind: 'build_bike_hub', stationId: stn.id });
      showToast(`Tap an empty land parcel directly N/S/E/W of ${stn.name} for the 1×1 Bike Locker Hub.`);
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, setStationPopover, showToast]
  );

  const handleToggleStationBusker = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if (!stn.buskerUnlocked) {
        showToast(
          `Licensed Busking Zone unlocks after 30 days ≥ 1,500 pax/day (${stn.buskerEligibleDays || 0}/30d).`
        );
        return;
      }
      stn.buskerEnabled = !stn.buskerEnabled;
      refreshStationPopover(st, stn);
      syncHud();
      showToast(
        stn.buskerEnabled
          ? `Licensed Busking Zone opened at ${stn.name} (permit $${st.buskerPermitFee ?? 75}/mo).`
          : `Licensed Busking Zone paused at ${stn.name}.`
      );
    },
    [gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleToggleAboveGroundPlatformLayout = useCallback(
    (stationId: string, platId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      const boxPlat = (stn.platforms || []).find((p) => p.id === platId && p.tier >= 0);
      if (boxPlat) {
        boxPlat.layout = boxPlat.layout === 'side' ? 'island' : 'side';
        refreshStationPopover(st, stn);
        syncHud();
        showToast(
          `${stn.name} Tier ${boxPlat.tier > 0 ? '+1' : '0'} switched to ${
            boxPlat.layout === 'island' ? 'Centre Island' : 'Side Platforms'
          }.`
        );
        return;
      }
      if (!stn.aboveGroundPlatforms) return;
      const ag = stn.aboveGroundPlatforms.find((p) => p.id === platId);
      if (!ag) return;
      ag.layout = ag.layout === 'side' ? 'island' : 'side';
      refreshStationPopover(st, stn);
      syncHud();
      showToast(
        `${stn.name} Tier ${ag.tier > 0 ? '+1' : '0'} switched to ${
          ag.layout === 'island' ? 'Centre Island' : 'Side Platforms'
        }.`
      );
    },
    [gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleStartSuggestRowStops = useCallback(
    (mode: 'streetcar' | 'lrt', tier: 0 | 1, minM = 340, maxM = 620) => {
      const st = gameStateRef.current;
      if (!st) return;
      const candidates = computeRecommendedRowStops(st, mode, tier, minM, maxM);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({
        kind: 'suggest_row_stops',
        tier,
        mode,
        spacingMinM: minM,
        spacingMaxM: maxM,
        candidates,
      });
      showToast(
        candidates.length > 0
          ? `Found ${candidates.length} recommended ROW stop(s) — tap markers to swap Island/Side or add custom stops.`
          : `No unserved ${tier === 1 ? 'Elevated (+1)' : 'Dedicated ROW'} stretches found — tap any ROW track tile manually.`
      );
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, showToast]
  );

  const handleRecomputeSuggestRowStops = useCallback(
    (minM: number, maxM: number) => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !tool || tool.kind !== 'suggest_row_stops') return;
      const nextMin = Math.max(170, Math.min(1200, minM));
      const nextMax = Math.max(nextMin + 85, Math.min(2000, maxM));
      const candidates = computeRecommendedRowStops(st, tool.mode, tool.tier, nextMin, nextMax);
      setActiveTool({
        ...tool,
        spacingMinM: nextMin,
        spacingMaxM: nextMax,
        candidates,
        selectedCandidateId: null,
      });
      showToast(`Recomputed ${candidates.length} ROW stop suggestion(s).`);
    },
    [activeToolRef, gameStateRef, setActiveTool, showToast]
  );

  const handleConfirmSuggestRowStops = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'suggest_row_stops') return;
    if (tool.candidates.length === 0) {
      setActiveTool(null);
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const toPlace = tool.candidates.filter(
      (c) => !st.safetyIslands.some((isl) => isl.x === c.x && isl.y === c.y && (isl.tier ?? 0) === c.tier)
    );
    if (toPlace.length === 0) {
      setActiveTool(null);
      return;
    }
    const unitCost = INFRA_SPECS.streetcar_island.cost || 0.35;
    const totalCost = +(toPlace.length * unitCost).toFixed(2);
    if (
      !draftProj &&
      !chargeCapital(
        st,
        totalCost,
        'infra',
        `ROW Stops (${toPlace.length}× Tier ${tool.tier > 0 ? '+1' : '0'})`
      )
    ) {
      return;
    }
    for (const c of toPlace) {
      st.safetyIslands.push({
        x: c.x,
        y: c.y,
        tier: c.tier,
        islandType: c.layout === 'island' ? 'centre_island' : 'side_pills',
        isBlueprint: false,
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
        constructionState: draftProj ? 'draft' : 'complete',
      });
    }
    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
    showToast(
      `${draftProj ? 'Drafted' : 'Placed'} ${toPlace.length} ROW stop platform${
        toPlace.length === 1 ? '' : 's'
      } ($${totalCost.toFixed(2)}M).`
    );
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  return {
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
  };
}
