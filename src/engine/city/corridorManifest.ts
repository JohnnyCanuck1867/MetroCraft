import {
  CANADIAN_HIGHWAY_TEMPLATES,
  GRID_H,
  GRID_W,
  TOTAL_TILES,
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
  MASK_ISLAND,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_WATER,
  canBridgeWaterSpanForBuf,
  connectStubToMainNetwork,
  ensureReservationState,
  getConsecutiveRailOverlapLen,
} from './macroReservation';

export interface CorridorDef {
  id: string;
  axis: 'H' | 'V';
  baseCoord: number;
  tier: number;
  width: 2;
  name: string;
  minSpan: number;
  maxSpan: number;
}

export interface HighwayDef {
  id: string;
  axis: 'H' | 'V';
  coord: number;
  width: 3;
  minSpan: number;
  maxSpan: number;
  name: string;
}

export interface RealizedCorridor {
  id: string;
  axis: 'H' | 'V';
  baseCoord: number;
  tier: number;
  coordByPos: Int16Array;
}

export interface CorridorManifest {
  hHighway: HighwayDef;
  vHighway: HighwayDef;
  southHighwayTerminusY: number;
  hArterials: CorridorDef[];
  vArterials: CorridorDef[];
  majorArterialYs: number[];
  majorArterialXs: number[];
  rampXs: number[];
  rampYs: number[];
  sharedBridgeRows: number[];
  realizedCorridors: RealizedCorridor[];
}

