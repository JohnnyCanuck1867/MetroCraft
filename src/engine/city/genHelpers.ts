import {
  AirportFenceEdge,
  GRID_H,
  GRID_W,
  GameState,
  RegionalCrossingType,
  TileCoord,
  TOTAL_TILES,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import type { ConnectorStub } from './macroReservation';

export function idxOf(x: number, y: number): number {
  return y * GRID_W + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRID_W && y >= 0 && y < GRID_H;
}

export function mulberry32(a: number): () => number {
  let state = a >>> 0;
  return function () {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeCityPopulation(zoneArr: number[], densityArr: number[]): number {
  let pop = 0;
  for (let i = 0; i < TOTAL_TILES; i++) {
    const z = zoneArr[i];
    const d = densityArr[i];
    if (z === 2) {
      pop += d === 3 ? 420 : d === 2 ? 190 : 75;
    } else if (z === 3) {
      pop += d === 3 ? 110 : 40;
    }
  }
  return Math.max(85000, pop);
}

export function computeWaterFerryPath(
  zoneArr: number[],
  startDock: TileCoord,
  endDock: TileCoord
): { path: TileCoord[]; isSightseeingLoop: boolean } {
  const key = (x: number, y: number) => y * GRID_W + x;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const startWater: TileCoord[] = [];
  for (const [dx, dy] of dirs) {
    const nx = startDock.x + dx;
    const ny = startDock.y + dy;
    if (inBounds(nx, ny) && zoneArr[idxOf(nx, ny)] === 0) {
      startWater.push({ x: nx, y: ny });
    }
  }

  const endWaterSet = new Set<number>();
  for (const [dx, dy] of dirs) {
    const nx = endDock.x + dx;
    const ny = endDock.y + dy;
    if (inBounds(nx, ny) && zoneArr[idxOf(nx, ny)] === 0) {
      endWaterSet.add(key(nx, ny));
    }
  }

  if (startWater.length > 0 && endWaterSet.size > 0) {
    const queue: TileCoord[] = [...startWater];
    const parent = new Map<number, number | null>();
    for (const sw of startWater) parent.set(key(sw.x, sw.y), null);

    let hitKey: number | null = null;
    let head = 0;
    while (head < queue.length && head < 12000) {
      const cur = queue[head++];
      const ck = key(cur.x, cur.y);
      if (endWaterSet.has(ck)) {
        hitKey = ck;
        break;
      }
      for (const [dx, dy] of dirs) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!inBounds(nx, ny)) continue;
        const nk = key(nx, ny);
        if (parent.has(nk)) continue;
        if (zoneArr[idxOf(nx, ny)] !== 0) continue;
        parent.set(nk, ck);
        queue.push({ x: nx, y: ny });
      }
    }

    if (hitKey !== null) {
      const waterChain: TileCoord[] = [];
      let curK: number | null = hitKey;
      while (curK !== null) {
        const cx = curK % GRID_W;
        const cy = Math.floor(curK / GRID_W);
        waterChain.unshift({ x: cx, y: cy });
        curK = parent.get(curK) ?? null;
      }

      // String-pull open-water waypoints via line-of-sight checks so ferries travel directly/smoothly without 90-degree steps
      const isClearWaterSegment = (a: TileCoord, b: TileCoord): boolean => {
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(4, Math.ceil(dist * 4));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const sx = a.x + 0.5 + (b.x - a.x) * t;
          const sy = a.y + 0.5 + (b.y - a.y) * t;
          const tx = Math.floor(sx);
          const ty = Math.floor(sy);
          if (!inBounds(tx, ty) || zoneArr[idxOf(tx, ty)] !== 0) return false;
        }
        return true;
      };

      const pulled: TileCoord[] = [];
      if (waterChain.length > 0) {
        let anchor = 0;
        pulled.push(waterChain[0]);
        while (anchor < waterChain.length - 1) {
          let farthest = anchor + 1;
          for (let j = waterChain.length - 1; j > anchor + 1; j--) {
            if (isClearWaterSegment(waterChain[anchor], waterChain[j])) {
              farthest = j;
              break;
            }
          }
          pulled.push(waterChain[farthest]);
          anchor = farthest;
        }
      }

      // For a direct single-leg crossing over wide harbour water, add a gentle curved channel midpoint when clear
      if (pulled.length === 2) {
        const a = pulled[0];
        const b = pulled[1];
        const span = Math.hypot(b.x - a.x, b.y - a.y);
        if (span >= 5.5) {
          const ux = (b.x - a.x) / span;
          const uy = (b.y - a.y) / span;
          const bow = Math.min(2.2, span * 0.14);
          for (const sign of [1, -1]) {
            const mx = Math.round((a.x + b.x) * 0.5 - uy * bow * sign);
            const my = Math.round((a.y + b.y) * 0.5 + ux * bow * sign);
            const mid = { x: mx, y: my };
            if (
              inBounds(mx, my) &&
              zoneArr[idxOf(mx, my)] === 0 &&
              isClearWaterSegment(a, mid) &&
              isClearWaterSegment(mid, b)
            ) {
              pulled.splice(1, 0, mid);
              break;
            }
          }
        }
      }

      return {
        path: [startDock, ...pulled, endDock],
        isSightseeingLoop: false,
      };
    }
  }

  const loop: TileCoord[] = [startDock];
  const sw = startWater[0] ?? { x: startDock.x, y: Math.min(GRID_H - 2, startDock.y + 1) };
  const radius = 5;
  const candidates: TileCoord[] = [
    { x: sw.x, y: sw.y },
    { x: sw.x + radius, y: sw.y + 3 },
    { x: sw.x + radius, y: sw.y + 7 },
    { x: sw.x - radius, y: sw.y + 7 },
    { x: sw.x - radius, y: sw.y + 3 },
    { x: sw.x, y: sw.y },
  ];
  for (const pt of candidates) {
    if (inBounds(pt.x, pt.y) && zoneArr[idxOf(pt.x, pt.y)] === 0) {
      loop.push(pt);
    }
  }
  loop.push(startDock);
  return { path: loop, isSightseeingLoop: true };
}

