import {
  AirportFenceEdge,
  GRID_H,
  GRID_W,
  TileCoord,
  TOTAL_TILES,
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
