import {
  AirportComplex,
  GRID_H,
  GRID_W,
  TileCoord,
  TileRect,
} from '../../types/game';
import {
  buildRandomWingRects,
  collectClearwayIndicesForRunways,
} from './airportClearway';
import { registerAirportParkwayAndStubs } from './airportParkwayStubs';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
} from './macroReservation';

export type {
  AirportClearwayCheckOptions,
  AirportClearwayResult,
  AirportTransitBuildKind,
} from './airportClearway';
export {
  checkAirportClearway,
  getAirportClearwayZoneAt,
} from './airportClearway';
export { findAirportExpansionPlan } from './airportExpansion';

type AirportLayoutKind = 'single' | 'midfield_unified' | 'midfield_pair' | 'separate_pair';

interface AirportLoopSpec {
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

interface AirportCandidate {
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
function findLongestFlatSpan(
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

export function placeAirportComplex(buf: CityGridBuffers): {
  airportComplex?: AirportComplex;
  airportAnchor: TileCoord;
} {
  const {
    cityName,
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    airportTileSet,
    airportClearwaySet,
    airportApproachSet,
    airportFrontageSet,
  } = buf;

  let airportAnchor: TileCoord = { x: 25, y: 122 };
  const orientation: 'H' | 'V' = rng() < 0.5 ? 'H' : 'V';
  const otherOri: 'H' | 'V' = orientation === 'H' ? 'V' : 'H';

  // Explicit dice-roll tree:
  // 1) 1 runway (55%) vs 2 runways (45%)
  // 2) If 2 runways: 1 unified midfield terminal (45%) vs 2 separate terminals (55%)
  // 3) If 2 terminals: adjacent midfield pair (65%) vs separate 2nd 1-runway site (35%)
  // 4) If adjacent pair: fixed 1-tile Tier 2 (45%) vs 2-tile Tier 3 (55%) full-length road
  const runwayCount: 1 | 2 = rng() < 0.45 ? 2 : 1;
  let desiredKind: AirportLayoutKind = 'single';
  let midfieldRoadWidth: 1 | 2 = 1;
  if (runwayCount === 2) {
    const unified = rng() < 0.45;
    if (unified) {
      desiredKind = 'midfield_unified';
    } else {
      const adjacent = rng() < 0.65;
      if (adjacent) {
        desiredKind = 'midfield_pair';
        midfieldRoadWidth = rng() < 0.55 ? 2 : 1;
      } else {
        desiredKind = 'separate_pair';
      }
    }
  }

  const singleSide = rng() < 0.5 ? -1 : 1;
  const secondSide = rng() < 0.5 ? -1 : 1;
  const secondOri: 'H' | 'V' = rng() < 0.5 ? orientation : otherOri;
  const staggered = desiredKind === 'midfield_pair' && rng() < 0.4;
  const staggerDelta = staggered ? (rng() < 0.5 ? 2 : -2) : 0;
  const pairGapOptions = midfieldRoadWidth === 2 ? [6, 7, 8] : [5, 6, 7];
  const pairGap = pairGapOptions[Math.floor(rng() * pairGapOptions.length)];
  const unifiedGap = rng() < 0.5 ? 7 : 6;
  const wantsCurbLoop = rng() < 0.5;
  const shapeRandSeed = Math.floor(rng() * 100000);
  const preRoadMode = Boolean(buf.reservationMask);

  const isNearHighwayOrWater = (tx: number, ty: number, pad: number): boolean => {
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
  };

  const buildLayoutAt = (
    bx: number,
    by: number,
    layoutOri: 'H' | 'V',
    kind: AirportLayoutKind,
    gap: number,
    stg: number,
    roadW: 1 | 2,
    sideSign: number,
    seedXor: number
  ): Omit<AirportCandidate, 'score'> | null => {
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
          isNearHighwayOrWater(rw.x - 2, rw.y + 1, 2) ||
          isNearHighwayOrWater(rw.x + rw.w + 1, rw.y + 1, 2)
        ) {
          return null;
        }
      } else {
        if (
          isNearHighwayOrWater(rw.x + 1, rw.y - 2, 2) ||
          isNearHighwayOrWater(rw.x + 1, rw.y + rw.h + 1, 2)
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
  };

  const hasDirectThruRoadTouch = (cand: Omit<AirportCandidate, 'score'>): boolean => {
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
  };

  const scanCandidates = (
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
  ): AirportCandidate | null => {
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
        }
        for (const ax of vXs) {
          const hitsBody =
            scanOri === 'H'
              ? ax + 1 >= minX - 2 && ax <= maxX + 2
              : ax + 1 >= minX && ax <= maxX - 1;
          if (hitsBody) arterialScore -= 220;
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

        const cand = buildLayoutAt(bx, by, scanOri, kind, scanGap, scanStg, roadW, sideSign, seedXor);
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

    if (!preRoadMode && best && !hasDirectThruRoadTouch(best)) {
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
        const shifted = buildLayoutAt(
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
        if (!shifted || !hasDirectThruRoadTouch(shifted)) continue;
        const metrics = scoreCandidate(shifted, Math.min(minUndevRatio, 0.35));
        if (!metrics || metrics.collectorRoadCuts > bestCollectorCuts) continue;
        best = { ...shifted, score: metrics.baseScore };
        break;
      }
    }

    return best;
  };

  let bestCandidate: AirportCandidate | null = null;
  let actualKind: AirportLayoutKind = desiredKind;

  if (desiredKind === 'midfield_unified') {
    bestCandidate =
      scanCandidates(orientation, 'midfield_unified', unifiedGap, 0, 1, 1, 0x9e3779b9, 0.45, 42) ??
      scanCandidates(otherOri, 'midfield_unified', unifiedGap, 0, 1, 1, 0x9e3779b9, 0.45, 42) ??
      scanCandidates(orientation, 'midfield_unified', 6, 0, 1, 1, 0x9e3779b9, 0.35, 38) ??
      scanCandidates(otherOri, 'midfield_unified', 6, 0, 1, 1, 0x9e3779b9, 0.35, 38);
    if (!bestCandidate) {
      actualKind = 'midfield_pair';
      bestCandidate =
        scanCandidates(orientation, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.38, 40) ??
        scanCandidates(otherOri, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.38, 40);
    }
  } else if (desiredKind === 'midfield_pair') {
    bestCandidate =
      scanCandidates(orientation, 'midfield_pair', pairGap, staggerDelta, midfieldRoadWidth, 1, 0x9e3779b9, 0.45, 44) ??
      scanCandidates(otherOri, 'midfield_pair', pairGap, 0, midfieldRoadWidth, 1, 0x9e3779b9, 0.4, 42) ??
      scanCandidates(orientation, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.35, 40) ??
      scanCandidates(otherOri, 'midfield_pair', 5, 0, 1, 1, 0x9e3779b9, 0.35, 40);
  } else {
    bestCandidate =
      scanCandidates(orientation, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.5, 46) ??
      scanCandidates(otherOri, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.4, 44);
  }

  if (!bestCandidate) {
    actualKind = 'single';
    bestCandidate =
      scanCandidates(orientation, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.15, 34) ??
      scanCandidates(otherOri, 'single', 0, 0, 1, singleSide, 0x9e3779b9, 0.15, 34);
  }

  if (!bestCandidate) return { airportComplex: undefined, airportAnchor };

  const parkwayTiles: TileCoord[] = [];
  const curbLoopTiles: TileCoord[] = [];
  const midfieldStemTiles: TileCoord[] = [];
  const midfieldLoopCells: TileCoord[] = [];
  const parkwaySet = new Set<number>();

  const addParkwayTile = (x: number, y: number) => {
    const pi = idxOf(x, y);
    if (!parkwaySet.has(pi)) {
      parkwaySet.add(pi);
      parkwayTiles.push({ x, y });
    }
    airportFrontageSet.add(pi);
    airportClearwaySet?.delete(pi);
  };

  // Helper to stamp a single candidate's tiles, clearways, and stubs
  const stampAirportCandidate = (
    cand: AirportCandidate,
    stubPrefix: string
  ): { runwaySet: Set<number>; facilitySet: Set<number> } => {
    for (const t of cand.tiles) {
      const ti = idxOf(t.x, t.y);
      roadTierArr[ti] = 0;
      roadAxisArr[ti] = '';
      roadGradeArr[ti] = 0;
      zoneArr[ti] = 6;
      densityArr[ti] = 3;
      airportTileSet.add(ti);
    }

    const facilitySet = new Set(cand.facilityTiles.map((t) => idxOf(t.x, t.y)));
    const runwaySet = new Set<number>();
    for (const r of cand.runwayRects) {
      for (let ry = r.y; ry < r.y + r.h; ry++) {
        for (let rx = r.x; rx < r.x + r.w; rx++) {
          if (inBounds(rx, ry)) runwaySet.add(idxOf(rx, ry));
        }
      }
    }

    const bisectAxis: 'H' | 'V' = cand.orientation;
    const bisectTier = cand.bisectRoadWidth === 2 ? 3 : 2;
    for (const bt of cand.bisectRoadTiles) {
      const bi = idxOf(bt.x, bt.y);
      if (roadTierArr[bi] < bisectTier) {
        roadTierArr[bi] = bisectTier;
        roadGradeArr[bi] = 0;
      }
      markAxis(roadAxisArr, bi, bisectAxis);
      addParkwayTile(bt.x, bt.y);
    }

    const { mask, stubs } = ensureReservationState(buf);

    // Stamp dual CCW one-way loops + two-way exit stems + undeveloped interior cells
    if (cand.layoutKind === 'midfield_unified' && cand.loopSpecs.length > 0) {
      if (!buf.oneWayRoadDirs) buf.oneWayRoadDirs = {};
      if (!buf.midfieldLoopCellSet) buf.midfieldLoopCellSet = new Set<number>();

      // Reserve plain undeveloped interior cells (zone=1, density=0, MASK_MACRO_HARD during gen)
      for (const ct of cand.midfieldLoopCells) {
        const ci = idxOf(ct.x, ct.y);
        roadTierArr[ci] = 0;
        roadAxisArr[ci] = '';
        roadGradeArr[ci] = 0;
        zoneArr[ci] = 1;
        densityArr[ci] = 0;
        buf.midfieldLoopCellSet.add(ci);
        mask[ci] |= MASK_MACRO_HARD;
        midfieldLoopCells.push(ct);
      }

      const stampLoopTile = (
        x: number,
        y: number,
        ax: 'H' | 'V',
        dir: 'N' | 'S' | 'E' | 'W' | null
      ) => {
        if (!inBounds(x, y)) return;
        const pi = idxOf(x, y);
        if (roadTierArr[pi] < 2) {
          roadTierArr[pi] = 2;
          roadGradeArr[pi] = 0;
        }
        markAxis(roadAxisArr, pi, ax);
        addParkwayTile(x, y);
        mask[pi] = (mask[pi] & ~MASK_CLEARWAY) | MASK_MACRO_FRONTAGE;
        if (dir) buf.oneWayRoadDirs![`${x},${y}`] = dir;
        else delete buf.oneWayRoadDirs![`${x},${y}`];
      };

      cand.loopSpecs.forEach((lp, idx) => {
        const stemIsTop = lp.stemY < lp.y0;
        const stemIsBot = lp.stemY > lp.y1;
        const stemIsLeft = lp.stemX < lp.x0;
        const stemIsRight = lp.stemX > lp.x1;

        // Top edge (y = lp.y0): CCW goes 'W'
        for (let x = lp.x0 + 1; x <= lp.x1; x++) {
          const isJunction = stemIsTop && x === lp.stemX;
          stampLoopTile(x, lp.y0, 'H', isJunction ? null : 'W');
        }
        // Left edge (x = lp.x0): CCW goes 'S'
        for (let y = lp.y0; y <= lp.y1 - 1; y++) {
          const isJunction = stemIsLeft && y === lp.stemY;
          stampLoopTile(lp.x0, y, 'V', isJunction ? null : 'S');
        }
        // Bottom edge (y = lp.y1): CCW goes 'E'
        for (let x = lp.x0; x <= lp.x1 - 1; x++) {
          const isJunction = stemIsBot && x === lp.stemX;
          stampLoopTile(x, lp.y1, 'H', isJunction ? null : 'E');
        }
        // Right edge (x = lp.x1): CCW goes 'N'
        for (let y = lp.y0 + 1; y <= lp.y1; y++) {
          const isJunction = stemIsRight && y === lp.stemY;
          stampLoopTile(lp.x1, y, 'V', isJunction ? null : 'N');
        }

        // Two-way straight exit stem shooting out parallel between the runways past the runway ends
        let lx = lp.stemX;
        let ly = lp.stemY;
        const stemName = `${cityName} Airport Pkwy`;
        for (let s = 0; s <= 5; s++) {
          const sx = lp.stemX + lp.stemDirX * s;
          const sy = lp.stemY + lp.stemDirY * s;
          if (!inBounds(sx, sy)) break;
          const si = idxOf(sx, sy);
          if (zoneArr[si] === 0 || zoneArr[si] === 5 || isPlannedHighwayTile(buf, sx, sy)) break;
          if (runwaySet.has(si) || facilitySet.has(si)) break;
          if (roadTierArr[si] < 2) {
            roadTierArr[si] = 2;
            roadGradeArr[si] = 0;
          }
          markAxis(roadAxisArr, si, lp.stemAxis);
          addParkwayTile(sx, sy);
          midfieldStemTiles.push({ x: sx, y: sy });
          mask[si] = (mask[si] & ~MASK_CLEARWAY) | MASK_MACRO_FRONTAGE;
          if (lp.stemAxis === 'H') buf.hStreetNames[sy] = stemName;
          else buf.vStreetNames[sx] = stemName;
          lx = sx;
          ly = sy;
          if (s >= 2 && roadTierArr[si] >= 3) break;
        }
        stubs.push({
          id: `${stubPrefix}_stem_${idx}`,
          source: 'airport_parkway',
          x: lx,
          y: ly,
          dirX: lp.stemDirX,
          dirY: lp.stemDirY,
          axis: lp.stemAxis,
          tier: 2,
          protectAsAirportFrontage: true,
        });
      });
    }

    const exemptBeforeParkway = new Set<number>(airportTileSet);
    for (const pt of parkwayTiles) exemptBeforeParkway.add(idxOf(pt.x, pt.y));

    const { roadClearway, approachZoneClearway } = collectClearwayIndicesForRunways(
      cand.runwayRects,
      exemptBeforeParkway
    );
    // Guard the 1-tile airside apron flank alongside single/separate_pair terminals so public
    // streets (e.g. local E-W rows) cannot cut flush along the concrete apron into terminal walls.
    if (cand.layoutKind === 'single' || cand.layoutKind === 'separate_pair') {
      const rw = cand.runwayRects[0];
      const tr0 = cand.terminalRects[0];
      if (rw && tr0) {
        if (cand.orientation === 'H') {
          const sideSignH = tr0.y >= rw.y + rw.h ? 1 : -1;
          const airY = sideSignH > 0 ? rw.y + rw.h : rw.y - 1;
          if (airY >= 0 && airY < GRID_H) {
            for (let x = rw.x; x < rw.x + rw.w; x++) {
              if (!inBounds(x, airY)) continue;
              const ai = idxOf(x, airY);
              if (!exemptBeforeParkway.has(ai) && !facilitySet.has(ai)) {
                roadClearway.add(ai);
                mask[ai] |= MASK_CLEARWAY;
              }
            }
          }
        } else {
          const sideSignV = tr0.x >= rw.x + rw.w ? 1 : -1;
          const airX = sideSignV > 0 ? rw.x + rw.w : rw.x - 1;
          if (airX >= 0 && airX < GRID_W) {
            for (let y = rw.y; y < rw.y + rw.h; y++) {
              if (!inBounds(airX, y)) continue;
              const ai = idxOf(airX, y);
              if (!exemptBeforeParkway.has(ai) && !facilitySet.has(ai)) {
                roadClearway.add(ai);
                mask[ai] |= MASK_CLEARWAY;
              }
            }
          }
        }
      }
    }
    for (const ci of roadClearway) {
      airportClearwaySet?.add(ci);
      if (
        (roadTierArr[ci] === 1 || roadTierArr[ci] === 2) &&
        zoneArr[ci] !== 0 &&
        !airportFrontageSet.has(ci)
      ) {
        roadTierArr[ci] = 0;
        roadAxisArr[ci] = '';
        roadGradeArr[ci] = 0;
      }
      if ((zoneArr[ci] === 2 || zoneArr[ci] === 3 || zoneArr[ci] === 4) && roadTierArr[ci] === 0) {
        zoneArr[ci] = 1;
        densityArr[ci] = 0;
      }
    }
    for (const zi of approachZoneClearway) {
      airportApproachSet?.add(zi);
      if ((zoneArr[zi] === 2 || zoneArr[zi] === 3 || zoneArr[zi] === 4) && roadTierArr[zi] === 0) {
        zoneArr[zi] = 1;
        densityArr[zi] = 0;
      }
    }

    if (preRoadMode) {
      const preReg = registerAirportParkwayAndStubs(buf, {
        runwaySet,
        facilitySet,
        facilityTiles: cand.facilityTiles,
        bisectRoadTiles: cand.bisectRoadTiles,
        orientation: cand.orientation,
        wantsCurbLoop: cand.layoutKind !== 'midfield_unified' && wantsCurbLoop,
        bisectRoadWidth: cand.bisectRoadWidth,
        skipLoopAndStems: cand.layoutKind === 'midfield_unified',
      });
      for (const pt of preReg.parkwayTiles) {
        if (!parkwaySet.has(idxOf(pt.x, pt.y))) {
          parkwaySet.add(idxOf(pt.x, pt.y));
          parkwayTiles.push(pt);
        }
      }
      curbLoopTiles.push(...preReg.curbLoopTiles);
    } else if (cand.layoutKind !== 'midfield_unified') {
      pruneDeadEndStreets(buf);
    }

    return { runwaySet, facilitySet };
  };

  stampAirportCandidate(bestCandidate, 'airport_parkway');

  // If rolled 'separate_pair', place a second independent 1-runway airport elsewhere on the map
  const allRunwayRects: TileRect[] = [...bestCandidate.runwayRects];
  const allTerminalRects: TileRect[] = [...bestCandidate.terminalRects];
  const allTiles: TileCoord[] = [...bestCandidate.tiles];
  const allAnchors: TileCoord[] = [...bestCandidate.passengerAnchors];
  let secondaryName: string | undefined;
  let secondaryAnchor: TileCoord | undefined;

  if (desiredKind === 'separate_pair') {
    const avoid = { x: bestCandidate.centerX, y: bestCandidate.centerY, minDist: 42 };
    const secondCand =
      scanCandidates(secondOri, 'single', 0, 0, 1, secondSide, 0x517cc1b7, 0.4, 38, avoid) ??
      scanCandidates(
        secondOri === 'H' ? 'V' : 'H',
        'single',
        0,
        0,
        1,
        secondSide,
        0x517cc1b7,
        0.25,
        34,
        avoid
      );
    if (secondCand) {
      actualKind = 'separate_pair';
      // Ensure stub IDs don't collide with primary airport stubs
      const stubLenBefore = buf.connectorStubs?.length ?? 0;
      stampAirportCandidate(secondCand, 'airport2_parkway');
      if (buf.connectorStubs) {
        for (let i = stubLenBefore; i < buf.connectorStubs.length; i++) {
          buf.connectorStubs[i].id = `airport2_${buf.connectorStubs[i].id}`;
        }
      }
      allRunwayRects.push(...secondCand.runwayRects);
      allTerminalRects.push(...secondCand.terminalRects);
      allTiles.push(...secondCand.tiles);
      secondaryAnchor = secondCand.passengerAnchors[0];
      if (secondaryAnchor) allAnchors.push(secondaryAnchor);
      secondaryName = `${cityName} Airfield`;
    } else {
      actualKind = 'single';
    }
  }

  // Fallback legacy curb-loop for non-preRoad mode only
  if (!preRoadMode && wantsCurbLoop && actualKind !== 'midfield_unified') {
    const facilitySet = new Set(bestCandidate.facilityTiles.map((t) => idxOf(t.x, t.y)));
    const loopCandidates: { x: number; y: number; axis: 'H' | 'V' }[] = [];
    for (const ft of bestCandidate.facilityTiles) {
      for (const [dx, dy] of BFS_DIRS) {
        const sx = ft.x + dx;
        const sy = ft.y + dy;
        if (!inBounds(sx, sy)) continue;
        const si = idxOf(sx, sy);
        if (zoneArr[si] === 0 || zoneArr[si] === 5 || roadTierArr[si] >= 2 || parkwaySet.has(si) || airportClearwaySet?.has(si)) continue;
        const touchHoriz =
          (inBounds(sx, sy - 1) && facilitySet.has(idxOf(sx, sy - 1))) ||
          (inBounds(sx, sy + 1) && facilitySet.has(idxOf(sx, sy + 1)));
        loopCandidates.push({ x: sx, y: sy, axis: touchHoriz ? 'H' : 'V' });
      }
    }
    for (const lc of loopCandidates) {
      const li = idxOf(lc.x, lc.y);
      if (roadTierArr[li] === 0 && !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, lc.x, lc.y, lc.axis)) {
        roadTierArr[li] = 1;
        markAxis(roadAxisArr, li, lc.axis);
        airportFrontageSet.add(li);
        airportClearwaySet?.delete(li);
        curbLoopTiles.push({ x: lc.x, y: lc.y });
      }
    }
  }

  const primaryTerminal = allTerminalRects[0];
  airportAnchor =
    allAnchors[0] ?? {
      x: primaryTerminal.x + Math.floor(primaryTerminal.w / 2),
      y: primaryTerminal.y + Math.floor(primaryTerminal.h / 2),
    };

  return {
    airportComplex: {
      name: `${cityName} Intl. Airport`,
      secondaryName,
      secondaryAnchor,
      runwayRect: allRunwayRects[0],
      terminalRect: primaryTerminal,
      tiles: allTiles,
      orientation: bestCandidate.orientation,
      archetype: actualKind === 'midfield_unified' || actualKind === 'midfield_pair' ? 'midfield_parkway' : 'outer_edge',
      layoutKind: actualKind,
      runwayRects: allRunwayRects,
      terminalRects: allTerminalRects,
      parkwayTiles,
      curbLoopTiles,
      midfieldLoopCells: midfieldLoopCells.length > 0 ? midfieldLoopCells : undefined,
      midfieldStemTiles: midfieldStemTiles.length > 0 ? midfieldStemTiles : undefined,
      passengerAnchors: allAnchors,
      expanded: false,
    },
    airportAnchor,
  };
}