export const BFS_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface CityGridBuffers {
  cityName: string;
  rng: () => number;
  dtX: number;
  dtY: number;
  zoneArr: number[];
  densityArr: number[];
  roadTierArr: number[];
  roadGradeArr: number[];
  roadAxisArr: string[];
  regionalRowArr: number[];
  elevArr: number[];
  demandArr: number[];
  congArr: number[];
  accArr: number[];
  todArr: number[];
  islandTileSet: Set<number>;
  airportTileSet: Set<number>;
  airportClearwaySet?: Set<number>;
  airportApproachSet?: Set<number>;
  universityTileSet: Set<number>;
  portTileSet: Set<number>;
  airportFrontageSet: Set<number>;
  portFrontageSet: Set<number>;
  highwayBufferSet?: Set<number>;
  midfieldLoopCellSet?: Set<number>;
  oneWayRoadDirs?: Record<string, 'N' | 'S' | 'E' | 'W'>;
  airportFenceEdges?: AirportFenceEdge[];
  bridges: { x: number; y: number; axis: string; tier: number }[];
  hStreetNames: string[];
  vStreetNames: string[];
  highwayNames: Record<string, string>;
  shuffledStreets: string[];
  isPreRoadPhase?: boolean;
  reservationMask?: Uint8Array;
  connectorStubs?: ConnectorStub[];
  plannedHighways?: {
    hY: number;
    vX: number;
    vMaxY: number;
    rampXs?: number[];
    rampYs?: number[];
    hYByX?: Int16Array;
    vXByY?: Int16Array;
  };
  plannedArterials?: {
    hYs: number[];
    vXs: number[];
  };
  getBayShoreY?: (x: number) => number;
}

export function markAxis(roadAxisArr: string[], i: number, axis: 'H' | 'V'): void {
  if (roadAxisArr[i] === 'X') return;
  if ((axis === 'H' && roadAxisArr[i] === 'V') || (axis === 'V' && roadAxisArr[i] === 'H')) {
    roadAxisArr[i] = 'X';
  } else {
    roadAxisArr[i] = axis;
  }
}

export function hasRoadAdjacentEdge(
  roadTierArr: number[],
  px: number,
  py: number,
  pw: number,
  ph: number
): boolean {
  let nRoads = 0;
  let sRoads = 0;
  let wRoads = 0;
  let eRoads = 0;
  for (let dx = 0; dx < pw; dx++) {
    if (inBounds(px + dx, py - 1)) {
      const t = roadTierArr[idxOf(px + dx, py - 1)];
      if (isSurfaceRoadTier(t)) nRoads++;
    }
    if (inBounds(px + dx, py + ph)) {
      const t = roadTierArr[idxOf(px + dx, py + ph)];
      if (isSurfaceRoadTier(t)) sRoads++;
    }
  }
  for (let dy = 0; dy < ph; dy++) {
    if (inBounds(px - 1, py + dy)) {
      const t = roadTierArr[idxOf(px - 1, py + dy)];
      if (isSurfaceRoadTier(t)) wRoads++;
    }
    if (inBounds(px + pw, py + dy)) {
      const t = roadTierArr[idxOf(px + pw, py + dy)];
      if (isSurfaceRoadTier(t)) eRoads++;
    }
  }
  return nRoads === pw || sRoads === pw || wRoads === ph || eRoads === ph;
}

