import React, { useCallback } from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  Depot,
  DrawerKey,
  GameState,
  RouteServiceType,
  TileCoord,
  TransitMode,
  TransitRoute,
  VEHICLE_SPECS,
} from '../types/game';
import { getDefaultColorForRoute, isAnyDefaultRouteColor } from '../utils/format';
import {
  autoCloseRouteLoop,
  buildRouteStopsList,
  findCorridorPath,
  getConnectedDepotsForRoute,
  isDepotConnectedToRoute,
  isRouteClosedLoop,
  mirrorReturnRouteLoop,
} from '../engine/pathfinding';
import {
  FleetPeriod,
  checkVehicleCompatibilityForRoute,
  getAssignedVehiclesForRoute,
  getDepotModelAvailability,
  getRouteAllocations,
  routeServesCentreIsland,
} from '../engine/fleetMix';
import { isRouteTouchingZoneAboveDeep } from '../engine/redevelopment';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
} from '../engine/simulation';
import { createDefaultRouteSchedule, ensureRouteSchedule } from '../engine/schedule';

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

export { routeServesCentreIsland, checkVehicleCompatibilityForRoute };

interface UseRouteBuilderDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  setActiveDrawer: React.Dispatch<React.SetStateAction<DrawerKey>>;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedRouteId: React.Dispatch<React.SetStateAction<string | null>>;
  setHighlightRouteStopsId: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useRouteBuilder({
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
}: UseRouteBuilderDeps) {
  const handleStartDrawRoute = useCallback(
    (mode: TransitMode) => {
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({
        kind: 'draw_route',
        mode,
        serviceType: 'Local',
        waypoints: [],
        previewPath: [],
      });
      showToast(`Tap waypoints on map to draw ${mode.toUpperCase()} route.`);
    },
    [setActiveDrawer, setActiveTool, setDragBuildEnabled, showToast]
  );

  const handleChangeDrawServiceType = useCallback(
    (serviceType: RouteServiceType) => {
      setActiveTool((prev) => {
        if (!prev || prev.kind !== 'draw_route') return prev;
        return { ...prev, serviceType };
      });
    },
    [setActiveTool]
  );

  const handleStartBranchRoute = useCallback(
    (trunkId: string, keepStart: boolean) => {
      const st = gameStateRef.current;
      const trunk = st?.routes.find((r) => r.id === trunkId);
      if (!trunk) return;
      setActiveDrawer(null);
      setActiveTool({
        kind: 'branch_pick_end',
        trunkId,
        mode: trunk.mode,
        keepStart,
        waypoints: [],
        previewPath: [],
      });
      showToast(`Tap an anchor stop along Route #${trunk.num}.`);
    },
    [gameStateRef, setActiveDrawer, setActiveTool, showToast]
  );

  const handleUndoRouteWaypoint = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || (tool.kind !== 'draw_route' && tool.kind !== 'branch_draw')) return;
    if (tool.waypoints.length <= 1) {
      setActiveTool({
        ...tool,
        waypoints: [],
        previewPath: [],
        closingPreviewLeg: undefined,
      });
      return;
    }
    const nextWps = tool.waypoints.slice(0, -1);
    const rebuilt: TileCoord[] = [nextWps[0]];
    for (let i = 1; i < nextWps.length; i++) {
      let segHeading: { dx: number; dy: number } | undefined;
      if (rebuilt.length >= 2) {
        const a = rebuilt[rebuilt.length - 2];
        const b = rebuilt[rebuilt.length - 1];
        segHeading = { dx: b.x - a.x, dy: b.y - a.y };
      }
      const seg = findCorridorPath(st, nextWps[i - 1], nextWps[i], tool.mode, segHeading);
      for (let j = 1; j < seg.length; j++) rebuilt.push(seg[j]);
    }
    setActiveTool({
      ...tool,
      waypoints: nextWps,
      previewPath: rebuilt,
      closingPreviewLeg: undefined,
    });
  }, [activeToolRef, gameStateRef, setActiveTool]);

  const commitDrawnRoute = useCallback(
    (
      st: GameState,
      tool: Extract<ActiveTool, { kind: 'draw_route' | 'branch_draw' }>,
      finalPath: TileCoord[]
    ) => {
      const allCompatDepots = st.depots.filter(
        (d) => DEPOT_SPECS[d.specId]?.category === tool.mode
      );
      const connectedDepots =
        tool.mode === 'bus'
          ? allCompatDepots
          : getConnectedDepotsForRoute(st, { mode: tool.mode, path: finalPath });
      const depotPool = connectedDepots.length > 0 ? connectedDepots : allCompatDepots;
      const sortedDepotPool = [...depotPool].sort(
        (a, b) =>
          b.vehicles.filter((v) => v.status === 'ready').length -
          a.vehicles.filter((v) => v.status === 'ready').length
      );
      const chosenDepot = sortedDepotPool[0] || null;
      const chosenDivisionId = chosenDepot?.id || null;
      const defaultSpec = getBestVehicleSpecForDepot(chosenDepot, tool.mode);

      const shouldAutoGenStops = st.settings?.autoGenerateStops ?? true;
      const defPeak = st.defaultPeakHeadway ?? 10;
      const defOffPeak = st.defaultOffPeakHeadway ?? 20;
      const defNight = st.defaultNightHeadway ?? 30;

      if (tool.kind === 'draw_route') {
        const serviceType: RouteServiceType =
          tool.mode === 'bus' || tool.mode === 'streetcar'
            ? tool.serviceType || 'Local'
            : 'Local';
        const baseNum = String(st.nextRouteNum++);
        const num =
          serviceType === 'Express'
            ? `${baseNum}X`
            : serviceType === 'Night'
            ? `${baseNum}N`
            : baseNum;
        const startPt = finalPath[0];
        const endPt = finalPath[finalPath.length - 1];
        const routeId = `rt_${Date.now()}_${num}`;
        const minM =
          serviceType === 'Express'
            ? st.expressMinStopSpacingM ?? 700
            : st.minStopSpacingM ?? 400;
        const maxM =
          serviceType === 'Express'
            ? st.expressMaxStopSpacingM ?? 1600
            : st.maxStopSpacingM ?? 765;
        const baseName = `${st.hStreetNames[startPt.y] || 'Local'} - ${st.vStreetNames[endPt.x] || 'Crosstown'}`;
        const routeName =
          serviceType === 'Express'
            ? `${baseName} EXPRESS`
            : serviceType === 'Night'
            ? `${baseName} Overnight`
            : baseName;

        const stops = shouldAutoGenStops
          ? buildRouteStopsList(st, finalPath, [], tool.mode, minM, maxM)
          : [];
        const newRoute: TransitRoute = {
          id: routeId,
          num,
          branchLetter: '',
          parentId: null,
          name: routeName,
          mode: tool.mode,
          serviceType,
          color: getDefaultColorForRoute(st.settings, tool.mode, serviceType),
          divisionId: chosenDivisionId,
          vehSpecId: defaultSpec,
          peakHeadway: defPeak,
          offPeakHeadway: defOffPeak,
          nightHeadway: defNight,
          schedule: createDefaultRouteSchedule(
            defPeak,
            defOffPeak,
            serviceType === 'Night',
            defNight,
            st.serviceDayEndHour ?? 1.5,
            st.serviceDayStartHour ?? 5.5
          ),
          atc: tool.mode === 'subway',
          path: finalPath,
          stops,
          minStopSpacingM: minM,
          maxStopSpacingM: maxM,
          isBlueprint: false,
        };
        st.routes.push(newRoute);
        setSelectedRouteId(routeId);
        setActiveDrawer('routes');
        const loopStatus = isRouteClosedLoop(st, finalPath, tool.mode);
        const svcDesc =
          serviceType === 'Express'
            ? 'Express'
            : serviceType === 'Night'
            ? 'Overnight'
            : 'Local';
        if (tool.mode !== 'bus' && connectedDepots.length === 0) {
          showToast(
            'Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!'
          );
        } else {
          showToast(
            loopStatus.closed
              ? `${svcDesc} Route #${num} created (${newRoute.stops.length} stops).`
              : `${svcDesc} Route #${num} saved open-ended. Close loop before assigning vehicles.`
          );
        }
      } else {
        const trunk = st.routes.find((r) => r.id === tool.trunkId);
        if (!trunk) return;
        const existingBranches = st.routes.filter((r) => r.parentId === trunk.id).length;
        const letter = String.fromCharCode(65 + existingBranches); // A, B, C...
        const routeId = `rt_br_${Date.now()}_${letter}`;
        const endPt = finalPath[finalPath.length - 1];
        const branchMin =
          trunk.serviceType === 'Express'
            ? st.expressMinStopSpacingM ?? 700
            : st.minStopSpacingM ?? 400;
        const branchMax =
          trunk.serviceType === 'Express'
            ? st.expressMaxStopSpacingM ?? 1600
            : st.maxStopSpacingM ?? 765;
        const branchStops = shouldAutoGenStops
          ? buildRouteStopsList(
              st,
              finalPath,
              [],
              trunk.mode,
              branchMin,
              branchMax
            )
          : [];
        st.routes.push({
          id: routeId,
          num: trunk.num,
          branchLetter: letter,
          parentId: trunk.id,
          name: `${trunk.name} (${st.hStreetNames[endPt.y] || letter})`,
          mode: trunk.mode,
          serviceType: trunk.serviceType,
          color: trunk.color,
          divisionId: trunk.divisionId || chosenDivisionId,
          vehSpecId: trunk.vehSpecId,
          peakHeadway: trunk.peakHeadway,
          offPeakHeadway: trunk.offPeakHeadway,
          nightHeadway: trunk.nightHeadway ?? defNight,
          schedule: ensureRouteSchedule(trunk, st),
          atc: trunk.atc,
          path: finalPath,
          stops: branchStops,
          minStopSpacingM: branchMin,
          maxStopSpacingM: branchMax,
          isBlueprint: false,
        });
        setSelectedRouteId(routeId);
        setActiveDrawer('routes');
        if (trunk.mode !== 'bus' && connectedDepots.length === 0) {
          showToast(
            'Warning: No rail depot is connected to this section of track. This route will not be able to enter service until trains can reach this area!'
          );
        } else {
          showToast(`Created Branch ${trunk.num}${letter}.`);
        }
      }

      recomputeAccessibilityAndDemand(st);
      rebuildLiveVehicles(st);
      setActiveTool(null); // Strict sticky-mode reset
      syncHud();
    },
    [setActiveDrawer, setActiveTool, setSelectedRouteId, showToast, syncHud]
  );

  const handleFinishRoute = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || (tool.kind !== 'draw_route' && tool.kind !== 'branch_draw')) return;
    if (tool.previewPath.length < 2) {
      showToast('Add at least 2 waypoints before finishing route.');
      return;
    }
    commitDrawnRoute(st, tool, tool.previewPath);
  }, [activeToolRef, commitDrawnRoute, gameStateRef, showToast]);

  const handleAutoFinishRoute = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || (tool.kind !== 'draw_route' && tool.kind !== 'branch_draw')) return;
    if (tool.previewPath.length < 2) {
      showToast('Place at least 2 waypoints first.');
      return;
    }

    const closingLeg = autoCloseRouteLoop(st, tool.previewPath, tool.mode);
    if (closingLeg.length < 2) {
      showToast(
        'No legal closing route found—place a Turnaround Loop at terminals or add a waypoint toward Waypoint #1.'
      );
      return;
    }

    setActiveTool({ ...tool, closingPreviewLeg: closingLeg });
    showToast('Previewing shortest legal closing route in amber—Confirm Loop or Keep Editing.');
  }, [activeToolRef, gameStateRef, setActiveTool, showToast]);

  const handleMirrorReturnRoute = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || (tool.kind !== 'draw_route' && tool.kind !== 'branch_draw')) return;
    if (tool.previewPath.length < 2) {
      showToast('Place at least 2 waypoints first.');
      return;
    }

    const closingLeg = mirrorReturnRouteLoop(st, tool.previewPath, tool.waypoints, tool.mode);
    if (closingLeg.length < 2) {
      showToast(
        'No legal mirror-return path found—try Close Ring or place a Turnaround / Terminal.'
      );
      return;
    }

    setActiveTool({ ...tool, closingPreviewLeg: closingLeg });
    showToast('Previewing Mirror Return route in amber—Confirm Loop or Keep Editing.');
  }, [activeToolRef, gameStateRef, setActiveTool, showToast]);

  const handleConfirmClosingLeg = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (
      !st ||
      !tool ||
      (tool.kind !== 'draw_route' && tool.kind !== 'branch_draw') ||
      !tool.closingPreviewLeg ||
      tool.closingPreviewLeg.length < 2
    ) {
      return;
    }
    const combined = [...tool.previewPath, ...tool.closingPreviewLeg.slice(1)];
    commitDrawnRoute(st, tool, combined);
  }, [activeToolRef, commitDrawnRoute, gameStateRef]);

  const handleDiscardClosingLeg = useCallback(() => {
    setActiveTool((prev) => {
      if (!prev || (prev.kind !== 'draw_route' && prev.kind !== 'branch_draw')) return prev;
      return { ...prev, closingPreviewLeg: undefined };
    });
  }, [setActiveTool]);

  const handleUpdateRoute = useCallback(
    (
      routeId: string,
      patch: Partial<TransitRoute>,
      opts?: { notifySave?: boolean }
    ) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;
      const prevServiceType = rt.serviceType || 'Local';
      const prevStops = rt.stops;
      Object.assign(rt, patch);
      if ('divisionId' in patch && !patch.vehSpecId) {
        const nextDep = patch.divisionId
          ? st.depots.find((d) => d.id === patch.divisionId) || null
          : null;
        if (nextDep) {
          rt.vehSpecId = getBestVehicleSpecForDepot(nextDep, rt.mode, rt.vehSpecId);
        }
      }
      if (Array.isArray(patch.fleetAllocations)) {
        const hasAny = patch.fleetAllocations.some(
          (a) => (a.peak || 0) > 0 || (a.offPeak || 0) > 0 || (a.night || 0) > 0
        );
        const loopOk = !hasAny || isRouteClosedLoop(st, rt.path, rt.mode).closed;
        if (!loopOk) {
          rt.fleetAllocations = [];
        } else {
          const normalized = patch.fleetAllocations
            .map((a) => ({
              depotId: a.depotId,
              specId: a.specId,
              peak: Math.max(0, Math.floor(a.peak || 0)),
              offPeak: Math.max(0, Math.floor(a.offPeak || 0)),
              night: Math.max(0, Math.floor(a.night || 0)),
            }))
            .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0);
          rt.fleetAllocations = normalized;
          if (normalized.length > 0) {
            if (!rt.divisionId) rt.divisionId = normalized[0].depotId;
            const specTotals = new Map<string, number>();
            for (const a of normalized) {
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
        }
      }
      if (
        typeof patch.peakHeadway === 'number' ||
        typeof patch.offPeakHeadway === 'number' ||
        typeof patch.nightHeadway === 'number'
      ) {
        const sched = ensureRouteSchedule(rt, st);
        if (typeof patch.peakHeadway === 'number') sched.weekday.peakHeadway = patch.peakHeadway;
        if (typeof patch.offPeakHeadway === 'number') {
          sched.weekday.offPeakHeadway = patch.offPeakHeadway;
        }
        if (typeof patch.nightHeadway === 'number' && rt.serviceType === 'Night') {
          sched.weekday.offPeakHeadway = patch.nightHeadway;
          sched.weekday.peakHeadway = patch.nightHeadway;
        }
        rt.schedule = sched;
      }
      if (
        patch.serviceType &&
        patch.serviceType !== prevServiceType &&
        (rt.mode === 'bus' || rt.mode === 'streetcar')
      ) {
        if (!patch.color && isAnyDefaultRouteColor(rt.color, st.settings)) {
          rt.color = getDefaultColorForRoute(st.settings, rt.mode, patch.serviceType);
        }
        if (rt.serviceType === 'Night' && typeof rt.nightHeadway !== 'number') {
          rt.nightHeadway = st.defaultNightHeadway ?? 30;
        }
        rt.schedule = ensureRouteSchedule(rt, st);
        const minM =
          rt.serviceType === 'Express'
            ? st.expressMinStopSpacingM ?? 700
            : st.minStopSpacingM ?? 400;
        const maxM =
          rt.serviceType === 'Express'
            ? st.expressMaxStopSpacingM ?? 1600
            : st.maxStopSpacingM ?? 765;
        const localPreferred =
          rt.serviceType === 'Express'
            ? [
                ...prevStops,
                ...st.routes
                  .filter(
                    (r) =>
                      r.id !== rt.id &&
                      r.mode === rt.mode &&
                      (r.serviceType || 'Local') === 'Local'
                  )
                  .flatMap((r) => r.stops || []),
              ]
            : [];
        rt.minStopSpacingM = minM;
        rt.maxStopSpacingM = maxM;
        rt.stops = buildRouteStopsList(st, rt.path, rt.stops, rt.mode, minM, maxM, localPreferred);

        // Migrate fleet allocations when switching between Daytime (Peak/Off-Peak) and Overnight
        const currentAllocs = getRouteAllocations(st, rt);
        if (currentAllocs.length > 0) {
          if (patch.serviceType === 'Night' && prevServiceType !== 'Night') {
            rt.fleetAllocations = currentAllocs
              .map((a) => {
                const targetQty = Math.max(a.offPeak || 0, a.peak || 0);
                const avail = getDepotModelAvailability(st, a.depotId, a.specId);
                const otherUsed = Math.max(0, avail.nightUsed - (a.night || 0));
                const maxAllowed = Math.max(0, avail.owned - otherUsed);
                return {
                  depotId: a.depotId,
                  specId: a.specId,
                  peak: 0,
                  offPeak: 0,
                  night: Math.min(targetQty, maxAllowed),
                };
              })
              .filter((a) => a.night > 0);
          } else if (patch.serviceType !== 'Night' && prevServiceType === 'Night') {
            rt.fleetAllocations = currentAllocs
              .map((a) => {
                const targetQty = a.night || 0;
                const avail = getDepotModelAvailability(st, a.depotId, a.specId);
                const peakOther = Math.max(0, avail.peakUsed - (a.peak || 0));
                const offPeakOther = Math.max(0, avail.offPeakUsed - (a.offPeak || 0));
                return {
                  depotId: a.depotId,
                  specId: a.specId,
                  peak: Math.min(targetQty, Math.max(0, avail.owned - peakOther)),
                  offPeak: Math.min(targetQty, Math.max(0, avail.owned - offPeakOther)),
                  night: 0,
                };
              })
              .filter((a) => a.peak > 0 || a.offPeak > 0);
          }
        }
      }
      if (
        Array.isArray(patch.fleetAllocations) ||
        (patch.serviceType && patch.serviceType !== prevServiceType)
      ) {
        recomputeAccessibilityAndDemand(st);
      }
      rebuildLiveVehicles(st);
      syncHud();
      if (opts?.notifySave) {
        showToast(`Saved changes to Route #${rt.num}${rt.branchLetter}.`);
      }
    },
    [gameStateRef, showToast, syncHud]
  );

  const handleRegenerateStops = useCallback(
    (routeId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const rt = st.routes.find((r) => r.id === routeId);
      if (!rt) return;
      const minM =
        rt.serviceType === 'Express'
          ? st.expressMinStopSpacingM ?? 700
          : st.minStopSpacingM ?? 400;
      const maxM =
        rt.serviceType === 'Express'
          ? st.expressMaxStopSpacingM ?? 1600
          : st.maxStopSpacingM ?? 765;
      const localPreferred =
        rt.serviceType === 'Express'
          ? st.routes
              .filter((r) => r.id !== rt.id && r.mode === rt.mode && (r.serviceType || 'Local') === 'Local')
              .flatMap((r) => r.stops || [])
          : [];
      rt.minStopSpacingM = minM;
      rt.maxStopSpacingM = maxM;
      rt.stops = buildRouteStopsList(st, rt.path, rt.stops, rt.mode, minM, maxM, localPreferred);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast(
        `Regenerated ${rt.stops.length} ${
          rt.serviceType === 'Express'
            ? 'Express'
            : rt.serviceType === 'Night'
            ? 'Overnight'
            : 'Local'
        } stops on Route #${rt.num}${rt.branchLetter}.`
      );
    },
    [gameStateRef, showToast, syncHud]
  );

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
    handleStartDrawRoute,
    handleChangeDrawServiceType,
    handleStartBranchRoute,
    handleUndoRouteWaypoint,
    commitDrawnRoute,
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
  };
}
