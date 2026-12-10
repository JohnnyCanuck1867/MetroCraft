import {
  Depot,
  GameState,
  OwnedVehicle,
  RouteFleetAllocation,
  TileCoord,
  TransitMode,
  TransitRoute,
  VEHICLE_SPECS,
  VehicleSpec,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import { isPeakHour, isRouteActiveAtSimTime } from './schedule';

export type FleetPeriod = 'peak' | 'offPeak' | 'night';

export const VEHICLE_SORT_ORDER: Record<TransitMode, string[]> = {
  bus: ['lfs_artic', 'lfs40', 'lfs40hev', 'vicinity30'],
  streetcar: ['flexity_outlook', 'alrv', 'clrv', 'pcc'],
  lrt: ['citadis_spirit', 'icts_mk3', 'flexity_freedom', 'icts_mk1'],
  subway: ['tr_6car', 'tr_4car', 'gloucester_g'],
};

export function getSortedVehicleSpecsForMode(mode: TransitMode): VehicleSpec[] {
  const order = VEHICLE_SORT_ORDER[mode] || [];
  const allForMode = Object.values(VEHICLE_SPECS).filter((v) => v.mode === mode);
  return [...allForMode].sort((a, b) => {
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return b.cap - a.cap;
  });
}

export interface AssignedRouteVehicle {
  depot: Depot;
  vehicle: OwnedVehicle;
  spec: VehicleSpec;
}

export interface FleetMixGroup {
  spec: VehicleSpec;
  count: number;
  depots: { depotId: string; depotName: string; count: number }[];
}

export interface EffectiveRouteFleetProfile {
  count: number;
  distinctModelCount: number;
  avgCap: number;
  avgSlots: number;
  avgMaxSpeed: number;
  avgAccel: number;
  avgDoorTime: number;
  avgPaxTime: number;
  avgOpCostPer100Km: number;
  primarySpec: VehicleSpec;
}

export interface DepotModelAvailability {
  depotId: string;
  specId: string;
  owned: number;
  servicing: number;
  peakUsed: number;
  offPeakUsed: number;
  nightUsed: number;
  peakAvail: number;
  offPeakAvail: number;
  nightAvail: number;
  maxCommitted: number;
  sellable: number;
}

export function getActiveFleetPeriodForRoute(
  gameState: Partial<GameState>,
  route?: Pick<TransitRoute, 'serviceType'>
): FleetPeriod {
  if (route?.serviceType === 'Night') return 'night';
  return isPeakHour(gameState.hour ?? 8, gameState) ? 'peak' : 'offPeak';
}

/**
 * Returns normalized per-depot, per-spec fleet allocations for a route.
 * Falls back cleanly to legacy `OwnedVehicle.assignedRouteId` on pre-1.13.6 saves.
 */
export function getRouteAllocations(
  gameState: Pick<GameState, 'depots'>,
  route: Pick<TransitRoute, 'id' | 'serviceType' | 'fleetAllocations'>
): RouteFleetAllocation[] {
  if (Array.isArray(route.fleetAllocations)) {
    return route.fleetAllocations
      .map((a) => ({
        depotId: a.depotId,
        specId: a.specId,
        peak: Math.max(0, Math.floor(a.peak || 0)),
        offPeak: Math.max(0, Math.floor(a.offPeak || 0)),
        night: Math.max(0, Math.floor(a.night || 0)),
      }))
      .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0);
  }

  // Legacy fallback: derive from OwnedVehicle.assignedRouteId
  const map = new Map<string, RouteFleetAllocation>();
  const isNight = route.serviceType === 'Night';
  for (const depot of gameState.depots || []) {
    for (const v of depot.vehicles || []) {
      if (v.assignedRouteId !== route.id) continue;
      const k = `${depot.id}::${v.specId}`;
      let entry = map.get(k);
      if (!entry) {
        entry = {
          depotId: depot.id,
          specId: v.specId,
          peak: 0,
          offPeak: 0,
          night: 0,
        };
        map.set(k, entry);
      }
      if (isNight) {
        entry.night += 1;
      } else {
        entry.peak += 1;
        entry.offPeak += 1;
      }
    }
  }
  return Array.from(map.values());
}

