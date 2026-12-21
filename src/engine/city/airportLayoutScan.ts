import {
  GRID_H,
  GRID_W,
  TileCoord,
  TileRect,
} from '../../types/game';
import { buildRandomWingRects } from './airportClearway';
import {
  BFS_DIRS,
  CityGridBuffers,
  idxOf,
  inBounds,
} from './genHelpers';
import {
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  hasMaskFlag,
  isPlannedHighwayTile,
} from './macroReservation';

export type AirportLayoutKind = 'single' | 'midfield_unified' | 'midfield_pair' | 'separate_pair';

export interface AirportLoopSpec {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stemX: number;
  stemY: number;
  stemDirX: -1 | 0 | 1;
  stemDirY: -1 | 0 | 1;
  stemAxis: 'H' | 'V';
  runwayExitEnd: number; // along stem axis
}

export interface AirportCandidate {
  score: number;
  orientation: 'H' | 'V';
  archetype: 'midfield_parkway' | 'outer_edge';
  layoutKind: AirportLayoutKind;
  runwayRects: TileRect[];
  terminalRects: TileRect[];
  facilityTiles: TileCoord[];
  bisectRoadTiles: TileCoord[];
  bisectRoadWidth: 1 | 2;
  loopSpecs: AirportLoopSpec[];
  midfieldLoopCells: TileCoord[];
  passengerAnchors: TileCoord[];
  tiles: TileCoord[];
  centerX: number;
  centerY: number;
}

/**
 * Find the longest contiguous run of terminal tiles along a flat outer face (`fixedCoord`)
 * strictly inside `[minSpan, maxSpan]`.
 */
export function findLongestFlatSpan(
  facSet: Set<number>,
  axis: 'H' | 'V',
  fixedCoord: number,
  minSpan: number,
  maxSpan: number
): { start: number; end: number } {
  let bestS = minSpan;
  let bestE = minSpan;
  let bestLen = 0;
  let curS = -1;
  for (let p = minSpan; p <= maxSpan; p++) {
    const x = axis === 'H' ? p : fixedCoord;
    const y = axis === 'H' ? fixedCoord : p;
    const hit = inBounds(x, y) && facSet.has(idxOf(x, y));
    if (hit) {
      if (curS < 0) curS = p;
      const len = p - curS + 1;
      if (len > bestLen) {
        bestLen = len;
        bestS = curS;
        bestE = p;
      }
    } else {
      curS = -1;
    }
  }
  return bestLen > 0 ? { start: bestS, end: bestE } : { start: minSpan, end: maxSpan };
}

