import {
  GRID_W,
  GameState,
  KM_PER_TILE,
  PlatformLayoutType,
  RouteServiceType,
  RouteStop,
  TILE_SIZE,
  TileCoord,
  TransitMode,
  TransitRoute,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isInfraOperational,
  isSurfaceRoadTier,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import {
  isNearAtGradeRegionalCrossing,
  isOnRegionalRailCrossingTile,
} from './city/genHelpers';
import {
  getArterialTwinTile,
  getStreetIntersectionName,
  isSurfaceIntersectionTile,
} from './routing/roadLanesAndStreetcar';
import { getStationsCoveringTile } from './stations';
import { resolveStreetTierFacilityName } from './naming/facilityNaming';
import { isTileServingAirportTerminal } from './city/airportClearway';

export function findSafetyIslandForTile(
  gameState: GameState,
  x: number,
  y: number,
  tier = 0
): GameState['safetyIslands'][number] | null {
  const direct = gameState.safetyIslands.find(
    (isl) =>
      isInfraOperational(isl) &&
      (isl.tier ?? 0) === tier &&
      Math.abs(isl.x - x) + Math.abs(isl.y - y) <= 1
  );
  if (direct) return direct;
  if (tier === 0) {
    const twin = getArterialTwinTile(gameState, x, y);
    if (twin) {
      const twinIsl = gameState.safetyIslands.find(
        (isl) =>
          isInfraOperational(isl) &&
          (isl.tier ?? 0) === 0 &&
          Math.abs(isl.x - twin.x) + Math.abs(isl.y - twin.y) <= 1
      );
      if (twinIsl) return twinIsl;
    }
  }
  return null;
}

export function findLoopForTile(
  gameState: GameState,
  x: number,
  y: number,
  tier = 0
): GameState['loops'][number] | null {
  return (
    gameState.loops.find((l) => {
      if (!isInfraOperational(l) || (l.tier ?? 0) !== tier) return false;
      const tiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      return tiles.some((lt) => Math.abs(lt.x - x) + Math.abs(lt.y - y) <= 1);
    }) || null
  );
}

export function hasSafetyIslandForTile(
  gameState: GameState,
  x: number,
  y: number,
  tier = 0
): boolean {
  return Boolean(findSafetyIslandForTile(gameState, x, y, tier));
}

/**
 * Passengers may cross at most 1 lane of auto traffic:
 * - Tiers 1, 2, 3 (<= 4 lanes / 2 each way): streetcar curbside stops allowed
 * - Tier 4 (6-lane arterial / 3 each way): curbside stops FORBIDDEN; requires Safety Island, Station, or Loop
 * - Tiers 7, 8 (County Roads / Highways >= 70 km/h): requires Dedicated ROW track plus Safety Island, Station, or Loop
 */
export function canStreetcarStopAtTile(
  gameState: GameState,
  x: number,
  y: number,
  tier = 0
): boolean {
  if (tier !== 0) return true;
  if (!inBounds(x, y)) return false;
  const rTier = gameState.roadTierArr[idxOf(x, y)];
  if (rTier === 5 || rTier === 6) return false;
  if (isConcessionRoadTier(rTier)) {
    const hasRow = gameState.tracks.some(
      (tr) => tr.tier === 0 && tr.x === x && tr.y === y && tr.id === 'track_sc_row' && isInfraOperational(tr)
    );
    if (!hasRow) return false;
    return (
      hasSafetyIslandForTile(gameState, x, y) ||
      getStationsCoveringTile(gameState, x, y, 0, true).length > 0 ||
      gameState.stations.some((s) => isInfraOperational(s) && Math.abs(s.x - x) + Math.abs(s.y - y) <= 1) ||
      gameState.loops.some((l) => isInfraOperational(l) && (l.tier ?? 0) === 0 && Math.abs(l.x - x) + Math.abs(l.y - y) <= 1)
    );
  }
  if (rTier === 4) {
    if (hasSafetyIslandForTile(gameState, x, y)) return true;
    if (getStationsCoveringTile(gameState, x, y, 0, true).length > 0) return true;
    if (
      gameState.stations.some(
        (s) => isInfraOperational(s) && Math.abs(s.x - x) + Math.abs(s.y - y) <= 1
      )
    ) {
      return true;
    }
    if (
      gameState.loops.some(
        (l) =>
          isInfraOperational(l) && (l.tier ?? 0) === 0 && Math.abs(l.x - x) + Math.abs(l.y - y) <= 1
      )
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function isNearZonedOrPoi(gameState: GameState, tx: number, ty: number): boolean {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!inBounds(nx, ny)) continue;
      const z = gameState.zoneArr[idxOf(nx, ny)];
      if (z === 2 || z === 3 || z === 4 || z === 6) return true;
    }
  }
  if (gameState.portComplex?.tiles?.some((p) => Math.abs(p.x - tx) + Math.abs(p.y - ty) <= 3)) {
    return true;
  }
  return gameState.pois.some((p) => Math.abs(p.x - tx) + Math.abs(p.y - ty) <= 4);
}

function isStopNearIntersection(
  gameState: GameState,
  x: number,
  y: number,
  distTiles: number
): boolean {
  for (let dy = -distTiles; dy <= distTiles; dy++) {
    for (let dx = -distTiles; dx <= distTiles; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > distTiles) continue;
      if (dx === 0 && dy === 0) continue;
      if (isSurfaceIntersectionTile(gameState, x + dx, y + dy)) return true;
    }
  }
  return false;
}

