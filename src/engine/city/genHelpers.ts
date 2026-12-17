import {
  GRID_H,
  GRID_W,
  GameState,
  RegionalCrossingType,
  TileCoord,
  TOTAL_TILES,
  isSurfaceRoadTier,
} from '../../types/game';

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
  universityTileSet: Set<number>;
  portTileSet: Set<number>;
  airportFrontageSet: Set<number>;
  portFrontageSet: Set<number>;
  bridges: { x: number; y: number; axis: string; tier: number }[];
  hStreetNames: string[];
  vStreetNames: string[];
  highwayNames: Record<string, string>;
  shuffledStreets: string[];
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
  const { zoneArr, roadTierArr, regionalRowArr, airportTileSet, universityTileSet, portTileSet } = buf;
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
        if (airportTileSet.has(ci) || universityTileSet.has(ci) || portTileSet.has(ci)) continue;
        if (requireSurfaceRoadAccess) {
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
