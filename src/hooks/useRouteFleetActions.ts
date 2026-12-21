import React, { useCallback } from 'react';
import {
  Depot,
  GameState,
  TransitMode,
  TransitRoute,
  VEHICLE_SPECS,
} from '../types/game';
import { getDefaultColorForRoute } from '../utils/format';
import {
  buildRouteStopsList,
  getConnectedDepotsForRoute,
  isDepotConnectedToRoute,
  isRouteClosedLoop,
} from '../engine/pathfinding';
import {
  FleetPeriod,
  checkVehicleCompatibilityForRoute,
  getDepotModelAvailability,
  getRouteAllocations,
} from '../engine/fleetMix';
import { isRouteTouchingZoneAboveDeep } from '../engine/redevelopment';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
} from '../engine/simulation';
import { createDefaultRouteSchedule } from '../engine/schedule';

export function getBestVehicleSpecForDepot(
  depot: Depot | null | undefined,
  mode: TransitMode,
  fallbackSpecId?: string
): string {
  const modeSpecs = Object.values(VEHICLE_SPECS).filter((v) => v.mode === mode);
  const baseFallback =
    (fallbackSpecId && VEHICLE_SPECS[fallbackSpecId]?.mode === mode
      ? fallbackSpecId
      : modeSpecs[0]?.id) || 'lfs40';
  if (!depot) return baseFallback;

  const readyCounts = new Map<string, number>();
  const ownedCounts = new Map<string, number>();
  for (const v of depot.vehicles || []) {
    if (VEHICLE_SPECS[v.specId]?.mode !== mode) continue;
    ownedCounts.set(v.specId, (ownedCounts.get(v.specId) || 0) + 1);
    if (v.status === 'ready') {
      readyCounts.set(v.specId, (readyCounts.get(v.specId) || 0) + 1);
    }
  }

  let bestReadySpec: string | null = null;
  let bestReadyCount = 0;
  for (const [specId, cnt] of readyCounts.entries()) {
    if (cnt > bestReadyCount) {
      bestReadyCount = cnt;
      bestReadySpec = specId;
    }
  }
  if (bestReadySpec) return bestReadySpec;

  let bestOwnedSpec: string | null = null;
  let bestOwnedCount = 0;
  for (const [specId, cnt] of ownedCounts.entries()) {
    if (cnt > bestOwnedCount) {
      bestOwnedCount = cnt;
      bestOwnedSpec = specId;
    }
  }
  return bestOwnedSpec || baseFallback;
}

