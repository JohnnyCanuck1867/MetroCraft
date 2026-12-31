import {
  GRID_H,
  GRID_W,
  GameState,
  RegionalCrossingType,
  TileCoord,
  TOTAL_TILES,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { type CityGridBuffers, idxOf, inBounds, markAxis } from './genHelpers';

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