export function hasParallelSurfaceRoadNeighbor(
  roadTierArr: number[],
  roadAxisArr: string[],
  tx: number,
  ty: number,
  axis: 'H' | 'V'
): boolean {
  if (axis === 'H') {
    for (const ny of [ty - 1, ty + 1]) {
      if (!inBounds(tx, ny)) continue;
      const ni = idxOf(tx, ny);
      if (
        isSurfaceRoadTier(roadTierArr[ni]) &&
        (roadAxisArr[ni] === 'H' || roadAxisArr[ni] === 'X')
      ) {
        return true;
      }
    }
  } else {
    for (const nx of [tx - 1, tx + 1]) {
      if (!inBounds(nx, ty)) continue;
      const ni = idxOf(nx, ty);
      if (
        isSurfaceRoadTier(roadTierArr[ni]) &&
        (roadAxisArr[ni] === 'V' || roadAxisArr[ni] === 'X')
      ) {
        return true;
      }
    }
  }
  return false;
}

export function pruneDeadEndStreets(buf: CityGridBuffers): void {
  const { roadTierArr, roadGradeArr, roadAxisArr, airportFrontageSet, portFrontageSet } = buf;
  let prunedAny = true;
  let prunePass = 0;
  while (prunedAny && prunePass < 10) {
    prunedAny = false;
    prunePass++;
    for (let y = 1; y < GRID_H - 1; y++) {
      for (let x = 1; x < GRID_W - 1; x++) {
        const i = idxOf(x, y);
        const rt = roadTierArr[i];
        if (rt !== 1 && rt !== 2) continue;
        if (airportFrontageSet.has(i) || portFrontageSet.has(i)) continue;
        let surfNbrs = 0;
        for (const [dx, dy] of BFS_DIRS) {
          const ni = idxOf(x + dx, y + dy);
          const nt = roadTierArr[ni];
          const ng = roadGradeArr[ni];
          if (
            isSurfaceRoadTier(nt) ||
            (nt === 5 && ((ng === 1 && dy === 0) || (ng === 2 && dx === 0)))
          ) {
            surfNbrs++;
          }
        }
        if (surfNbrs <= 1) {
          roadTierArr[i] = 0;
          roadAxisArr[i] = '';
          roadGradeArr[i] = 0;
          prunedAny = true;
        }
      }
    }
  }
}

export function recomputeSurfaceRoadAxes(buf: CityGridBuffers): void {
  const { roadTierArr, roadGradeArr, roadAxisArr } = buf;
  const prevAxes = roadAxisArr.slice();
  const hasRealDir = (
    x: number,
    y: number,
    dx: number,
    dy: number,
    targetAxis: 'H' | 'V',
    overpassGrade: number
  ): boolean => {
    for (let step = 1; step <= 2; step++) {
      const nx = x + dx * step;
      const ny = y + dy * step;
      if (!inBounds(nx, ny)) return false;
      const nti = idxOf(nx, ny);
      const nt = roadTierArr[nti];
      if (nt === 5 && roadGradeArr[nti] === overpassGrade) return true;
      if (!isSurfaceRoadTier(nt)) return false;
      const na = prevAxes[nti];
      if (na === targetAxis) return true;
      if (na !== 'X') return false;
    }
    return false;
  };

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      const rt = roadTierArr[i];
      if (!isSurfaceRoadTier(rt)) continue;
      const hasH =
        hasRealDir(x, y, -1, 0, 'H', 1) || hasRealDir(x, y, 1, 0, 'H', 1);
      const hasV =
        hasRealDir(x, y, 0, -1, 'V', 2) || hasRealDir(x, y, 0, 1, 'V', 2);
      if (hasH && hasV) {
        roadAxisArr[i] = 'X';
      } else if (hasH) {
        roadAxisArr[i] = 'H';
      } else if (hasV) {
        roadAxisArr[i] = 'V';
      } else {
        roadAxisArr[i] = prevAxes[i] === 'X' ? '' : prevAxes[i];
      }
    }
  }
}

