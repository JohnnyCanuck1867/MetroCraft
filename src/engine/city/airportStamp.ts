import { GRID_H, GRID_W, TileCoord } from '../../types/game';
import { collectClearwayIndicesForRunways } from './airportClearway';
import type { AirportCandidate } from './airportLayoutScan';
import { registerAirportParkwayAndStubs } from './airportParkwayStubs';
import {
  CityGridBuffers,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  ensureReservationState,
  isPlannedHighwayTile,
} from './macroReservation';

export interface StampAirportContext {
  preRoadMode: boolean;
  wantsCurbLoop: boolean;
  parkwayTiles: TileCoord[];
  parkwaySet: Set<number>;
  curbLoopTiles: TileCoord[];
  midfieldStemTiles: TileCoord[];
  midfieldLoopCells: TileCoord[];
  addParkwayTile: (x: number, y: number) => void;
}

export function stampAirportCandidate(
  buf: CityGridBuffers,
  ctx: StampAirportContext,
  cand: AirportCandidate,
  stubPrefix: string
): { runwaySet: Set<number>; facilitySet: Set<number> } {
  const {
    cityName,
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
  const {
    preRoadMode,
    wantsCurbLoop,
    parkwayTiles,
    parkwaySet,
    curbLoopTiles,
    midfieldStemTiles,
    midfieldLoopCells,
    addParkwayTile,
  } = ctx;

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
}
