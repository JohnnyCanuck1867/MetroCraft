import {
  DEPOT_SPECS,
  Depot,
  GameState,
  GRID_H,
  GRID_W,
  KM_PER_TILE,
  RETAIL_CLOSE_STREAK_DAYS,
  RETAIL_DAILY_RENT_M,
  RETAIL_OPEN_STREAK_DAYS,
  RETAIL_PAX_THRESHOLDS,
  ROAD_TIERS,
  TOTAL_TILES,
  TransitRoute,
  VEHICLE_SPECS,
  WALK_CATCHMENT_TILES,
  WASHROOM_DAILY_CLEANING_M,
  getRetailThreshold,
  isInfraOperational,
  isSurfaceRoadTier,
} from '../types/game';
import { BFS_DIRS } from './city/genHelpers';
import { computeCityPopulation, idxOf, inBounds } from './cityGenerator';
import {
  getNetTimedReputationDelta,
  getRedevelopmentDemandMultiplier,
  isTileInPhase1Rsz,
  tickDailyRedevelopments,
} from './redevelopment';
import {
  buildSyncedDepotsForSimTime,
  getActiveFleetPeriodForRoute,
  getAssignedVehiclesForRoute,
  getEffectiveRouteFleetProfile,
  getRoutePeriodFleetCount,
  hasRouteAnyFleetAllocation,
} from './fleetMix';
import { getRouteDirectionAt } from './pathfinding';
import { tickActiveProjects } from './projects';
import { computeRouteServiceHeadwayMin } from './routeMetrics';
import {
  getActiveHeadwayForRoute,
  getDayType,
  isAgencyOvernightWindow,
  isHourInWrappedWindow,
  isRouteActiveAtSimTime,
} from './schedule';
import { getStationsCoveringTile } from './stations';
import { computeTrafficSpeedMultiplier, getTransitModeShiftRelief } from './traffic';
import {
  computeBusTerminalStats,
  computeStationCrowding,
  getBusTerminalAtTile,
  TERMINAL_AUX_MAINT_DAILY,
  TERMINAL_BAY_MAINT_DAILY,
} from './terminals';

export function getTimePeriodInfo(
  hour: number,
  gameState?: GameState
): {
  key: string;
  label: string;
  demandMult: number;
} {
  const dayStart = gameState?.serviceDayStartHour ?? 5.5;
  const dayEnd = gameState?.serviceDayEndHour ?? 1.5;
  const amStart = gameState?.amPeakStartHour ?? 7.0;
  const amEnd = gameState?.amPeakEndHour ?? 9.5;
  const pmStart = gameState?.pmPeakStartHour ?? 15.5;
  const pmEnd = gameState?.pmPeakEndHour ?? 18.5;
  const dayType = gameState ? getDayType(gameState.day) : 'weekday';

  const dayFactor =
    dayType === 'sunday' ? 0.72 : dayType === 'saturday' ? 0.88 : 1.0;

  if (gameState ? isAgencyOvernightWindow(hour, gameState) : !isHourInWrappedWindow(hour, dayStart, dayEnd)) {
    return {
      key: 'night',
      label: 'OVERNIGHT SERVICE',
      demandMult: +(0.24 * (dayType === 'sunday' ? 0.85 : 1.0)).toFixed(3),
    };
  }
  if (isHourInWrappedWindow(hour, amStart, amEnd)) {
    const peakAdj = dayType === 'weekday' ? 1.45 : dayType === 'saturday' ? 0.92 : 0.68;
    return { key: 'am', label: 'MORNING RUSH', demandMult: peakAdj };
  }
  if (isHourInWrappedWindow(hour, pmStart, pmEnd)) {
    const peakAdj = dayType === 'weekday' ? 1.5 : dayType === 'saturday' ? 0.98 : 0.74;
    return { key: 'pm', label: 'EVENING PEAK', demandMult: peakAdj };
  }
  if (isHourInWrappedWindow(hour, dayStart, amStart)) {
    return { key: 'early', label: 'EARLY MORNING', demandMult: +(0.72 * dayFactor).toFixed(3) };
  }
  if (isHourInWrappedWindow(hour, amEnd, pmStart)) {
    const midMult = dayType === 'saturday' ? 1.04 : dayType === 'sunday' ? 0.82 : 0.85;
    return { key: 'mid', label: 'MIDDAY SERVICE', demandMult: midMult };
  }
  return { key: 'eve', label: 'EVENING SERVICE', demandMult: +(0.65 * dayFactor).toFixed(3) };
}

export function isRouteActiveInWindow(route: TransitRoute, isNightWindow: boolean): boolean {
  const isNightRoute = route.serviceType === 'Night';
  return isNightWindow ? isNightRoute : !isNightRoute;
}

export function recordLedgerEntry(
  gameState: GameState,
  category: 'infra' | 'vehicles' | 'maintenance' | 'staffing' | 'fares' | 'bonus',
  label: string,
  amountMillions: number
): void {
  if (Math.abs(amountMillions) < 0.00001) return;
  gameState.ledgerEntries.push({
    day: gameState.day,
    category,
    label,
    amount: +amountMillions.toFixed(5),
  });
  if (gameState.ledgerEntries.length > 2500) {
    gameState.ledgerEntries = gameState.ledgerEntries.slice(-2000);
  }
}

export function getDivisionStats(depot: Depot) {
  const spec = DEPOT_SPECS[depot.specId];
  let usedSlots = 0;
  let readyCount = 0;
  let inServiceCount = 0;
  let servicingCount = 0;

  for (const v of depot.vehicles) {
    const vSpec = VEHICLE_SPECS[v.specId];
    usedSlots += vSpec ? vSpec.slots : 1;
    if (v.status === 'ready') readyCount++;
    else if (v.status === 'in_service') inServiceCount++;
    else if (v.status === 'servicing') servicingCount++;
  }

  return {
    spec,
    maxSlots: spec.cap,
    usedSlots: +usedSlots.toFixed(2),
    freeSlots: +(spec.cap - usedSlots).toFixed(2),
    totalVehicles: depot.vehicles.length,
    readyCount,
    inServiceCount,
    servicingCount,
  };
}

function getActiveRouteSignature(gameState: GameState): string {
  return gameState.routes
    .filter((r) => isInfraOperational(r) && r.path && r.path.length >= 2 && isRouteActiveAtSimTime(r, gameState))
    .map(
      (r) =>
        `${r.id}:${getActiveFleetPeriodForRoute(gameState, r)}:${getRoutePeriodFleetCount(gameState, r)}`
    )
    .join(',');
}

export function rebuildLiveVehicles(gameState: GameState): void {
  gameState.depots = buildSyncedDepotsForSimTime(gameState);
  gameState.activeVehicles = [];

  for (const route of gameState.routes) {
    if (!isInfraOperational(route) || !route.path || route.path.length < 2) continue;
    if (!isRouteActiveAtSimTime(route, gameState)) continue;

    const rawAssigned = getAssignedVehiclesForRoute(gameState, route.id, route.vehSpecId);
    if (rawAssigned.length === 0) continue;

    // Round-robin interleave by specId so mixed vehicle types alternate evenly along the route
    const bySpec = new Map<string, typeof rawAssigned>();
    for (const item of rawAssigned) {
      const list = bySpec.get(item.spec.id);
      if (list) list.push(item);
      else bySpec.set(item.spec.id, [item]);
    }
    const groups = Array.from(bySpec.values());
    const interleaved: typeof rawAssigned = [];
    let added = true;
    let round = 0;
    while (added) {
      added = false;
      for (const g of groups) {
        if (round < g.length) {
          interleaved.push(g[round]);
          added = true;
        }
      }
      round++;
    }

    const activeCount = Math.min(interleaved.length, 28);
    const first = route.path[0];
    const last = route.path[route.path.length - 1];
    const isClosedCircuit =
      route.path.length >= 4 && Math.abs(first.x - last.x) + Math.abs(first.y - last.y) <= 1;

    for (let i = 0; i < activeCount; i++) {
      const sampleIdx =
        activeCount === interleaved.length
          ? i
          : Math.min(interleaved.length - 1, Math.floor((i * interleaved.length) / activeCount));
      const sampled = interleaved[sampleIdx];
      gameState.activeVehicles.push({
        routeId: route.id,
        specId: sampled?.vehicle.specId || route.vehSpecId,
        color: route.color,
        mode: route.mode,
        label: route.num + (route.branchLetter || ''),
        progress: (i / activeCount) * (route.path.length - 1),
        dir: isClosedCircuit ? 1 : i % 2 === 0 ? 1 : -1,
        dwellTimer: 0,
        loadPct: 0.25 + Math.random() * 0.55,
      });
    }
  }
}

