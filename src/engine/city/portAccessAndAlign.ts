import {
  GRID_H,
  GRID_W,
  PortComplex,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  CityGridBuffers,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  hasMaskFlag,
  isPlannedHighwayTile,
} from './macroReservation';

/**
 * Post-Phase-3 alignment pass: snaps internal Port Tier 1 dockside spurs within +-2 tiles
 * to match perpendicular city streets arriving across Portway Ave / Portway Rd, eliminating
 * awkward 1-tile staggered intersections while keeping internal dock U-loops contiguous.
 */
export function alignPortInternalSpurs(
  buf: CityGridBuffers,
  portComplex?: PortComplex
): void {
  if (!portComplex || portComplex.arterialTiles.length === 0 || portComplex.tiles.length === 0) {
    return;
  }
  const { zoneArr, densityArr, roadTierArr, roadGradeArr, roadAxisArr, portTileSet, portFrontageSet } = buf;

  if (portComplex.placement === 'lakefront') {
    const roadYByX = new Map<number, number>();
    for (const at of portComplex.arterialTiles) {
      const prev = roadYByX.get(at.x);
      if (prev === undefined || at.y > prev) roadYByX.set(at.x, at.y);
    }
    const xStart = Math.min(...portComplex.tiles.map((t) => t.x));
    const xEnd = Math.max(...portComplex.tiles.map((t) => t.x));
    if (roadYByX.size === 0) return;

    const getEntryY = (x: number): number => (roadYByX.get(x) ?? portComplex.arterialTiles[0].y) + 1;
    const getNorthTopY = (x: number): number => {
      const ry = roadYByX.get(x) ?? portComplex.arterialTiles[0].y;
      if (
        inBounds(x, ry) &&
        isDividedTwoTileRoadTier(roadTierArr[idxOf(x, ry)]) &&
        inBounds(x, ry - 1) &&
        isDividedTwoTileRoadTier(roadTierArr[idxOf(x, ry - 1)])
      ) {
        return ry - 1;
      }
      return ry;
    };

    const oldSpurs: number[] = [];
    for (let x = xStart; x <= xEnd; x++) {
      const ey = getEntryY(x);
      if (!inBounds(x, ey)) continue;
      const si = idxOf(x, ey);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        oldSpurs.push(x);
      }
    }
    if (oldSpurs.length < 2) return;

    const maxEntryY = Math.max(...oldSpurs.map((x) => getEntryY(x)));
    const loopYs: number[] = [];
    for (let y = maxEntryY + 1; y <= Math.min(GRID_H - 1, maxEntryY + 9); y++) {
      let rowCount = 0;
      for (let x = oldSpurs[0]; x <= oldSpurs[oldSpurs.length - 1]; x++) {
        const si = idxOf(x, y);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          rowCount++;
        }
      }
      if (rowCount >= Math.max(3, oldSpurs[oldSpurs.length - 1] - oldSpurs[0] - 1)) {
        loopYs.push(y);
      }
    }
    if (loopYs.length === 0) return;
    const maxLoopY = Math.max(...loopYs);

    const hasNorthCross = (x: number): boolean => {
      const ny = getNorthTopY(x) - 1;
      if (!inBounds(x, ny)) return false;
      const ni = idxOf(x, ny);
      return isSurfaceRoadTier(roadTierArr[ni]) && !portTileSet.has(ni);
    };
    const isColumnOpenInPort = (x: number): boolean => {
      if (x <= xStart || x >= xEnd) return false;
      for (let y = getEntryY(x); y <= maxLoopY; y++) {
        const ti = idxOf(x, y);
        if (!portTileSet.has(ti) || zoneArr[ti] === 0) return false;
        if (roadTierArr[ti] >= 3) return false;
      }
      return true;
    };

    const tryShiftLocalNorthSeg = (fromX: number, toX: number): boolean => {
      const nTopFrom = getNorthTopY(fromX);
      const nTopTo = getNorthTopY(toX);
      if (nTopFrom !== nTopTo) return false;
      const startY = nTopFrom - 1;
      if (!inBounds(fromX, startY) || !inBounds(toX, startY)) return false;
      const segTier = roadTierArr[idxOf(fromX, startY)];
      if (segTier !== 1 && segTier !== 2) return false;

      // Walk northward along fromX until stopping BEFORE the next E-W cross road (so all E-W roads stay continuous)
      let topSegY = startY;
      for (let step = 0; step < 12; step++) {
        const cy = startY - step;
        if (!inBounds(fromX, cy)) break;
        const ci = idxOf(fromX, cy);
        const rt = roadTierArr[ci];
        if (rt !== 1 && rt !== 2) break;
        const hasEw =
          (inBounds(fromX - 1, cy) && isSurfaceRoadTier(roadTierArr[idxOf(fromX - 1, cy)])) ||
          (inBounds(fromX + 1, cy) && isSurfaceRoadTier(roadTierArr[idxOf(fromX + 1, cy)]));
        if (hasEw) break;
        if (
          portFrontageSet.has(ci) ||
          buf.airportFrontageSet.has(ci) ||
          hasMaskFlag(
            buf.reservationMask,
            ci,
            MASK_MACRO_HARD | MASK_MACRO_FRONTAGE | MASK_RAIL_STATION
          )
        ) {
          return false;
        }
        topSegY = cy;
      }

      const crossY = topSegY - 1;
      if (!inBounds(fromX, crossY) || !inBounds(toX, crossY)) return false;
      // If fromX continues north across an E-W cross road, prefer snapping the U-arm instead of creating a jog
      if (inBounds(fromX, crossY - 1) && isSurfaceRoadTier(roadTierArr[idxOf(fromX, crossY - 1)])) {
        return false;
      }
      // Must still meet an E-W road cleanly at toX (or terminate nicely in the block)
      if (!isSurfaceRoadTier(roadTierArr[idxOf(toX, crossY)])) return false;

      // Verify target column toX is completely clear between topSegY..startY
      for (let y = topSegY; y <= startY; y++) {
        const ti = idxOf(toX, y);
        if (
          zoneArr[ti] === 0 ||
          zoneArr[ti] === 5 ||
          roadTierArr[ti] !== 0 ||
          buf.airportTileSet.has(ti) ||
          buf.universityTileSet.has(ti) ||
          isPlannedHighwayTile(buf, toX, y) ||
          hasMaskFlag(
            buf.reservationMask,
            ti,
            MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
          )
        ) {
          return false;
        }
        for (const sideDx of [-1, 1]) {
          const sxSide = toX + sideDx;
          if (sxSide === fromX || !inBounds(sxSide, y)) continue;
          if (isSurfaceRoadTier(roadTierArr[idxOf(sxSide, y)])) return false;
        }
      }

      // Erase old N-S segment at fromX (preserving abutting E-W roads at crossY & nTopFrom)
      for (let y = topSegY; y <= startY; y++) {
        const fi = idxOf(fromX, y);
        roadTierArr[fi] = 0;
        roadAxisArr[fi] = '';
        roadGradeArr[fi] = 0;
        // Restore surrounding land zone (prefer industrial near port or residential/commercial neighbor)
        let neighborZone = 2;
        for (const sideDx of [-1, 1]) {
          if (inBounds(fromX + sideDx, y)) {
            const nz = zoneArr[idxOf(fromX + sideDx, y)];
            if (nz === 2 || nz === 3 || nz === 4) {
              neighborZone = nz;
              break;
            }
          }
        }
        zoneArr[fi] = neighborZone;
        densityArr[fi] = 1;
      }
      // Repaint continuous N-S segment at toX
      for (let y = topSegY; y <= startY; y++) {
        const ti = idxOf(toX, y);
        roadTierArr[ti] = segTier;
        roadGradeArr[ti] = 0;
        markAxis(roadAxisArr, ti, 'V');
      }
      return true;
    };

    const outerCoveredByExternal = (side: 'left' | 'right', armX: number): boolean => {
      if (side === 'left') {
        const edgeDist = armX - xStart;
        if (edgeDist <= 2) return true;
        // Covered only if an external N-S road flanks the port directly on its west edge
        return (
          inBounds(xStart - 1, getEntryY(xStart) + 2) &&
          isSurfaceRoadTier(roadTierArr[idxOf(xStart - 1, getEntryY(xStart) + 2)]) &&
          xStart + 3 >= armX
        );
      }
      const edgeDist = xEnd - armX;
      if (edgeDist <= 2) return true;
      return (
        inBounds(xEnd + 1, getEntryY(xEnd) + 2) &&
        isSurfaceRoadTier(roadTierArr[idxOf(xEnd + 1, getEntryY(xEnd) + 2)]) &&
        armX + 3 >= xEnd
      );
    };

    const newSpurs = [...oldSpurs];
    let changed = false;
    for (let k = 0; k < oldSpurs.length; k++) {
      const sx = oldSpurs[k];
      if (hasNorthCross(sx)) continue;
      // Prefer outward shifts (keeping outer band narrow & well-served) before slight inward shifts
      const deltas = k === 0 ? [-1, 1, -2, 2] : [1, -1, 2, -2];
      for (const delta of deltas) {
        const candX = sx + delta;
        if (!hasNorthCross(candX)) continue;
        // Try shifting single-block Tier 1/2 N-S road inline with U-arm first (if clean & doesn't break thru-corridor)
        if (tryShiftLocalNorthSeg(candX, sx)) {
          break;
        }
        if (k === 0 && !outerCoveredByExternal('left', candX)) continue;
        if (k === oldSpurs.length - 1 && !outerCoveredByExternal('right', candX)) continue;
        // Otherwise snap U-arm cleanly to the continuous N-S / arterial corridor
        if (!isColumnOpenInPort(candX)) continue;
        const tooClose = newSpurs.some((other, oi) => oi !== k && Math.abs(other - candX) < 4);
        if (tooClose) continue;
        newSpurs[k] = candX;
        changed = true;
        break;
      }
    }

    const stampLakeLoop = (arms: number[], targetLoopYs: number[]) => {
      arms.sort((a, b) => a - b);
      const bottomY = Math.max(...targetLoopYs);
      for (const sx of arms) {
        for (let y = getEntryY(sx); y <= bottomY; y++) {
          const si = idxOf(sx, y);
          if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
            roadTierArr[si] = 2;
            roadGradeArr[si] = 0;
            markAxis(roadAxisArr, si, 'V');
            portFrontageSet.add(si);
          }
        }
      }
      for (const ry of targetLoopYs) {
        for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
          const si = idxOf(x, ry);
          if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
            roadTierArr[si] = 2;
            roadGradeArr[si] = 0;
            markAxis(roadAxisArr, si, 'H');
            portFrontageSet.add(si);
          }
        }
      }
    };

    const clearLakeLoop = (arms: number[], targetLoopYs: number[]) => {
      const bottomY = Math.max(...targetLoopYs);
      for (const sx of arms) {
        for (let y = getEntryY(sx); y <= bottomY; y++) {
          const si = idxOf(sx, y);
          if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
            roadTierArr[si] = 0;
            roadAxisArr[si] = '';
            roadGradeArr[si] = 0;
            zoneArr[si] = 4;
            densityArr[si] = y === getEntryY(sx) ? 3 : 2;
            portFrontageSet.delete(si);
          }
        }
      }
      for (const ry of targetLoopYs) {
        for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
          const si = idxOf(x, ry);
          if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
            roadTierArr[si] = 0;
            roadAxisArr[si] = '';
            roadGradeArr[si] = 0;
            zoneArr[si] = 4;
            densityArr[si] = 2;
            portFrontageSet.delete(si);
          }
        }
      }
    };

    if (changed) {
      clearLakeLoop(oldSpurs, loopYs);
      stampLakeLoop(newSpurs, loopYs);
    }

    enforcePortRoadAccess(buf, portComplex);
  } else if (portComplex.placement === 'riverfront') {
    const leftEdgeX = Math.max(...portComplex.arterialTiles.map((t) => t.x));
    const yStart = Math.min(...portComplex.tiles.map((t) => t.y));
    const yEnd = Math.max(...portComplex.tiles.map((t) => t.y));
    const entryX = leftEdgeX + 1;
    if (!inBounds(leftEdgeX - 2, yStart) || !inBounds(entryX, yEnd)) return;

    const oldSpurs: number[] = [];
    for (let y = yStart; y <= yEnd; y++) {
      const si = idxOf(entryX, y);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        oldSpurs.push(y);
      }
    }
    if (oldSpurs.length < 2) return;

    let loopX = -1;
    for (let x = leftEdgeX + 2; x <= Math.min(GRID_W - 1, leftEdgeX + 5); x++) {
      let colCount = 0;
      for (let y = oldSpurs[0]; y <= oldSpurs[oldSpurs.length - 1]; y++) {
        const si = idxOf(x, y);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          colCount++;
        }
      }
      if (colCount >= Math.max(3, oldSpurs[oldSpurs.length - 1] - oldSpurs[0] - 1)) {
        loopX = x;
        break;
      }
    }
    if (loopX < 0) return;

    const hasWestCross = (y: number): boolean => {
      if (!inBounds(leftEdgeX - 2, y)) return false;
      const wi = idxOf(leftEdgeX - 2, y);
      return isSurfaceRoadTier(roadTierArr[wi]) && !portTileSet.has(wi);
    };
    const isRowOpenInPort = (y: number): boolean => {
      if (y <= yStart || y >= yEnd) return false;
      for (let x = entryX; x <= loopX; x++) {
        const ti = idxOf(x, y);
        if (!portTileSet.has(ti) || zoneArr[ti] === 0) return false;
        if (roadTierArr[ti] >= 3) return false;
      }
      return true;
    };

    const newSpurs = [...oldSpurs];
    let changed = false;
    for (let k = 0; k < oldSpurs.length; k++) {
      const sy = oldSpurs[k];
      if (hasWestCross(sy)) continue;
      for (const delta of [-1, 1, -2, 2]) {
        const candY = sy + delta;
        if (!hasWestCross(candY) || !isRowOpenInPort(candY)) continue;
        const tooClose = newSpurs.some((other, oi) => oi !== k && Math.abs(other - candY) < 4);
        if (tooClose) continue;
        newSpurs[k] = candY;
        changed = true;
        break;
      }
    }
    if (!changed) return;

    newSpurs.sort((a, b) => a - b);
    for (const sy of oldSpurs) {
      for (let x = entryX; x <= loopX; x++) {
        const si = idxOf(x, sy);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          roadTierArr[si] = 0;
          roadAxisArr[si] = '';
          roadGradeArr[si] = 0;
          zoneArr[si] = 4;
          densityArr[si] = x === entryX ? 3 : 2;
          portFrontageSet.delete(si);
        }
      }
    }
    for (let y = oldSpurs[0]; y <= oldSpurs[oldSpurs.length - 1]; y++) {
      const si = idxOf(loopX, y);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        roadTierArr[si] = 0;
        roadAxisArr[si] = '';
        roadGradeArr[si] = 0;
        zoneArr[si] = 4;
        densityArr[si] = 2;
        portFrontageSet.delete(si);
      }
    }
    for (const sy of newSpurs) {
      for (let x = entryX; x <= loopX; x++) {
        const si = idxOf(x, sy);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
    for (let y = newSpurs[0]; y <= newSpurs[newSpurs.length - 1]; y++) {
      const si = idxOf(loopX, y);
      if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
        roadTierArr[si] = 2;
        roadGradeArr[si] = 0;
        markAxis(roadAxisArr, si, 'V');
        portFrontageSet.add(si);
      }
    }
  }
}