export function findNonRoadParcel(
  buf: CityGridBuffers,
  targetX: number,
  targetY: number,
  avoidCoords: { x: number; y: number }[] = [],
  minSpacing = 2,
  allowPark = false,
  requireSurfaceRoadAccess = false,
  avoidRegionalRow = true
): TileCoord {
  const {
    zoneArr,
    roadTierArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    airportApproachSet,
    universityTileSet,
    portTileSet,
    highwayBufferSet,
    midfieldLoopCellSet,
    reservationMask,
  } = buf;
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));
  for (let r = 0; r <= 18; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = targetX + dx;
        const cy = targetY + dy;
        if (!inBounds(cx, cy)) continue;
        const ci = idxOf(cx, cy);
        if (zoneArr[ci] === 0 || roadTierArr[ci] > 0) continue;
        if (!allowPark && zoneArr[ci] === 5) continue;
        if (avoidRegionalRow && regionalRowArr[ci] > 0) continue;
        if (
          airportTileSet.has(ci) ||
          airportClearwaySet?.has(ci) ||
          airportApproachSet?.has(ci) ||
          universityTileSet.has(ci) ||
          portTileSet.has(ci) ||
          highwayBufferSet?.has(ci) ||
          midfieldLoopCellSet?.has(ci)
        ) {
          continue;
        }
        if (reservationMask && (reservationMask[ci] & ((1 << 2) | (1 << 3) | (1 << 6) | (1 << 7))) !== 0) {
          continue;
        }
        if (requireSurfaceRoadAccess && hasAnyRoad) {
          let touchesSurface = false;
          for (const [rx, ry] of BFS_DIRS) {
            if (!inBounds(cx + rx, cy + ry)) continue;
            const rt = roadTierArr[idxOf(cx + rx, cy + ry)];
            if (isSurfaceRoadTier(rt)) {
              touchesSurface = true;
              break;
            }
          }
          if (!touchesSurface) continue;
        }
        if (avoidCoords.some((p) => Math.hypot(p.x - cx, p.y - cy) < minSpacing)) continue;
        return { x: cx, y: cy };
      }
    }
  }
  return {
    x: Math.max(2, Math.min(GRID_W - 3, targetX)),
    y: Math.max(2, Math.min(GRID_H - 3, targetY)),
  };
}

/**
 * Deterministically classify every Regional Rail / Road crossing cluster:
 * - Highways (tier 5/6), 6-lane arterials (tier 4), and dense/downtown cores forbid at-grade level crossings
 *   (classified as 'road_overpass' or 'rail_overpass').
 * - Low to low-medium density outer zones on local/collector/4-lane streets may spawn as 'at_grade'.
 */
export function classifyRegionalCrossings(input: {
  zoneArr: number[];
  densityArr: number[];
  roadTierArr: number[];
  regionalRowArr: number[];
  dtX?: number;
  dtY?: number;
}): Record<string, RegionalCrossingType> {
  const {
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    dtX = Math.floor(GRID_W * 0.48),
    dtY = Math.floor(GRID_H * 0.62),
  } = input;

  const crossings: Record<string, RegionalCrossingType> = {};
  const visited = new Uint8Array(TOTAL_TILES);

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const startIdx = idxOf(x, y);
      if (visited[startIdx]) continue;
      if (roadTierArr[startIdx] <= 0 || (regionalRowArr[startIdx] ?? 0) === 0) continue;

      // Collect 8-connected crossing cluster so twin arterial lanes share the exact same grade type
      const cluster: TileCoord[] = [];
      const queue: TileCoord[] = [{ x, y }];
      visited[startIdx] = 1;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        cluster.push(cur);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cur.x + dx;
            const ny = cur.y + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (visited[ni]) continue;
            if (roadTierArr[ni] > 0 && (regionalRowArr[ni] ?? 0) > 0) {
              visited[ni] = 1;
              queue.push({ x: nx, y: ny });
            }
          }
        }
      }

      let maxRoadTier = 0;
      let minDistDt = Infinity;
      let adjDensSum = 0;
      let adjDensCount = 0;
      let maxAdjDens = 0;
      let nearCivicOrCommDense = false;

      for (const ct of cluster) {
        const cti = idxOf(ct.x, ct.y);
        if (roadTierArr[cti] > maxRoadTier) maxRoadTier = roadTierArr[cti];
        const dDt = Math.hypot(ct.x - dtX, ct.y - dtY);
        if (dDt < minDistDt) minDistDt = dDt;

        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = ct.x + dx;
            const ny = ct.y + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (roadTierArr[ni] > 0) continue;
            const nz = zoneArr[ni];
            if (nz === 0 || nz === 5) continue;
            const nd = densityArr[ni] || 0;
            adjDensSum += nd;
            adjDensCount++;
            if (nd > maxAdjDens) maxAdjDens = nd;
            if (nz === 6 || (nz === 3 && nd >= 2)) nearCivicOrCommDense = true;
          }
        }
      }

      const avgAdjDens = adjDensCount > 0 ? adjDensSum / adjDensCount : 0;
      const anchor = cluster[0];
      const hash = ((anchor.x * 73856093) ^ (anchor.y * 19349663)) >>> 0;

      let crossingType: RegionalCrossingType = 'at_grade';
      if (maxRoadTier === 5 || maxRoadTier === 6) {
        // Highways stay cleanly grade-separated on highway overpass
        crossingType = 'road_overpass';
      } else if (maxRoadTier === 4 || maxRoadTier === 8) {
        // 6-lane arterials & 2-tile 80 km/h major concessions are always grade-separated
        crossingType = 'road_overpass';
      } else if (
        minDistDt <= 30 ||
        nearCivicOrCommDense ||
        maxAdjDens >= 3 ||
        avgAdjDens >= 1.95
      ) {
        // Densely packed / downtown / commercial corridors forbid at-grade level crossings
        crossingType = maxRoadTier <= 2 && hash % 10 < 5 ? 'rail_overpass' : 'road_overpass';
      } else {
        // Low to low-medium outer areas allow at-grade level crossings (or overpass on busy tier 3/7)
        crossingType =
          (maxRoadTier === 3 || maxRoadTier === 7) && avgAdjDens >= 1.35 && hash % 3 === 0
            ? 'road_overpass'
            : 'at_grade';
      }

      for (const ct of cluster) {
        crossings[`${ct.x},${ct.y}`] = crossingType;
      }
    }
  }

  return crossings;
}

