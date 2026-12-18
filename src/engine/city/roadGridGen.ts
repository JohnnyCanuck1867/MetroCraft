import {
  AirportComplex,
  CANADIAN_HIGHWAY_TEMPLATES,
  GRID_H,
  GRID_W,
  TOTAL_TILES,
  UniversityComplex,
  isConcessionRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { AnchorPark, ensureUniversityRoadAccess } from './campusAndPoiGen';
import {
  BFS_DIRS,
  CityGridBuffers,
  cleanDividedArterialPairsAndTransitions,
  hasRoadAdjacentEdge,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';

export interface RoadHighwayLayoutMeta {
  hHighwayY: number;
  vHighwayX: number;
  southHighwayTerminusY: number;
  anchorParks: AnchorPark[];
}

export function buildInitialRoadsParksAndHighways(buf: CityGridBuffers): RoadHighwayLayoutMeta {
  const {
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    islandTileSet,
    bridges,
    highwayNames,
    shuffledStreets,
  } = buf;

  const canBridgeWaterSpan = (x: number, y: number, axis: 'H' | 'V'): boolean => {
    const dx = axis === 'H' ? 1 : 0;
    const dy = axis === 'V' ? 1 : 0;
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
      span++;
    }
    return sideALand && sideBLand && span <= 14;
  };

  const paintHorizontalCorridor = (
    yCenter: number,
    tier: number,
    widthTiles: number,
    xMin = 4,
    xMax = GRID_W - 5
  ) => {
    const halfLow = Math.floor((widthTiles - 1) / 2);
    const halfHigh = widthTiles - 1 - halfLow;
    for (let x = xMin; x <= xMax; x++) {
      for (let dy = -halfLow; dy <= halfHigh; dy++) {
        const y = yCenter + dy;
        if (!inBounds(x, y)) continue;
        const i = idxOf(x, y);
        if (zoneArr[i] === 0) {
          if (tier >= 2 && canBridgeWaterSpan(x, y, 'H')) {
            if (tier > roadTierArr[i]) roadTierArr[i] = tier;
            markAxis(roadAxisArr, i, 'H');
            if (dy === 0) bridges.push({ x, y, axis: 'H', tier });
          }
          continue;
        }
        if (islandTileSet.has(i)) continue;
        if (tier > roadTierArr[i]) {
          roadTierArr[i] = tier;
        }
        markAxis(roadAxisArr, i, 'H');
      }
    }
  };

  const paintVerticalCorridor = (
    xCenter: number,
    tier: number,
    widthTiles: number,
    yMin = 4,
    yMax = GRID_H - 5
  ) => {
    const halfLow = Math.floor((widthTiles - 1) / 2);
    const halfHigh = widthTiles - 1 - halfLow;
    for (let y = yMin; y <= yMax; y++) {
      for (let dx = -halfLow; dx <= halfHigh; dx++) {
        const x = xCenter + dx;
        if (!inBounds(x, y)) continue;
        const i = idxOf(x, y);
        if (zoneArr[i] === 0) {
          if (tier >= 2 && canBridgeWaterSpan(x, y, 'V')) {
            if (tier > roadTierArr[i]) roadTierArr[i] = tier;
            markAxis(roadAxisArr, i, 'V');
            if (dx === 0) bridges.push({ x, y, axis: 'V', tier });
          }
          continue;
        }
        if (islandTileSet.has(i)) continue;
        if (tier > roadTierArr[i]) {
          roadTierArr[i] = tier;
        }
        markAxis(roadAxisArr, i, 'V');
      }
    }
  };

  const hHighwayY = 36;
  const vHighwayX = 44;

  const hArterials = [
    { y: 22, tier: 3 },
    { y: 48, tier: 4 },
    { y: 74, tier: 3 },
    { y: 96, tier: 4 },
    { y: dtY, tier: 4 },
    { y: dtY + 19, tier: 3 },
  ];
  hArterials.forEach((a) => paintHorizontalCorridor(a.y, a.tier, 2, 0, GRID_W - 1));

  const vArterials = [
    { x: 28, tier: 3 },
    { x: 62, tier: 4 },
    { x: 94, tier: 3 },
    { x: dtX, tier: 4 },
    { x: 156, tier: 3 },
    { x: 196, tier: 4 },
    { x: 228, tier: 3 },
  ];
  vArterials.forEach((a) => paintVerticalCorridor(a.x, a.tier, 2, 0, GRID_H - 5));

  const isNearHMajor = (y: number, minClear = 3): boolean => {
    if (Math.abs(y - hHighwayY) <= minClear + 1) return true;
    return hArterials.some((a) => y >= a.y - minClear && y <= a.y + 1 + minClear);
  };
  const isNearVMajor = (x: number, minClear = 3): boolean => {
    if (Math.abs(x - vHighwayX) <= minClear + 1) return true;
    return vArterials.some((a) => x >= a.x - minClear && x <= a.x + 1 + minClear);
  };

  const placedHRows: number[] = [];
  for (let y = 12; y < GRID_H - 4; y += 5) {
    if (isNearHMajor(y, 2)) continue;
    if (placedHRows.some((ry) => Math.abs(ry - y) <= 2)) continue;
    placedHRows.push(y);
    const isCollector = placedHRows.length % 2 === 1;
    for (let x = 12; x < GRID_W - 12; x++) {
      const i = idxOf(x, y);
      if (zoneArr[i] === 0) {
        if (isCollector && canBridgeWaterSpan(x, y, 'H')) {
          if (roadTierArr[i] === 0) {
            roadTierArr[i] = 2;
            markAxis(roadAxisArr, i, 'H');
          }
        }
        continue;
      }
      if (islandTileSet.has(i)) continue;
      if (zoneArr[i] === 1 && !isCollector) continue;
      if (roadTierArr[i] === 0) {
        roadTierArr[i] = isCollector ? 2 : 1;
        markAxis(roadAxisArr, i, 'H');
      } else if (roadTierArr[i] < 5) {
        markAxis(roadAxisArr, i, 'H');
      }
    }
  }

  const placedVCols: number[] = [];
  for (let x = 12; x < GRID_W - 12; x += 5) {
    if (isNearVMajor(x, 2)) continue;
    if (placedVCols.some((rx) => Math.abs(rx - x) <= 2)) continue;
    placedVCols.push(x);
    const isCollector = placedVCols.length % 2 === 1;
    for (let y = 12; y < GRID_H - 4; y++) {
      const i = idxOf(x, y);
      if (zoneArr[i] === 0) {
        if (isCollector && canBridgeWaterSpan(x, y, 'V')) {
          if (roadTierArr[i] === 0) {
            roadTierArr[i] = 2;
            markAxis(roadAxisArr, i, 'V');
          }
        }
        continue;
      }
      if (islandTileSet.has(i)) continue;
      if (zoneArr[i] === 1 && !isCollector) continue;
      if (roadTierArr[i] === 0) {
        roadTierArr[i] = isCollector ? 2 : 1;
        markAxis(roadAxisArr, i, 'V');
      } else if (roadTierArr[i] < 5) {
        markAxis(roadAxisArr, i, 'V');
      }
    }
  }

  const canPlaceParkRect = (px: number, py: number, pw: number, ph: number, allowClearLocal: boolean): boolean => {
    for (let dy = -1; dy <= ph; dy++) {
      for (let dx = -1; dx <= pw; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (!inBounds(tx, ty)) return false;
        const ti = idxOf(tx, ty);
        const inside = dx >= 0 && dx < pw && dy >= 0 && dy < ph;
        if (inside) {
          if (zoneArr[ti] === 0 || zoneArr[ti] === 5) return false;
          if (roadTierArr[ti] >= 2) return false;
          if (roadTierArr[ti] === 1 && !allowClearLocal) return false;
        } else {
          if (zoneArr[ti] === 5) return false;
        }
      }
    }
    return true;
  };

  const stampParkRect = (px: number, py: number, pw: number, ph: number) => {
    for (let dy = 0; dy < ph; dy++) {
      for (let dx = 0; dx < pw; dx++) {
        const ti = idxOf(px + dx, py + dy);
        zoneArr[ti] = 5;
        densityArr[ti] = 0;
        if (roadTierArr[ti] === 1) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
        }
      }
    }
  };

  const anchorParks: AnchorPark[] = [];
  const anchorCandidates = [
    { x: 75, y: 103, name: 'High Park' },
    { x: 166, y: 55, name: 'Ravine Commons Park' },
    { x: 104, y: 55, name: 'Queen Victoria Park' },
  ];
  for (const cand of anchorCandidates) {
    if (anchorParks.length >= 2) break;
    let placed = false;
    for (let radius = 0; radius <= 12 && !placed; radius++) {
      for (let oy = -radius; oy <= radius && !placed; oy++) {
        for (let ox = -radius; ox <= radius && !placed; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== radius) continue;
          const tx = cand.x + ox;
          const ty = cand.y + oy;
          if (canPlaceParkRect(tx, ty, 6, 6, true) && hasRoadAdjacentEdge(roadTierArr, tx, ty, 6, 6)) {
            stampParkRect(tx, ty, 6, 6);
            anchorParks.push({ x: tx, y: ty, w: 6, h: 6, name: cand.name });
            placed = true;
          }
        }
      }
    }
  }

  const parkDims: [number, number][] = [
    [2, 2], [2, 2], [2, 2], [2, 2],
    [2, 3], [3, 2], [2, 3],
    [3, 3], [3, 3],
    [3, 4], [4, 3],
    [4, 4],
  ];
  let parkAttempts = 0;
  let parksCreated = 0;
  let localCutCount = 0;
  while (parkAttempts < 420 && parksCreated < 58) {
    parkAttempts++;
    const [pw, ph] = parkDims[Math.floor(rng() * parkDims.length)];
    const px = 14 + Math.floor(rng() * (GRID_W - 28));
    const py = 14 + Math.floor(rng() * (GRID_H - 42));
    const centerZone = zoneArr[idxOf(px + 1, py + 1)];
    if (centerZone === 1 && rng() < 0.72) continue;

    const allowLocal = localCutCount < 5 && pw >= 3;
    if (canPlaceParkRect(px, py, pw, ph, allowLocal)) {
      let cutLocal = false;
      for (let dy = 0; dy < ph; dy++) {
        for (let dx = 0; dx < pw; dx++) {
          if (roadTierArr[idxOf(px + dx, py + dy)] === 1) cutLocal = true;
        }
      }
      if (cutLocal) localCutCount++;
      stampParkRect(px, py, pw, ph);
      parksCreated++;
    }
  }

  for (let y = 2; y < GRID_H - 2; y++) {
    for (let x = 2; x < GRID_W - 2; x++) {
      const i = idxOf(x, y);
      if (roadTierArr[i] !== 1) continue;
      let roadNbrs = 0;
      if (roadTierArr[idxOf(x + 1, y)] > 0) roadNbrs++;
      if (roadTierArr[idxOf(x - 1, y)] > 0) roadNbrs++;
      if (roadTierArr[idxOf(x, y + 1)] > 0) roadNbrs++;
      if (roadTierArr[idxOf(x, y - 1)] > 0) roadNbrs++;
      if (roadNbrs === 0) {
        roadTierArr[i] = 0;
        roadAxisArr[i] = '';
      }
    }
  }

  const hNum = [401, 403, 407, 417, 2, 16, 17, 40, 20][Math.floor(rng() * 9)];
  const vNum = [400, 404, 410, 427, 1, 11, 15, 99][Math.floor(rng() * 8)];
  const hBaseName = shuffledStreets[3] || 'Gardiner';
  const vBaseName = shuffledStreets[7] || 'Don Valley';
  const hTmpl = CANADIAN_HIGHWAY_TEMPLATES[Math.floor(rng() * CANADIAN_HIGHWAY_TEMPLATES.length)];
  const vTmpl = CANADIAN_HIGHWAY_TEMPLATES[(Math.floor(rng() * 4) + 1) % CANADIAN_HIGHWAY_TEMPLATES.length];
  const hHwyName = hTmpl(hNum, hBaseName);
  const vHwyName = vTmpl(vNum, vBaseName);

  for (let row = hHighwayY - 1; row <= hHighwayY + 1; row++) {
    highwayNames[`H:${row}`] = hHwyName;
  }
  for (let col = vHighwayX - 1; col <= vHighwayX + 1; col++) {
    highwayNames[`V:${col}`] = vHwyName;
  }

  const hCrossingsX = new Set<number>();
  for (let x = 0; x < GRID_W; x++) {
    if (x >= vHighwayX - 1 && x <= vHighwayX + 1) continue;
    const northRoad = roadTierArr[idxOf(x, hHighwayY - 2)];
    const southRoad = roadTierArr[idxOf(x, hHighwayY + 2)];
    if (northRoad >= 1 && northRoad <= 4 && southRoad >= 1 && southRoad <= 4) {
      hCrossingsX.add(x);
    }
  }
  const southHighwayTerminusY = dtY + 19;
  const vCrossingsY = new Set<number>();
  for (let y = 12; y <= southHighwayTerminusY - 2; y++) {
    if (y >= hHighwayY - 1 && y <= hHighwayY + 1) continue;
    const westRoad = roadTierArr[idxOf(vHighwayX - 2, y)];
    const eastRoad = roadTierArr[idxOf(vHighwayX + 2, y)];
    if (westRoad >= 1 && westRoad <= 4 && eastRoad >= 1 && eastRoad <= 4) {
      vCrossingsY.add(y);
    }
  }

  paintHorizontalCorridor(hHighwayY, 5, 3, 0, GRID_W - 1);
  paintVerticalCorridor(vHighwayX, 5, 3, 0, southHighwayTerminusY - 1);

  hCrossingsX.forEach((x) => {
    for (let dy = -1; dy <= 1; dy++) {
      const y = hHighwayY + dy;
      if (!inBounds(x, y)) continue;
      const i = idxOf(x, y);
      if (zoneArr[i] !== 0 && roadTierArr[i] === 5) {
        roadGradeArr[i] = 2;
        roadAxisArr[i] = 'X';
      }
    }
  });
  vCrossingsY.forEach((y) => {
    for (let dx = -1; dx <= 1; dx++) {
      const x = vHighwayX + dx;
      if (!inBounds(x, y)) continue;
      const i = idxOf(x, y);
      if (zoneArr[i] !== 0 && roadTierArr[i] === 5) {
        roadGradeArr[i] = 1;
        roadAxisArr[i] = 'X';
      }
    }
  });

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = vHighwayX + dx;
      const y = hHighwayY + dy;
      if (!inBounds(x, y)) continue;
      const i = idxOf(x, y);
      if (zoneArr[i] !== 0 && roadTierArr[i] === 5) {
        roadGradeArr[i] = 3;
        roadAxisArr[i] = 'X';
      }
    }
  }

  function clearInterchangeShoulder(cx: number, cy: number, halfSpanX: number, halfSpanY: number, clearLocalStreets: boolean) {
    for (let dy = -halfSpanY; dy <= halfSpanY; dy++) {
      for (let dx = -halfSpanX; dx <= halfSpanX; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;
        const i = idxOf(x, y);
        if (zoneArr[i] === 0) continue;
        if (roadTierArr[i] === 0) {
          zoneArr[i] = 1;
          densityArr[i] = 0;
        } else if (clearLocalStreets && roadTierArr[i] === 1) {
          roadTierArr[i] = 0;
          roadAxisArr[i] = '';
          roadGradeArr[i] = 0;
          zoneArr[i] = 1;
          densityArr[i] = 0;
        }
      }
    }
  }

  function place2x2RampBlock(rx: number, ry: number) {
    clearInterchangeShoulder(rx, ry, 2, 2, false);
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        if (!inBounds(x, y)) continue;
        const i = idxOf(x, y);
        if (zoneArr[i] === 0) continue;
        roadTierArr[i] = 6;
        roadAxisArr[i] = 'RAMP';
        roadGradeArr[i] = 0;
      }
    }
  }

  [62, dtX, 196].forEach((ax) => {
    place2x2RampBlock(ax + 2, hHighwayY + 2);
    place2x2RampBlock(ax - 2, hHighwayY - 3);
  });

  [74, dtY].forEach((ay) => {
    place2x2RampBlock(vHighwayX + 2, ay - 2);
    place2x2RampBlock(vHighwayX - 3, ay + 2);
  });

  clearInterchangeShoulder(vHighwayX, southHighwayTerminusY - 1, 5, 3, true);
  place2x2RampBlock(vHighwayX - 3, southHighwayTerminusY - 2);
  place2x2RampBlock(vHighwayX + 2, southHighwayTerminusY - 2);

  clearInterchangeShoulder(vHighwayX, hHighwayY, 6, 6, true);
  place2x2RampBlock(vHighwayX + 2, hHighwayY + 2);
  place2x2RampBlock(vHighwayX - 3, hHighwayY - 3);
  place2x2RampBlock(vHighwayX + 2, hHighwayY - 3);
  place2x2RampBlock(vHighwayX - 3, hHighwayY + 2);

  return { hHighwayY, vHighwayX, southHighwayTerminusY, anchorParks };
}