function addRadialAccessibility(
  accArr: number[],
  zoneArr: number[],
  cx: number,
  cy: number,
  radiusTiles: number,
  peakStrength: number
): void {
  const rCeil = Math.ceil(radiusTiles);
  for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const i = idxOf(nx, ny);
      if (zoneArr[i] === 0) continue;
      const dist = Math.hypot(dx, dy);
      if (dist <= radiusTiles) {
        accArr[i] += Math.max(0, 1 - dist / (radiusTiles + 0.6)) * peakStrength;
      }
    }
  }
}

export function getStationWalkCatchmentTiles(
  gameState: GameState,
  st: GameState['stations'][number]
): number {
  const stationTileSet = new Set<string>([`${st.x},${st.y}`]);
  for (const p of st.platforms || []) {
    if (!isInfraOperational(p)) continue;
    for (const pt of p.tiles) {
      stationTileSet.add(`${pt.x},${pt.y}`);
    }
  }

  let hasSubway = false;
  let hasGradeSepLrt = st.tiers.some((t) => t !== 0);
  let hasNightRoute = false;

  for (const r of gameState.routes) {
    if (!isInfraOperational(r) || !r.path.length) continue;
    const touchesStation =
      r.path.some((pt) => stationTileSet.has(`${pt.x},${pt.y}`)) ||
      (r.stops || []).some(
        (stp) =>
          stationTileSet.has(`${stp.x},${stp.y}`) ||
          Math.abs(stp.x - st.x) + Math.abs(stp.y - st.y) <= 1
      );
    if (!touchesStation) continue;
    if (r.mode === 'subway') hasSubway = true;
    if (r.mode === 'lrt' && st.tiers.some((t) => t !== 0)) hasGradeSepLrt = true;
    if (r.serviceType === 'Night') hasNightRoute = true;
  }

  if (!hasSubway) {
    for (const tr of gameState.tracks) {
      if (!isInfraOperational(tr)) continue;
      if (tr.id.startsWith('track_sub') && stationTileSet.has(`${tr.x},${tr.y}`)) {
        hasSubway = true;
        break;
      }
    }
  }

  let walkR: number = WALK_CATCHMENT_TILES.daySurfaceRail;
  if (hasSubway) walkR = WALK_CATCHMENT_TILES.subway;
  else if (hasNightRoute) walkR = WALK_CATCHMENT_TILES.overnight;
  else if (hasGradeSepLrt) walkR = WALK_CATCHMENT_TILES.gradeSeparatedLrt;

  const hasNearbyPr = (gameState.parkRides || []).some(
    (pr) => isInfraOperational(pr) && Math.abs(pr.x - st.x) + Math.abs(pr.y - st.y) <= 1
  );
  const bikeBonus = hasNearbyPr ? 0 : st.bikeHubTile ? 2 : st.hasBikeRacks ? 1 : 0;
  return walkR + bikeBonus;
}

export function getRouteStopWalkCatchmentTiles(
  route: Pick<TransitRoute, 'mode' | 'serviceType'>,
  stopTier = 0
): number {
  if (route.serviceType === 'Night') return WALK_CATCHMENT_TILES.overnight;
  if (route.mode === 'bus') {
    return route.serviceType === 'Express'
      ? WALK_CATCHMENT_TILES.dayExpressBus
      : WALK_CATCHMENT_TILES.dayLocalBus;
  }
  if (route.mode === 'streetcar') return WALK_CATCHMENT_TILES.daySurfaceRail;
  if (route.mode === 'lrt') {
    return stopTier === 0
      ? WALK_CATCHMENT_TILES.daySurfaceRail
      : WALK_CATCHMENT_TILES.gradeSeparatedLrt;
  }
  return WALK_CATCHMENT_TILES.subway;
}