export function createCorridorManifest(buf: CityGridBuffers): CorridorManifest {
  const { rng, dtX, dtY, hStreetNames, vStreetNames, highwayNames, shuffledStreets } = buf;

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const randInt = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

  // Seeded highway centerlines with safe margin from map edges, downtown, and airport/lakefront bands
  const hHighwayY = clamp(36 + randInt(-6, 6), 30, 42);
  const vHighwayX = clamp(44 + randInt(-8, 8), 36, 52);

  // Seeded arterial coordinates with enforced minimum corridor separation (downtown spine stays pinned to dtX/dtY)
  const h0 = clamp(hHighwayY - randInt(12, 16), 14, hHighwayY - 9);
  const h1 = clamp(hHighwayY + randInt(10, 15), hHighwayY + 9, 62);
  const h2 = clamp(h1 + randInt(21, 29), h1 + 16, 86);
  const h3 = clamp(h2 + randInt(18, 26), h2 + 15, dtY - 12);
  const h4 = dtY;
  const h5 = clamp(dtY + randInt(16, 22), dtY + 15, GRID_H - 42);

  // Vary N/S highway south terminus from short Allen-style stub (h1/h2) to mid-city (h3/h4) to full 427 (h5)
  const termRoll = rng();
  const southHighwayTerminusY =
    termRoll < 0.2 ? h1 : termRoll < 0.4 ? h2 : termRoll < 0.58 ? h3 : termRoll < 0.72 ? h4 : h5;

  const hNum = [401, 403, 407, 417, 2, 16, 17, 40, 20][Math.floor(rng() * 9)];
  const vNum = [400, 404, 410, 427, 1, 11, 15, 99][Math.floor(rng() * 8)];
  const hBaseName = shuffledStreets[3] || 'Gardiner';
  const vBaseName = shuffledStreets[7] || 'Don Valley';
  const hTmpl = CANADIAN_HIGHWAY_TEMPLATES[Math.floor(rng() * CANADIAN_HIGHWAY_TEMPLATES.length)];
  const vTmpl =
    CANADIAN_HIGHWAY_TEMPLATES[(Math.floor(rng() * 4) + 1) % CANADIAN_HIGHWAY_TEMPLATES.length];
  const hHwyName = hTmpl(hNum, hBaseName);
  const vHwyName = vTmpl(vNum, vBaseName);

  for (let row = hHighwayY - 1; row <= hHighwayY + 1; row++) {
    highwayNames[`H:${row}`] = hHwyName;
  }
  for (let col = vHighwayX - 1; col <= vHighwayX + 1; col++) {
    highwayNames[`V:${col}`] = vHwyName;
  }

  const v0 = clamp(vHighwayX - randInt(14, 19), 14, vHighwayX - 10);
  const v1 = clamp(vHighwayX + randInt(14, 22), vHighwayX + 10, 78);
  const v2 = clamp(v1 + randInt(25, 36), v1 + 18, dtX - 16);
  const v3 = dtX;
  const v4 = clamp(dtX + randInt(28, 38), dtX + 20, 172);
  const v5 = clamp(v4 + randInt(32, 44), v4 + 24, 210);
  const v6 = clamp(v5 + randInt(26, 36), v5 + 20, GRID_W - 18);

  const hCoords: { y: number; tier: number }[] = [
    { y: h0, tier: 3 },
    { y: h1, tier: 4 },
    { y: h2, tier: 3 },
    { y: h3, tier: 4 },
    { y: h4, tier: 4 },
    { y: h5, tier: 3 },
  ];
  const vCoords: { x: number; tier: number }[] = [
    { x: v0, tier: 3 },
    { x: v1, tier: 4 },
    { x: v2, tier: 3 },
    { x: v3, tier: 4 },
    { x: v4, tier: 3 },
    { x: v5, tier: 4 },
    { x: v6, tier: 3 },
  ];

  const hArterials: CorridorDef[] = hCoords.map((a, idx) => {
    const name = hStreetNames[a.y] || `${shuffledStreets[idx % shuffledStreets.length]} Ave`;
    if (a.y + 1 < GRID_H) hStreetNames[a.y + 1] = name;
    hStreetNames[a.y] = name;
    return {
      id: `art_h_${idx}`,
      axis: 'H',
      baseCoord: a.y,
      tier: a.tier,
      width: 2,
      name,
      minSpan: 0,
      maxSpan: GRID_W - 1,
    };
  });

  const vArterials: CorridorDef[] = vCoords.map((a, idx) => {
    const name = vStreetNames[a.x] || `${shuffledStreets[(idx + 12) % shuffledStreets.length]} St`;
    if (a.x + 1 < GRID_W) vStreetNames[a.x + 1] = name;
    vStreetNames[a.x] = name;
    return {
      id: `art_v_${idx}`,
      axis: 'V',
      baseCoord: a.x,
      tier: a.tier,
      width: 2,
      name,
      minSpan: 0,
      maxSpan: GRID_H - 5,
    };
  });

  // Shared cross-river collector rows pinned with seeded variable spacing so west/east banks align at bridges
  const sharedBridgeRows: number[] = [];
  const isNearHMaj = (y: number) =>
    Math.abs(y - hHighwayY) <= 3 || hArterials.some((a) => y >= a.baseCoord - 2 && y <= a.baseCoord + 3);
  let by = 12 + randInt(0, 3);
  while (by < GRID_H - 18) {
    if (!isNearHMaj(by) && !sharedBridgeRows.some((ry) => Math.abs(ry - by) <= 5)) {
      sharedBridgeRows.push(by);
    }
    by += randInt(8, 12);
  }

  const rampXs = [v1, v3, v5];
  const rampYs = [h2, h4].filter((y) => y < southHighwayTerminusY - 5);

  return {
    hHighway: {
      id: 'hwy_h_main',
      axis: 'H',
      coord: hHighwayY,
      width: 3,
      minSpan: 0,
      maxSpan: GRID_W - 1,
      name: hHwyName,
    },
    vHighway: {
      id: 'hwy_v_main',
      axis: 'V',
      coord: vHighwayX,
      width: 3,
      minSpan: 0,
      maxSpan: southHighwayTerminusY - 1,
      name: vHwyName,
    },
    southHighwayTerminusY,
    hArterials,
    vArterials,
    majorArterialYs: [h1, h2, h3, h4],
    majorArterialXs: [v1, v2, v3, v4, v5],
    rampXs,
    rampYs,
    sharedBridgeRows,
    realizedCorridors: [],
  };
}