interface UseRouteFleetActionsDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  setSelectedRouteId: React.Dispatch<React.SetStateAction<string | null>>;
  setHighlightRouteStopsId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useRouteFleetActions({
  gameStateRef,
  selectedRouteId,
  highlightRouteStopsId,
  setSelectedRouteId,
  setHighlightRouteStopsId,
  showToast,
  syncHud,
}: UseRouteFleetActionsDeps) {
  const handleCopyRouteAsExpress = useCallback(
    (sourceRouteId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const src = st.routes.find((r) => r.id === sourceRouteId);
      if (!src || src.path.length < 2) return;
      if ((src.serviceType || 'Local') !== 'Local' || src.isBlueprint) {
        showToast('Express services can only be created from finalized Local routes.');
        return;
      }
      const loopCheck = isRouteClosedLoop(st, src.path, src.mode);
      if (!loopCheck.closed) {
        showToast('Close the Local route loop before creating Express service.');
        return;
      }

      const baseNum = src.num.replace(/[XN]$/i, '');
      const candidateNum = `${baseNum}X`;
      const numTaken = st.routes.some((r) => r.num === candidateNum && !r.parentId);
      const expressNum = numTaken ? String(st.nextRouteNum++) : candidateNum;

      const minM = st.expressMinStopSpacingM ?? 700;
      const maxM = st.expressMaxStopSpacingM ?? 1600;
      const copiedPath = src.path.map((p) => ({ x: p.x, y: p.y, tier: p.tier }));
      const expressStops = buildRouteStopsList(
        st,
        copiedPath,
        [],
        src.mode,
        minM,
        maxM,
        src.stops || []
      );

      const cleanBaseName = src.name.replace(/\s+(Express|Overnight)$/i, '').trim();
      const expressId = `rt_exp_${Date.now()}_${expressNum}`;
      const expressRoute: TransitRoute = {
        id: expressId,
        num: expressNum,
        branchLetter: '',
        parentId: null,
        name: `${cleanBaseName} EXPRESS`,
        mode: src.mode,
        serviceType: 'Express',
        color: getDefaultColorForRoute(st.settings, src.mode, 'Express'),
        divisionId: src.divisionId,
        vehSpecId: src.vehSpecId,
        peakHeadway: src.peakHeadway,
        offPeakHeadway: src.offPeakHeadway,
        nightHeadway: st.defaultNightHeadway ?? 30,
        schedule: createDefaultRouteSchedule(
          src.peakHeadway,
          src.offPeakHeadway,
          false,
          st.defaultNightHeadway ?? 30
        ),
        atc: src.atc,
        path: copiedPath,
        stops: expressStops,
        minStopSpacingM: minM,
        maxStopSpacingM: maxM,
        isBlueprint: false,
      };

      st.routes.push(expressRoute);
      setSelectedRouteId(expressId);
      setHighlightRouteStopsId(src.id);
      recomputeAccessibilityAndDemand(st);
      rebuildLiveVehicles(st);
      syncHud();
      showToast(
        `Created Express #${expressNum} (${expressStops.length} stops aligned to #${src.num}${src.branchLetter}).`
      );
    },
    [gameStateRef, setHighlightRouteStopsId, setSelectedRouteId, showToast, syncHud]
  );

  const handleCopyRouteAsOvernight = useCallback(
    (sourceRouteId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const src = st.routes.find((r) => r.id === sourceRouteId);
      if (!src || src.path.length < 2) return;
      if ((src.serviceType || 'Local') !== 'Local' || src.isBlueprint) {
        showToast('Overnight services can only be created from finalized Local routes.');
        return;
      }
      const loopCheck = isRouteClosedLoop(st, src.path, src.mode);
      if (!loopCheck.closed) {
        showToast('Close the Local route loop before creating Overnight service.');
        return;
      }

      const baseNum = src.num.replace(/[XN]$/i, '');
      const candidateNum = `${baseNum}N`;
      const numTaken = st.routes.some((r) => r.num === candidateNum && !r.parentId);
      const nightNum = numTaken ? String(st.nextRouteNum++) : candidateNum;

      const minM = st.minStopSpacingM ?? 400;
      const maxM = st.maxStopSpacingM ?? 765;
      const copiedPath = src.path.map((p) => ({ x: p.x, y: p.y, tier: p.tier }));
      const nightStops = buildRouteStopsList(
        st,
        copiedPath,
        [],
        src.mode,
        minM,
        maxM,
        src.stops || []
      );

      const cleanBaseName = src.name.replace(/\s+(Express|Overnight)$/i, '').trim();
      const nightId = `rt_night_${Date.now()}_${nightNum}`;
      const nightHw = st.defaultNightHeadway ?? 30;
      const nightRoute: TransitRoute = {
        id: nightId,
        num: nightNum,
        branchLetter: '',
        parentId: null,
        name: `${cleanBaseName} Overnight`,
        mode: src.mode,
        serviceType: 'Night',
        color: getDefaultColorForRoute(st.settings, src.mode, 'Night'),
        divisionId: src.divisionId,
        vehSpecId: src.vehSpecId,
        peakHeadway: src.peakHeadway,
        offPeakHeadway: src.offPeakHeadway,
        nightHeadway: nightHw,
        schedule: createDefaultRouteSchedule(
          src.peakHeadway,
          src.offPeakHeadway,
          true,
          nightHw,
          st.serviceDayEndHour ?? 1.5,
          st.serviceDayStartHour ?? 5.5
        ),
        atc: src.atc,
        path: copiedPath,
        stops: nightStops,
        minStopSpacingM: minM,
        maxStopSpacingM: maxM,
        isBlueprint: false,
      };

      st.routes.push(nightRoute);
      setSelectedRouteId(nightId);
      setHighlightRouteStopsId(nightId);
      recomputeAccessibilityAndDemand(st);
      rebuildLiveVehicles(st);
      syncHud();
      showToast(
        `Created Overnight #${nightNum} (${nightStops.length} stops).`
      );
    },
    [gameStateRef, setHighlightRouteStopsId, setSelectedRouteId, showToast, syncHud]
  );

  const handleSetRouteAllocation = useCallback(
    (
      routeId: string,
      depotId: string,
      specId: string,
      period: FleetPeriod,
      nextQty: number
    ) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;

      const requested = Math.max(0, Math.floor(Number.isFinite(nextQty) ? nextQty : 0));

      if (requested > 0 && rt.paused) {
        showToast(rt.cityMandateReason || 'Service is currently suspended — verify & reopen route first.');
        return;
      }

      if (requested > 0) {
        const loopCheck = isRouteClosedLoop(st, rt.path, rt.mode);
        if (!loopCheck.closed) {
          showToast(loopCheck.reason);
          return;
        }
      }

      const dep = st.depots.find((d) => d.id === depotId);
      if (!dep) return;

      if (requested > 0 && rt.mode !== 'bus' && !isDepotConnectedToRoute(st, dep, rt)) {
        const hasOtherConnected = getConnectedDepotsForRoute(st, rt).length > 0;
        showToast(
          hasOtherConnected
            ? `${dep.name} is isolated from Route #${rt.num}${rt.branchLetter}. Select a connected rail depot or join tracks.`
            : 'Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!'
        );
        return;
      }

      if (requested > 0) {
        const compat = checkVehicleCompatibilityForRoute(st, rt, specId);
        if (!compat.compatible) {
          showToast(compat.reason || 'Vehicle model is incompatible with this route.');
          return;
        }
      }

      const currentAllocs = getRouteAllocations(st, rt).map((a) => ({ ...a }));
      let entry = currentAllocs.find((a) => a.depotId === depotId && a.specId === specId);
      const currRouteQty = entry ? entry[period] : 0;
      const availInfo = getDepotModelAvailability(st, depotId, specId);
      const otherRoutesUsed =
        period === 'peak'
          ? Math.max(0, availInfo.peakUsed - currRouteQty)
          : period === 'offPeak'
          ? Math.max(0, availInfo.offPeakUsed - currRouteQty)
          : Math.max(0, availInfo.nightUsed - currRouteQty);
      const maxAllowed = Math.max(0, availInfo.owned - otherRoutesUsed);
      const clampedQty = Math.min(requested, maxAllowed);

      if (requested > maxAllowed) {
        const periodLabel =
          period === 'peak' ? 'Peak' : period === 'offPeak' ? 'Off-Peak' : 'Overnight';
        const specShort = VEHICLE_SPECS[specId]?.shortName || VEHICLE_SPECS[specId]?.name || specId;
        showToast(
          `Only ${maxAllowed}× ${specShort} available in ${dep.name} for ${periodLabel}.`
        );
      }

      if (!entry && clampedQty > 0) {
        entry = { depotId, specId, peak: 0, offPeak: 0, night: 0 };
        currentAllocs.push(entry);
      }
      if (entry) {
        entry[period] = clampedQty;
      }

      rt.fleetAllocations = currentAllocs.filter(
        (a) => a.peak > 0 || a.offPeak > 0 || a.night > 0
      );

      // Keep primary vehSpecId / divisionId synchronized sensibly
      if (clampedQty > 0) {
        if (!rt.divisionId) rt.divisionId = depotId;
        const specTotals = new Map<string, number>();
        for (const a of rt.fleetAllocations) {
          specTotals.set(
            a.specId,
            (specTotals.get(a.specId) || 0) + Math.max(a.peak, a.offPeak, a.night)
          );
        }
        let bestSpec = rt.vehSpecId;
        let bestCount = -1;
        for (const [sId, total] of specTotals.entries()) {
          if (total > bestCount) {
            bestCount = total;
            bestSpec = sId;
          }
        }
        rt.vehSpecId = bestSpec;
      }

      rebuildLiveVehicles(st);
      recomputeAccessibilityAndDemand(st);
      syncHud();
    },
    [gameStateRef, showToast, syncHud]
  );

  const handleDispatchFleet = useCallback(
    (routeId: string, requestedQty?: number, specIdOverride?: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;

      if (rt.paused) {
        showToast(rt.cityMandateReason || 'Service is currently suspended — verify & reopen route first.');
        return;
      }

      const loopCheck = isRouteClosedLoop(st, rt.path, rt.mode);
      if (!loopCheck.closed) {
        showToast(loopCheck.reason);
        return;
      }

      if (!rt.divisionId) {
        showToast('Select a compatible Depot / Yard to dispatch from first.');
        return;
      }
      const dep = st.depots.find((d) => d.id === rt.divisionId);
      if (!dep) return;

      if (rt.mode !== 'bus' && !isDepotConnectedToRoute(st, dep, rt)) {
        const hasOtherConnected = getConnectedDepotsForRoute(st, rt).length > 0;
        showToast(
          hasOtherConnected
            ? `${dep.name} is isolated from Route #${rt.num}${rt.branchLetter}. Select a connected rail depot or join tracks.`
            : 'Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!'
        );
        return;
      }

      const targetSpecId = specIdOverride || rt.vehSpecId;
      const compat = checkVehicleCompatibilityForRoute(st, rt, targetSpecId);
      if (!compat.compatible) {
        showToast(compat.reason || 'Vehicle model is incompatible with this route.');
        return;
      }

      const availInfo = getDepotModelAvailability(st, dep.id, targetSpecId);
      const targetSpecName = VEHICLE_SPECS[targetSpecId]?.name || 'vehicles';
      if (rt.serviceType === 'Night') {
        if (availInfo.nightAvail <= 0) {
          showToast(`No available ${targetSpecName} in ${dep.name} for Overnight.`);
          return;
        }
        const currNight =
          getRouteAllocations(st, rt).find(
            (a) => a.depotId === dep.id && a.specId === targetSpecId
          )?.night || 0;
        const addCount =
          typeof requestedQty === 'number' && Number.isFinite(requestedQty)
            ? Math.max(1, Math.min(availInfo.nightAvail, Math.floor(requestedQty)))
            : availInfo.nightAvail;
        handleSetRouteAllocation(routeId, dep.id, targetSpecId, 'night', currNight + addCount);
        showToast(
          `Assigned ${addCount}× ${targetSpecName} onto Overnight Route #${rt.num}${rt.branchLetter}.`
        );
      } else {
        const availBoth = Math.min(availInfo.peakAvail, availInfo.offPeakAvail);
        if (availBoth <= 0 && availInfo.peakAvail <= 0) {
          showToast(`No available ${targetSpecName} in ${dep.name}. Buy fleet in Depots!`);
          return;
        }
        const currAlloc = getRouteAllocations(st, rt).find(
          (a) => a.depotId === dep.id && a.specId === targetSpecId
        );
        const addPeak =
          typeof requestedQty === 'number' && Number.isFinite(requestedQty)
            ? Math.max(1, Math.min(availInfo.peakAvail, Math.floor(requestedQty)))
            : availInfo.peakAvail;
        const addOffPeak = Math.min(addPeak, availInfo.offPeakAvail);
        handleSetRouteAllocation(
          routeId,
          dep.id,
          targetSpecId,
          'peak',
          (currAlloc?.peak || 0) + addPeak
        );
        if (addOffPeak > 0) {
          handleSetRouteAllocation(
            routeId,
            dep.id,
            targetSpecId,
            'offPeak',
            (currAlloc?.offPeak || 0) + addOffPeak
          );
        }
        showToast(
          `Assigned ${addPeak}× ${targetSpecName} onto Route #${rt.num}${rt.branchLetter}.`
        );
      }
    },
    [gameStateRef, handleSetRouteAllocation, showToast]
  );

  const handleReturnFleet = useCallback(
    (routeId: string, specId?: string, qty?: number) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;

      const currentAllocs = getRouteAllocations(st, rt).map((a) => ({ ...a }));
      if (!specId && qty === undefined) {
        if (currentAllocs.length === 0) return;
        rt.fleetAllocations = [];
        rebuildLiveVehicles(st);
        recomputeAccessibilityAndDemand(st);
        syncHud();
        showToast(`Cleared fleet assignments for Route #${rt.num}${rt.branchLetter}.`);
        return;
      }

      let removedAny = false;
      for (const a of currentAllocs) {
        if (specId && a.specId !== specId) continue;
        if (qty === undefined) {
          if (a.peak > 0 || a.offPeak > 0 || a.night > 0) {
            a.peak = 0;
            a.offPeak = 0;
            a.night = 0;
            removedAny = true;
          }
        } else {
          const dec = Math.max(1, Math.floor(qty));
          if (a.peak > 0) {
            a.peak = Math.max(0, a.peak - dec);
            removedAny = true;
          }
          if (a.offPeak > 0) {
            a.offPeak = Math.max(0, a.offPeak - dec);
            removedAny = true;
          }
          if (a.night > 0) {
            a.night = Math.max(0, a.night - dec);
            removedAny = true;
          }
        }
      }
      if (!removedAny) return;

      rt.fleetAllocations = currentAllocs.filter(
        (a) => a.peak > 0 || a.offPeak > 0 || a.night > 0
      );
      rebuildLiveVehicles(st);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      const label = specId ? VEHICLE_SPECS[specId]?.shortName || VEHICLE_SPECS[specId]?.name || specId : 'fleet';
      showToast(`Removed ${label} assignment from Route #${rt.num}${rt.branchLetter}.`);
    },
    [gameStateRef, showToast, syncHud]
  );

  const handleDeleteRoute = useCallback(
    (routeId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      st.routes = st.routes.filter((r) => r.id !== routeId && r.parentId !== routeId);
      if (selectedRouteId === routeId) setSelectedRouteId(null);
      if (highlightRouteStopsId === routeId) setHighlightRouteStopsId(null);
      rebuildLiveVehicles(st);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast('Route deleted.');
    },
    [gameStateRef, highlightRouteStopsId, selectedRouteId, setHighlightRouteStopsId, setSelectedRouteId, showToast, syncHud]
  );

  const handleReopenMandatedRoute = useCallback(
    (routeId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;

      const z = st.activeRedevelopment;
      if (z && z.status === 'phase1' && isRouteTouchingZoneAboveDeep(rt, z)) {
        showToast(
          `Roads inside ${z.neighborhoodName} remain closed until Phase 1 finishes (${Math.max(
            0,
            z.phase1EndDay - st.day
          )}d left).`
        );
        return;
      }

      const loopCheck = isRouteClosedLoop(st, rt.path, rt.mode);
      if (!loopCheck.closed) {
        showToast(`Cannot reopen Route #${rt.num}${rt.branchLetter}: ${loopCheck.reason}`);
        return;
      }

      rt.paused = false;
      rt.cityMandatePaused = false;
      rt.cityMandateReason = undefined;
      rebuildLiveVehicles(st);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast(
        `Service authorization restored for Route #${rt.num}${rt.branchLetter} — assign vehicles to resume.`
      );
    },
    [gameStateRef, showToast, syncHud]
  );

  return {
    handleCopyRouteAsExpress,
    handleCopyRouteAsOvernight,
    handleSetRouteAllocation,
    handleDispatchFleet,
    handleReturnFleet,
    handleDeleteRoute,
    handleReopenMandatedRoute,
  };
}
