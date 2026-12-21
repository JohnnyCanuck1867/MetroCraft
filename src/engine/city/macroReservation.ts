import {
  GRID_H,
  GRID_W,
  TOTAL_TILES,
  isConcessionRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';

export const MASK_WATER = 1 << 0;
export const MASK_ISLAND = 1 << 1;
export const MASK_MACRO_HARD = 1 << 2;
export const MASK_CLEARWAY = 1 << 3;
export const MASK_MACRO_FRONTAGE = 1 << 4;
export const MASK_RAIL_CORRIDOR = 1 << 5;
export const MASK_RAIL_STATION = 1 << 6;
export const MASK_SUPER_PARCEL = 1 << 7;

export type ConnectorSource =
  | 'airport_parkway'
  | 'airport_curb'
  | 'union_hub'
  | 'regional_station'
  | 'university'
  | 'port'
  | 'ferry'
  | 'marina';

export interface ConnectorStub {
  id: string;
  source: ConnectorSource;
  x: number;
  y: number;
  dirX: -1 | 0 | 1;
  dirY: -1 | 0 | 1;
  axis: 'H' | 'V';
  tier: number;
  allowConnectToLocal?: boolean;
  protectAsAirportFrontage?: boolean;
  protectAsPortFrontage?: boolean;
  twinDx?: -1 | 0 | 1;
  twinDy?: -1 | 0 | 1;
}

export function createReservationMask(
  zoneArr: number[],
  islandTileSet: Set<number>
): Uint8Array {
  const mask = new Uint8Array(TOTAL_TILES);
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (zoneArr[i] === 0) mask[i] |= MASK_WATER;
    else if (islandTileSet.has(i)) mask[i] |= MASK_ISLAND;
  }
  return mask;
}

export function ensureReservationState(buf: CityGridBuffers): {
  mask: Uint8Array;
  stubs: ConnectorStub[];
} {
  if (!buf.reservationMask) {
    buf.reservationMask = createReservationMask(buf.zoneArr, buf.islandTileSet);
  }
  if (!buf.connectorStubs) {
    buf.connectorStubs = [];
  }
  return { mask: buf.reservationMask, stubs: buf.connectorStubs };
}

export function markRectOnMask(
  mask: Uint8Array,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  flag: number
): void {
  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      const tx = rx + dx;
      const ty = ry + dy;
      if (inBounds(tx, ty)) {
        mask[idxOf(tx, ty)] |= flag;
      }
    }
  }
}

export function markSetOnMask(
  mask: Uint8Array,
  tileSet: Set<number> | undefined,
  flag: number
): void {
  if (!tileSet) return;
  for (const ti of tileSet) {
    if (ti >= 0 && ti < mask.length) {
      mask[ti] |= flag;
    }
  }
}

export function hasMaskFlag(
  mask: Uint8Array | undefined,
  ti: number,
  flags: number
): boolean {
  if (!mask || ti < 0 || ti >= mask.length) return false;
  return (mask[ti] & flags) !== 0;
}

export function isHardReservedForRoad(
  buf: CityGridBuffers,
  tx: number,
  ty: number,
  options?: { allowClearwayFrontage?: boolean; allowBridgeWater?: boolean }
): boolean {
  if (!inBounds(tx, ty)) return true;
  const ti = idxOf(tx, ty);
  const { mask } = ensureReservationState(buf);
  const m = mask[ti];
  if (!options?.allowBridgeWater && (m & (MASK_WATER | MASK_ISLAND)) !== 0) {
    return true;
  }
  if ((m & (MASK_MACRO_HARD | MASK_RAIL_STATION | MASK_SUPER_PARCEL)) !== 0) {
    return true;
  }
  if (!options?.allowClearwayFrontage && (m & MASK_CLEARWAY) !== 0) {
    return true;
  }
  return false;
}

/**
 * Checks how many consecutive Regional Rail corridor tiles a road along `axis`
 * would occupy around `(tx, ty)`. Crossings of `1..3` consecutive tiles are valid
 * (adapted into overpasses/underpasses/level crossings), whereas `>= 4` indicates
 * a longitudinal track-bed overlap that should shift +-1..2 tiles.
 */