export function recomputeAccessibilityAndDemand(gameState: GameState): void {
  const dtX = Math.floor(GRID_W * 0.48);
  const dtY = Math.floor(GRID_H * 0.62);

  gameState.accArr.fill(0);

  // Regional rail stations (9-tile / ~765m walk shed)
  for (const rs of gameState.regionalStations) {
    addRadialAccessibility(
      gameState.accArr,
      gameState.zoneArr,
      rs.x,
      rs.y,
      WALK_CATCHMENT_TILES.regionalRail,
      19
    );
  }

  // Player stations (5t day surface rail, 7t grade-sep LRT/night, 9t subway)
  for (const st of gameState.stations) {
    if (!isInfraOperational(st)) continue;
    const platformCount = (st.platforms || []).filter((p) => isInfraOperational(p)).length;
    const walkR = getStationWalkCatchmentTiles(gameState, st);
    const peakStrength =
      walkR >= WALK_CATCHMENT_TILES.subway
        ? 64 + Math.min(4, platformCount) * 5
        : walkR >= WALK_CATCHMENT_TILES.gradeSeparatedLrt
        ? 50 + Math.min(4, platformCount) * 4
        : 34;
    addRadialAccessibility(gameState.accArr, gameState.zoneArr, st.x, st.y, walkR, peakStrength);
  }

  // Complete Surface Bus & Streetcar Terminals (5t standalone, 6t station-linked)
  for (const term of gameState.busTerminals || []) {
    if (!isInfraOperational(term) || term.incomplete || term.tiles.length === 0) continue;
    const termStats = computeBusTerminalStats(gameState, term);
    const cx = Math.round(term.tiles.reduce((s, t) => s + t.x, 0) / term.tiles.length);
    const cy = Math.round(term.tiles.reduce((s, t) => s + t.y, 0) / term.tiles.length);
    const hasLink = termStats.isIntermodalHub;
    const walkR = hasLink
      ? WALK_CATCHMENT_TILES.stationLinkedTerminal
      : WALK_CATCHMENT_TILES.terminal;
    const krBoost = (term.kissAndRideTiles?.length || 0) * 3.5;
    const peakStrength = (termStats.stationTileCount > 0 ? 28 : hasLink ? 24 : 17) + krBoost;
    addRadialAccessibility(gameState.accArr, gameState.zoneArr, cx, cy, walkR, peakStrength);
  }

  // Standalone Kiss-and-Ride Drop-off Squares (4t short-range feeder shed)
  for (const kr of gameState.kissRides || []) {
    if (!isInfraOperational(kr)) continue;
    addRadialAccessibility(
      gameState.accArr,
      gameState.zoneArr,
      kr.x,
      kr.y,
      WALK_CATCHMENT_TILES.kissAndRide,
      10
    );
  }

  // Park & Ride Lots (10t auto-feeder catchment)
  for (const pr of gameState.parkRides || []) {
    if (!isInfraOperational(pr)) continue;
    addRadialAccessibility(
      gameState.accArr,
      gameState.zoneArr,
      pr.x,
      pr.y,
      WALK_CATCHMENT_TILES.parkAndRide,
      14
    );
  }

  // Active routes anchored on actual stops/stations with mode- & service-specific walk sheds
  const routeEnvelope = new Map<number, number>();
  for (const route of gameState.routes) {
    if (!isInfraOperational(route) || !route.path || route.path.length < 2) continue;
    if (!hasRouteAnyFleetAllocation(gameState, route)) continue;

    const modeWeight =
      route.mode === 'subway'
        ? 22.0
        : route.mode === 'lrt'
        ? 16.5
        : route.mode === 'streetcar'
        ? 13.0
        : route.serviceType === 'Express'
        ? 11.5
        : route.serviceType === 'Night'
        ? 10.5
        : 9.5;
    const refPeriod =
      route.serviceType === 'Night'
        ? 'night'
        : getRoutePeriodFleetCount(gameState, route, 'peak') > 0
        ? 'peak'
        : 'offPeak';
    const serviceHw = computeRouteServiceHeadwayMin(gameState, route, refPeriod);
    const effectiveHw =
      serviceHw ??
      (route.serviceType === 'Night' ? route.nightHeadway ?? 30 : route.peakHeadway);
    const freqFactor = Math.min(2.0, 12 / Math.max(3, effectiveHw));
    const anchorPts =
      route.stops && route.stops.length > 0
        ? route.stops.map((s) => ({ x: s.x, y: s.y, tier: s.tier ?? 0 }))
        : [
            { x: route.path[0].x, y: route.path[0].y, tier: route.path[0].tier ?? 0 },
            {
              x: route.path[route.path.length - 1].x,
              y: route.path[route.path.length - 1].y,
              tier: route.path[route.path.length - 1].tier ?? 0,
            },
          ];

    routeEnvelope.clear();
    for (const stp of anchorPts) {
      const walkR = getRouteStopWalkCatchmentTiles(route, stp.tier ?? 0);
      const rCeil = Math.ceil(walkR);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          const nx = stp.x + dx;
          const ny = stp.y + dy;
          if (!inBounds(nx, ny)) continue;
          const i = idxOf(nx, ny);
          if (gameState.zoneArr[i] === 0) continue;
          const dist = Math.hypot(dx, dy);
          if (dist > walkR) continue;
          const contrib = Math.max(0, 1 - dist / (walkR + 0.5)) * modeWeight * freqFactor;
          const prev = routeEnvelope.get(i) ?? 0;
          if (contrib > prev) routeEnvelope.set(i, contrib);
        }
      }
    }

    for (const [ti, val] of routeEnvelope) {
      gameState.accArr[ti] += val;
    }
  }

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      const z = gameState.zoneArr[i];
      if (z === 0) continue;

      const distDt = Math.hypot(x - dtX, y - dtY);
      const dens = gameState.densityArr[i];
      let baseDemand = dens * 20;
      if (z === 1) baseDemand = 4;
      if (z === 3) baseDemand += 18;
      if (z === 6) baseDemand += 38;
      baseDemand *= getRedevelopmentDemandMultiplier(gameState, x, y);
      gameState.demandArr[i] = Math.min(100, Math.round(baseDemand));

      const accFactor = Math.min(0.65, gameState.accArr[i] / 120);
      const rTier = gameState.roadTierArr[i];
      const baseCong = distDt < 24 ? 0.45 : rTier >= 3 ? 0.26 : 0.12;
      gameState.congArr[i] = Math.max(0.05, +(baseCong * (1 - accFactor * 0.58)).toFixed(3));
    }
  }

  // Dedicated Port / Harbour zone receives POI ridership/demand bonuses while remaining buildable Industrial land
  if (gameState.portComplex?.tiles?.length) {
    for (const pt of gameState.portComplex.tiles) {
      if (!inBounds(pt.x, pt.y)) continue;
      const ti = idxOf(pt.x, pt.y);
      if (gameState.zoneArr[ti] === 0) continue;
      gameState.demandArr[ti] = Math.min(100, (gameState.demandArr[ti] || 0) + 32);
    }
    for (const at of gameState.portComplex.arterialTiles || []) {
      if (!inBounds(at.x, at.y)) continue;
      const ai = idxOf(at.x, at.y);
      if (gameState.zoneArr[ai] === 0) continue;
      gameState.demandArr[ai] = Math.min(100, (gameState.demandArr[ai] || 0) + 18);
    }
  }
}

function processDailyTODGrowth(gameState: GameState): void {
  // Enforce max 4-tile distance to a surface road for non-exempt parcels
  const distToRoad = new Uint8Array(TOTAL_TILES).fill(99);
  const roadQ: number[] = [];
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (isSurfaceRoadTier(gameState.roadTierArr[i])) {
      distToRoad[i] = 0;
      roadQ.push(i);
    }
  }
  let head = 0;
  while (head < roadQ.length) {
    const ci = roadQ[head++];
    const nd = distToRoad[ci] + 1;
    if (nd > 4) continue;
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    for (const [dx, dy] of BFS_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (nd >= distToRoad[ni]) continue;
      if (gameState.zoneArr[ni] === 0 || gameState.roadTierArr[ni] === 6) continue;
      if (gameState.roadTierArr[ni] === 5) {
        const g = gameState.roadGradeArr[ni];
        if (!((g === 1 && dy === 0) || (g === 2 && dx === 0))) continue;
      }
      distToRoad[ni] = nd;
      roadQ.push(ni);
    }
  }

  const exemptTiles = new Uint8Array(TOTAL_TILES);
  for (const t of gameState.airportComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const t of gameState.universityComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const t of gameState.portComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const sch of gameState.schools || []) {
    for (let dy = 0; dy < sch.rect.h; dy++) {
      for (let dx = 0; dx < sch.rect.w; dx++) {
        if (inBounds(sch.rect.x + dx, sch.rect.y + dy)) {
          exemptTiles[idxOf(sch.rect.x + dx, sch.rect.y + dy)] = 1;
        }
      }
    }
  }
  for (const poi of gameState.pois || []) {
    if (poi.rect) {
      for (let dy = 0; dy < poi.rect.h; dy++) {
        for (let dx = 0; dx < poi.rect.w; dx++) {
          if (inBounds(poi.rect.x + dx, poi.rect.y + dy)) {
            exemptTiles[idxOf(poi.rect.x + dx, poi.rect.y + dy)] = 1;
          }
        }
      }
    } else if (inBounds(poi.x, poi.y)) {
      exemptTiles[idxOf(poi.x, poi.y)] = 1;
    }
  }

  for (let i = 0; i < TOTAL_TILES; i++) {
    const z = gameState.zoneArr[i];
    if (z === 0 || z === 5 || gameState.roadTierArr[i] > 0) continue;
    if (distToRoad[i] > 4 && !exemptTiles[i] && (gameState.regionalRowArr?.[i] ?? 0) === 0) {
      continue;
    }
    if (gameState.accArr[i] >= 26) {
      gameState.todArr[i] = (gameState.todArr[i] || 0) + 0.2;
      if (gameState.todArr[i] >= 1.0) {
        if (z === 1) {
          gameState.zoneArr[i] = i % 4 === 0 ? 3 : 2;
          gameState.densityArr[i] = 1;
        } else if (gameState.densityArr[i] < 3) {
          gameState.densityArr[i] += 1;
        }
        gameState.todArr[i] = 0;
      }
    }
  }
}

