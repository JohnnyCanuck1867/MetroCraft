import React, { useCallback } from 'react';
import {
  ActiveTool,
  DEPOT_SPECS,
  DrawerKey,
  GameState,
  RouteServiceType,
  TileCoord,
  TransitMode,
  TransitRoute,
} from '../types/game';
import { getDefaultColorForRoute, isAnyDefaultRouteColor } from '../utils/format';
import {
  autoCloseRouteLoop,
  buildRouteStopsList,
  findCorridorPath,
  getConnectedDepotsForRoute,
  isRouteClosedLoop,
  mirrorReturnRouteLoop,
} from '../engine/pathfinding';
import {
  checkVehicleCompatibilityForRoute,
  getDepotModelAvailability,
  getRouteAllocations,
  routeServesCentreIsland,
} from '../engine/fleetMix';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
} from '../engine/simulation';
import { createDefaultRouteSchedule, ensureRouteSchedule } from '../engine/schedule';
import {
  getBestVehicleSpecForDepot,
  useRouteFleetActions,
} from './useRouteFleetActions';

export {
  getBestVehicleSpecForDepot,
  routeServesCentreIsland,
  checkVehicleCompatibilityForRoute,
};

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

  const fleetActions = useRouteFleetActions({
    gameStateRef,
    selectedRouteId,
    highlightRouteStopsId,
    setSelectedRouteId,
    setHighlightRouteStopsId,
    showToast,
    syncHud,
  });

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
    ...fleetActions,
  };
}
