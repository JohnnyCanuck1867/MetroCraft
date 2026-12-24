import { AirportComplex, GRID_H, GRID_W } from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  ensureReservationState,
  isPlannedHighwayTile,
  markSetOnMask,
} from './macroReservation';

export function registerAirportParkwayAndStubs(
  buf: CityGridBuffers,
  params: {
    runwaySet: Set<number>;
    facilitySet: Set<number>;
    facilityTiles: { x: number; y: number }[];
    bisectRoadTiles: { x: number; y: number }[];
    orientation: 'H' | 'V';
    wantsCurbLoop: boolean;
    bisectRoadWidth?: 1 | 2;
    skipLoopAndStems?: boolean;
  }
): {
  parkwayTiles: { x: number; y: number }[];
  curbLoopTiles: { x: number; y: number }[];
} {
  const {
    rng,
    cityName,
    zoneArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    airportFrontageSet,
    hStreetNames,
    vStreetNames,
  } = buf;
  const { mask, stubs } = ensureReservationState(buf);
  const { runwaySet, facilitySet, facilityTiles, bisectRoadTiles, orientation, wantsCurbLoop } =
    params;

  markSetOnMask(mask, airportTileSet, MASK_MACRO_HARD);
  markSetOnMask(mask, airportClearwaySet, MASK_CLEARWAY);

  const parkwayTiles: { x: number; y: number }[] = [];
  const parkwaySet = new Set<number>();
  const bisectRoadWidth: 1 | 2 = params.bisectRoadWidth === 2 ? 2 : 1;
  const parkwayTier = bisectRoadTiles.length > 0 && bisectRoadWidth === 2 ? 3 : 2;
  const parkwayName = `${cityName} Airport Pkwy`;

  const stampParkwayTile = (x: number, y: number, axis: 'H' | 'V') => {
    if (!inBounds(x, y)) return;
    const pi = idxOf(x, y);
    if (roadTierArr[pi] < parkwayTier) {
      roadTierArr[pi] = parkwayTier;
      roadGradeArr[pi] = 0;
    }
    markAxis(roadAxisArr, pi, axis);
    if (!parkwaySet.has(pi)) {
      parkwaySet.add(pi);
      parkwayTiles.push({ x, y });
    }
    airportFrontageSet.add(pi);
    airportClearwaySet?.delete(pi);
    mask[pi] = (mask[pi] & ~MASK_CLEARWAY) | MASK_MACRO_FRONTAGE;
    if (axis === 'H') hStreetNames[y] = parkwayName;
    else vStreetNames[x] = parkwayName;
  };

  const canExtendThrough = (x: number, y: number): boolean => {
    if (!inBounds(x, y)) return false;
    const ti = idxOf(x, y);
    if (zoneArr[ti] === 0 || zoneArr[ti] === 5) return false;
    if (runwaySet.has(ti) || facilitySet.has(ti) || airportTileSet.has(ti)) return false;
    if ((mask[ti] & (MASK_MACRO_HARD | MASK_RAIL_STATION | MASK_SUPER_PARCEL)) !== 0) return false;
    if (isPlannedHighwayTile(buf, x, y)) return false;
    return true;
  };

  if (bisectRoadTiles.length > 0) {
    for (const bt of bisectRoadTiles) {
      stampParkwayTile(bt.x, bt.y, orientation);
    }
    // Collect distinct lane offsets along the perpendicular axis (1 row/col for width 1, 2 for width 2)
    const laneCoords = Array.from(
      new Set(bisectRoadTiles.map((bt) => (orientation === 'H' ? bt.y : bt.x)))
    ).sort((a, b) => a - b);
    const minAlong = Math.min(...bisectRoadTiles.map((bt) => (orientation === 'H' ? bt.x : bt.y)));
    const maxAlong = Math.max(...bisectRoadTiles.map((bt) => (orientation === 'H' ? bt.x : bt.y)));
    const endpoints: { along: number; dirX: -1 | 0 | 1; dirY: -1 | 0 | 1 }[] =
      orientation === 'H'
        ? [
            { along: minAlong, dirX: -1, dirY: 0 },
            { along: maxAlong, dirX: 1, dirY: 0 },
          ]
        : [
            { along: minAlong, dirX: 0, dirY: -1 },
            { along: maxAlong, dirX: 0, dirY: 1 },
          ];

    endpoints.forEach((ep, idx) => {
      let lastAlong = ep.along;
      const stepSign = orientation === 'H' ? ep.dirX : ep.dirY;
      let steppedPastClearway = laneCoords.every((lc) => {
        const tx = orientation === 'H' ? ep.along : lc;
        const ty = orientation === 'H' ? lc : ep.along;
        return !airportClearwaySet?.has(idxOf(tx, ty));
      });
      for (let s = 1; s <= 10; s++) {
        const nextAlong = ep.along + stepSign * s;
        // Extend all lane rows/cols together so width never steps down mid-corridor
        const allClear = laneCoords.every((lc) => {
          const nx = orientation === 'H' ? nextAlong : lc;
          const ny = orientation === 'H' ? lc : nextAlong;
          return canExtendThrough(nx, ny);
        });
        if (!allClear) break;
        let anyCw = false;
        let anyHitMain = false;
        for (const lc of laneCoords) {
          const nx = orientation === 'H' ? nextAlong : lc;
          const ny = orientation === 'H' ? lc : nextAlong;
          const ni = idxOf(nx, ny);
          if (airportClearwaySet?.has(ni)) anyCw = true;
          if (roadTierArr[ni] >= 3 && !parkwaySet.has(ni)) anyHitMain = true;
          stampParkwayTile(nx, ny, orientation);
        }
        lastAlong = nextAlong;
        if (!anyCw) {
          steppedPastClearway = true;
          if (anyHitMain) break;
          const leadX = orientation === 'H' ? nextAlong : laneCoords[0];
          const leadY = orientation === 'H' ? laneCoords[0] : nextAlong;
          if (s >= 2 && (regionalRowArr[idxOf(leadX, leadY)] ?? 0) === 0) break;
        }
      }
      if (steppedPastClearway) {
        const stubX = orientation === 'H' ? lastAlong : laneCoords[0];
        const stubY = orientation === 'H' ? laneCoords[0] : lastAlong;
        stubs.push({
          id: `airport_parkway_${idx}`,
          source: 'airport_parkway',
          x: stubX,
          y: stubY,
          dirX: ep.dirX,
          dirY: ep.dirY,
          axis: orientation,
          tier: parkwayTier,
          protectAsAirportFrontage: true,
        });
      }
    });
  } else if (params.skipLoopAndStems) {
    // Unified midfield loops + two-way exit stems were already stamped directly by airportGen.ts
    return { parkwayTiles, curbLoopTiles: [] };
  } else if (facilityTiles.length > 0) {
    // Non-bisecting terminal frontage: build ONE straight tangent strip along the outer bounding line
    // (never wrapping inside stepped H-wing courtyard notches!)
    let minFX = GRID_W;
    let maxFX = 0;
    let minFY = GRID_H;
    let maxFY = 0;
    for (const ft of facilityTiles) {
      if (ft.x < minFX) minFX = ft.x;
      if (ft.x > maxFX) maxFX = ft.x;
      if (ft.y < minFY) minFY = ft.y;
      if (ft.y > maxFY) maxFY = ft.y;
    }

    const buildTangentLine = (
      axis: 'H' | 'V',
      fixedCoord: number,
      spanStart: number,
      spanEnd: number,
      dirX: -1 | 0 | 1,
      dirY: -1 | 0 | 1,
      allowClearway: boolean
    ) => {
      const tiles: { x: number; y: number }[] = [];
      let touchCount = 0;
      let clearScore = 0;
      for (let p = spanStart; p <= spanEnd; p++) {
        const tx = axis === 'H' ? p : fixedCoord;
        const ty = axis === 'H' ? fixedCoord : p;
        if (!canExtendThrough(tx, ty)) continue;
        if (!allowClearway && airportClearwaySet?.has(idxOf(tx, ty))) continue;
        tiles.push({ x: tx, y: ty });
        const adjFac =
          inBounds(tx - dirX, ty - dirY) && facilitySet.has(idxOf(tx - dirX, ty - dirY));
        if (adjFac) touchCount++;
        clearScore += adjFac ? 3 : 1;
      }
      return { axis, dirX, dirY, tiles, touchCount, clearScore };
    };

    const sideCandidates = [
      buildTangentLine('H', minFY - 1, minFX, maxFX, 0, -1, false),
      buildTangentLine('H', maxFY + 1, minFX, maxFX, 0, 1, false),
      buildTangentLine('V', minFX - 1, minFY, maxFY, -1, 0, false),
      buildTangentLine('V', maxFX + 1, minFY, maxFY, 1, 0, false),
    ].filter((c) => c.tiles.length >= 2 && c.touchCount >= 1);

    sideCandidates.sort((a, b) => b.clearScore - a.clearScore);
    const bestSide = sideCandidates[0];
    if (bestSide && bestSide.tiles.length > 0) {
      const ordered = [...bestSide.tiles].sort((a, b) =>
        bestSide.axis === 'H' ? a.x - b.x : a.y - b.y
      );
      let bestSeg: { x: number; y: number }[] = [];
      let curSeg: { x: number; y: number }[] = [];
      for (const pt of ordered) {
        if (curSeg.length === 0) {
          curSeg = [pt];
        } else {
          const prev = curSeg[curSeg.length - 1];
          const gap = bestSide.axis === 'H' ? pt.x - prev.x : pt.y - prev.y;
          if (gap === 1) {
            curSeg.push(pt);
          } else {
            if (curSeg.length > bestSeg.length) bestSeg = curSeg;
            curSeg = [pt];
          }
        }
      }
      if (curSeg.length > bestSeg.length) bestSeg = curSeg;

      for (const pt of bestSeg) {
        stampParkwayTile(pt.x, pt.y, bestSide.axis);
      }

      const axStepX: -1 | 0 | 1 = bestSide.axis === 'H' ? 1 : 0;
      const axStepY: -1 | 0 | 1 = bestSide.axis === 'V' ? 1 : 0;
      const firstEnd = bestSeg[0];
      const lastEnd = bestSeg[bestSeg.length - 1];
      let axialStubCount = 0;

      const isAxialClear = (x: number, y: number): boolean =>
        canExtendThrough(x, y) && !airportClearwaySet?.has(idxOf(x, y));

      if (bestSeg.length >= 2) {
        if (isAxialClear(firstEnd.x - axStepX, firstEnd.y - axStepY)) {
          stubs.push({
            id: 'airport_frontage_ax_0',
            source: 'airport_parkway',
            x: firstEnd.x,
            y: firstEnd.y,
            dirX: (-axStepX) as -1 | 0 | 1,
            dirY: (-axStepY) as -1 | 0 | 1,
            axis: bestSide.axis,
            tier: parkwayTier,
            protectAsAirportFrontage: true,
          });
          axialStubCount++;
        }
        if (isAxialClear(lastEnd.x + axStepX, lastEnd.y + axStepY)) {
          stubs.push({
            id: 'airport_frontage_ax_1',
            source: 'airport_parkway',
            x: lastEnd.x,
            y: lastEnd.y,
            dirX: axStepX,
            dirY: axStepY,
            axis: bestSide.axis,
            tier: parkwayTier,
            protectAsAirportFrontage: true,
          });
          axialStubCount++;
        }
      }

      if (axialStubCount === 0) {
        const mid = bestSeg[Math.floor(bestSeg.length / 2)];
        stubs.push({
          id: 'airport_frontage_0',
          source: 'airport_parkway',
          x: mid.x,
          y: mid.y,
          dirX: bestSide.dirX,
          dirY: bestSide.dirY,
          axis: bestSide.axis === 'H' ? 'V' : 'H',
          tier: parkwayTier,
          protectAsAirportFrontage: true,
        });
      }
    } else {
      // Fallback for solid dual-runway midfield terminals whose perimeter edges sit inside runway lateral clearways:
      // lay straight exempt Tier 2 access roads out BOTH opposite infield sides between the runways
      // (never crossing a runway; skips a side only if blocked by water/border/highway).
      const findBestInfieldExitForDir = (
        onlyDir?: [number, number]
      ): {
        anchor: { x: number; y: number };
        exitDirX: -1 | 0 | 1;
        exitDirY: -1 | 0 | 1;
        exitAxis: 'H' | 'V';
        runwayFreeLen: number;
      } | null => {
        let best: {
          anchor: { x: number; y: number };
          exitDirX: -1 | 0 | 1;
          exitDirY: -1 | 0 | 1;
          exitAxis: 'H' | 'V';
          runwayFreeLen: number;
          score: number;
        } | null = null;
        for (const ft of facilityTiles) {
          for (const [dx, dy] of BFS_DIRS) {
            if (onlyDir && (dx !== onlyDir[0] || dy !== onlyDir[1])) continue;
            const sx = ft.x + dx;
            const sy = ft.y + dy;
            if (!canExtendThrough(sx, sy)) continue;
            const exitAxis: 'H' | 'V' = dx !== 0 ? 'H' : 'V';
            let clearDist = 0;
            let exitedClearway = false;
            for (let s = 1; s <= 18; s++) {
              const ex = sx + dx * s;
              const ey = sy + dy * s;
              if (!canExtendThrough(ex, ey)) break;
              clearDist = s;
              if (!airportClearwaySet?.has(idxOf(ex, ey))) {
                exitedClearway = true;
                break;
              }
            }
            if (!exitedClearway) continue;
            // Prefer shorter clearway exits (straightest path out between runways) centered along the exposed side
            const perpNeighbors =
              exitAxis === 'H'
                ? (canExtendThrough(sx, sy - 1) ? 1 : 0) + (canExtendThrough(sx, sy + 1) ? 1 : 0)
                : (canExtendThrough(sx - 1, sy) ? 1 : 0) + (canExtendThrough(sx + 1, sy) ? 1 : 0);
            const score = 100 - clearDist * 3 + perpNeighbors * 2;
            if (!best || score > best.score) {
              best = {
                anchor: { x: sx, y: sy },
                exitDirX: dx as -1 | 0 | 1,
                exitDirY: dy as -1 | 0 | 1,
                exitAxis,
                runwayFreeLen: clearDist,
                score,
              };
            }
          }
        }
        return best;
      };

      const stampInfieldExit = (
        exit: NonNullable<ReturnType<typeof findBestInfieldExitForDir>>,
        stubId: string
      ) => {
        let lx = exit.anchor.x;
        let ly = exit.anchor.y;
        const stampInfieldTile = (tx: number, ty: number, ax: 'H' | 'V') => {
          if (!inBounds(tx, ty)) return;
          const pi = idxOf(tx, ty);
          if (roadTierArr[pi] < 2) {
            roadTierArr[pi] = 2;
            roadGradeArr[pi] = 0;
          }
          markAxis(roadAxisArr, pi, ax);
          if (!parkwaySet.has(pi)) {
            parkwaySet.add(pi);
            parkwayTiles.push({ x: tx, y: ty });
          }
          airportFrontageSet.add(pi);
          airportClearwaySet?.delete(pi);
          mask[pi] = (mask[pi] & ~MASK_CLEARWAY) | MASK_MACRO_FRONTAGE;
          if (ax === 'H') hStreetNames[ty] = parkwayName;
          else vStreetNames[tx] = parkwayName;
        };
        stampInfieldTile(lx, ly, exit.exitAxis);
        for (let s = 1; s <= exit.runwayFreeLen; s++) {
          const nx = exit.anchor.x + exit.exitDirX * s;
          const ny = exit.anchor.y + exit.exitDirY * s;
          if (!canExtendThrough(nx, ny)) break;
          const wasCw = airportClearwaySet?.has(idxOf(nx, ny)) ?? false;
          stampInfieldTile(nx, ny, exit.exitAxis);
          lx = nx;
          ly = ny;
          if (!wasCw) break;
        }
        stubs.push({
          id: stubId,
          source: 'airport_parkway',
          x: lx,
          y: ly,
          dirX: exit.exitDirX,
          dirY: exit.exitDirY,
          axis: exit.exitAxis,
          tier: 2,
          protectAsAirportFrontage: true,
        });
      };

      const firstExit = findBestInfieldExitForDir();
      if (firstExit) {
        stampInfieldExit(firstExit, 'airport_infield_0');
        const oppExit = findBestInfieldExitForDir([-firstExit.exitDirX, -firstExit.exitDirY]);
        if (oppExit) {
          stampInfieldExit(oppExit, 'airport_infield_1');
        }
      }
    }
  }

  // Optional Tier 1 Curb Loop on remaining straight clear terminal perimeter (skip concave 3-wall pockets)
  const curbLoopTiles: { x: number; y: number }[] = [];
  if (wantsCurbLoop) {
    const loopPts: { x: number; y: number; axis: 'H' | 'V' }[] = [];
    const seenLoop = new Set<number>();
    for (const ft of facilityTiles) {
      for (const [dx, dy] of BFS_DIRS) {
        const sx = ft.x + dx;
        const sy = ft.y + dy;
        if (!canExtendThrough(sx, sy)) continue;
        const si = idxOf(sx, sy);
        if (seenLoop.has(si) || parkwaySet.has(si) || airportClearwaySet?.has(si)) continue;
        let facAdj = 0;
        for (const [fx, fy] of BFS_DIRS) {
          if (inBounds(sx + fx, sy + fy) && facilitySet.has(idxOf(sx + fx, sy + fy))) facAdj++;
        }
        if (facAdj >= 3) continue;
        seenLoop.add(si);
        const touchH =
          (inBounds(sx, sy - 1) && facilitySet.has(idxOf(sx, sy - 1))) ||
          (inBounds(sx, sy + 1) && facilitySet.has(idxOf(sx, sy + 1)));
        loopPts.push({ x: sx, y: sy, axis: touchH ? 'H' : 'V' });
      }
    }
    const connectedCount = loopPts.filter((lp) =>
      BFS_DIRS.some(([dx, dy]) => {
        const nx = lp.x + dx;
        const ny = lp.y + dy;
        return inBounds(nx, ny) && parkwaySet.has(idxOf(nx, ny));
      })
    ).length;
    if (loopPts.length >= 6 && connectedCount > 0) {
      for (const lp of loopPts) {
        const li = idxOf(lp.x, lp.y);
        if (
          roadTierArr[li] === 0 &&
          !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, lp.x, lp.y, lp.axis)
        ) {
          roadTierArr[li] = 1;
          markAxis(roadAxisArr, li, lp.axis);
          airportFrontageSet.add(li);
          mask[li] |= MASK_MACRO_FRONTAGE;
          curbLoopTiles.push({ x: lp.x, y: lp.y });
        }
      }
    }
    // Prune isolated deg <= 1 dead-end teeth hanging off concave L-terminal corners
    let prunedCurb = true;
    while (prunedCurb && curbLoopTiles.length > 0) {
      prunedCurb = false;
      for (let idx = curbLoopTiles.length - 1; idx >= 0; idx--) {
        const ct = curbLoopTiles[idx];
        let deg = 0;
        for (const [dx, dy] of BFS_DIRS) {
          const nx = ct.x + dx;
          const ny = ct.y + dy;
          if (inBounds(nx, ny) && roadTierArr[idxOf(nx, ny)] >= 1 && roadTierArr[idxOf(nx, ny)] <= 4) {
            deg++;
          }
        }
        if (deg <= 1) {
          const ci = idxOf(ct.x, ct.y);
          roadTierArr[ci] = 0;
          roadAxisArr[ci] = '';
          roadGradeArr[ci] = 0;
          airportFrontageSet.delete(ci);
          mask[ci] &= ~MASK_MACRO_FRONTAGE;
          curbLoopTiles.splice(idx, 1);
          prunedCurb = true;
        }
      }
    }
  }

  return { parkwayTiles, curbLoopTiles };
}