export function realizeCorridorManifest(
  buf: CityGridBuffers,
  manifest: CorridorManifest
): void {
  const {
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    bridges,
    hStreetNames,
    vStreetNames,
  } = buf;
  const { mask, stubs } = ensureReservationState(buf);

  const canStampArterialPairAt = (
    axis: 'H' | 'V',
    pos: number,
    coord: number,
    allowWaterBridge: boolean
  ): boolean => {
    const x0 = axis === 'H' ? pos : coord;
    const y0 = axis === 'H' ? coord : pos;
    const x1 = axis === 'H' ? pos : coord + 1;
    const y1 = axis === 'H' ? coord + 1 : pos;
    if (!inBounds(x0, y0) || !inBounds(x1, y1)) return false;
    const i0 = idxOf(x0, y0);
    const i1 = idxOf(x1, y1);
    const hardFlags = MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION | MASK_ISLAND;
    if ((mask[i0] & hardFlags) !== 0 || (mask[i1] & hardFlags) !== 0) return false;
    if (zoneArr[i0] === 0 || zoneArr[i1] === 0) {
      if (!allowWaterBridge) return false;
      if (
        !canBridgeWaterSpanForBuf(buf, x0, y0, axis) ||
        !canBridgeWaterSpanForBuf(buf, x1, y1, axis)
      ) {
        return false;
      }
    }
    if ((regionalRowArr[i0] ?? 0) > 0 || (regionalRowArr[i1] ?? 0) > 0) {
      if (
        getConsecutiveRailOverlapLen(buf, x0, y0, axis, 4) >= 4 ||
        getConsecutiveRailOverlapLen(buf, x1, y1, axis, 4) >= 4
      ) {
        return false;
      }
    }
    return true;
  };

  // 1. Realize Primary 2-Lane Arterials strictly straight along centerline (clean gaps at Phase 1A obstacles)
  const stampCorridor = (c: CorridorDef): RealizedCorridor => {
    const len = c.axis === 'H' ? GRID_W : GRID_H;
    const coordByPos = new Int16Array(len).fill(-1);

    for (let pos = c.minSpan; pos <= c.maxSpan; pos++) {
      if (canStampArterialPairAt(c.axis, pos, c.baseCoord, true)) {
        coordByPos[pos] = c.baseCoord;
      } else {
        coordByPos[pos] = -1;
      }
    }

    for (let pos = c.minSpan; pos <= c.maxSpan; pos++) {
      const coord = coordByPos[pos];
      if (coord < 0) continue;
      for (let d = 0; d < 2; d++) {
        const tx = c.axis === 'H' ? pos : coord + d;
        const ty = c.axis === 'H' ? coord + d : pos;
        if (!inBounds(tx, ty)) continue;
        const ti = idxOf(tx, ty);
        if (zoneArr[ti] === 0) {
          if (c.tier > roadTierArr[ti]) roadTierArr[ti] = c.tier;
          markAxis(roadAxisArr, ti, c.axis);
          if (d === 0) bridges.push({ x: tx, y: ty, axis: c.axis, tier: c.tier });
        } else {
          if (c.tier > roadTierArr[ti]) roadTierArr[ti] = c.tier;
          markAxis(roadAxisArr, ti, c.axis);
        }
        if (c.axis === 'H') hStreetNames[ty] = c.name;
        else vStreetNames[tx] = c.name;
      }
    }

    return {
      id: c.id,
      axis: c.axis,
      baseCoord: c.baseCoord,
      tier: c.tier,
      coordByPos,
    };
  };

  manifest.realizedCorridors = [
    ...manifest.hArterials.map(stampCorridor),
    ...manifest.vArterials.map(stampCorridor),
  ];

  // Drop redundant non-airport/non-port perimeter frontage running parallel beside a divided arterial
  for (let i = 0; i < TOTAL_TILES; i++) {
    if ((mask[i] & MASK_MACRO_FRONTAGE) === 0) continue;
    if (buf.airportFrontageSet.has(i) || buf.portFrontageSet.has(i)) continue;
    const rt = roadTierArr[i];
    if (rt !== 1 && rt !== 2) continue;
    const ax = roadAxisArr[i];
    if (ax !== 'H' && ax !== 'V') continue;
    const tx = i % GRID_W;
    const ty = Math.floor(i / GRID_W);
    const hasAdjArt =
      ax === 'H'
        ? [-1, 1].some((dy) => {
            const ny = ty + dy;
            if (!inBounds(tx, ny)) return false;
            const ni = idxOf(tx, ny);
            return (
              (roadTierArr[ni] === 3 || roadTierArr[ni] === 4) &&
              (roadAxisArr[ni] === 'H' || roadAxisArr[ni] === 'X')
            );
          })
        : [-1, 1].some((dx) => {
            const nx = tx + dx;
            if (!inBounds(nx, ty)) return false;
            const ni = idxOf(nx, ty);
            return (
              (roadTierArr[ni] === 3 || roadTierArr[ni] === 4) &&
              (roadAxisArr[ni] === 'V' || roadAxisArr[ni] === 'X')
            );
          });
    if (hasAdjArt) {
      roadTierArr[i] = 0;
      roadAxisArr[i] = '';
      roadGradeArr[i] = 0;
      mask[i] &= ~MASK_MACRO_FRONTAGE;
    }
  }

  // 2. Pin Shared Cross-River Collector Rows (west bank <-> bridge <-> east bank)
  for (const ry of manifest.sharedBridgeRows) {
    for (let x = 12; x < GRID_W - 12; x++) {
      const ti = idxOf(x, ry);
      if (zoneArr[ti] !== 0) continue;
      if ((mask[ti] & (MASK_ISLAND | MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION)) !== 0) {
        continue;
      }
      if (!canBridgeWaterSpanForBuf(buf, x, ry, 'H')) continue;
      // Only stamp river bridge tiles (approaches are stamped by Superblock subdivision)
      if (roadTierArr[ti] === 0) {
        roadTierArr[ti] = 2;
        markAxis(roadAxisArr, ti, 'H');
      }
    }
  }

  // 3. Stamp Highways (Tier 5) + Overpass Grades + Clear 2x2 Ramps (Tier 6)
  const hHighwayY = manifest.hHighway.coord;
  const vHighwayX = manifest.vHighway.coord;
  const southHighwayTerminusY = manifest.southHighwayTerminusY;

  const paintHighwayStrip = (axis: 'H' | 'V', center: number, minSpan: number, maxSpan: number) => {
    for (let p = minSpan; p <= maxSpan; p++) {
      for (let d = -1; d <= 1; d++) {
        const x = axis === 'H' ? p : center + d;
        const y = axis === 'H' ? center + d : p;
        if (!inBounds(x, y)) continue;
        const ti = idxOf(x, y);
        if ((mask[ti] & (MASK_ISLAND | MASK_MACRO_HARD | MASK_CLEARWAY)) !== 0) continue;
        if (zoneArr[ti] === 0) {
          if (canBridgeWaterSpanForBuf(buf, x, y, axis)) {
            roadTierArr[ti] = 5;
            markAxis(roadAxisArr, ti, axis);
            if (d === 0) bridges.push({ x, y, axis, tier: 5 });
          }
          continue;
        }
        roadTierArr[ti] = 5;
        markAxis(roadAxisArr, ti, axis);
      }
    }
  };

  paintHighwayStrip('H', hHighwayY, 0, GRID_W - 1);
  paintHighwayStrip('V', vHighwayX, 0, southHighwayTerminusY - 1);

  for (let x = 0; x < GRID_W; x++) {
    if (x >= vHighwayX - 1 && x <= vHighwayX + 1) continue;
    const north = hHighwayY >= 2 ? roadTierArr[idxOf(x, hHighwayY - 2)] : 0;
    const south = hHighwayY + 2 < GRID_H ? roadTierArr[idxOf(x, hHighwayY + 2)] : 0;
    if (isSurfaceRoadTier(north) && isSurfaceRoadTier(south)) {
      for (let dy = -1; dy <= 1; dy++) {
        const hi = idxOf(x, hHighwayY + dy);
        if (zoneArr[hi] !== 0 && roadTierArr[hi] === 5) {
          roadGradeArr[hi] = 2;
          roadAxisArr[hi] = 'X';
        }
      }
    }
  }
  for (let y = 12; y <= southHighwayTerminusY - 2; y++) {
    if (y >= hHighwayY - 1 && y <= hHighwayY + 1) continue;
    const west = vHighwayX >= 2 ? roadTierArr[idxOf(vHighwayX - 2, y)] : 0;
    const east = vHighwayX + 2 < GRID_W ? roadTierArr[idxOf(vHighwayX + 2, y)] : 0;
    if (isSurfaceRoadTier(west) && isSurfaceRoadTier(east)) {
      for (let dx = -1; dx <= 1; dx++) {
        const vi = idxOf(vHighwayX + dx, y);
        if (zoneArr[vi] !== 0 && roadTierArr[vi] === 5) {
          roadGradeArr[vi] = 1;
          roadAxisArr[vi] = 'X';
        }
      }
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const hi = idxOf(vHighwayX + dx, hHighwayY + dy);
      if (zoneArr[hi] !== 0 && roadTierArr[hi] === 5) {
        roadGradeArr[hi] = 3;
        roadAxisArr[hi] = 'X';
      }
    }
  }

  const canPlaceRampBlock = (rx: number, ry: number): boolean => {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        if (!inBounds(x, y)) return false;
        const ti = idxOf(x, y);
        if (
          (mask[ti] &
            (MASK_WATER |
              MASK_ISLAND |
              MASK_MACRO_HARD |
              MASK_CLEARWAY |
              MASK_RAIL_CORRIDOR |
              MASK_RAIL_STATION)) !==
          0
        ) {
          return false;
        }
        if (roadTierArr[ti] === 5) return false;
      }
    }
    return true;
  };

  const clearInterchangeShoulder = (
    cx: number,
    cy: number,
    halfSpanX: number,
    halfSpanY: number
  ) => {
    for (let dy = -halfSpanY; dy <= halfSpanY; dy++) {
      for (let dx = -halfSpanX; dx <= halfSpanX; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;
        const i = idxOf(x, y);
        if (zoneArr[i] === 0 || (mask[i] & MASK_RAIL_STATION) !== 0) continue;
        if (roadTierArr[i] === 0) {
          zoneArr[i] = 1;
          densityArr[i] = 0;
        }
      }
    }
  };

  const place2x2RampBlock = (rx: number, ry: number) => {
    if (!canPlaceRampBlock(rx, ry)) return;
    clearInterchangeShoulder(rx, ry, 2, 2);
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
  };

  manifest.rampXs.forEach((ax) => {
    place2x2RampBlock(ax + 2, hHighwayY + 2);
    place2x2RampBlock(ax - 2, hHighwayY - 3);
  });
  manifest.rampYs.forEach((ay) => {
    place2x2RampBlock(vHighwayX + 2, ay - 2);
    place2x2RampBlock(vHighwayX - 3, ay + 2);
  });

  clearInterchangeShoulder(vHighwayX, southHighwayTerminusY - 1, 5, 3);
  place2x2RampBlock(vHighwayX - 3, southHighwayTerminusY - 2);
  place2x2RampBlock(vHighwayX + 2, southHighwayTerminusY - 2);

  clearInterchangeShoulder(vHighwayX, hHighwayY, 6, 6);
  place2x2RampBlock(vHighwayX + 2, hHighwayY + 2);
  place2x2RampBlock(vHighwayX - 3, hHighwayY - 3);
  place2x2RampBlock(vHighwayX + 2, hHighwayY - 3);
  place2x2RampBlock(vHighwayX - 3, hHighwayY + 2);

  // 4. Connect straight-shot high-tier Phase 1A Stubs (defer turns until Phase 3 collector grid exists)
  for (const stub of stubs) {
    if (stub.tier >= 3 || stub.source === 'airport_parkway' || stub.source === 'union_hub') {
      connectStubToMainNetwork(buf, stub, { straightRayOnly: true });
    }
  }
}