export function processDailyAmenitiesAndTenancy(gameState: GameState): void {
  const wcFee = gameState.washroomFee ?? 0;
  const permitFee = gameState.buskerPermitFee ?? 75;
  let totalWashrooms = 0;
  let totalWcPax = 0;
  let totalActiveRetail = 0;
  let totalActiveBuskingZones = 0;

  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    const dailyPax = Math.round(stn.dailyPaxToday || 0);
    stn.lastDailyPax = dailyPax;
    stn.dailyPaxToday = 0;

    if (!stn.buskerUnlocked) {
      if (dailyPax >= 1500) {
        stn.buskerEligibleDays = Math.min(30, (stn.buskerEligibleDays || 0) + 1);
        if (stn.buskerEligibleDays >= 30) {
          stn.buskerUnlocked = true;
          stn.buskerEnabled = stn.buskerEnabled ?? false;
        }
      } else {
        stn.buskerEligibleDays = 0;
      }
    }
    if (stn.buskerUnlocked && stn.buskerEnabled) {
      totalActiveBuskingZones += 1;
    }

    const opWcs = (stn.washrooms || []).filter((w) => isInfraOperational(w));
    if (opWcs.length > 0) {
      totalWashrooms += opWcs.length;
      totalWcPax += dailyPax;
    }

    const opSpaces = (stn.retailSpaces || []).filter((r) => isInfraOperational(r));
    if (opSpaces.length > 0) {
      // 1) Maintain active retail bays; 7 consecutive days below threshold closes 1 random store
      const activeSpaces = opSpaces.filter((r) => r.status === 'active');
      if (activeSpaces.length > 0) {
        const keepThresh = getRetailThreshold(activeSpaces.length - 1);
        if (dailyPax < keepThresh) {
          let triggerClose = false;
          for (const sp of activeSpaces) {
            sp.belowStreakDays = (sp.belowStreakDays || 0) + 1;
            sp.aboveStreakDays = 0;
            if (sp.belowStreakDays >= RETAIL_CLOSE_STREAK_DAYS) {
              triggerClose = true;
            }
          }
          if (triggerClose) {
            const victim =
              activeSpaces[Math.floor(Math.random() * activeSpaces.length)];
            victim.status = 'vacant';
            victim.belowStreakDays = 0;
            victim.aboveStreakDays = 0;
            for (const sp of activeSpaces) {
              if (sp.id !== victim.id) sp.belowStreakDays = 0;
            }
          }
        } else {
          for (const sp of activeSpaces) {
            sp.belowStreakDays = 0;
          }
        }
      }

      // 2) Open/reopen 1 vacant bay after 30 consecutive days meeting the next store threshold
      const updatedActiveCount = opSpaces.filter((r) => r.status === 'active').length;
      const vacantSpaces = opSpaces.filter((r) => r.status === 'vacant');
      if (vacantSpaces.length > 0) {
        const openThresh = getRetailThreshold(updatedActiveCount);
        if (dailyPax >= openThresh) {
          let openedOne = false;
          for (const sp of vacantSpaces) {
            sp.aboveStreakDays = (sp.aboveStreakDays || 0) + 1;
            sp.belowStreakDays = 0;
            if (!openedOne && sp.aboveStreakDays >= RETAIL_OPEN_STREAK_DAYS) {
              sp.status = 'active';
              sp.aboveStreakDays = 0;
              sp.belowStreakDays = 0;
              sp.openedDay = gameState.day;
              openedOne = true;
            }
          }
          if (openedOne) {
            for (const sp of vacantSpaces) {
              if (sp.status === 'vacant') sp.aboveStreakDays = 0;
            }
          }
        } else {
          for (const sp of vacantSpaces) {
            sp.aboveStreakDays = 0;
          }
        }
      }

      totalActiveRetail += opSpaces.filter((r) => r.status === 'active').length;
    }
  }

  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt) || bt.incomplete) continue;
    const dailyPax = Math.round(bt.dailyPaxToday || 0);
    bt.lastDailyPax = dailyPax;
    bt.dailyPaxToday = 0;

    if (bt.hasWashroom) {
      totalWashrooms += 1;
      totalWcPax += dailyPax;
    }

    if (bt.retailSpace && isInfraOperational(bt.retailSpace)) {
      const sp = bt.retailSpace;
      const thresh = RETAIL_PAX_THRESHOLDS[0]; // 2,000 pax/day for standalone terminal bay
      if (sp.status === 'active') {
        if (dailyPax < thresh) {
          sp.belowStreakDays = (sp.belowStreakDays || 0) + 1;
          sp.aboveStreakDays = 0;
          if (sp.belowStreakDays >= RETAIL_CLOSE_STREAK_DAYS) {
            sp.status = 'vacant';
            sp.belowStreakDays = 0;
          }
        } else {
          sp.belowStreakDays = 0;
        }
      } else {
        if (dailyPax >= thresh) {
          sp.aboveStreakDays = (sp.aboveStreakDays || 0) + 1;
          sp.belowStreakDays = 0;
          if (sp.aboveStreakDays >= RETAIL_OPEN_STREAK_DAYS) {
            sp.status = 'active';
            sp.aboveStreakDays = 0;
            sp.openedDay = gameState.day;
          }
        } else {
          sp.aboveStreakDays = 0;
        }
      }
      if (sp.status === 'active') totalActiveRetail += 1;
    }
  }

  if (totalWashrooms > 0) {
    const upkeepM = totalWashrooms * WASHROOM_DAILY_CLEANING_M;
    if (gameState.gameMode === 'budget') {
      gameState.treasury -= upkeepM;
    }
    recordLedgerEntry(
      gameState,
      'maintenance',
      `Public Washroom Upkeep (${totalWashrooms} WC)`,
      -upkeepM
    );

    if (wcFee > 0 && totalWcPax > 0) {
      // ~12% of passengers at WC-equipped stations/terminals use paid turnstile
      const feeRevM = (totalWcPax * 0.12 * wcFee) / 1_000_000;
      if (gameState.gameMode === 'budget') {
        gameState.treasury += feeRevM;
      }
      recordLedgerEntry(
        gameState,
        'bonus',
        `Washroom Turnstile Fees ($${wcFee.toFixed(2)})`,
        feeRevM
      );
    }
  }

  if (totalActiveRetail > 0) {
    const rentM = totalActiveRetail * RETAIL_DAILY_RENT_M;
    if (gameState.gameMode === 'budget') {
      gameState.treasury += rentM;
    }
    recordLedgerEntry(
      gameState,
      'bonus',
      `Commercial Retail Leases (${totalActiveRetail} active bay${totalActiveRetail === 1 ? '' : 's'})`,
      rentM
    );
  }

  if (totalActiveBuskingZones > 0 && permitFee > 0) {
    const dailyPermitRevM = (totalActiveBuskingZones * permitFee) / 30 / 1_000_000;
    if (gameState.gameMode === 'budget') {
      gameState.treasury += dailyPermitRevM;
    }
    recordLedgerEntry(
      gameState,
      'bonus',
      `Licensed Busking Permits (${totalActiveBuskingZones} zone${totalActiveBuskingZones === 1 ? '' : 's'} · $${permitFee}/mo)`,
      dailyPermitRevM
    );
  }
}

// Accumulator for distance-based $/100 km operating costs during the current hour
let pendingDistanceOpCostDollars = 0;
const routeOpCostAccumulator = new Map<string, number>();

export function computeWeightedSystemCrowdingIndex(gameState: GameState): number {
  let weightedSum = 0;
  let totalWeight = 0;
  let simpleSum = 0;
  let simpleCount = 0;

  for (const r of gameState.routes) {
    if (!isInfraOperational(r) || !r.path || r.path.length < 2) continue;
    if (!hasRouteAnyFleetAllocation(gameState, r) && (r.lastHourlyRiders || 0) <= 0) continue;
    const load = r.lastLoadFactor ?? 0;
    const lenKm = Math.max(KM_PER_TILE, (r.path.length - 1) * KM_PER_TILE);
    const pax = Math.max(0, r.lastHourlyRiders || 0);
    const weight = pax * lenKm;
    if (weight > 0) {
      weightedSum += load * weight;
      totalWeight += weight;
    }
    simpleSum += load;
    simpleCount += 1;
  }

  if (totalWeight > 0) {
    return Math.round(weightedSum / totalWeight);
  }
  return simpleCount > 0 ? Math.round(simpleSum / simpleCount) : 0;
}

