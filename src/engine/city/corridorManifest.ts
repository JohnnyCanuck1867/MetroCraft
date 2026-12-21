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
  coordByPos?: Int16Array;
  axisByPos?: ('H' | 'V' | 'NE' | 'NW')[];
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
  highwayPolylines: { axis: 'H' | 'V'; points: { x: number; y: number }[] }[];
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

  // Build piecewise straight + occasional 45° bend centerlines strictly outside the main interchange,
  // ramp zones, and south terminus (so ramps, overpasses, and the main interchange stay cleanly orthogonal).
  const buildPiecewiseHighway = (
    axis: 'H' | 'V',
    baseCoord: number,
    spanLen: number,
    maxPos: number,
    minCoord: number,
    maxCoord: number,
    forbidden: [number, number][]
  ): { coordByPos: Int16Array; axisByPos: ('H' | 'V' | 'NE' | 'NW')[] } => {
    const coordByPos = new Int16Array(spanLen).fill(baseCoord);
    const axisByPos: ('H' | 'V' | 'NE' | 'NW')[] = new Array(spanLen).fill(axis);
    const merged = [...forbidden]
      .sort((a, b) => a[0] - b[0])
      .reduce<[number, number][]>((acc, cur) => {
        if (acc.length === 0 || cur[0] > acc[acc.length - 1][1] + 1) {
          acc.push([cur[0], cur[1]]);
        } else {
          acc[acc.length - 1][1] = Math.max(acc[acc.length - 1][1], cur[1]);
        }
        return acc;
      }, []);

    const openSpans: [number, number][] = [];
    let cursor = 0;
    for (const [fs, fe] of merged) {
      if (fs - 1 >= cursor) openSpans.push([cursor, fs - 1]);
      cursor = Math.max(cursor, fe + 1);
    }
    if (cursor <= maxPos) openSpans.push([cursor, maxPos]);

    let curCoord = baseCoord;
    let sweepsPlaced = 0;
    const sweepPlans = new Map<number, { end: number; dir: 1 | -1 }>();
    for (const [os, oe] of openSpans) {
      const len = oe - os + 1;
      if (len < 16 || sweepsPlaced >= 2 || rng() > 0.85) continue;
      const roomUp = curCoord - minCoord;
      const roomDown = maxCoord - curCoord;
      const maxRoom = Math.max(roomUp, roomDown);
      if (maxRoom < 5) continue;
      const dir: 1 | -1 =
        roomUp >= 6 && roomDown >= 6 ? (rng() < 0.5 ? 1 : -1) : roomDown >= roomUp ? 1 : -1;
      const availRoom = dir > 0 ? roomDown : roomUp;
      const dLen = randInt(5, Math.min(9, availRoom, len - 6));
      if (dLen < 5) continue;
      const start = os + randInt(2, Math.max(2, len - dLen - 3));
      sweepPlans.set(start, { end: start + dLen - 1, dir });
      curCoord += dir * dLen;
      sweepsPlaced++;
    }

    let c = baseCoord;
    let activeSweep: { end: number; dir: 1 | -1 } | null = null;
    for (let p = 0; p <= maxPos; p++) {
      if (!activeSweep && sweepPlans.has(p)) {
        activeSweep = sweepPlans.get(p)!;
      }
      if (activeSweep) {
        c += activeSweep.dir;
        coordByPos[p] = c;
        axisByPos[p] = activeSweep.dir > 0 ? 'NW' : 'NE';
        if (p >= activeSweep.end) activeSweep = null;
      } else {
        coordByPos[p] = c;
        axisByPos[p] = axis;
      }
    }
    return { coordByPos, axisByPos };
  };

  const hMinY = Math.max(h0 + 5, 22);
  const hMaxY = Math.min(h1 - 5, 58);
  const nonRampXs = [v0, v2, v4];
  const hForbidden: [number, number][] = [
    [0, vHighwayX + 10],
    [GRID_W - 14, GRID_W - 1],
    ...rampXs.map((ax): [number, number] => [ax - 8, ax + 8]),
    ...nonRampXs.map((ax): [number, number] => [ax - 4, ax + 5]),
  ];
  const hGeom = buildPiecewiseHighway(
    'H',
    hHighwayY,
    GRID_W,
    GRID_W - 1,
    hMinY,
    hMaxY,
    hForbidden
  );

  const vMinX = Math.max(v0 + 5, 24);
  const vMaxX = Math.min(v1 - 5, 68);
  const nonRampYs = [h0, h1, h3, h5].filter((y) => y < southHighwayTerminusY - 1);
  const vForbidden: [number, number][] = [
    [0, hHighwayY + 9],
    [Math.max(0, southHighwayTerminusY - 9), southHighwayTerminusY],
    ...rampYs.map((ay): [number, number] => [ay - 8, ay + 8]),
    ...nonRampYs.map((ay): [number, number] => [ay - 4, ay + 5]),
  ];
  const vGeom = buildPiecewiseHighway(
    'V',
    vHighwayX,
    GRID_H,
    southHighwayTerminusY - 1,
    vMinX,
    vMaxX,
    vForbidden
  );

  const buildPolyline = (
    axis: 'H' | 'V',
    coordByPos: Int16Array,
    maxPos: number
  ): { x: number; y: number }[] => {
    const raw: { x: number; y: number }[] = [];
    const pt = (p: number, c: number) =>
      axis === 'H' ? { x: p, y: c } : { x: c, y: p };
    raw.push(pt(0, coordByPos[0] + 0.5));
    for (let p = 1; p <= maxPos; p++) {
      const prevDelta = p >= 2 ? coordByPos[p - 1] - coordByPos[p - 2] : 0;
      const curDelta = coordByPos[p] - coordByPos[p - 1];
      if (curDelta !== prevDelta) {
        raw.push(pt(p - 0.5, coordByPos[p - 1] + 0.5));
      }
    }
    raw.push(pt(maxPos + 1, coordByPos[maxPos] + 0.5));
    // Collapse any duplicate points
    const out: { x: number; y: number }[] = [];
    for (const v of raw) {
      const last = out[out.length - 1];
      if (!last || Math.abs(last.x - v.x) > 1e-4 || Math.abs(last.y - v.y) > 1e-4) {
        out.push(v);
      }
    }
    return out;
  };

  const highwayPolylines: { axis: 'H' | 'V'; points: { x: number; y: number }[] }[] = [
    { axis: 'H', points: buildPolyline('H', hGeom.coordByPos, GRID_W - 1) },
    { axis: 'V', points: buildPolyline('V', vGeom.coordByPos, southHighwayTerminusY - 1) },
  ];

  for (let x = 0; x < GRID_W; x++) {
    if (hGeom.axisByPos[x] === 'H') {
      for (let d = -1; d <= 1; d++) highwayNames[`H:${hGeom.coordByPos[x] + d}`] = hHwyName;
    }
  }
  for (let y = 0; y < southHighwayTerminusY; y++) {
    if (vGeom.axisByPos[y] === 'V') {
      for (let d = -1; d <= 1; d++) highwayNames[`V:${vGeom.coordByPos[y] + d}`] = vHwyName;
    }
  }

  return {
    hHighway: {
      id: 'hwy_h_main',
      axis: 'H',
      coord: hHighwayY,
      width: 3,
      minSpan: 0,
      maxSpan: GRID_W - 1,
      name: hHwyName,
      coordByPos: hGeom.coordByPos,
      axisByPos: hGeom.axisByPos,
    },
    vHighway: {
      id: 'hwy_v_main',
      axis: 'V',
      coord: vHighwayX,
      width: 3,
      minSpan: 0,
      maxSpan: southHighwayTerminusY - 1,
      name: vHwyName,
      coordByPos: vGeom.coordByPos,
      axisByPos: vGeom.axisByPos,
    },
    southHighwayTerminusY,
    hArterials,
    vArterials,
    majorArterialYs: [h1, h2, h3, h4],
    majorArterialXs: [v1, v2, v3, v4, v5],
    rampXs,
    rampYs,
    sharedBridgeRows,
    highwayPolylines,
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
    if (
      buf.oneWayRoadDirs &&
      (buf.oneWayRoadDirs[`${x0},${y0}`] || buf.oneWayRoadDirs[`${x1},${y1}`])
    ) {
      return false;
    }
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

  // 1. Realize Primary 2-Lane Arterials strictly straight along centerline,
  // adding a clean orthogonal bypass jog whenever an arterial/concession hits an airport runway/clearway
  // (enforcing >=5 offset, >=6 parallel corridor separation, and cross-arterial snapping to prevent 4x4 blobs).
  const realizedSoFar: RealizedCorridor[] = [];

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

    const sameAxisOthers = (
      c.axis === 'H' ? manifest.hArterials : manifest.vArterials
    ).filter((other) => other.id !== c.id);
    const sameAxisRealized = realizedSoFar.filter((r) => r.axis === c.axis);
    const sameAxisHwy = c.axis === 'H' ? manifest.hHighway : manifest.vHighway;
    const perpArterials = c.axis === 'H' ? manifest.vArterials : manifest.hArterials;
    const perpHwy = c.axis === 'H' ? manifest.vHighway : manifest.hHighway;

    const isClearOfSameAxisCorridors = (
      candCoord: number,
      sPos: number,
      ePos: number
    ): boolean => {
      if (Math.abs(candCoord - c.baseCoord) < 5) return false;
      for (const other of sameAxisOthers) {
        if (Math.abs(candCoord - other.baseCoord) < 6) return false;
      }
      for (const rc of sameAxisRealized) {
        const lo = Math.max(0, sPos - 3);
        const hi = Math.min(rc.coordByPos.length - 1, ePos + 3);
        for (let p = lo; p <= hi; p += 2) {
          const oc = rc.coordByPos[p];
          if (oc >= 0 && Math.abs(candCoord - oc) < 6) return false;
        }
      }
      const hwyC = sameAxisHwy.coordByPos
        ? sameAxisHwy.coordByPos[Math.max(0, Math.min(sameAxisHwy.coordByPos.length - 1, Math.floor((sPos + ePos) / 2)))]
        : sameAxisHwy.coord;
      if (Math.abs(candCoord - hwyC) < 5) return false;
      return true;
    };

    // Either snap a bypass jog directly onto an existing perpendicular cross arterial (so it cleanly shares
    // that arterial instead of forming a 4x4 asphalt slab) or keep >= 5 tiles clear of perpendicular corridors.
    const resolveCleanJogPos = (
      nominalPos: number,
      searchDir: -1 | 1,
      fromC: number,
      toC: number
    ): number | null => {
      for (const pa of perpArterials) {
        const dist = (pa.baseCoord - nominalPos) * searchDir;
        if (dist >= -2 && dist <= 6 && isJogClear(pa.baseCoord, fromC, toC)) {
          return pa.baseCoord;
        }
      }
      if (isJogClear(nominalPos, fromC, toC)) {
        const tooCloseToPerpArt = perpArterials.some(
          (pa) => Math.abs(nominalPos - pa.baseCoord) >= 1 && Math.abs(nominalPos - pa.baseCoord) <= 4
        );
        const pHwyCenter = perpHwy.coord;
        const tooCloseToPerpHwy = Math.abs(nominalPos - pHwyCenter) <= 4;
        if (!tooCloseToPerpArt && !tooCloseToPerpHwy) {
          return nominalPos;
        }
      }
      return null;
    };

    const jogPairs: { jogPos: number; fromCoord: number; toCoord: number }[] = [];
    const hitsAirport = (pos: number, coord: number) => {
      for (let d = 0; d < 2; d++) {
        const tx = c.axis === 'H' ? pos : coord + d;
        const ty = c.axis === 'H' ? coord + d : pos;
        if (!inBounds(tx, ty)) continue;
        const ti = idxOf(tx, ty);
        if (buf.airportTileSet.has(ti) || buf.airportClearwaySet?.has(ti)) return true;
      }
      return false;
    };
    const isJogClear = (jogPos: number, fromC: number, toC: number): boolean => {
      const lo = Math.min(fromC, toC);
      const hi = Math.max(fromC, toC) + 1;
      const hardFlags = MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION | MASK_ISLAND;
      for (let cc = lo; cc <= hi; cc++) {
        for (let w = 0; w < 2; w++) {
          const tx = c.axis === 'H' ? jogPos + w : cc;
          const ty = c.axis === 'H' ? cc : jogPos + w;
          if (!inBounds(tx, ty)) return false;
          const ti = idxOf(tx, ty);
          if ((mask[ti] & hardFlags) !== 0 || zoneArr[ti] === 0) return false;
          if (buf.oneWayRoadDirs && buf.oneWayRoadDirs[`${tx},${ty}`]) return false;
        }
      }
      return true;
    };

    let p = c.minSpan;
    while (p <= c.maxSpan) {
      if (coordByPos[p] >= 0) {
        p++;
        continue;
      }
      const gs = p;
      while (p <= c.maxSpan && coordByPos[p] < 0) p++;
      const ge = p - 1;
      const gapLen = ge - gs + 1;
      let touchesAirport = false;
      for (let k = gs; k <= ge; k++) {
        if (hitsAirport(k, c.baseCoord)) {
          touchesAirport = true;
          break;
        }
      }
      if (!touchesAirport || gapLen > 38) continue;

      const hasLeftAnchor = gs - 2 >= c.minSpan && coordByPos[gs - 2] >= 0;
      const hasRightAnchor = ge + 2 <= c.maxSpan && coordByPos[ge + 2] >= 0;
      if (!hasLeftAnchor && !hasRightAnchor) continue;
      const nomJogStart = hasLeftAnchor ? gs - 2 : gs;
      const nomJogEnd = hasRightAnchor ? ge + 1 : ge;

      const maxDim = c.axis === 'H' ? GRID_H - 6 : GRID_W - 6;
      let bestBypass: {
        coord: number;
        spanStart: number;
        spanEnd: number;
        leftJog: number | null;
        rightJog: number | null;
      } | null = null;

      for (let mag = 5; mag <= 14 && !bestBypass; mag++) {
        for (const sign of [-1, 1]) {
          const cand = c.baseCoord + sign * mag;
          if (cand < 4 || cand + 1 >= maxDim) continue;
          const leftJog = hasLeftAnchor ? resolveCleanJogPos(nomJogStart, -1, c.baseCoord, cand) : null;
          if (hasLeftAnchor && leftJog === null) continue;
          const rightJog = hasRightAnchor ? resolveCleanJogPos(nomJogEnd, 1, c.baseCoord, cand) : null;
          if (hasRightAnchor && rightJog === null) continue;
          const sStart = leftJog !== null ? Math.min(leftJog, gs) : gs;
          const sEnd = rightJog !== null ? Math.max(rightJog + 1, ge) : ge;
          if (!isClearOfSameAxisCorridors(cand, sStart, sEnd)) continue;
          let ok = true;
          for (let k = sStart; k <= sEnd; k++) {
            if (!canStampArterialPairAt(c.axis, k, cand, true)) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          bestBypass = { coord: cand, spanStart: sStart, spanEnd: sEnd, leftJog, rightJog };
          break;
        }
      }

      if (bestBypass) {
        // Clear any nominal baseCoord positions that would overlap beside a snapped cross-arterial jog
        if (bestBypass.leftJog !== null && bestBypass.leftJog < gs) {
          for (let k = bestBypass.leftJog + 2; k < gs; k++) coordByPos[k] = -1;
        }
        if (bestBypass.rightJog !== null && bestBypass.rightJog > ge) {
          for (let k = ge + 1; k < bestBypass.rightJog; k++) coordByPos[k] = -1;
        }
        for (let k = bestBypass.spanStart; k <= bestBypass.spanEnd; k++) {
          coordByPos[k] = bestBypass.coord;
        }
        if (bestBypass.leftJog !== null) {
          jogPairs.push({ jogPos: bestBypass.leftJog, fromCoord: c.baseCoord, toCoord: bestBypass.coord });
        }
        if (bestBypass.rightJog !== null) {
          jogPairs.push({ jogPos: bestBypass.rightJog, fromCoord: bestBypass.coord, toCoord: c.baseCoord });
        }
      } else {
        // No clean bypass around the airport gap: trim any dangling dead-end arterial stub back to the
        // nearest perpendicular cross arterial so broken 2-tile ends don't stare at the runway clearway.
        if (gs > c.minSpan) {
          let snapBack = -1;
          for (let k = gs - 1; k >= Math.max(c.minSpan, gs - 22); k--) {
            if (perpArterials.some((pa) => k === pa.baseCoord || k === pa.baseCoord + 1)) {
              snapBack = k + 1;
              break;
            }
          }
          if (snapBack >= 0 && snapBack < gs) {
            for (let k = snapBack; k < gs; k++) coordByPos[k] = -1;
          }
        }
        if (ge < c.maxSpan) {
          let snapFwd = -1;
          for (let k = ge + 1; k <= Math.min(c.maxSpan, ge + 22); k++) {
            if (perpArterials.some((pa) => k === pa.baseCoord || k === pa.baseCoord + 1)) {
              snapFwd = k - 1;
              break;
            }
          }
          if (snapFwd >= 0 && snapFwd > ge) {
            for (let k = ge + 1; k <= snapFwd; k++) coordByPos[k] = -1;
          }
        }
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

    const perpAxis: 'H' | 'V' = c.axis === 'H' ? 'V' : 'H';
    for (const jp of jogPairs) {
      const lo = Math.min(jp.fromCoord, jp.toCoord);
      const hi = Math.max(jp.fromCoord, jp.toCoord) + 1;
      for (let cc = lo; cc <= hi; cc++) {
        for (let w = 0; w < 2; w++) {
          const tx = c.axis === 'H' ? jp.jogPos + w : cc;
          const ty = c.axis === 'H' ? cc : jp.jogPos + w;
          if (!inBounds(tx, ty)) continue;
          const ti = idxOf(tx, ty);
          if (c.tier > roadTierArr[ti]) roadTierArr[ti] = c.tier;
          markAxis(roadAxisArr, ti, perpAxis);
        }
      }
    }

    const realized: RealizedCorridor = {
      id: c.id,
      axis: c.axis,
      baseCoord: c.baseCoord,
      tier: c.tier,
      coordByPos,
    };
    realizedSoFar.push(realized);
    return realized;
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

  // 3. Stamp Highways (Tier 5, piecewise straight + 45° bends) + Overpass Grades + Clear 2x2 Ramps (Tier 6)
  const hHighwayY = manifest.hHighway.coord;
  const vHighwayX = manifest.vHighway.coord;
  const hYByX = manifest.hHighway.coordByPos;
  const hAxisByX = manifest.hHighway.axisByPos;
  const vXByY = manifest.vHighway.coordByPos;
  const vAxisByY = manifest.vHighway.axisByPos;
  const southHighwayTerminusY = manifest.southHighwayTerminusY;

  const paintHighwayStrip = (axis: 'H' | 'V', minSpan: number, maxSpan: number) => {
    const coordArr = axis === 'H' ? hYByX : vXByY;
    const axArr = axis === 'H' ? hAxisByX : vAxisByY;
    const fallbackCoord = axis === 'H' ? hHighwayY : vHighwayX;
    for (let p = minSpan; p <= maxSpan; p++) {
      const center = coordArr ? coordArr[p] : fallbackCoord;
      const segAxis = axArr ? axArr[p] : axis;
      const isDiag = segAxis === 'NW' || segAxis === 'NE';
      for (let d = -1; d <= 1; d++) {
        const x = axis === 'H' ? p : center + d;
        const y = axis === 'H' ? center + d : p;
        if (!inBounds(x, y)) continue;
        const ti = idxOf(x, y);
        if ((mask[ti] & (MASK_ISLAND | MASK_MACRO_HARD | MASK_CLEARWAY)) !== 0) continue;
        if (zoneArr[ti] === 0) {
          if (canBridgeWaterSpanForBuf(buf, x, y, axis, true)) {
            roadTierArr[ti] = 5;
            roadAxisArr[ti] = segAxis;
            if (d === 0) bridges.push({ x, y, axis, tier: 5 });
          }
          continue;
        }
        roadTierArr[ti] = 5;
        roadAxisArr[ti] = segAxis;
      }
      // Reserve d = +-2 shoulder wedge tiles along 45° segments (and their bend entry/exit tiles)
      // so buildings/POIs never clip under the constant-width 3.0-tile mitered highway ribbon
      // (crossing streets are still allowed through).
      const prevAx = axArr && p > minSpan ? axArr[p - 1] : axis;
      const nextAx = axArr && p < maxSpan ? axArr[p + 1] : axis;
      const nearDiag =
        isDiag ||
        prevAx === 'NW' ||
        prevAx === 'NE' ||
        nextAx === 'NW' ||
        nextAx === 'NE';
      if (nearDiag && buf.highwayBufferSet) {
        for (const d of [-2, 2]) {
          const x = axis === 'H' ? p : center + d;
          const y = axis === 'H' ? center + d : p;
          if (!inBounds(x, y)) continue;
          const ti = idxOf(x, y);
          if (zoneArr[ti] === 0) continue;
          buf.highwayBufferSet.add(ti);
          if (roadTierArr[ti] === 0 && (mask[ti] & (MASK_MACRO_HARD | MASK_RAIL_STATION)) === 0) {
            zoneArr[ti] = 1;
            densityArr[ti] = 0;
          }
        }
      }
    }
  };

  paintHighwayStrip('H', 0, GRID_W - 1);
  paintHighwayStrip('V', 0, southHighwayTerminusY - 1);

  for (let x = 0; x < GRID_W; x++) {
    const hy = hYByX ? hYByX[x] : hHighwayY;
    const hAx = hAxisByX ? hAxisByX[x] : 'H';
    const vxAtH = vXByY ? vXByY[hy] : vHighwayX;
    if (x >= vxAtH - 1 && x <= vxAtH + 1) continue;
    const northI = hy >= 2 ? idxOf(x, hy - 2) : -1;
    const southI = hy + 2 < GRID_H ? idxOf(x, hy + 2) : -1;
    const north = northI >= 0 ? roadTierArr[northI] : 0;
    const south = southI >= 0 ? roadTierArr[southI] : 0;
    const northPerp = northI >= 0 && (roadAxisArr[northI] === 'V' || roadAxisArr[northI] === 'X');
    const southPerp = southI >= 0 && (roadAxisArr[southI] === 'V' || roadAxisArr[southI] === 'X');
    if (isSurfaceRoadTier(north) && isSurfaceRoadTier(south) && northPerp && southPerp) {
      const keepDiag = hAx === 'NW' || hAx === 'NE';
      for (let dy = -1; dy <= 1; dy++) {
        const hi = idxOf(x, hy + dy);
        if (zoneArr[hi] !== 0 && roadTierArr[hi] === 5) {
          roadGradeArr[hi] = 2;
          if (!keepDiag) roadAxisArr[hi] = 'X';
        }
      }
    }
  }
  for (let y = 12; y <= southHighwayTerminusY - 2; y++) {
    const vx = vXByY ? vXByY[y] : vHighwayX;
    const vAx = vAxisByY ? vAxisByY[y] : 'V';
    const hyAtV = hYByX ? hYByX[vx] : hHighwayY;
    if (y >= hyAtV - 1 && y <= hyAtV + 1) continue;
    const westI = vx >= 2 ? idxOf(vx - 2, y) : -1;
    const eastI = vx + 2 < GRID_W ? idxOf(vx + 2, y) : -1;
    const west = westI >= 0 ? roadTierArr[westI] : 0;
    const east = eastI >= 0 ? roadTierArr[eastI] : 0;
    const westPerp = westI >= 0 && (roadAxisArr[westI] === 'H' || roadAxisArr[westI] === 'X');
    const eastPerp = eastI >= 0 && (roadAxisArr[eastI] === 'H' || roadAxisArr[eastI] === 'X');
    if (isSurfaceRoadTier(west) && isSurfaceRoadTier(east) && westPerp && eastPerp) {
      const keepDiag = vAx === 'NW' || vAx === 'NE';
      for (let dx = -1; dx <= 1; dx++) {
        const vi = idxOf(vx + dx, y);
        if (zoneArr[vi] !== 0 && roadTierArr[vi] === 5) {
          roadGradeArr[vi] = 1;
          if (!keepDiag) roadAxisArr[vi] = 'X';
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
    const hyAt = hYByX ? hYByX[ax] : hHighwayY;
    place2x2RampBlock(ax + 2, hyAt + 2);
    place2x2RampBlock(ax - 2, hyAt - 3);
  });
  manifest.rampYs.forEach((ay) => {
    const vxAt = vXByY ? vXByY[ay] : vHighwayX;
    place2x2RampBlock(vxAt + 2, ay - 2);
    place2x2RampBlock(vxAt - 3, ay + 2);
  });

  const vTermX = vXByY ? vXByY[southHighwayTerminusY - 1] : vHighwayX;
  clearInterchangeShoulder(vTermX, southHighwayTerminusY - 1, 5, 3);
  place2x2RampBlock(vTermX - 3, southHighwayTerminusY - 2);
  place2x2RampBlock(vTermX + 2, southHighwayTerminusY - 2);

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
