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
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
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

interface AirportCandidate {
  score: number;
  orientation: 'H' | 'V';
  archetype: 'midfield_parkway' | 'outer_edge';
  runwayRects: TileRect[];
  terminalRects: TileRect[];
  facilityTiles: TileCoord[];
  bisectRoadTiles: TileCoord[];
  passengerAnchors: TileCoord[];
  tiles: TileCoord[];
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
  const runwayCount: 1 | 2 = rng() < 1 / 3 ? 2 : 1;
  const archetype: 'midfield_parkway' | 'outer_edge' =
    runwayCount === 2 ? 'midfield_parkway' : 'outer_edge';
  const staggered = runwayCount === 2 && rng() < 0.5;
  const staggerDelta = staggered ? (rng() < 0.5 ? 2 : -2) : 0;
  const gapOptions = [5, 6, 7, 8];
  const runwayGap = gapOptions[Math.floor(rng() * gapOptions.length)];
  const wantsMidfieldRoad = runwayCount === 2 && runwayGap >= 6;
  const wantsCurbLoop = rng() < 0.5;
  const singleSide = rng() < 0.5 ? -1 : 1;

  // Pick a repeatable shape seed per city so shapes look organic & varied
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
          hasMaskFlag(buf.reservationMask, ci, MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION)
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
    rwCount: 1 | 2,
    gap: number,
    stg: number,
    useMidRoad: boolean
  ): Omit<AirportCandidate, 'score'> | null => {
    // Deterministic micro-RNG per layout shape so candidate search compares consistent geometry
    let s = (shapeRandSeed ^ 0x9e3779b9) >>> 0;
    const shapeRng = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const runwayRects: TileRect[] = [];
    const terminalRects: TileRect[] = [];
    const bisectRoadCoords: TileCoord[] = [];
    const passengerAnchors: TileCoord[] = [];

    if (layoutOri === 'H') {
      if (rwCount === 1) {
        const rw: TileRect = { x: bx, y: by + (singleSide < 0 ? 4 : 0), w: 14, h: 3 };
        runwayRects.push(rw);
        const termY0 = singleSide < 0 ? by : by + 3;
        const termH = 4;
        const wings = buildRandomWingRects(
          shapeRng,
          bx + 2,
          termY0,
          10,
          termH,
          true,
          singleSide < 0 ? 'max' : 'min'
        );
        terminalRects.push(...wings);
      } else {
        const rwN: TileRect = { x: bx, y: by, w: 13, h: 3 };
        const rwS: TileRect = { x: bx + stg, y: by + 3 + gap, w: 13, h: 3 };
        runwayRects.push(rwN, rwS);

        const midY0 = by + 3;
        const midX0 = Math.max(rwN.x, rwS.x) + 1;
        const midX1 = Math.min(rwN.x + rwN.w, rwS.x + rwS.w) - 1;
        const midW = midX1 - midX0;
        if (midW < 5) return null;

        if (useMidRoad && gap >= 6) {
          // Road runs E-W down the middle of the infield between Wing A (flush to rwN) and Wing B (flush to rwS)
          const roadY = midY0 + Math.floor((gap - 1) / 2);
          const wingA = buildRandomWingRects(shapeRng, midX0, midY0, midW, roadY - midY0, true, 'min');
          const wingB = buildRandomWingRects(
            shapeRng,
            midX0,
            roadY + 1,
            midW,
            midY0 + gap - (roadY + 1),
            true,
            'max'
          );
          terminalRects.push(...wingA, ...wingB);
          for (let rx = midX0; rx < midX1; rx++) {
            bisectRoadCoords.push({ x: rx, y: roadY });
          }
        } else {
          // Unified midfield concourse polygon straddled by and abutting BOTH runways
          const wings = buildRandomWingRects(shapeRng, midX0, midY0, midW, gap, true, 'both');
          terminalRects.push(...wings);
        }
      }
    } else {
      // Orientation === 'V' (N-S Runways)
      if (rwCount === 1) {
        const rw: TileRect = { x: bx + (singleSide < 0 ? 4 : 0), y: by, w: 3, h: 14 };
        runwayRects.push(rw);
        const termX0 = singleSide < 0 ? bx : bx + 3;
        const termW = 4;
        const wings = buildRandomWingRects(
          shapeRng,
          termX0,
          by + 2,
          termW,
          10,
          false,
          singleSide < 0 ? 'max' : 'min'
        );
        terminalRects.push(...wings);
      } else {
        const rwW: TileRect = { x: bx, y: by, w: 3, h: 13 };
        const rwE: TileRect = { x: bx + 3 + gap, y: by + stg, w: 3, h: 13 };
        runwayRects.push(rwW, rwE);

        const midX0 = bx + 3;
        const midY0 = Math.max(rwW.y, rwE.y) + 1;
        const midY1 = Math.min(rwW.y + rwW.h, rwE.y + rwE.h) - 1;
        const midH = midY1 - midY0;
        if (midH < 5) return null;

        if (useMidRoad && gap >= 6) {
          const roadX = midX0 + Math.floor((gap - 1) / 2);
          const wingA = buildRandomWingRects(shapeRng, midX0, midY0, roadX - midX0, midH, false, 'min');
          const wingB = buildRandomWingRects(
            shapeRng,
            roadX + 1,
            midY0,
            midX0 + gap - (roadX + 1),
            midH,
            false,
            'max'
          );
          terminalRects.push(...wingA, ...wingB);
          for (let ry = midY0; ry < midY1; ry++) {
            bisectRoadCoords.push({ x: roadX, y: ry });
          }
        } else {
          const wings = buildRandomWingRects(shapeRng, midX0, midY0, gap, midH, false, 'both');
          terminalRects.push(...wings);
        }
      }
    }

    if (terminalRects.length === 0) return null;

    // 1. Validate runway tiles (must NOT overlap water, parks, highways, or Tier 3+ city arterials;
    // Tier 1 local streets & Tier 2 collectors may be erased cleanly when building the airport)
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
            isPlannedHighwayTile(buf, rx, ry) ||
            (buf.regionalRowArr[ti] ?? 0) > 0 ||
            hasMaskFlag(buf.reservationMask, ti, MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION)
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

    // 2. Validate terminal tiles: on dual-runway airports, up to Tier 3 roads may bisect midfield terminals;
    // on single-runway airports, Tier 3+ roads are blocked while Tier 1-2 streets may be erased cleanly.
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

    for (const rect of terminalRects) {
      for (let ry = rect.y; ry < rect.y + rect.h; ry++) {
        for (let rx = rect.x; rx < rect.x + rect.w; rx++) {
          if (!inBounds(rx, ry)) return null;
          const ti = idxOf(rx, ry);
          if (
            zoneArr[ti] === 0 ||
            zoneArr[ti] === 5 ||
            roadTierArr[ti] >= 4 ||
            isPlannedHighwayTile(buf, rx, ry) ||
            (buf.regionalRowArr[ti] ?? 0) > 0 ||
            hasMaskFlag(buf.reservationMask, ti, MASK_MACRO_HARD | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION)
          ) {
            return null;
          }
          if (runwayKeySet.has(ti) || bisectSeen.has(ti)) continue;
          if (roadTierArr[ti] >= 1 && roadTierArr[ti] <= 3) {
            if (rwCount === 1) {
              if (roadTierArr[ti] >= 3) return null;
            } else {
              bisectSeen.add(ti);
              bisectRoadTiles.push({ x: rx, y: ry });
              continue;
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

    // 3. Ensure 5-tile runway ends stay clear of highways, water, and Tier >= 2 city arterials/collectors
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

    // 4. Derive 1 primary passenger anchor (plus a 2nd concourse anchor only if separated by >= 5 tiles)
    const primaryFac = facilityTiles[Math.floor(facilityTiles.length / 2)];
    let bestPrimary = primaryFac;
    let avgX = 0;
    let avgY = 0;
    for (const ft of facilityTiles) {
      avgX += ft.x;
      avgY += ft.y;
    }
    avgX /= facilityTiles.length;
    avgY /= facilityTiles.length;
    let bestD = Infinity;
    for (const ft of facilityTiles) {
      const d = Math.hypot(ft.x - avgX, ft.y - avgY);
      if (d < bestD) {
        bestD = d;
        bestPrimary = ft;
      }
    }
    passengerAnchors.push(bestPrimary);

    if (rwCount === 2 && bisectRoadTiles.length > 0) {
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
      archetype: rwCount === 2 ? 'midfield_parkway' : 'outer_edge',
      runwayRects,
      terminalRects,
      facilityTiles,
      bisectRoadTiles,
      passengerAnchors,
      tiles,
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
    scanRwCount: 1 | 2,
    scanGap: number,
    scanStg: number,
    scanMidRoad: boolean,
    minUndevRatio: number,
    minDtDist: number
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

      return {
        undevInFootprint,
        localRoadCuts,
        collectorRoadCuts,
        baseScore:
          undevInFootprint * 3.5 +
          bufferScore -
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

        const cand = buildLayoutAt(
          bx,
          by,
          scanOri,
          scanRwCount,
          scanGap,
          scanStg,
          scanMidRoad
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

    // Refine 3x3 scan placement by nudging +-1 tile if terminal landed 1 tile short of a Tier 2-4 through road
    if (!preRoadMode && best && !hasDirectThruRoadTouch(best)) {
      const nudgeDirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ];
      for (const [dx, dy] of nudgeDirs) {
        const nx = bestBx + dx;
        const ny = bestBy + dy;
        if (nx < 8 || nx > GRID_W - 26 || ny < 8 || ny > GRID_H - 44) continue;
        const shifted = buildLayoutAt(
          nx,
          ny,
          scanOri,
          scanRwCount,
          scanGap,
          scanStg,
          scanMidRoad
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

  const otherOri: 'H' | 'V' = orientation === 'H' ? 'V' : 'H';
  let bestCandidate = scanCandidates(
    orientation,
    runwayCount,
    runwayGap,
    staggerDelta,
    wantsMidfieldRoad,
    0.5,
    46
  );

  // Fallback cascade: alternate orientation, single-runway sites, and relaxed undeveloped ratio
  if (!bestCandidate && runwayCount === 2) {
    bestCandidate =
      scanCandidates(otherOri, 2, Math.min(7, runwayGap), 0, false, 0.42, 44) ??
      scanCandidates(orientation, 1, 7, 0, false, 0.42, 44) ??
      scanCandidates(otherOri, 1, 7, 0, false, 0.42, 44);
  } else if (!bestCandidate) {
    bestCandidate = scanCandidates(otherOri, 1, 7, 0, false, 0.4, 44);
  }

  if (!bestCandidate) {
    bestCandidate =
      scanCandidates(orientation, 1, 7, 0, false, 0.15, 34) ??
      scanCandidates(otherOri, 1, 7, 0, false, 0.15, 34);
  }

  if (!bestCandidate) return { airportComplex: undefined, airportAnchor };

  // Fallback 1-tile wing frontage snap when a terminal wing still sits 1 tile short of a Tier 2-4 road
  // and whole-layout +-1 shifting wasn't permitted around highways/water.
  if (!preRoadMode && !hasDirectThruRoadTouch(bestCandidate)) {
    const ownedCand = new Set(bestCandidate.tiles.map((t) => idxOf(t.x, t.y)));
    const { roadClearway: cwProtect } = collectClearwayIndicesForRunways(
      bestCandidate.runwayRects,
      ownedCand
    );
    let bestSnapGroup: TileCoord[] = [];
    for (const [dx, dy] of BFS_DIRS) {
      const group: TileCoord[] = [];
      for (const ft of bestCandidate.facilityTiles) {
        const gx = ft.x + dx;
        const gy = ft.y + dy;
        const rx = gx + dx;
        const ry = gy + dy;
        if (!inBounds(gx, gy) || !inBounds(rx, ry)) continue;
        const gi = idxOf(gx, gy);
        const ri = idxOf(rx, ry);
        if (ownedCand.has(gi) || ownedCand.has(ri) || cwProtect.has(gi)) continue;
        if (zoneArr[gi] === 0 || zoneArr[gi] === 5 || roadTierArr[gi] !== 0) continue;
        if (roadTierArr[ri] >= 2 && roadTierArr[ri] <= 4) {
          group.push({ x: gx, y: gy });
        }
      }
      if (group.length > bestSnapGroup.length) bestSnapGroup = group;
    }
    if (bestSnapGroup.length > 0) {
      let minX = bestSnapGroup[0].x;
      let maxX = bestSnapGroup[0].x;
      let minY = bestSnapGroup[0].y;
      let maxY = bestSnapGroup[0].y;
      for (const gt of bestSnapGroup) {
        const gti = idxOf(gt.x, gt.y);
        if (!ownedCand.has(gti)) {
          ownedCand.add(gti);
          bestCandidate.facilityTiles.push(gt);
          bestCandidate.tiles.push(gt);
        }
        if (gt.x < minX) minX = gt.x;
        if (gt.x > maxX) maxX = gt.x;
        if (gt.y < minY) minY = gt.y;
        if (gt.y > maxY) maxY = gt.y;
      }
      bestCandidate.terminalRects.push({
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
      });
    }
  }

  // 1. Stamp Airport Runway & Non-Road Terminal Facility Tiles (erasing any Tier 1-2 roads underneath)
  for (const t of bestCandidate.tiles) {
    const ti = idxOf(t.x, t.y);
    roadTierArr[ti] = 0;
    roadAxisArr[ti] = '';
    roadGradeArr[ti] = 0;
    zoneArr[ti] = 6;
    densityArr[ti] = 3;
    airportTileSet.add(ti);
  }

  // 2. Register Bisecting Roads & Clear Tier 1-2 Roads / Stray Parcels in Runway Clearways 1-3 BEFORE Parkway BFS
  const parkwayTiles: TileCoord[] = [];
  const curbLoopTiles: TileCoord[] = [];
  const parkwaySet = new Set<number>();
  const facilitySet = new Set(bestCandidate.facilityTiles.map((t) => idxOf(t.x, t.y)));
  const runwaySet = new Set<number>();
  for (const r of bestCandidate.runwayRects) {
    for (let ry = r.y; ry < r.y + r.h; ry++) {
      for (let rx = r.x; rx < r.x + r.w; rx++) {
        if (inBounds(rx, ry)) runwaySet.add(idxOf(rx, ry));
      }
    }
  }

  const addParkwayTile = (x: number, y: number) => {
    const pi = idxOf(x, y);
    if (!parkwaySet.has(pi)) {
      parkwaySet.add(pi);
      parkwayTiles.push({ x, y });
    }
    airportFrontageSet.add(pi);
    airportClearwaySet?.delete(pi);
  };

  const bisectAxis: 'H' | 'V' = bestCandidate.orientation;
  for (const bt of bestCandidate.bisectRoadTiles) {
    const bi = idxOf(bt.x, bt.y);
    if (roadTierArr[bi] === 0) {
      roadTierArr[bi] = 2;
      markAxis(roadAxisArr, bi, bisectAxis);
    }
    addParkwayTile(bt.x, bt.y);
  }

  const exemptBeforeParkway = new Set<number>(airportTileSet);
  for (const pt of parkwayTiles) exemptBeforeParkway.add(idxOf(pt.x, pt.y));

  const { roadClearway, approachZoneClearway } = collectClearwayIndicesForRunways(
    bestCandidate.runwayRects,
    exemptBeforeParkway
  );
  for (const ci of roadClearway) {
    airportClearwaySet?.add(ci);
    if ((roadTierArr[ci] === 1 || roadTierArr[ci] === 2) && zoneArr[ci] !== 0 && !airportFrontageSet.has(ci)) {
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
      facilityTiles: bestCandidate.facilityTiles,
      bisectRoadTiles: bestCandidate.bisectRoadTiles,
      orientation: bestCandidate.orientation,
      wantsCurbLoop,
    });
    parkwayTiles.length = 0;
    parkwayTiles.push(...preReg.parkwayTiles);
    curbLoopTiles.push(...preReg.curbLoopTiles);
  } else {
    pruneDeadEndStreets(buf);
    const terminalFrontageSeeds: number[] = [];
    const seenSeed = new Set<number>();
    for (const ft of bestCandidate.facilityTiles) {
      for (const [dx, dy] of BFS_DIRS) {
        const nx = ft.x + dx;
        const ny = ft.y + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (facilitySet.has(ni) || runwaySet.has(ni) || seenSeed.has(ni)) continue;
        if (zoneArr[ni] === 0 || zoneArr[ni] === 5 || roadTierArr[ni] >= 5) continue;
        seenSeed.add(ni);
        terminalFrontageSeeds.push(ni);
      }
    }
    const isAlreadyRoadConnectedToFacility = terminalFrontageSeeds.some((si) => roadTierArr[si] >= 1 && roadTierArr[si] <= 4);
    if (isAlreadyRoadConnectedToFacility) {
      for (const si of terminalFrontageSeeds) {
        if (roadTierArr[si] >= 1 && roadTierArr[si] <= 4) addParkwayTile(si % GRID_W, Math.floor(si / GRID_W));
      }
    }
    const bfsStarts =
      bestCandidate.bisectRoadTiles.length > 0
        ? bestCandidate.bisectRoadTiles.map((t) => idxOf(t.x, t.y))
        : !isAlreadyRoadConnectedToFacility
        ? terminalFrontageSeeds
        : [];
    if (bfsStarts.length > 0) {
      const startSet = new Set<number>(bfsStarts);
      const runParkwayBfs = (allowClearway: boolean): boolean => {
        const q: number[] = [];
        const parent = new Map<number, number>();
        for (const si of bfsStarts) {
          parent.set(si, -1);
          q.push(si);
        }
        let hitRoad: number | null = null;
        let head = 0;
        while (head < q.length && head < 3200) {
          const ci = q[head++];
          if (!startSet.has(ci) && roadTierArr[ci] >= 2 && roadTierArr[ci] <= 4) {
            hitRoad = ci;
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
            if (zoneArr[ni] === 0 || zoneArr[ni] === 5 || runwaySet.has(ni) || facilitySet.has(ni)) continue;
            if (!allowClearway && airportClearwaySet?.has(ni) && roadTierArr[ni] === 0) continue;
            if (roadTierArr[ni] >= 5) continue;
            parent.set(ni, ci);
            q.push(ni);
          }
        }
        if (hitRoad === null) return false;
        let cur = hitRoad;
        while (cur !== -1) {
          const prev = parent.get(cur) ?? -1;
          const cx = cur % GRID_W;
          const cy = Math.floor(cur / GRID_W);
          const px = prev >= 0 ? prev % GRID_W : cx;
          const axis: 'H' | 'V' = cx !== px ? 'H' : 'V';
          if (roadTierArr[cur] === 0) {
            roadTierArr[cur] = 2;
            markAxis(roadAxisArr, cur, axis);
          }
          if (terminalFrontageSeeds.includes(cur) || startSet.has(cur) || airportClearwaySet?.has(cur)) addParkwayTile(cx, cy);
          cur = prev;
        }
        return true;
      };
      if (!runParkwayBfs(false)) runParkwayBfs(true);
    }
    if (wantsCurbLoop) {
      const loopCandidates: { x: number; y: number; axis: 'H' | 'V' }[] = [];
      for (const si of terminalFrontageSeeds) {
        const sx = si % GRID_W;
        const sy = Math.floor(si / GRID_W);
        if (zoneArr[si] === 0 || zoneArr[si] === 5 || roadTierArr[si] >= 2 || parkwaySet.has(si) || airportClearwaySet?.has(si)) continue;
        const touchHoriz =
          (inBounds(sx, sy - 1) && facilitySet.has(idxOf(sx, sy - 1))) ||
          (inBounds(sx, sy + 1) && facilitySet.has(idxOf(sx, sy + 1)));
        loopCandidates.push({ x: sx, y: sy, axis: touchHoriz ? 'H' : 'V' });
      }
      const connectedToRoad = loopCandidates.some((lc) =>
        BFS_DIRS.some(([dx, dy]) => {
          const nx = lc.x + dx;
          const ny = lc.y + dy;
          return inBounds(nx, ny) && roadTierArr[idxOf(nx, ny)] >= 2;
        })
      );
      if (connectedToRoad && loopCandidates.length >= 8) {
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
    }
  }

  const primaryTerminal = bestCandidate.terminalRects[0];
  airportAnchor =
    bestCandidate.passengerAnchors[0] ?? {
      x: primaryTerminal.x + Math.floor(primaryTerminal.w / 2),
      y: primaryTerminal.y + Math.floor(primaryTerminal.h / 2),
    };

  return {
    airportComplex: {
      name: `${cityName} Intl. Airport`,
      runwayRect: bestCandidate.runwayRects[0],
      terminalRect: primaryTerminal,
      tiles: bestCandidate.tiles,
      orientation: bestCandidate.orientation,
      archetype: bestCandidate.archetype,
      runwayRects: bestCandidate.runwayRects,
      terminalRects: bestCandidate.terminalRects,
      parkwayTiles,
      curbLoopTiles,
      passengerAnchors: bestCandidate.passengerAnchors,
      expanded: false,
    },
    airportAnchor,
  };
}