function updateDailyReputation(gameState: GameState): void {
  let target = 48;

  // 1. Mode Share reward (up to +18)
  const modeSharePct = gameState.totalPotentialTrips
    ? (gameState.dailyRidership / Math.max(1, gameState.totalPotentialTrips)) * 100
    : 0;
  target += Math.min(18, modeSharePct * 0.65);

  // 2. Barrier-Free Bus Terminals & Intermodal Hubs
  let linkedTerminalBonus = 0;
  let standaloneTerminalBonus = 0;
  let terminalCongestionPenalty = 0;
  for (const term of gameState.busTerminals || []) {
    if (!isInfraOperational(term) || term.incomplete) continue;
    const stats = computeBusTerminalStats(gameState, term);
    if (stats.isIntermodalHub) {
      linkedTerminalBonus = Math.min(14, linkedTerminalBonus + 4);
    } else {
      standaloneTerminalBonus = Math.min(6, standaloneTerminalBonus + 2);
    }
    if (stats.slotRatio > 1.0 || stats.paxRatio > 1.0) {
      const excess = Math.max(stats.slotRatio - 1.0, stats.paxRatio - 1.0);
      terminalCongestionPenalty = Math.min(14, terminalCongestionPenalty + 2.5 + excess * 6);
    }
  }
  target += linkedTerminalBonus + standaloneTerminalBonus - terminalCongestionPenalty;

  // 3. Multi-Level Stations, Accessibility Islands, K&R / P&R & Overnight Coverage
  let stationCrowdPenalty = 0;
  let ugStationBonus = 0;
  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    if ((stn.platforms || []).filter((p) => isInfraOperational(p)).length > 0) {
      ugStationBonus = Math.min(8, ugStationBonus + 2);
    }
    const crowd = computeStationCrowding(gameState, stn);
    if (crowd.ratio > 1.0) {
      stationCrowdPenalty = Math.min(12, stationCrowdPenalty + 2 + (crowd.ratio - 1.0) * 5);
    }
  }
  target += ugStationBonus - stationCrowdPenalty;

  const activeIslands = gameState.safetyIslands.filter((i) => isInfraOperational(i)).length;
  target += Math.min(5, activeIslands * 0.8);

  const krCount =
    (gameState.kissRides || []).filter((k) => isInfraOperational(k)).length +
    (gameState.busTerminals || [])
      .filter((t) => isInfraOperational(t) && !t.incomplete)
      .reduce((s, t) => s + (t.kissAndRideTiles?.length || 0), 0);
  const prCount = gameState.parkRides.filter((p) => isInfraOperational(p)).length;
  target += Math.min(5, (krCount + prCount) * 0.7);

  const activeNightRoutes = gameState.routes.filter(
    (r) => isInfraOperational(r) && r.serviceType === 'Night' && (r.lastHourlyRiders || 0) > 0
  ).length;
  target += Math.min(6, activeNightRoutes * 2);

  // 4. Weighted System Crowding & High-Frequency Core Reward
  const crowdingIdx = computeWeightedSystemCrowdingIndex(gameState);
  gameState.systemCrowdingIndex = crowdingIdx;

  let crowdedRoutes = 0;
  let rapidCoreRoutes = 0;
  for (const r of gameState.routes) {
    if (!isInfraOperational(r) || !r.path.length) continue;
    if ((r.lastLoadFactor || 0) > 105) crowdedRoutes++;
    const refPeriod = r.serviceType === 'Night' ? 'night' : 'peak';
    const serviceHw = computeRouteServiceHeadwayMin(gameState, r, refPeriod);
    if (serviceHw !== null && serviceHw <= 12 && (r.lastHourlyRiders || 0) > 0) rapidCoreRoutes++;
  }
  target += Math.min(8, rapidCoreRoutes * 1.5);
  target -= Math.min(10, crowdedRoutes * 1.5);
  if (crowdingIdx > 95) {
    target -= Math.min(12, ((crowdingIdx - 95) / 10) * 3.5);
  }

  // 4b. Maintenance Spending (System Cleanliness & Upkeep)
  const maintPct = gameState.maintenanceSpendPct ?? 100;
  if (maintPct < 90) {
    target -= Math.min(12, (90 - maintPct) * 0.22);
  } else if (maintPct > 100) {
    target += Math.min(4.5, (maintPct - 100) * 0.09);
  }

  // 4c. Terminal Layover / Recovery Cushion (Schedule Reliability & Operator Comfort)
  const layoverMin = gameState.layoverMinutes ?? 6;
  if (layoverMin < 5) {
    target -= (5 - layoverMin) * 1.4;
  } else if (layoverMin >= 6) {
    target += Math.min(4.0, (layoverMin - 5) * 0.55);
  }

  // 5. Residential Depot Penalty (Noise & heavy-vehicle traffic in quiet neighborhoods)
  let resDepotPenalty = 0;
  for (const dep of gameState.depots) {
    if (!isInfraOperational(dep)) continue;
    let touchesRes = false;
    for (let dy = 0; dy < (dep.h || 2) && !touchesRes; dy++) {
      for (let dx = 0; dx < (dep.w || 2); dx++) {
        const nx = dep.x + dx;
        const ny = dep.y + dy;
        if (inBounds(nx, ny) && gameState.zoneArr[idxOf(nx, ny)] === 2) {
          touchesRes = true;
          break;
        }
      }
    }
    if (touchesRes) resDepotPenalty += 2.5;
  }
  target -= Math.min(10, resDepotPenalty);

  // 6. Unserviced MajorCivic Landmarks penalty (Hospitals / University / Airport)
  const majorLandmarks = gameState.pois.filter(
    (p) => p.type === 'hospital' || p.type === 'university' || p.type === 'airport'
  );
  let unservedMajors = 0;
  for (const lm of majorLandmarks) {
    const served = gameState.routes.some(
      (r) =>
        isInfraOperational(r) &&
        r.path.some((pt) => Math.abs(pt.x - lm.x) + Math.abs(pt.y - lm.y) <= 4)
    );
    if (!served) unservedMajors++;
  }
  target -= Math.min(6, unservedMajors * 1.5);

  // 7. Public Washroom Policy Goodwill / Fee Impact
  const wcCount =
    gameState.stations.reduce(
      (s, stn) =>
        s +
        (isInfraOperational(stn)
          ? (stn.washrooms || []).filter((w) => isInfraOperational(w)).length
          : 0),
      0
    ) +
    (gameState.busTerminals || []).filter(
      (bt) => isInfraOperational(bt) && !bt.incomplete && bt.hasWashroom
    ).length;
  if (wcCount > 0) {
    const wcFee = Math.max(0, gameState.washroomFee ?? 0);
    if (wcFee <= 0.01) {
      target += Math.min(4.0, wcCount * 0.65);
    } else {
      target -= Math.min(10.0, wcFee * (2.0 + wcCount * 0.9));
    }
  }

  // 8. Licensed Busking Zones (balanced permit fee optimizes civic goodwill)
  const buskingCount = gameState.stations.filter(
    (s) => isInfraOperational(s) && s.buskerUnlocked && s.buskerEnabled
  ).length;
  if (buskingCount > 0) {
    const permitFee = gameState.buskerPermitFee ?? 75;
    if (permitFee === 0) {
      target += Math.min(1.5, buskingCount * 0.15);
    } else if (permitFee <= 75) {
      target += Math.min(4.5, buskingCount * 0.75);
    } else {
      target += Math.min(2.5, buskingCount * 0.4);
    }
  }

  // 9. Timed Political / Construction Reputation Modifiers (+/- 5.0% decaying over 9-12 mos)
  target += getNetTimedReputationDelta(gameState);

  const clampedTarget = Math.max(8, Math.min(99, target));
  const delta = Math.max(-1.0, Math.min(1.0, clampedTarget - gameState.reputation));
  gameState.reputation = Math.max(5, Math.min(99, +(gameState.reputation + delta).toFixed(1)));
}