/**
 * Returns true if path[k] is immediately adjacent (0 buffer tiles) to an intersection
 * where the route makes a left turn, so auto-placement leaves at least 1 full tile before or after the turn.
 */
function isImmediatelyAdjacentToLeftTurn(
  gameState: GameState,
  path: TileCoord[],
  k: number
): boolean {
  if (k > 0 && k + 1 < path.length && isSurfaceIntersectionTile(gameState, path[k + 1].x, path[k + 1].y)) {
    const inDir = getRouteDirectionAt(path, k);
    let m = k + 1;
    while (m < path.length && m - k <= 5 && isSurfaceIntersectionTile(gameState, path[m].x, path[m].y)) {
      m++;
    }
    if (m < path.length) {
      const outDir = getRouteDirectionAt(path, m);
      if (inDir.dx * outDir.dy - inDir.dy * outDir.dx < 0) return true;
    }
  }
  if (k > 0 && isSurfaceIntersectionTile(gameState, path[k - 1].x, path[k - 1].y)) {
    const outDir = getRouteDirectionAt(path, k);
    let m = k - 1;
    while (m >= 0 && k - m <= 5 && isSurfaceIntersectionTile(gameState, path[m].x, path[m].y)) {
      m--;
    }
    if (m >= 0) {
      const inDir = getRouteDirectionAt(path, m);
      if (inDir.dx * outDir.dy - inDir.dy * outDir.dx < 0) return true;
    }
  }
  return false;
}

export function getRouteDirectionAt(
  path: TileCoord[],
  idx: number
): { dx: number; dy: number } {
  if (!path || path.length < 2) return { dx: 1, dy: 0 };
  const clamped = Math.max(0, Math.min(path.length - 1, idx));
  let dx = 0;
  let dy = 0;
  if (clamped < path.length - 1) {
    dx = Math.sign(path[clamped + 1].x - path[clamped].x);
    dy = Math.sign(path[clamped + 1].y - path[clamped].y);
  }
  if (dx === 0 && dy === 0 && clamped > 0) {
    dx = Math.sign(path[clamped].x - path[clamped - 1].x);
    dy = Math.sign(path[clamped].y - path[clamped - 1].y);
  }
  if (dx === 0 && dy === 0) return { dx: 1, dy: 0 };
  return { dx, dy };
}

export function getStopDirection(
  route: Pick<TransitRoute, 'path'>,
  stop: RouteStop
): { dx: number; dy: number } {
  if (
    stop.dirX !== undefined &&
    stop.dirY !== undefined &&
    (stop.dirX !== 0 || stop.dirY !== 0)
  ) {
    return { dx: Math.sign(stop.dirX), dy: Math.sign(stop.dirY) };
  }
  if (stop.pathIdx !== undefined && route.path[stop.pathIdx]) {
    return getRouteDirectionAt(route.path, stop.pathIdx);
  }
  const foundIdx = route.path.findIndex((p) => p.x === stop.x && p.y === stop.y);
  return foundIdx >= 0 ? getRouteDirectionAt(route.path, foundIdx) : { dx: 1, dy: 0 };
}

export function getCurbDirectionLabel(dx: number, dy: number): string {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'EB' : 'WB';
  }
  return dy >= 0 ? 'SB' : 'NB';
}

export function getStopBaseCurbPos(
  tx: number,
  ty: number,
  dx: number,
  dy: number,
  isMedianSide = false
): { wx: number; wy: number; curbDx: number; curbDy: number } {
  const cx = (tx + 0.5) * TILE_SIZE;
  const cy = (ty + 0.5) * TILE_SIZE;
  const curbDx = isMedianSide ? dy : -dy;
  const curbDy = isMedianSide ? -dx : dx;
  const curbEdgeDist = TILE_SIZE * (isMedianSide ? 0.42 : 0.41);
  return {
    wx: cx + curbDx * curbEdgeDist,
    wy: cy + curbDy * curbEdgeDist,
    curbDx,
    curbDy,
  };
}

export interface DisplayStopMarker {
  route: TransitRoute;
  stop: RouteStop;
  wx: number;
  wy: number;
  dx: number;
  dy: number;
  curbDx: number;
  curbDy: number;
  isExpress: boolean;
  category: RouteServiceType;
}

export interface CurbStopEntry {
  route: TransitRoute;
  stop: RouteStop;
  dx: number;
  dy: number;
  category: RouteServiceType;
}

export interface CurbStopCluster {
  id: string;
  x: number;
  y: number;
  curbDx: number;
  curbDy: number;
  edgeDx: number;
  edgeDy: number;
  category: RouteServiceType;
  anchorWx: number;
  anchorWy: number;
  entries: CurbStopEntry[];
  icons: {
    entry: CurbStopEntry;
    wx: number;
    wy: number;
  }[];
  overflowCount: number | null;
}

const CATEGORY_THIRD_OFFSET: Record<RouteServiceType, number> = {
  Express: -8.5,
  Local: 0,
  Night: 8.5,
};