export function getConsecutiveRailOverlapLen(
  buf: CityGridBuffers,
  tx: number,
  ty: number,
  axis: 'H' | 'V',
  maxScan = 4
): number {
  const { regionalRowArr } = buf;
  if (!inBounds(tx, ty) || (regionalRowArr[idxOf(tx, ty)] ?? 0) === 0) return 0;
  const dx = axis === 'H' ? 1 : 0;
  const dy = axis === 'V' ? 1 : 0;
  let run = 1;
  for (const dir of [-1, 1] as const) {
    for (let s = 1; s <= maxScan; s++) {
      const nx = tx + dx * dir * s;
      const ny = ty + dy * dir * s;
      if (!inBounds(nx, ny)) break;
      if ((regionalRowArr[idxOf(nx, ny)] ?? 0) > 0) {
        run++;
      } else {
        break;
      }
    }
  }
  return run;
}

export function canBridgeWaterSpanForBuf(
  buf: CityGridBuffers,
  x: number,
  y: number,
  axis: 'H' | 'V',
  allowCrossingExisting = false
): boolean {
  const { zoneArr, roadTierArr, roadAxisArr, islandTileSet } = buf;
  const dx = axis === 'H' ? 1 : 0;
  const dy = axis === 'V' ? 1 : 0;
  const px = axis === 'H' ? 0 : 1;
  const py = axis === 'H' ? 1 : 0;

  const hasPerpWaterBridgeNear = (wx: number, wy: number): boolean => {
    const wi = idxOf(wx, wy);
    if (roadTierArr[wi] > 0 && roadAxisArr[wi] !== axis) {
      return true;
    }
    for (const side of [-1, 1] as const) {
      const fx = wx + px * side;
      const fy = wy + py * side;
      if (!inBounds(fx, fy)) continue;
      const fi = idxOf(fx, fy);
      if (zoneArr[fi] === 0 && roadTierArr[fi] > 0 && roadAxisArr[fi] !== axis) {
        return true;
      }
    }
    return false;
  };

  if (!allowCrossingExisting && zoneArr[idxOf(x, y)] === 0 && hasPerpWaterBridgeNear(x, y)) {
    return false;
  }

  let span = 1;
  let sideALand = false;
  let sideBLand = false;
  for (let s = 1; s <= 15; s++) {
    const nx = x - dx * s;
    const ny = y - dy * s;
    if (!inBounds(nx, ny)) break;
    const ni = idxOf(nx, ny);
    if (zoneArr[ni] !== 0) {
      sideALand = !islandTileSet.has(ni);
      break;
    }
    if (!allowCrossingExisting && hasPerpWaterBridgeNear(nx, ny)) return false;
    span++;
  }
  for (let s = 1; s <= 15; s++) {
    const nx = x + dx * s;
    const ny = y + dy * s;
    if (!inBounds(nx, ny)) break;
    const ni = idxOf(nx, ny);
    if (zoneArr[ni] !== 0) {
      sideBLand = !islandTileSet.has(ni);
      break;
    }
    if (!allowCrossingExisting && hasPerpWaterBridgeNear(nx, ny)) return false;
    span++;
  }
  return sideALand && sideBLand && span <= 14;
}