export function stepSimulationTick(gameState: GameState, dtHours: number): string[] {
  const prevHour = gameState.hour;
  const prevActiveSig = getActiveRouteSignature(gameState);
  gameState.hour += dtHours;

  const projectTick = tickActiveProjects(gameState, dtHours);
  const completedNotifications = projectTick.messages;

  for (const depot of gameState.depots) {
    for (const v of depot.vehicles) {
      if (v.status === 'servicing') {
        v.servicingHoursLeft -= dtHours;
        if (v.servicingHoursLeft <= 0) {
          v.servicingHoursLeft = 0;
          v.status = 'ready';
        }
      }
    }
  }

  const period = getTimePeriodInfo(gameState.hour, gameState);
  const paymentMethods = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const dwellPaymentMult = paymentMethods.tapCard
    ? 0.92
    : paymentMethods.smartcard
    ? 0.98
    : 1.12;

  const simDayType = getDayType(gameState.day);
  const transitRelief = getTransitModeShiftRelief(gameState);

  for (let idx = 0; idx < gameState.activeVehicles.length; idx++) {
    const veh = gameState.activeVehicles[idx];
    const route = gameState.routes.find((r) => r.id === veh.routeId);
    if (!route || route.path.length < 2) continue;

    if (veh.dwellTimer > 0) {
      veh.dwellTimer -= dtHours * 3600;
      continue;
    }

    const firstPt = route.path[0];
    const lastPt = route.path[route.path.length - 1];
    const maxProg = route.path.length - 1;
    const isClosedCircuit =
      route.path.length >= 4 && Math.abs(firstPt.x - lastPt.x) + Math.abs(firstPt.y - lastPt.y) <= 1;

    // Normalize any legacy backward vehicle on a closed loop back to forward circulation
    if (isClosedCircuit && veh.dir !== 1) {
      veh.dir = 1;
    }

    const currIdx = Math.max(0, Math.min(maxProg, Math.floor(veh.progress)));
    const pt = route.path[currIdx];
    const stepNextIdx = Math.max(0, Math.min(maxProg, currIdx + veh.dir));
    const stepAltIdx = stepNextIdx === currIdx ? Math.max(0, Math.min(maxProg, currIdx - veh.dir)) : stepNextIdx;
    const stepRefPt = route.path[stepAltIdx];
    const stepDx = stepRefPt ? stepRefPt.x - pt.x : 0;
    const stepDy = stepRefPt ? stepRefPt.y - pt.y : 0;

    const ti = idxOf(pt.x, pt.y);
    const spec = VEHICLE_SPECS[veh.specId || route.vehSpecId] || VEHICLE_SPECS.lfs40;
    const rTier = gameState.roadTierArr[ti];

    const ptTier = pt.tier ?? 0;
    const currTrack =
      route.mode !== 'bus'
        ? gameState.tracks.find(
            (t) => isInfraOperational(t) && t.x === pt.x && t.y === pt.y && t.tier === ptTier
          ) ||
          gameState.tracks.find((t) => isInfraOperational(t) && t.x === pt.x && t.y === pt.y)
        : undefined;
    const trackCount = currTrack?.trackCount ?? 2;

    let kmh = spec.maxSpeed;
    const rawInsideTerm =
      route.mode === 'bus' ? getBusTerminalAtTile(gameState, pt.x, pt.y) : null;
    const insideTerm = rawInsideTerm && isInfraOperational(rawInsideTerm) ? rawInsideTerm : null;
    if (route.mode === 'bus') {
      if (insideTerm) {
        const termCap = insideTerm.speedLimitKmh ?? gameState.busTerminalSpeedLimit ?? 15;
        kmh = Math.min(kmh, termCap);
      } else {
        const trafficMult = computeTrafficSpeedMultiplier(
          gameState,
          pt.x,
          pt.y,
          'bus',
          undefined,
          gameState.hour,
          simDayType,
          stepDx,
          stepDy,
          transitRelief
        );
        kmh = Math.min(kmh, (ROAD_TIERS[rTier]?.speed || 45) * trafficMult);
      }
    } else if (currTrack) {
      kmh = Math.min(kmh, currTrack.speed);
      if (currTrack.curveSpeedLimit) {
        kmh = Math.min(kmh, currTrack.curveSpeedLimit);
      }
      if (currTrack.tier === 0 && route.mode !== 'subway') {
        const trafficMult = computeTrafficSpeedMultiplier(
          gameState,
          pt.x,
          pt.y,
          route.mode,
          currTrack,
          gameState.hour,
          simDayType,
          stepDx,
          stepDy,
          transitRelief
        );
        if (currTrack.id === 'track_sc_mixed') {
          kmh = Math.min(kmh, (ROAD_TIERS[rTier]?.speed || 50) * trafficMult);
        } else if (!currTrack.corridorId) {
          kmh *= trafficMult;
        }
      }
    }

    if (ptTier <= -2 && isTileInPhase1Rsz(gameState, pt.x, pt.y)) {
      kmh = Math.min(kmh, 28);
    }

    const targetProg = veh.progress + veh.dir * 2.5;
    const wrappedTarget = isClosedCircuit
      ? ((targetProg % maxProg) + maxProg) % maxProg
      : targetProg;
    const aheadVeh = gameState.activeVehicles.find((other, oIdx) => {
      if (oIdx === idx) return false;
      if (other.routeId === veh.routeId && other.dir === veh.dir) {
        const diff = Math.abs(other.progress - wrappedTarget);
        const loopDiff = isClosedCircuit ? Math.min(diff, maxProg - diff) : diff;
        const minSpacing = trackCount === 4 ? 0.8 : trackCount === 3 ? 1.2 : 1.8;
        return loopDiff < minSpacing;
      }
      // Cross-route shared-corridor traffic conflict on 2-track rail
      if (route.mode !== 'bus' && trackCount < 3 && other.mode !== 'bus') {
        const oRoute = gameState.routes.find((r) => r.id === other.routeId);
        if (!oRoute || oRoute.path.length < 2) return false;
        const oIdxTile = Math.max(0, Math.min(oRoute.path.length - 1, Math.floor(other.progress)));
        const oPt = oRoute.path[oIdxTile];
        if ((oPt.tier ?? 0) !== ptTier) return false;
        const nextIdx2 = Math.max(0, Math.min(maxProg, currIdx + veh.dir));
        const nextPt2 = route.path[nextIdx2];
        return oPt.x === nextPt2.x && oPt.y === nextPt2.y;
      }
      return false;
    });
    if (aheadVeh) {
      if (trackCount >= 4) {
        kmh *= route.atc ? 0.92 : 0.72;
      } else if (trackCount === 3) {
        kmh *= route.serviceType === 'Express' ? 0.95 : route.atc ? 0.82 : 0.45;
      } else {
        kmh *= route.atc ? 0.65 : 0.15;
      }
    }

    const distKm = kmh * dtHours;
    const tilesDelta = distKm / KM_PER_TILE;
    const rawNextProgress = veh.progress + veh.dir * tilesDelta;

    // Deduct exact $/100 km operating cost as active vehicles travel distance
    const distOpDollars = (distKm / 100) * spec.opCostPer100Km;
    pendingDistanceOpCostDollars += distOpDollars;
    routeOpCostAccumulator.set(
      route.id,
      (routeOpCostAccumulator.get(route.id) || 0) + distOpDollars
    );
    if (gameState.gameMode === 'budget') {
      gameState.treasury -= distOpDollars / 1_000_000;
    }

    let finalProgress = rawNextProgress;
    let wrappedTerminal = false;
    if (isClosedCircuit) {
      if (rawNextProgress >= maxProg) {
        finalProgress = rawNextProgress % maxProg;
        wrappedTerminal = true;
      } else if (rawNextProgress < 0) {
        finalProgress = ((rawNextProgress % maxProg) + maxProg) % maxProg;
      }
      veh.dir = 1;
      veh.progress = finalProgress;
    } else if (rawNextProgress >= maxProg) {
      veh.progress = maxProg;
      veh.dir = -1;
      veh.dwellTimer = 18;
      finalProgress = maxProg;
    } else if (rawNextProgress <= 0) {
      veh.progress = 0;
      veh.dir = 1;
      veh.dwellTimer = 18;
      finalProgress = 0;
    } else {
      veh.progress = rawNextProgress;
    }

    const nextIdx = Math.max(0, Math.min(maxProg, Math.floor(finalProgress)));
    if (nextIdx !== currIdx || wrappedTerminal) {
      const nextPt = route.path[nextIdx];
      const nextPtTier = nextPt.tier ?? 0;
      const stepDir = getRouteDirectionAt(route.path, nextIdx);
      const isBidirectionalLinearRail = !isClosedCircuit && route.mode !== 'bus';
      const atRouteStop =
        route.stops && route.stops.length > 0
          ? route.stops.some((stp) => {
              if (stp.pathIdx !== undefined) return stp.pathIdx === nextIdx;
              if (stp.x !== nextPt.x || stp.y !== nextPt.y) return false;
              if ((stp.tier ?? 0) !== nextPtTier) return false;
              if (isBidirectionalLinearRail) return true;
              if (stp.dirX !== undefined && stp.dirY !== undefined) {
                return stp.dirX === stepDir.dx * veh.dir && stp.dirY === stepDir.dy * veh.dir;
              }
              return true;
            })
          : getStationsCoveringTile(gameState, nextPt.x, nextPt.y, undefined, true).length > 0 ||
            gameState.stations.some(
              (s) =>
                isInfraOperational(s) &&
                s.tiers.includes(nextPtTier) &&
                Math.abs(s.x - nextPt.x) + Math.abs(s.y - nextPt.y) <= 1
            );
      const rawNextTerm =
        route.mode === 'bus' ? getBusTerminalAtTile(gameState, nextPt.x, nextPt.y) : null;
      const nextTermHit = rawNextTerm && isInfraOperational(rawNextTerm) ? rawNextTerm : null;
      const skipRszStop = nextPtTier <= -2 && isTileInPhase1Rsz(gameState, nextPt.x, nextPt.y);
      if ((atRouteStop || nextTermHit) && !skipRszStop) {
        let baseDwell = (spec.doorTime + 6 * spec.paxTime) * dwellPaymentMult;
        if (nextTermHit) {
          const tStats = computeBusTerminalStats(gameState, nextTermHit);
          const excess = Math.max(0, tStats.slotRatio - 1.0, tStats.paxRatio - 1.0);
          baseDwell *= 1 + Math.min(1.5, excess * 1.4);
        } else {
          const stns = getStationsCoveringTile(gameState, nextPt.x, nextPt.y, nextPtTier, true);
          if (stns.length > 0) {
            const stStats = computeStationCrowding(gameState, stns[0]);
            if (stStats.ratio > 1.0) {
              baseDwell *= 1 + Math.min(1.4, (stStats.ratio - 1.0) * 1.3);
            }
          }
        }
        veh.dwellTimer = baseDwell;
        veh.loadPct = Math.min(
          1.15,
          Math.max(
            0.15,
            (gameState.demandArr[idxOf(nextPt.x, nextPt.y)] / 95) * period.demandMult * 0.65
          )
        );
      }
    }
  }

  let didRecomputeForProjects = false;
  if (projectTick.anyCompleted) {
    recomputeAccessibilityAndDemand(gameState);
    rebuildLiveVehicles(gameState);
    didRecomputeForProjects = true;
  }

  const serviceStart = gameState.serviceDayStartHour ?? 5.5;
  const rawAfterTick = gameState.hour;
  const prevOpOffset = ((prevHour - serviceStart) % 24 + 24) % 24;
  const opSlot = Math.floor(prevOpOffset) % 24;

  if (Math.floor(prevHour) !== Math.floor(rawAfterTick)) {
    settleHourlyOperations(gameState, period, opSlot);
  }

  let didRolloverDay = false;
  const crossedOperationalBoundary =
    (prevHour < serviceStart && rawAfterTick >= serviceStart) ||
    (prevHour < serviceStart + 24 && rawAfterTick >= serviceStart + 24);

  if (rawAfterTick >= 24.0) {
    gameState.hour -= 24.0;
    gameState.day += 1;

    // Annual City Population update
    const currentYear = Math.floor((gameState.day - 1) / 365) + 1;
    if (currentYear > (gameState.lastPopUpdateYear || 1)) {
      gameState.lastPopUpdateYear = currentYear;
      const basePop = computeCityPopulation(gameState.zoneArr, gameState.densityArr);
      const transitGrowthBonus = Math.round(gameState.dailyRidership * 0.35);
      gameState.cityPopulation = basePop + transitGrowthBonus;
      gameState.totalPotentialTrips = Math.round(gameState.cityPopulation * 0.45);
    }
  }

  if (crossedOperationalBoundary) {
    didRolloverDay = true;
    const recordedDayTotal = Math.round(gameState.dailyBoardingsToday || 0);
    const recordedDayRev = +(gameState.dailyRevToday || 0);
    gameState.ridershipHistory = [...(gameState.ridershipHistory || []), recordedDayTotal].slice(-30);
    gameState.lastDailyRev = recordedDayRev;
    gameState.dailyBoardingsToday = 0;
    gameState.dailyRevToday = 0;

    const currHrPax = gameState.hourlyBoardingsToday || new Array(24).fill(0);
    gameState.hourlyBoardingsYesterday = currHrPax.slice(0, 24);
    gameState.hourlyBoardingsToday = new Array(24).fill(0);

    const currHrRev = gameState.hourlyRevToday || new Array(24).fill(0);
    gameState.hourlyRevYesterday = currHrRev.slice(0, 24);
    gameState.hourlyRevToday = new Array(24).fill(0);

    for (const rt of gameState.routes) {
      rt.lastDailyPax = Math.round(rt.dailyPaxToday || 0);
      rt.lastDailyRev = +(rt.dailyRevToday || 0);
      rt.dailyPaxToday = 0;
      rt.dailyRevToday = 0;
      const rHr = rt.hourlyPaxToday || new Array(24).fill(0);
      rt.hourlyPaxYesterday = rHr.slice(0, 24);
      rt.hourlyPaxToday = new Array(24).fill(0);
    }

    const redevMessages = tickDailyRedevelopments(gameState);
    if (redevMessages.length > 0) {
      completedNotifications.push(...redevMessages);
    }
    processDailyTODGrowth(gameState);
    processDailyAmenitiesAndTenancy(gameState);
    updateDailyReputation(gameState);
    recomputeAccessibilityAndDemand(gameState);
    rebuildLiveVehicles(gameState);
  } else if (!didRecomputeForProjects && !didRolloverDay) {
    const nextActiveSig = getActiveRouteSignature(gameState);
    if (nextActiveSig !== prevActiveSig) {
      rebuildLiveVehicles(gameState);
    }
  }

  return completedNotifications;
}