export function getRegionalCrossingTypeAt(
  gameState: Pick<
    GameState,
    'regionalRowArr' | 'roadTierArr' | 'zoneArr' | 'densityArr' | 'regionalCrossings'
  >,
  tx: number,
  ty: number
): RegionalCrossingType | null {
  if (!inBounds(tx, ty)) return null;
  const ti = idxOf(tx, ty);
  if ((gameState.regionalRowArr?.[ti] ?? 0) === 0 || gameState.roadTierArr[ti] <= 0) {
    return null;
  }
  const key = `${tx},${ty}`;
  const stored = gameState.regionalCrossings?.[key];
  if (stored) return stored;

  // Fallback classification for legacy saves without stored regionalCrossings map
  const rt = gameState.roadTierArr[ti];
  if (rt === 4 || rt === 5 || rt === 6 || rt === 8) return 'road_overpass';
  const dtX = Math.floor(GRID_W * 0.48);
  const dtY = Math.floor(GRID_H * 0.62);
  if (Math.hypot(tx - dtX, ty - dtY) <= 30) return 'road_overpass';
  const d = gameState.densityArr?.[ti] ?? 0;
  if (d >= 3) return 'road_overpass';
  return 'at_grade';
}

export function isAtGradeRegionalCrossingTile(
  gameState: Pick<
    GameState,
    'regionalRowArr' | 'roadTierArr' | 'zoneArr' | 'densityArr' | 'regionalCrossings'
  >,
  tx: number,
  ty: number
): boolean {
  return getRegionalCrossingTypeAt(gameState, tx, ty) === 'at_grade';
}

export function isOnRegionalRailCrossingTile(
  gameState: Pick<GameState, 'regionalRowArr' | 'zoneArr'>,
  tx: number,
  ty: number
): boolean {
  if (!inBounds(tx, ty)) return false;
  const ti = idxOf(tx, ty);
  return (gameState.regionalRowArr?.[ti] ?? 0) > 0 && gameState.zoneArr[ti] !== 6;
}

export function isNearAtGradeRegionalCrossing(
  gameState: Pick<
    GameState,
    'regionalRowArr' | 'roadTierArr' | 'zoneArr' | 'densityArr' | 'regionalCrossings'
  >,
  tx: number,
  ty: number,
  distTiles = 1
): boolean {
  for (let dy = -distTiles; dy <= distTiles; dy++) {
    for (let dx = -distTiles; dx <= distTiles; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > distTiles) continue;
      if (isAtGradeRegionalCrossingTile(gameState, tx + dx, ty + dy)) return true;
    }
  }
  return false;
}

