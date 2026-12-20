import {
  GRID_H,
  GRID_W,
  PortComplex,
  TileCoord,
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
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
  markSetOnMask,
} from './macroReservation';

export function placePortComplex(buf: CityGridBuffers): PortComplex | undefined {
  const {
    cityName,
    rng,
    dtX,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    islandTileSet,
    airportTileSet,
    universityTileSet,
    portTileSet,
    portFrontageSet,
    hStreetNames,
    vStreetNames,
    reservationMask,
  } = buf;
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => t > 0 && t <= 4);

  const isRiverWater = (tx: number, ty: number): boolean => {
    const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(ty * 0.065) * 11;
    return Math.abs(tx - ravineX) < 6;
  };

  // Scan Great Lake shoreline for each column x (must have open lake water >= 6 tiles deep below y)
  const lakeShoreY = new Int16Array(GRID_W).fill(-1);
  for (let x = 8; x < GRID_W - 8; x++) {
    for (let y = GRID_H - 8; y >= 95; y--) {
      const ti = idxOf(x, y);
      if (zoneArr[ti] === 0 || islandTileSet.has(ti)) continue;
      let openLakeBelow = true;
      for (let wy = 1; wy <= 6; wy++) {
        const wi = idxOf(x, y + wy);
        if (!inBounds(x, y + wy) || zoneArr[wi] !== 0 || islandTileSet.has(wi)) {
          openLakeBelow = false;
          break;
        }
      }
      if (!openLakeBelow) continue;
      // Verify wide lake (not narrow river mouth)
      if (isRiverWater(x, y + 3)) continue;
      lakeShoreY[x] = y;
      break;
    }
  }

  const desiredLen = 17 + Math.floor(rng() * 7); // 17..23 (within 15..25)
  const candidateLengths = Array.from(
    new Set([desiredLen, 20, 18, 16, 15])
  );

  interface LakeCand {
    xStart: number;
    len: number;
    roadYs: number[];
    shoreYs: number[];
    score: number;
  }
  let bestLake: LakeCand | null = null;

  const isHorizRoadTile = (tx: number, ty: number): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    const rt = roadTierArr[ti];
    if (rt < 1 || rt > 4) return false;
    const ax = roadAxisArr[ti];
    if (ax === 'H' || ax === 'X') return true;
    return (
      (inBounds(tx - 1, ty) && isSurfaceRoadTier(roadTierArr[idxOf(tx - 1, ty)])) ||
      (inBounds(tx + 1, ty) && isSurfaceRoadTier(roadTierArr[idxOf(tx + 1, ty)]))
    );
  };

  for (const len of candidateLengths) {
    for (let xStart = 12; xStart <= GRID_W - 12 - len; xStart += 1) {
      // Keep well clear of Ferry Dock & Harbour Island landing at dtX
      if (xStart + len > dtX - 16 && xStart < dtX + 16) continue;

      const shoreYs: number[] = [];
      let continuous = true;
      let minSy = GRID_H;
      let maxSy = 0;

      for (let x = xStart; x < xStart + len; x++) {
        const sy = lakeShoreY[x];
        if (sy < 0) {
          continuous = false;
          break;
        }
        if (x > xStart && Math.abs(sy - lakeShoreY[x - 1]) > 2) {
          continuous = false;
          break;
        }
        shoreYs.push(sy);
        if (sy < minSy) minSy = sy;
        if (sy > maxSy) maxSy = sy;
      }
      if (!continuous) continue;
      if (maxSy - minSy > 2) continue;

      // Expand inland northward row by row until abutting an existing E-W road on the main network
      const roadYs: number[] = [];
      let valid = true;
      let indScore = 0;
      let roadTierSum = 0;
      let internalRoadCuts = 0;
      let nsAlignedCount = 0;

      for (let dx = 0; dx < len && valid; dx++) {
        const x = xStart + dx;
        const sy = shoreYs[dx];
        let foundRoadY = -1;
        for (let dy = 1; dy <= 12; dy++) {
          const yTest = sy - dy;
          if (!inBounds(x, yTest)) break;
          const ti = idxOf(x, yTest);
          if (
            zoneArr[ti] === 0 ||
            zoneArr[ti] === 5 ||
            islandTileSet.has(ti) ||
            airportTileSet.has(ti) ||
            universityTileSet.has(ti) ||
            portFrontageSet.has(ti) ||
            (regionalRowArr[ti] ?? 0) > 0 ||
            isPlannedHighwayTile(buf, x, yTest) ||
            roadTierArr[ti] >= 5 ||
            hasMaskFlag(
              reservationMask,
              ti,
              MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
            )
          ) {
            break;
          }
          if (isHorizRoadTile(x, yTest)) {
            foundRoadY = yTest;
            break;
          }
          // Do not bulldoze through a major N-S divided arterial inside the port footprint
          if (roadTierArr[ti] >= 3) {
            break;
          }
          if (roadTierArr[ti] > 0) internalRoadCuts++;
        }
        const depth = foundRoadY >= 0 ? sy - foundRoadY : -1;
        if (depth < 4 || depth > 10) {
          valid = false;
          break;
        }
        roadYs.push(foundRoadY);
        const rIdx = idxOf(x, foundRoadY);
        roadTierSum += roadTierArr[rIdx];
        if (
          dx >= 2 &&
          dx <= len - 3 &&
          inBounds(x, foundRoadY - 1) &&
          isSurfaceRoadTier(roadTierArr[idxOf(x, foundRoadY - 1)])
        ) {
          nsAlignedCount++;
        }
      }
      if (!valid) continue;

      const minRy = Math.min(...roadYs);
      const maxRy = Math.max(...roadYs);
      if (maxRy - minRy > 1 || minRy < 110) continue;

      // Ensure abutting E-W road continues beyond at least one edge of the Portlands
      const leftCont =
        inBounds(xStart - 1, roadYs[0]) && isSurfaceRoadTier(roadTierArr[idxOf(xStart - 1, roadYs[0])]);
      const rightCont =
        inBounds(xStart + len, roadYs[len - 1]) &&
        isSurfaceRoadTier(roadTierArr[idxOf(xStart + len, roadYs[len - 1])]);
      if (!leftCont && !rightCont) continue;

      let totalDepth = 0;
      for (let dx = 0; dx < len; dx++) {
        const x = xStart + dx;
        const sy = shoreYs[dx];
        const northPortY = roadYs[dx] + 1;
        totalDepth += sy - roadYs[dx];
        for (let y = northPortY; y <= sy; y++) {
          const ti = idxOf(x, y);
          if (zoneArr[ti] === 4) indScore += 3;
          else if (zoneArr[ti] === 1) indScore += 1.4;
          else if (zoneArr[ti] === 2) indScore -= 0.5;
        }
      }

      const avgDepth = totalDepth / len;
      const flatRoadBonus = maxRy === minRy ? 55 : 0;
      const flatShoreBonus = (2 - (maxSy - minSy)) * 8;
      const avgTier = roadTierSum / len;
      const roadTierBonus = avgTier * 14;
      const depthPenalty = Math.abs(avgDepth - 5.5) * 4;
      const score =
        indScore +
        flatRoadBonus +
        flatShoreBonus +
        roadTierBonus +
        Math.min(3, nsAlignedCount) * 8 -
        depthPenalty -
        internalRoadCuts * 3 +
        len * 1.2 +
        rng() * 8;
      if (!bestLake || score > bestLake.score) {
        bestLake = { xStart, len, roadYs, shoreYs, score };
      }
    }
    if (bestLake) break;
  }

  if (bestLake) {
    const { xStart, len, roadYs, shoreYs } = bestLake;
    const tiles: TileCoord[] = [];
    const arterialTiles: TileCoord[] = [];

    // 1. Stamp interior Industrial Yellow (zone = 4, density 2-3) strictly south of abutting roadY
    for (let dx = 0; dx < len; dx++) {
      const x = xStart + dx;
      const sy = shoreYs[dx];
      const roadY = roadYs[dx];
      arterialTiles.push({ x, y: roadY });
      for (let y = roadY + 1; y <= sy; y++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] > 0 && roadTierArr[ti] <= 2) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
        }
        if (roadTierArr[ti] === 0) {
          zoneArr[ti] = 4;
          densityArr[ti] = y === sy || y === roadY + 1 ? 3 : 2;
        }
        portTileSet.add(ti);
        tiles.push({ x, y });
      }
    }

    // 2. Carve 2 internal Collector (tier 2) dockside service spurs joined into a clean U-loop abutting roadY
    const maxRoadY = Math.max(...roadYs);
    const maxEntryY = maxRoadY + 1;
    const minSyInPort = Math.min(...shoreYs);
    const idealLoopY = Math.max(maxEntryY + 3, minSyInPort - 2);
    const loopY = Math.max(maxEntryY + 1, Math.min(minSyInPort - 1, idealLoopY));
    const spurXs = [xStart + 2, xStart + len - 3];

    for (const sx of spurXs) {
      const startY = roadYs[sx - xStart] + 1;
      for (let y = startY; y <= loopY; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopY >= maxEntryY + 1) {
      for (let x = spurXs[0]; x <= spurXs[spurXs.length - 1]; x++) {
        const si = idxOf(x, loopY);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }

    const midIdx = Math.floor(len / 2);
    const q1Idx = Math.floor(len * 0.22);
    const q3Idx = Math.floor(len * 0.78);
    const anchorAt = (idx: number): TileCoord => ({
      x: xStart + idx,
      y: Math.min(shoreYs[idx], roadYs[idx] + 3),
    });

    return {
      name: `Port of ${cityName}`,
      placement: 'lakefront',
      anchor: anchorAt(midIdx),
      anchors: [anchorAt(q1Idx), anchorAt(midIdx), anchorAt(q3Idx)],
      tiles,
      arterialTiles,
      berthEdgeDir: 'S',
    };
  }

  // Priority #2: Wide Riverfront Fallback (widen a section of the ravine river & place 4-6 deep x 15-20 vertical berth)
  const riverLen = 17;
  for (let yStart = 50; yStart <= 116; yStart += 4) {
    const bankXs: number[] = [];
    let ok = true;
    for (let y = yStart; y < yStart + riverLen; y++) {
      const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(y * 0.065) * 11;
      let bankX = Math.round(ravineX) - 2;
      while (bankX > 120 && zoneArr[idxOf(bankX, y)] === 0) bankX--;
      if (zoneArr[idxOf(bankX, y)] === 0 || zoneArr[idxOf(bankX + 1, y)] !== 0) {
        ok = false;
        break;
      }
      bankXs.push(bankX);
    }
    if (!ok) continue;

    const minBx = Math.min(...bankXs);
    const maxBx = Math.max(...bankXs);
    if (maxBx - minBx > 2) continue;
    const leftEdgeX = maxBx - 5;

    let valid = true;
    for (let dy = 0; dy < riverLen && valid; dy++) {
      const y = yStart + dy;
      const bx = bankXs[dy];
      for (let x = leftEdgeX - 1; x <= bx && valid; x++) {
        const ti = idxOf(x, y);
        if (
          zoneArr[ti] === 0 ||
          zoneArr[ti] === 5 ||
          airportTileSet.has(ti) ||
          universityTileSet.has(ti) ||
          roadTierArr[ti] >= 5 ||
          (regionalRowArr[ti] ?? 0) > 0 ||
          isPlannedHighwayTile(buf, x, y) ||
          hasMaskFlag(
            reservationMask,
            ti,
            MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
          )
        ) {
          valid = false;
        }
      }
    }
    if (!valid) continue;

    // Widen the river by 2 tiles on the east bank where safe so shipping channel feels spacious
    for (let dy = 0; dy < riverLen; dy++) {
      const y = yStart + dy;
      let wx = bankXs[dy] + 1;
      while (wx < GRID_W - 8 && zoneArr[idxOf(wx, y)] === 0) wx++;
      for (let k = 0; k < 2; k++) {
        const wi = inBounds(wx + k, y) ? idxOf(wx + k, y) : -1;
        if (
          wi >= 0 &&
          roadTierArr[wi] === 0 &&
          zoneArr[wi] !== 5 &&
          (regionalRowArr[wi] ?? 0) === 0 &&
          !hasMaskFlag(reservationMask, wi, MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION)
        ) {
          zoneArr[wi] = 0;
          densityArr[wi] = 0;
          if (reservationMask) {
            const { mask } = ensureReservationState(buf);
            mask[wi] |= 1; // MASK_WATER
          }
        }
      }
    }

    const tiles: TileCoord[] = [];
    const arterialTiles: TileCoord[] = [];
    for (let dy = 0; dy < riverLen; dy++) {
      const y = yStart + dy;
      const bx = bankXs[dy];
      for (let x = leftEdgeX + 1; x <= bx; x++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] > 0 && roadTierArr[ti] <= 2) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
        }
        if (roadTierArr[ti] === 0) {
          zoneArr[ti] = 4;
          densityArr[ti] = x === bx || x === leftEdgeX + 1 ? 3 : 2;
        }
        portTileSet.add(ti);
        tiles.push({ x, y });
      }
      for (const ax of [leftEdgeX - 1, leftEdgeX]) {
        const ai = idxOf(ax, y);
        if (roadTierArr[ai] < 3) roadTierArr[ai] = 3;
        markAxis(roadAxisArr, ai, 'V');
        portFrontageSet.add(ai);
        arterialTiles.push({ x: ax, y });
      }
    }
    vStreetNames[leftEdgeX - 1] = 'Portway Rd';
    vStreetNames[leftEdgeX] = 'Portway Rd';

    if (reservationMask) {
      const { mask, stubs } = ensureReservationState(buf);
      markSetOnMask(mask, portTileSet, MASK_MACRO_HARD);
      markSetOnMask(mask, portFrontageSet, MASK_MACRO_FRONTAGE);
      if (!hasAnyRoad) {
        stubs.push(
          {
            id: 'port_river_north_1',
            source: 'port',
            x: leftEdgeX - 1,
            y: yStart,
            dirX: 0,
            dirY: -1,
            axis: 'V',
            tier: 3,
            twinDx: 1,
            protectAsPortFrontage: true,
          },
          {
            id: 'port_river_south_1',
            source: 'port',
            x: leftEdgeX - 1,
            y: yStart + riverLen - 1,
            dirX: 0,
            dirY: 1,
            axis: 'V',
            tier: 3,
            twinDx: 1,
            protectAsPortFrontage: true,
          }
        );
      }
    }

    // Internal tier 2 collector U-loop spurs toward riverbank
    const loopX = Math.min(minBx - 1, leftEdgeX + 3);
    for (const sy of [yStart + 3, yStart + riverLen - 4]) {
      for (let x = leftEdgeX + 1; x <= loopX; x++) {
        const si = idxOf(x, sy);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopX >= leftEdgeX + 2) {
      for (let y = yStart + 3; y <= yStart + riverLen - 4; y++) {
        const si = idxOf(loopX, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }

    const midDy = Math.floor(riverLen / 2);
    return {
      name: `Port of ${cityName}`,
      placement: 'riverfront',
      anchor: { x: leftEdgeX + 2, y: yStart + midDy },
      anchors: [
        { x: leftEdgeX + 2, y: yStart + Math.floor(riverLen * 0.22) },
        { x: leftEdgeX + 2, y: yStart + midDy },
        { x: leftEdgeX + 2, y: yStart + Math.floor(riverLen * 0.78) },
      ],
      tiles,
      arterialTiles,
      berthEdgeDir: 'E',
    };
  }

  return undefined;
}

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
    let loopY = -1;
    for (let y = maxEntryY + 1; y <= Math.min(GRID_H - 1, maxEntryY + 8); y++) {
      let rowCount = 0;
      for (let x = oldSpurs[0]; x <= oldSpurs[oldSpurs.length - 1]; x++) {
        const si = idxOf(x, y);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          rowCount++;
        }
      }
      if (rowCount >= Math.max(3, oldSpurs[oldSpurs.length - 1] - oldSpurs[0] - 1)) {
        loopY = y;
        break;
      }
    }
    if (loopY < 0) return;

    const hasNorthCross = (x: number): boolean => {
      const ny = getNorthTopY(x) - 1;
      if (!inBounds(x, ny)) return false;
      const ni = idxOf(x, ny);
      return isSurfaceRoadTier(roadTierArr[ni]) && !portTileSet.has(ni);
    };
    const isColumnOpenInPort = (x: number): boolean => {
      if (x <= xStart || x >= xEnd) return false;
      for (let y = getEntryY(x); y <= loopY; y++) {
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

    const stampLakeLoop = (arms: number[], targetLoopY: number) => {
      arms.sort((a, b) => a - b);
      for (const sx of arms) {
        for (let y = getEntryY(sx); y <= targetLoopY; y++) {
          const si = idxOf(sx, y);
          if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
            roadTierArr[si] = 2;
            roadGradeArr[si] = 0;
            markAxis(roadAxisArr, si, 'V');
            portFrontageSet.add(si);
          }
        }
      }
      for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
        const si = idxOf(x, targetLoopY);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    };

    const clearLakeLoop = (arms: number[], targetLoopY: number) => {
      for (const sx of arms) {
        for (let y = getEntryY(sx); y <= targetLoopY; y++) {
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
      for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
        const si = idxOf(x, targetLoopY);
        if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
          roadTierArr[si] = 0;
          roadAxisArr[si] = '';
          roadGradeArr[si] = 0;
          zoneArr[si] = 4;
          densityArr[si] = 2;
          portFrontageSet.delete(si);
        }
      }
    };

    if (changed) {
      clearLakeLoop(oldSpurs, loopY);
      stampLakeLoop(newSpurs, loopY);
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
  let curLoopY = -1;
  for (let y = maxEntryY + 1; y <= Math.min(GRID_H - 1, maxEntryY + 8); y++) {
    let rowCount = 0;
    for (let x = curSpurs[0]; x <= curSpurs[curSpurs.length - 1]; x++) {
      const si = idxOf(x, y);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        rowCount++;
      }
    }
    if (rowCount >= Math.max(3, curSpurs[curSpurs.length - 1] - curSpurs[0] - 1)) {
      curLoopY = y;
      break;
    }
  }
  if (curLoopY < 0) return;

  const computeOver = (arms: number[]): { leftOver: boolean; rightOver: boolean; southOver: boolean } => {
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
    const curL = arms[0];
    const curR = arms[arms.length - 1];
    for (const pt of portComplex.tiles) {
      const pi = idxOf(pt.x, pt.y);
      if (isSurfaceRoadTier(roadTierArr[pi])) continue;
      if ((distMap.get(pi) ?? 99) > 4) {
        if (pt.x < curL) leftOver = true;
        else if (pt.x > curR) rightOver = true;
        else southOver = true;
      }
    }
    return { leftOver, rightOver, southOver };
  };

  const isArmOpen = (x: number, yBottom: number): boolean => {
    if (x <= xStart || x >= xEnd) return false;
    for (let y = getEntryY(x); y <= yBottom; y++) {
      const ti = idxOf(x, y);
      if (!portTileSet.has(ti) || zoneArr[ti] === 0 || roadTierArr[ti] >= 3) return false;
    }
    return true;
  };

  const clearLoop = (arms: number[], yBottom: number) => {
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
    for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
      const si = idxOf(x, yBottom);
      if (portFrontageSet.has(si) && (roadTierArr[si] === 1 || roadTierArr[si] === 2)) {
        roadTierArr[si] = 0;
        roadAxisArr[si] = '';
        roadGradeArr[si] = 0;
        zoneArr[si] = 4;
        densityArr[si] = 2;
        portFrontageSet.delete(si);
      }
    }
  };

  const stampLoop = (arms: number[], yBottom: number) => {
    arms.sort((a, b) => a - b);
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
    for (let x = arms[0]; x <= arms[arms.length - 1]; x++) {
      const si = idxOf(x, yBottom);
      if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
        roadTierArr[si] = 2;
        roadGradeArr[si] = 0;
        markAxis(roadAxisArr, si, 'H');
        portFrontageSet.add(si);
      }
    }
  };

  const over = computeOver(curSpurs);
  if (!over.leftOver && !over.rightOver && !over.southOver) return;

  const prevArms = [...curSpurs];
  const prevLoopY = curLoopY;
  let nextLoopY = curLoopY;

  for (const dy of [1, 2]) {
    const testY = curLoopY + dy;
    let rowOk = testY - maxEntryY <= 8;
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
    if (rowOk) nextLoopY = testY;
    else break;
  }

  // Re-evaluate after potential loop deepening before widening arms outward
  if (nextLoopY !== prevLoopY) {
    clearLoop(prevArms, prevLoopY);
    stampLoop(curSpurs, nextLoopY);
    const overAfterDrop = computeOver(curSpurs);
    if (!overAfterDrop.leftOver && !overAfterDrop.rightOver) return;
    if (overAfterDrop.leftOver) {
      for (let cand = curSpurs[0] - 1; cand >= xStart + 1; cand--) {
        if (isArmOpen(cand, nextLoopY)) {
          curSpurs[0] = cand;
          break;
        }
      }
    }
    if (overAfterDrop.rightOver) {
      const last = curSpurs.length - 1;
      for (let cand = curSpurs[last] + 1; cand <= xEnd - 1; cand++) {
        if (isArmOpen(cand, nextLoopY)) {
          curSpurs[last] = cand;
          break;
        }
      }
    }
    if (curSpurs[0] !== prevArms[0] || curSpurs[curSpurs.length - 1] !== prevArms[prevArms.length - 1]) {
      clearLoop(prevArms, nextLoopY);
      stampLoop(curSpurs, nextLoopY);
    }
    return;
  }

  if (over.leftOver) {
    for (let cand = curSpurs[0] - 1; cand >= xStart + 1; cand--) {
      if (isArmOpen(cand, nextLoopY)) {
        curSpurs[0] = cand;
        break;
      }
    }
  }
  if (over.rightOver) {
    const last = curSpurs.length - 1;
    for (let cand = curSpurs[last] + 1; cand <= xEnd - 1; cand++) {
      if (isArmOpen(cand, nextLoopY)) {
        curSpurs[last] = cand;
        break;
      }
    }
  }
  if (curSpurs[0] !== prevArms[0] || curSpurs[curSpurs.length - 1] !== prevArms[prevArms.length - 1]) {
    clearLoop(prevArms, prevLoopY);
    stampLoop(curSpurs, nextLoopY);
  }
}