function hasUnownedParallelRoadBeside(
  buf: CityGridBuffers,
  tx: number,
  ty: number,
  axis: 'H' | 'V'
): boolean {
  const { roadTierArr, airportFrontageSet, portFrontageSet } = buf;
  const px = axis === 'H' ? 0 : 1;
  const py = axis === 'H' ? 1 : 0;
  for (const side of [-1, 1] as const) {
    const ax = tx + px * side;
    const ay = ty + py * side;
    if (!inBounds(ax, ay)) continue;
    const ai = idxOf(ax, ay);
    if (
      isSurfaceRoadTier(roadTierArr[ai]) &&
      !airportFrontageSet.has(ai) &&
      !portFrontageSet.has(ai)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Connects a Phase 1A ConnectorStub portal back into the main surface road network
 * using the exact road tier carried by the stub (`stub.tier`), preferring a straight
 * extension or minimal-turn orthogonal L-bend without hugging parallel roads.
 */
export function connectStubToMainNetwork(
  buf: CityGridBuffers,
  stub: ConnectorStub,
  options?: { straightRayOnly?: boolean; maxSteps?: number }
): boolean {
  const {
    zoneArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
    airportFrontageSet,
    portFrontageSet,
    hStreetNames,
    vStreetNames,
  } = buf;
  const { mask } = ensureReservationState(buf);

  const targetMinTier = stub.allowConnectToLocal ? 1 : 2;
  const stubIdx = inBounds(stub.x, stub.y) ? idxOf(stub.x, stub.y) : -1;
  if (stubIdx < 0) return false;

  const isOwnedFrontage = (ti: number): boolean =>
    airportFrontageSet.has(ti) || portFrontageSet.has(ti);

  const isTargetSurfaceRoad = (ti: number): boolean => {
    const rt = roadTierArr[ti];
    if (!isSurfaceRoadTier(rt) || rt < targetMinTier) return false;
    if (isOwnedFrontage(ti)) return false;
    if (isConcessionRoadTier(rt) && stub.tier < 3) return false;
    return true;
  };

  const twinDx = stub.twinDx ?? 0;
  const twinDy = stub.twinDy ?? 0;
  const isTwinStub = twinDx !== 0 || twinDy !== 0;

  const stubTouchingTarget = (): boolean => {
    if (isTwinStub && (stub.dirX !== 0 || stub.dirY !== 0)) {
      const fx = stub.x + stub.dirX;
      const fy = stub.y + stub.dirY;
      const f2x = fx + twinDx;
      const f2y = fy + twinDy;
      const hit1 = inBounds(fx, fy) && isTargetSurfaceRoad(idxOf(fx, fy));
      const hit2 = inBounds(f2x, f2y) && isTargetSurfaceRoad(idxOf(f2x, f2y));
      return hit1 && hit2;
    }
    for (const [dx, dy] of BFS_DIRS) {
      const nx = stub.x + dx;
      const ny = stub.y + dy;
      if (!inBounds(nx, ny)) continue;
      if (isTargetSurfaceRoad(idxOf(nx, ny))) return true;
    }
    return false;
  };

  if (stubTouchingTarget()) {
    return true;
  }

  const canTraverseTile = (tx: number, ty: number, allowClearway: boolean): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (zoneArr[ti] === 0 || zoneArr[ti] === 5) return false;
    if (
      airportTileSet.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti) ||
      (mask[ti] & (MASK_MACRO_HARD | MASK_RAIL_STATION | MASK_SUPER_PARCEL)) !== 0
    ) {
      return false;
    }
    if (!allowClearway && airportClearwaySet?.has(ti) && roadTierArr[ti] === 0) {
      return false;
    }
    const rt = roadTierArr[ti];
    if (rt === 5 || rt === 6) return false;
    return true;
  };

  const stampTier = Math.max(1, Math.min(4, stub.tier));
  const baseName =
    stub.axis === 'H' ? hStreetNames[stub.y] : vStreetNames[stub.x];

  const applyPathTiles = (pts: { x: number; y: number }[]) => {
    for (let k = 0; k < pts.length; k++) {
      const pt = pts[k];
      const pi = idxOf(pt.x, pt.y);
      const prevPt = k > 0 ? pts[k - 1] : { x: stub.x, y: stub.y };
      const segAxis: 'H' | 'V' = pt.x !== prevPt.x ? 'H' : 'V';
      if (roadTierArr[pi] < stampTier && !isTargetSurfaceRoad(pi)) {
        roadTierArr[pi] = stampTier;
        roadGradeArr[pi] = 0;
      }
      markAxis(roadAxisArr, pi, segAxis);
      if (stub.protectAsAirportFrontage) airportFrontageSet.add(pi);
      if (stub.protectAsPortFrontage) portFrontageSet.add(pi);
      if (baseName && segAxis === stub.axis) {
        if (stub.axis === 'H' && pt.y === stub.y) hStreetNames[pt.y] = baseName;
        else if (stub.axis === 'V' && pt.x === stub.x) vStreetNames[pt.x] = baseName;
      }
    }
  };

  // Paired 2-tile divided stub extension: always advance both lanes symmetrically onto a cross-street
  if (isTwinStub && (stub.dirX !== 0 || stub.dirY !== 0)) {
    const maxTwinSteps = options?.maxSteps ?? 28;
    const isCoaxialSingleRoad = (ti: number): boolean => {
      if (!isTargetSurfaceRoad(ti)) return false;
      const rt = roadTierArr[ti];
      return rt >= 1 && rt <= 2;
    };
    const hasPerpNeighborAt = (tx: number, ty: number): boolean => {
      for (const side of [-1, 1] as const) {
        const px = tx + twinDx * side;
        const py = ty + twinDy * side;
        if (inBounds(px, py) && isTargetSurfaceRoad(idxOf(px, py))) return true;
      }
      return false;
    };
    for (const allowClearway of [false, true]) {
      const ray: { x: number; y: number }[] = [];
      let hitTarget = false;
      let coaxialSteps = 0;
      for (let step = 1; step <= maxTwinSteps; step++) {
        const cx = stub.x + stub.dirX * step;
        const cy = stub.y + stub.dirY * step;
        const tx = cx + twinDx;
        const ty = cy + twinDy;
        if (!inBounds(cx, cy) || !inBounds(tx, ty)) break;
        const ci = idxOf(cx, cy);
        const ti = idxOf(tx, ty);
        const target1 = isTargetSurfaceRoad(ci);
        const target2 = isTargetSurfaceRoad(ti);
        if (target1 || target2) {
          // If only one lane hits a co-axial Tier 1/2 road continuing straight along stub.axis,
          // keep extending both lanes symmetrically until reaching a real perpendicular cross-street/corner.
          if (target1 !== target2) {
            const hitIdx = target1 ? ci : ti;
            const hitX = target1 ? cx : tx;
            const hitY = target1 ? cy : ty;
            const emptyX = target1 ? tx : cx;
            const emptyY = target1 ? ty : cy;
            const outerOfEmptyX = target1 ? tx + twinDx : cx - twinDx;
            const outerOfEmptyY = target1 ? ty + twinDy : cy - twinDy;
            const perpAtHit =
              (inBounds(hitX + (target1 ? -twinDx : twinDx), hitY + (target1 ? -twinDy : twinDy)) &&
                isTargetSurfaceRoad(
                  idxOf(hitX + (target1 ? -twinDx : twinDx), hitY + (target1 ? -twinDy : twinDy))
                )) ||
              (inBounds(outerOfEmptyX, outerOfEmptyY) &&
                isTargetSurfaceRoad(idxOf(outerOfEmptyX, outerOfEmptyY)));
            if (
              !perpAtHit &&
              isCoaxialSingleRoad(hitIdx) &&
              coaxialSteps < 10 &&
              canTraverseTile(emptyX, emptyY, allowClearway)
            ) {
              coaxialSteps++;
              ray.push({ x: cx, y: cy });
              continue;
            }
            if (perpAtHit && canTraverseTile(emptyX, emptyY, allowClearway)) {
              ray.push({ x: cx, y: cy });
            }
          }
          hitTarget = true;
          break;
        }
        if (!canTraverseTile(cx, cy, allowClearway) || !canTraverseTile(tx, ty, allowClearway)) {
          break;
        }
        if ((regionalRowArr[ci] ?? 0) > 0 || (regionalRowArr[ti] ?? 0) > 0) {
          const runLen = Math.max(
            getConsecutiveRailOverlapLen(buf, cx, cy, stub.axis, 4),
            getConsecutiveRailOverlapLen(buf, tx, ty, stub.axis, 4)
          );
          if (runLen >= 4) break;
        }
        // Check perpendicular outer-side cross-street joins flush with both lanes
        const adjOuter1 =
          inBounds(cx - twinDx, cy - twinDy) &&
          isTargetSurfaceRoad(idxOf(cx - twinDx, cy - twinDy));
        const adjOuter2 =
          inBounds(tx + twinDx, ty + twinDy) &&
          isTargetSurfaceRoad(idxOf(tx + twinDx, ty + twinDy));
        if (adjOuter1 || adjOuter2 || hasPerpNeighborAt(cx, cy) || hasPerpNeighborAt(tx, ty)) {
          ray.push({ x: cx, y: cy });
          hitTarget = true;
          break;
        }
        ray.push({ x: cx, y: cy });
      }
      if (hitTarget) {
        if (ray.length > 0) {
          const bothPts: { x: number; y: number }[] = [];
          for (const pt of ray) {
            bothPts.push(pt);
            bothPts.push({ x: pt.x + twinDx, y: pt.y + twinDy });
          }
          for (const pt of bothPts) {
            const pi = idxOf(pt.x, pt.y);
            if (roadTierArr[pi] < stampTier) {
              roadTierArr[pi] = stampTier;
              roadGradeArr[pi] = 0;
            }
            markAxis(roadAxisArr, pi, stub.axis);
            if (stub.protectAsAirportFrontage) airportFrontageSet.add(pi);
            if (stub.protectAsPortFrontage) portFrontageSet.add(pi);
          }
          if (baseName) {
            if (stub.axis === 'H') {
              hStreetNames[stub.y] = baseName;
              hStreetNames[stub.y + twinDy] = baseName;
            } else {
              vStreetNames[stub.x] = baseName;
              vStreetNames[stub.x + twinDx] = baseName;
            }
          }
        }
        return true;
      }
    }
    return false;
  }

  // 1. Try straight extension along preferred outward direction (dirX, dirY) first
  const maxStraightSteps = options?.maxSteps ?? 28;
  if (stub.dirX !== 0 || stub.dirY !== 0) {
    const px = stub.axis === 'H' ? 0 : 1;
    const py = stub.axis === 'H' ? 1 : 0;
    for (const allowClearway of [false, true]) {
      const ray: { x: number; y: number }[] = [];
      let hitTarget = false;
      for (let step = 1; step <= maxStraightSteps; step++) {
        const cx = stub.x + stub.dirX * step;
        const cy = stub.y + stub.dirY * step;
        if (!inBounds(cx, cy)) break;
        const ci = idxOf(cx, cy);
        if (isTargetSurfaceRoad(ci)) {
          hitTarget = true;
          break;
        }
        if (!canTraverseTile(cx, cy, allowClearway)) break;
        if ((regionalRowArr[ci] ?? 0) > 0) {
          const runLen = getConsecutiveRailOverlapLen(buf, cx, cy, stub.axis, 4);
          if (runLen >= 4) break;
        }
        let adjTargetSide = false;
        for (const side of [-1, 1] as const) {
          const sx = cx + px * side;
          const sy = cy + py * side;
          if (inBounds(sx, sy) && isTargetSurfaceRoad(idxOf(sx, sy))) {
            adjTargetSide = true;
            break;
          }
        }
        if (adjTargetSide) {
          ray.push({ x: cx, y: cy });
          hitTarget = true;
          break;
        }
        if (hasUnownedParallelRoadBeside(buf, cx, cy, stub.axis)) break;
        ray.push({ x: cx, y: cy });
      }
      if (hitTarget && ray.length > 0) {
        applyPathTiles(ray);
        return true;
      }
    }
  }

  if (options?.straightRayOnly) {
    return false;
  }

  // 2. Fallback: turn-penalized straight-first Dijkstra at matching stub.tier (avoids _|-|_ staircases and parallel blobs)
  const initDirIdx = BFS_DIRS.findIndex(
    ([dx, dy]) => dx === stub.dirX && dy === stub.dirY
  );
  const runTurnPenalizedSearch = (allowClearway: boolean): boolean => {
    const INF = 0x3fffffff;
    const totalStates = TOTAL_TILES * 4;
    const bestCost = new Int32Array(totalStates).fill(INF);
    const parentState = new Int32Array(totalStates).fill(-1);

    const heapCost: number[] = [];
    const heapState: number[] = [];
    const pushHeap = (cost: number, st: number) => {
      let i = heapCost.length;
      heapCost.push(cost);
      heapState.push(st);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapCost[p] <= cost) break;
        heapCost[i] = heapCost[p];
        heapState[i] = heapState[p];
        i = p;
      }
      heapCost[i] = cost;
      heapState[i] = st;
    };
    const popHeap = (): [number, number] | null => {
      const n = heapCost.length;
      if (n === 0) return null;
      const topC = heapCost[0];
      const topS = heapState[0];
      const lastC = heapCost.pop()!;
      const lastS = heapState.pop()!;
      if (n > 1) {
        let i = 0;
        const half = (n - 1) >> 1;
        while (i < half) {
          let c = (i << 1) + 1;
          const r = c + 1;
          if (r < n - 1 && heapCost[r] < heapCost[c]) c = r;
          if (lastC <= heapCost[c]) break;
          heapCost[i] = heapCost[c];
          heapState[i] = heapState[c];
          i = c;
        }
        heapCost[i] = lastC;
        heapState[i] = lastS;
      }
      return [topC, topS];
    };

    if (initDirIdx >= 0) {
      const st = stubIdx * 4 + initDirIdx;
      bestCost[st] = 0;
      pushHeap(0, st);
    } else {
      for (let d = 0; d < 4; d++) {
        const st = stubIdx * 4 + d;
        bestCost[st] = 0;
        pushHeap(0, st);
      }
    }

    let hitState = -1;
    let expansions = 0;
    while (heapCost.length > 0 && expansions < 5500) {
      const popped = popHeap();
      if (!popped) break;
      const [curCost, curSt] = popped;
      if (curCost > bestCost[curSt]) continue;
      if (curCost > 280) break;
      expansions++;

      const ci = curSt >> 2;
      const curDir = curSt & 3;
      if (ci !== stubIdx && isTargetSurfaceRoad(ci)) {
        hitState = curSt;
        break;
      }

      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (let d = 0; d < 4; d++) {
        const [dx, dy] = BFS_DIRS[d];
        if (ci === stubIdx && initDirIdx >= 0) {
          const [ix, iy] = BFS_DIRS[initDirIdx];
          if (dx === -ix && dy === -iy) continue;
        }
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        const targetHere = isTargetSurfaceRoad(ni);
        if (!targetHere && !canTraverseTile(nx, ny, allowClearway)) continue;

        const moveAxis: 'H' | 'V' = dx !== 0 ? 'H' : 'V';
        if ((regionalRowArr[ni] ?? 0) > 0 && getConsecutiveRailOverlapLen(buf, nx, ny, moveAxis, 4) >= 4) {
          continue;
        }

        let stepCost = 2;
        if (d !== curDir) {
          // Turning into an adjacent target street at the junction is cheaper than mid-field zigzags
          stepCost += targetHere ? 4 : 14;
        }
        if ((regionalRowArr[ni] ?? 0) > 0) stepCost += 4;
        if (airportClearwaySet?.has(ni) && roadTierArr[ni] === 0) stepCost += 16;
        if (!targetHere && hasUnownedParallelRoadBeside(buf, nx, ny, moveAxis)) stepCost += 18;

        const nextCost = curCost + stepCost;
        const nSt = ni * 4 + d;
        if (nextCost < bestCost[nSt]) {
          bestCost[nSt] = nextCost;
          parentState[nSt] = curSt;
          pushHeap(nextCost, nSt);
        }
      }
    }

    if (hitState < 0) return false;
    const revPts: { x: number; y: number }[] = [];
    let cur = parentState[hitState];
    while (cur >= 0) {
      const ti = cur >> 2;
      if (ti === stubIdx) break;
      revPts.push({ x: ti % GRID_W, y: Math.floor(ti / GRID_W) });
      cur = parentState[cur];
    }
    revPts.reverse();
    applyPathTiles(revPts);
    return true;
  };

  return runTurnPenalizedSearch(false) || runTurnPenalizedSearch(true);
}

export function isPlannedHighwayTile(
  buf: CityGridBuffers,
  tx: number,
  ty: number
): boolean {
  const hw = buf.plannedHighways;
  if (!hw) return false;
  const hCenter = hw.hYByX && tx >= 0 && tx < hw.hYByX.length ? hw.hYByX[tx] : hw.hY;
  if (Math.abs(ty - hCenter) <= 1) return true;
  if (ty <= hw.vMaxY) {
    const vCenter = hw.vXByY && ty >= 0 && ty < hw.vXByY.length ? hw.vXByY[ty] : hw.vX;
    if (Math.abs(tx - vCenter) <= 1) return true;
  }
  return false;
}
export { registerAirportParkwayAndStubs } from './airportParkwayStubs';