export function cleanDividedArterialPairsAndTransitions(buf: CityGridBuffers): void {
  const {
    zoneArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
    airportFrontageSet,
    portFrontageSet,
  } = buf;

  const isDiv = (x: number, y: number): boolean =>
    inBounds(x, y) && isDividedTwoTileRoadTier(roadTierArr[idxOf(x, y)]);

  const clearRoadTile = (x: number, y: number) => {
    const ti = idxOf(x, y);
    if (airportFrontageSet.has(ti) || portFrontageSet.has(ti)) return;
    roadTierArr[ti] = 0;
    roadAxisArr[ti] = '';
    roadGradeArr[ti] = 0;
  };

  // Pass 1: Remove orphan single-tile 2-tile-tier nubs at shorelines/borders so divided roads terminate symmetrically
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) {
        const ti = idxOf(x, y);
        const rt = roadTierArr[ti];
        if (!isDividedTwoTileRoadTier(rt)) continue;
        const axis = roadAxisArr[ti];
        const hasDivTwinH = isDiv(x, y - 1) || isDiv(x, y + 1);
        const hasDivTwinV = isDiv(x - 1, y) || isDiv(x + 1, y);
        if (hasDivTwinH || hasDivTwinV) continue;

        if (axis === 'V') {
          const nRoad = y > 0 && isSurfaceRoadTier(roadTierArr[idxOf(x, y - 1)]);
          const sRoad = y + 1 < GRID_H && isSurfaceRoadTier(roadTierArr[idxOf(x, y + 1)]);
          const wWater = x > 0 && zoneArr[idxOf(x - 1, y)] === 0;
          const eWater = x + 1 < GRID_W && zoneArr[idxOf(x + 1, y)] === 0;
          if (!nRoad || !sRoad || wWater || eWater) {
            clearRoadTile(x, y);
          } else {
            roadTierArr[ti] = 2;
          }
        } else if (axis === 'H') {
          const wRoad = x > 0 && isSurfaceRoadTier(roadTierArr[idxOf(x - 1, y)]);
          const eRoad = x + 1 < GRID_W && isSurfaceRoadTier(roadTierArr[idxOf(x + 1, y)]);
          const nWater = y > 0 && zoneArr[idxOf(x, y - 1)] === 0;
          const sWater = y + 1 < GRID_H && zoneArr[idxOf(x, y + 1)] === 0;
          if (!wRoad || !eRoad || nWater || sWater) {
            clearRoadTile(x, y);
          } else {
            roadTierArr[ti] = 2;
          }
        } else {
          const nRoad = y > 0 && isSurfaceRoadTier(roadTierArr[idxOf(x, y - 1)]);
          const sRoad = y + 1 < GRID_H && isSurfaceRoadTier(roadTierArr[idxOf(x, y + 1)]);
          const wRoad = x > 0 && isSurfaceRoadTier(roadTierArr[idxOf(x - 1, y)]);
          const eRoad = x + 1 < GRID_W && isSurfaceRoadTier(roadTierArr[idxOf(x + 1, y)]);
          if ((nRoad && sRoad) || (wRoad && eRoad)) {
            roadTierArr[ti] = 2;
          } else {
            clearRoadTile(x, y);
          }
        }
      }
    }
  }

  // Pass 2: Trim dead-end divided arterial/concession stubs (water, clearway, mid-block) cleanly back to their last cross street
  const trimDeadEndDividedStub = (isHoriz: boolean, x: number, y: number, dir: -1 | 1) => {
    const x0 = x;
    const y0 = y;
    const x1 = isHoriz ? x : x + 1;
    const y1 = isHoriz ? y + 1 : y;
    if (!isDiv(x0, y0) || !isDiv(x1, y1)) return;
    const endX = x0 + (isHoriz ? dir : 0);
    const endY = y0 + (isHoriz ? 0 : dir);
    const end2X = x1 + (isHoriz ? dir : 0);
    const end2Y = y1 + (isHoriz ? 0 : dir);
    // Preserve map-edge outlets reaching off-grid borders
    if (!inBounds(endX, endY) || !inBounds(end2X, end2Y)) return;
    if (roadTierArr[idxOf(endX, endY)] !== 0 || roadTierArr[idxOf(end2X, end2Y)] !== 0) return;

    const stubCoords: [number, number][] = [];
    for (let step = 0; step <= 14; step++) {
      const cx0 = x0 - (isHoriz ? dir * step : 0);
      const cy0 = y0 - (isHoriz ? 0 : dir * step);
      const cx1 = x1 - (isHoriz ? dir * step : 0);
      const cy1 = y1 - (isHoriz ? 0 : dir * step);
      if (!isDiv(cx0, cy0) || !isDiv(cx1, cy1)) break;
      const i0 = idxOf(cx0, cy0);
      const i1 = idxOf(cx1, cy1);
      if (
        airportFrontageSet.has(i0) ||
        portFrontageSet.has(i0) ||
        airportFrontageSet.has(i1) ||
        portFrontageSet.has(i1)
      ) {
        return;
      }
      const hasPerp = isHoriz
        ? (inBounds(cx0, cy0 - 1) && isSurfaceRoadTier(roadTierArr[idxOf(cx0, cy0 - 1)])) ||
          (inBounds(cx1, cy1 + 1) && isSurfaceRoadTier(roadTierArr[idxOf(cx1, cy1 + 1)]))
        : (inBounds(cx0 - 1, cy0) && isSurfaceRoadTier(roadTierArr[idxOf(cx0 - 1, cy0)])) ||
          (inBounds(cx1 + 1, cy1) && isSurfaceRoadTier(roadTierArr[idxOf(cx1 + 1, cy1)]));
      if (hasPerp) {
        if (stubCoords.length > 0) {
          for (const [tx, ty] of stubCoords) clearRoadTile(tx, ty);
        }
        return;
      }
      stubCoords.push([cx0, cy0], [cx1, cy1]);
    }
  };

  for (let trimPass = 0; trimPass < 2; trimPass++) {
    for (let y = 1; y < GRID_H - 1; y++) {
      for (let x = 1; x < GRID_W - 1; x++) {
        if (isDiv(x, y) && isDiv(x + 1, y)) {
          trimDeadEndDividedStub(false, x, y, 1);
          trimDeadEndDividedStub(false, x, y, -1);
        }
        if (isDiv(x, y) && isDiv(x, y + 1)) {
          trimDeadEndDividedStub(true, x, y, 1);
          trimDeadEndDividedStub(true, x, y, -1);
        }
      }
    }
  }

  // Pass 3: Snap mid-block 1<->2 tile width transitions cleanly to cross-street intersections
  const canPaintTwinLand = (
    tx: number,
    ty: number,
    isHoriz: boolean,
    outerSide: -1 | 1
  ): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (
      zoneArr[ti] === 0 ||
      zoneArr[ti] === 5 ||
      regionalRowArr[ti] > 0 ||
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti) ||
      airportFrontageSet.has(ti) ||
      portFrontageSet.has(ti)
    ) {
      return false;
    }
    if (roadTierArr[ti] >= 5) return false;
    // Never paint a twin lane directly parallel-adjacent to another surface road on the outer side
    const ox = tx + (isHoriz ? 0 : outerSide);
    const oy = ty + (isHoriz ? outerSide : 0);
    if (inBounds(ox, oy)) {
      const oi = idxOf(ox, oy);
      if (isSurfaceRoadTier(roadTierArr[oi])) {
        const axNeed = isHoriz ? 'H' : 'V';
        if (roadAxisArr[oi] === axNeed || roadAxisArr[oi] === 'X' || isDiv(ox, oy)) {
          return false;
        }
      }
    }
    return true;
  };

  const snapAxisTransitions = (isHoriz: boolean) => {
    const outerMax = isHoriz ? GRID_H - 1 : GRID_W - 1;
    const innerMax = isHoriz ? GRID_W - 2 : GRID_H - 2;
    const axNeed = isHoriz ? 'H' : 'V';
    for (let b = 1; b < outerMax; b++) {
      for (let p = 1; p < innerMax; p++) {
        const x0 = isHoriz ? p : b;
        const y0 = isHoriz ? b : p;
        const x1 = isHoriz ? p : b + 1;
        const y1 = isHoriz ? b + 1 : p;
        if (!isDiv(x0, y0) || !isDiv(x1, y1)) continue;
        const a0 = roadAxisArr[idxOf(x0, y0)];
        const a1 = roadAxisArr[idxOf(x1, y1)];
        if ((a0 !== axNeed && a0 !== 'X') || (a1 !== axNeed && a1 !== 'X')) continue;
        const divTier = Math.max(3, Math.min(4, roadTierArr[idxOf(x0, y0)]));

        for (const dir of [-1, 1] as const) {
          // Require genuine longitudinal divided corridor depth along -dir on the SAME axis
          let backCorridorDepth = 0;
          for (let s = 1; s <= 4; s++) {
            const bx = x0 - (isHoriz ? dir * s : 0);
            const by = y0 - (isHoriz ? 0 : dir * s);
            const b1x = x1 - (isHoriz ? dir * s : 0);
            const b1y = y1 - (isHoriz ? 0 : dir * s);
            if (!isDiv(bx, by) || !isDiv(b1x, b1y)) break;
            const ba0 = roadAxisArr[idxOf(bx, by)];
            const ba1 = roadAxisArr[idxOf(b1x, b1y)];
            if ((ba0 !== axNeed && ba0 !== 'X') || (ba1 !== axNeed && ba1 !== 'X')) break;
            backCorridorDepth++;
          }
          if (backCorridorDepth < 2) continue;

          const nx0 = x0 + (isHoriz ? dir : 0);
          const ny0 = y0 + (isHoriz ? 0 : dir);
          const nx1 = x1 + (isHoriz ? dir : 0);
          const ny1 = y1 + (isHoriz ? 0 : dir);
          if (!inBounds(nx0, ny0) || !inBounds(nx1, ny1)) continue;

          const tN0 = roadTierArr[idxOf(nx0, ny0)];
          const tN1 = roadTierArr[idxOf(nx1, ny1)];
          const oneIsSingle =
            ((tN0 === 1 || tN0 === 2) && tN1 === 0) ||
            ((tN1 === 1 || tN1 === 2) && tN0 === 0);
          if (!oneIsSingle) continue;

          const singleInLane1 = (tN1 === 1 || tN1 === 2) && tN0 === 0;

          // Always prioritize trimming back short stubs to the previous cross-street first
          let backDist = -1;
          let canTrimBack = true;
          for (let step = 0; step <= 12; step++) {
            const bx0 = x0 - (isHoriz ? dir * step : 0);
            const by0 = y0 - (isHoriz ? 0 : dir * step);
            const bx1 = x1 - (isHoriz ? dir * step : 0);
            const by1 = y1 - (isHoriz ? 0 : dir * step);
            if (!isDiv(bx0, by0) || !isDiv(bx1, by1)) {
              canTrimBack = false;
              break;
            }
            const dropIdx = singleInLane1 ? idxOf(bx0, by0) : idxOf(bx1, by1);
            if (airportFrontageSet.has(dropIdx) || portFrontageSet.has(dropIdx)) {
              canTrimBack = false;
              break;
            }
            const hasCross = isHoriz
              ? (inBounds(bx0, by0 - 1) && isSurfaceRoadTier(roadTierArr[idxOf(bx0, by0 - 1)])) ||
                (inBounds(bx1, by1 + 1) && isSurfaceRoadTier(roadTierArr[idxOf(bx1, by1 + 1)]))
              : (inBounds(bx0 - 1, by0) && isSurfaceRoadTier(roadTierArr[idxOf(bx0 - 1, by0)])) ||
                (inBounds(bx1 + 1, by1) && isSurfaceRoadTier(roadTierArr[idxOf(bx1 + 1, by1)]));
            if (hasCross) {
              backDist = step;
              break;
            }
          }

          if (canTrimBack && backDist >= 1) {
            const narrowTier = Math.max(1, Math.min(2, singleInLane1 ? tN1 : tN0));
            for (let step = 0; step < backDist; step++) {
              const bx0 = x0 - (isHoriz ? dir * step : 0);
              const by0 = y0 - (isHoriz ? 0 : dir * step);
              const bx1 = x1 - (isHoriz ? dir * step : 0);
              const by1 = y1 - (isHoriz ? 0 : dir * step);
              if (singleInLane1) {
                clearRoadTile(bx0, by0);
                roadTierArr[idxOf(bx1, by1)] = narrowTier;
              } else {
                clearRoadTile(bx1, by1);
                roadTierArr[idxOf(bx0, by0)] = narrowTier;
              }
            }
            continue;
          }

          // Otherwise try extending forward strictly up to 4 tiles if safely landing on an existing cross street
          let extDist = -1;
          let extValid = true;
          const outerSide: -1 | 1 = singleInLane1 ? -1 : 1;
          for (let step = 1; step <= 4; step++) {
            const cx0 = x0 + (isHoriz ? dir * step : 0);
            const cy0 = y0 + (isHoriz ? 0 : dir * step);
            const cx1 = x1 + (isHoriz ? dir * step : 0);
            const cy1 = y1 + (isHoriz ? 0 : dir * step);
            if (!inBounds(cx0, cy0) || !inBounds(cx1, cy1)) {
              extValid = false;
              break;
            }
            const cKeep = singleInLane1 ? idxOf(cx1, cy1) : idxOf(cx0, cy0);
            const cAddX = singleInLane1 ? cx0 : cx1;
            const cAddY = singleInLane1 ? cy0 : cy1;
            if (!isSurfaceRoadTier(roadTierArr[cKeep])) {
              extValid = false;
              break;
            }
            if (!canPaintTwinLand(cAddX, cAddY, isHoriz, outerSide)) {
              extValid = false;
              break;
            }
            const cKeepX = singleInLane1 ? cx1 : cx0;
            const cKeepY = singleInLane1 ? cy1 : cy0;
            const hasCross = isHoriz
              ? (inBounds(cKeepX, cKeepY - 1) && isSurfaceRoadTier(roadTierArr[idxOf(cKeepX, cKeepY - 1)]) && cKeepY - 1 !== (singleInLane1 ? cy0 : cy1)) ||
                (inBounds(cKeepX, cKeepY + 1) && isSurfaceRoadTier(roadTierArr[idxOf(cKeepX, cKeepY + 1)]) && cKeepY + 1 !== (singleInLane1 ? cy0 : cy1))
              : (inBounds(cKeepX - 1, cKeepY) && isSurfaceRoadTier(roadTierArr[idxOf(cKeepX - 1, cKeepY)]) && cKeepX - 1 !== (singleInLane1 ? cx0 : cx1)) ||
                (inBounds(cKeepX + 1, cKeepY) && isSurfaceRoadTier(roadTierArr[idxOf(cKeepX + 1, cKeepY)]) && cKeepX + 1 !== (singleInLane1 ? cx0 : cx1));
            if (hasCross) {
              extDist = step;
              break;
            }
          }

          if (extValid && extDist >= 1) {
            for (let step = 1; step <= extDist; step++) {
              const cx0 = x0 + (isHoriz ? dir * step : 0);
              const cy0 = y0 + (isHoriz ? 0 : dir * step);
              const cx1 = x1 + (isHoriz ? dir * step : 0);
              const cy1 = y1 + (isHoriz ? 0 : dir * step);
              const i0 = idxOf(cx0, cy0);
              const i1 = idxOf(cx1, cy1);
              if (roadTierArr[i0] < divTier) roadTierArr[i0] = divTier;
              if (roadTierArr[i1] < divTier) roadTierArr[i1] = divTier;
              markAxis(roadAxisArr, i0, isHoriz ? 'H' : 'V');
              markAxis(roadAxisArr, i1, isHoriz ? 'H' : 'V');
            }
          }
        }
      }
    }
  };

  snapAxisTransitions(true);
  snapAxisTransitions(false);
}
