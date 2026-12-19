import { GRID_H, GRID_W } from '../../types/game';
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
  const parkwayTier = bisectRoadTiles.length > 0 && rng() < 0.55 ? 3 : 2;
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
    const sorted = [...bisectRoadTiles].sort((a, b) =>
      orientation === 'H' ? a.x - b.x : a.y - b.y
    );
    const minPt = sorted[0];
    const maxPt = sorted[sorted.length - 1];
    const endpoints: { pt: { x: number; y: number }; dirX: -1 | 0 | 1; dirY: -1 | 0 | 1 }[] =
      orientation === 'H'
        ? [
            { pt: minPt, dirX: -1, dirY: 0 },
            { pt: maxPt, dirX: 1, dirY: 0 },
          ]
        : [
            { pt: minPt, dirX: 0, dirY: -1 },
            { pt: maxPt, dirX: 0, dirY: 1 },
          ];

    endpoints.forEach((ep, idx) => {
      let lx = ep.pt.x;
      let ly = ep.pt.y;
      let steppedPastClearway = !airportClearwaySet?.has(idxOf(lx, ly));
      for (let s = 1; s <= 10; s++) {
        const nx = ep.pt.x + ep.dirX * s;
        const ny = ep.pt.y + ep.dirY * s;
        if (!canExtendThrough(nx, ny)) break;
        const ni = idxOf(nx, ny);
        const wasCw = airportClearwaySet?.has(ni) ?? false;
        stampParkwayTile(nx, ny, orientation);
        lx = nx;
        ly = ny;
        if (!wasCw) {
          steppedPastClearway = true;
          if (s >= 2 && (regionalRowArr[ni] ?? 0) === 0) break;
        }
      }
      if (steppedPastClearway) {
        stubs.push({
          id: `airport_parkway_${idx}`,
          source: 'airport_parkway',
          x: lx,
          y: ly,
          dirX: ep.dirX,
          dirY: ep.dirY,
          axis: orientation,
          tier: parkwayTier,
          protectAsAirportFrontage: true,
        });
      }
    });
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
  }

  return { parkwayTiles, curbLoopTiles };
}
