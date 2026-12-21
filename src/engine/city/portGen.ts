import {
  GRID_H,
  GRID_W,
  PortComplex,
  TileCoord,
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

export { alignPortInternalSpurs, enforcePortRoadAccess } from './portAccessAndAlign';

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

    // 2. Carve L/R internal Collector (tier 2) spurs + median rung (or 1/3 & 2/3 rungs if median violates 4-tile rule)
    const maxRoadY = Math.max(...roadYs);
    const maxEntryY = maxRoadY + 1;
    const spurXs = [xStart + 2, xStart + len - 3];
    const minSyInArms = Math.min(...shoreYs.slice(2, Math.max(3, len - 2)));

    const maxDistWithRungs = (rungs: number[], armBottomY: number): number => {
      const roadPts: TileCoord[] = [];
      for (let dx = 0; dx < len; dx++) {
        roadPts.push({ x: xStart + dx, y: roadYs[dx] });
      }
      for (const sx of spurXs) {
        for (let y = roadYs[sx - xStart] + 1; y <= armBottomY; y++) {
          if (zoneArr[idxOf(sx, y)] !== 0) roadPts.push({ x: sx, y });
        }
      }
      for (const ry of rungs) {
        for (let x = spurXs[0]; x <= spurXs[1]; x++) {
          if (zoneArr[idxOf(x, ry)] !== 0) roadPts.push({ x, y: ry });
        }
      }
      let worst = 0;
      for (const t of tiles) {
        let best = Infinity;
        for (const rp of roadPts) {
          const d = Math.abs(t.x - rp.x) + Math.abs(t.y - rp.y);
          if (d < best) best = d;
        }
        if (best > worst) worst = best;
      }
      return worst;
    };

    const medianY = Math.max(
      maxEntryY + 1,
      Math.min(minSyInArms - 1, Math.round((maxEntryY + minSyInArms) / 2))
    );
    let rungYs: number[] = [medianY];
    if (maxDistWithRungs(rungYs, medianY) > 4 && minSyInArms - maxEntryY >= 5) {
      const span = minSyInArms - maxRoadY;
      const rung1 = Math.max(maxEntryY + 1, Math.round(maxRoadY + span / 3));
      let rung2 = Math.max(
        rung1 + 2,
        Math.min(minSyInArms - 1, Math.round(maxRoadY + (span * 2) / 3))
      );
      while (
        rung2 + 1 <= minSyInArms - 1 &&
        maxDistWithRungs([rung1, rung2], rung2) > 4
      ) {
        rung2++;
      }
      if (rung2 > rung1) {
        rungYs = [rung1, rung2];
      }
    }
    const bottomRungY = Math.max(...rungYs);

    for (const sx of spurXs) {
      const startY = roadYs[sx - xStart] + 1;
      for (let y = startY; y <= bottomRungY; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 2;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    for (const ry of rungYs) {
      if (ry < maxEntryY + 1) continue;
      for (let x = spurXs[0]; x <= spurXs[spurXs.length - 1]; x++) {
        const si = idxOf(x, ry);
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

    const portResult: PortComplex = {
      name: `Port of ${cityName}`,
      placement: 'lakefront',
      anchor: anchorAt(midIdx),
      anchors: [anchorAt(q1Idx), anchorAt(midIdx), anchorAt(q3Idx)],
      tiles,
      arterialTiles,
      berthEdgeDir: 'S',
    };
    seedDocksideNeighbourhood(buf, portResult);
    return portResult;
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
    const portResult: PortComplex = {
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
    seedDocksideNeighbourhood(buf, portResult);
    return portResult;
  }

  return undefined;
}

/**
 * Seeds a modest, working-class historic dockside neighbourhood around the port's
 * existing road frontage (low-rise density 1-2 residential with corner/arterial commercial)
 * and a smaller east-bank bridgehead pocket across riverfront crossings.
 * Only upgrades bare zone=1 land strictly outside port, rail, park, and macro footprints.
 */
function seedDocksideNeighbourhood(buf: CityGridBuffers, port: PortComplex): void {
  const {
    rng,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    portTileSet,
    airportTileSet,
    airportClearwaySet,
    airportApproachSet,
    universityTileSet,
    islandTileSet,
    reservationMask,
  } = buf;
  if (!port.tiles.length) return;

  let minX = GRID_W;
  let maxX = 0;
  let minY = GRID_H;
  let maxY = 0;
  for (const t of port.tiles) {
    if (t.x < minX) minX = t.x;
    if (t.x > maxX) maxX = t.x;
    if (t.y < minY) minY = t.y;
    if (t.y > maxY) maxY = t.y;
  }

  const blockedMask =
    MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL;

  const isEligibleDockside = (x: number, y: number): boolean => {
    if (!inBounds(x, y)) return false;
    const ti = idxOf(x, y);
    if (zoneArr[ti] !== 1 || roadTierArr[ti] > 0) return false;
    if ((regionalRowArr[ti] ?? 0) > 0) return false;
    if (isPlannedHighwayTile(buf, x, y)) return false;
    if (
      portTileSet.has(ti) ||
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      airportApproachSet?.has(ti) ||
      universityTileSet.has(ti) ||
      islandTileSet.has(ti) ||
      hasMaskFlag(reservationMask, ti, blockedMask)
    ) {
      return false;
    }
    return true;
  };

  const getRoadDistInfo = (x: number, y: number): { dist: number; adjMajor: boolean } => {
    let best = 99;
    let adjMajor = false;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d === 0 || d > 3 || d > best) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny)) continue;
        const rt = roadTierArr[idxOf(nx, ny)];
        if (isSurfaceRoadTier(rt)) {
          if (d < best) best = d;
          if (d <= 2 && rt >= 2) adjMajor = true;
        }
      }
    }
    return { dist: best, adjMajor };
  };

  // West/landward dockside village hugging port gates & adjacent arterial frontage
  const scanMinX = Math.max(8, minX - 8);
  const scanMaxX =
    port.placement === 'riverfront'
      ? Math.min(GRID_W - 8, maxX + 12)
      : Math.min(GRID_W - 8, maxX + 6);
  const scanMinY = Math.max(8, minY - 6);
  const scanMaxY = Math.min(GRID_H - 4, maxY + 4);

  for (let y = scanMinY; y <= scanMaxY; y++) {
    for (let x = scanMinX; x <= scanMaxX; x++) {
      if (!isEligibleDockside(x, y)) continue;
      const isEastBridgehead = port.placement === 'riverfront' && x > maxX;
      // Measure box distance to port bounding rect
      const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
      const dy = y < minY ? minY - y : y > maxY ? y - maxY : 0;
      const dPort = Math.hypot(dx, dy);
      if (!isEastBridgehead && dPort > 7.5) continue;
      if (isEastBridgehead && (dx > 11 || dy > 4.5)) continue;

      const { dist: dRoad, adjMajor } = getRoadDistInfo(x, y);
      if (dRoad > 3) continue;

      const keepProb = isEastBridgehead
        ? dRoad <= 1
          ? 0.72
          : dRoad === 2
          ? 0.48
          : 0.25
        : dPort <= 3.5 && dRoad <= 2
        ? 0.84
        : dRoad <= 1
        ? 0.72
        : 0.46;
      if (rng() > keepProb) continue;

      const ti = idxOf(x, y);
      const commProb = dRoad === 1 ? (adjMajor ? 0.36 : 0.24) : 0.1;
      zoneArr[ti] = rng() < commProb ? 3 : 2;
      densityArr[ti] =
        !isEastBridgehead && dPort <= 4 && dRoad === 1 && rng() < 0.38 ? 2 : 1;
    }
  }
}
