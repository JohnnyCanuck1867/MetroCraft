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
    topY: number;
    shoreYs: number[];
    score: number;
  }
  let bestLake: LakeCand | null = null;

  for (const len of candidateLengths) {
    for (let xStart = 12; xStart <= GRID_W - 12 - len; xStart += 2) {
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

      // Choose topY so port depth (sy - topY) stays strictly 4..6 tiles everywhere
      const depthSpan = maxSy - minSy;
      const topY = depthSpan === 2 ? minSy - 4 : minSy - 5;
      if (topY < 105) continue;

      // Ensure inland 4-lane arterial band (topY - 1, topY) and port interior avoid parks, highways, ramps, rail, airport, univ
      let valid = true;
      let indScore = 0;
      let crossMajorCount = 0;
      for (let x = xStart - 1; x <= xStart + len && valid; x++) {
        const sy =
          x < xStart
            ? shoreYs[0]
            : x >= xStart + len
            ? shoreYs[len - 1]
            : shoreYs[x - xStart];
        const isCore = x >= xStart && x < xStart + len;
        for (let y = topY - 1; y <= sy && valid; y++) {
          if (!inBounds(x, y)) {
            valid = false;
            break;
          }
          const ti = idxOf(x, y);
          if (zoneArr[ti] === 0 || zoneArr[ti] === 5 || islandTileSet.has(ti)) {
            valid = false;
            break;
          }
          if (
            airportTileSet.has(ti) ||
            universityTileSet.has(ti) ||
            (regionalRowArr[ti] ?? 0) > 0 ||
            isPlannedHighwayTile(buf, x, y) ||
            hasMaskFlag(
              reservationMask,
              ti,
              MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
            )
          ) {
            valid = false;
            break;
          }
          if (roadTierArr[ti] >= 5) {
            valid = false;
            break;
          }
          if (isCore && y >= topY + 1) {
            if (zoneArr[ti] === 4) indScore += 3;
            else if (zoneArr[ti] === 1) indScore += 1.4;
            else if (zoneArr[ti] === 2) indScore -= 0.4;
            if (roadTierArr[ti] >= 3) crossMajorCount++;
          }
        }
        // Keep 2-tile separation north of arterial from another parallel H arterial
        for (const ny of [topY - 2, topY - 3]) {
          if (inBounds(x, ny)) {
            const ni = idxOf(x, ny);
            if (roadTierArr[ni] >= 3 && roadAxisArr[ni] === 'H') {
              valid = false;
            }
          }
        }
      }
      if (!valid) continue;

      // Prefer siting cleanly between vertical arterials (not cutting through 4-lane V arterials mid-zone) + near industrial/harbour bays
      const roadPenalty = crossMajorCount * 2.5;
      const flatBonus = (2 - depthSpan) * 8;
      const score = indScore + flatBonus - roadPenalty + len * 1.2 + rng() * 10;
      if (!bestLake || score > bestLake.score) {
        bestLake = { xStart, len, topY, shoreYs, score };
      }
    }
    if (bestLake) break;
  }

  if (bestLake) {
    const { xStart, len, topY, shoreYs } = bestLake;
    const tiles: TileCoord[] = [];
    const arterialTiles: TileCoord[] = [];

    // 1. Stamp interior Industrial Yellow (zone = 4, density 2-3) & clear stray local roads
    for (let dx = 0; dx < len; dx++) {
      const x = xStart + dx;
      const sy = shoreYs[dx];
      for (let y = topY + 1; y <= sy; y++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] > 0 && roadTierArr[ti] <= 2) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
        }
        if (roadTierArr[ti] === 0) {
          zoneArr[ti] = 4;
          densityArr[ti] = y === sy || y === topY + 1 ? 3 : 2;
        }
        portTileSet.add(ti);
        tiles.push({ x, y });
      }
    }

    // 2. Stamp continuous 4-lane (tier 3) divided arterial along inland edge (topY - 1 and topY)
    hStreetNames[topY - 1] = 'Portway Ave';
    hStreetNames[topY] = 'Portway Ave';
    const stampPortArterialTile = (ax: number, ay: number) => {
      if (!inBounds(ax, ay)) return false;
      const ai = idxOf(ax, ay);
      if (
        zoneArr[ai] === 0 ||
        zoneArr[ai] === 5 ||
        airportTileSet.has(ai) ||
        universityTileSet.has(ai) ||
        roadTierArr[ai] >= 5 ||
        hasMaskFlag(reservationMask, ai, MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION)
      ) {
        return false;
      }
      if (roadTierArr[ai] < 3) roadTierArr[ai] = 3;
      markAxis(roadAxisArr, ai, 'H');
      portFrontageSet.add(ai);
      arterialTiles.push({ x: ax, y: ay });
      return true;
    };

    for (let x = xStart; x < xStart + len; x++) {
      stampPortArterialTile(x, topY - 1);
      stampPortArterialTile(x, topY);
    }

    if (!hasAnyRoad) {
      const { mask, stubs } = ensureReservationState(buf);
      markSetOnMask(mask, portTileSet, MASK_MACRO_HARD);
      markSetOnMask(mask, portFrontageSet, MASK_MACRO_FRONTAGE);
      stubs.push(
        {
          id: 'port_lake_west_1',
          source: 'port',
          x: xStart,
          y: topY - 1,
          dirX: -1,
          dirY: 0,
          axis: 'H',
          tier: 3,
          twinDy: 1,
          protectAsPortFrontage: true,
        },
        {
          id: 'port_lake_east_1',
          source: 'port',
          x: xStart + len - 1,
          y: topY - 1,
          dirX: 1,
          dirY: 0,
          axis: 'H',
          tier: 3,
          twinDy: 1,
          protectAsPortFrontage: true,
        }
      );
    } else {
      // Extend West & East ends of the 4-lane arterial into the nearest perpendicular arterial/collector intersection
      for (const dir of [-1, 1] as const) {
        let cx = dir === -1 ? xStart - 2 : xStart + len + 1;
        for (let step = 0; step < 28; step++) {
          if (!inBounds(cx, topY) || !inBounds(cx, topY - 1)) break;
          const iTop = idxOf(cx, topY - 1);
          const iBot = idxOf(cx, topY);
          const hasCrossRoad =
            (inBounds(cx, topY - 2) &&
              roadTierArr[idxOf(cx, topY - 2)] >= 1 &&
              roadTierArr[idxOf(cx, topY - 2)] !== 6) ||
            (inBounds(cx, topY + 1) &&
              roadTierArr[idxOf(cx, topY + 1)] >= 1 &&
              roadTierArr[idxOf(cx, topY + 1)] !== 6 &&
              !portTileSet.has(idxOf(cx, topY + 1))) ||
            roadTierArr[iTop] >= 3 ||
            roadTierArr[iBot] >= 3;
          const ok1 = stampPortArterialTile(cx, topY - 1);
          const ok2 = stampPortArterialTile(cx, topY);
          if (hasCrossRoad || (!ok1 && !ok2)) break;
          cx += dir;
        }
      }
    }

    // 3. Carve 2-3 internal Local (tier 1) dockside service spurs joined into a U-loop
    const minSyInPort = Math.min(...shoreYs);
    const loopY = Math.min(minSyInPort - 1, topY + 3);
    const spurXs =
      len >= 19
        ? [xStart + 3, xStart + Math.floor(len / 2), xStart + len - 4]
        : [xStart + 3, xStart + len - 4];

    for (const sx of spurXs) {
      for (let y = topY + 1; y <= loopY; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopY >= topY + 2) {
      for (let x = spurXs[0]; x <= spurXs[spurXs.length - 1]; x++) {
        const si = idxOf(x, loopY);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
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
      y: Math.min(shoreYs[idx], topY + 2),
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

    // Internal tier 1 U-loop spurs toward riverbank
    const loopX = Math.min(minBx - 1, leftEdgeX + 3);
    for (const sy of [yStart + 3, yStart + riverLen - 4]) {
      for (let x = leftEdgeX + 1; x <= loopX; x++) {
        const si = idxOf(x, sy);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopX >= leftEdgeX + 2) {
      for (let y = yStart + 3; y <= yStart + riverLen - 4; y++) {
        const si = idxOf(loopX, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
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
    const topY = Math.max(...portComplex.arterialTiles.map((t) => t.y));
    const xStart = Math.min(...portComplex.tiles.map((t) => t.x));
    const xEnd = Math.max(...portComplex.tiles.map((t) => t.x));
    const entryY = topY + 1;
    if (!inBounds(xStart, entryY) || !inBounds(xEnd, topY - 2)) return;

    const oldSpurs: number[] = [];
    for (let x = xStart; x <= xEnd; x++) {
      const si = idxOf(x, entryY);
      if (portFrontageSet.has(si) && roadTierArr[si] === 1) oldSpurs.push(x);
    }
    if (oldSpurs.length < 2) return;

    // Detect U-loop horizontal row
    let loopY = -1;
    for (let y = topY + 2; y <= Math.min(GRID_H - 1, topY + 5); y++) {
      let rowCount = 0;
      for (let x = oldSpurs[0]; x <= oldSpurs[oldSpurs.length - 1]; x++) {
        const si = idxOf(x, y);
        if (portFrontageSet.has(si) && roadTierArr[si] === 1) rowCount++;
      }
      if (rowCount >= Math.max(3, oldSpurs[oldSpurs.length - 1] - oldSpurs[0] - 1)) {
        loopY = y;
        break;
      }
    }
    if (loopY < 0) return;

    const hasNorthCross = (x: number): boolean => {
      if (!inBounds(x, topY - 2)) return false;
      const ni = idxOf(x, topY - 2);
      return isSurfaceRoadTier(roadTierArr[ni]) && !portTileSet.has(ni);
    };
    const isColumnOpenInPort = (x: number): boolean => {
      if (x <= xStart || x >= xEnd) return false;
      for (let y = entryY; y <= loopY; y++) {
        const ti = idxOf(x, y);
        if (!portTileSet.has(ti) || zoneArr[ti] === 0) return false;
        if (roadTierArr[ti] >= 2) return false;
      }
      return true;
    };

    const newSpurs = [...oldSpurs];
    let changed = false;
    for (let k = 0; k < oldSpurs.length; k++) {
      const sx = oldSpurs[k];
      if (hasNorthCross(sx)) continue;
      for (const delta of [-1, 1, -2, 2]) {
        const candX = sx + delta;
        if (!hasNorthCross(candX) || !isColumnOpenInPort(candX)) continue;
        const tooClose = newSpurs.some((other, oi) => oi !== k && Math.abs(other - candX) < 4);
        if (tooClose) continue;
        newSpurs[k] = candX;
        changed = true;
        break;
      }
    }
    if (!changed) return;

    newSpurs.sort((a, b) => a - b);
    // Clear previous internal spur & loop tiles back to industrial yellow
    for (const sx of oldSpurs) {
      for (let y = entryY; y <= loopY; y++) {
        const si = idxOf(sx, y);
        if (roadTierArr[si] === 1) {
          roadTierArr[si] = 0;
          roadAxisArr[si] = '';
          roadGradeArr[si] = 0;
          zoneArr[si] = 4;
          densityArr[si] = y === entryY ? 3 : 2;
          portFrontageSet.delete(si);
        }
      }
    }
    for (let x = oldSpurs[0]; x <= oldSpurs[oldSpurs.length - 1]; x++) {
      const si = idxOf(x, loopY);
      if (roadTierArr[si] === 1) {
        roadTierArr[si] = 0;
        roadAxisArr[si] = '';
        roadGradeArr[si] = 0;
        zoneArr[si] = 4;
        densityArr[si] = 2;
        portFrontageSet.delete(si);
      }
    }
    // Stamp aligned vertical spurs and horizontal U-loop span
    for (const sx of newSpurs) {
      for (let y = entryY; y <= loopY; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    for (let x = newSpurs[0]; x <= newSpurs[newSpurs.length - 1]; x++) {
      const si = idxOf(x, loopY);
      if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
        roadTierArr[si] = 1;
        roadGradeArr[si] = 0;
        markAxis(roadAxisArr, si, 'H');
        portFrontageSet.add(si);
      }
    }
  } else if (portComplex.placement === 'riverfront') {
    const leftEdgeX = Math.max(...portComplex.arterialTiles.map((t) => t.x));
    const yStart = Math.min(...portComplex.tiles.map((t) => t.y));
    const yEnd = Math.max(...portComplex.tiles.map((t) => t.y));
    const entryX = leftEdgeX + 1;
    if (!inBounds(leftEdgeX - 2, yStart) || !inBounds(entryX, yEnd)) return;

    const oldSpurs: number[] = [];
    for (let y = yStart; y <= yEnd; y++) {
      const si = idxOf(entryX, y);
      if (portFrontageSet.has(si) && roadTierArr[si] === 1) oldSpurs.push(y);
    }
    if (oldSpurs.length < 2) return;

    let loopX = -1;
    for (let x = leftEdgeX + 2; x <= Math.min(GRID_W - 1, leftEdgeX + 5); x++) {
      let colCount = 0;
      for (let y = oldSpurs[0]; y <= oldSpurs[oldSpurs.length - 1]; y++) {
        const si = idxOf(x, y);
        if (portFrontageSet.has(si) && roadTierArr[si] === 1) colCount++;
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
        if (roadTierArr[ti] >= 2) return false;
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
        if (roadTierArr[si] === 1) {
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
      if (roadTierArr[si] === 1) {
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
          roadTierArr[si] = 1;
          roadGradeArr[si] = 0;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
    for (let y = newSpurs[0]; y <= newSpurs[newSpurs.length - 1]; y++) {
      const si = idxOf(loopX, y);
      if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
        roadTierArr[si] = 1;
        roadGradeArr[si] = 0;
        markAxis(roadAxisArr, si, 'V');
        portFrontageSet.add(si);
      }
    }
  }
}