/**
 * After the arterial/collector skeleton is realized, detect any single-runway frontage service road
 * running immediately parallel (1 tile away, 0 empty tiles gap) beside a non-airport main road,
 * and emit hard gray barrier fence edges between them — leaving the first and last tiles open
 * so both ends act as clean intersections.
 */
export function finalizeSingleRunwayServiceFences(
  buf: CityGridBuffers,
  airportComplex: AirportComplex | undefined
): void {
  if (!airportComplex) return;
  const { roadTierArr, roadAxisArr, airportFrontageSet } = buf;
  const pwTiles = airportComplex.parkwayTiles ?? [];
  if (pwTiles.length < 3) return;
  if (airportComplex.layoutKind === 'midfield_unified') return;

  if (!buf.airportFenceEdges) buf.airportFenceEdges = [];
  const seenSeam = new Set<string>();
  const addFence = (x1: number, y1: number, x2: number, y2: number, axis: 'H' | 'V') => {
    const key = `${x1},${y1}|${x2},${y2}`;
    if (seenSeam.has(key)) return;
    seenSeam.add(key);
    buf.airportFenceEdges!.push({ x1, y1, x2, y2, axis });
  };

  const pwSet = new Set(pwTiles.map((t) => idxOf(t.x, t.y)));
  // Check both horizontal and vertical parallel adjacencies
  const checkAxis = (axis: 'H' | 'V') => {
    const byLine = new Map<number, number[]>();
    for (const t of pwTiles) {
      const ti = idxOf(t.x, t.y);
      const ax = roadAxisArr[ti];
      // Skip if this tile was consumed/superseded by a highway or non-matching axis
      if (roadTierArr[ti] === 0 || roadTierArr[ti] >= 5) continue;
      if (ax !== axis && ax !== 'X') continue;
      const lineKey = axis === 'H' ? t.y : t.x;
      const pos = axis === 'H' ? t.x : t.y;
      if (!byLine.has(lineKey)) byLine.set(lineKey, []);
      byLine.get(lineKey)!.push(pos);
    }

    for (const [lineCoord, positions] of byLine.entries()) {
      const sorted = Array.from(new Set(positions)).sort((a, b) => a - b);
      for (const side of [-1, 1]) {
        const adjLine = lineCoord + side;
        if (axis === 'H' ? adjLine < 0 || adjLine >= GRID_H : adjLine < 0 || adjLine >= GRID_W) continue;
        // Collect contiguous runs where the parallel neighbor is a non-airport surface road (Tier 1..4)
        const hasMainPerpAt = (nx: number, ny: number): boolean => {
          if (!inBounds(nx, ny)) return false;
          const ni = idxOf(nx, ny);
          if (roadAxisArr[ni] === 'X') return true;
          if (axis === 'H') {
            const awayY = side > 0 ? ny + 1 : ny - 1;
            return (
              inBounds(nx, awayY) &&
              roadTierArr[idxOf(nx, awayY)] >= 1 &&
              roadTierArr[idxOf(nx, awayY)] <= 4
            );
          }
          const awayX = side > 0 ? nx + 1 : nx - 1;
          return (
            inBounds(awayX, ny) &&
            roadTierArr[idxOf(awayX, ny)] >= 1 &&
            roadTierArr[idxOf(awayX, ny)] <= 4
          );
        };
        const hasOwnPerpArm = (sx: number, sy: number): boolean => {
          if (!inBounds(sx, sy)) return false;
          if (axis === 'H') {
            const oppY = side > 0 ? sy - 1 : sy + 1;
            return (
              inBounds(sx, oppY) &&
              roadTierArr[idxOf(sx, oppY)] >= 1 &&
              roadTierArr[idxOf(sx, oppY)] <= 4
            );
          }
          const oppX = side > 0 ? sx - 1 : sx + 1;
          return (
            inBounds(oppX, sy) &&
            roadTierArr[idxOf(oppX, sy)] >= 1 &&
            roadTierArr[idxOf(oppX, sy)] <= 4
          );
        };
        const hasRoadPast = (p: number, dir: -1 | 1): boolean => {
          const tx = axis === 'H' ? p + dir : lineCoord;
          const ty = axis === 'H' ? lineCoord : p + dir;
          if (!inBounds(tx, ty)) return false;
          const t = roadTierArr[idxOf(tx, ty)];
          return t >= 1 && t <= 4;
        };

        let run: { p: number; sx: number; sy: number; nx: number; ny: number }[] = [];
        const flushRun = (brokenByStart: boolean, brokenByEnd: boolean) => {
          if (run.length >= 3) {
            const openIdx = new Set<number>();
            const last = run.length - 1;

            // Leave outermost endpoints open — or snap inward 1 tile if an adjacent X intersection sits right inside a dead-end stub
            if (!brokenByStart) {
              if (
                run.length >= 4 &&
                !hasOwnPerpArm(run[0].sx, run[0].sy) &&
                !hasMainPerpAt(run[0].nx, run[0].ny) &&
                !hasRoadPast(run[0].p, -1) &&
                hasMainPerpAt(run[1].nx, run[1].ny)
              ) {
                openIdx.add(1);
              } else {
                openIdx.add(0);
              }
            }
            if (!brokenByEnd) {
              if (
                run.length >= 4 &&
                !hasOwnPerpArm(run[last].sx, run[last].sy) &&
                !hasMainPerpAt(run[last].nx, run[last].ny) &&
                !hasRoadPast(run[last].p, 1) &&
                hasMainPerpAt(run[last - 1].nx, run[last - 1].ny)
              ) {
                openIdx.add(last - 1);
              } else {
                openIdx.add(last);
              }
            }

            // Never place a barrier fence across an interior tile with a perpendicular terminal/street arm
            for (let k = 0; k <= last; k++) {
              if (hasOwnPerpArm(run[k].sx, run[k].sy)) {
                openIdx.add(k);
              }
            }

            for (let k = 0; k <= last; k++) {
              if (openIdx.has(k)) continue;
              const p = run[k].p;
              if (axis === 'H') {
                const seamY = side > 0 ? lineCoord + 1 : lineCoord;
                addFence(p, seamY, p + 1, seamY, 'H');
              } else {
                const seamX = side > 0 ? lineCoord + 1 : lineCoord;
                addFence(seamX, p, seamX, p + 1, 'V');
              }
            }
          }
          run = [];
        };

        let runStartBroken = false;
        for (let i = 0; i < sorted.length; i++) {
          const p = sorted[i];
          const prevP = i > 0 ? sorted[i - 1] : p - 1;
          if (p - prevP > 1) {
            flushRun(runStartBroken, false);
            runStartBroken = false;
          }
          const sx = axis === 'H' ? p : lineCoord;
          const sy = axis === 'H' ? lineCoord : p;
          const nx = axis === 'H' ? p : adjLine;
          const ny = axis === 'H' ? adjLine : p;
          const si = idxOf(sx, sy);
          const ni = idxOf(nx, ny);
          const nTier = roadTierArr[ni];
          const nAx = roadAxisArr[ni];
          const isParallelMain =
            nTier >= 1 &&
            nTier <= 4 &&
            (nAx === axis || nAx === 'X') &&
            !pwSet.has(ni) &&
            airportFrontageSet.has(si) &&
            !airportFrontageSet.has(ni);
          if (isParallelMain && roadTierArr[si] >= 1 && roadTierArr[si] <= 4) {
            run.push({ p, sx, sy, nx, ny });
          } else {
            const isPerpBreak = roadTierArr[si] >= 3 || nAx === 'X';
            flushRun(runStartBroken, isPerpBreak && run.length > 0);
            runStartBroken = isPerpBreak;
          }
        }
        flushRun(runStartBroken, false);
      }
    }
  };

  checkAxis('H');
  checkAxis('V');
}