export function getRouteAllocationQty(
  gameState: Pick<GameState, 'depots'>,
  route: Pick<TransitRoute, 'id' | 'serviceType' | 'fleetAllocations'>,
  depotId: string,
  specId: string,
  period: FleetPeriod
): number {
  const allocs = getRouteAllocations(gameState, route);
  const found = allocs.find((a) => a.depotId === depotId && a.specId === specId);
  if (!found) return 0;
  return found[period] || 0;
}

export function getRoutePeriodFleetCount(
  gameState: Pick<GameState, 'depots' | 'hour' | 'amPeakStartHour' | 'amPeakEndHour' | 'pmPeakStartHour' | 'pmPeakEndHour'>,
  route: Pick<TransitRoute, 'id' | 'serviceType' | 'fleetAllocations'>,
  period?: FleetPeriod
): number {
  const resolvedPeriod = period ?? getActiveFleetPeriodForRoute(gameState, route);
  const allocs = getRouteAllocations(gameState, route);
  return allocs.reduce((sum, a) => sum + (a[resolvedPeriod] || 0), 0);
}

export function hasRouteAnyFleetAllocation(
  gameState: Pick<GameState, 'depots'>,
  route: Pick<TransitRoute, 'id' | 'serviceType' | 'fleetAllocations'>
): boolean {
  const allocs = getRouteAllocations(gameState, route);
  return allocs.some((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0);
}

export function getRouteModelTotalAcrossDepots(
  gameState: Pick<GameState, 'depots'>,
  route: Pick<TransitRoute, 'id' | 'serviceType' | 'fleetAllocations'>,
  specId: string,
  period: FleetPeriod
): number {
  const allocs = getRouteAllocations(gameState, route);
  return allocs
    .filter((a) => a.specId === specId)
    .reduce((sum, a) => sum + (a[period] || 0), 0);
}

export function getDepotModelAvailability(
  gameState: Pick<GameState, 'depots' | 'routes'>,
  depotId: string,
  specId: string
): DepotModelAvailability {
  const depot = (gameState.depots || []).find((d) => d.id === depotId);
  const matchingVehicles = (depot?.vehicles || []).filter((v) => v.specId === specId);
  const owned = matchingVehicles.length;
  const servicing = matchingVehicles.filter((v) => v.status === 'servicing').length;

  let peakUsed = 0;
  let offPeakUsed = 0;
  let nightUsed = 0;

  for (const rt of gameState.routes || []) {
    const allocs = getRouteAllocations(gameState, rt);
    for (const a of allocs) {
      if (a.depotId === depotId && a.specId === specId) {
        peakUsed += a.peak;
        offPeakUsed += a.offPeak;
        nightUsed += a.night;
      }
    }
  }

  const maxCommitted = Math.max(peakUsed, offPeakUsed, nightUsed);
  return {
    depotId,
    specId,
    owned,
    servicing,
    peakUsed,
    offPeakUsed,
    nightUsed,
    peakAvail: Math.max(0, owned - peakUsed),
    offPeakAvail: Math.max(0, owned - offPeakUsed),
    nightAvail: Math.max(0, owned - nightUsed),
    maxCommitted,
    sellable: Math.max(0, owned - maxCommitted),
  };
}

export function getAssignedVehiclesForRoute(
  gameState: Pick<GameState, 'depots' | 'routes' | 'hour' | 'amPeakStartHour' | 'amPeakEndHour' | 'pmPeakStartHour' | 'pmPeakEndHour'>,
  routeId: string,
  fallbackSpecId = 'lfs40',
  period?: FleetPeriod
): AssignedRouteVehicle[] {
  const route = (gameState.routes || []).find((r) => r.id === routeId);
  if (!route) {
    const result: AssignedRouteVehicle[] = [];
    for (const depot of gameState.depots || []) {
      for (const vehicle of depot.vehicles || []) {
        if (vehicle.assignedRouteId === routeId) {
          const spec =
            VEHICLE_SPECS[vehicle.specId] ||
            VEHICLE_SPECS[fallbackSpecId] ||
            VEHICLE_SPECS.lfs40;
          result.push({ depot, vehicle, spec });
        }
      }
    }
    return result;
  }

  const resolvedPeriod = period ?? getActiveFleetPeriodForRoute(gameState, route);
  const allocs = getRouteAllocations(gameState, route);
  const result: AssignedRouteVehicle[] = [];
  const usedVehicleIds = new Set<string>();

  for (const alloc of allocs) {
    const qty = alloc[resolvedPeriod] || 0;
    if (qty <= 0) continue;
    const depot = (gameState.depots || []).find((d) => d.id === alloc.depotId);
    if (!depot) continue;
    const spec =
      VEHICLE_SPECS[alloc.specId] || VEHICLE_SPECS[fallbackSpecId] || VEHICLE_SPECS.lfs40;
    const matching = depot.vehicles.filter(
      (v) => v.specId === alloc.specId && !usedVehicleIds.has(v.id)
    );
    const take = Math.min(qty, matching.length);
    for (let i = 0; i < take; i++) {
      usedVehicleIds.add(matching[i].id);
      result.push({ depot, vehicle: matching[i], spec });
    }
    // Safety fallback if depot counts somehow lagged behind
    for (let i = take; i < qty; i++) {
      result.push({
        depot,
        vehicle: {
          id: `${depot.id}_${alloc.specId}_virtual_${i}`,
          specId: alloc.specId,
          status: 'in_service',
          servicingHoursLeft: 0,
          assignedRouteId: routeId,
        },
        spec,
      });
    }
  }
  return result;
}

export function getAssignedMixBreakdown(
  gameState: Pick<GameState, 'depots' | 'routes' | 'hour' | 'amPeakStartHour' | 'amPeakEndHour' | 'pmPeakStartHour' | 'pmPeakEndHour'>,
  routeId: string,
  fallbackSpecId = 'lfs40',
  period?: FleetPeriod
): FleetMixGroup[] {
  const assigned = getAssignedVehiclesForRoute(gameState, routeId, fallbackSpecId, period);
  const bySpec = new Map<
    string,
    {
      spec: VehicleSpec;
      count: number;
      depotCounts: Map<string, { depotId: string; depotName: string; count: number }>;
    }
  >();

  for (const item of assigned) {
    let grp = bySpec.get(item.spec.id);
    if (!grp) {
      grp = { spec: item.spec, count: 0, depotCounts: new Map() };
      bySpec.set(item.spec.id, grp);
    }
    grp.count += 1;
    const prevDep = grp.depotCounts.get(item.depot.id);
    if (prevDep) {
      prevDep.count += 1;
    } else {
      grp.depotCounts.set(item.depot.id, {
        depotId: item.depot.id,
        depotName: item.depot.name,
        count: 1,
      });
    }
  }

  return Array.from(bySpec.values())
    .sort((a, b) => b.count - a.count || a.spec.name.localeCompare(b.spec.name))
    .map((g) => ({
      spec: g.spec,
      count: g.count,
      depots: Array.from(g.depotCounts.values()),
    }));
}

export function getEffectiveRouteFleetProfile(
  gameState: Pick<GameState, 'depots' | 'routes' | 'hour' | 'amPeakStartHour' | 'amPeakEndHour' | 'pmPeakStartHour' | 'pmPeakEndHour'>,
  route: Pick<TransitRoute, 'id' | 'vehSpecId' | 'serviceType' | 'fleetAllocations'>,
  period?: FleetPeriod
): EffectiveRouteFleetProfile {
  const fallbackSpec = VEHICLE_SPECS[route.vehSpecId] || VEHICLE_SPECS.lfs40;
  const resolvedPeriod = period ?? getActiveFleetPeriodForRoute(gameState, route);
  const allocs = getRouteAllocations(gameState, route);

  const buildFromEntries = (entries: { spec: VehicleSpec; qty: number }[]): EffectiveRouteFleetProfile => {
    const totalCount = entries.reduce((s, e) => s + e.qty, 0);
    if (totalCount <= 0) {
      return {
        count: 0,
        distinctModelCount: 0,
        avgCap: fallbackSpec.cap,
        avgSlots: fallbackSpec.slots,
        avgMaxSpeed: fallbackSpec.maxSpeed,
        avgAccel: fallbackSpec.accel,
        avgDoorTime: fallbackSpec.doorTime,
        avgPaxTime: fallbackSpec.paxTime,
        avgOpCostPer100Km: fallbackSpec.opCostPer100Km,
        primarySpec: fallbackSpec,
      };
    }

    let capSum = 0;
    let slotsSum = 0;
    let speedSum = 0;
    let accelSum = 0;
    let doorSum = 0;
    let paxSum = 0;
    let costSum = 0;
    const counts = new Map<string, number>();

    for (const { spec, qty } of entries) {
      capSum += spec.cap * qty;
      slotsSum += spec.slots * qty;
      speedSum += spec.maxSpeed * qty;
      accelSum += spec.accel * qty;
      doorSum += spec.doorTime * qty;
      paxSum += spec.paxTime * qty;
      costSum += spec.opCostPer100Km * qty;
      counts.set(spec.id, (counts.get(spec.id) || 0) + qty);
    }

    let primarySpec = fallbackSpec;
    let bestCount = -1;
    for (const [specId, c] of counts.entries()) {
      if (c > bestCount) {
        bestCount = c;
        primarySpec = VEHICLE_SPECS[specId] || fallbackSpec;
      }
    }

    return {
      count: totalCount,
      distinctModelCount: counts.size,
      avgCap: capSum / totalCount,
      avgSlots: slotsSum / totalCount,
      avgMaxSpeed: speedSum / totalCount,
      avgAccel: accelSum / totalCount,
      avgDoorTime: doorSum / totalCount,
      avgPaxTime: paxSum / totalCount,
      avgOpCostPer100Km: costSum / totalCount,
      primarySpec,
    };
  };

  const activeEntries = allocs
    .filter((a) => (a[resolvedPeriod] || 0) > 0)
    .map((a) => ({
      spec: VEHICLE_SPECS[a.specId] || fallbackSpec,
      qty: a[resolvedPeriod] || 0,
    }));

  if (activeEntries.length > 0) {
    return buildFromEntries(activeEntries);
  }

  // If this period has 0 vehicles, check another period on the same route for realistic speed/dwell estimates
  // while keeping `count: 0`.
  const referenceEntries = allocs
    .map((a) => ({
      spec: VEHICLE_SPECS[a.specId] || fallbackSpec,
      qty: Math.max(a.peak || 0, a.offPeak || 0, a.night || 0),
    }))
    .filter((e) => e.qty > 0);

  if (referenceEntries.length > 0) {
    const refProfile = buildFromEntries(referenceEntries);
    return {
      ...refProfile,
      count: 0,
      distinctModelCount: 0,
    };
  }

  return buildFromEntries([]);
}

/**
 * Synchronizes `OwnedVehicle.status` and `OwnedVehicle.assignedRouteId` across all depots
 * so they reflect the current simulation time-of-day deployments without mutating prior objects.
 */
export function buildSyncedDepotsForSimTime(gameState: GameState): Depot[] {
  const routes = gameState.routes || [];
  const depots = gameState.depots || [];

  // Map: depotId -> specId -> queue of active routeIds currently operating vehicles from this pool
  const activeQueueByDepotSpec = new Map<string, string[]>();

  for (const rt of routes) {
    if (!isRouteActiveAtSimTime(rt, gameState)) continue;
    const period = getActiveFleetPeriodForRoute(gameState, rt);
    const allocs = getRouteAllocations(gameState, rt);
    for (const alloc of allocs) {
      const qty = alloc[period] || 0;
      if (qty <= 0) continue;
      const key = `${alloc.depotId}::${alloc.specId}`;
      let list = activeQueueByDepotSpec.get(key);
      if (!list) {
        list = [];
        activeQueueByDepotSpec.set(key, list);
      }
      for (let i = 0; i < qty; i++) {
        list.push(rt.id);
      }
    }
  }

  return depots.map((depot) => {
    const cursorBySpec = new Map<string, number>();
    const nextVehicles = (depot.vehicles || []).map((v) => {
      if (v.status === 'servicing' && v.servicingHoursLeft > 0) {
        return { ...v, assignedRouteId: null };
      }
      const key = `${depot.id}::${v.specId}`;
      const queue = activeQueueByDepotSpec.get(key);
      const cursor = cursorBySpec.get(v.specId) || 0;
      if (queue && cursor < queue.length) {
        cursorBySpec.set(v.specId, cursor + 1);
        const routeId = queue[cursor];
        if (v.status === 'in_service' && v.assignedRouteId === routeId) return v;
        return {
          ...v,
          status: 'in_service' as const,
          servicingHoursLeft: 0,
          assignedRouteId: routeId,
        };
      }
      if (v.status === 'ready' && v.assignedRouteId === null) return v;
      return {
        ...v,
        status: 'ready' as const,
        servicingHoursLeft: 0,
        assignedRouteId: null,
      };
    });
    return { ...depot, vehicles: nextVehicles };
  });
}

export function routeServesCentreIsland(
  st: Pick<GameState, 'safetyIslands'>,
  path: TileCoord[]
): boolean {
  const centreCoords = new Set(
    (st.safetyIslands || [])
      .filter((si) => si.islandType === 'centre_island')
      .map((si) => `${si.x},${si.y}`)
  );
  if (centreCoords.size === 0) return false;
  return path.some((pt) => (pt.tier ?? 0) === 0 && centreCoords.has(`${pt.x},${pt.y}`));
}

export function checkVehicleCompatibilityForRoute(
  st: Pick<GameState, 'safetyIslands' | 'roadTierArr' | 'tracks'>,
  rt: Pick<TransitRoute, 'mode' | 'path'>,
  specId: string
): { compatible: boolean; reason?: string } {
  const vSpec = VEHICLE_SPECS[specId];
  if (!vSpec) {
    return { compatible: false, reason: 'Unknown vehicle model.' };
  }
  if (vSpec.mode !== rt.mode) {
    return {
      compatible: false,
      reason: `${vSpec.name} is a ${vSpec.mode.toUpperCase()} model and cannot run on ${rt.mode.toUpperCase()} routes.`,
    };
  }

  if (vSpec.doorSides !== 'both' && routeServesCentreIsland(st, rt.path)) {
    return {
      compatible: false,
      reason: `${vSpec.name} only has right-side doors and cannot board Centre Island LRT stops.`,
    };
  }

  if (vSpec.gradeSeparatedOnly && rt.mode !== 'bus') {
    const touchesSurfaceRoadOrMixed = rt.path.some((pt) => {
      const ptTier = pt.tier ?? 0;
      if (ptTier !== 0) return false;
      const onRoad = inBounds(pt.x, pt.y) && st.roadTierArr[idxOf(pt.x, pt.y)] > 0;
      const onMixedTrack = st.tracks.some(
        (tr) => tr.x === pt.x && tr.y === pt.y && tr.tier === 0 && tr.id === 'track_sc_mixed'
      );
      return onRoad || onMixedTrack;
    });
    if (touchesSurfaceRoadOrMixed) {
      return {
        compatible: false,
        reason: `${vSpec.name} (ICTS) requires grade-separated / closed-ROW tracks (no surface streets or mixed-traffic track).`,
      };
    }
  }

  if (rt.mode !== 'bus' && vSpec.minCurveRadiusM) {
    let tightestCurve: number | null = null;
    for (const pt of rt.path) {
      const ptTier = pt.tier ?? 0;
      const tr =
        st.tracks.find((t) => t.x === pt.x && t.y === pt.y && t.tier === ptTier) ||
        st.tracks.find((t) => t.x === pt.x && t.y === pt.y);
      if (tr?.curveRadiusM && (tightestCurve === null || tr.curveRadiusM < tightestCurve)) {
        tightestCurve = tr.curveRadiusM;
      }
    }
    if (tightestCurve !== null && tightestCurve + 0.5 < vSpec.minCurveRadiusM) {
      return {
        compatible: false,
        reason: `${vSpec.name} requires ≥${vSpec.minCurveRadiusM}m curve radius (route tightest curve is ${Math.round(
          tightestCurve
        )}m).`,
      };
    }
  }

  return { compatible: true };
}