function settleHourlyOperations(
  gameState: GameState,
  period: { key: string; label: string; demandMult: number },
  opSlot = 0
): void {
  let hourlyBoardings = 0;
  let hourlyRevenue = 0;
  let hourlyMaint = 0;

  const maintMult = (gameState.maintenanceSpendPct ?? 100) / 100;

  for (const d of gameState.depots) {
    if (isInfraOperational(d)) {
      const m = (DEPOT_SPECS[d.specId].maintDaily * 1_000_000) / 24;
      hourlyMaint += m;
    }
  }

  let totalKrSquares = (gameState.kissRides || []).filter((k) => isInfraOperational(k)).length;
  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt)) continue;
    const stats = computeBusTerminalStats(gameState, bt);
    const dailyM =
      stats.bayTileCount * TERMINAL_BAY_MAINT_DAILY +
      (stats.stationTileCount + stats.kissAndRideCount) * TERMINAL_AUX_MAINT_DAILY;
    hourlyMaint += (dailyM * 1_000_000) / 24;
    totalKrSquares += stats.kissAndRideCount;
  }
  hourlyMaint +=
    ((gameState.kissRides || []).filter((k) => isInfraOperational(k)).length *
      TERMINAL_AUX_MAINT_DAILY *
      1_000_000) /
    24;
  hourlyMaint *= maintMult;

  const rep = gameState.reputation ?? 50;
  const repMult =
    rep < 45 ? Math.max(0.45, 0.96 - (45 - rep) * 0.012) : 0.96 + ((rep - 45) / 55) * 0.24;

  const paymentMethods = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const paymentRidershipMult =
    (paymentMethods.tapCard ? 1.04 : 0.97) *
    (paymentMethods.smartcard ? 1.02 : 0.95) *
    (paymentMethods.cash ? 1.0 : 0.98);
  const passPolicy = gameState.passPolicy || 'both';
  const passRidershipMult =
    passPolicy === 'both' ? 1.05 : passPolicy === 'monthly' || passPolicy === 'weekly' ? 1.025 : 1.0;
  const capMode = gameState.fareCapMode || 'none';
  const capRidershipMult = capMode === 'none' ? 1.0 : 1.03;

  const cardFeeDrag = paymentMethods.tapCard ? 0.978 : 1.0;
  const capYieldMult =
    capMode === 'weekly_rides' || capMode === 'weekly_spend'
      ? 0.94
      : capMode === 'monthly_spend'
      ? 0.92
      : 1.0;
  const passYieldMult = passPolicy === 'both' ? 0.93 : passPolicy === 'none' ? 1.0 : 0.96;

  const avgPassPerRide =
    passPolicy === 'none'
      ? 0
      : (passPolicy === 'weekly' || passPolicy === 'both' ? 0.08 : 0) *
          ((gameState.weeklyPassPrice ?? 42) / 14) +
        (passPolicy === 'monthly' || passPolicy === 'both' ? 0.14 : 0) *
          ((gameState.monthlyPassPrice ?? 148) / 52);

  for (const route of gameState.routes) {
    if (!isInfraOperational(route) || !route.path || route.path.length < 2) continue;
    if (!isRouteActiveAtSimTime(route, gameState)) continue;

    const routePeriod = getActiveFleetPeriodForRoute(gameState, route);
    const fleetProfile = getEffectiveRouteFleetProfile(gameState, route, routePeriod);
    if (fleetProfile.count === 0) continue;

    const actualServiceHw = computeRouteServiceHeadwayMin(gameState, route, routePeriod);
    const activeHeadway = actualServiceHw ?? getActiveHeadwayForRoute(route, gameState);
    const tripsPerHr = Math.min(route.atc ? 40 : 26, 60 / Math.max(1.5, activeHeadway));

    let corridorDemand = 0;
    for (const pt of route.path) {
      corridorDemand += gameState.demandArr[idxOf(pt.x, pt.y)];
    }

    // Bonus ridership if bus or streetcar route serves an operational intermodal or rail-linked terminal complex
    const servesRailLinkedTerminal =
      (route.mode === 'bus' || route.mode === 'streetcar') &&
      (gameState.busTerminals || []).some((bt) => {
        if (!isInfraOperational(bt) || bt.incomplete) return false;
        const stats = computeBusTerminalStats(gameState, bt);
        return (
          stats.isIntermodalHub &&
          route.path.some((pt) => bt.tiles.some((t) => t.x === pt.x && t.y === pt.y))
        );
      });
    const hubMult = servesRailLinkedTerminal ? 1.14 : 1.0;

    const maxHourlyCap = tripsPerHr * fleetProfile.avgCap * 2;
    const rawDemand =
      corridorDemand *
      1.9 *
      period.demandMult *
      repMult *
      hubMult *
      paymentRidershipMult *
      passRidershipMult *
      capRidershipMult;
    const actualRiders = Math.round(Math.min(maxHourlyCap * 1.15, rawDemand));

    const transferDiscount = gameState.transferPolicy === 'timed2h' ? 0.78 : 1.0;
    const fareboxRev =
      actualRiders *
      gameState.baseFare *
      transferDiscount *
      cardFeeDrag *
      capYieldMult *
      passYieldMult;
    const passAllocRev = actualRiders * avgPassPerRide * cardFeeDrag;
    const rev = fareboxRev + passAllocRev;

    const distanceOpCost = routeOpCostAccumulator.get(route.id) || 0;
    routeOpCostAccumulator.set(route.id, 0);

    route.lastHourlyRiders = actualRiders;
    route.lastLoadFactor = Math.round((actualRiders / Math.max(1, maxHourlyCap)) * 100);
    route.lastHourlyRev = rev;
    route.lastHourlyCost = distanceOpCost;
    route.dailyPaxToday = (route.dailyPaxToday || 0) + actualRiders;
    route.dailyRevToday = (route.dailyRevToday || 0) + rev;
    if (!route.hourlyPaxToday || route.hourlyPaxToday.length !== 24) {
      route.hourlyPaxToday = new Array(24).fill(0);
    }
    route.hourlyPaxToday[opSlot] = (route.hourlyPaxToday[opSlot] || 0) + actualRiders;

    hourlyBoardings += actualRiders;
    hourlyRevenue += rev;
  }

  hourlyRevenue +=
    gameState.parkRides.filter((p) => isInfraOperational(p)).length * 240 * period.demandMult;
  hourlyRevenue += totalKrSquares * 140 * period.demandMult;

  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    const stCrowd = computeStationCrowding(gameState, stn);
    stn.dailyPaxToday = (stn.dailyPaxToday || 0) + stCrowd.hourlyPaxLoad;
  }
  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt) || bt.incomplete) continue;
    const btStats = computeBusTerminalStats(gameState, bt);
    bt.dailyPaxToday = (bt.dailyPaxToday || 0) + btStats.hourlyPaxLoad;
  }

  gameState.systemCrowdingIndex = computeWeightedSystemCrowdingIndex(gameState);
  gameState.dailyBoardingsToday = (gameState.dailyBoardingsToday || 0) + hourlyBoardings;
  gameState.dailyRevToday = (gameState.dailyRevToday || 0) + hourlyRevenue;
  if (!gameState.hourlyBoardingsToday || gameState.hourlyBoardingsToday.length !== 24) {
    gameState.hourlyBoardingsToday = new Array(24).fill(0);
  }
  if (!gameState.hourlyRevToday || gameState.hourlyRevToday.length !== 24) {
    gameState.hourlyRevToday = new Array(24).fill(0);
  }
  gameState.hourlyBoardingsToday[opSlot] =
    (gameState.hourlyBoardingsToday[opSlot] || 0) + hourlyBoardings;
  gameState.hourlyRevToday[opSlot] =
    (gameState.hourlyRevToday[opSlot] || 0) + hourlyRevenue;

  gameState.dailyRidership = Math.round(gameState.dailyRidership * 0.88 + hourlyBoardings * 3.1);
  if (gameState.gameMode === 'budget') {
    // Distance op cost already deducted incrementally in stepSimulationTick; settle fares & facility maintenance here
    gameState.treasury += (hourlyRevenue - hourlyMaint) / 1_000_000;
  }

  recordLedgerEntry(gameState, 'fares', `Hourly Farebox (${period.label})`, hourlyRevenue / 1_000_000);
  if (pendingDistanceOpCostDollars > 0) {
    recordLedgerEntry(
      gameState,
      'staffing',
      `Vehicle Distance Ops ($/100km · ${period.label})`,
      -pendingDistanceOpCostDollars / 1_000_000
    );
    pendingDistanceOpCostDollars = 0;
  }
  recordLedgerEntry(gameState, 'maintenance', 'Facility & Yard Maintenance', -hourlyMaint / 1_000_000);

  if (gameState.dailyRidership > 0 && gameState.dailyRidership % 10000 < 400 && gameState.day > 1) {
    const bonusM = 1.5;
    if (gameState.gameMode === 'budget') gameState.treasury += bonusM;
    recordLedgerEntry(
      gameState,
      'bonus',
      `Ridership Service Incentive (${gameState.dailyRidership.toLocaleString()} daily pax)`,
      bonusM
    );
  }

  gameState.regionalFreqPerHr =
    gameState.dailyRidership > 32000 ? 6 : gameState.dailyRidership > 16000 ? 4 : 2;
}

export function canPlaceDepotAt(
  gameState: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number
): { valid: boolean; reason?: string } {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = gx + dx;
      const ty = gy + dy;
      if (!inBounds(tx, ty)) return { valid: false, reason: 'Outside map boundary' };
      const ti = idxOf(tx, ty);
      if (gameState.zoneArr[ti] === 0) return { valid: false, reason: 'Cannot build on water' };
      if (gameState.roadTierArr[ti] > 0) {
        return { valid: false, reason: 'Must sit on non-road parcel' };
      }
      if (
        gameState.depots.some(
          (d) => tx >= d.x && tx < d.x + (d.w || 1) && ty >= d.y && ty < d.y + (d.h || 1)
        )
      ) {
        return { valid: false, reason: 'Overlaps existing depot' };
      }
    }
  }
  return { valid: true };
}
