import React, { useCallback } from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  DIRS_4,
  DrawerKey,
  GameState,
  GRID_H,
  GRID_W,
  INFRA_SPECS,
  TILE_SIZE,
  VEHICLE_SPECS,
} from '../../types/game';
import { inBounds } from '../../engine/cityGenerator';
import { checkAirportClearway } from '../../engine/city/airportGen';
import { resolveStreetTierFacilityName } from '../../engine/pathfinding';
import { getDepotModelAvailability } from '../../engine/fleetMix';
import { canPlaceDepotAt, recordLedgerEntry } from '../../engine/simulation';
import { CameraState } from '../../engine/renderer';

export interface DepotAndPortalHandlerDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  camRef: React.MutableRefObject<CameraState>;
  activeDraftPhaseIdx: number;
  rampDirIdx: number;
  setActiveDrawer: React.Dispatch<React.SetStateAction<DrawerKey>>;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setFocusedDivisionId: React.Dispatch<React.SetStateAction<string | null>>;
  chargeCapital: (
    st: GameState,
    costM: number,
    category: 'infra' | 'vehicles',
    label: string
  ) => boolean;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useDepotAndPortalHandlers({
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
}: DepotAndPortalHandlerDeps) {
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
      name: resolveStreetTierFacilityName(
        st,
        tool.ghostX,
        tool.ghostY,
        spec.name.split(' ').slice(-1)[0]
      ),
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
    setActiveTool((prev) =>
      prev && (prev.kind === 'build_portal' || prev.kind === 'build_ramp')
        ? { ...prev, ghostX: undefined, ghostY: undefined }
        : prev
    );
    syncHud();
    showToast(
      `✓ ${spec.name} ${isDraft ? 'drafted' : 'placed'} (${spec.fromTier}→${spec.toTier}) at (${tx},${ty}). Tap map for another or Done.`
    );
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, rampDirIdx, setActiveTool, showToast, syncHud]);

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

  return {
    handleSpawnDepotGhost,
    handleRotateDepotGhost,
    handleConfirmDepotGhost,
    handleConfirmPortalGhost,
    handleRenameDepot,
    handleBuyVehicles,
    handleSellVehicle,
  };
}
