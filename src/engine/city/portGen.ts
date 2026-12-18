import {
  GRID_H,
  GRID_W,
  PortComplex,
  TileCoord,
} from '../../types/game';
import {
  CityGridBuffers,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';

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
    islandTileSet,
    airportTileSet,
    universityTileSet,
    portTileSet,
    portFrontageSet,
    hStreetNames,
    vStreetNames,
  } = buf;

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

      // Ensure inland 4-lane arterial band (topY - 1, topY) and port interior avoid parks, highways, ramps, airport, univ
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
          if (airportTileSet.has(ti) || universityTileSet.has(ti)) {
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
        roadTierArr[ai] >= 5
      ) {
        return false;
      }
      if (roadTierArr[ai] < 3) roadTierArr[ai] = 3;
      markAxis(roadAxisArr, ai, 'H');
      portFrontageSet.add(ai);
      arterialTiles.push({ x: ax, y: ay });
      return true;
    };

    for (let x = xStart - 1; x <= xStart + len; x++) {
      stampPortArterialTile(x, topY - 1);
      stampPortArterialTile(x, topY);
    }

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
          roadTierArr[ti] >= 5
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
        if (inBounds(wx + k, y) && roadTierArr[idxOf(wx + k, y)] === 0 && zoneArr[idxOf(wx + k, y)] !== 5) {
          zoneArr[idxOf(wx + k, y)] = 0;
          densityArr[idxOf(wx + k, y)] = 0;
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