function isNearHighwayOrWater(
  buf: CityGridBuffers,
  tx: number,
  ty: number,
  pad: number
): boolean {
  const { zoneArr, roadTierArr } = buf;
  for (let dy = -pad; dy <= pad; dy++) {
    for (let dx = -pad; dx <= pad; dx++) {
      const cx = tx + dx;
      const cy = ty + dy;
      if (!inBounds(cx, cy)) return true;
      const ci = idxOf(cx, cy);
      if (
        zoneArr[ci] === 0 ||
        roadTierArr[ci] >= 5 ||
        isPlannedHighwayTile(buf, cx, cy) ||
        (buf.regionalRowArr[ci] ?? 0) > 0 ||
        hasMaskFlag(
          buf.reservationMask,
          ci,
          MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function buildAirportLayoutAt(
  buf: CityGridBuffers,
  shapeRandSeed: number,
  bx: number,
  by: number,
  layoutOri: 'H' | 'V',
  kind: AirportLayoutKind,
  gap: number,
  stg: number,
  roadW: 1 | 2,
  sideSign: number,
  seedXor: number
): Omit<AirportCandidate, 'score'> | null {
  const { zoneArr, roadTierArr, airportTileSet } = buf;

  let s = (shapeRandSeed ^ seedXor) >>> 0;
  const shapeRng = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const runwayRects: TileRect[] = [];
  const terminalRects: TileRect[] = [];
  const bisectRoadCoords: TileCoord[] = [];
  const loopSpecs: AirportLoopSpec[] = [];
  const midfieldLoopCells: TileCoord[] = [];
  const passengerAnchors: TileCoord[] = [];

  if (kind === 'single' || kind === 'separate_pair') {
    if (layoutOri === 'H') {
      const rw: TileRect = { x: bx, y: by + (sideSign < 0 ? 4 : 0), w: 14, h: 3 };
      runwayRects.push(rw);
      const termY0 = sideSign < 0 ? by : by + 3;
      const wings = buildRandomWingRects(
        shapeRng,
        bx + 2,
        termY0,
        10,
        4,
        true,
        sideSign < 0 ? 'max' : 'min'
      );
      terminalRects.push(...wings);
    } else {
      const rw: TileRect = { x: bx + (sideSign < 0 ? 4 : 0), y: by, w: 3, h: 14 };
      runwayRects.push(rw);
      const termX0 = sideSign < 0 ? bx : bx + 3;
      const wings = buildRandomWingRects(
        shapeRng,
        termX0,
        by + 2,
        4,
        10,
        false,
        sideSign < 0 ? 'max' : 'min'
      );
      terminalRects.push(...wings);
    }
  } else if (kind === 'midfield_pair') {
    if (layoutOri === 'H') {
      const rwN: TileRect = { x: bx, y: by, w: 13, h: 3 };
      const rwS: TileRect = { x: bx + stg, y: by + 3 + gap, w: 13, h: 3 };
      runwayRects.push(rwN, rwS);

      const midY0 = by + 3;
      const midX0 = Math.max(rwN.x, rwS.x) + 1;
      const midX1 = Math.min(rwN.x + rwN.w, rwS.x + rwS.w) - 1;
      const midW = midX1 - midX0;
      if (midW < 5) return null;

      const roadStartY = midY0 + Math.floor((gap - roadW) / 2);
      const wingAH = roadStartY - midY0;
      const wingBH = midY0 + gap - (roadStartY + roadW);
      if (wingAH < 2 || wingBH < 2) return null;

      const wingA = buildRandomWingRects(shapeRng, midX0, midY0, midW, wingAH, true, 'max');
      const wingB = buildRandomWingRects(
        shapeRng,
        midX0,
        roadStartY + roadW,
        midW,
        wingBH,
        true,
        'min'
      );
      terminalRects.push(...wingA, ...wingB);

      // Full runway-length midfield road at exact fixed width (1 or 2 tiles)
      const fullX0 = Math.min(rwN.x, rwS.x);
      const fullX1 = Math.max(rwN.x + rwN.w, rwS.x + rwS.w) - 1;
      for (let rx = fullX0; rx <= fullX1; rx++) {
        for (let ry = roadStartY; ry < roadStartY + roadW; ry++) {
          bisectRoadCoords.push({ x: rx, y: ry });
        }
      }
    } else {
      const rwW: TileRect = { x: bx, y: by, w: 3, h: 13 };
      const rwE: TileRect = { x: bx + 3 + gap, y: by + stg, w: 3, h: 13 };
      runwayRects.push(rwW, rwE);

      const midX0 = bx + 3;
      const midY0 = Math.max(rwW.y, rwE.y) + 1;
      const midY1 = Math.min(rwW.y + rwW.h, rwE.y + rwE.h) - 1;
      const midH = midY1 - midY0;
      if (midH < 5) return null;

      const roadStartX = midX0 + Math.floor((gap - roadW) / 2);
      const wingAW = roadStartX - midX0;
      const wingBW = midX0 + gap - (roadStartX + roadW);
      if (wingAW < 2 || wingBW < 2) return null;

      const wingA = buildRandomWingRects(shapeRng, midX0, midY0, wingAW, midH, false, 'max');
      const wingB = buildRandomWingRects(
        shapeRng,
        roadStartX + roadW,
        midY0,
        wingBW,
        midH,
        false,
        'min'
      );
      terminalRects.push(...wingA, ...wingB);

      const fullY0 = Math.min(rwW.y, rwE.y);
      const fullY1 = Math.max(rwW.y + rwW.h, rwE.y + rwE.h) - 1;
      for (let ry = fullY0; ry <= fullY1; ry++) {
        for (let rx = roadStartX; rx < roadStartX + roadW; rx++) {
          bisectRoadCoords.push({ x: rx, y: ry });
        }
      }
    }
  } else {
    // kind === 'midfield_unified': 2 parallel runways (length 16) + 1 unified terminal centered
    // between them + dual CCW one-way loops wrapping >=3x3..3x5 cells + straight two-way exit stems
    if (layoutOri === 'V') {
      const rwH = 16;
      const rwW: TileRect = { x: bx, y: by, w: 3, h: rwH };
      const rwE: TileRect = { x: bx + 3 + gap, y: by, w: 3, h: rwH };
      runwayRects.push(rwW, rwE);

      const midX0 = bx + 3;
      const midX1 = bx + 3 + gap - 1;
      const termY0 = by + 6;
      const termH = 4;
      const wings = buildRandomWingRects(shapeRng, midX0, termY0, gap, termH, false, 'both');
      terminalRects.push(...wings);

      // Compute flat faces on north (termY0) and south (termY0 + termH - 1)
      const tmpFacSet = new Set<number>();
      for (const tr of terminalRects) {
        for (let ty = tr.y; ty < tr.y + tr.h; ty++) {
          for (let tx = tr.x; tx < tr.x + tr.w; tx++) {
            if (inBounds(tx, ty)) tmpFacSet.add(idxOf(tx, ty));
          }
        }
      }

      const nSpan = findLongestFlatSpan(tmpFacSet, 'H', termY0, midX0, midX1);
      const nLen = Math.min(gap, Math.max(5, nSpan.end - nSpan.start + 1));
      const nCellW = Math.min(5, Math.max(3, nLen - 2));
      const nLoopW = nCellW + 2;
      const nCenter = Math.round((nSpan.start + nSpan.end) / 2);
      const nX0 = Math.max(midX0, Math.min(midX1 - nLoopW + 1, nCenter - Math.floor(nLoopW / 2)));
      const nX1 = nX0 + nLoopW - 1;
      loopSpecs.push({
        x0: nX0,
        y0: by + 1,
        x1: nX1,
        y1: termY0 - 1,
        stemX: Math.floor((nX0 + nX1) / 2),
        stemY: by,
        stemDirX: 0,
        stemDirY: -1,
        stemAxis: 'V',
        runwayExitEnd: by - 1,
      });

      const sSpan = findLongestFlatSpan(tmpFacSet, 'H', termY0 + termH - 1, midX0, midX1);
      const sLen = Math.min(gap, Math.max(5, sSpan.end - sSpan.start + 1));
      const sCellW = Math.min(5, Math.max(3, sLen - 2));
      const sLoopW = sCellW + 2;
      const sCenter = Math.round((sSpan.start + sSpan.end) / 2);
      const sX0 = Math.max(midX0, Math.min(midX1 - sLoopW + 1, sCenter - Math.floor(sLoopW / 2)));
      const sX1 = sX0 + sLoopW - 1;
      loopSpecs.push({
        x0: sX0,
        y0: termY0 + termH,
        x1: sX1,
        y1: by + rwH - 2,
        stemX: Math.floor((sX0 + sX1) / 2),
        stemY: by + rwH - 1,
        stemDirX: 0,
        stemDirY: 1,
        stemAxis: 'V',
        runwayExitEnd: by + rwH,
      });
    } else {
      const rwW = 16;
      const rwN: TileRect = { x: bx, y: by, w: rwW, h: 3 };
      const rwS: TileRect = { x: bx, y: by + 3 + gap, w: rwW, h: 3 };
      runwayRects.push(rwN, rwS);

      const midY0 = by + 3;
      const midY1 = by + 3 + gap - 1;
      const termX0 = bx + 6;
      const termW = 4;
      const wings = buildRandomWingRects(shapeRng, termX0, midY0, termW, gap, true, 'both');
      terminalRects.push(...wings);

      const tmpFacSet = new Set<number>();
      for (const tr of terminalRects) {
        for (let ty = tr.y; ty < tr.y + tr.h; ty++) {
          for (let tx = tr.x; tx < tr.x + tr.w; tx++) {
            if (inBounds(tx, ty)) tmpFacSet.add(idxOf(tx, ty));
          }
        }
      }

      const wSpan = findLongestFlatSpan(tmpFacSet, 'V', termX0, midY0, midY1);
      const wLen = Math.min(gap, Math.max(5, wSpan.end - wSpan.start + 1));
      const wCellH = Math.min(5, Math.max(3, wLen - 2));
      const wLoopH = wCellH + 2;
      const wCenter = Math.round((wSpan.start + wSpan.end) / 2);
      const wY0 = Math.max(midY0, Math.min(midY1 - wLoopH + 1, wCenter - Math.floor(wLoopH / 2)));
      const wY1 = wY0 + wLoopH - 1;
      loopSpecs.push({
        x0: bx + 1,
        y0: wY0,
        x1: termX0 - 1,
        y1: wY1,
        stemX: bx,
        stemY: Math.floor((wY0 + wY1) / 2),
        stemDirX: -1,
        stemDirY: 0,
        stemAxis: 'H',
        runwayExitEnd: bx - 1,
      });

      const eSpan = findLongestFlatSpan(tmpFacSet, 'V', termX0 + termW - 1, midY0, midY1);
      const eLen = Math.min(gap, Math.max(5, eSpan.end - eSpan.start + 1));
      const eCellH = Math.min(5, Math.max(3, eLen - 2));
      const eLoopH = eCellH + 2;
      const eCenter = Math.round((eSpan.start + eSpan.end) / 2);
      const eY0 = Math.max(midY0, Math.min(midY1 - eLoopH + 1, eCenter - Math.floor(eLoopH / 2)));
      const eY1 = eY0 + eLoopH - 1;
      loopSpecs.push({
        x0: termX0 + termW,
        y0: eY0,
        x1: bx + rwW - 2,
        y1: eY1,
        stemX: bx + rwW - 1,
        stemY: Math.floor((eY0 + eY1) / 2),
        stemDirX: 1,
        stemDirY: 0,
        stemAxis: 'H',
        runwayExitEnd: bx + rwW,
      });
    }

    for (const lp of loopSpecs) {
      for (let ly = lp.y0 + 1; ly <= lp.y1 - 1; ly++) {
        for (let lx = lp.x0 + 1; lx <= lp.x1 - 1; lx++) {
          midfieldLoopCells.push({ x: lx, y: ly });
        }
      }
    }
  }

  if (terminalRects.length === 0) return null;

  // 1. Validate runway tiles
  const runwayKeySet = new Set<number>();
  const tiles: TileCoord[] = [];
  const tileSeen = new Set<number>();
  for (const r of runwayRects) {
    for (let ry = r.y; ry < r.y + r.h; ry++) {
      for (let rx = r.x; rx < r.x + r.w; rx++) {
        if (!inBounds(rx, ry)) return null;
        const ti = idxOf(rx, ry);
        if (
          zoneArr[ti] === 0 ||
          zoneArr[ti] === 5 ||
          roadTierArr[ti] >= 3 ||
          airportTileSet.has(ti) ||
          isPlannedHighwayTile(buf, rx, ry) ||
          (buf.regionalRowArr[ti] ?? 0) > 0 ||
          hasMaskFlag(
            buf.reservationMask,
            ti,
            MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION
          )
        ) {
          return null;
        }
        runwayKeySet.add(ti);
        if (!tileSeen.has(ti)) {
          tileSeen.add(ti);
          tiles.push({ x: rx, y: ry });
        }
      }
    }
  }

  // 2. Validate bisecting road tiles (exact fixed width)
  const facilityTiles: TileCoord[] = [];
  const bisectRoadTiles: TileCoord[] = [];
  const bisectSeen = new Set<number>();
  for (const br of bisectRoadCoords) {
    if (!inBounds(br.x, br.y)) return null;
    const bi = idxOf(br.x, br.y);
    if (
      zoneArr[bi] === 0 ||
      zoneArr[bi] === 5 ||
      roadTierArr[bi] >= 4 ||
      runwayKeySet.has(bi) ||
      airportTileSet.has(bi) ||
      isPlannedHighwayTile(buf, br.x, br.y) ||
      hasMaskFlag(buf.reservationMask, bi, MASK_MACRO_HARD | MASK_RAIL_STATION)
    ) {
      return null;
    }
    if (!bisectSeen.has(bi)) {
      bisectSeen.add(bi);
      bisectRoadTiles.push({ x: br.x, y: br.y });
    }
  }

  // 3. Validate loop perimeter & cell interior tiles for unified midfield airports
  for (const lp of loopSpecs) {
    for (let ly = lp.y0; ly <= lp.y1; ly++) {
      for (let lx = lp.x0; lx <= lp.x1; lx++) {
        if (!inBounds(lx, ly)) return null;
        const li = idxOf(lx, ly);
        if (
          zoneArr[li] === 0 ||
          zoneArr[li] === 5 ||
          runwayKeySet.has(li) ||
          airportTileSet.has(li) ||
          isPlannedHighwayTile(buf, lx, ly) ||
          (buf.regionalRowArr[li] ?? 0) > 0 ||
          hasMaskFlag(
            buf.reservationMask,
            li,
            MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION
          )
        ) {
          return null;
        }
      }
    }
    for (let s = 0; s <= 2; s++) {
      const sx = lp.stemX + lp.stemDirX * s;
      const sy = lp.stemY + lp.stemDirY * s;
      if (!inBounds(sx, sy)) return null;
      const si = idxOf(sx, sy);
      if (
        zoneArr[si] === 0 ||
        zoneArr[si] === 5 ||
        isPlannedHighwayTile(buf, sx, sy) ||
        hasMaskFlag(buf.reservationMask, si, MASK_MACRO_HARD | MASK_RAIL_STATION)
      ) {
        return null;
      }
    }
  }

  // 4. Validate terminal tiles (strictly exclude runway & bisect road tiles)
  for (const rect of terminalRects) {
    for (let ry = rect.y; ry < rect.y + rect.h; ry++) {
      for (let rx = rect.x; rx < rect.x + rect.w; rx++) {
        if (!inBounds(rx, ry)) return null;
        const ti = idxOf(rx, ry);
        if (
          zoneArr[ti] === 0 ||
          zoneArr[ti] === 5 ||
          roadTierArr[ti] >= 4 ||
          airportTileSet.has(ti) ||
          isPlannedHighwayTile(buf, rx, ry) ||
          (buf.regionalRowArr[ti] ?? 0) > 0 ||
          hasMaskFlag(
            buf.reservationMask,
            ti,
            MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION
          )
        ) {
          return null;
        }
        if (runwayKeySet.has(ti) || bisectSeen.has(ti)) continue;
        if (roadTierArr[ti] >= 1 && roadTierArr[ti] <= 3) {
          if (kind === 'single' || kind === 'separate_pair') {
            if (roadTierArr[ti] >= 3) return null;
          } else {
            return null;
          }
        }
        if (!tileSeen.has(ti)) {
          tileSeen.add(ti);
          tiles.push({ x: rx, y: ry });
          facilityTiles.push({ x: rx, y: ry });
        }
      }
    }
  }

  if (facilityTiles.length < 10) return null;

  // 5. Ensure 5-tile runway ends stay clear of highways, water, and regional rail
  for (const rw of runwayRects) {
    if (layoutOri === 'H') {
      if (
        isNearHighwayOrWater(buf, rw.x - 2, rw.y + 1, 2) ||
        isNearHighwayOrWater(buf, rw.x + rw.w + 1, rw.y + 1, 2)
      ) {
        return null;
      }
    } else {
      if (
        isNearHighwayOrWater(buf, rw.x + 1, rw.y - 2, 2) ||
        isNearHighwayOrWater(buf, rw.x + 1, rw.y + rw.h + 1, 2)
      ) {
        return null;
      }
    }
  }

  // 6. Primary passenger anchor (+ 2nd concourse anchor for adjacent 2-terminal pairs)
  let avgX = 0;
  let avgY = 0;
  for (const ft of facilityTiles) {
    avgX += ft.x;
    avgY += ft.y;
  }
  avgX /= facilityTiles.length;
  avgY /= facilityTiles.length;
  let bestPrimary = facilityTiles[0];
  let bestD = Infinity;
  for (const ft of facilityTiles) {
    const d = Math.hypot(ft.x - avgX, ft.y - avgY);
    if (d < bestD) {
      bestD = d;
      bestPrimary = ft;
    }
  }
  passengerAnchors.push(bestPrimary);

  if (kind === 'midfield_pair' && bisectRoadTiles.length > 0) {
    let farTile: TileCoord | null = null;
    let maxD = 0;
    for (const ft of facilityTiles) {
      const d = Math.hypot(ft.x - bestPrimary.x, ft.y - bestPrimary.y);
      if (d >= 5 && d > maxD) {
        maxD = d;
        farTile = ft;
      }
    }
    if (farTile) passengerAnchors.push(farTile);
  }

  return {
    orientation: layoutOri,
    archetype: kind === 'midfield_unified' || kind === 'midfield_pair' ? 'midfield_parkway' : 'outer_edge',
    layoutKind: kind,
    runwayRects,
    terminalRects,
    facilityTiles,
    bisectRoadTiles,
    bisectRoadWidth: roadW,
    loopSpecs,
    midfieldLoopCells,
    passengerAnchors,
    tiles,
    centerX: avgX,
    centerY: avgY,
  };
}

function hasDirectThruRoadTouch(
  buf: CityGridBuffers,
  cand: Omit<AirportCandidate, 'score'>
): boolean {
  const { roadTierArr } = buf;
  const owned = new Set(cand.tiles.map((t) => idxOf(t.x, t.y)));
  for (const ft of [...cand.facilityTiles, ...cand.bisectRoadTiles]) {
    for (const [dx, dy] of BFS_DIRS) {
      const nx = ft.x + dx;
      const ny = ft.y + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (owned.has(ni)) continue;
      const rt = roadTierArr[ni];
      if (rt >= 2 && rt <= 4) return true;
    }
  }
  return false;
}

export function scanAirportCandidates(
  buf: CityGridBuffers,
  shapeRandSeed: number,
  preRoadMode: boolean,
  scanOri: 'H' | 'V',
  kind: AirportLayoutKind,
  scanGap: number,
  scanStg: number,
  roadW: 1 | 2,
  sideSign: number,
  seedXor: number,
  minUndevRatio: number,
  minDtDist: number,
  avoidPt?: { x: number; y: number; minDist: number }
): AirportCandidate | null {
  const { rng, dtX, dtY, zoneArr, roadTierArr } = buf;

  let best: AirportCandidate | null = null;
  let bestBx = 0;
  let bestBy = 0;
  let bestCollectorCuts = 999;

  const scoreCandidate = (cand: Omit<AirportCandidate, 'score'>, uRatio: number) => {
    let undevInFootprint = 0;
    let localRoadCuts = 0;
    let collectorRoadCuts = 0;
    for (const t of cand.tiles) {
      const ti = idxOf(t.x, t.y);
      if (zoneArr[ti] === 1) undevInFootprint++;
      if (roadTierArr[ti] === 1) localRoadCuts++;
      else if (roadTierArr[ti] === 2) collectorRoadCuts++;
    }
    if (undevInFootprint < Math.floor(cand.tiles.length * uRatio)) return null;

    let minX = GRID_W;
    let minY = GRID_H;
    let maxX = 0;
    let maxY = 0;
    for (const r of [...cand.runwayRects, ...cand.terminalRects]) {
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x + r.w > maxX) maxX = r.x + r.w;
      if (r.y + r.h > maxY) maxY = r.y + r.h;
    }

    let bufferScore = 0;
    for (let ry = minY - 3; ry <= maxY + 3; ry += 2) {
      for (let rx = minX - 3; rx <= maxX + 3; rx += 2) {
        if (!inBounds(rx, ry)) {
          bufferScore -= 3;
          continue;
        }
        const ti = idxOf(rx, ry);
        const z = zoneArr[ti];
        if (z === 1) bufferScore += 1.4;
        else if (z === 2) bufferScore -= 2.2;
        else if (z === 3 || z === 4) bufferScore -= 4.5;
        else if (z === 0) bufferScore -= 4;
        if (roadTierArr[ti] >= 5) bufferScore -= 10;
        else if (roadTierArr[ti] >= 3) bufferScore -= 6;
        else if (roadTierArr[ti] === 2) bufferScore -= 2;
      }
    }

    // Avoid straddling planned primary arterials so runways & terminals don't sever divided corridors,
    // while gently rewarding clean landside proximity outside the opposite terminal edge.
    let arterialScore = 0;
    if (buf.plannedArterials) {
      const { hYs, vXs } = buf.plannedArterials;
      for (const ay of hYs) {
        const hitsBody =
          scanOri === 'V'
            ? ay + 1 >= minY - 2 && ay <= maxY + 2
            : ay + 1 >= minY && ay <= maxY - 1;
        if (hitsBody) arterialScore -= 220;
        else if (scanOri === 'H' && (ay + 1 === minY - 1 || ay === maxY)) arterialScore -= 35;
      }
      for (const ax of vXs) {
        const hitsBody =
          scanOri === 'H'
            ? ax + 1 >= minX - 2 && ax <= maxX + 2
            : ax + 1 >= minX && ax <= maxX - 1;
        if (hitsBody) arterialScore -= 220;
        else if (scanOri === 'V' && (ax + 1 === minX - 1 || ax === maxX)) arterialScore -= 35;
      }
      if (kind === 'single' || kind === 'separate_pair') {
        if (scanOri === 'H') {
          const landEdgeY = sideSign >= 0 ? maxY - 1 : minY;
          const minDy = hYs.reduce(
            (m, ay) => Math.min(m, Math.abs(ay - landEdgeY)),
            99
          );
          if (minDy >= 1 && minDy <= 4) arterialScore += 10 - minDy * 1.5;
        } else {
          const landEdgeX = sideSign >= 0 ? maxX - 1 : minX;
          const minDx = vXs.reduce(
            (m, ax) => Math.min(m, Math.abs(ax - landEdgeX)),
            99
          );
          if (minDx >= 1 && minDx <= 4) arterialScore += 10 - minDx * 1.5;
        }
      }
    }

    return {
      undevInFootprint,
      localRoadCuts,
      collectorRoadCuts,
      baseScore:
        undevInFootprint * 3.5 +
        bufferScore +
        arterialScore -
        localRoadCuts * 2.5 -
        collectorRoadCuts * 8.0,
    };
  };

  for (let by = 8; by <= GRID_H - 44; by += 3) {
    for (let bx = 8; bx <= GRID_W - 26; bx += 3) {
      const cx = bx + 6;
      const cy = by + 6;
      if (Math.hypot(cx - dtX, cy - dtY) < minDtDist) continue;
      if (Math.hypot(cx - 62, cy - 68) < 20) continue;
      if (Math.hypot(cx - 196, cy - 74) < 20) continue;
      if (avoidPt && Math.hypot(cx - avoidPt.x, cy - avoidPt.y) < avoidPt.minDist) continue;

      const cand = buildAirportLayoutAt(
        buf,
        shapeRandSeed,
        bx,
        by,
        scanOri,
        kind,
        scanGap,
        scanStg,
        roadW,
        sideSign,
        seedXor
      );
      if (!cand) continue;
      const metrics = scoreCandidate(cand, minUndevRatio);
      if (!metrics) continue;

      const totalScore = metrics.baseScore + rng() * 14;
      if (!best || totalScore > best.score) {
        best = { ...cand, score: totalScore };
        bestBx = bx;
        bestBy = by;
        bestCollectorCuts = metrics.collectorRoadCuts;
      }
    }
  }

  if (!preRoadMode && best && !hasDirectThruRoadTouch(buf, best)) {
    const nudgeDirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of nudgeDirs) {
      const nx = bestBx + dx;
      const ny = bestBy + dy;
      if (nx < 8 || nx > GRID_W - 26 || ny < 8 || ny > GRID_H - 44) continue;
      const shifted = buildAirportLayoutAt(
        buf,
        shapeRandSeed,
        nx,
        ny,
        scanOri,
        kind,
        scanGap,
        scanStg,
        roadW,
        sideSign,
        seedXor
      );
      if (!shifted || !hasDirectThruRoadTouch(buf, shifted)) continue;
      const metrics = scoreCandidate(shifted, Math.min(minUndevRatio, 0.35));
      if (!metrics || metrics.collectorRoadCuts > bestCollectorCuts) continue;
      best = { ...shifted, score: metrics.baseScore };
      break;
    }
  }

  return best;
}