export function finalizeSurfaceRoadConnectivity(
  buf: CityGridBuffers,
  meta: RoadHighwayLayoutMeta,
  airportComplex: AirportComplex | undefined,
  universityComplex: UniversityComplex | undefined
): void {
  const {
    dtX,
    dtY,
    zoneArr,
    densityArr,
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
    bridges,
  } = buf;
  const { hHighwayY, vHighwayX, southHighwayTerminusY } = meta;

  const isReservedUrbanCorridorTile = (tx: number, ty: number): boolean => {
    if (Math.hypot(tx - dtX, ty - dtY) < 34) return true;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (
          airportTileSet.has(ni) ||
          universityTileSet.has(ni) ||
          portTileSet.has(ni) ||
          airportFrontageSet.has(ni) ||
          portFrontageSet.has(ni) ||
          roadTierArr[ni] === 5 ||
          roadTierArr[ni] === 6
        ) {
          return true;
        }
      }
    }
    let urbanScore = 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (roadTierArr[ni] > 0) continue;
        const z = zoneArr[ni];
        const d = densityArr[ni] || 0;
        if (z === 3 || z === 6) urbanScore += 2;
        if (d >= 2) urbanScore += 1.5;
        else if (z === 2 || z === 4) urbanScore += 0.35;
      }
    }
    return urbanScore >= 12;
  };

  const countRuralSurroundings = (tx: number, ty: number): number => {
    let developed = 0;
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (roadTierArr[ni] > 0) continue;
        const z = zoneArr[ni];
        if (z === 2 || z === 3 || z === 4 || z === 6) developed++;
      }
    }
    return developed;
  };

  // Convert outer non-urban stretches of 2-tile arterial corridors into 2-tile County Highway (Tier 8, 80 km/h)
  // and outermost rural stretches into 2-tile County Road (Tier 7, 70 km/h, 1+1 lanes with gravel shoulders).
  const applyConcessionHighwayConversionPass = () => {
    const hArterialYs = [22, 48, 74, 96, dtY, dtY + 19];
    const vArterialXs = [28, 62, 94, dtX, 156, 196, 228];

    const convertSpans = (isHoriz: boolean, bandCoord: number) => {
      const length = isHoriz ? GRID_W : GRID_H;
      const eligible = new Uint8Array(length);
      for (let p = 0; p < length; p++) {
        const x0 = isHoriz ? p : bandCoord;
        const y0 = isHoriz ? bandCoord : p;
        const x1 = isHoriz ? p : bandCoord + 1;
        const y1 = isHoriz ? bandCoord + 1 : p;
        if (!inBounds(x0, y0) || !inBounds(x1, y1)) continue;
        const i0 = idxOf(x0, y0);
        const i1 = idxOf(x1, y1);
        const t0 = roadTierArr[i0];
        const t1 = roadTierArr[i1];
        if ((t0 !== 3 && t0 !== 4) || (t1 !== 3 && t1 !== 4)) continue;
        if (isReservedUrbanCorridorTile(x0, y0) || isReservedUrbanCorridorTile(x1, y1)) continue;
        eligible[p] = 1;
      }

      // Extract contiguous eligible spans >= 8 tiles
      let p = 0;
      while (p < length) {
        if (!eligible[p]) {
          p++;
          continue;
        }
        let end = p;
        while (end + 1 < length && eligible[end + 1]) end++;
        if (end - p + 1 >= 8) {
          for (let q = p; q <= end; q++) {
            const x0 = isHoriz ? q : bandCoord;
            const y0 = isHoriz ? bandCoord : q;
            const x1 = isHoriz ? q : bandCoord + 1;
            const y1 = isHoriz ? bandCoord + 1 : q;
            roadTierArr[idxOf(x0, y0)] = 8;
            roadTierArr[idxOf(x1, y1)] = 8;
          }

          // Identify far-outer rural sub-runs eligible for 2-tile Tier 7 County Road (1+1 lanes)
          const tier7Eligible = new Uint8Array(end - p + 1);
          for (let q = p + 2; q <= end - 2; q++) {
            const x0 = isHoriz ? q : bandCoord;
            const y0 = isHoriz ? bandCoord : q;
            const x1 = isHoriz ? q : bandCoord + 1;
            const y1 = isHoriz ? bandCoord + 1 : q;
            if (Math.hypot(x0 - dtX, y0 - dtY) < 52) continue;
            if (countRuralSurroundings(x0, y0) > 12) continue;

            // Keep 2+2 County Highway through major cross intersections
            const hasMajorCross = isHoriz
              ? (y0 > 0 && roadTierArr[idxOf(x0, y0 - 1)] >= 2) ||
                (y1 + 1 < GRID_H && roadTierArr[idxOf(x1, y1 + 1)] >= 2)
              : (x0 > 0 && roadTierArr[idxOf(x0 - 1, y0)] >= 2) ||
                (x1 + 1 < GRID_W && roadTierArr[idxOf(x1 + 1, y1)] >= 2);
            if (hasMajorCross) continue;
            tier7Eligible[q - p] = 1;
          }

          let sq = 0;
          while (sq < tier7Eligible.length) {
            if (!tier7Eligible[sq]) {
              sq++;
              continue;
            }
            let sEnd = sq;
            while (sEnd + 1 < tier7Eligible.length && tier7Eligible[sEnd + 1]) sEnd++;
            if (sEnd - sq + 1 >= 7) {
              for (let k = sq; k <= sEnd; k++) {
                const q = p + k;
                const x0 = isHoriz ? q : bandCoord;
                const y0 = isHoriz ? bandCoord : q;
                const x1 = isHoriz ? q : bandCoord + 1;
                const y1 = isHoriz ? bandCoord + 1 : q;
                const i0 = idxOf(x0, y0);
                const i1 = idxOf(x1, y1);
                roadTierArr[i0] = 7;
                roadAxisArr[i0] = isHoriz ? 'H' : 'V';
                roadTierArr[i1] = 7;
                roadAxisArr[i1] = isHoriz ? 'H' : 'V';
              }
            }
            sq = sEnd + 1;
          }
        }
        p = end + 1;
      }
    };

    for (const ay of hArterialYs) convertSpans(true, ay);
    for (const ax of vArterialXs) convertSpans(false, ax);

    // Sync bridge metadata tier labels
    for (const br of bridges) {
      const bi = idxOf(br.x, br.y);
      if (isSurfaceRoadTier(roadTierArr[bi])) {
        br.tier = roadTierArr[bi];
      }
    }

    // Keep Concession intersections sparse: disconnect Tier 1 local streets from abutting Concessions
    // (Collectors 2, Arterials 3-4, and Concessions 7-8 retain intersections).
    for (let y = 1; y < GRID_H - 1; y++) {
      for (let x = 1; x < GRID_W - 1; x++) {
        const i = idxOf(x, y);
        if (!isConcessionRoadTier(roadTierArr[i])) continue;
        for (const [dx, dy] of BFS_DIRS) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (roadTierArr[ni] !== 1) continue;
          // Do not sever if tile is adjacent to a bridge or port/airport frontage
          if (airportFrontageSet.has(ni) || portFrontageSet.has(ni)) continue;
          roadTierArr[ni] = 0;
          roadAxisArr[ni] = '';
          roadGradeArr[ni] = 0;
        }
      }
    }
  };

  applyConcessionHighwayConversionPass();

  const isSurfaceRoadWalkTile = (ti: number) => isSurfaceRoadTier(roadTierArr[ti]);

  const computeDistToSurfaceRoad = (): Int16Array => {
    const dist = new Int16Array(TOTAL_TILES).fill(999);
    const roadQ: number[] = [];
    for (let i = 0; i < TOTAL_TILES; i++) {
      if (isSurfaceRoadWalkTile(i)) {
        dist[i] = 0;
        roadQ.push(i);
      }
    }
    let rHead = 0;
    while (rHead < roadQ.length) {
      const ci = roadQ[rHead++];
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      const nd = dist[ci] + 1;
      if (nd > 6) continue;
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (zoneArr[ni] === 0) continue;
        if (roadTierArr[ni] === 6) continue;
        if (roadTierArr[ni] === 5) {
          const g = roadGradeArr[ni];
          const okOverpass = (g === 1 && dy === 0) || (g === 2 && dx === 0);
          if (!okOverpass) continue;
        }
        if (nd < dist[ni]) {
          dist[ni] = nd;
          roadQ.push(ni);
        }
      }
    }
    return dist;
  };

  let distToRoad = computeDistToSurfaceRoad();

  const isDistRuleExemptTile = (ti: number): boolean =>
    zoneArr[ti] === 0 ||
    zoneArr[ti] === 5 ||
    regionalRowArr[ti] > 0 ||
    airportTileSet.has(ti) ||
    universityTileSet.has(ti) ||
    portTileSet.has(ti);

  const canPlaceLocalTile = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (isDistRuleExemptTile(ti)) return false;
    if (airportClearwaySet?.has(ti)) return false;
    const rt = roadTierArr[ti];
    if (rt === 5 || rt === 6) return false;
    return true;
  };

  const isBuiltDistrictTile = (tx: number, ty: number): boolean => {
    if (Math.hypot(tx - dtX, ty - dtY) < 44) return true;
    const ti = idxOf(tx, ty);
    if ((densityArr[ti] || 0) >= 2 || zoneArr[ti] === 3 || zoneArr[ti] === 6) return true;
    let devCount = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        const nz = zoneArr[ni];
        if ((nz === 2 || nz === 3 || nz === 4 || nz === 6) && roadTierArr[ni] === 0) {
          devCount++;
          if (devCount >= 14) return true;
        }
      }
    }
    return false;
  };

  const tryStampThroughStreet = (sx: number, sy: number): boolean => {
    let bestChain: { tiles: { x: number; y: number }[]; axis: 'H' | 'V'; score: number } | null = null;

    for (const axis of ['H', 'V'] as const) {
      const dx = axis === 'H' ? 1 : 0;
      const dy = axis === 'V' ? 1 : 0;

      const traceDir = (dir: 1 | -1) => {
        const seg: { x: number; y: number }[] = [];
        let endTier = 0;
        for (let step = dir === 1 ? 1 : 0; step <= 20; step++) {
          const cx = sx + dx * dir * step;
          const cy = sy + dy * dir * step;
          if (!canPlaceLocalTile(cx, cy)) break;
          const ci = idxOf(cx, cy);
          const rt = roadTierArr[ci];
          if (isSurfaceRoadTier(rt)) {
            if (isConcessionRoadTier(rt)) break;
            endTier = rt;
            break;
          }
          const perpSame =
            axis === 'H'
              ? (inBounds(cx, cy - 1) && isSurfaceRoadTier(roadTierArr[idxOf(cx, cy - 1)]) && roadAxisArr[idxOf(cx, cy - 1)] === 'H') ||
                (inBounds(cx, cy + 1) && isSurfaceRoadTier(roadTierArr[idxOf(cx, cy + 1)]) && roadAxisArr[idxOf(cx, cy + 1)] === 'H')
              : (inBounds(cx - 1, cy) && isSurfaceRoadTier(roadTierArr[idxOf(cx - 1, cy)]) && roadAxisArr[idxOf(cx - 1, cy)] === 'V') ||
                (inBounds(cx + 1, cy) && isSurfaceRoadTier(roadTierArr[idxOf(cx + 1, cy)]) && roadAxisArr[idxOf(cx + 1, cy)] === 'V');
          if (perpSame) break;
          seg.push({ x: cx, y: cy });
        }
        return { seg, endTier };
      };

      const neg = traceDir(-1);
      const pos = traceDir(1);
      if (neg.endTier === 0 || pos.endTier === 0) continue;
      const combined = [...neg.seg.reverse(), ...pos.seg];
      if (combined.length === 0 || combined.length > 24) continue;

      const collectorBonus = (neg.endTier >= 2 ? 3 : 0) + (pos.endTier >= 2 ? 3 : 0);
      const score = combined.length - collectorBonus;
      if (!bestChain || score < bestChain.score) {
        bestChain = { tiles: combined, axis, score };
      }
    }

    if (!bestChain) return false;
    for (const seg of bestChain.tiles) {
      const si = idxOf(seg.x, seg.y);
      if (roadTierArr[si] === 0) {
        roadTierArr[si] = 1;
        markAxis(roadAxisArr, si, bestChain.axis);
      }
    }
    return true;
  };

  // District-driven continuous through-street passes to keep built-up urban/suburban blocks <= 4 tiles from surface roads
  for (let pass = 0; pass < 3; pass++) {
    let stampedInPass = false;
    for (let y = 8; y < GRID_H - 4; y += 2) {
      for (let x = 8; x < GRID_W - 8; x += 2) {
        const i = idxOf(x, y);
        const z = zoneArr[i];
        if (
          (z === 2 || z === 3 || z === 4 || z === 6) &&
          roadTierArr[i] === 0 &&
          !isDistRuleExemptTile(i) &&
          distToRoad[i] > 4 &&
          isBuiltDistrictTile(x, y)
        ) {
          if (tryStampThroughStreet(x, y)) {
            distToRoad = computeDistToSurfaceRoad();
            stampedInPass = true;
          }
        }
      }
    }
    if (!stampedInPass) break;
  }

  const visitedRoad = new Uint8Array(TOTAL_TILES);
  const canStepSurfaceBfs = (cx: number, cy: number, dx: number, dy: number, nx: number, ny: number): boolean => {
    const ci = idxOf(cx, cy);
    const ni = idxOf(nx, ny);
    const cTier = roadTierArr[ci];
    const nTier = roadTierArr[ni];
    const cGrade = roadGradeArr[ci];
    const nGrade = roadGradeArr[ni];

    if (nTier === 0 || nTier === 6) return false;
    if (nTier === 5) {
      const okOverpass = (nGrade === 1 && dy === 0) || (nGrade === 2 && dx === 0);
      if (!okOverpass) return false;
      if (cTier === 5 && cGrade !== nGrade) return false;
      return true;
    }
    if (cTier === 5) {
      return (cGrade === 1 && dy === 0) || (cGrade === 2 && dx === 0);
    }
    return true;
  };

  const runSurfaceBfs = (sx: number, sy: number): number[] => {
    const comp: number[] = [];
    const q: number[] = [idxOf(sx, sy)];
    visitedRoad[idxOf(sx, sy)] = 1;
    let head = 0;
    while (head < q.length) {
      const ci = q[head++];
      comp.push(ci);
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (visitedRoad[ni]) continue;
        if (!canStepSurfaceBfs(cx, cy, dx, dy, nx, ny)) continue;
        visitedRoad[ni] = 1;
        q.push(ni);
      }
    }
    return comp;
  };

  const mainComp = runSurfaceBfs(dtX, dtY);
  const mainSurfaceSet = new Set(mainComp.filter((i) => isSurfaceRoadTier(roadTierArr[i])));

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      if (isSurfaceRoadTier(roadTierArr[i]) && !visitedRoad[i]) {
        const islandComp = runSurfaceBfs(x, y);
        let bridged = false;

        if (islandComp.length > 8) {
          const parent = new Map<number, number>();
          const bq: number[] = [];
          for (const ii of islandComp) {
            if (isSurfaceRoadTier(roadTierArr[ii])) {
              parent.set(ii, -1);
              bq.push(ii);
            }
          }
          let hitTarget: number | null = null;
          let bh = 0;
          while (bh < bq.length && bh < 4500) {
            const ci = bq[bh++];
            if (mainSurfaceSet.has(ci)) {
              hitTarget = ci;
              break;
            }
            const cx = ci % GRID_W;
            const cy = Math.floor(ci / GRID_W);
            for (const [dx, dy] of BFS_DIRS) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (!inBounds(nx, ny)) continue;
              const ni = idxOf(nx, ny);
              if (parent.has(ni)) continue;
              if (roadTierArr[ni] === 6) continue;
              if (roadTierArr[ni] === 5) {
                const g = roadGradeArr[ni];
                if (!((g === 1 && dy === 0) || (g === 2 && dx === 0))) continue;
              }
              if (zoneArr[ni] === 0 && !mainSurfaceSet.has(ni)) continue;
              if (
                (zoneArr[ni] === 5 ||
                  airportTileSet.has(ni) ||
                  airportClearwaySet?.has(ni) ||
                  universityTileSet.has(ni)) &&
                roadTierArr[ni] === 0
              ) {
                continue;
              }
              parent.set(ni, ci);
              bq.push(ni);
            }
          }

          if (hitTarget !== null) {
            let cur = hitTarget;
            while (cur !== -1) {
              const prev = parent.get(cur) ?? -1;
              if (roadTierArr[cur] === 0) {
                const cx = cur % GRID_W;
                const px = prev >= 0 ? prev % GRID_W : cx;
                roadTierArr[cur] = 2;
                markAxis(roadAxisArr, cur, cx !== px ? 'H' : 'V');
                mainSurfaceSet.add(cur);
              }
              cur = prev;
            }
            for (const ii of islandComp) {
              if (isSurfaceRoadTier(roadTierArr[ii])) mainSurfaceSet.add(ii);
            }
            bridged = true;
          }
        }

        if (!bridged) {
          for (const ti of islandComp) {
            if (isSurfaceRoadTier(roadTierArr[ti])) {
              roadTierArr[ti] = 0;
              roadAxisArr[ti] = '';
              roadGradeArr[ti] = 0;
            }
          }
        }
      }
    }
  }

  if (airportComplex) {
    const terms =
      airportComplex.terminalRects && airportComplex.terminalRects.length > 0
        ? airportComplex.terminalRects
        : [airportComplex.terminalRect];
    for (const tr of terms) {
      for (let fx = tr.x; fx < tr.x + tr.w; fx++) {
        if (inBounds(fx, tr.y - 1)) airportFrontageSet.add(idxOf(fx, tr.y - 1));
        if (inBounds(fx, tr.y + tr.h)) airportFrontageSet.add(idxOf(fx, tr.y + tr.h));
      }
      for (let fy = tr.y; fy < tr.y + tr.h; fy++) {
        if (inBounds(tr.x - 1, fy)) airportFrontageSet.add(idxOf(tr.x - 1, fy));
        if (inBounds(tr.x + tr.w, fy)) airportFrontageSet.add(idxOf(tr.x + tr.w, fy));
      }
    }
  }

  const revalidateHighwayOverpasses = () => {
    for (let x = 0; x < GRID_W; x++) {
      if (x >= vHighwayX - 1 && x <= vHighwayX + 1) continue;
      const centerIdx = idxOf(x, hHighwayY);
      if (roadTierArr[centerIdx] === 5 && roadGradeArr[centerIdx] === 2) {
        const nRoad = hHighwayY >= 2 ? roadTierArr[idxOf(x, hHighwayY - 2)] : 0;
        const sRoad = hHighwayY + 2 < GRID_H ? roadTierArr[idxOf(x, hHighwayY + 2)] : 0;
        const ok = isSurfaceRoadTier(nRoad) && isSurfaceRoadTier(sRoad);
        if (!ok) {
          for (let dy = -1; dy <= 1; dy++) {
            const hi = idxOf(x, hHighwayY + dy);
            if (roadTierArr[hi] === 5) {
              roadGradeArr[hi] = 0;
              roadAxisArr[hi] = 'H';
            }
          }
        }
      }
    }
    for (let y = 0; y < southHighwayTerminusY; y++) {
      if (y >= hHighwayY - 1 && y <= hHighwayY + 1) continue;
      const centerIdx = idxOf(vHighwayX, y);
      if (roadTierArr[centerIdx] === 5 && roadGradeArr[centerIdx] === 1) {
        const wRoad = vHighwayX >= 2 ? roadTierArr[idxOf(vHighwayX - 2, y)] : 0;
        const eRoad = vHighwayX + 2 < GRID_W ? roadTierArr[idxOf(vHighwayX + 2, y)] : 0;
        const ok = isSurfaceRoadTier(wRoad) && isSurfaceRoadTier(eRoad);
        if (!ok) {
          for (let dx = -1; dx <= 1; dx++) {
            const vi = idxOf(vHighwayX + dx, y);
            if (roadTierArr[vi] === 5) {
              roadGradeArr[vi] = 0;
              roadAxisArr[vi] = 'V';
            }
          }
        }
      }
    }
  };

  pruneDeadEndStreets(buf);
  revalidateHighwayOverpasses();
  pruneDeadEndStreets(buf);
  ensureUniversityRoadAccess(buf, universityComplex);
  revalidateHighwayOverpasses();
  pruneDeadEndStreets(buf);
  cleanDividedArterialPairsAndTransitions(buf);
  pruneDeadEndStreets(buf);
  revalidateHighwayOverpasses();
  recomputeSurfaceRoadAxes(buf);
  for (let bi = bridges.length - 1; bi >= 0; bi--) {
    if (!isSurfaceRoadTier(roadTierArr[idxOf(bridges[bi].x, bridges[bi].y)])) {
      bridges.splice(bi, 1);
    }
  }

  // Unified <= 4-tile surface road rule: revert any remaining > 4-tile rural/pinched R/C/I pockets cleanly back to Undeveloped
  distToRoad = computeDistToSurfaceRoad();
  for (let i = 0; i < TOTAL_TILES; i++) {
    const z = zoneArr[i];
    if ((z === 2 || z === 3 || z === 4) && roadTierArr[i] === 0 && !isDistRuleExemptTile(i) && distToRoad[i] > 4) {
      zoneArr[i] = 1;
      densityArr[i] = 0;
    }
  }
}
