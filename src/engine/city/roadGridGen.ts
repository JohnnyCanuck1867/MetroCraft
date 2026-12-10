import {
  AirportComplex,
  CANADIAN_HIGHWAY_TEMPLATES,
  GRID_H,
  GRID_W,
  TOTAL_TILES,
  UniversityComplex,
} from '../../types/game';
import { AnchorPark, ensureUniversityRoadAccess } from './campusAndPoiGen';
import {
  BFS_DIRS,
  CityGridBuffers,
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
  for (let y = 12; y < GRID_H - 4; y += 6) {
    if (isNearHMajor(y, 2)) continue;
    if (placedHRows.some((ry) => Math.abs(ry - y) <= 2)) continue;
    placedHRows.push(y);
    const isCollector = y % 12 === 0;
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
      } else {
        markAxis(roadAxisArr, i, 'H');
      }
    }
  }

  const placedVCols: number[] = [];
  for (let x = 12; x < GRID_W - 12; x += 6) {
    if (isNearVMajor(x, 2)) continue;
    if (placedVCols.some((rx) => Math.abs(rx - x) <= 2)) continue;
    placedVCols.push(x);
    const isCollector = x % 12 === 0;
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
      } else {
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
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    airportTileSet,
    universityTileSet,
    portTileSet,
    airportFrontageSet,
  } = buf;
  const { hHighwayY, vHighwayX, southHighwayTerminusY } = meta;

  const isSurfaceRoadWalkTile = (ti: number) =>
    roadTierArr[ti] >= 1 && roadTierArr[ti] <= 4;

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
      if (nd > 7) continue;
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

  const canPlaceLocalTile = (tx: number, ty: number) => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (
      zoneArr[ti] === 0 ||
      zoneArr[ti] === 5 ||
      airportTileSet.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti)
    ) {
      return false;
    }
    if (roadTierArr[ti] >= 5) return false;
    return true;
  };

  for (let y = 14; y < GRID_H - 4; y += 6) {
    for (let x = 14; x < GRID_W - 14; x += 6) {
      const i = idxOf(x, y);
      const z = zoneArr[i];
      if (
        (z === 2 || z === 3 || z === 4 || z === 6) &&
        !airportTileSet.has(i) &&
        !universityTileSet.has(i) &&
        !portTileSet.has(i) &&
        distToRoad[i] > 6
      ) {
        let bestChain: { x: number; y: number; axis: 'H' | 'V' }[] | null = null;
        for (const [dx, dy] of BFS_DIRS) {
          const axis: 'H' | 'V' = dx !== 0 ? 'H' : 'V';
          const chain: { x: number; y: number; axis: 'H' | 'V' }[] = [];
          let hitRoad = false;
          for (let step = 0; step <= 18; step++) {
            const cx = x + dx * step;
            const cy = y + dy * step;
            if (!canPlaceLocalTile(cx, cy)) break;
            const ci = idxOf(cx, cy);
            if (roadTierArr[ci] >= 1 && roadTierArr[ci] <= 4) {
              hitRoad = true;
              break;
            }
            const perpHasSameAxis =
              axis === 'H'
                ? (inBounds(cx, cy - 1) && roadTierArr[idxOf(cx, cy - 1)] >= 1 && roadAxisArr[idxOf(cx, cy - 1)] === 'H') ||
                  (inBounds(cx, cy + 1) && roadTierArr[idxOf(cx, cy + 1)] >= 1 && roadAxisArr[idxOf(cx, cy + 1)] === 'H')
                : (inBounds(cx - 1, cy) && roadTierArr[idxOf(cx - 1, cy)] >= 1 && roadAxisArr[idxOf(cx - 1, cy)] === 'V') ||
                  (inBounds(cx + 1, cy) && roadTierArr[idxOf(cx + 1, cy)] >= 1 && roadAxisArr[idxOf(cx + 1, cy)] === 'V');
            if (perpHasSameAxis) break;
            chain.push({ x: cx, y: cy, axis });
          }
          if (hitRoad && chain.length > 0 && (!bestChain || chain.length < bestChain.length)) {
            bestChain = chain;
          }
        }

        if (bestChain) {
          for (const seg of bestChain) {
            const si = idxOf(seg.x, seg.y);
            if (roadTierArr[si] === 0) {
              roadTierArr[si] = 1;
              markAxis(roadAxisArr, si, seg.axis);
            }
          }
          distToRoad = computeDistToSurfaceRoad();
        }
      }
    }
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
  const mainSurfaceSet = new Set(mainComp.filter((i) => roadTierArr[i] >= 1 && roadTierArr[i] <= 4));

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      if (roadTierArr[i] >= 1 && roadTierArr[i] <= 4 && !visitedRoad[i]) {
        const islandComp = runSurfaceBfs(x, y);
        let bridged = false;

        if (islandComp.length > 8) {
          const parent = new Map<number, number>();
          const bq: number[] = [];
          for (const ii of islandComp) {
            if (roadTierArr[ii] >= 1 && roadTierArr[ii] <= 4) {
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
              if ((zoneArr[ni] === 5 || airportTileSet.has(ni) || universityTileSet.has(ni)) && roadTierArr[ni] === 0) {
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
              if (roadTierArr[ii] >= 1 && roadTierArr[ii] <= 4) mainSurfaceSet.add(ii);
            }
            bridged = true;
          }
        }

        if (!bridged) {
          for (const ti of islandComp) {
            if (roadTierArr[ti] >= 1 && roadTierArr[ti] <= 4) {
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
    const tr = airportComplex.terminalRect;
    const fy = tr.y - 1;
    for (let fx = tr.x; fx < tr.x + tr.w; fx++) {
      if (inBounds(fx, fy)) airportFrontageSet.add(idxOf(fx, fy));
    }
  }

  const revalidateHighwayOverpasses = () => {
    for (let x = 0; x < GRID_W; x++) {
      if (x >= vHighwayX - 1 && x <= vHighwayX + 1) continue;
      const centerIdx = idxOf(x, hHighwayY);
      if (roadTierArr[centerIdx] === 5 && roadGradeArr[centerIdx] === 2) {
        const nRoad = hHighwayY >= 2 ? roadTierArr[idxOf(x, hHighwayY - 2)] : 0;
        const sRoad = hHighwayY + 2 < GRID_H ? roadTierArr[idxOf(x, hHighwayY + 2)] : 0;
        const ok = nRoad >= 1 && nRoad <= 4 && sRoad >= 1 && sRoad <= 4;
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
        const ok = wRoad >= 1 && wRoad <= 4 && eRoad >= 1 && eRoad <= 4;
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
  revalidateHighwayOverpasses();
  recomputeSurfaceRoadAxes(buf);
}