/**
 * Verifies every tile inside a lakefront Portlands complex sits within <= 4 Manhattan tiles
 * of drivable surface road frontage, deepening the U-loop or widening its vertical arms if
 * Phase 4 pruning or shoreline slopes leave any outer flank or dockside corner uncovered.
 */
export function enforcePortRoadAccess(
  buf: CityGridBuffers,
  portComplex: PortComplex | undefined
): void {
  if (!portComplex || portComplex.placement !== 'lakefront') return;
  const { zoneArr, densityArr, roadTierArr, roadAxisArr, roadGradeArr, portTileSet, portFrontageSet } = buf;

  const roadYByX = new Map<number, number>();
  for (const at of portComplex.arterialTiles) {
    const prev = roadYByX.get(at.x);
    if (prev === undefined || at.y > prev) roadYByX.set(at.x, at.y);
  }
  if (roadYByX.size === 0) return;

  const xStart = Math.min(...portComplex.tiles.map((t) => t.x));
  const xEnd = Math.max(...portComplex.tiles.map((t) => t.x));
  const getEntryY = (x: number): number => (roadYByX.get(x) ?? portComplex.arterialTiles[0].y) + 1;

  const curSpurs: number[] = [];
  for (let x = xStart; x <= xEnd; x++) {
    const ey = getEntryY(x);
    if (!inBounds(x, ey)) continue;
    const si = idxOf(x, ey);
    if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
      curSpurs.push(x);
    }
  }
  if (curSpurs.length < 2) return;

  const maxEntryY = Math.max(...curSpurs.map((x) => getEntryY(x)));
  const curLoopYs: number[] = [];
  for (let y = maxEntryY + 1; y <= Math.min(GRID_H - 1, maxEntryY + 9); y++) {
    let rowCount = 0;
    for (let x = curSpurs[0]; x <= curSpurs[curSpurs.length - 1]; x++) {
      const si = idxOf(x, y);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        rowCount++;
      }
    }
    if (rowCount >= Math.max(3, curSpurs[curSpurs.length - 1] - curSpurs[0] - 1)) {
      curLoopYs.push(y);
    }
  }
  if (curLoopYs.length === 0) return;

  const computeOver = (
    arms: number[]
  ): { leftOver: boolean; rightOver: boolean; southOver: boolean; overTiles: { x: number; y: number }[] } => {
    const minX = Math.max(0, xStart - 5);
    const maxX = Math.min(GRID_W - 1, xEnd + 5);
    const minY = Math.max(0, Math.min(...portComplex.tiles.map((t) => t.y)) - 5);
    const maxY = Math.min(GRID_H - 1, Math.max(...portComplex.tiles.map((t) => t.y)) + 2);
    const distMap = new Map<number, number>();
    const q: number[] = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const ti = idxOf(x, y);
        if (isSurfaceRoadTier(roadTierArr[ti])) {
          distMap.set(ti, 0);
          q.push(ti);
        }
      }
    }
    let head = 0;
    while (head < q.length) {
      const ci = q[head++];
      const d = (distMap.get(ci) ?? 0) + 1;
      if (d > 5) continue;
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        const ni = idxOf(nx, ny);
        if (zoneArr[ni] === 0) continue;
        if ((distMap.get(ni) ?? 99) > d) {
          distMap.set(ni, d);
          q.push(ni);
        }
      }
    }
    let leftOver = false;
    let rightOver = false;
    let southOver = false;
    const overTiles: { x: number; y: number }[] = [];
    const curL = arms[0];
    const curR = arms[arms.length - 1];
    for (const pt of portComplex.tiles) {
      const pi = idxOf(pt.x, pt.y);
      if (isSurfaceRoadTier(roadTierArr[pi])) continue;
      if ((distMap.get(pi) ?? 99) > 4) {
        overTiles.push(pt);
        if (pt.x < curL) leftOver = true;
        else if (pt.x > curR) rightOver = true;
        else southOver = true;
      }
    }
    return { leftOver, rightOver, southOver, overTiles };
  };

  const isArmOpen = (x: number, yBottom: number): boolean => {
    if (x <= xStart || x >= xEnd) return false;
    for (let y = getEntryY(x); y <= yBottom; y++) {
      const ti = idxOf(x, y);
      if (!portTileSet.has(ti) || zoneArr[ti] === 0 || roadTierArr[ti] >= 3) return false;
    }
    return true;
  };

  const clearLoops = (arms: number[], targetLoopYs: number[]) => {
    const yBottom = Math.max(...targetLoopYs);
    for (const sx of arms) {
      for (let y = getEntryY(sx); y <= yBottom; y++) {
        const si = idxOf(sx, y);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          roadTierArr[si] = 0;
          roadAxisArr[si] = '';
          roadGradeArr[si] = 0;
          zoneArr[si] = 4;
          densityArr[si] = y === getEntryY(sx) ? 3 : 2;
          portFrontageSet.delete(si);
        }
      }
    }
    for (const ry of targetLoopYs) {
      for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
        const si = idxOf(x, ry);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          roadTierArr[si] = 0;
          roadAxisArr[si] = '';
          roadGradeArr[si] = 0;
          zoneArr[si] = 4;
          densityArr[si] = 2;
          portFrontageSet.delete(si);
        }
      }
    }
  };

  const stampLoops = (arms: number[], targetLoopYs: number[]) => {
    arms.sort((a, b) => a - b);
    const yBottom = Math.max(...targetLoopYs);
    for (const sx of arms) {
      for (let y = getEntryY(sx); y <= yBottom; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    for (const ry of targetLoopYs) {
      for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
        const si = idxOf(x, ry);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
  };

  const over = computeOver(curSpurs);
  if (!over.leftOver && !over.rightOver && !over.southOver) return;

  const prevArms = [...curSpurs];
  const prevLoopYs = [...curLoopYs];
  const prevBottomY = curLoopYs[curLoopYs.length - 1];
  let nextBottomY = prevBottomY;

  for (const dy of [1, 2, 3]) {
    const testY = prevBottomY + dy;
    let rowOk = testY - maxEntryY <= 10;
    for (let x = curSpurs[0]; rowOk && x <= curSpurs[curSpurs.length - 1]; x++) {
      const ti = idxOf(x, testY);
      const belowTi = idxOf(x, testY + 1);
      if (
        !inBounds(x, testY) ||
        !portTileSet.has(ti) ||
        zoneArr[ti] === 0 ||
        roadTierArr[ti] >= 3 ||
        !inBounds(x, testY + 1) ||
        zoneArr[belowTi] === 0
      ) {
        rowOk = false;
      }
    }
    if (rowOk) nextBottomY = testY;
    else break;
  }

  let nextLoopYs = [...curLoopYs];
  if (nextBottomY !== prevBottomY) {
    if (curLoopYs.length >= 2) {
      nextLoopYs = [...curLoopYs.slice(0, -1), nextBottomY];
    } else if (nextBottomY - maxEntryY > 5) {
      const span = nextBottomY + 1 - (maxEntryY - 1);
      const rung1 = Math.max(maxEntryY + 1, Math.round(maxEntryY - 1 + span / 3));
      nextLoopYs = rung1 + 1 < nextBottomY ? [rung1, nextBottomY] : [nextBottomY];
    } else {
      nextLoopYs = [nextBottomY];
    }

    clearLoops(prevArms, prevLoopYs);
    stampLoops(curSpurs, nextLoopYs);
    const overAfterDrop = computeOver(curSpurs);
    if (!overAfterDrop.leftOver && !overAfterDrop.rightOver && !overAfterDrop.southOver) return;
    if (overAfterDrop.leftOver) {
      for (let cand = curSpurs[0] - 1; cand >= xStart + 1; cand--) {
        if (isArmOpen(cand, nextBottomY)) {
          curSpurs[0] = cand;
          break;
        }
      }
    }
    if (overAfterDrop.rightOver) {
      const last = curSpurs.length - 1;
      for (let cand = curSpurs[last] + 1; cand <= xEnd - 1; cand++) {
        if (isArmOpen(cand, nextBottomY)) {
          curSpurs[last] = cand;
          break;
        }
      }
    }
    if (curSpurs[0] !== prevArms[0] || curSpurs[curSpurs.length - 1] !== prevArms[prevArms.length - 1]) {
      clearLoops(prevArms, nextLoopYs);
      stampLoops(curSpurs, nextLoopYs);
    }
  } else {
    if (over.leftOver) {
      for (let cand = curSpurs[0] - 1; cand >= xStart + 1; cand--) {
        if (isArmOpen(cand, nextBottomY)) {
          curSpurs[0] = cand;
          break;
        }
      }
    }
    if (over.rightOver) {
      const last = curSpurs.length - 1;
      for (let cand = curSpurs[last] + 1; cand <= xEnd - 1; cand++) {
        if (isArmOpen(cand, nextBottomY)) {
          curSpurs[last] = cand;
          break;
        }
      }
    }
    if (curSpurs[0] !== prevArms[0] || curSpurs[curSpurs.length - 1] !== prevArms[prevArms.length - 1]) {
      clearLoops(prevArms, prevLoopYs);
      stampLoops(curSpurs, nextLoopYs);
    }
  }

  // Fallback for sloped lakefront shorelines where one side runs deeper or wider than the flat bottom rung
  let guard = 0;
  while (guard++ < 4) {
    const rem = computeOver(curSpurs);
    if (rem.overTiles.length === 0) break;
    let fixedAny = false;
    // Extend L or R vertical arm slightly south along deeper shoreline flanks if an uncovered tile sits on that flank
    for (const armX of [curSpurs[0], curSpurs[curSpurs.length - 1]]) {
      const flankHasOver = rem.overTiles.some((t) => Math.abs(t.x - armX) <= 3 && t.y > nextBottomY + 2);
      if (!flankHasOver) continue;
      for (let y = nextBottomY + 1; y <= nextBottomY + 3; y++) {
        if (!inBounds(armX, y) || !inBounds(armX, y + 1)) break;
        const ti = idxOf(armX, y);
        const bi = idxOf(armX, y + 1);
        if (!portTileSet.has(ti) || zoneArr[ti] === 0 || zoneArr[bi] === 0 || roadTierArr[ti] >= 3) break;
        if (roadTierArr[ti] === 0) {
          roadTierArr[ti] = 2;
          roadGradeArr[ti] = 0;
          markAxis(roadAxisArr, ti, 'V');
          portFrontageSet.add(ti);
          fixedAny = true;
        }
      }
    }
    // Extend a partial horizontal rung segment at nextBottomY+1/+2 across deep contiguous land if needed
    if (!fixedAny) {
      const deepTile = rem.overTiles[0];
      const stepY = Math.min(deepTile.y - 1, nextBottomY + 2);
      if (stepY > nextBottomY && deepTile.y > nextBottomY + 3) {
        const dropX = Math.max(curSpurs[0], Math.min(curSpurs[curSpurs.length - 1], deepTile.x));
        for (let y = nextBottomY + 1; y <= stepY; y++) {
          if (!inBounds(dropX, y) || !inBounds(dropX, y + 1)) break;
          const ti = idxOf(dropX, y);
          const bi = idxOf(dropX, y + 1);
          if (!portTileSet.has(ti) || zoneArr[ti] === 0 || zoneArr[bi] === 0 || roadTierArr[ti] >= 3) break;
          if (roadTierArr[ti] === 0) {
            roadTierArr[ti] = 2;
            roadGradeArr[ti] = 0;
            markAxis(roadAxisArr, ti, 'V');
            portFrontageSet.add(ti);
            fixedAny = true;
          }
        }
      }
    }
    if (!fixedAny) break;
  }
}
