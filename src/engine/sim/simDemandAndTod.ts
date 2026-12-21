import {
  GameState,
  GRID_H,
  GRID_W,
  TOTAL_TILES,
  TransitRoute,
  WALK_CATCHMENT_TILES,
  isInfraOperational,
  isSurfaceRoadTier,
} from '../../types/game';
import { BFS_DIRS } from '../city/genHelpers';
import { idxOf, inBounds } from '../cityGenerator';
import { getRoutePeriodFleetCount, hasRouteAnyFleetAllocation } from '../fleetMix';
import { getRedevelopmentDemandMultiplier } from '../redevelopment';
import { computeRouteServiceHeadwayMin } from '../routeMetrics';
import { computeBusTerminalStats } from '../terminals';
import { getRunwayRects, getTerminalRects } from '../city/airportClearway';

/**
 * Passive seasonal multiplier hook for future Weather/Seasons & Events
 * (e.g., Christmas Market, Oktoberfest, Harvest Fair). Returns 1.0 by default.
 */
export function getSeasonalMarketMultiplier(_day: number): number {
  return 1.0;
}

/**
 * Ridership multiplier for Historic Market / Distillery districts across
 * Midday (10-15), Evening (18-22), and Weekend (Sat/Sun) windows.
 */
export function getMarketShiftMultiplier(opSlot: number, day: number): number {
  const dowIdx = ((Math.max(1, Math.floor(day)) - 1) % 7 + 7) % 7; // 0=Mon .. 5=Sat, 6=Sun
  const isWeekend = dowIdx >= 5;
  const isMidday = opSlot >= 10 && opSlot <= 15;
  const isEvening = opSlot >= 18 && opSlot <= 22;
  if (isWeekend && isMidday) return 1.38;
  if (isWeekend && isEvening) return 1.35;
  if (isWeekend && opSlot >= 8 && opSlot <= 21) return 1.25;
  if (isEvening) return 1.28;
  if (isMidday) return 1.22;
  return 1.0;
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

  const airportRunwayOnlySet = new Set<number>();
  if (gameState.airportComplex) {
    const ap = gameState.airportComplex;
    const termTileSet = new Set<number>();
    for (const tr of getTerminalRects(ap)) {
      for (let ty = tr.y; ty < tr.y + tr.h; ty++) {
        for (let tx = tr.x; tx < tr.x + tr.w; tx++) {
          if (inBounds(tx, ty)) termTileSet.add(idxOf(tx, ty));
        }
      }
    }
    for (const pa of ap.passengerAnchors || []) {
      if (inBounds(pa.x, pa.y)) termTileSet.add(idxOf(pa.x, pa.y));
    }
    for (const rr of getRunwayRects(ap)) {
      for (let ry = rr.y; ry < rr.y + rr.h; ry++) {
        for (let rx = rr.x; rx < rr.x + rr.w; rx++) {
          if (!inBounds(rx, ry)) continue;
          const ri = idxOf(rx, ry);
          if (!termTileSet.has(ri)) airportRunwayOnlySet.add(ri);
        }
      }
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
      if (z === 6) {
        if (airportRunwayOnlySet.has(i)) {
          baseDemand = 0;
        } else {
          baseDemand += 38;
        }
      }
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

  for (const bt of gameState.beachTiles || []) {
    if (!inBounds(bt.x, bt.y)) continue;
    const bi = idxOf(bt.x, bt.y);
    if (gameState.zoneArr[bi] === 0) continue;
    gameState.demandArr[bi] = Math.min(100, Math.max(gameState.demandArr[bi] || 0, 26) + 14);
  }

  // Twin-block Historic Market / Distillery District elevated baseline demand on both halls & bisecting street
  for (const poi of gameState.pois || []) {
    if (poi.type !== 'historic_market') continue;
    const hallRects = [poi.rect, poi.secondaryRect].filter(Boolean) as {
      x: number;
      y: number;
      w: number;
      h: number;
    }[];
    const marketTileSet = new Set<number>();
    for (const hr of hallRects) {
      for (let ry = hr.y; ry < hr.y + hr.h; ry++) {
        for (let rx = hr.x; rx < hr.x + hr.w; rx++) {
          if (!inBounds(rx, ry)) continue;
          const ti = idxOf(rx, ry);
          if (gameState.zoneArr[ti] === 0) continue;
          marketTileSet.add(ti);
          gameState.demandArr[ti] = Math.min(100, Math.max(gameState.demandArr[ti] || 0, 36) + 28);
        }
      }
    }
    // Boost the adjacent bisecting Market Street tiles flanking the twin halls
    for (const hr of hallRects) {
      for (let ry = hr.y - 1; ry <= hr.y + hr.h; ry++) {
        for (let rx = hr.x - 1; rx <= hr.x + hr.w; rx++) {
          if (!inBounds(rx, ry)) continue;
          const ti = idxOf(rx, ry);
          if (marketTileSet.has(ti) || gameState.zoneArr[ti] === 0) continue;
          if (!isSurfaceRoadTier(gameState.roadTierArr[ti])) continue;
          gameState.demandArr[ti] = Math.min(100, Math.max(gameState.demandArr[ti] || 0, 34) + 18);
        }
      }
    }
  }
}

export function processDailyTODGrowth(gameState: GameState): void {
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
  const islandMask = new Uint8Array(TOTAL_TILES);
  for (const t of gameState.airportComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const t of gameState.universityComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const t of gameState.portComplex?.tiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }
  for (const t of gameState.islandTiles || []) {
    if (inBounds(t.x, t.y)) {
      const idx = idxOf(t.x, t.y);
      exemptTiles[idx] = 1;
      islandMask[idx] = 1;
    }
  }
  for (const t of gameState.beachTiles || []) {
    if (inBounds(t.x, t.y)) exemptTiles[idxOf(t.x, t.y)] = 1;
  }

  for (let i = 0; i < TOTAL_TILES; i++) {
    const z = gameState.zoneArr[i];
    if (z === 0 || z === 5 || islandMask[i] || gameState.roadTierArr[i] > 0) continue;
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