export function collectCurbStopClusters(
  routes: TransitRoute[],
  visibleRouteIds: Set<string>,
  gameState?: GameState
): CurbStopCluster[] {
  const buckets = new Map<
    string,
    {
      x: number;
      y: number;
      curbDx: number;
      curbDy: number;
      edgeDx: number;
      edgeDy: number;
      category: RouteServiceType;
      anchorWx: number;
      anchorWy: number;
      entries: CurbStopEntry[];
    }
  >();

  for (const route of routes) {
    if (!visibleRouteIds.has(route.id) || !route.stops?.length) continue;
    const category: RouteServiceType = route.serviceType || 'Local';
    for (const stop of route.stops) {
      const { dx, dy } = getStopDirection(route, stop);
      let isMedianSide = false;
      if (
        gameState &&
        (route.mode === 'streetcar' || route.mode === 'lrt') &&
        (stop.tier ?? 0) === 0 &&
        inBounds(stop.x, stop.y)
      ) {
        const rTier = gameState.roadTierArr[idxOf(stop.x, stop.y)];
        if (isDividedTwoTileRoadTier(rTier) && hasSafetyIslandForTile(gameState, stop.x, stop.y, 0)) {
          isMedianSide = true;
        }
      }
      const base = getStopBaseCurbPos(stop.x, stop.y, dx, dy, isMedianSide);
      const edgeDx = base.curbDy !== 0 ? 1 : 0;
      const edgeDy = base.curbDy !== 0 ? 0 : 1;
      const thirdShift = CATEGORY_THIRD_OFFSET[category];
      const anchorWx = base.wx + edgeDx * thirdShift;
      const anchorWy = base.wy + edgeDy * thirdShift;
      const key = `${stop.x},${stop.y},${base.curbDx},${base.curbDy},${category}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          x: stop.x,
          y: stop.y,
          curbDx: base.curbDx,
          curbDy: base.curbDy,
          edgeDx,
          edgeDy,
          category,
          anchorWx,
          anchorWy,
          entries: [],
        };
        buckets.set(key, bucket);
      }
      if (!bucket.entries.some((e) => e.route.id === route.id && e.stop.id === stop.id)) {
        bucket.entries.push({ route, stop, dx, dy, category });
      }
    }
  }

  const clusters: CurbStopCluster[] = [];
  for (const [key, b] of buckets.entries()) {
    b.entries.sort((a, c) =>
      `${a.route.num}${a.route.branchLetter}`.localeCompare(
        `${c.route.num}${c.route.branchLetter}`,
        undefined,
        { numeric: true }
      )
    );
    const count = b.entries.length;
    if (count >= 4) {
      clusters.push({
        id: key,
        x: b.x,
        y: b.y,
        curbDx: b.curbDx,
        curbDy: b.curbDy,
        edgeDx: b.edgeDx,
        edgeDy: b.edgeDy,
        category: b.category,
        anchorWx: b.anchorWx,
        anchorWy: b.anchorWy,
        entries: b.entries,
        icons: [{ entry: b.entries[0], wx: b.anchorWx, wy: b.anchorWy }],
        overflowCount: count,
      });
    } else {
      const spacing = count === 3 ? 3.2 : 3.8;
      const icons = b.entries.map((entry, idx) => {
        const offset = (idx - (count - 1) / 2) * spacing;
        return {
          entry,
          wx: b.anchorWx + b.edgeDx * offset,
          wy: b.anchorWy + b.edgeDy * offset,
        };
      });
      clusters.push({
        id: key,
        x: b.x,
        y: b.y,
        curbDx: b.curbDx,
        curbDy: b.curbDy,
        edgeDx: b.edgeDx,
        edgeDy: b.edgeDy,
        category: b.category,
        anchorWx: b.anchorWx,
        anchorWy: b.anchorWy,
        entries: b.entries,
        icons,
        overflowCount: null,
      });
    }
  }
  return clusters;
}

export function collectDisplayedStops(
  routes: TransitRoute[],
  visibleRouteIds: Set<string>,
  gameState?: GameState
): DisplayStopMarker[] {
  const clusters = collectCurbStopClusters(routes, visibleRouteIds, gameState);
  const out: DisplayStopMarker[] = [];
  for (const c of clusters) {
    if (c.overflowCount) {
      for (const entry of c.entries) {
        out.push({
          route: entry.route,
          stop: entry.stop,
          wx: c.anchorWx,
          wy: c.anchorWy,
          dx: entry.dx,
          dy: entry.dy,
          curbDx: c.curbDx,
          curbDy: c.curbDy,
          isExpress: entry.category === 'Express',
          category: entry.category,
        });
      }
    } else {
      for (const ic of c.icons) {
        out.push({
          route: ic.entry.route,
          stop: ic.entry.stop,
          wx: ic.wx,
          wy: ic.wy,
          dx: ic.entry.dx,
          dy: ic.entry.dy,
          curbDx: c.curbDx,
          curbDy: c.curbDy,
          isExpress: ic.entry.category === 'Express',
          category: ic.entry.category,
        });
      }
    }
  }
  return out;
}

export function findClosestCurbPathIndex(
  path: TileCoord[],
  wx: number,
  wy: number
): number {
  let bestIdx = -1;
  let bestDist = TILE_SIZE * 2.4;
  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    const dir = getRouteDirectionAt(path, i);
    const curb = getStopBaseCurbPos(pt.x, pt.y, dir.dx, dir.dy);
    const d = Math.hypot(curb.wx - wx, curb.wy - wy);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function getBestCrossStreetTier(
  gameState: GameState,
  x: number,
  y: number,
  travelDx: number,
  travelDy: number
): number {
  let bestTier = 0;
  const perpAxis = travelDx !== 0 ? 'V' : 'H';
  const perpX = -travelDy;
  const perpY = travelDx;

  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 2) continue;
      if (dx === 0 && dy === 0) continue;
      const ix = x + dx;
      const iy = y + dy;
      if (!isSurfaceIntersectionTile(gameState, ix, iy)) continue;

      let localCrossTier = 0;
      for (const step of [-3, -2, -1, 1, 2, 3]) {
        const cx = ix + perpX * step;
        const cy = iy + perpY * step;
        if (!inBounds(cx, cy)) continue;
        const cti = idxOf(cx, cy);
        const rTier = gameState.roadTierArr[cti];
        if (!isSurfaceRoadTier(rTier)) continue;
        if (gameState.roadAxisArr[cti] === perpAxis) {
          if (rTier > localCrossTier) localCrossTier = rTier;
        }
      }
      if (localCrossTier === 0) {
        const iti = idxOf(ix, iy);
        const rTier = gameState.roadTierArr[iti];
        if (isSurfaceRoadTier(rTier)) localCrossTier = rTier;
      }
      if (localCrossTier > bestTier) bestTier = localCrossTier;
    }
  }
  return bestTier;
}

export function buildRouteStopsList(
  gameState: GameState,
  path: TileCoord[],
  existingStops: RouteStop[] = [],
  mode: TransitMode = 'bus',
  minDistM = gameState.minStopSpacingM || 400,
  maxDistM = gameState.maxStopSpacingM || 765,
  preferredStops: RouteStop[] = []
): RouteStop[] {
  if (!path || path.length < 2) return [];
  const manualStops = existingStops.filter((s) => s.manual);
  const hasManualAt = (pt: TileCoord, dx: number, dy: number) =>
    manualStops.some((s) => {
      if (s.x !== pt.x || s.y !== pt.y) return false;
      if (s.dirX !== undefined && s.dirY !== undefined) {
        return s.dirX === dx && s.dirY === dy;
      }
      return true;
    });

  const hasPreferredAt = (pt: TileCoord, dx: number, dy: number) =>
    preferredStops.some((s) => {
      if (s.x !== pt.x || s.y !== pt.y) return false;
      if (s.dirX !== undefined && s.dirY !== undefined) {
        return s.dirX === dx && s.dirY === dy;
      }
      return true;
    });

  const stops: RouteStop[] = [];
  const metersPerTile = KM_PER_TILE * 1000;
  const safeMinM = Math.max(85, minDistM);
  const safeMaxM = Math.max(safeMinM + 85, maxDistM);
  const midTargetM = (safeMinM + safeMaxM) * 0.5;

  const isForbiddenAutoStopTile = (pt: TileCoord) => {
    const ti = idxOf(pt.x, pt.y);
    const rTier = gameState.roadTierArr[ti];
    if (rTier === 5 || rTier === 6) return true;
    if (
      isOnRegionalRailCrossingTile(gameState, pt.x, pt.y) ||
      isNearAtGradeRegionalCrossing(gameState, pt.x, pt.y, 1)
    ) {
      return true;
    }
    if (mode === 'bus' && isSurfaceIntersectionTile(gameState, pt.x, pt.y)) return true;
    if (mode === 'streetcar') {
      if (isSurfaceIntersectionTile(gameState, pt.x, pt.y)) return true;
      if (!canStreetcarStopAtTile(gameState, pt.x, pt.y, pt.tier ?? 0)) return true;
    }
    return false;
  };

  const stationSupportsModeAtTier = (
    s: GameState['stations'][number],
    m: TransitMode,
    t: number
  ): boolean => {
    if (m === 'bus') return true;
    const isLightRail = m === 'streetcar' || m === 'lrt';
    const compatSys = (sys?: string) => {
      if (sys === 'subway') return m === 'subway';
      if (sys === 'light_rail') return isLightRail;
      if (s.isUnion || !s.mode) return true;
      return m === 'subway' ? s.mode === 'subway' : s.mode === 'streetcar' || s.mode === 'lrt';
    };
    const boxPlats = (s.platforms || []).filter((p) => isInfraOperational(p) && p.tier === t);
    if (boxPlats.length > 0) {
      return boxPlats.some((p) => compatSys(p.railSystem));
    }
    if (t >= 0 && s.aboveGroundPlatforms !== undefined) {
      return s.aboveGroundPlatforms.some(
        (ag) => isInfraOperational(ag) && ag.tier === t && compatSys(ag.railSystem)
      );
    }
    return s.tiers.includes(t) && compatSys(undefined);
  };

  const getMandatoryInfo = (idx: number, lastStationStopId: string | null) => {
    const pt = path[idx];
    const ptTier = pt.tier ?? 0;
    const dir = getRouteDirectionAt(path, idx);
    const directStations = getStationsCoveringTile(gameState, pt.x, pt.y, undefined, true).filter(
      (s) => stationSupportsModeAtTier(s, mode, ptTier)
    );
    const directStation = directStations[0] || null;
    const adjStation =
      directStation ||
      gameState.stations.find(
        (s) =>
          isInfraOperational(s) &&
          Math.abs(s.x - pt.x) + Math.abs(s.y - pt.y) <= 1 &&
          stationSupportsModeAtTier(s, mode, ptTier)
      ) ||
      null;
    const onPlatformMiddle = Boolean(
      directStation?.platforms?.some(
        (p) =>
          isInfraOperational(p) &&
          p.tier === ptTier &&
          p.tiles[1] &&
          p.tiles[1].x === pt.x &&
          p.tiles[1].y === pt.y
      )
    );
    const onPlatformTile = Boolean(
      directStation?.platforms?.some(
        (p) =>
          isInfraOperational(p) &&
          p.tier === ptTier &&
          p.tiles.some((t) => t.x === pt.x && t.y === pt.y)
      )
    );
    const nearIsland =
      (ptTier === 0 || ptTier === 1) && hasSafetyIslandForTile(gameState, pt.x, pt.y, ptTier);
    const nearLoop = gameState.loops.some(
      (l) =>
        isInfraOperational(l) &&
        (l.tier ?? 0) === ptTier &&
        Math.abs(l.x - pt.x) + Math.abs(l.y - pt.y) <= 1
    );
    const isTerminal = idx === 0 || idx === path.length - 1;
    const isManual = hasManualAt(pt, dir.dx, dir.dy);
    const stationShouldStop =
      Boolean(adjStation) &&
      (!onPlatformTile || onPlatformMiddle || isTerminal) &&
      adjStation!.id !== lastStationStopId;
    const allowTerminalStop =
      isTerminal && (mode !== 'streetcar' || canStreetcarStopAtTile(gameState, pt.x, pt.y, ptTier));

    return {
      pt,
      dir,
      adjStation,
      onPlatformTile,
      nearIsland,
      nearLoop,
      isTerminal,
      isManual,
      stationShouldStop,
      isMandatory: allowTerminalStop || stationShouldStop || nearIsland || nearLoop || isManual,
    };
  };

  const addStopIfNew = (
    stopPt: TileCoord,
    idx: number,
    dir: { dx: number; dy: number },
    name: string,
    manual: boolean
  ) => {
    const exists = stops.some((s) => {
      if (s.x !== stopPt.x || s.y !== stopPt.y) return false;
      if ((s.tier ?? 0) !== (stopPt.tier ?? 0)) return false;
      if (s.dirX !== undefined && s.dirY !== undefined) {
        return s.dirX === dir.dx && s.dirY === dir.dy;
      }
      return true;
    });
    if (!exists) {
      stops.push({
        id: `stp_${stopPt.x}_${stopPt.y}_${dir.dx}_${dir.dy}_${idx}`,
        x: stopPt.x,
        y: stopPt.y,
        tier: stopPt.tier ?? 0,
        name,
        manual,
        dirX: dir.dx,
        dirY: dir.dy,
        pathIdx: idx,
      });
    }
  };

  const findManualStopMatch = (pt: TileCoord, dx: number, dy: number) =>
    manualStops.find((s) => {
      if (s.x !== pt.x || s.y !== pt.y) return false;
      if ((s.tier ?? 0) !== (pt.tier ?? 0)) return false;
      if (s.dirX !== undefined && s.dirY !== undefined) {
        return s.dirX === dx && s.dirY === dy;
      }
      return true;
    });

  const resolveStopName = (
    stopPt: TileCoord,
    dir: { dx: number; dy: number },
    adjStation: GameState['stations'][number] | null,
    isManual: boolean
  ): string => {
    if (adjStation) return adjStation.name;
    if (isManual) {
      const existingManual = findManualStopMatch(stopPt, dir.dx, dir.dy);
      if (existingManual?.name?.trim()) return existingManual.name.trim();
    }
    const ptTier = stopPt.tier ?? 0;
    const lp = findLoopForTile(gameState, stopPt.x, stopPt.y, ptTier);
    if (lp?.name?.trim()) return lp.name.trim();
    const isl =
      ptTier === 0 || ptTier === 1
        ? findSafetyIslandForTile(gameState, stopPt.x, stopPt.y, ptTier)
        : null;
    if (isl?.name?.trim()) return isl.name.trim();
    if (mode !== 'bus') {
      return resolveStreetTierFacilityName(gameState, stopPt.x, stopPt.y, '', {
        extraUsedNames: stops.map((s) => s.name),
      });
    }
    return getStreetIntersectionName(gameState, stopPt.x, stopPt.y);
  };

  let distSinceLastStopM = 0;
  let lastStationStopId: string | null = null;

  for (let i = 0; i < path.length; i++) {
    if (i > 0) distSinceLastStopM += metersPerTile;
    const info = getMandatoryInfo(i, lastStationStopId);

    if (mode === 'subway' || mode === 'lrt') {
      const lrtIslandStop = mode === 'lrt' && info.nearIsland;
      if (info.isTerminal || info.stationShouldStop || info.nearLoop || info.isManual || lrtIslandStop) {
        const isClosingDup =
          i === path.length - 1 &&
          stops.length > 0 &&
          Math.abs(info.pt.x - path[0].x) + Math.abs(info.pt.y - path[0].y) <= 1 &&
          !info.isManual;
        if (!isClosingDup) {
          addStopIfNew(
            info.pt,
            i,
            info.dir,
            resolveStopName(info.pt, info.dir, info.adjStation, info.isManual),
            info.isManual
          );
        }
        distSinceLastStopM = 0;
        lastStationStopId = info.adjStation ? info.adjStation.id : null;
      } else if (!info.onPlatformTile) {
        lastStationStopId = null;
      }
      continue;
    }

    if (info.isMandatory) {
      let stopPt = info.pt;
      if (info.isTerminal && !info.isManual && !info.stationShouldStop && isForbiddenAutoStopTile(info.pt)) {
        const altIdx = i === 0 ? Math.min(path.length - 1, 1) : Math.max(0, path.length - 2);
        if (!isForbiddenAutoStopTile(path[altIdx])) {
          stopPt = path[altIdx];
        }
      }
      const isClosingDup =
        i === path.length - 1 &&
        stops.length > 0 &&
        Math.abs(stopPt.x - path[0].x) + Math.abs(stopPt.y - path[0].y) <= 1 &&
        !info.isManual;
      if (!isClosingDup) {
        addStopIfNew(
          stopPt,
          i,
          info.dir,
          resolveStopName(stopPt, info.dir, info.adjStation, info.isManual),
          info.isManual
        );
      }
      distSinceLastStopM = 0;
      lastStationStopId = info.adjStation ? info.adjStation.id : null;
      continue;
    }
    if (!info.onPlatformTile) lastStationStopId = null;

    if (distSinceLastStopM >= safeMinM) {
      let bestK = -1;
      let bestScore = -Infinity;
      let scanDistM = distSinceLastStopM;
      let hitCoveredMandatory = false;
      const overdue = distSinceLastStopM >= safeMaxM;
      const maxSearchTiles = overdue ? 8 : path.length;

      for (let k = i; k < path.length && k - i < maxSearchTiles; k++) {
        if (k > i) scanDistM += metersPerTile;
        if (!overdue && scanDistM > safeMaxM) break;

        if (k > i) {
          const kInfo = getMandatoryInfo(k, lastStationStopId);
          if (kInfo.isMandatory) {
            hitCoveredMandatory = true;
            break;
          }
        }

        const cPt = path[k];
        const cTi = idxOf(cPt.x, cPt.y);
        const cTier = gameState.roadTierArr[cTi];
        if (cTier === 5 || cTier === 6) continue;
        if (mode === 'streetcar' && !canStreetcarStopAtTile(gameState, cPt.x, cPt.y, cPt.tier ?? 0)) {
          continue;
        }
        if (isSurfaceIntersectionTile(gameState, cPt.x, cPt.y)) continue;
        if (
          isOnRegionalRailCrossingTile(gameState, cPt.x, cPt.y) ||
          isNearAtGradeRegionalCrossing(gameState, cPt.x, cPt.y, 1)
        ) {
          continue;
        }

        const nearDev = isNearZonedOrPoi(gameState, cPt.x, cPt.y);
        if (!nearDev && !(overdue && distSinceLastStopM >= safeMaxM * 1.4)) continue;

        const cDir = getRouteDirectionAt(path, k);
        const adjInt1 = isStopNearIntersection(gameState, cPt.x, cPt.y, 1);
        const nearInt2 = !adjInt1 && isStopNearIntersection(gameState, cPt.x, cPt.y, 2);
        const geoScore = nearInt2 ? 30 : !adjInt1 ? 20 : 10;
        const leftTurnAdjPenalty =
          mode === 'bus' && adjInt1 && isImmediatelyAdjacentToLeftTurn(gameState, path, k) ? 30 : 0;
        const crossTier =
          nearInt2 || adjInt1
            ? getBestCrossStreetTier(gameState, cPt.x, cPt.y, cDir.dx, cDir.dy)
            : 0;
        const crossBonus = crossTier * 4;
        const devBonus = nearDev ? 25 : 0;
        const localPrefBonus = hasPreferredAt(cPt, cDir.dx, cDir.dy) ? 1000 : 0;
        const overduePenalty = overdue ? (k - i) * 6 : 0;
        const midBonus =
          1 - Math.abs(scanDistM - midTargetM) / Math.max(1, safeMaxM - safeMinM + 100);

        const totalScore =
          localPrefBonus + devBonus + geoScore + crossBonus + midBonus - overduePenalty - leftTurnAdjPenalty;
        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestK = k;
        }
        if (overdue && nearDev && leftTurnAdjPenalty === 0) {
          break;
        }
      }

      if (hitCoveredMandatory) {
        continue;
      }

      if (bestK >= 0) {
        const chosenPt = path[bestK];
        const chosenDir = getRouteDirectionAt(path, bestK);
        addStopIfNew(
          chosenPt,
          bestK,
          chosenDir,
          mode !== 'bus'
            ? resolveStreetTierFacilityName(gameState, chosenPt.x, chosenPt.y, '', {
                extraUsedNames: stops.map((s) => s.name),
              })
            : getStreetIntersectionName(gameState, chosenPt.x, chosenPt.y),
          false
        );
        i = bestK;
        distSinceLastStopM = 0;
      }
    }
  }
  return stops;
}

export function findClosestPathIndex(path: TileCoord[], tileCoord: TileCoord): number {
  let bestIdx = -1;
  let bestDist = 3.5;
  path.forEach((pt, idx) => {
    const d = Math.hypot(pt.x - tileCoord.x, pt.y - tileCoord.y);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

export interface RowStopCandidate {
  id: string;
  x: number;
  y: number;
  tier: 0 | 1;
  layout: PlatformLayoutType;
  score: number;
  reason: string;
}

/**
 * Interactive Surface (0) & Elevated (+1) ROW Stop Recommender:
 * Scans built light-rail/streetcar ROW & elevated guideways on `tier`, grouping arterial twin lanes
 * so duplicate opposing-lane stops aren't suggested, and scores candidates by spacing, local demand,
 * cross-street intersections, and feeder network transfers (bus stops, terminals, regional stations).
 */
export function computeRecommendedRowStops(
  gameState: GameState,
  mode: TransitMode,
  tier: 0 | 1 = 0,
  minSpacingM = 400,
  maxSpacingM = 765
): RowStopCandidate[] {
  const defaultLayout: PlatformLayoutType =
    mode === 'lrt' ? 'island' : 'side';
  const metersPerTile = KM_PER_TILE * 1000;
  const safeMinM = Math.max(170, minSpacingM);
  const safeMaxM = Math.max(safeMinM + 85, maxSpacingM);
  const midTargetM = (safeMinM + safeMaxM) * 0.5;

  // Collect eligible tracks on target tier (prioritizing Dedicated ROW & Elevated guideways)
  const rawTracks = gameState.tracks.filter((tr) => {
    if (!isInfraOperational(tr) || tr.tier !== tier) return false;
    if (tier === 1) return tr.mode === 'lrt' || tr.mode === 'streetcar';
    return (
      tr.id === 'track_sc_row' ||
      tr.id === 'track_lrt_grade_row' ||
      (mode === 'streetcar' && tr.id === 'track_sc_mixed')
    );
  });
  if (rawTracks.length === 0) return [];

  // Collapse arterial twin carriageways into canonical centerline track nodes
  const canonicalKeys = new Set<string>();
  const keyToCoord = new Map<string, { x: number; y: number }>();
  for (const tr of rawTracks) {
    let cx = tr.x;
    let cy = tr.y;
    if (tier === 0) {
      const twin = getArterialTwinTile(gameState, tr.x, tr.y);
      if (twin) {
        if (twin.axis === 'H' && twin.y < cy) cy = twin.y;
        if (twin.axis === 'V' && twin.x < cx) cx = twin.x;
      }
    }
    const k = `${cx},${cy}`;
    canonicalKeys.add(k);
    keyToCoord.set(k, { x: cx, y: cy });
  }

  // Build adjacency over canonical nodes (direct 4-neighbor + across arterial width)
  const adj = new Map<string, string[]>();
  for (const k of canonicalKeys) adj.set(k, []);
  for (const [k, pt] of keyToCoord.entries()) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nk1 = `${pt.x + dx},${pt.y + dy}`;
      if (canonicalKeys.has(nk1)) {
        adj.get(k)!.push(nk1);
      } else if (tier === 0) {
        const nk2 = `${pt.x + dx * 2},${pt.y + dy * 2}`;
        if (canonicalKeys.has(nk2)) adj.get(k)!.push(nk2);
      }
    }
  }

  // Extract ordered linear chains for spacing walks
  const visited = new Set<string>();
  const chains: { x: number; y: number }[][] = [];
  const allKeys = Array.from(canonicalKeys).sort((a, b) => {
    const da = adj.get(a)!.length;
    const db = adj.get(b)!.length;
    return da - db; // start from corridor ends/stubs first
  });

  for (const startKey of allKeys) {
    if (visited.has(startKey)) continue;
    const chain: { x: number; y: number }[] = [];
    let curKey: string | null = startKey;
    let prevKey: string | null = null;
    while (curKey && !visited.has(curKey)) {
      visited.add(curKey);
      chain.push(keyToCoord.get(curKey)!);
      const nbrs: string[] = adj.get(curKey) || [];
      let nextKey: string | null = null;
      // Prefer continuing straight along same axis
      if (prevKey) {
        const pPrev = keyToCoord.get(prevKey)!;
        const pCur = keyToCoord.get(curKey)!;
        const pDx = Math.sign(pCur.x - pPrev.x);
        const pDy = Math.sign(pCur.y - pPrev.y);
        nextKey =
          nbrs.find((nk) => {
            if (visited.has(nk)) return false;
            const np = keyToCoord.get(nk)!;
            return Math.sign(np.x - pCur.x) === pDx && Math.sign(np.y - pCur.y) === pDy;
          }) || null;
      }
      if (!nextKey) {
        nextKey = nbrs.find((nk) => !visited.has(nk)) || null;
      }
      prevKey = curKey;
      curKey = nextKey;
    }
    if (chain.length >= 2) chains.push(chain);
  }

  // Pre-collect transfer anchors (bus stops, terminals, regional stations)
  const transferPts: { x: number; y: number }[] = [];
  for (const rt of gameState.routes) {
    if (rt.mode !== 'bus') continue;
    for (const s of rt.stops || []) transferPts.push({ x: s.x, y: s.y });
  }
  for (const bt of gameState.busTerminals || []) {
    if (isInfraOperational(bt)) {
      for (const t of bt.tiles) transferPts.push({ x: t.x, y: t.y });
    }
  }
  for (const rs of gameState.regionalStations || []) {
    transferPts.push({ x: rs.x, y: rs.y });
  }

  const out: RowStopCandidate[] = [];
  const placedSet = new Set<string>();

  const hasExistingStopNear = (x: number, y: number) =>
    hasSafetyIslandForTile(gameState, x, y, tier) ||
    getStationsCoveringTile(gameState, x, y, tier, true).length > 0 ||
    Array.from(placedSet).some((pk) => {
      const [px, py] = pk.split(',').map(Number);
      return Math.abs(px - x) + Math.abs(py - y) <= 2;
    });

  const scoreCandidate = (pt: { x: number; y: number }, scanDistM: number) => {
    let popScore = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = pt.x + dx;
        const ny = pt.y + dy;
        if (!inBounds(nx, ny)) continue;
        const ti = idxOf(nx, ny);
        popScore += (gameState.demandArr[ti] + gameState.densityArr[ti] * 10) * 0.04;
      }
    }
    const poiBonus =
      gameState.pois.some((p) => {
        if (p.type === 'airport' && gameState.airportComplex) {
          return isTileServingAirportTerminal(gameState.airportComplex, pt.x, pt.y, p, tier);
        }
        return Math.abs(p.x - pt.x) + Math.abs(p.y - pt.y) <= 3;
      }) ||
      gameState.portComplex?.tiles?.some((p) => Math.abs(p.x - pt.x) + Math.abs(p.y - pt.y) <= 2)
        ? 24
        : 0;
    const nearInt = isStopNearIntersection(gameState, pt.x, pt.y, 2);
    const intBonus = nearInt ? 32 : 0;
    const xferBonus = transferPts.some((tp) => Math.abs(tp.x - pt.x) + Math.abs(tp.y - pt.y) <= 2)
      ? 42
      : 0;
    const spacingBonus =
      12 * (1 - Math.abs(scanDistM - midTargetM) / Math.max(1, safeMaxM - safeMinM + 100));

    const total = popScore + poiBonus + intBonus + xferBonus + spacingBonus;
    const reasons: string[] = [];
    if (xferBonus > 0) reasons.push('Transfer');
    if (intBonus > 0) reasons.push('Cross-St');
    if (poiBonus > 0 || popScore >= 18) reasons.push('High Demand');
    return {
      score: Math.round(total),
      reason: reasons.length > 0 ? reasons.join(' + ') : 'Corridor Spacing',
    };
  };

  for (const chain of chains) {
    let distSinceStopM = safeMinM * 0.6;
    for (let i = 0; i < chain.length; i++) {
      if (i > 0) {
        const stepTiles = Math.max(
          1,
          Math.abs(chain[i].x - chain[i - 1].x) + Math.abs(chain[i].y - chain[i - 1].y)
        );
        distSinceStopM += stepTiles * metersPerTile;
      }
      const pt = chain[i];
      if (hasExistingStopNear(pt.x, pt.y)) {
        distSinceStopM = 0;
        continue;
      }
      if (distSinceStopM < safeMinM) continue;

      let bestK = -1;
      let bestScore = -Infinity;
      let bestReason = 'Corridor Spacing';
      let scanDistM = distSinceStopM;
      for (let k = i; k < chain.length; k++) {
        if (k > i) {
          const stepTiles = Math.max(
            1,
            Math.abs(chain[k].x - chain[k - 1].x) + Math.abs(chain[k].y - chain[k - 1].y)
          );
          scanDistM += stepTiles * metersPerTile;
        }
        if (scanDistM > safeMaxM && bestK >= 0) break;
        const cPt = chain[k];
        if (hasExistingStopNear(cPt.x, cPt.y)) {
          if (k > i) break;
          continue;
        }
        const ti = idxOf(cPt.x, cPt.y);
        if (gameState.zoneArr[ti] === 0) continue;
        if (tier === 0 && isSurfaceIntersectionTile(gameState, cPt.x, cPt.y)) continue;
        if (
          tier === 0 &&
          (isOnRegionalRailCrossingTile(gameState, cPt.x, cPt.y) ||
            isNearAtGradeRegionalCrossing(gameState, cPt.x, cPt.y, 1))
        ) {
          continue;
        }
        const sc = scoreCandidate(cPt, scanDistM);
        if (sc.score > bestScore) {
          bestScore = sc.score;
          bestK = k;
          bestReason = sc.reason;
        }
        if (scanDistM >= safeMaxM) break;
      }

      if (bestK >= 0) {
        const chosen = chain[bestK];
        placedSet.add(`${chosen.x},${chosen.y}`);
        out.push({
          id: `rec_${tier}_${chosen.x}_${chosen.y}`,
          x: chosen.x,
          y: chosen.y,
          tier,
          layout: defaultLayout,
          score: bestScore,
          reason: bestReason,
        });
        i = bestK;
        distSinceStopM = 0;
      }
    }
  }

  return out;
}
