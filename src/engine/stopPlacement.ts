import {
  GameState,
  RouteServiceType,
  RouteStop,
  TILE_SIZE,
  TileCoord,
  TransitRoute,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isInfraOperational,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import { getArterialTwinTile } from './routing/roadLanesAndStreetcar';
import { getStationsCoveringTile } from './stations';

export type { RowStopCandidate } from './stopRecommender';
export { buildRouteStopsList, computeRecommendedRowStops } from './stopRecommender';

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
